<?php
/**
 * growth_teacher.php — кабинет преподавателя (п. 5.14).
 *
 * GET  action=groups | group | student | queue | complaints | csv
 * POST action=create_group | assign | grade | flag | revise
 *
 * Доступ: university, teacher, admin, backoffice, moderator.
 * Без согласия студента отдаётся только факт участия.
 */
error_reporting(0);
ini_set('display_errors', 0);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/growth_schema_lib.php';
require_once __DIR__ . '/growth_learn_lib.php';
require_once __DIR__ . '/growth_groups_lib.php';

function gtJson($data, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function gtReadJson(): array
{
    $raw = file_get_contents('php://input') ?: '';
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

try {
    ensureGrowthSchema($pdo);
    $userId = verifyToken();
    if (!checkRateLimit('growth_teacher_' . $userId, 180, 600)) {
        gtJson(['error' => 'Слишком много запросов. Попробуйте через несколько минут.'], 429);
    }
    if (!growthTeacherIsStaff($pdo, $userId)) {
        gtJson(['error' => 'Недостаточно прав'], 403);
    }

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $action = trim((string)($_GET['action'] ?? 'groups'));
        $groupId = (int)($_GET['group_id'] ?? 0);
        if ($action === 'groups') {
            gtJson(['groups' => growthTeacherListGroups($pdo, $userId)]);
        }
        if ($action === 'group') {
            gtJson(growthTeacherGroupProgress($pdo, $userId, $groupId));
        }
        if ($action === 'student') {
            gtJson(growthTeacherViewStudent($pdo, $userId, $groupId, (int)($_GET['student_id'] ?? 0)));
        }
        if ($action === 'queue') {
            gtJson(growthTeacherQueue($pdo, $userId, $groupId));
        }
        if ($action === 'complaints') {
            gtJson(growthTeacherComplaints($pdo, $userId, $groupId));
        }
        if ($action === 'csv') {
            $csv = growthTeacherCsv($pdo, $userId, $groupId);
            if (!empty($_GET['raw'])) {
                header('Content-Type: text/csv; charset=utf-8');
                header('Content-Disposition: attachment; filename="growth-group-' . $groupId . '.csv"');
                echo $csv;
                exit;
            }
            gtJson(['group_id' => $groupId, 'csv' => $csv]);
        }
        gtJson(['error' => 'Неизвестный action'], 400);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        gtJson(['error' => 'Метод не разрешён'], 405);
    }
    $data = gtReadJson();
    $action = trim((string)($data['action'] ?? ''));
    $groupId = (int)($data['group_id'] ?? 0);
    try {
        $out = match ($action) {
            'create_group' => growthTeacherCreateGroup($pdo, $userId, (string)($data['title'] ?? '')),
            'assign' => growthTeacherAssign(
                $pdo,
                $userId,
                $groupId,
                (string)($data['title'] ?? ''),
                isset($data['topic_id']) ? (int)$data['topic_id'] : null,
                isset($data['block_code']) ? trim((string)$data['block_code']) : null,
                isset($data['due_at']) ? trim((string)$data['due_at']) : null
            ),
            'grade' => growthTeacherGradeAttempt(
                $pdo,
                $userId,
                $groupId,
                (int)($data['queue_id'] ?? 0),
                (float)($data['score'] ?? 0),
                is_array($data['levels'] ?? null) ? $data['levels'] : []
            ),
            'flag' => growthTeacherFlagItem(
                $pdo,
                $userId,
                $groupId,
                (int)($data['item_id'] ?? 0),
                (string)($data['reason'] ?? 'fact_error')
            ),
            'revise' => growthTeacherReviseItem(
                $pdo,
                $userId,
                $groupId,
                (int)($data['item_id'] ?? 0),
                (string)($data['prompt'] ?? ''),
                is_array($data['payload'] ?? null) ? $data['payload'] : []
            ),
            default => null,
        };
    } catch (InvalidArgumentException $e) {
        gtJson(['error' => $e->getMessage()], 400);
    }
    if ($out === null) {
        gtJson(['error' => 'Неизвестный action'], 400);
    }
    gtJson($out, !empty($out['id']) && $action === 'create_group' ? 201 : 200);
} catch (PDOException $e) {
    gtJson(['error' => mfServerError($e)], 500);
} catch (InvalidArgumentException $e) {
    gtJson(['error' => $e->getMessage()], 404);
} catch (Throwable $e) {
    gtJson(['error' => 'Не удалось обработать запрос'], 500);
}
