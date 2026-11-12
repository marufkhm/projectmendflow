<?php
/**
 * Friend recommendations — ранжирование по скрытым сигналам.
 *
 * Сбор:    каждый источник копит сырое значение сигнала по кандидату.
 * Оценка:  вес сигнала * насыщение x/(x+k), чтобы один канал не забивал остальные.
 * Поправки: активность кандидата, вероятность принятия заявки, усталость от показов.
 *
 * Сигналы наружу не отдаются: ответ API содержит только карточку человека.
 * Веса заданы экспертно, на данных не обучались. Описание: docs/friend-recommendations.md
 */
require_once __DIR__ . '/feed_ranking.php';
require_once __DIR__ . '/badges_lib.php';
require_once __DIR__ . '/profile_views_lib.php';
require_once __DIR__ . '/rec_settings_lib.php';

const FR_REC_SIGNALS = [
    // Намерение: что делал сам пользователь
    'messages'         => ['weight' => 34, 'k' => 3.0],
    'profile_visit'    => ['weight' => 30, 'k' => 2.0],
    'engagement_out'   => ['weight' => 26, 'k' => 4.0],
    'post_attention'   => ['weight' => 14, 'k' => 5.0],
    // Встречный интерес: что кандидат делал с постами пользователя
    'engagement_in'    => ['weight' => 18, 'k' => 4.0],
    // Граф: общие друзья по Adamic-Adar
    'mutual_friends'   => ['weight' => 40, 'k' => 1.5],
    // Общие группы: чем меньше группа, тем значимее
    'shared_projects'  => ['weight' => 24, 'k' => 0.8],
    'shared_clubs'     => ['weight' => 14, 'k' => 0.6],
    'shared_events'    => ['weight' => 14, 'k' => 0.6],
    'shared_follows'   => ['weight' => 8,  'k' => 0.8],
    'co_engagement'    => ['weight' => 12, 'k' => 1.5],
    'shared_interests' => ['weight' => 8,  'k' => 1.0],
    // Профиль
    'same_university'  => ['weight' => 14, 'k' => 0.0],
    'same_organization'=> ['weight' => 10, 'k' => 0.0],
    'same_specialty'   => ['weight' => 7,  'k' => 0.0],
    'same_city'        => ['weight' => 5,  'k' => 0.0],
    // Только усилитель, см. frRecBaseScore
    'profile_visit_in' => ['weight' => 6,  'k' => 2.0],
    // Холодный старт: нет данных о человеке
    'recent_active'    => ['weight' => 1,  'k' => 0.0],
];

const FR_REC_HALF_LIFE_DAYS = 45;
const FR_REC_MAX_GROUP_SIZE = 500;
const FR_REC_COHORT_LIMIT = 300;
const FR_REC_RERANK_POOL = 300;
const FR_REC_INBOUND_VISIT_MIN = 2;
const FR_REC_INBOUND_BASE_MIN = 3.0;
// Порог отсекает слабые совпадения: один город (5) или один лайк (5,2) ещё не повод знакомиться.
const FR_REC_MIN_SCORE = 6.0;
const FR_REC_COLD_START_LIMIT = 6;

function frRecTableExists(PDO $pdo, string $table): bool
{
    static $cache = [];
    if (isset($cache[$table])) return $cache[$table];
    try {
        $stmt = $pdo->query('SHOW TABLES LIKE ' . $pdo->quote($table));
        $cache[$table] = (bool)$stmt->fetchColumn();
    } catch (Throwable $e) {
        $cache[$table] = false;
    }
    return $cache[$table];
}

function frRecPlaceholders(array $ids): string
{
    return $ids ? implode(',', array_fill(0, count($ids), '?')) : 'NULL';
}

/** Ошибку одного источника пишем в лог: остальные сигналы продолжают работать. */
function frRecRows(PDO $pdo, string $sql, array $params = []): array
{
    try {
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        error_log('frRec query failed: ' . $e->getMessage());
        return [];
    }
}

function frRecDecaySql(string $column, int $halfLifeDays = FR_REC_HALF_LIFE_DAYS): string
{
    $tau = round($halfLifeDays / log(2), 2);
    return "EXP(-GREATEST(TIMESTAMPDIFF(HOUR, {$column}, NOW()), 0) / 24 / {$tau})";
}

function frRecExcludeIds(PDO $pdo, int $userId): array
{
    $exclude = array_merge([$userId], frGetFriendIds($pdo, $userId));
    if (function_exists('mfBlockedUserIds')) {
        $exclude = array_merge($exclude, mfBlockedUserIds($pdo, $userId));
    }
    // Скрытые через «Не интересно» на 90 дней.
    $exclude = array_merge($exclude, mfRecDismissedIds($pdo, $userId));
    // Висящие заявки и отказы в обе стороны. Удаление из друзей тоже ставит rejected.
    $rows = frRecRows($pdo, 'SELECT from_id, to_id FROM friend_requests
        WHERE status IN ("pending", "rejected") AND (from_id = ? OR to_id = ?)', [$userId, $userId]);
    foreach ($rows as $row) {
        $exclude[] = (int)$row['from_id'];
        $exclude[] = (int)$row['to_id'];
    }
    return array_values(array_unique(array_map('intval', $exclude)));
}

function frRecAdd(array &$signals, int $uid, string $signal, float $value): void
{
    if ($uid <= 0 || $value <= 0) return;
    $signals[$uid][$signal] = ($signals[$uid][$signal] ?? 0) + $value;
}

/** Adamic-Adar: общий друг с сотнями друзей значит меньше, чем друг из узкого круга. */
function frRecMutualFriends(PDO $pdo, int $userId, array $friendIds, array &$signals): void
{
    if (!$friendIds) return;
    $ph = frRecPlaceholders($friendIds);
    $rows = frRecRows($pdo, "
        SELECT sender_id, receiver_id, created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) AS is_recent
        FROM friendships
        WHERE status = 'accepted' AND (sender_id IN ($ph) OR receiver_id IN ($ph))
    ", array_merge($friendIds, $friendIds));

    $isFriend = array_flip($friendIds);
    $degree = [];
    foreach ($rows as $row) {
        foreach (['sender_id', 'receiver_id'] as $side) {
            $id = (int)$row[$side];
            if (isset($isFriend[$id])) $degree[$id] = ($degree[$id] ?? 0) + 1;
        }
    }
    foreach ($rows as $row) {
        $a = (int)$row['sender_id'];
        $b = (int)$row['receiver_id'];
        foreach ([[$a, $b], [$b, $a]] as [$mutual, $candidate]) {
            if (!isset($isFriend[$mutual]) || $candidate === $userId) continue;
            // Свежая дружба общего знакомого: люди могли познакомиться только что.
            $boost = !empty($row['is_recent']) ? 1.3 : 1.0;
            frRecAdd($signals, $candidate, 'mutual_friends', $boost / log(2 + $degree[$mutual]));
        }
    }
}

function frRecProfileVisits(PDO $pdo, int $userId, array &$signals): void
{
    if (!frRecTableExists($pdo, 'profile_views')) return;
    $days = MF_PROFILE_VIEW_RETENTION_DAYS;
    $decay = frRecDecaySql('last_viewed_at', 30);
    $rows = frRecRows($pdo, "SELECT viewed_id AS uid, visit_count * {$decay} AS x FROM profile_views
        WHERE viewer_id = ? AND last_viewed_at >= DATE_SUB(NOW(), INTERVAL {$days} DAY)", [$userId]);
    foreach ($rows as $row) {
        frRecAdd($signals, (int)$row['uid'], 'profile_visit', (float)$row['x']);
    }

    $min = FR_REC_INBOUND_VISIT_MIN;
    $rows = frRecRows($pdo, "SELECT viewer_id AS uid, visit_count * {$decay} AS x FROM profile_views
        WHERE viewed_id = ? AND visit_count >= {$min}
          AND last_viewed_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)", [$userId]);
    foreach ($rows as $row) {
        frRecAdd($signals, (int)$row['uid'], 'profile_visit_in', (float)$row['x']);
    }
}

/** Лайки, комментарии и репосты между двумя людьми, в обе стороны. */
function frRecPostEngagement(PDO $pdo, int $userId, array &$signals): void
{
    foreach (['likes' => 1.0, 'comments' => 2.0, 'reposts' => 3.0] as $table => $mult) {
        if (!frRecTableExists($pdo, $table)) continue;
        $decay = frRecDecaySql('e.created_at');
        $rows = frRecRows($pdo, "
            SELECT p.user_id AS uid, SUM({$decay}) AS x
            FROM {$table} e JOIN posts p ON p.id = e.post_id
            WHERE e.user_id = ? AND p.user_id != ? AND e.created_at >= DATE_SUB(NOW(), INTERVAL 180 DAY)
            GROUP BY p.user_id
        ", [$userId, $userId]);
        foreach ($rows as $row) {
            frRecAdd($signals, (int)$row['uid'], 'engagement_out', (float)$row['x'] * $mult);
        }
        $rows = frRecRows($pdo, "
            SELECT e.user_id AS uid, SUM({$decay}) AS x
            FROM {$table} e JOIN posts p ON p.id = e.post_id
            WHERE p.user_id = ? AND e.user_id != ? AND e.created_at >= DATE_SUB(NOW(), INTERVAL 180 DAY)
            GROUP BY e.user_id
        ", [$userId, $userId]);
        foreach ($rows as $row) {
            frRecAdd($signals, (int)$row['uid'], 'engagement_in', (float)$row['x'] * $mult);
        }
    }

    if (frRecTableExists($pdo, 'post_dm_shares')) {
        $decay = frRecDecaySql('s.created_at');
        $rows = frRecRows($pdo, "
            SELECT p.user_id AS uid, SUM({$decay}) AS x
            FROM post_dm_shares s JOIN posts p ON p.id = s.post_id
            WHERE s.from_user_id = ? AND p.user_id != ? AND s.created_at >= DATE_SUB(NOW(), INTERVAL 180 DAY)
            GROUP BY p.user_id
        ", [$userId, $userId]);
        foreach ($rows as $row) {
            frRecAdd($signals, (int)$row['uid'], 'engagement_out', (float)$row['x'] * 4.0);
        }
    }
}

/** Клики и время чтения чужих постов. Значения приходят с клиента, поэтому ограничены на событие. */
function frRecPostAttention(PDO $pdo, int $userId, array &$signals): void
{
    if (!frRecTableExists($pdo, 'post_signal_events')) return;
    $decay = frRecDecaySql('e.created_at', 30);
    $rows = frRecRows($pdo, "
        SELECT p.user_id AS uid, SUM({$decay} * CASE e.signal_type
            WHEN 'click' THEN 1
            WHEN 'read_ms' THEN LEAST(e.value, 120000) / 20000
            WHEN 'watch_ms' THEN LEAST(e.value, 120000) / 10000
            ELSE 0 END) AS x
        FROM post_signal_events e JOIN posts p ON p.id = e.post_id
        WHERE e.user_id = ? AND p.user_id != ?
          AND e.signal_type IN ('click', 'read_ms', 'watch_ms')
          AND e.created_at >= DATE_SUB(NOW(), INTERVAL 90 DAY)
        GROUP BY p.user_id
    ", [$userId, $userId]);
    foreach ($rows as $row) {
        frRecAdd($signals, (int)$row['uid'], 'post_attention', (float)$row['x']);
    }
}

/** Только факт и время переписки, содержимое сообщений не читается. Чужое письмо весит меньше своего. */
function frRecMessages(PDO $pdo, int $userId, array &$signals): void
{
    if (!frRecTableExists($pdo, 'messages')) return;
    $decay = frRecDecaySql('created_at', 60);
    $rows = frRecRows($pdo, "
        SELECT to_id AS uid, SUM({$decay}) AS x FROM messages
        WHERE from_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 180 DAY) GROUP BY to_id
    ", [$userId]);
    foreach ($rows as $row) {
        frRecAdd($signals, (int)$row['uid'], 'messages', (float)$row['x']);
    }
    $rows = frRecRows($pdo, "
        SELECT from_id AS uid, SUM({$decay}) AS x FROM messages
        WHERE to_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 180 DAY) GROUP BY from_id
    ", [$userId]);
    foreach ($rows as $row) {
        frRecAdd($signals, (int)$row['uid'], 'messages', (float)$row['x'] * 0.5);
    }
}

/**
 * Общая группа весит 1/log(размер): вдвоём на проекте значит больше, чем лайк вирусного поста.
 * $source: [таблица, колонка группы, сигнал, колонка времени для затухания, окно в днях].
 */
function frRecCollectGroup(PDO $pdo, int $userId, array $source, array &$signals): void
{
    [$table, $groupCol, $signal, $timeCol, $lookback] = $source;
    if (!frRecTableExists($pdo, $table)) return;

    $weightSql = $timeCol ? 'MAX(' . frRecDecaySql($timeCol) . ')' : '1';
    $where = $timeCol && $lookback ? " AND {$timeCol} >= DATE_SUB(NOW(), INTERVAL {$lookback} DAY)" : '';
    $mine = frRecRows($pdo, "
        SELECT {$groupCol} AS g, {$weightSql} AS w FROM {$table}
        WHERE user_id = ?{$where} GROUP BY {$groupCol} LIMIT 500
    ", [$userId]);
    if (!$mine) return;

    $weights = [];
    foreach ($mine as $row) {
        $weights[(int)$row['g']] = (float)$row['w'];
    }
    $groupIds = array_keys($weights);
    $members = frRecRows($pdo, "
        SELECT DISTINCT {$groupCol} AS g, user_id AS uid FROM {$table}
        WHERE {$groupCol} IN (" . frRecPlaceholders($groupIds) . ") LIMIT 30000
    ", $groupIds);

    $sizes = [];
    foreach ($members as $row) {
        $sizes[(int)$row['g']] = ($sizes[(int)$row['g']] ?? 0) + 1;
    }
    foreach ($members as $row) {
        $g = (int)$row['g'];
        $uid = (int)$row['uid'];
        if ($uid === $userId || $sizes[$g] > FR_REC_MAX_GROUP_SIZE) continue;
        frRecAdd($signals, $uid, $signal, $weights[$g] / log(1 + $sizes[$g]));
    }
}

function frRecSharedGroups(PDO $pdo, int $userId, array &$signals, bool $withBehavior = true): void
{
    $sources = [
        ['project_members',   'project_id',    'shared_projects', null,         null],
        ['uni_club_members',  'club_id',       'shared_clubs',    null,         null],
        ['event_participants','event_id',      'shared_events',   'created_at', 365],
        ['uni_follows',       'university_id', 'shared_follows',  null,         null],
        ['project_followers', 'project_id',    'shared_follows',  null,         null],
        ['likes',             'post_id',       'co_engagement',   'created_at', 180],
        ['comments',          'post_id',       'co_engagement',   'created_at', 180],
        ['reposts',           'post_id',       'co_engagement',   'created_at', 180],
    ];
    foreach ($sources as $source) {
        if (!$withBehavior && $source[2] === 'co_engagement') continue;
        frRecCollectGroup($pdo, $userId, $source, $signals);
    }
}

function frRecUserColumns(PDO $pdo): array
{
    static $cols = null;
    if ($cols === null) {
        $cols = array_flip(array_column(frRecRows($pdo, 'SHOW COLUMNS FROM users'), 'Field'));
    }
    return $cols;
}

/** Из однокурсников и земляков берём сначала активных: остальные вряд ли ответят. */
function frRecProfileMatches(PDO $pdo, int $userId, array &$signals): void
{
    $cols = frRecUserColumns($pdo);
    $fields = array_values(array_intersect(
        ['university_id', 'organization', 'specialty', 'city', 'interest1', 'interest2', 'interest3'],
        array_keys($cols)
    ));
    if (!$fields) return;
    $me = frRecRows($pdo, 'SELECT ' . implode(', ', $fields) . ' FROM users WHERE id = ? LIMIT 1', [$userId])[0] ?? null;
    if (!$me) return;

    $order = isset($cols['last_seen']) ? 'ORDER BY last_seen DESC' : '';
    $limit = FR_REC_COHORT_LIMIT;
    $matchers = [
        'specialty' => 'same_specialty',
        'city'      => 'same_city',
    ];
    // Организация считается, только если вуз не задан: это один и тот же сигнал.
    $matchers += !empty($me['university_id'])
        ? ['university_id' => 'same_university']
        : ['organization' => 'same_organization'];

    foreach ($matchers as $field => $signal) {
        $value = trim((string)($me[$field] ?? ''));
        if ($value === '') continue;
        $rows = frRecRows($pdo, "SELECT id FROM users WHERE {$field} = ? AND id != ? {$order} LIMIT {$limit}", [$value, $userId]);
        foreach ($rows as $row) {
            frRecAdd($signals, (int)$row['id'], $signal, 1.0);
        }
    }

    frRecSharedInterests($pdo, $userId, $me, $signals);
}

function frRecSharedInterests(PDO $pdo, int $userId, array $me, array &$signals): void
{
    $mine = [];
    foreach (['interest1', 'interest2', 'interest3'] as $field) {
        $name = mb_strtolower(trim((string)($me[$field] ?? '')));
        if ($name !== '') $mine[$name] = true;
    }
    $hasTable = frRecTableExists($pdo, 'user_interests');
    if ($hasTable) {
        foreach (frRecRows($pdo, 'SELECT interest_name FROM user_interests WHERE user_id = ?', [$userId]) as $row) {
            $name = mb_strtolower(trim((string)$row['interest_name']));
            if ($name !== '') $mine[$name] = true;
        }
    }
    if (!$mine) return;
    $names = array_keys($mine);
    $ph = frRecPlaceholders($names);
    $limit = FR_REC_COHORT_LIMIT * 3;

    $pairs = [];
    if ($hasTable) {
        foreach (frRecRows($pdo, "SELECT user_id AS uid, interest_name AS name FROM user_interests
            WHERE interest_name IN ($ph) AND user_id != ? LIMIT {$limit}", array_merge($names, [$userId])) as $row) {
            $pairs[(int)$row['uid']][mb_strtolower(trim((string)$row['name']))] = true;
        }
    }
    if (isset(frRecUserColumns($pdo)['interest1'])) {
        $rows = frRecRows($pdo, "SELECT id AS uid, interest1, interest2, interest3 FROM users
            WHERE (interest1 IN ($ph) OR interest2 IN ($ph) OR interest3 IN ($ph)) AND id != ? LIMIT {$limit}",
            array_merge($names, $names, $names, [$userId]));
        foreach ($rows as $row) {
            foreach (['interest1', 'interest2', 'interest3'] as $field) {
                $name = mb_strtolower(trim((string)($row[$field] ?? '')));
                if (isset($mine[$name])) $pairs[(int)$row['uid']][$name] = true;
            }
        }
    }
    foreach ($pairs as $uid => $set) {
        frRecAdd($signals, (int)$uid, 'shared_interests', (float)count($set));
    }
}

function frRecSignalScore(string $signal, float $value): float
{
    $cfg = FR_REC_SIGNALS[$signal] ?? null;
    if (!$cfg || $value <= 0) return 0.0;
    if ($cfg['k'] <= 0) return (float)$cfg['weight'];
    return $cfg['weight'] * $value / ($value + $cfg['k']);
}

/**
 * Заход кандидата на профиль пользователя только усиливает уже подходящего человека.
 * Иначе рекомендация сама выдавала бы, кто и к кому заходил.
 */
function frRecBaseScore(array $values): float
{
    $base = 0.0;
    foreach ($values as $signal => $value) {
        if ($signal === 'profile_visit_in' || $signal === 'recent_active') continue;
        $base += frRecSignalScore($signal, (float)$value);
    }
    if ($base >= FR_REC_INBOUND_BASE_MIN && isset($values['profile_visit_in'])) {
        $base += frRecSignalScore('profile_visit_in', (float)$values['profile_visit_in']);
    }
    if (isset($values['recent_active'])) {
        $base += frRecSignalScore('recent_active', (float)$values['recent_active']);
    }
    return $base;
}

function frRecActivityFactor(?int $daysSinceSeen): float
{
    if ($daysSinceSeen === null) return 0.7;
    if ($daysSinceSeen <= 7) return 1.1;
    if ($daysSinceSeen <= 30) return 1.0;
    if ($daysSinceSeen <= 90) return 0.8;
    return 0.6;
}

/** Доля принятых заявок со сглаживанием: у новичка без истории множитель 1. */
function frRecAcceptFactor(int $accepted, int $received): float
{
    $rate = ($accepted + 2) / ($received + 4);
    return 0.75 + 0.5 * $rate;
}

/** Первые три показа бесплатно, дальше кандидат постепенно уступает место другим. */
function frRecFatigueFactor(int $shownDays): float
{
    return max(0.4, pow(0.85, max(0, $shownDays - 3)));
}

function frRecEnsureImpressions(PDO $pdo): void
{
    static $done = false;
    if ($done) return;
    $done = true;
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS friend_rec_impressions (
            user_id       INT NOT NULL,
            candidate_id  INT NOT NULL,
            shown_count   INT NOT NULL DEFAULT 1,
            last_shown_at DATETIME NOT NULL,
            PRIMARY KEY (user_id, candidate_id),
            KEY idx_fri_candidate (candidate_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } catch (Throwable $e) {
        error_log('frRecEnsureImpressions: ' . $e->getMessage());
    }
}

/** Повторный показ в течение 12 часов не считается. Через 30 дней без показов счёт начинается заново. */
function frRecRecordImpressions(PDO $pdo, int $userId, array $candidateIds): void
{
    if (!$candidateIds) return;
    try {
        $stmt = $pdo->prepare("
            INSERT INTO friend_rec_impressions (user_id, candidate_id, shown_count, last_shown_at)
            VALUES (?, ?, 1, NOW())
            ON DUPLICATE KEY UPDATE
                shown_count = CASE
                    WHEN last_shown_at < DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1
                    WHEN last_shown_at < DATE_SUB(NOW(), INTERVAL 12 HOUR) THEN shown_count + 1
                    ELSE shown_count
                END,
                last_shown_at = CASE
                    WHEN last_shown_at < DATE_SUB(NOW(), INTERVAL 12 HOUR) THEN NOW()
                    ELSE last_shown_at
                END
        ");
        foreach ($candidateIds as $candidateId) {
            $stmt->execute([$userId, (int)$candidateId]);
        }
    } catch (Throwable $e) {
        error_log('frRecRecordImpressions: ' . $e->getMessage());
    }
}

/** Карточки, поправки и отсев удалённых, заблокированных и организаций. */
function frRecLoadCandidates(PDO $pdo, int $userId, array $ids): array
{
    if (!$ids) return [];
    $cols = frRecUserColumns($pdo);
    $ph = frRecPlaceholders($ids);
    $seen = isset($cols['last_seen']) ? 'TIMESTAMPDIFF(DAY, last_seen, UTC_TIMESTAMP())' : 'NULL';
    $where = '';
    if (isset($cols['is_deleted'])) $where .= ' AND is_deleted = 0';
    if (isset($cols['is_banned']))  $where .= ' AND is_banned = 0';
    if (isset($cols['role']))       $where .= " AND (role IS NULL OR role NOT IN ('university', 'company'))";
    $orgSel = isset($cols['organization']) ? 'organization' : 'NULL AS organization';
    $citySel = isset($cols['city']) ? 'city' : 'NULL AS city';

    $users = [];
    foreach (frRecRows($pdo, "
        SELECT id, first_name, last_name, avatar, is_verified, {$orgSel}, {$citySel}, {$seen} AS days_since_seen
        FROM users WHERE id IN ($ph){$where}
    ", $ids) as $row) {
        $row['accepted'] = 0;
        $row['received'] = 0;
        $row['shown'] = 0;
        $users[(int)$row['id']] = $row;
    }
    if (!$users) return [];

    foreach (frRecRows($pdo, "
        SELECT to_id AS uid, SUM(status = 'accepted') AS accepted, COUNT(*) AS received
        FROM friend_requests WHERE to_id IN ($ph) AND status != 'pending' GROUP BY to_id
    ", $ids) as $row) {
        $uid = (int)$row['uid'];
        if (isset($users[$uid])) {
            $users[$uid]['accepted'] = (int)$row['accepted'];
            $users[$uid]['received'] = (int)$row['received'];
        }
    }

    if (frRecTableExists($pdo, 'friend_rec_impressions')) {
        foreach (frRecRows($pdo, "
            SELECT candidate_id AS uid, shown_count FROM friend_rec_impressions
            WHERE user_id = ? AND candidate_id IN ($ph)
              AND last_shown_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
        ", array_merge([$userId], $ids)) as $row) {
            $uid = (int)$row['uid'];
            if (isset($users[$uid])) $users[$uid]['shown'] = (int)$row['shown_count'];
        }
    }
    return $users;
}

/** Сигналы, построенные на действиях кандидата: при его отказе от учёта активности они не используются. */
const FR_REC_BEHAVIOR_SIGNALS = ['messages', 'profile_visit_in', 'engagement_in', 'co_engagement'];

/**
 * Если пользователь отказался от учёта активности, его заходы, переписка, реакции и время чтения
 * не используются: остаются граф друзей, общие группы и профиль.
 */
function frRecCollectSignals(PDO $pdo, int $userId, array $friendIds): array
{
    $withBehavior = !mfRecActivityOptedOut($pdo, $userId);
    $signals = [];
    frRecMutualFriends($pdo, $userId, $friendIds, $signals);
    if ($withBehavior) {
        frRecProfileVisits($pdo, $userId, $signals);
        frRecPostEngagement($pdo, $userId, $signals);
        frRecPostAttention($pdo, $userId, $signals);
        frRecMessages($pdo, $userId, $signals);
    }
    frRecSharedGroups($pdo, $userId, $signals, $withBehavior);
    frRecProfileMatches($pdo, $userId, $signals);

    foreach (mfRecOptedOutIds($pdo) as $uid) {
        if (!isset($signals[$uid])) continue;
        $signals[$uid] = array_diff_key($signals[$uid], array_flip(FR_REC_BEHAVIOR_SIGNALS));
        if (!$signals[$uid]) unset($signals[$uid]);
    }
    return $signals;
}

/** Холодный старт: подходящих кандидатов нет, показываем немного недавно активных людей. */
function frRecAddColdStart(PDO $pdo, int $userId, array &$signals, int $limit): void
{
    $cols = frRecUserColumns($pdo);
    if (!isset($cols['last_seen'])) return;
    foreach (frRecRows($pdo, "SELECT id FROM users WHERE id != ? AND last_seen IS NOT NULL
        ORDER BY last_seen DESC LIMIT " . max(30, $limit * 5), [$userId]) as $row) {
        frRecAdd($signals, (int)$row['id'], 'recent_active', 1.0);
    }
}

/** Внутренний рейтинг: [uid => ['score' => float, 'user' => array]] по убыванию. */
function frRecRank(PDO $pdo, int $userId, int $limit): array
{
    $exclude = array_flip(frRecExcludeIds($pdo, $userId));
    $friendIds = frGetFriendIds($pdo, $userId);
    $signals = array_diff_key(frRecCollectSignals($pdo, $userId, $friendIds), $exclude);

    $base = [];
    foreach ($signals as $uid => $values) {
        $score = frRecBaseScore($values);
        if ($score >= FR_REC_MIN_SCORE) $base[(int)$uid] = $score;
    }

    // Лучше короткий список, чем случайные люди: добираем, только если подходящих нет совсем.
    $isColdStart = !$base;
    if ($isColdStart) {
        $cold = [];
        frRecAddColdStart($pdo, $userId, $cold, $limit);
        foreach (array_diff_key($cold, $exclude) as $uid => $values) {
            $base[(int)$uid] = frRecBaseScore($values);
        }
    }
    arsort($base);
    $pool = array_slice($base, 0, FR_REC_RERANK_POOL, true);
    $users = frRecLoadCandidates($pdo, $userId, array_keys($pool));

    $ranked = [];
    foreach ($pool as $uid => $score) {
        if (!isset($users[$uid])) continue;
        $u = $users[$uid];
        $days = $u['days_since_seen'] === null ? null : (int)$u['days_since_seen'];
        $score *= frRecActivityFactor($days)
            * frRecAcceptFactor((int)$u['accepted'], (int)$u['received'])
            * frRecFatigueFactor((int)$u['shown']);
        $ranked[$uid] = ['score' => $score, 'user' => $u];
    }
    uksort($ranked, function ($a, $b) use ($ranked) {
        return [$ranked[$b]['score'], $a] <=> [$ranked[$a]['score'], $b];
    });
    return $isColdStart ? array_slice($ranked, 0, FR_REC_COLD_START_LIMIT, true) : $ranked;
}

function frGetRecommendations(PDO $pdo, int $userId, int $limit = 12): array
{
    $limit = max(1, min(30, $limit));
    frRecEnsureImpressions($pdo);

    $top = array_slice(frRecRank($pdo, $userId, $limit), 0, $limit, true);
    if (!$top) {
        return ['recommendations' => []];
    }

    $topIds = array_keys($top);
    $badgeMap = mfComputeUserBadgesBatch($pdo, $topIds);
    frRecRecordImpressions($pdo, $userId, $topIds);

    $recommendations = [];
    foreach ($top as $uid => $item) {
        $u = $item['user'];
        $recommendations[] = [
            'id'          => (int)$u['id'],
            'first_name'  => $u['first_name'],
            'last_name'   => $u['last_name'],
            'avatar'      => $u['avatar'],
            'is_verified' => (bool)$u['is_verified'],
            'organization'=> $u['organization'] ?? null,
            'city'        => $u['city'] ?? null,
            'badges'      => $badgeMap[$uid] ?? mfBuildBadgePayload([]),
        ];
    }

    return ['recommendations' => $recommendations];
}
