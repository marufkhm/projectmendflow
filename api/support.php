<?php
/**
 * support.php — помощник и обращения.
 * Пользователь: POST ask | create_ticket | reply; GET my_tickets | ticket.
 * Модератор (те же права и пароль панели, что у жалоб): GET admin_list | admin_ticket; POST admin_reply | admin_status.
 */
error_reporting(0);
ini_set('display_errors', 0);
ob_start();

require_once 'db.php';
require_once 'moderation_lib.php';
require_once 'support_lib.php';

header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Moderator-Password');

function supportJson($data, int $code = 200): void
{
    ob_end_clean();
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function supportRequireModerator(): int
{
    $adminId = (int)verifyToken();
    if (!canPlatformAdmin($adminId)) {
        supportJson(['error' => 'Forbidden'], 403);
    }
    mfRequireModeratorPanelPassword();
    return $adminId;
}

function supportFormatTicket(array $t): array
{
    return [
        'id' => (int)$t['id'],
        'user_id' => (int)$t['user_id'],
        'topic' => $t['topic'],
        'topic_label' => supportTopicLabel((string)$t['topic']),
        'priority' => $t['priority'],
        'status' => $t['status'],
        'subject' => $t['subject'],
        'user_unread' => !empty($t['user_unread']),
        'created_at' => utcDate($t['created_at']),
        'updated_at' => utcDate($t['updated_at']),
    ];
}

function supportFormatMessages(array $rows): array
{
    return array_map(static fn ($m) => [
        'id' => (int)$m['id'],
        'sender' => $m['sender'],
        'body' => $m['body'],
        'created_at' => utcDate($m['created_at']),
    ], $rows);
}

/** Модераторы узнают о новом обращении так же, как о жалобе: письмом и в Telegram. */
function supportNotifyModerators(PDO $pdo, int $ticketId, string $topic, string $priority, string $message): void
{
    $appUrl = rtrim((string)env('APP_URL', 'https://mendflow.us'), '/');
    $link = htmlspecialchars($appUrl . '/#/admin', ENT_QUOTES, 'UTF-8');
    $label = htmlspecialchars(supportTopicLabel($topic), ENT_QUOTES, 'UTF-8');
    $text = htmlspecialchars(mb_substr($message, 0, 300), ENT_QUOTES, 'UTF-8');
    if (file_exists(__DIR__ . '/mail.php')) {
        require_once __DIR__ . '/mail.php';
        $html = "<p><strong>Обращение #{$ticketId}</strong> · {$label}</p><p>{$text}</p><p><a href=\"{$link}\">Открыть панель модерации</a></p>";
        foreach (mfModeratorEmails($pdo) as $email) {
            try {
                sendEmail($email, "[Mendflow] Обращение #{$ticketId}", emailTemplate('Новое обращение', $html));
            } catch (Throwable $e) {
            }
        }
    }
    $mark = $priority === 'urgent' ? '🚨 СРОЧНО: ' : '';
    mfSendTelegramModeratorAlert("{$mark}<b>Обращение #{$ticketId}</b>\n{$label}\n{$text}\n\n<a href=\"{$link}\">Панель модерации</a>");
}

function supportOpenTicket(PDO $pdo, int $userId, string $message, string $topic, string $priority): array
{
    $ticket = supportCreateTicket($pdo, $userId, $message, $topic, $priority);
    if ($ticket['created']) {
        try {
            supportNotifyModerators($pdo, $ticket['id'], $topic, $priority, supportNormalize($message));
        } catch (Throwable $e) {
        }
    }
    return $ticket;
}

try {
    global $pdo;
    supportEnsureSchema($pdo);
    $method = $_SERVER['REQUEST_METHOD'];
    $data = $method === 'POST' ? (json_decode(file_get_contents('php://input'), true) ?: []) : [];
    $action = trim((string)($method === 'POST' ? ($data['action'] ?? '') : ($_GET['action'] ?? '')));

    if ($method === 'POST' && $action === 'ask') {
        $userId = (int)verifyToken();
        $message = supportNormalize((string)($data['message'] ?? ''));
        if ($message === '') {
            supportJson(['error' => 'Напишите вопрос'], 400);
        }
        if (!checkRateLimit('support_ask_' . $userId, 20, 3600)) {
            supportJson(['error' => 'Слишком много вопросов подряд. Попробуйте через час.'], 429);
        }
        $result = supportAnswer($message, supportLlmForUser($pdo, $userId), MF_SUPPORT_KB, [
            'attempt' => min(10, max(1, (int)($data['attempt'] ?? 1))),
            'exclude' => array_slice((array)($data['exclude'] ?? []), 0, 10),
            'context' => (array)($data['context'] ?? []),
        ]);
        if ($result['status'] === 'escalate') {
            if (checkRateLimit('support_ticket_' . $userId, 10, 86400)) {
                $ticket = supportOpenTicket($pdo, $userId, $message, (string)$result['topic'], (string)$result['priority']);
                $result['ticket_id'] = $ticket['id'];
            } else {
                $result['answer'] = 'Сегодня создано слишком много обращений. Открытые обращения находятся на вкладке «Мои обращения».';
            }
        }
        unset($result['reasons']);
        supportJson($result);
    }

    // S6-A5: статьи справки для раздела, из которого открыт помощник.
    if ($method === 'GET' && $action === 'suggest') {
        verifyToken();
        $section = (string)($_GET['section'] ?? '');
        $ids = MF_SUPPORT_SECTION_ARTICLES[$section] ?? MF_SUPPORT_DEFAULT_ARTICLES;
        $byId = array_column(MF_SUPPORT_KB, null, 'id');
        $articles = [];
        foreach ($ids as $id) {
            if (isset($byId[$id])) $articles[] = supportPublicArticle($byId[$id]);
        }
        supportJson(['section' => $section, 'articles' => $articles]);
    }

    if ($method === 'POST' && $action === 'create_ticket') {
        $userId = (int)verifyToken();
        $message = supportNormalize((string)($data['message'] ?? ''));
        if (mb_strlen($message) < 5) {
            supportJson(['error' => 'Опишите вопрос подробнее'], 400);
        }
        if (!checkRateLimit('support_ticket_' . $userId, 10, 86400)) {
            supportJson(['error' => 'Сегодня создано слишком много обращений'], 429);
        }
        $ticket = supportOpenTicket($pdo, $userId, $message, 'other', 'normal');
        supportJson(['success' => true, 'ticket_id' => $ticket['id']]);
    }

    if ($method === 'GET' && $action === 'my_tickets') {
        $userId = (int)verifyToken();
        $st = $pdo->prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 50');
        $st->execute([$userId]);
        supportJson(['tickets' => array_map('supportFormatTicket', $st->fetchAll(PDO::FETCH_ASSOC))]);
    }

    if ($method === 'GET' && $action === 'ticket') {
        $userId = (int)verifyToken();
        $ticket = supportGetTicket($pdo, (int)($_GET['id'] ?? 0));
        if (!$ticket || (int)$ticket['user_id'] !== $userId) {
            supportJson(['error' => 'Обращение не найдено'], 404);
        }
        if (!empty($ticket['user_unread'])) {
            $pdo->prepare('UPDATE support_tickets SET user_unread = 0 WHERE id = ?')->execute([(int)$ticket['id']]);
            $ticket['user_unread'] = 0;
        }
        supportJson([
            'ticket' => supportFormatTicket($ticket),
            'messages' => supportFormatMessages(supportGetMessages($pdo, (int)$ticket['id'])),
        ]);
    }

    if ($method === 'POST' && $action === 'reply') {
        $userId = (int)verifyToken();
        $ticket = supportGetTicket($pdo, (int)($data['id'] ?? 0));
        if (!$ticket || (int)$ticket['user_id'] !== $userId) {
            supportJson(['error' => 'Обращение не найдено'], 404);
        }
        if ($ticket['status'] === 'resolved') {
            supportJson(['error' => 'Обращение закрыто. Создайте новое, если вопрос остался.'], 409);
        }
        $body = supportNormalize((string)($data['message'] ?? ''));
        if ($body === '') {
            supportJson(['error' => 'Пустое сообщение'], 400);
        }
        if (!checkRateLimit('support_reply_' . $userId, 30, 3600)) {
            supportJson(['error' => 'Слишком много сообщений. Попробуйте позже.'], 429);
        }
        supportAddMessage($pdo, (int)$ticket['id'], 'user', $userId, $body);
        supportJson(['success' => true]);
    }

    if ($method === 'GET' && $action === 'admin_list') {
        supportRequireModerator();
        $status = trim((string)($_GET['status'] ?? 'new'));
        if ($status !== 'all' && !in_array($status, MF_SUPPORT_STATUSES, true)) {
            $status = 'new';
        }
        $where = $status === 'all' ? '1=1' : 't.status = ?';
        $st = $pdo->prepare("
            SELECT t.*, u.first_name, u.last_name, u.email
            FROM support_tickets t
            JOIN users u ON u.id = t.user_id
            WHERE {$where}
            ORDER BY FIELD(t.priority, 'urgent', 'high', 'normal'), t.updated_at DESC
            LIMIT 100
        ");
        $st->execute($status === 'all' ? [] : [$status]);
        $rows = array_map(static function ($t) {
            return supportFormatTicket($t) + [
                'user_name' => trim(($t['first_name'] ?? '') . ' ' . ($t['last_name'] ?? '')),
                'user_email' => $t['email'] ?? '',
            ];
        }, $st->fetchAll(PDO::FETCH_ASSOC));
        supportJson(['tickets' => $rows, 'status' => $status]);
    }

    if ($method === 'GET' && $action === 'admin_ticket') {
        supportRequireModerator();
        $ticket = supportGetTicket($pdo, (int)($_GET['id'] ?? 0));
        if (!$ticket) {
            supportJson(['error' => 'Обращение не найдено'], 404);
        }
        supportJson([
            'ticket' => supportFormatTicket($ticket),
            'messages' => supportFormatMessages(supportGetMessages($pdo, (int)$ticket['id'])),
        ]);
    }

    if ($method === 'POST' && $action === 'admin_reply') {
        $adminId = supportRequireModerator();
        $ticket = supportGetTicket($pdo, (int)($data['id'] ?? 0));
        $body = supportNormalize((string)($data['message'] ?? ''));
        if (!$ticket) {
            supportJson(['error' => 'Обращение не найдено'], 404);
        }
        if ($body === '') {
            supportJson(['error' => 'Пустой ответ'], 400);
        }
        $id = (int)$ticket['id'];
        supportAddMessage($pdo, $id, 'moderator', $adminId, $body);
        if ($ticket['status'] === 'new') {
            $pdo->prepare("UPDATE support_tickets SET status = 'reviewed' WHERE id = ?")->execute([$id]);
        }
        mfModerationLog($pdo, $adminId, 'support_reply', 'support_ticket', $id, mb_substr($body, 0, 200));
        insertAppNotification($pdo, (int)$ticket['user_id'], $adminId, 'support_reply', $id, $body);
        supportJson(['success' => true]);
    }

    if ($method === 'POST' && $action === 'admin_status') {
        $adminId = supportRequireModerator();
        $ticket = supportGetTicket($pdo, (int)($data['id'] ?? 0));
        $status = trim((string)($data['status'] ?? ''));
        if (!$ticket) {
            supportJson(['error' => 'Обращение не найдено'], 404);
        }
        if (!in_array($status, MF_SUPPORT_STATUSES, true)) {
            supportJson(['error' => 'Неверный статус'], 400);
        }
        $pdo->prepare('UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?')
            ->execute([$status, gmdate('Y-m-d H:i:s'), (int)$ticket['id']]);
        mfModerationLog($pdo, $adminId, 'support_status', 'support_ticket', (int)$ticket['id'], $status);
        supportJson(['success' => true]);
    }

    supportJson(['error' => 'Unknown action'], 400);
} catch (Throwable $e) {
    supportJson(['error' => 'Не удалось обработать запрос'], 500);
}
