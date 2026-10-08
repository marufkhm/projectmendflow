<?php
/**
 * growth_metrics_lib.php — агрегаты качества и пилота из БД.
 * Чистые формулы — в growth_pilot_lib.php.
 */

require_once __DIR__ . '/growth_pilot_lib.php';

function growthMetricsFromDb(PDO $pdo): array
{
    $shows = (int)$pdo->query('SELECT COALESCE(SUM(n_answers), 0) FROM pd_items')->fetchColumn();
    $confirmed = (int)$pdo->query(
        "SELECT COUNT(*) FROM pd_item_reports WHERE status = 'confirmed' AND kind = 'report'"
    )->fetchColumn();
    $items = (int)$pdo->query('SELECT COUNT(*) FROM pd_items')->fetchColumn();
    $retired = (int)$pdo->query("SELECT COUNT(*) FROM pd_items WHERE status = 'retired'")->fetchColumn();
    $retired30 = (int)$pdo->query(
        "SELECT COUNT(*) FROM pd_items WHERE status = 'retired' AND updated_at >= (NOW() - INTERVAL 30 DAY)"
    )->fetchColumn();
    $cal = $pdo->query(
        'SELECT
            SUM(CASE WHEN confidence = 3 AND score >= 1 THEN 1 ELSE 0 END) AS correct,
            SUM(CASE WHEN confidence = 3 THEN 1 ELSE 0 END) AS total
         FROM pd_attempts WHERE score IS NOT NULL'
    )->fetch() ?: ['correct' => 0, 'total' => 0];
    $transfer = $pdo->query(
        'SELECT
            SUM(CASE WHEN transfer_ok = 1 THEN 1 ELSE 0 END) AS ok,
            COUNT(*) AS n
         FROM pd_topic_progress'
    )->fetch() ?: ['ok' => 0, 'n' => 0];
    $transferRate = ((int)$transfer['n'] > 0) ? ((int)$transfer['ok'] / (int)$transfer['n']) : 0.0;
    $metrics = growthQualityMetrics([
        'confirmed_reports' => $confirmed,
        'shows' => $shows,
        'retired' => $retired,
        'items' => $items,
        'confident_correct' => (int)$cal['correct'],
        'confident_total' => (int)$cal['total'],
        'transfer_before' => 0.0,
        'transfer_after' => $transferRate,
        'retired_30d' => $retired30,
    ]);
    $metrics['shows'] = $shows;
    $metrics['confirmed_reports'] = $confirmed;
    $metrics['items'] = $items;
    $metrics['retired'] = $retired;
    return $metrics;
}

/** @return list<array{id:int,prompt:string,status:string,type:string}> */
function growthSampleReviewFromDb(PDO $pdo, int $seed = 1): array
{
    $rows = $pdo->query(
        "SELECT id, prompt, status, type FROM pd_items
         WHERE status IN ('probation','live')
         ORDER BY id DESC
         LIMIT 200"
    )->fetchAll();
    $ids = array_map(static fn($r) => (int)$r['id'], $rows);
    $picked = array_flip(growthSampleReviewPick($ids, GROWTH_SAMPLE_REVIEW_N, $seed));
    $out = [];
    foreach ($rows as $row) {
        if (!isset($picked[(int)$row['id']])) {
            continue;
        }
        $out[] = [
            'id' => (int)$row['id'],
            'prompt' => (string)$row['prompt'],
            'status' => (string)$row['status'],
            'type' => (string)$row['type'],
        ];
    }
    return $out;
}

function growthPilotSettingsGet(PDO $pdo): array
{
    try {
        $row = $pdo->query('SELECT enabled, group_id, pilot_date, note FROM pd_pilot_settings WHERE id = 1')->fetch();
    } catch (PDOException $e) {
        return ['enabled' => false, 'group_id' => null, 'pilot_date' => null, 'note' => 'Таблица пилота ещё не применена'];
    }
    if (!$row) {
        return ['enabled' => false, 'group_id' => null, 'pilot_date' => null, 'note' => ''];
    }
    return [
        'enabled' => (bool)$row['enabled'],
        'group_id' => $row['group_id'] !== null ? (int)$row['group_id'] : null,
        'pilot_date' => $row['pilot_date'],
        'note' => (string)$row['note'],
    ];
}

function growthPilotSettingsSave(PDO $pdo, bool $enabled, ?int $groupId, ?string $date, string $note = ''): array
{
    $pdo->prepare(
        'INSERT INTO pd_pilot_settings (id, enabled, group_id, pilot_date, note)
         VALUES (1, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE enabled = VALUES(enabled), group_id = VALUES(group_id),
           pilot_date = VALUES(pilot_date), note = VALUES(note)'
    )->execute([$enabled ? 1 : 0, $groupId, $date, mb_substr($note, 0, 500)]);
    return growthPilotSettingsGet($pdo);
}
