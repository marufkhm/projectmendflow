<?php
/**
 * voice_notes.php — голосовые сообщения в чате (Sprint 7, Аделя, S7-D2).
 * POST {action:send, to_id, audio (base64), duration_ms} — отправить голосовое другу
 * POST {action:transcribe, id}                           — расшифровать (по нажатию «Текст»)
 * GET  ?id=N                                             — аудиофайл, только отправителю и получателю
 */
error_reporting(0);
ini_set('display_errors', 0);
require_once 'db.php';
require_once __DIR__ . '/voice_notes_lib.php';

function voiceJson($data, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

try {
    $userId = (int)verifyToken();
    global $pdo;
    ensureBlocksSchema();
    mfVoiceEnsureSchema($pdo);
    $method = $_SERVER['REQUEST_METHOD'];

    if ($method === 'GET') {
        $v = mfVoiceForUser($pdo, (int)($_GET['id'] ?? 0), $userId);
        if (!$v) voiceJson(['error' => 'Голосовое сообщение не найдено'], 404);
        $path = mfVoiceDir() . '/' . basename((string)$v['file_name']);
        if (!is_file($path)) voiceJson(['error' => 'Файл записи не найден'], 410);
        header('Content-Type: ' . $v['mime']);
        header('Content-Length: ' . filesize($path));
        header('Cache-Control: private, max-age=86400');
        header('X-Content-Type-Options: nosniff');
        readfile($path);
        exit;
    }

    if ($method !== 'POST') voiceJson(['error' => 'Метод не поддерживается'], 405);
    $data = json_decode(file_get_contents('php://input'), true) ?: [];
    $action = (string)($data['action'] ?? '');

    if ($action === 'send') {
        $toId = (int)($data['to_id'] ?? 0);
        if (!$toId || $toId === $userId) voiceJson(['error' => 'Некорректный получатель'], 400);
        if (!checkRateLimit('voice_send', 10, 60)) voiceJson(['error' => 'Слишком много голосовых подряд. Подождите минуту.'], 429);
        if (mfEitherBlocked($pdo, $userId, $toId)) voiceJson(['error' => 'Нельзя отправить сообщение этому пользователю'], 403);
        if (!mfAreFriends($pdo, $userId, $toId)) voiceJson(['error' => 'Сообщения доступны только друзьям.'], 403);

        $check = mfVoiceValidate((string)($data['audio'] ?? ''), $data['duration_ms'] ?? 0);
        if (isset($check['error'])) voiceJson(['error' => $check['error']], $check['code']);
        $ids = mfVoiceStore($pdo, $userId, $toId, $check['mime'], $check['bytes'], $check['duration_ms']);

        $row = $pdo->prepare('
            SELECT m.id, m.from_id, m.to_id, m.content, m.is_read, m.created_at, u.first_name, u.last_name, u.avatar
            FROM messages m JOIN users u ON u.id = m.from_id WHERE m.id = ?');
        $row->execute([$ids['message_id']]);
        $message = $row->fetch(PDO::FETCH_ASSOC);
        $message['id'] = (int)$message['id'];
        $message['from_id'] = (int)$message['from_id'];
        $message['to_id'] = (int)$message['to_id'];
        $message['created_at'] = utcDate($message['created_at']);
        $message['voice'] = mfVoiceForMessages($pdo, [$message['id']])[$message['id']] ?? null;

        try {
            require_once __DIR__ . '/push_helper.php';
            $from = trim(($message['first_name'] ?? '') . ' ' . ($message['last_name'] ?? ''));
            mfSendWebPush($pdo, $toId, 'Новое сообщение', ($from !== '' ? $from . ': ' : '') . MF_VOICE_MESSAGE_TEXT, './');
        } catch (Throwable $e) {
        }
        voiceJson(['success' => true, 'message' => $message]);
    }

    if ($action === 'transcribe') {
        if (!checkRateLimit('voice_transcribe', 20, 60)) voiceJson(['error' => 'Слишком много запросов. Подождите минуту.'], 429);
        $r = mfVoiceTranscribe($pdo, (int)($data['id'] ?? 0), $userId);
        if (isset($r['error'])) voiceJson(['error' => $r['error']], $r['code']);
        voiceJson(['success' => true, 'voice' => $r['voice']]);
    }

    voiceJson(['error' => 'Неизвестное действие'], 400);
} catch (Throwable $e) {
    voiceJson(['error' => 'Ошибка сервера'], 500);
}
