<?php
/**
 * Sprint 7, Абылай: Trust & Safety API.
 *   GET  trust.php?action=signup_token   — токен формы регистрации (без входа)
 *   GET  trust.php?action=queue          — очередь «Фейки и боты» (модератор + пароль панели)
 *   GET  trust.php?action=user&id=N      — оценка одного аккаунта (модератор + пароль панели)
 *   POST trust.php {action: review, user_id, verdict: legit|fake, note}
 */
error_reporting(0);
ini_set('display_errors', 0);
ob_start();

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/moderation_lib.php';
require_once __DIR__ . '/trust_lib.php';

function trustJson($data, int $code = 200): void
{
    while (ob_get_level() > 0) ob_end_clean();
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

try {
    global $pdo;
    mfTrustEnsureSchema($pdo);
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $action = trim((string)($_GET['action'] ?? ''));

    if ($method === 'GET' && $action === 'signup_token') {
        if (!checkRateLimit('trust_token', 300, 600)) {
            trustJson(['error' => 'Слишком много запросов. Подождите несколько минут.'], 429);
        }
        trustJson(['token' => mfTrustIssueFormToken(), 'min_fill_sec' => MF_TRUST_MIN_FILL_SEC]);
    }

    $adminId = verifyToken();
    if (!canPlatformAdmin($adminId)) {
        trustJson(['error' => 'Forbidden'], 403);
    }
    mfRequireModeratorPanelPassword();

    if ($method === 'GET' && $action === 'queue') {
        $min = isset($_GET['min_score']) ? max(0, min(100, (int)$_GET['min_score'])) : MF_TRUST_LEVEL_WATCH;
        $rows = mfTrustQueue($pdo, 100, $min);
        foreach ($rows as &$r) unset($r['facts']['review']);
        unset($r);
        trustJson([
            'users'      => $rows,
            'stats'      => mfTrustStats($pdo),
            'thresholds' => ['watch' => MF_TRUST_LEVEL_WATCH, 'suspect' => MF_TRUST_LEVEL_SUSPECT],
        ]);
    }

    if ($method === 'GET' && $action === 'user') {
        $id = (int)($_GET['id'] ?? 0);
        $facts = $id > 0 ? mfTrustFacts($pdo, $id) : null;
        if (!$facts) trustJson(['error' => 'Пользователь не найден'], 404);
        trustJson(['user_id' => $id, 'facts' => $facts] + mfTrustScoreFromFacts($facts));
    }

    if ($method === 'POST') {
        $data = json_decode(file_get_contents('php://input'), true) ?: [];
        if (($data['action'] ?? '') === 'review') {
            $res = mfTrustReview($pdo, $adminId, (int)($data['user_id'] ?? 0), (string)($data['verdict'] ?? ''), (string)($data['note'] ?? ''));
            if (!$res['ok']) trustJson(['error' => $res['error']], 400);
            trustJson(['success' => true] + $res);
        }
    }

    trustJson(['error' => 'Unknown action'], 400);
} catch (Throwable $e) {
    error_log('trust.php: ' . $e->getMessage());
    trustJson(['error' => 'Server error'], 500);
}
