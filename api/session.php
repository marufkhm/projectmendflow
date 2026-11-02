<?php
/**
 * Сессия браузера.
 * POST { action: "cookie" } — выдать HttpOnly-cookie для SSE (EventSource не шлёт заголовки)
 * POST { action: "logout" } — отозвать текущий токен на сервере и удалить cookie
 */
error_reporting(0);
ini_set('display_errors', 0);
require_once 'db.php';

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

    http_response_code(400);
    echo json_encode(['error' => 'Неизвестное действие']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Ошибка сервера']);
}
