<?php
/**
 * S6-M5: расчёт метрик рекомендаций. Показ — пара «кому показали, кого показали»,
 * последний показ которой попал в период (показы считаются не чаще раза в 12 часов).
 */
require_once __DIR__ . '/rec_settings_lib.php';

function mfRecMetrics(PDO $pdo, int $days): array
{
    ensureRecSettingsSchema($pdo);
    $since = gmdate('Y-m-d H:i:s', time() - $days * 86400);
    $m = ['shown_pairs' => 0, 'viewers' => 0, 'requests' => 0, 'accepted' => 0, 'pending' => 0, 'rejected' => 0, 'dismissed' => 0];

    $hasImp = (bool)$pdo->query("SHOW TABLES LIKE 'friend_rec_impressions'")->fetchColumn();
    if ($hasImp) {
        $st = $pdo->prepare('SELECT COUNT(*) AS pairs, COUNT(DISTINCT user_id) AS viewers FROM friend_rec_impressions WHERE last_shown_at >= ?');
        $st->execute([$since]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        $m['shown_pairs'] = (int)$row['pairs'];
        $m['viewers'] = (int)$row['viewers'];
    }

    $st = $pdo->prepare("SELECT status, COUNT(*) AS c FROM friend_requests
        WHERE source = 'recommendation' AND created_at >= ? GROUP BY status");
    $st->execute([$since]);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $m['requests'] += (int)$row['c'];
        if (isset($m[$row['status']])) $m[$row['status']] += (int)$row['c'];
    }

    $st = $pdo->prepare('SELECT COUNT(*) FROM friend_rec_dismissals WHERE created_at >= ?');
    $st->execute([$since]);
    $m['dismissed'] = (int)$st->fetchColumn();

    $m['request_rate'] = $m['shown_pairs'] > 0 ? $m['requests'] / $m['shown_pairs'] : null;
    $decided = $m['accepted'] + $m['rejected'];
    $m['accept_rate'] = $decided > 0 ? $m['accepted'] / $decided : null;
    return $m;
}

function mfRecMetricsReport(array $m, int $days): string
{
    $pct = static fn(?float $v) => $v === null ? 'нет данных' : round($v * 100, 1) . '%';
    $lines = [
        "Рекомендации друзей за {$days} дн.",
        "Показано пар: {$m['shown_pairs']} (пользователей: {$m['viewers']})",
        "Заявок из рекомендаций: {$m['requests']} (доля от показов: " . $pct($m['request_rate']) . ')',
        "Принято: {$m['accepted']}, отклонено: {$m['rejected']}, ждут ответа: {$m['pending']}",
        'Доля принятых среди решённых: ' . $pct($m['accept_rate']),
        "Скрыто через «Не интересно»: {$m['dismissed']}",
    ];
    if ($m['requests'] < 20) {
        $lines[] = 'Заявок меньше 20: доли неустойчивы, выводы делать рано.';
    }
    return implode("\n", $lines) . "\n";
}
