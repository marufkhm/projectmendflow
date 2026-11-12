<?php
/**
 * polls.php — опросы в ленте (Sprint 6, Аделя).
 * GET  ?post_ids=1,2,3              — опросы к постам
 * POST {action:create, post_id, options[]} — добавить опрос к своему посту
 * POST {action:vote, poll_id, option_id}   — проголосовать
 */
error_reporting(0);
ini_set('display_errors', 0);
require_once 'db.php';
require_once __DIR__ . '/polls_lib.php';

function pollsJson($data, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

try {
    $userId = (int)verifyToken();
    $method = $_SERVER['REQUEST_METHOD'];

    if ($method === 'GET') {
        $ids = array_map('intval', explode(',', (string)($_GET['post_ids'] ?? '')));
        pollsJson(['polls' => (object)mfPollsForPosts($pdo, $userId, $ids)]);
    }

    if ($method === 'POST') {
        $data = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = (string)($data['action'] ?? '');
        if ($action === 'create') {
            if (!checkRateLimit('poll_create', 20, 3600)) pollsJson(['error' => 'Слишком много опросов. Попробуйте позже.'], 429);
            $r = mfPollCreate($pdo, $userId, (int)($data['post_id'] ?? 0), $data['options'] ?? null);
            if (isset($r['error'])) pollsJson(['error' => $r['error']], $r['code']);
            pollsJson(['success' => true, 'poll_id' => $r['id']]);
        }
        if ($action === 'vote') {
            $r = mfPollVote($pdo, $userId, (int)($data['poll_id'] ?? 0), (int)($data['option_id'] ?? 0));
            if (isset($r['error'])) pollsJson(['error' => $r['error']], $r['code']);
            pollsJson(['success' => true]);
        }
        pollsJson(['error' => 'Неизвестное действие'], 400);
    }

    pollsJson(['error' => 'Метод не разрешён'], 405);
} catch (Throwable $e) {
    pollsJson(['error' => 'Ошибка сервера'], 500);
}
