<?php
/**
 * ai_moderation_lib.php — ИИ-проверка постов и комментариев (S7-R3, владелец — Рената).
 *
 * Сервис: ai-moderation/service.py (FastAPI в Docker на том же сервере).
 * Настройки (.env):
 *   AI_MODERATION_URL          http://127.0.0.1:8077 — пусто: проверка выключена
 *   AI_MODERATION_KEY          общий ключ с сервисом (MODERATION_API_KEY)
 *   AI_MODERATION_TIMEOUT_MS   сколько ждать ответа, по умолчанию 2500
 *   AI_MODERATION_MODEL_ACTION review (по умолчанию) | block — что делать, если текст отклонила нейросеть
 *                              (block: не публиковать; review: опубликовать и поставить в очередь)
 *
 * Правила:
 * - Сервис недоступен или ответил ошибкой → публикация НЕ блокируется (fail-open), в журнал пишется error.
 * - Мат и язык вражды (правила) → публикация отклоняется, автор видит причину.
 * - Пограничный текст → публикуется и попадает модератору во вкладку «ИИ-проверка».
 * - Текст сообщений в журнал не пишется: модератор видит текущий текст объекта, пока тот существует.
 */

require_once __DIR__ . '/config.php';

const AI_MOD_MAX_TEXT = 20000;

function aiModEnsureSchema(PDO $pdo): void
{
    static $done = false;
    if ($done) {
        return;
    }
    $sql = @file_get_contents(dirname(__DIR__) . '/sql/41_ai_moderation.sql');
    if ($sql) {
        $pdo->exec(preg_replace('/^\s*--.*$/m', '', $sql));
    }
    $done = true;
}

function aiModConfig(): array
{
    $action = strtolower(trim((string)env('AI_MODERATION_MODEL_ACTION', 'review')));
    return [
        'url'          => rtrim(trim((string)env('AI_MODERATION_URL', '')), '/'),
        'key'          => (string)env('AI_MODERATION_KEY', ''),
        'timeout_ms'   => max(200, (int)env('AI_MODERATION_TIMEOUT_MS', 2500)),
        'model_action' => in_array($action, ['block', 'review'], true) ? $action : 'review',
    ];
}

/**
 * Проверяет текст в сервисе. Никогда не бросает исключений.
 * status: approved | needs_review | rejected | error | skipped
 */
function mfAiModerationCheck(string $text, string $kind = 'post'): array
{
    $cfg = aiModConfig();
    $base = ['status' => 'skipped', 'reason' => null, 'reason_text' => null, 'toxicity' => null,
        'detected_by' => null, 'categories' => [], 'fragments' => [], 'model' => null, 'latency_ms' => null];
    if ($cfg['url'] === '' || trim($text) === '') {
        return $base;
    }
    if (!in_array($kind, ['post', 'comment'], true)) {
        $kind = 'post';
    }

    $started = microtime(true);
    $payload = json_encode(['text' => mb_substr($text, 0, AI_MOD_MAX_TEXT), 'kind' => $kind], JSON_UNESCAPED_UNICODE);
    $code = 0;
    $body = false;

    if (function_exists('curl_init')) {
        $ch = curl_init($cfg['url'] . '/v1/moderate');
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $payload,
            CURLOPT_HTTPHEADER     => ['Content-Type: application/json', 'X-Api-Key: ' . $cfg['key']],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT_MS => min(500, $cfg['timeout_ms']),
            CURLOPT_TIMEOUT_MS     => $cfg['timeout_ms'],
            CURLOPT_NOSIGNAL       => true,
        ]);
        $body = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        if (PHP_VERSION_ID < 80000) {
            curl_close($ch);
        }
    } else {
        $ctx = stream_context_create(['http' => [
            'method' => 'POST', 'ignore_errors' => true, 'timeout' => $cfg['timeout_ms'] / 1000,
            'header' => "Content-Type: application/json\r\nX-Api-Key: {$cfg['key']}\r\n", 'content' => $payload,
        ]]);
        $body = @file_get_contents($cfg['url'] . '/v1/moderate', false, $ctx);
        $headers = function_exists('http_get_last_response_headers') ? (http_get_last_response_headers() ?? []) : ($http_response_header ?? []);
        if (isset($headers[0]) && preg_match('/\s(\d{3})\b/', $headers[0], $m)) {
            $code = (int)$m[1];
        }
    }

    $latency = (int)round((microtime(true) - $started) * 1000);
    $data = is_string($body) ? json_decode($body, true) : null;
    $known = ['approved', 'needs_review', 'rejected', 'error'];
    if ($code !== 200 || !is_array($data) || !in_array($data['status'] ?? '', $known, true)) {
        return ['status' => 'error', 'reason' => 'SERVICE_UNAVAILABLE', 'latency_ms' => $latency,
            'detected_by' => 'system'] + $base;
    }

    return [
        'status'      => $data['status'],
        'reason'      => isset($data['reason']) ? (string)$data['reason'] : null,
        'reason_text' => isset($data['reason_text']) ? (string)$data['reason_text'] : null,
        'toxicity'    => isset($data['toxicity']) ? (float)$data['toxicity'] : null,
        'detected_by' => isset($data['detected_by']) ? (string)$data['detected_by'] : null,
        'categories'  => array_values(array_map('strval', (array)($data['categories'] ?? []))),
        'fragments'   => array_values(array_map('strval', (array)($data['fragments'] ?? []))),
        'model'       => isset($data['model']) ? (string)$data['model'] : null,
        'latency_ms'  => $latency,
    ];
}

/** Нужно ли не публиковать текст по результату проверки. */
function mfAiModerationBlocks(array $check): bool
{
    if (($check['status'] ?? '') !== 'rejected') {
        return false;
    }
    $by = $check['detected_by'] ?? '';
    if ($by === 'regex') {
        return true;
    }
    return $by === 'neural' && aiModConfig()['model_action'] === 'block';
}

/** Текст ошибки для автора. */
function mfAiModerationUserMessage(array $check): string
{
    switch ($check['reason'] ?? '') {
        case 'PROFANITY_RULE':
            return 'Текст не прошёл автоматическую проверку: в нём есть ненормативная лексика. Уберите её и опубликуйте снова.';
        case 'HATE_SLUR_RULE':
            return 'Текст не прошёл автоматическую проверку: в нём есть оскорбительные слова. Уберите их и опубликуйте снова.';
        default:
            return 'Текст не прошёл автоматическую проверку: он похож на оскорбление. Переформулируйте его. '
                . 'Если считаете, что это ошибка, напишите в раздел «Помощь».';
    }
}

/** Записывает результат проверки. Ошибки записи не мешают публикации. */
function mfAiModerationRecord(PDO $pdo, array $check, string $targetType, ?int $targetId, int $userId): ?int
{
    if (($check['status'] ?? 'skipped') === 'skipped') {
        return null;
    }
    try {
        aiModEnsureSchema($pdo);
        $status = (string)$check['status'];
        // В очередь попадает опубликованный спорный текст: пограничный или отклонённый нейросетью в режиме review.
        $review = ($targetId && ($status === 'needs_review' || ($status === 'rejected' && !mfAiModerationBlocks($check))))
            ? 'pending' : 'none';
        $pdo->prepare('INSERT INTO ai_moderation_checks
            (target_type, target_id, user_id, status, reason, detected_by, toxicity, categories, model, latency_ms, review_status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())')
            ->execute([
                $targetType, $targetId, $userId, $status,
                $check['reason'] ?? null, $check['detected_by'] ?? null,
                isset($check['toxicity']) ? round((float)$check['toxicity'], 4) : null,
                $check['categories'] ? mb_substr(implode(',', $check['categories']), 0, 255) : null,
                $check['model'] ?? null, $check['latency_ms'] ?? null, $review,
            ]);
        return (int)$pdo->lastInsertId();
    } catch (Throwable $e) {
        error_log('ai_moderation record: ' . $e->getMessage());
        return null;
    }
}

/**
 * Точка подключения в posts.php и comments.php: проверить текст до записи в базу.
 * Если текст надо отклонить — пишет журнал, отвечает 422 и завершает запрос.
 * Иначе возвращает результат, который после вставки передаётся в mfAiModerationRecord().
 */
function mfAiModerationGate(PDO $pdo, int $userId, string $text, string $kind, string $targetType): array
{
    $check = mfAiModerationCheck($text, $kind);
    if (mfAiModerationBlocks($check)) {
        mfAiModerationRecord($pdo, $check, $targetType, null, $userId);
        http_response_code(422);
        echo json_encode([
            'error' => mfAiModerationUserMessage($check),
            'moderation' => ['reason' => $check['reason'], 'fragments' => $check['fragments']],
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
    return $check;
}

/* ───────────── Панель модерации ───────────── */

function aiModTextColumn(PDO $pdo, string $table): string
{
    $cols = $pdo->query("SHOW COLUMNS FROM {$table}")->fetchAll(PDO::FETCH_COLUMN);
    return in_array('text', $cols, true) ? 'text' : 'content';
}

/** Текущий текст и автор объекта (или null, если объект удалён). */
function aiModTargetPreview(PDO $pdo, string $type, ?int $id): ?array
{
    if (!$id) {
        return null;
    }
    $map = ['post' => 'posts', 'comment' => 'comments', 'company_comment' => 'company_comments'];
    if (!isset($map[$type])) {
        return null;
    }
    try {
        $table = $map[$type];
        $col = aiModTextColumn($pdo, $table);
        $extra = $type === 'post' ? 'NULL AS post_id' : 't.post_id';
        $st = $pdo->prepare("SELECT t.{$col} AS body, {$extra} FROM {$table} t WHERE t.id = ? LIMIT 1");
        $st->execute([$id]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return null;
        }
        return ['text' => mb_substr((string)$row['body'], 0, 1000), 'post_id' => $row['post_id'] ? (int)$row['post_id'] : $id];
    } catch (Throwable $e) {
        return null;
    }
}

function mfAiModerationList(PDO $pdo, string $filter = 'pending', int $limit = 50): array
{
    aiModEnsureSchema($pdo);
    $limit = max(1, min(200, $limit));
    $where = [
        'pending'   => "c.review_status = 'pending'",
        'confirmed' => "c.review_status = 'confirmed'",
        'dismissed' => "c.review_status = 'dismissed'",
        'blocked'   => "c.status = 'rejected' AND c.target_id IS NULL",
        'all'       => "c.status <> 'approved'",
    ][$filter] ?? "c.review_status = 'pending'";

    $rows = $pdo->query("
        SELECT c.*, u.first_name, u.last_name
        FROM ai_moderation_checks c LEFT JOIN users u ON u.id = c.user_id
        WHERE {$where}
        ORDER BY c.id DESC LIMIT {$limit}
    ")->fetchAll(PDO::FETCH_ASSOC);

    return array_map(static function (array $r) use ($pdo) {
        $preview = aiModTargetPreview($pdo, (string)$r['target_type'], $r['target_id'] ? (int)$r['target_id'] : null);
        return [
            'id'            => (int)$r['id'],
            'target_type'   => $r['target_type'],
            'target_id'     => $r['target_id'] ? (int)$r['target_id'] : null,
            'exists'        => $preview !== null,
            'text'          => $preview['text'] ?? null,
            'post_id'       => $preview['post_id'] ?? null,
            'user_id'       => (int)$r['user_id'],
            'author_name'   => trim(($r['first_name'] ?? '') . ' ' . ($r['last_name'] ?? '')),
            'status'        => $r['status'],
            'reason'        => $r['reason'],
            'detected_by'   => $r['detected_by'],
            'toxicity'      => $r['toxicity'] !== null ? (float)$r['toxicity'] : null,
            'categories'    => $r['categories'] ? explode(',', $r['categories']) : [],
            'model'         => $r['model'],
            'review_status' => $r['review_status'],
            'reviewed_at'   => $r['reviewed_at'] ? utcDate($r['reviewed_at']) : null,
            'created_at'    => utcDate($r['created_at']),
        ];
    }, $rows);
}

/** confirm — нарушение подтверждено, объект удаляется; dismiss — ложная тревога, объект остаётся. */
function mfAiModerationDecide(PDO $pdo, int $adminId, int $checkId, string $decision): array
{
    if (!in_array($decision, ['confirm', 'dismiss'], true)) {
        return ['ok' => false, 'code' => 400, 'error' => 'decision: confirm | dismiss'];
    }
    aiModEnsureSchema($pdo);
    $st = $pdo->prepare("SELECT * FROM ai_moderation_checks WHERE id = ? LIMIT 1");
    $st->execute([$checkId]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        return ['ok' => false, 'code' => 404, 'error' => 'Проверка не найдена'];
    }
    if ($row['review_status'] !== 'pending') {
        return ['ok' => false, 'code' => 409, 'error' => 'Решение по этой проверке уже принято'];
    }

    $deleted = false;
    if ($decision === 'confirm' && $row['target_id']) {
        if ($row['target_type'] === 'company_comment') {
            $del = $pdo->prepare('DELETE FROM company_comments WHERE id = ?');
            $del->execute([(int)$row['target_id']]);
            $deleted = $del->rowCount() > 0;
        } else {
            require_once __DIR__ . '/moderation_lib.php';
            $deleted = mfModerationDeleteContent($pdo, (string)$row['target_type'], (int)$row['target_id'])['ok'];
        }
    }

    $newStatus = $decision === 'confirm' ? 'confirmed' : 'dismissed';
    $pdo->prepare("UPDATE ai_moderation_checks SET review_status = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP()
        WHERE id = ? AND review_status = 'pending'")->execute([$newStatus, $adminId, $checkId]);

    if (function_exists('mfModerationLog')) {
        mfModerationLog($pdo, $adminId, 'ai_' . $decision, (string)$row['target_type'],
            $row['target_id'] ? (int)$row['target_id'] : null, 'ai_check=' . $checkId);
    }
    return ['ok' => true, 'review_status' => $newStatus, 'deleted' => $deleted];
}

/** Сводка за период: только агрегаты. */
function mfAiModerationStats(PDO $pdo, int $days = 30): array
{
    aiModEnsureSchema($pdo);
    $days = max(1, min(365, $days));
    $since = "created_at >= UTC_TIMESTAMP() - INTERVAL {$days} DAY";

    $byStatus = [];
    foreach ($pdo->query("SELECT status, detected_by, COUNT(*) n FROM ai_moderation_checks WHERE {$since}
        GROUP BY status, detected_by")->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $byStatus[] = ['status' => $r['status'], 'detected_by' => $r['detected_by'], 'count' => (int)$r['n']];
    }
    $review = ['pending' => 0, 'confirmed' => 0, 'dismissed' => 0];
    foreach ($pdo->query("SELECT review_status, COUNT(*) n FROM ai_moderation_checks
        WHERE review_status <> 'none' AND {$since} GROUP BY review_status")->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $review[$r['review_status']] = (int)$r['n'];
    }
    $lat = $pdo->query("SELECT latency_ms FROM ai_moderation_checks WHERE {$since} AND latency_ms IS NOT NULL
        ORDER BY latency_ms")->fetchAll(PDO::FETCH_COLUMN);
    $p = static function (array $xs, float $q) {
        return $xs ? (int)$xs[min(count($xs) - 1, (int)floor($q * (count($xs) - 1)))] : null;
    };
    $decided = $review['confirmed'] + $review['dismissed'];
    // Не опубликовано = отклонено без созданного объекта (в режиме review отклонённое нейросетью публикуется).
    $blocked = (int)$pdo->query("SELECT COUNT(*) FROM ai_moderation_checks
        WHERE status = 'rejected' AND target_id IS NULL AND {$since}")->fetchColumn();

    return [
        'days'      => $days,
        'total'     => array_sum(array_column($byStatus, 'count')),
        'blocked'   => $blocked,
        'by_status' => $byStatus,
        'review'    => $review,
        // Доля подтверждённых среди рассмотренных: насколько часто очередь указывала на настоящее нарушение.
        'review_precision' => $decided ? round($review['confirmed'] / $decided, 3) : null,
        'latency_ms' => ['p50' => $p($lat, 0.5), 'p95' => $p($lat, 0.95)],
        'enabled'   => aiModConfig()['url'] !== '',
        'model_action' => aiModConfig()['model_action'],
    ];
}
