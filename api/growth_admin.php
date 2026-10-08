<?php
/**
 * growth_admin.php — панель качества (просмотр) и флаг преподавателя.
 *
 * GET  ?action=quality | metrics | sample | pilot | checklist
 * POST {action:flag|pilot, ...}
 *
 * Доступ: admin, backoffice, moderator, university, teacher.
 */
error_reporting(0);
ini_set('display_errors', 0);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/growth_schema_lib.php';
require_once __DIR__ . '/growth_reports_lib.php';
require_once __DIR__ . '/growth_metrics_lib.php';

function gaJson($data, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function gaIsStaff(PDO $pdo, int $userId): bool
{
    $platform = canPlatformAdmin($userId);
    $role = null;
    $cols = tableColumns('users');
    if (in_array('role', $cols, true)) {
        $st = $pdo->prepare('SELECT role FROM users WHERE id = ?');
        $st->execute([$userId]);
        $value = $st->fetchColumn();
        $role = $value === false ? null : (string)$value;
    }
    return growthRoleCanFlag($role, $platform);
}

function gaQualitySummary(PDO $pdo): array
{
    $byStatus = [];
    foreach ($pdo->query('SELECT status, COUNT(*) AS n FROM pd_content_candidates GROUP BY status') as $row) {
        $byStatus[$row['status']] = (int)$row['n'];
    }
    $gates = [];
    foreach ($pdo->query(
        'SELECT gate, passed, COUNT(*) AS n FROM pd_quality_checks GROUP BY gate, passed ORDER BY gate'
    ) as $row) {
        $gates[] = ['gate' => $row['gate'], 'passed' => (bool)$row['passed'], 'n' => (int)$row['n']];
    }
    $rejected = $pdo->query(
        "SELECT c.id, c.target, c.status, q.gate, q.reason
         FROM pd_content_candidates c
         LEFT JOIN pd_quality_checks q ON q.candidate_id = c.id AND q.passed = 0
         WHERE c.status = 'rejected'
         ORDER BY c.id DESC
         LIMIT 30"
    )->fetchAll();
    $live = [];
    foreach (['pd_concepts', 'pd_items', 'pd_cases'] as $table) {
        $live[$table] = [];
        foreach ($pdo->query("SELECT status, COUNT(*) AS n FROM {$table} GROUP BY status") as $row) {
            $live[$table][$row['status']] = (int)$row['n'];
        }
    }
    $quota = $pdo->query(
        'SELECT provider, model, requests_used, tokens_used
         FROM pd_llm_quota WHERE day = CURDATE() ORDER BY provider, model'
    )->fetchAll();
    $retired = (int)$pdo->query("SELECT COUNT(*) FROM pd_items WHERE status = 'retired'")->fetchColumn();
    $reports = $pdo->query(
        "SELECT id, entity, entity_id, reason, status, kind
         FROM pd_item_reports
         ORDER BY id DESC
         LIMIT 20"
    )->fetchAll();
    $metrics = growthMetricsFromDb($pdo);
    $pilotDay = growthPilotDay(40, 1, 2);
    return [
        'candidates' => $byStatus,
        'gates' => $gates,
        'rejected' => $rejected,
        'content' => $live,
        'quota_today' => $quota,
        'retired' => $retired,
        'reports' => $reports,
        'metrics' => $metrics,
        'pilot_day' => $pilotDay,
        'checklist_open' => growthFz152ChecklistOpen(),
        'sample' => growthSampleReviewFromDb($pdo, (int)date('Ymd')),
        'pilot' => growthPilotSettingsGet($pdo),
    ];
}

try {
    ensureGrowthSchema($pdo);
    $userId = verifyToken();
    if (!checkRateLimit('growth_admin_' . $userId, 120, 600)) {
        gaJson(['error' => 'Слишком много запросов. Попробуйте через несколько минут.'], 429);
    }
    if (!gaIsStaff($pdo, $userId)) {
        gaJson(['error' => 'Недостаточно прав'], 403);
    }

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $action = trim((string)($_GET['action'] ?? 'quality'));
        if ($action === 'quality') {
            gaJson(gaQualitySummary($pdo));
        }
        if ($action === 'metrics') {
            gaJson(['metrics' => growthMetricsFromDb($pdo), 'pilot_day' => growthPilotDay(40, 1, 2)]);
        }
        if ($action === 'sample') {
            gaJson(['sample' => growthSampleReviewFromDb($pdo, (int)($_GET['seed'] ?? date('Ymd')))]);
        }
        if ($action === 'pilot') {
            gaJson(['pilot' => growthPilotSettingsGet($pdo), 'checklist' => growthFz152Checklist()]);
        }
        if ($action === 'checklist') {
            gaJson(['checklist' => growthFz152Checklist(), 'open' => growthFz152ChecklistOpen()]);
        }
        gaJson(['error' => 'Неизвестный action'], 400);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        gaJson(['error' => 'Метод не разрешён'], 405);
    }
    $raw = file_get_contents('php://input') ?: '';
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        $data = [];
    }
    $action = trim((string)($data['action'] ?? ''));
    if ($action === 'pilot') {
        try {
            $out = growthPilotSettingsSave(
                $pdo,
                !empty($data['enabled']),
                isset($data['group_id']) ? (int)$data['group_id'] : null,
                isset($data['pilot_date']) ? trim((string)$data['pilot_date']) : null,
                (string)($data['note'] ?? '')
            );
        } catch (InvalidArgumentException $e) {
            gaJson(['error' => $e->getMessage()], 400);
        }
        gaJson(['ok' => true, 'pilot' => $out]);
    }
    if ($action !== 'flag') {
        gaJson(['error' => 'Неизвестный action'], 400);
    }
    $data['kind'] = 'flag';
    if (empty($data['reason'])) {
        $data['reason'] = 'fact_error';
    }
    try {
        $result = growthSubmitReport($pdo, $userId, $data, true);
    } catch (InvalidArgumentException $e) {
        gaJson(['error' => $e->getMessage()], 400);
    }
    gaJson(['ok' => true] + $result);
} catch (PDOException $e) {
    gaJson(['error' => 'DB: ' . $e->getMessage()], 500);
} catch (Throwable $e) {
    gaJson(['error' => $e->getMessage()], 500);
}
