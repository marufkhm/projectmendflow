<?php
/**
 * admin_overview_lib.php — данные экрана «Обзор» в панели модерации.
 *
 * Только агрегаты: ни идентификаторов, ни имён, ни содержимого. Личные сообщения
 * считаются через COUNT и DISTINCT from_id, поле content не читается.
 * Время в БД хранится в UTC (db.php: SET time_zone = '+00:00'), дни считаются по UTC.
 */

const MF_OVERVIEW_PERIODS = [7, 30, 91];

/** Таблицы, по которым пользователь считается активным в этот день: таблица => колонка автора. */
const MF_OVERVIEW_ACTIVITY = [
    'posts'    => 'user_id',
    'comments' => 'user_id',
    'likes'    => 'user_id',
    'reposts'  => 'user_id',
    'messages' => 'from_id',
];

function mfOvHas(string $table, string $column): bool
{
    return in_array($column, tableColumns($table), true);
}

function mfOvPeriod(PDO $pdo, int $days, int $now): array
{
    $bucketDays = $days >= 91 ? 7 : 1;
    $today = gmdate('Y-m-d', $now);
    $from = gmdate('Y-m-d', strtotime($today . ' UTC') - ($days - 1) * 86400);
    $prevFrom = gmdate('Y-m-d', strtotime($from . ' UTC') - $days * 86400);

    $start = null;
    foreach (['users', 'posts'] as $table) {
        if (!mfOvHas($table, 'created_at')) {
            continue;
        }
        $min = $pdo->query("SELECT MIN(created_at) FROM `{$table}`")->fetchColumn();
        if ($min && ($start === null || $min < $start)) {
            $start = $min;
        }
    }
    $startDay = $start ? substr((string)$start, 0, 10) : null;
    $effective = ($startDay !== null && $startDay > $from) ? $startDay : $from;
    if ($effective > $today) {
        $effective = $today;
    }

    // Корзины считаются от сегодняшнего дня назад: при неделях полными остаются все, кроме, возможно, первой.
    $buckets = [];
    $spanDays = (int)((strtotime($today . ' UTC') - strtotime($effective . ' UTC')) / 86400);
    $count = (int)floor($spanDays / $bucketDays) + 1;
    for ($i = $count - 1; $i >= 0; $i--) {
        $end = strtotime($today . ' UTC') - $i * $bucketDays * 86400;
        $begin = $end - ($bucketDays - 1) * 86400;
        $beginDay = gmdate('Y-m-d', $begin);
        $buckets[] = [
            'from' => $beginDay < $effective ? $effective : $beginDay,
            'to'   => gmdate('Y-m-d', $end),
        ];
    }

    return [
        'days'            => $days,
        'bucket_days'     => $bucketDays,
        'from'            => $from,
        'effective_from'  => $effective,
        'today'           => $today,
        'platform_start'  => $startDay,
        // Сравнивать можно, только если платформа уже работала весь прошлый период.
        'delta_available' => $startDay !== null && $startDay <= $prevFrom,
        'buckets'         => $buckets,
        '_now'            => gmdate('Y-m-d H:i:s', $now),
        '_from_ts'        => $effective . ' 00:00:00',
        '_prev_from_ts'   => $prevFrom . ' 00:00:00',
        // Тот же момент суток N дней назад: идущий день сравнивается с такой же его частью.
        '_prev_to_ts'     => gmdate('Y-m-d H:i:s', $now - $days * 86400),
    ];
}

/** Счётчик по корзинам. null — таблицы или колонки нет, это не то же самое, что ноль. */
function mfOvSeries(PDO $pdo, array $p, string $table, string $col, string $where = ''): ?array
{
    $by = mfOvSeriesBy($pdo, $p, $table, $col, "'all'", $where);
    if ($by === null) {
        return null;
    }
    return $by['all'] ?? array_fill(0, count($p['buckets']), 0);
}

/** Счётчик по корзинам с разбивкой по выражению $groupSql: ключ => массив значений. */
function mfOvSeriesBy(PDO $pdo, array $p, string $table, string $col, string $groupSql, string $where = '', string $valueSql = 'COUNT(*)'): ?array
{
    if (!mfOvHas($table, $col)) {
        return null;
    }
    $n = count($p['buckets']);
    $k = (int)$p['bucket_days'];
    $st = $pdo->prepare(
        "SELECT FLOOR(DATEDIFF(?, `{$col}`) / {$k}) AS b, {$groupSql} AS g, {$valueSql} AS v
         FROM `{$table}`
         WHERE `{$col}` >= ? AND `{$col}` <= ? {$where}
         GROUP BY b, g"
    );
    $st->execute([$p['today'], $p['_from_ts'], $p['_now']]);
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $pos = $n - 1 - (int)$row['b'];
        if ($pos < 0 || $pos >= $n) {
            continue;
        }
        $key = (string)$row['g'];
        $out[$key] = $out[$key] ?? array_fill(0, $n, 0);
        $out[$key][$pos] = (int)$row['v'];
    }
    return $out;
}

function mfOvCountRange(PDO $pdo, string $table, string $col, string $from, string $to): ?int
{
    if (!mfOvHas($table, $col)) {
        return null;
    }
    $st = $pdo->prepare("SELECT COUNT(*) FROM `{$table}` WHERE `{$col}` >= ? AND `{$col}` <= ?");
    $st->execute([$from, $to]);
    return (int)$st->fetchColumn();
}

/** Подзапрос (user_id, at) по всем действиям пользователей в диапазоне и его параметры. */
function mfOvActivityUnion(string $from, string $to): array
{
    $parts = [];
    $params = [];
    foreach (MF_OVERVIEW_ACTIVITY as $table => $userCol) {
        if (!mfOvHas($table, $userCol) || !mfOvHas($table, 'created_at')) {
            continue;
        }
        $parts[] = "SELECT `{$userCol}` AS user_id, created_at AS at FROM `{$table}` WHERE created_at >= ? AND created_at <= ?";
        $params[] = $from;
        $params[] = $to;
    }
    return [implode(' UNION ALL ', $parts), $params];
}

function mfOvActiveSeries(PDO $pdo, array $p): ?array
{
    [$union, $params] = mfOvActivityUnion($p['_from_ts'], $p['_now']);
    if ($union === '') {
        return null;
    }
    $n = count($p['buckets']);
    $k = (int)$p['bucket_days'];
    $st = $pdo->prepare(
        "SELECT FLOOR(DATEDIFF(?, a.at) / {$k}) AS b, COUNT(DISTINCT a.user_id) AS v FROM ({$union}) a GROUP BY b"
    );
    $st->execute(array_merge([$p['today']], $params));
    $out = array_fill(0, $n, 0);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $pos = $n - 1 - (int)$row['b'];
        if ($pos >= 0 && $pos < $n) {
            $out[$pos] = (int)$row['v'];
        }
    }
    return $out;
}

function mfOvActiveDistinct(PDO $pdo, string $from, string $to): ?int
{
    [$union, $params] = mfOvActivityUnion($from, $to);
    if ($union === '') {
        return null;
    }
    $st = $pdo->prepare("SELECT COUNT(DISTINCT a.user_id) FROM ({$union}) a");
    $st->execute($params);
    return (int)$st->fetchColumn();
}

/** Разбивка за период: [{key, value}] по убыванию. */
function mfOvBreakdown(PDO $pdo, array $p, string $table, string $groupCol, string $dateCol = 'created_at'): ?array
{
    if (!mfOvHas($table, $groupCol) || !mfOvHas($table, $dateCol)) {
        return null;
    }
    $st = $pdo->prepare(
        "SELECT `{$groupCol}` AS k, COUNT(*) AS v FROM `{$table}`
         WHERE `{$dateCol}` >= ? AND `{$dateCol}` <= ?
         GROUP BY k ORDER BY v DESC, k ASC"
    );
    $st->execute([$p['_from_ts'], $p['_now']]);
    return array_map(static function ($r) {
        return ['key' => (string)$r['k'], 'value' => (int)$r['v']];
    }, $st->fetchAll(PDO::FETCH_ASSOC));
}

/** Воронка активации когорты, зарегистрированной за период. Этапы вложены друг в друга. */
function mfOvFunnel(PDO $pdo, array $p): ?array
{
    if (!mfOvHas('users', 'created_at')) {
        return null;
    }
    [$union, $params] = mfOvActivityUnion($p['_from_ts'], $p['_now']);
    $hasVerify = mfOvHas('users', 'email_verified_at');
    $verifySql = $hasVerify ? 'u.email_verified_at IS NOT NULL' : '1';
    $join = $union !== ''
        ? "LEFT JOIN (SELECT user_id, COUNT(DISTINCT DATE(at)) AS d FROM ({$union}) x GROUP BY user_id) a ON a.user_id = u.id"
        : 'LEFT JOIN (SELECT NULL AS user_id, 0 AS d) a ON 0';
    $st = $pdo->prepare(
        "SELECT COUNT(*) AS registered,
                COALESCE(SUM({$verifySql}), 0) AS verified,
                COALESCE(SUM(({$verifySql}) AND COALESCE(a.d, 0) >= 1), 0) AS acted,
                COALESCE(SUM(({$verifySql}) AND COALESCE(a.d, 0) >= 2), 0) AS returned
         FROM users u {$join}
         WHERE u.created_at >= ? AND u.created_at <= ?"
    );
    $st->execute(array_merge($params, [$p['_from_ts'], $p['_now']]));
    $r = $st->fetch(PDO::FETCH_ASSOC) ?: [];
    $stages = [['key' => 'registered', 'value' => (int)($r['registered'] ?? 0)]];
    if ($hasVerify) {
        $stages[] = ['key' => 'verified', 'value' => (int)($r['verified'] ?? 0)];
    }
    $stages[] = ['key' => 'acted', 'value' => (int)($r['acted'] ?? 0)];
    $stages[] = ['key' => 'returned', 'value' => (int)($r['returned'] ?? 0)];
    return $stages;
}

function mfOvQueueRow(PDO $pdo, string $table, string $status): array
{
    if (!mfOvHas($table, 'status')) {
        return ['count' => null, 'oldest_at' => null];
    }
    $st = $pdo->prepare("SELECT COUNT(*) AS c, MIN(created_at) AS m FROM `{$table}` WHERE status = ?");
    $st->execute([$status]);
    $r = $st->fetch(PDO::FETCH_ASSOC) ?: [];
    return [
        'count'     => (int)($r['c'] ?? 0),
        'oldest_at' => !empty($r['m']) ? utcDate($r['m']) : null,
    ];
}

/** Текущая очередь: не зависит от выбранного периода. */
function mfOvQueue(PDO $pdo, int $now): array
{
    $queue = [
        array_merge(['key' => 'reports_new'], mfOvQueueRow($pdo, 'reports', 'new')),
        array_merge(['key' => 'reports_reviewed'], mfOvQueueRow($pdo, 'reports', 'reviewed')),
        array_merge(['key' => 'support_new'], mfOvQueueRow($pdo, 'support_tickets', 'new')),
        array_merge(['key' => 'support_reviewed'], mfOvQueueRow($pdo, 'support_tickets', 'reviewed')),
    ];
    if (mfOvHas('reports', 'target_id')) {
        // Один объект, на который пожаловались несколько раз, и жалобы по нему ещё не решены.
        $count = (int)$pdo->query(
            "SELECT COUNT(*) FROM (
                SELECT target_type, target_id FROM reports WHERE status <> 'resolved'
                GROUP BY target_type, target_id HAVING COUNT(*) >= 2
             ) t"
        )->fetchColumn();
        $queue[] = ['key' => 'reports_repeat', 'count' => $count, 'oldest_at' => null];
    }
    if (mfOvHas('support_llm_calls', 'http_status')) {
        $st = $pdo->prepare(
            "SELECT COUNT(*) FROM support_llm_calls
             WHERE created_at >= ? AND (http_status NOT BETWEEN 200 AND 299 OR error IS NOT NULL)"
        );
        $st->execute([gmdate('Y-m-d H:i:s', $now - 7 * 86400)]);
        $queue[] = ['key' => 'ai_failures_7d', 'count' => (int)$st->fetchColumn(), 'oldest_at' => null];
    }
    return $queue;
}

function mfOvTokens(PDO $pdo, array $p): ?int
{
    if (!mfOvHas('support_llm_calls', 'tokens_in')) {
        return null;
    }
    $st = $pdo->prepare(
        'SELECT COALESCE(SUM(tokens_in + tokens_out), 0) FROM support_llm_calls WHERE created_at >= ? AND created_at <= ?'
    );
    $st->execute([$p['_from_ts'], $p['_now']]);
    return (int)$st->fetchColumn();
}

function mfAdminOverview(PDO $pdo, int $days, ?int $now = null): array
{
    $now = $now ?? time();
    if (!in_array($days, MF_OVERVIEW_PERIODS, true)) {
        $days = 30;
    }
    $p = mfOvPeriod($pdo, $days, $now);
    $sum = static function (?array $s): ?int {
        return $s === null ? null : array_sum($s);
    };
    $kpi = static function (?int $value, ?int $prev) use ($p): array {
        return [
            'value' => $value,
            'prev'  => ($p['delta_available'] && $value !== null) ? $prev : null,
        ];
    };
    $prevCount = static function (string $table, string $col = 'created_at') use ($pdo, $p): ?int {
        return $p['delta_available'] ? mfOvCountRange($pdo, $table, $col, $p['_prev_from_ts'], $p['_prev_to_ts']) : null;
    };

    $registrations = mfOvSeries($pdo, $p, 'users', 'created_at');
    $active = mfOvActiveSeries($pdo, $p);
    $activity = [];
    foreach (array_keys(MF_OVERVIEW_ACTIVITY) as $table) {
        $activity[$table] = mfOvSeries($pdo, $p, $table, 'created_at');
    }

    $n = count($p['buckets']);
    $zeros = array_fill(0, $n, 0);
    $reportsBy = mfOvSeriesBy($pdo, $p, 'reports', 'created_at', 'status');
    $reportsByStatus = null;
    $reportsSeriesTotal = null;
    if ($reportsBy !== null) {
        $reportsByStatus = [];
        foreach (['new', 'reviewed', 'resolved'] as $s) {
            $reportsByStatus[$s] = $reportsBy[$s] ?? $zeros;
        }
        $reportsSeriesTotal = array_sum(array_map('array_sum', $reportsByStatus));
    }

    $tickets = mfOvSeries($pdo, $p, 'support_tickets', 'created_at');
    $modActions = mfOvSeries($pdo, $p, 'moderation_logs', 'created_at');
    $aiCalls = [
        'support' => mfOvSeries($pdo, $p, 'support_llm_calls', 'created_at'),
        'growth'  => mfOvSeries($pdo, $p, 'pd_llm_calls', 'created_at', 'AND from_cache = 0'),
    ];

    $reasons = mfOvBreakdown($pdo, $p, 'reports', 'reason');
    if ($reasons !== null) {
        foreach ($reasons as &$r) {
            $r['label'] = mfReportReasonLabel($r['key']);
        }
        unset($r);
    }
    $targets = mfOvBreakdown($pdo, $p, 'reports', 'target_type');
    if ($targets !== null) {
        foreach ($targets as &$r) {
            $r['label'] = mfReportTargetLabel($r['key']);
        }
        unset($r);
    }

    $sections = [];
    foreach ([
        ['friend_requests', 'created_at', 'Заявки в друзья'],
        ['job_applications', 'created_at', 'Отклики на вакансии'],
        ['mf_course_enrollments', 'enrolled_at', 'Записи на курсы'],
        ['event_participants', 'created_at', 'Участие в событиях'],
        ['projects', 'created_at', 'Новые проекты'],
        ['project_tasks', 'created_at', 'Задачи в проектах'],
        ['pd_attempts', 'created_at', 'Ответы в «Развитии»'],
        ['feature_requests', 'created_at', 'Идеи'],
        ['discussions', 'created_at', 'Обсуждения'],
        ['articles', 'created_at', 'Статьи'],
    ] as [$table, $col, $label]) {
        $v = mfOvCountRange($pdo, $table, $col, $p['_from_ts'], $p['_now']);
        if ($v !== null) {
            $sections[] = ['key' => $table, 'label' => $label, 'value' => $v];
        }
    }
    usort($sections, static function ($a, $b) {
        return $b['value'] <=> $a['value'];
    });

    $period = array_filter($p, static function ($key) {
        return $key[0] !== '_' && $key !== 'buckets';
    }, ARRAY_FILTER_USE_KEY);

    return [
        'period'  => $period,
        'test_environment' => env('APP_ENV') === 'development',
        'buckets' => $p['buckets'],
        'kpi'     => [
            'registrations' => $kpi($sum($registrations), $prevCount('users')),
            'active_users'  => $kpi(
                mfOvActiveDistinct($pdo, $p['_from_ts'], $p['_now']),
                $p['delta_available'] ? mfOvActiveDistinct($pdo, $p['_prev_from_ts'], $p['_prev_to_ts']) : null
            ),
            'posts'         => $kpi($sum($activity['posts']), $prevCount('posts')),
            'messages'      => $kpi($sum($activity['messages']), $prevCount('messages')),
            'reports'       => $kpi($reportsSeriesTotal, $prevCount('reports')),
            'mod_actions'   => $kpi($sum($modActions), $prevCount('moderation_logs')),
        ],
        'series'  => [
            'registrations'     => $registrations,
            'active_users'      => $active,
            'activity'          => $activity,
            'reports_by_status' => $reportsByStatus,
            'tickets'           => $tickets,
            'mod_actions'       => $modActions,
            'ai_calls'          => $aiCalls,
        ],
        'breakdowns' => [
            'report_reasons' => $reasons,
            'report_targets' => $targets,
            'mod_actions'    => mfOvBreakdown($pdo, $p, 'moderation_logs', 'action'),
            'sections'       => $sections,
        ],
        'funnel'     => mfOvFunnel($pdo, $p),
        'ai_tokens'  => mfOvTokens($pdo, $p),
        'queue'      => mfOvQueue($pdo, $now),
        'totals'     => mfAdminStats($pdo),
    ];
}
