<?php
/**
 * Обращения: права доступа и связка с панелью модерации через настоящий API и БД.
 * Создаёт пользователей и обращения, поэтому только для тестовой базы (APP_ENV=development).
 *
 * Запуск: php -S localhost:8101, затем
 *   MF_TEST_URL=http://localhost:8101 php tests/support_api_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/support_lib.php';
require_once __DIR__ . '/../api/trust_lib.php'; // S7-A: регистрация требует токен формы

if (env('APP_ENV') !== 'development') {
    exit("Только для тестовой базы: нужен APP_ENV=development\n");
}

$base = rtrim((string)getenv('MF_TEST_URL'), '/') ?: 'http://localhost:8101';
$modPass = (string)env('MODERATOR_PANEL_PASSWORD', '');
$pdo = new PDO('mysql:host=' . env('DB_HOST') . ';dbname=' . env('DB_NAME') . ';charset=utf8mb4', env('DB_USER'), env('DB_PASS'), [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);

$passed = 0;
$failed = 0;

function check(string $name, bool $cond, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
    } else {
        $failed++;
        echo "  FAIL {$name}" . ($detail !== '' ? " ({$detail})" : '') . "\n";
    }
}

/** @return array{0:int,1:array} */
function call(string $method, string $path, ?array $body = null, ?string $token = null, ?string $modPassword = null): array
{
    global $base;
    $headers = ['Content-Type: application/json'];
    if ($token) {
        $headers[] = 'Authorization: Bearer ' . $token;
    }
    if ($modPassword !== null) {
        $headers[] = 'X-Moderator-Password: ' . $modPassword;
    }
    $ch = curl_init($base . '/api/' . $path);
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 30,
    ]);
    if ($body !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_UNICODE));
    }
    $raw = (string)curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    return [$code, json_decode($raw, true) ?: ['_raw' => mb_substr($raw, 0, 200)]];
}

function makeUser(PDO $pdo, string $tag): array
{
    $email = 'support-test-' . $tag . '-' . bin2hex(random_bytes(4)) . '@example.com';
    $password = 'Test-' . bin2hex(random_bytes(6)) . '-Aa1!';
    [$code, $reg] = call('POST', 'register.php', ['firstName' => 'Тест', 'lastName' => ucfirst($tag), 'email' => $email, 'password' => $password, 'form_token' => mfTrustIssueFormToken(time() - 5)]);
    if ($code >= 300) {
        exit("register failed {$code}: " . json_encode($reg, JSON_UNESCAPED_UNICODE) . "\n");
    }
    $pdo->prepare('UPDATE users SET email_verified_at = UTC_TIMESTAMP() WHERE email = ?')->execute([$email]);
    [$code, $login] = call('POST', 'login.php', ['email' => $email, 'password' => $password]);
    if (empty($login['token'])) {
        exit("login failed {$code}: " . json_encode($login, JSON_UNESCAPED_UNICODE) . "\n");
    }
    $st = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $st->execute([$email]);
    return ['id' => (int)$st->fetchColumn(), 'token' => $login['token']];
}

$alice = makeUser($pdo, 'alice');
$bob = makeUser($pdo, 'bob');
$mod = makeUser($pdo, 'mod');
$pdo->exec('ALTER TABLE users ADD COLUMN IF NOT EXISTS is_platform_admin TINYINT(1) NOT NULL DEFAULT 0');
$pdo->prepare('UPDATE users SET is_platform_admin = 1 WHERE id = ?')->execute([$mod['id']]);
$uniq = bin2hex(random_bytes(3));

/* ── Вопросы ──────────────────────────────────────────────────────────────── */
[$code] = call('POST', 'support.php', ['action' => 'ask', 'message' => 'Забыл пароль']);
check('ask requires login', $code === 401, (string)$code);

[$code, $r] = call('POST', 'support.php', ['action' => 'ask', 'message' => ''], $alice['token']);
check('empty question rejected', $code === 400, (string)$code);

[$code, $r] = call('POST', 'support.php', ['action' => 'ask', 'message' => 'Забыл пароль'], $alice['token']);
check('article answer', $code === 200 && $r['status'] === 'answered' && $r['articles'][0]['id'] === 'forgot-password', json_encode($r, JSON_UNESCAPED_UNICODE));
check('internal reasons hidden', !array_key_exists('reasons', $r));
check('no ticket for plain question', empty($r['ticket_id']));

[$code, $r] = call('POST', 'support.php', ['action' => 'ask', 'message' => 'Какая столица Франции?'], $alice['token']);
check('no_match without ticket', $r['status'] === 'no_match' && empty($r['ticket_id']));

/* ── Попытки: модератор предлагается только на третьей ────────────────────── */
$q = "Какая столица Франции {$uniq}?";
[$code, $a1] = call('POST', 'support.php', ['action' => 'ask', 'message' => $q, 'attempt' => 1], $alice['token']);
[$code, $a3] = call('POST', 'support.php', ['action' => 'ask', 'message' => 'Не понятно', 'attempt' => 3, 'context' => [$q, 'А точнее?'], 'exclude' => ['theme']], $alice['token']);
check('first attempt no offer', $a1['status'] === 'no_match' && $a1['offer_human'] === false, json_encode($a1, JSON_UNESCAPED_UNICODE));
check('third attempt offers', $a3['status'] === 'no_match' && $a3['offer_human'] === true, json_encode($a3, JSON_UNESCAPED_UNICODE));
[$code] = call('POST', 'support.php', ['action' => 'ask', 'message' => 'Забыл пароль', 'attempt' => 'мусор', 'context' => 'строка', 'exclude' => [['x'], 5]], $alice['token']);
check('bad attempt params ignored', $code === 200, (string)$code);

/* ── Чувствительная тема сразу создаёт обращение ──────────────────────────── */
$question = "Меня взломали, помогите {$uniq}";
[$code, $r] = call('POST', 'support.php', ['action' => 'ask', 'message' => $question], $alice['token']);
$ticketId = (int)($r['ticket_id'] ?? 0);
check('sensitive creates ticket', $r['status'] === 'escalate' && $ticketId > 0, json_encode($r, JSON_UNESCAPED_UNICODE));

[$code, $r2] = call('POST', 'support.php', ['action' => 'ask', 'message' => $question], $alice['token']);
check('repeat does not duplicate', (int)($r2['ticket_id'] ?? 0) === $ticketId);

[$code, $r] = call('POST', 'support.php', ['action' => 'ask', 'message' => "Мне угрожают {$uniq}"], $bob['token']);
$urgentId = (int)($r['ticket_id'] ?? 0);
check('urgent ticket', $urgentId > 0 && $r['priority'] === 'urgent');

[$code, $r] = call('POST', 'support.php', ['action' => 'create_ticket', 'message' => "Не нашёл ответа {$uniq}"], $bob['token']);
check('manual ticket', $code === 200 && !empty($r['ticket_id']));
[$code] = call('POST', 'support.php', ['action' => 'create_ticket', 'message' => 'а'], $bob['token']);
check('too short ticket rejected', $code === 400, (string)$code);

/* ── Чужие обращения закрыты ──────────────────────────────────────────────── */
[$code, $r] = call('GET', 'support.php?action=my_tickets', null, $alice['token']);
check('own list', $code === 200 && in_array($ticketId, array_column($r['tickets'], 'id'), true));
check('foreign not in list', !in_array($urgentId, array_column($r['tickets'], 'id'), true));
[$code] = call('GET', "support.php?action=ticket&id={$ticketId}", null, $bob['token']);
check('foreign ticket hidden', $code === 404, (string)$code);
[$code] = call('POST', 'support.php', ['action' => 'reply', 'id' => $ticketId, 'message' => 'чужой ответ'], $bob['token']);
check('foreign reply rejected', $code === 404, (string)$code);

/* ── Те же права, что у панели модерации ──────────────────────────────────── */
foreach ([['GET', 'support.php?action=admin_list&status=all', null], ['GET', "support.php?action=admin_ticket&id={$ticketId}", null], ['POST', 'support.php', ['action' => 'admin_reply', 'id' => $ticketId, 'message' => 'x']], ['POST', 'support.php', ['action' => 'admin_status', 'id' => $ticketId, 'status' => 'resolved']]] as [$m, $p, $b]) {
    [$code] = call($m, $p, $b, $alice['token'], $modPass);
    check("user cannot moderate: {$p}", $code === 403, (string)$code);
    [$code] = call($m, $p, $b, $mod['token']);
    check("password required: {$p}", $code === 403, (string)$code);
    [$code] = call($m, $p, $b, $mod['token'], 'wrong-password');
    check("wrong password: {$p}", $code === 403, (string)$code);
}

[$code, $r] = call('GET', 'support.php?action=admin_list&status=new', null, $mod['token'], $modPass);
$ids = array_column($r['tickets'] ?? [], 'id');
check('moderator sees tickets', $code === 200 && in_array($ticketId, $ids, true), (string)$code);
check('urgent goes first', ($r['tickets'][0]['priority'] ?? '') === 'urgent');

[$code, $access] = call('GET', 'admin.php?action=access', null, $mod['token']);
check('nav badge counts tickets', (int)($access['new_reports_count'] ?? 0) >= 3, json_encode($access));
[$code, $stats] = call('GET', 'admin.php?action=stats', null, $mod['token'], $modPass);
check('stats include tickets', (int)($stats['stats']['support_new'] ?? 0) >= 3, json_encode($stats));

/* ── Ответ модератора доходит до пользователя ─────────────────────────────── */
$reply = "Смените пароль и проверьте почту {$uniq}";
[$code] = call('POST', 'support.php', ['action' => 'admin_reply', 'id' => $ticketId, 'message' => $reply], $mod['token'], $modPass);
check('moderator replies', $code === 200, (string)$code);

[$code, $r] = call('GET', 'support.php?action=my_tickets', null, $alice['token']);
$mine = array_values(array_filter($r['tickets'], static fn ($t) => $t['id'] === $ticketId))[0];
check('status moved to reviewed', $mine['status'] === 'reviewed');
check('user sees unread', $mine['user_unread'] === true);

[$code, $r] = call('GET', "support.php?action=ticket&id={$ticketId}", null, $alice['token']);
check('user reads reply', end($r['messages'])['body'] === $reply && end($r['messages'])['sender'] === 'moderator');
check('read clears unread', $r['ticket']['user_unread'] === false);

$st = $pdo->prepare("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = 'support_reply' AND post_id = ?");
$st->execute([$alice['id'], $ticketId]);
check('notification created', (int)$st->fetchColumn() === 1);
[$code, $notif] = call('GET', 'notifications.php', null, $alice['token']);
$hit = array_filter($notif['notifications'] ?? [], static fn ($n) => $n['type'] === 'support_reply' && (int)$n['ref_id'] === $ticketId);
check('notification visible to user', (bool)$hit, json_encode(array_column($notif['notifications'] ?? [], 'type')));

[$code, $logs] = call('GET', 'admin.php?action=logs&limit=20', null, $mod['token'], $modPass);
$hit = array_filter($logs['logs'] ?? [], static fn ($l) => $l['action'] === 'support_reply' && (int)$l['target_id'] === $ticketId);
check('reply in moderation log', (bool)$hit);

[$code] = call('POST', 'support.php', ['action' => 'reply', 'id' => $ticketId, 'message' => 'Сменил, спасибо'], $alice['token']);
check('user can follow up', $code === 200, (string)$code);

[$code] = call('POST', 'support.php', ['action' => 'admin_status', 'id' => $ticketId, 'status' => 'bogus'], $mod['token'], $modPass);
check('bad status rejected', $code === 400, (string)$code);
[$code] = call('POST', 'support.php', ['action' => 'admin_status', 'id' => $ticketId, 'status' => 'resolved'], $mod['token'], $modPass);
check('moderator resolves', $code === 200, (string)$code);
[$code] = call('POST', 'support.php', ['action' => 'reply', 'id' => $ticketId, 'message' => 'Ещё вопрос'], $alice['token']);
check('closed ticket rejects reply', $code === 409, (string)$code);

/* ── Текст после символа < сохраняется и выводится как текст ───────────────── */
[$code, $r] = call('POST', 'support.php', ['action' => 'create_ticket', 'message' => "Код < 5 цифр <b>жирный</b> {$uniq}"], $alice['token']);
[$code, $t] = call('GET', 'support.php?action=ticket&id=' . (int)$r['ticket_id'], null, $alice['token']);
check('special chars stored as is', $t['messages'][0]['body'] === "Код < 5 цифр <b>жирный</b> {$uniq}", json_encode($t, JSON_UNESCAPED_UNICODE));

/* ── Журнал и лимит модели (она подменена, сеть не используется) ───────── */
supportEnsureSchema($pdo);
$pdo->exec('DELETE FROM support_llm_calls');
putenv('SUPPORT_GEMINI_API_KEY=test-key');
putenv('SUPPORT_LLM_DAILY_LIMIT=2');
$fake = static fn () => [200, json_encode(['usage' => ['prompt_tokens' => 500, 'completion_tokens' => 200], 'choices' => [['finish_reason' => 'stop', 'message' => ['content' => json_encode(['can_answer' => true, 'answer' => 'Откройте восстановление пароля.', 'cited' => ['forgot-password']])]]]])];
$llm = supportLlmForUser($pdo, $alice['id'], $fake);
$r = supportAnswer('Забыл пароль', $llm);
check('llm answer through log', $r['source'] === 'llm', $r['source']);
$row = $pdo->query('SELECT * FROM support_llm_calls ORDER BY id DESC LIMIT 1')->fetch();
check('call logged', (int)$row['user_id'] === $alice['id'] && (int)$row['tokens_in'] === 500 && (int)$row['http_status'] === 200 && $row['error'] === null);
check('log has no question text', !in_array('question', array_keys($row), true) && !str_contains(json_encode($row, JSON_UNESCAPED_UNICODE), 'Забыл'));

$r = supportAnswer('Забыл пароль', supportLlmForUser($pdo, $alice['id'], static fn () => [500, 'oops']));
check('failed call → article', $r['source'] === 'article' && $r['status'] === 'answered');
$row = $pdo->query('SELECT * FROM support_llm_calls ORDER BY id DESC LIMIT 1')->fetch();
check('failure logged', $row['error'] === 'http_500');

check('daily limit stops calls', supportLlmForUser($pdo, $alice['id'], $fake) === null);
$usage = supportLlmUsage30d($pdo);
check('usage counted', $usage['calls'] === 2 && $usage['tokens'] === 700, json_encode($usage));
[$code, $stats] = call('GET', 'admin.php?action=stats', null, $mod['token'], $modPass);
check('ai usage in panel stats', (int)($stats['stats']['support_ai_calls_30d'] ?? -1) === 2 && (int)($stats['stats']['support_ai_tokens_30d'] ?? -1) === 700, json_encode($stats['stats'] ?? []));
putenv('SUPPORT_GEMINI_API_KEY=');
unset($_ENV['SUPPORT_GEMINI_API_KEY']);
check('no key → no llm', supportLlmForUser($pdo, $alice['id'], $fake) === null);
putenv('SUPPORT_LLM_DAILY_LIMIT');

/* ── Лимит вопросов ───────────────────────────────────────────────────────── */
$limited = false;
for ($i = 0; $i < 22; $i++) {
    [$code] = call('POST', 'support.php', ['action' => 'ask', 'message' => 'Как сменить пароль'], $bob['token']);
    if ($code === 429) {
        $limited = true;
        break;
    }
}
check('question rate limit', $limited);

echo "passed {$passed}, failed {$failed}\n";
exit($failed > 0 ? 1 : 0);
