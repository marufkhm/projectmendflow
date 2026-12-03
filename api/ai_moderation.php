<?php
/**
 * ai_moderation.php — вкладка «ИИ-проверка» в панели модерации (S7-R4, владелец — Рената).
 * Доступ: токен, права модератора платформы и пароль панели — как у жалоб и обращений.
 *   GET  ?action=list&filter=pending|confirmed|dismissed|blocked|all
 *   GET  ?action=stats&days=30
 *   POST {action: "decide", id, decision: "confirm" | "dismiss"}
 */
error_reporting(0);
ini_set('display_errors', 0);
ob_start();

require_once 'db.php';
require_once 'moderation_lib.php';
require_once 'ai_moderation_lib.php';

header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Moderator-Password');

function aiModJson($data, int $code = 200): void
{
    ob_end_clean();
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

try {
    global $pdo;
    $adminId = (int)verifyToken();
    if (!canPlatformAdmin($adminId)) {
        aiModJson(['error' => 'Forbidden'], 403);
    }
    mfRequireModeratorPanelPassword();

    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'GET') {
        $action = (string)($_GET['action'] ?? 'list');
        if ($action === 'list') {
            aiModJson(['items' => mfAiModerationList($pdo, (string)($_GET['filter'] ?? 'pending'), (int)($_GET['limit'] ?? 50))]);
        }
        if ($action === 'stats') {
            aiModJson(mfAiModerationStats($pdo, (int)($_GET['days'] ?? 30)));
        }
    } elseif ($method === 'POST') {
        $data = json_decode(file_get_contents('php://input'), true) ?: [];
        if (($data['action'] ?? '') === 'decide') {
            $res = mfAiModerationDecide($pdo, $adminId, (int)($data['id'] ?? 0), (string)($data['decision'] ?? ''));
            aiModJson($res['ok'] ? $res : ['error' => $res['error']], $res['ok'] ? 200 : $res['code']);
        }
    }
    aiModJson(['error' => 'Unknown action'], 400);
} catch (Throwable $e) {
    error_log('ai_moderation.php: ' . $e->getMessage());
    aiModJson(['error' => 'Внутренняя ошибка'], 500);
}
