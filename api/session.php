<?php
/**
 * Сессия браузера.
 * POST { action: "cookie" } — выдать HttpOnly-cookie для SSE (EventSource не шлёт заголовки)
 * POST { action: "logout" } — отозвать текущий токен на сервере и удалить cookie
 */
error_reporting(0);
ini_set('display_errors', 0);
require_once 'db.php';
require_once __DIR__ . '/sessions_lib.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Метод не разрешён']);
    exit;
}

$data   = json_decode(file_get_contents('php://input'), true) ?: [];
$action = $data['action'] ?? '';

try {
    if ($action === 'cookie') {
        verifyToken();
        mfSetSessionCookie((string)getBearerToken());
        echo json_encode(['success' => true]);
        exit;
    }

    if ($action === 'logout') {
        $token = getBearerToken();
        if ($token) {
            $pdo->prepare('DELETE FROM sessions WHERE token = ?')->execute([$token]);
        }
        mfSetSessionCookie('');
        echo json_encode(['success' => true]);
        exit;
    }

    // S6-A2: активные сессии пользователя.
    if ($action === 'list') {
        $userId = (int)verifyToken();
        echo json_encode(['sessions' => mfSessionsList($pdo, $userId, (string)getBearerToken())], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'revoke') {
        $userId = (int)verifyToken();
        $ok = mfSessionsRevoke($pdo, $userId, (int)($data['id'] ?? 0));
        if (!$ok) {
            http_response_code(404);
            echo json_encode(['error' => 'Сессия не найдена']);
            exit;
        }
        echo json_encode(['success' => true]);
        exit;
    }

    if ($action === 'revoke_others') {
        $userId = (int)verifyToken();
        echo json_encode(['success' => true, 'revoked' => mfSessionsRevokeOthers($pdo, $userId, (string)getBearerToken())]);
        exit;
    }

    http_response_code(400);
    echo json_encode(['error' => 'Неизвестное действие']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Ошибка сервера']);
}
