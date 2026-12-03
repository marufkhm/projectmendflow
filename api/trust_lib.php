<?php
/**
 * Sprint 7, Абылай: Trust & Safety — фейковые аккаунты и боты.
 *
 * Три уровня защиты:
 *  1. Регистрация: ловушка для ботов (скрытое поле), подписанный токен формы
 *     с минимальным временем заполнения и одноразовым использованием, одноразовые почты.
 *  2. Действия: лимиты на аккаунт (не на IP) для постов, комментариев, сообщений и заявок
 *     в друзья, строже для новых и подозрительных аккаунтов; запрет на один и тот же текст подряд.
 *  3. Оценка риска аккаунта 0–100 по объяснимым правилам. Оценка никого не банит сама:
 *     она ужесточает лимиты и ставит аккаунт в очередь модератора «Фейки и боты».
 */
// Функции БД (tableColumns, mfClientIp, userIsActiveSql…) берутся из db.php, который подключают эндпоинты.
// Здесь только config.php, чтобы токен формы можно было проверять без подключения к БД (тесты).
require_once __DIR__ . '/config.php';

const MF_TRUST_MIN_FILL_SEC    = 3;      // быстрее человек форму не заполнит
const MF_TRUST_TOKEN_TTL       = 7200;   // токен формы живёт 2 часа
const MF_TRUST_FAST_FILL_MS    = 6000;   // прошёл порог, но подозрительно быстро
const MF_TRUST_NEW_ACCOUNT_SEC = 86400;  // «новый аккаунт» — первые сутки
const MF_TRUST_DUP_MAX         = 3;      // один и тот же текст не больше 3 раз в час
const MF_TRUST_DUP_MIN_LEN     = 20;     // короткие «ок», «спасибо» не считаем
const MF_TRUST_LEVEL_WATCH     = 30;
const MF_TRUST_LEVEL_SUSPECT   = 60;

/** [обычный лимит, строгий лимит, окно в секундах] */
const MF_TRUST_LIMITS = [
    'post'           => [10, 3, 600],
    'comment'        => [30, 8, 600],
    'message'        => [120, 20, 600],
    'friend_request' => [40, 10, 3600],
];

function mfTrustEnsureSchema(PDO $pdo): void
{
    static $done = false;
    if ($done) return;
    $done = true;
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS trust_signups (
            user_id    INT NOT NULL PRIMARY KEY,
            ip_prefix  VARCHAR(48) NOT NULL,
            user_agent VARCHAR(255) NULL,
            fill_ms    INT NULL,
            created_at DATETIME NOT NULL,
            KEY idx_trust_signups_prefix (ip_prefix, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $pdo->exec("CREATE TABLE IF NOT EXISTS trust_events (
            id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            user_id    INT NULL,
            kind       VARCHAR(32) NOT NULL,
            ip_prefix  VARCHAR(48) NULL,
            detail     VARCHAR(255) NULL,
            created_at DATETIME NOT NULL,
            KEY idx_trust_events_kind (kind, created_at),
            KEY idx_trust_events_user (user_id, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $pdo->exec("CREATE TABLE IF NOT EXISTS trust_reviews (
            user_id     INT NOT NULL PRIMARY KEY,
            verdict     ENUM('legit','fake') NOT NULL,
            admin_id    INT NOT NULL,
            note        VARCHAR(255) NULL,
            reviewed_at DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } catch (Throwable $e) {
        error_log('mfTrustEnsureSchema: ' . $e->getMessage());
    }
}

/* ── Общие помощники ─────────────────────────────────────────── */

/** 203.0.113.45 → 203.0.113.0/24, IPv6 → первые 48 бит. Полный адрес не храним. */
function mfTrustIpPrefix(string $ip): string
{
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
        $p = explode('.', $ip);
        return "{$p[0]}.{$p[1]}.{$p[2]}.0/24";
    }
    $bin = @inet_pton($ip);
    if ($bin !== false && strlen($bin) === 16) {
        $net = inet_ntop(substr($bin, 0, 6) . str_repeat("\0", 10));
        return $net . '/48';
    }
    return 'unknown';
}

function mfTrustLogEvent(PDO $pdo, ?int $userId, string $kind, ?string $detail = null): void
{
    mfTrustEnsureSchema($pdo);
    try {
        $pdo->prepare('INSERT INTO trust_events (user_id, kind, ip_prefix, detail, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())')
            ->execute([$userId, $kind, mfTrustIpPrefix(mfClientIp()), $detail !== null ? mb_substr($detail, 0, 255) : null]);
    } catch (Throwable $e) {}
}

function mfTrustSecret(): string
{
    $s = (string)env('TRUST_FORM_SECRET', '');
    if ($s !== '') return $s;
    // Без отдельного ключа берём значение, известное только серверу (не хранится в репозитории).
    return hash('sha256', 'mf-trust|' . env('DB_PASS', '') . '|' . env('DB_NAME', '') . '|' . env('DB_USER', ''));
}

/* ── 1. Регистрация ──────────────────────────────────────────── */

/** Токен формы: «время выдачи.случайное значение.подпись». */
function mfTrustIssueFormToken(?int $now = null): string
{
    $payload = ($now ?? time()) . '.' . bin2hex(random_bytes(8));
    return $payload . '.' . hash_hmac('sha256', $payload, mfTrustSecret());
}

/**
 * Проверяет токен формы. Возвращает ['ok' => true, 'fill_ms' => ..., 'nonce' => ...]
 * или ['ok' => false, 'kind' => 'signup_no_token' | 'signup_bad_token' | 'signup_too_fast' | 'signup_expired'].
 */
function mfTrustVerifyFormToken(?string $token, ?float $nowMs = null): array
{
    $token = trim((string)$token);
    if ($token === '') return ['ok' => false, 'kind' => 'signup_no_token'];
    $parts = explode('.', $token);
    if (count($parts) !== 3 || !ctype_digit($parts[0]) || !ctype_xdigit($parts[1])) {
        return ['ok' => false, 'kind' => 'signup_bad_token'];
    }
    $expected = hash_hmac('sha256', $parts[0] . '.' . $parts[1], mfTrustSecret());
    if (!hash_equals($expected, $parts[2])) return ['ok' => false, 'kind' => 'signup_bad_token'];

    $nowMs  = $nowMs ?? microtime(true) * 1000;
    $fillMs = (int)round($nowMs - (int)$parts[0] * 1000);
    if ($fillMs < MF_TRUST_MIN_FILL_SEC * 1000) return ['ok' => false, 'kind' => 'signup_too_fast'];
    if ($fillMs > MF_TRUST_TOKEN_TTL * 1000)    return ['ok' => false, 'kind' => 'signup_expired'];
    return ['ok' => true, 'fill_ms' => $fillMs, 'nonce' => $parts[1]];
}

function mfTrustDisposableDomains(): array
{
    static $list = null;
    if ($list !== null) return $list;
    $list = [];
    $file = __DIR__ . '/data/disposable_email_domains.txt';
    if (is_readable($file)) {
        foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
            $line = strtolower(trim($line));
            if ($line !== '' && $line[0] !== '#') $list[$line] = true;
        }
    }
    return $list;
}

/** Одноразовая почта: домен или любой его родительский домен есть в списке. */
function mfTrustIsDisposableEmail(string $email): bool
{
    $at = strrpos($email, '@');
    if ($at === false) return false;
    $domain = strtolower(substr($email, $at + 1));
    $list = mfTrustDisposableDomains();
    $labels = explode('.', $domain);
    for ($i = 0; $i < count($labels) - 1; $i++) {
        if (isset($list[implode('.', array_slice($labels, $i))])) return true;
    }
    return false;
}

/** Имя похоже на сгенерированное: цифры, ссылка, одна буква, имя = фамилия. */
function mfTrustNameSuspicious(string $first, string $last): bool
{
    $first = trim($first);
    $last  = trim($last);
    $full  = $first . ' ' . $last;
    if (preg_match('/\d/u', $full)) return true;
    if (preg_match('~https?://|www\.|\.(com|ru|kz|net|io)\b~iu', $full)) return true;
    if ($first !== '' && mb_strlen($first) < 2) return true;
    if ($last !== '' && mb_strtolower($first) === mb_strtolower($last)) return true;
    return false;
}

/**
 * Проверка перед созданием аккаунта. null — можно регистрировать,
 * иначе ['error' => текст, 'code' => HTTP-код, 'kind' => причина].
 * Каждый отказ пишется в trust_events (без почты и без полного IP).
 */
function mfTrustCheckSignup(PDO $pdo, array $data, string $email): ?array
{
    mfTrustEnsureSchema($pdo);
    $generic = 'Не удалось создать аккаунт. Обновите страницу и попробуйте ещё раз.';

    if (trim((string)($data['contact_note'] ?? '')) !== '') {
        mfTrustLogEvent($pdo, null, 'signup_honeypot');
        return ['error' => $generic, 'code' => 400, 'kind' => 'signup_honeypot'];
    }

    $tok = mfTrustVerifyFormToken($data['form_token'] ?? null);
    if (!$tok['ok']) {
        mfTrustLogEvent($pdo, null, $tok['kind']);
        $msg = $tok['kind'] === 'signup_too_fast'
            ? 'Форма отправлена слишком быстро. Подождите пару секунд и нажмите ещё раз.'
            : $generic;
        return ['error' => $msg, 'code' => 400, 'kind' => $tok['kind']];
    }

    // Один токен — одна регистрация: бот не может получить токен один раз и использовать его снова.
    try {
        $st = $pdo->prepare("SELECT 1 FROM trust_events WHERE kind = 'signup_token_used' AND detail = ? LIMIT 1");
        $st->execute([$tok['nonce']]);
        if ($st->fetchColumn()) {
            mfTrustLogEvent($pdo, null, 'signup_token_reuse');
            return ['error' => $generic, 'code' => 400, 'kind' => 'signup_token_reuse'];
        }
    } catch (Throwable $e) {}

    if (mfTrustIsDisposableEmail($email)) {
        mfTrustLogEvent($pdo, null, 'signup_disposable');
        return ['error' => 'Регистрация с одноразовой почтой недоступна. Укажите постоянный адрес.', 'code' => 400, 'kind' => 'signup_disposable'];
    }

    mfTrustLogEvent($pdo, null, 'signup_token_used', $tok['nonce']);
    $GLOBALS['mf_trust_fill_ms'] = $tok['fill_ms'];
    return null;
}

/** Вызывается после INSERT нового пользователя. */
function mfTrustRecordSignup(PDO $pdo, int $userId): void
{
    mfTrustEnsureSchema($pdo);
    try {
        $pdo->prepare('INSERT IGNORE INTO trust_signups (user_id, ip_prefix, user_agent, fill_ms, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())')
            ->execute([
                $userId,
                mfTrustIpPrefix(mfClientIp()),
                mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255),
                $GLOBALS['mf_trust_fill_ms'] ?? null,
            ]);
    } catch (Throwable $e) {}
}

/* ── 2. Лимиты действий ──────────────────────────────────────── */

function mfTrustNormalizeText(string $text): string
{
    $t = mb_strtolower(trim($text));
    $t = preg_replace('/\s+/u', ' ', $t);
    return (string)$t;
}

/** Сколько записей rate_limits у аккаунта по ключу за окно. */
function mfTrustCountHits(PDO $pdo, string $key, string $action, int $windowSec): int
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM rate_limits WHERE ip = ? AND action = ? AND hit_at >= ?');
    $st->execute([$key, $action, date('Y-m-d H:i:s', time() - $windowSec)]);
    return (int)$st->fetchColumn();
}

/**
 * Проверяет действие пользователя. null — разрешено (и засчитано),
 * иначе ['error' => ..., 'code' => 429, 'kind' => ...].
 */
function mfTrustGuard(PDO $pdo, int $userId, string $action, string $text = ''): ?array
{
    if (!isset(MF_TRUST_LIMITS[$action]) || $userId <= 0) return null;
    try {
        checkRateLimitTableReady($pdo);
        [$normal, $strict, $window] = MF_TRUST_LIMITS[$action];
        $profile = mfTrustProfile($pdo, $userId);
        $limit   = $profile['strict'] ? $strict : $normal;
        $key     = 'u:' . $userId;

        if (mfTrustCountHits($pdo, $key, 'trust:' . $action, $window) >= $limit) {
            mfTrustLogEvent($pdo, $userId, 'rate_' . $action, "limit {$limit}/{$window}s" . ($profile['strict'] ? ' strict' : ''));
            $msg = $profile['strict']
                ? 'Новым аккаунтам доступно меньше действий подряд. Подождите немного и попробуйте снова.'
                : 'Слишком много действий подряд. Подождите немного и попробуйте снова.';
            return ['error' => $msg, 'code' => 429, 'kind' => 'rate_' . $action];
        }

        $dupAction = null;
        $norm = mfTrustNormalizeText($text);
        if ($action !== 'friend_request' && mb_strlen($norm) >= MF_TRUST_DUP_MIN_LEN) {
            $dupAction = 'dup:' . sha1($norm);
            if (mfTrustCountHits($pdo, $key, $dupAction, 3600) >= MF_TRUST_DUP_MAX) {
                mfTrustLogEvent($pdo, $userId, 'dup_text', $action);
                return ['error' => 'Один и тот же текст отправлен слишком много раз. Похоже на рассылку.', 'code' => 429, 'kind' => 'dup_text'];
            }
        }

        $now = date('Y-m-d H:i:s');
        $ins = $pdo->prepare('INSERT INTO rate_limits (ip, action, hit_at) VALUES (?, ?, ?)');
        $ins->execute([$key, 'trust:' . $action, $now]);
        if ($dupAction) $ins->execute([$key, $dupAction, $now]);
    } catch (Throwable $e) {
        error_log('mfTrustGuard: ' . $e->getMessage());
    }
    return null;
}

/** Для эндпоинтов: при отказе сразу отвечает 429 и завершает запрос. */
function mfTrustGuardOrExit(PDO $pdo, int $userId, string $action, string $text = ''): void
{
    $err = mfTrustGuard($pdo, $userId, $action, $text);
    if (!$err) return;
    while (ob_get_level() > 0) ob_end_clean();
    http_response_code($err['code']);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $err['error'], 'trust_block' => $err['kind']], JSON_UNESCAPED_UNICODE);
    exit;
}

function checkRateLimitTableReady(PDO $pdo): void
{
    static $done = false;
    if ($done) return;
    $done = true;
    $pdo->exec("CREATE TABLE IF NOT EXISTS `rate_limits` (
        `id`     BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        `ip`     VARCHAR(45) NOT NULL,
        `action` VARCHAR(64) NOT NULL,
        `hit_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX `idx_rl_ip_action` (`ip`, `action`, `hit_at`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

/**
 * Строгий режим: аккаунту меньше суток или оценка «подозрительный».
 * Аккаунт, который модератор отметил как настоящий, всегда в обычном режиме.
 */
function mfTrustProfile(PDO $pdo, int $userId): array
{
    static $cache = [];
    if (isset($cache[$userId])) return $cache[$userId];
    $facts = mfTrustFacts($pdo, $userId);
    if (!$facts) return $cache[$userId] = ['strict' => false, 'score' => 0, 'level' => 'ok'];
    $res = mfTrustScoreFromFacts($facts);
    $strict = $res['level'] !== 'trusted'
        && ($facts['age_hours'] < MF_TRUST_NEW_ACCOUNT_SEC / 3600 || $res['level'] === 'suspect');
    return $cache[$userId] = ['strict' => $strict, 'score' => $res['score'], 'level' => $res['level']];
}

/* ── 3. Оценка риска ─────────────────────────────────────────── */

/** Собирает факты об аккаунте из базы. null — пользователя нет. */
function mfTrustFacts(PDO $pdo, int $userId): ?array
{
    return mfTrustFactsBulk($pdo, [$userId])[$userId] ?? null;
}

/**
 * Факты сразу для многих аккаунтов: фиксированное число запросов (~10) на всю очередь,
 * а не по 10 запросов на каждого. Ключ результата — id пользователя.
 */
function mfTrustFactsBulk(PDO $pdo, array $userIds): array
{
    mfTrustEnsureSchema($pdo);
    $ids = array_values(array_unique(array_filter(array_map('intval', $userIds), static fn($i) => $i > 0)));
    if (!$ids) return [];
    $in = implode(',', $ids);

    // Каждый запрос в try: на старой базе части таблиц может не быть, тогда признак равен 0.
    $pairs = static function (string $sql) use ($pdo): array {
        $out = [];
        try {
            foreach ($pdo->query($sql)->fetchAll(PDO::FETCH_NUM) as $r) $out[(int)$r[0]] = array_slice($r, 1);
        } catch (Throwable $e) {}
        return $out;
    };

    $cols = tableColumns('users');
    $sel = ['id', 'first_name', 'last_name', 'email', 'created_at'];
    foreach (['avatar', 'bio', 'specialty', 'interest1', 'email_verified_at', 'role'] as $c) {
        if (in_array($c, $cols, true)) $sel[] = $c;
    }
    $users = [];
    foreach ($pdo->query('SELECT ' . implode(', ', $sel) . ", TIMESTAMPDIFF(MINUTE, created_at, NOW()) AS age_min FROM users WHERE id IN ({$in})")
                 ->fetchAll(PDO::FETCH_ASSOC) as $u) {
        $users[(int)$u['id']] = $u;
    }
    if (!$users) return [];

    $signups = $pairs("SELECT user_id, fill_ms FROM trust_signups WHERE user_id IN ({$in})");
    $cluster = $pairs("SELECT a.user_id, COUNT(b.user_id) FROM trust_signups a
        JOIN trust_signups b ON b.ip_prefix = a.ip_prefix AND b.user_id <> a.user_id
         AND b.created_at BETWEEN a.created_at - INTERVAL 1 DAY AND a.created_at + INTERVAL 1 DAY
        WHERE a.user_id IN ({$in}) AND a.ip_prefix <> 'unknown' GROUP BY a.user_id");
    $fr = $pairs("SELECT from_id, COUNT(*), SUM(status = 'accepted') FROM friend_requests
        WHERE from_id IN ({$in}) AND created_at >= NOW() - INTERVAL 30 DAY GROUP BY from_id");
    $guard = $pairs("SELECT user_id, COUNT(*) FROM trust_events WHERE user_id IN ({$in})
        AND (kind LIKE 'rate\\_%' OR kind = 'dup_text') AND created_at >= UTC_TIMESTAMP() - INTERVAL 7 DAY GROUP BY user_id");

    // Жалобы на сам профиль и на его посты, комментарии и сообщения: считаем разных авторов жалоб.
    $reportParts = ["SELECT target_id AS author, reporter_id, reason FROM reports WHERE target_type = 'user' AND target_id IN ({$in})"];
    foreach ([['posts', 'post', 'user_id'], ['comments', 'comment', 'user_id'], ['messages', 'message', 'from_id']] as [$tbl, $type, $col]) {
        try {
            $pdo->query("SELECT 1 FROM {$tbl} LIMIT 0");
            $reportParts[] = "SELECT t.{$col}, r.reporter_id, r.reason FROM reports r JOIN {$tbl} t ON t.id = r.target_id
                WHERE r.target_type = '{$type}' AND t.{$col} IN ({$in})";
        } catch (Throwable $e) {}
    }
    $reports = $pairs('SELECT author, COUNT(DISTINCT reporter_id), COUNT(DISTINCT CASE WHEN reason = \'fake\' THEN reporter_id END)
        FROM (' . implode(' UNION ALL ', $reportParts) . ') x GROUP BY author');

    $newIds = array_keys(array_filter($users, static fn($u) => (int)$u['age_min'] < 24 * 60));
    $posts = $comments = [];
    if ($newIds) {
        $newIn = implode(',', $newIds);
        $posts    = $pairs("SELECT user_id, COUNT(*) FROM posts WHERE user_id IN ({$newIn}) GROUP BY user_id");
        $comments = $pairs("SELECT user_id, COUNT(*) FROM comments WHERE user_id IN ({$newIn}) GROUP BY user_id");
    }
    $reviews = $pairs("SELECT user_id, verdict FROM trust_reviews WHERE user_id IN ({$in})");

    $out = [];
    foreach ($users as $id => $u) {
        $frSent = (int)($fr[$id][0] ?? 0);
        $early = 0;
        if ((int)$u['age_min'] < 24 * 60) {
            $early = $frSent + (int)($posts[$id][0] ?? 0) + (int)($comments[$id][0] ?? 0);
        }
        $out[$id] = [
            'user_id'          => $id,
            'age_hours'        => round(((int)$u['age_min']) / 60, 1),
            'email_verified'   => !array_key_exists('email_verified_at', $u) || !empty($u['email_verified_at']),
            'disposable_email' => mfTrustIsDisposableEmail((string)$u['email']),
            'has_avatar'       => !empty($u['avatar']),
            'has_profile_text' => !empty($u['bio']) || !empty($u['specialty']) || !empty($u['interest1']),
            'name_suspicious'  => ($u['role'] ?? 'student') === 'student' && mfTrustNameSuspicious((string)$u['first_name'], (string)$u['last_name']),
            'fill_ms'          => isset($signups[$id]) && $signups[$id][0] !== null ? (int)$signups[$id][0] : null,
            'signup_cluster'   => (int)($cluster[$id][0] ?? 0),
            'fr_sent_30d'      => $frSent,
            'fr_accepted_30d'  => (int)($fr[$id][1] ?? 0),
            'guard_events_7d'  => (int)($guard[$id][0] ?? 0),
            'reporters'        => (int)($reports[$id][0] ?? 0),
            'fake_reporters'   => (int)($reports[$id][1] ?? 0),
            'early_actions'    => $early,
            'review'           => $reviews[$id][0] ?? null,
        ];
    }
    return $out;
}

/**
 * Чистая функция: факты → оценка 0–100, уровень и список сработавших правил с баллами.
 * Веса заданы экспертно (см. docs/trust-safety.md), на реальных данных не обучались.
 */
function mfTrustScoreFromFacts(array $f): array
{
    $signals = [];
    $add = static function (string $code, string $label, int $points) use (&$signals): void {
        $signals[] = ['code' => $code, 'label' => $label, 'points' => $points];
    };

    if (empty($f['email_verified']))   $add('email_unverified', 'Почта не подтверждена', 10);
    if (!empty($f['disposable_email'])) $add('disposable_email', 'Одноразовая почта', 30);
    if (empty($f['has_avatar']) && empty($f['has_profile_text'])) $add('empty_profile', 'Пустой профиль: нет фото и описания', 10);
    if (!empty($f['name_suspicious']))  $add('name_suspicious', 'Имя похоже на сгенерированное (цифры, ссылка, повтор)', 10);
    if (isset($f['fill_ms']) && $f['fill_ms'] !== null && $f['fill_ms'] < MF_TRUST_FAST_FILL_MS) {
        $add('fast_signup', 'Форма регистрации заполнена за ' . round($f['fill_ms'] / 1000, 1) . ' с', 10);
    }

    $cluster = (int)($f['signup_cluster'] ?? 0);
    // Общая подсеть — обычное дело для студентов (Wi-Fi университета), поэтому признак слабый.
    if ($cluster >= 6)     $add('signup_cluster', "Ещё {$cluster} регистраций из той же подсети за сутки (возможен общий Wi-Fi)", 20);
    elseif ($cluster >= 3) $add('signup_cluster', "Ещё {$cluster} регистрации из той же подсети за сутки (возможен общий Wi-Fi)", 15);

    $sent = (int)($f['fr_sent_30d'] ?? 0);
    $acc  = (int)($f['fr_accepted_30d'] ?? 0);
    if ($sent >= 10 && $acc / $sent < 0.2) {
        $add('friend_spam', "Заявки в друзья: принято {$acc} из {$sent} за 30 дней", 20);
    }

    $guard = (int)($f['guard_events_7d'] ?? 0);
    // Упереться в лимит может и живой человек, поэтому вес небольшой: 5 за случай, не больше 20.
    if ($guard > 0) $add('guard_blocks', "Срабатывания антиспама за 7 дней: {$guard}", min(20, 5 * $guard));

    $rep = (int)($f['reporters'] ?? 0);
    if ($rep >= 3)     $add('reports', "Жалобы от {$rep} разных пользователей", 25);
    elseif ($rep >= 1) $add('reports', 'Жалобы от ' . $rep . ($rep === 1 ? ' пользователя' : ' пользователей'), 10);

    $fake = (int)($f['fake_reporters'] ?? 0);
    if ($fake >= 2)     $add('fake_reports', "«Фейк или бот»: жалобы от {$fake} пользователей", 25);
    elseif ($fake >= 1) $add('fake_reports', '«Фейк или бот»: жалоба от 1 пользователя', 15);

    if ((float)($f['age_hours'] ?? 999) < 24 && (int)($f['early_actions'] ?? 0) >= 5) {
        $add('early_burst', 'Много действий в первые сутки: ' . (int)$f['early_actions'], 10);
    }

    $score = min(100, array_sum(array_column($signals, 'points')));
    if (($f['review'] ?? null) === 'legit') {
        $level = 'trusted';
    } elseif ($score >= MF_TRUST_LEVEL_SUSPECT) {
        $level = 'suspect';
    } elseif ($score >= MF_TRUST_LEVEL_WATCH) {
        $level = 'watch';
    } else {
        $level = 'ok';
    }
    return ['score' => $score, 'level' => $level, 'signals' => $signals];
}

/**
 * Очередь модератора: недавние аккаунты, аккаунты с срабатываниями антиспама и с жалобами.
 * Исключены забаненные, удалённые, сотрудники платформы и уже проверенные модератором.
 */
function mfTrustQueue(PDO $pdo, int $limit = 100, int $minScore = MF_TRUST_LEVEL_WATCH): array
{
    mfTrustEnsureSchema($pdo);
    ensureReportsSchema();
    $active = userIsActiveSql('u');
    $sql = "SELECT u.id FROM users u
        LEFT JOIN trust_reviews tr ON tr.user_id = u.id
        WHERE {$active} AND tr.user_id IS NULL
          AND u.role NOT IN ('admin','moderator','backoffice')
          AND (   u.created_at >= NOW() - INTERVAL 14 DAY
               OR u.id IN (SELECT user_id FROM trust_events WHERE user_id IS NOT NULL AND created_at >= UTC_TIMESTAMP() - INTERVAL 14 DAY)
               OR u.id IN (SELECT target_id FROM reports WHERE target_type = 'user'))
        ORDER BY u.id DESC LIMIT 300";
    $ids = $pdo->query($sql)->fetchAll(PDO::FETCH_COLUMN);

    $rows = [];
    foreach (mfTrustFactsBulk($pdo, $ids) as $id => $facts) {
        $res = mfTrustScoreFromFacts($facts);
        if ($res['score'] < $minScore) continue;
        $rows[] = ['user_id' => (int)$id, 'facts' => $facts] + $res;
    }
    usort($rows, static fn($a, $b) => $b['score'] <=> $a['score'] ?: $b['user_id'] <=> $a['user_id']);
    $rows = array_slice($rows, 0, $limit);

    if ($rows) {
        $in = implode(',', array_map(static fn($r) => (int)$r['user_id'], $rows));
        $info = [];
        foreach ($pdo->query("SELECT id, first_name, last_name, email, avatar, created_at FROM users WHERE id IN ({$in})") as $u) {
            $info[(int)$u['id']] = $u;
        }
        foreach ($rows as &$r) {
            $u = $info[$r['user_id']] ?? [];
            $r['name']       = trim(($u['first_name'] ?? '') . ' ' . ($u['last_name'] ?? '')) ?: 'Участник';
            $r['email']      = $u['email'] ?? null;
            $r['avatar']     = $u['avatar'] ?? null;
            $r['created_at'] = utcDate($u['created_at'] ?? null);
        }
        unset($r);
    }
    return $rows;
}

/** Сводка за 7 дней: сколько регистраций остановлено и по какой причине, сколько действий заблокировано. */
function mfTrustStats(PDO $pdo): array
{
    mfTrustEnsureSchema($pdo);
    $out = ['signup_blocked' => [], 'signup_blocked_total' => 0, 'action_blocked' => [], 'action_blocked_total' => 0, 'signups_ok' => 0];
    $rows = $pdo->query("SELECT kind, COUNT(*) AS n FROM trust_events
        WHERE created_at >= UTC_TIMESTAMP() - INTERVAL 7 DAY GROUP BY kind")->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as $r) {
        $n = (int)$r['n'];
        if ($r['kind'] === 'signup_token_used') {
            $out['signups_ok'] = $n;
        } elseif (strncmp($r['kind'], 'signup_', 7) === 0) {
            $out['signup_blocked'][$r['kind']] = $n;
            $out['signup_blocked_total'] += $n;
        } else {
            $out['action_blocked'][$r['kind']] = $n;
            $out['action_blocked_total'] += $n;
        }
    }
    return $out;
}

/** Решение модератора. fake — бан с причиной, legit — аккаунт выходит из очереди и из строгого режима. */
function mfTrustReview(PDO $pdo, int $adminId, int $userId, string $verdict, string $note = ''): array
{
    if (!in_array($verdict, ['legit', 'fake'], true)) return ['ok' => false, 'error' => 'verdict: legit или fake'];
    if ($userId <= 0 || $userId === $adminId) return ['ok' => false, 'error' => 'Неверный пользователь'];
    mfTrustEnsureSchema($pdo);
    $exists = $pdo->prepare('SELECT 1 FROM users WHERE id = ?');
    $exists->execute([$userId]);
    if (!$exists->fetchColumn()) return ['ok' => false, 'error' => 'Пользователь не найден'];

    $facts = mfTrustFacts($pdo, $userId);
    $score = $facts ? mfTrustScoreFromFacts($facts)['score'] : null;
    $note  = mb_substr(trim($note), 0, 255);

    $pdo->prepare('INSERT INTO trust_reviews (user_id, verdict, admin_id, note, reviewed_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())
        ON DUPLICATE KEY UPDATE verdict = VALUES(verdict), admin_id = VALUES(admin_id), note = VALUES(note), reviewed_at = VALUES(reviewed_at)')
        ->execute([$userId, $verdict, $adminId, $note !== '' ? $note : null]);

    require_once __DIR__ . '/moderation_lib.php';
    $details = "score {$score}" . ($note !== '' ? "; {$note}" : '');
    if ($verdict === 'fake') {
        mfPlatformBanUser($pdo, $adminId, $userId, 'Фейковый аккаунт или бот' . ($note !== '' ? ": {$note}" : ''));
        mfModerationLog($pdo, $adminId, 'trust_fake', 'user', $userId, $details);
    } else {
        mfModerationLog($pdo, $adminId, 'trust_legit', 'user', $userId, $details);
    }
    return ['ok' => true, 'verdict' => $verdict, 'score' => $score];
}
