<?php
/**
 * Регрессия: приватные проекты, сессии, лимиты попыток.
 * Создаёт пользователей и очищает rate_limits, поэтому работает только с локальной БД.
 *
 * Запуск: php -S localhost:8099 (с router), затем
 *   MF_TEST_URL=http://localhost:8099 php tests/security_regression_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/trust_lib.php'; // S7-A: регистрация требует токен формы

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

/* ── Без сервера и БД: определение IP клиента ─────────────────── */
$_SERVER = ['REMOTE_ADDR' => '203.0.113.9', 'HTTP_X_FORWARDED_FOR' => '1.2.3.4', 'HTTP_CF_CONNECTING_IP' => '1.2.3.4'];
check('прямой клиент не подменяет IP заголовками', mfClientIp() === '203.0.113.9');
$_SERVER = ['REMOTE_ADDR' => '162.158.1.1', 'HTTP_CF_CONNECTING_IP' => '198.51.100.7', 'HTTP_X_FORWARDED_FOR' => '1.2.3.4'];
check('за Cloudflare берём CF-Connecting-IP', mfClientIp() === '198.51.100.7');
$_SERVER = ['REMOTE_ADDR' => '2606:4700::1', 'HTTP_CF_CONNECTING_IP' => '2001:db8::5'];
check('Cloudflare по IPv6', mfClientIp() === '2001:db8::5');
$_SERVER = ['REMOTE_ADDR' => '162.158.1.1', 'HTTP_CF_CONNECTING_IP' => 'мусор'];
check('мусор в заголовке Cloudflare игнорируется', mfClientIp() === '162.158.1.1');
check('CIDR: вне подсети', !mfIpInCidr('10.0.1.1', '10.0.0.0/24'));
check('CIDR: внутри подсети с неполным байтом', mfIpInCidr('10.0.0.200', '10.0.0.128/25'));
check('CIDR: IPv4 не совпадает с IPv6', !mfIpInCidr('10.0.0.1', '2606:4700::/32'));

$base = rtrim((string)getenv('MF_TEST_URL'), '/');
if ($base === '') {
    echo "MF_TEST_URL не задан: API-проверки пропущены\n{$passed} passed, {$failed} failed\n";
    exit($failed ? 1 : 0);
}
if (env('APP_ENV') !== 'development' || !preg_match('/^(127\.0\.0\.1|localhost)/', (string)env('DB_HOST'))) {
    echo "Нужны APP_ENV=development и локальная БД\n";
    exit(1);
}

$pdo = new PDO(
    'mysql:host=' . env('DB_HOST') . ';dbname=' . env('DB_NAME') . ';charset=utf8mb4',
    env('DB_USER'),
    env('DB_PASS'),
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
);

function call(?string $token, string $method, string $path, ?array $body = null, array $headers = []): array
{
    global $base;
    $ch = curl_init($base . '/api/' . $path);
    $h = $headers;
    if ($token) {
        $h[] = 'Authorization: Bearer ' . $token;
    }
    if ($body !== null) {
        $h[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
    }
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST  => $method,
        CURLOPT_HTTPHEADER     => $h,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HEADER         => true,
        CURLOPT_TIMEOUT        => 3,
    ]);
    $raw = (string)curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $headerSize = (int)curl_getinfo($ch, CURLINFO_HEADER_SIZE);
    $text = substr($raw, $headerSize);
    return ['code' => $code, 'json' => json_decode($text, true) ?? [], 'text' => $text, 'headers' => substr($raw, 0, $headerSize)];
}

/** Читает начало SSE-потока и обрывает соединение: поток сам не закрывается. */
function sseHead(?string $token, string $path, array $headers = []): string
{
    global $base;
    $received = '';
    $ch = curl_init($base . '/api/' . $path);
    curl_setopt_array($ch, [
        CURLOPT_HTTPHEADER    => $token ? array_merge($headers, ['Authorization: Bearer ' . $token]) : $headers,
        CURLOPT_TIMEOUT       => 5,
        CURLOPT_WRITEFUNCTION => static function ($ch, string $chunk) use (&$received): int {
            $received .= $chunk;
            return str_contains($received, 'connected') ? 0 : strlen($chunk);
        },
    ]);
    curl_exec($ch);
    return $received;
}

function makeUser(string $name): array
{
    global $pdo;
    $pdo->exec('DELETE FROM rate_limits');
    $email = $name . bin2hex(random_bytes(4)) . '@example.test';
    call(null, 'POST', 'register.php', ['firstName' => $name, 'lastName' => 'T', 'email' => $email, 'password' => 'Qa!Test1234', 'form_token' => mfTrustIssueFormToken(time() - 5)]);
    $st = $pdo->prepare('SELECT code FROM email_verifications WHERE email = ? ORDER BY id DESC LIMIT 1');
    $st->execute([$email]);
    $r = call(null, 'POST', 'verify-email.php', ['email' => $email, 'code' => $st->fetchColumn()]);
    return ['token' => $r['json']['token'] ?? null, 'id' => $r['json']['user']['id'] ?? 0, 'email' => $email, 'headers' => $r['headers']];
}

$owner = makeUser('owner');
$other = makeUser('other');
check('пользователи созданы', $owner['token'] && $other['token']);

/* ── Приватный проект ─────────────────────────────────────────── */
$prj = call($owner['token'], 'POST', 'projects.php', ['action' => 'create', 'title' => 'Закрытый', 'description' => 'SECRET', 'category' => 'other', 'is_public' => 0])['json']['project'];
$pid = (int)$prj['id'];
$post = call($owner['token'], 'POST', 'project_posts.php', ['action' => 'create', 'project_id' => $pid, 'content' => 'SECRET'])['json']['post'];
$postId = (int)$post['id'];
$task = (int)call($owner['token'], 'POST', 'project_tasks.php', ['action' => 'create', 'project_id' => $pid, 'title' => 'T'])['json']['task']['id'];
call($owner['token'], 'POST', 'project_tasks.php', ['action' => 'comment', 'task_id' => $task, 'content' => 'SECRET']);
call($owner['token'], 'POST', 'project_roles.php', ['action' => 'create', 'project_id' => $pid, 'title' => 'SECRET', 'slots' => 1]);
$idea = (int)call($owner['token'], 'POST', 'feature_requests.php', ['action' => 'create', 'project_id' => $pid, 'title' => 'SECRET', 'description' => 'SECRET'])['json']['idea']['id'];

$reads = [
    'detail'        => "projects.php?action=detail&id={$pid}",
    'members'       => "projects.php?action=members&id={$pid}",
    'posts'         => "project_posts.php?project_id={$pid}",
    'roles'         => "project_roles.php?project_id={$pid}",
    'task comments' => "project_tasks.php?action=comments&task_id={$task}",
    'idea'          => "feature_requests.php?id={$idea}",
];
foreach ($reads as $name => $path) {
    foreach (['аноним' => null, 'посторонний' => $other['token']] as $who => $token) {
        $r = call($token, 'GET', $path);
        check("{$who} не читает {$name}", in_array($r['code'], [401, 403], true) && !str_contains($r['text'], 'SECRET'), (string)$r['code']);
    }
    $r = call($owner['token'], 'GET', $path);
    check("владелец читает {$name}", $r['code'] === 200, (string)$r['code']);
}
foreach ([
    'like'         => ['action' => 'like', 'post_id' => $postId],
    'react'        => ['action' => 'react', 'post_id' => $postId, 'emoji' => '🔥'],
    'comment'      => ['action' => 'comment', 'post_id' => $postId, 'content' => 'evil'],
    'get_comments' => ['action' => 'get_comments', 'post_id' => $postId],
    'get_activity' => ['action' => 'get_activity', 'project_id' => $pid],
] as $name => $body) {
    check("посторонний: {$name} запрещён", call($other['token'], 'POST', 'project_posts.php', $body)['code'] === 403);
}
check('посторонний не подписывается', call($other['token'], 'POST', 'projects.php', ['action' => 'follow', 'id' => $pid])['code'] === 403);
check('посторонний не подаёт заявку', call($other['token'], 'POST', 'projects.php', ['action' => 'join_request', 'id' => $pid])['code'] === 403);
check('посторонний не видит присутствие', call($other['token'], 'GET', "presence.php?project_id={$pid}")['code'] === 403);
check('посторонний не отмечается в проекте', call($other['token'], 'POST', 'presence.php', ['project_id' => $pid])['code'] === 403);
check('посторонний не видит набор текста', call($other['token'], 'GET', "typing.php?context_type=project_post_comment&context_id={$postId}")['code'] === 403);
check('посторонний не подключается к SSE проекта', call($other['token'], 'GET', "sse.php?channel=project&project_id={$pid}")['code'] === 403);
check('владелец подключается к SSE проекта', str_contains(sseHead($owner['token'], "sse.php?channel=project&project_id={$pid}"), 'connected'));

/* ── Публичный проект работает как раньше ─────────────────────── */
$pub = (int)call($owner['token'], 'POST', 'projects.php', ['action' => 'create', 'title' => 'Открытый', 'description' => 'd', 'category' => 'other', 'is_public' => 1])['json']['project']['id'];
$pubPost = (int)call($owner['token'], 'POST', 'project_posts.php', ['action' => 'create', 'project_id' => $pub, 'content' => 'x'])['json']['post']['id'];
check('аноним читает посты публичного', call(null, 'GET', "project_posts.php?project_id={$pub}")['code'] === 200);
check('аноним читает роли публичного', call(null, 'GET', "project_roles.php?project_id={$pub}")['code'] === 200);
check('посторонний лайкает пост публичного', call($other['token'], 'POST', 'project_posts.php', ['action' => 'like', 'post_id' => $pubPost])['code'] === 200);
check('посторонний подписывается на публичный', call($other['token'], 'POST', 'projects.php', ['action' => 'follow', 'id' => $pub])['code'] === 200);
check('посторонний подаёт заявку в публичный', call($other['token'], 'POST', 'projects.php', ['action' => 'join_request', 'id' => $pub])['code'] === 200);
check('заявка в несуществующий проект — 404', call($other['token'], 'POST', 'projects.php', ['action' => 'join_request', 'id' => 99999999])['code'] === 404);

/* ── Токен и cookie ───────────────────────────────────────────── */
check('токен в URL не принимается', call(null, 'GET', 'notifications.php?token=' . urlencode($owner['token']))['code'] === 401);
$cookie = ['Cookie: mf_token=' . $owner['token']];
check('cookie не авторизует обычный API', call(null, 'GET', 'notifications.php', null, $cookie)['code'] === 401);
check('cookie авторизует SSE', str_contains(sseHead(null, 'sse.php?channel=global', $cookie), 'connected'));
check('SSE без cookie и заголовка — 401', call(null, 'GET', 'sse.php?channel=global')['code'] === 401);
check('cookie при входе HttpOnly и SameSite', (bool)preg_match('/set-cookie: mf_token=[^\r\n]*HttpOnly[^\r\n]*SameSite=Lax/i', $owner['headers']));
$r = call($owner['token'], 'POST', 'session.php', ['action' => 'cookie']);
check('session.php выдаёт cookie', $r['code'] === 200 && stripos($r['headers'], 'set-cookie: mf_token=') !== false);
check('session.php без токена — 401', call(null, 'POST', 'session.php', ['action' => 'cookie'])['code'] === 401);

/* ── Выход ────────────────────────────────────────────────────── */
$pdo->exec('DELETE FROM rate_limits');
$second = call(null, 'POST', 'login.php', ['email' => $owner['email'], 'password' => 'Qa!Test1234'])['json']['token'];
$r = call($second, 'POST', 'session.php', ['action' => 'logout']);
check('выход успешен', $r['code'] === 200);
check('выход удаляет cookie', (bool)preg_match('/set-cookie: mf_token=(deleted|;)/i', $r['headers']));
check('после выхода токен не работает', call($second, 'GET', 'notifications.php')['code'] === 401);
check('другая сессия не затронута', call($owner['token'], 'GET', 'notifications.php')['code'] === 200);

/* ── Лимиты попыток ───────────────────────────────────────────── */
$pdo->exec('DELETE FROM rate_limits');
$codes = [];
for ($i = 0; $i < 42; $i++) {
    $email = 'nobody' . $i . '@example.test';
    $codes[] = call(null, 'POST', 'login.php', ['email' => $email, 'password' => 'bad'], ['X-Forwarded-For: 10.1.0.' . $i])['code'];
}
check('X-Forwarded-For не обходит лимит по IP', in_array(429, $codes, true));

$pdo->exec('DELETE FROM rate_limits');
$codes = [];
for ($i = 0; $i < 21; $i++) {
    $codes[] = call(null, 'POST', 'login.php', ['email' => $other['email'], 'password' => 'bad'])['code'];
}
check('20 неудачных входов блокируют аккаунт', end($codes) === 429 && $codes[19] === 401, implode(',', array_slice($codes, -2)));
$pdo->exec('DELETE FROM rate_limits');
check('верный пароль проходит после снятия лимита', call(null, 'POST', 'login.php', ['email' => $other['email'], 'password' => 'Qa!Test1234'])['code'] === 200);

$victim = 'victim' . bin2hex(random_bytes(4)) . '@example.test';
call(null, 'POST', 'register.php', ['firstName' => 'V', 'lastName' => 'T', 'email' => $victim, 'password' => 'Qa!Test1234', 'form_token' => mfTrustIssueFormToken(time() - 5)]);
$pdo->exec('DELETE FROM rate_limits');
$codes = [];
for ($i = 0; $i < 9; $i++) {
    $codes[] = call(null, 'POST', 'verify-email.php', ['email' => $victim, 'code' => '000000'])['code'];
}
check('8 неверных кодов блокируют подбор', end($codes) === 429 && $codes[7] === 400, implode(',', $codes));

/* ── Sprint 6, Абылай: аудит доступа (S6-A4) ─────────────────── */
$pdo->exec('DELETE FROM rate_limits');
check('поиск людей без входа пуст', call(null, 'GET', 'search.php?q=' . urlencode('owner') . '&type=people')['json']['people'] === []);
$found = call($other['token'], 'GET', 'search.php?q=' . urlencode($owner['email']) . '&type=people')['json']['people'] ?? null;
check('поиск по email не находит человека', is_array($found) && $found === [], json_encode($found));
check('поиск по имени работает для вошедших', count(call($other['token'], 'GET', 'search.php?q=owner&type=people')['json']['people'] ?? []) > 0);
check('список пользователей без входа закрыт', call(null, 'GET', 'users.php')['code'] === 401);
check('список людей в «Сети» без входа закрыт', call(null, 'GET', 'network.php')['code'] === 401);
check('счётчик пользователей остаётся публичным', isset(call(null, 'GET', 'users.php?count=1')['json']['count']));
$pdo->prepare('INSERT INTO friendships (sender_id, receiver_id, status) VALUES (?, ?, "accepted")')->execute([$owner['id'], $other['id']]);
// S7-A: у аккаунта младше суток свой строгий лимит (20 сообщений за 10 минут, tests/trust_safety_test.php).
// Здесь проверяется лимит по IP, поэтому аккаунт «старим».
$pdo->prepare('UPDATE users SET created_at = NOW() - INTERVAL 30 DAY WHERE id = ?')->execute([$owner['id']]);
$pdo->exec('DELETE FROM rate_limits');
$codes = [];
for ($i = 0; $i < 31; $i++) {
    $codes[] = call($owner['token'], 'POST', 'messages.php', ['to_id' => $other['id'], 'content' => 'тест ' . $i])['code'];
}
check('31-е сообщение за минуту отклоняется', end($codes) === 429 && $codes[29] === 200, implode(',', array_slice($codes, -3)));

/* ── Sprint 6, Абылай: сессии и новое устройство (S6-A2, S6-A3) ─ */
$pdo->exec('DELETE FROM rate_limits');
$pdo->prepare('DELETE FROM known_devices WHERE user_id = ?')->execute([$other['id']]);
$loginAs = static function (string $ua) use ($other): array {
    return call(null, 'POST', 'login.php', ['email' => $other['email'], 'password' => 'Qa!Test1234'], ['User-Agent: ' . $ua]);
};
$chromeMac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
$firefoxWin = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0';
$a = $loginAs($chromeMac)['json']['token'] ?? null;
$countNotif = static function () use ($pdo, $other): int {
    $st = $pdo->prepare("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = 'new_device'");
    $st->execute([$other['id']]);
    return (int)$st->fetchColumn();
};
$n0 = $countNotif();
$loginAs($chromeMac);
check('повторный вход с того же устройства не тревожит', $countNotif() === $n0);
$b = $loginAs($firefoxWin)['json']['token'] ?? null;
check('вход с нового устройства создаёт уведомление', $countNotif() === $n0 + 1);
$list = call($b, 'POST', 'session.php', ['action' => 'list'])['json']['sessions'] ?? [];
$devices = array_column($list, 'device');
check('список сессий показывает устройства', in_array('Firefox · Windows', $devices, true) && in_array('Chrome · macOS', $devices, true), json_encode($devices, JSON_UNESCAPED_UNICODE));
check('в списке нет токенов и полного IP', strpos(json_encode($list), (string)$a) === false && !preg_match('/\d+\.\d+\.\d+\.\d+/', json_encode($list)));
$foreign = $pdo->prepare('SELECT id FROM sessions WHERE user_id = ? LIMIT 1');
$foreign->execute([$owner['id']]);
check('чужую сессию завершить нельзя', call($b, 'POST', 'session.php', ['action' => 'revoke', 'id' => (int)$foreign->fetchColumn()])['code'] === 404);
// Два входа с «Chrome · macOS» бывают в одну секунду, поэтому сессию $a ищем по токену, а не по устройству в списке.
$aSt = $pdo->prepare('SELECT id FROM sessions WHERE token = ?');
$aSt->execute([$a]);
$aId = (int)$aSt->fetchColumn();
check('свою другую сессию завершить можно', call($b, 'POST', 'session.php', ['action' => 'revoke', 'id' => $aId])['code'] === 200);
check('завершённая сессия больше не работает', call($a, 'GET', 'friends.php?type=count')['code'] === 401);
$loginAs($chromeMac);
call($b, 'POST', 'session.php', ['action' => 'revoke_others']);
check('«выйти на остальных» оставляет только текущую', count(call($b, 'POST', 'session.php', ['action' => 'list'])['json']['sessions'] ?? []) === 1);

echo "{$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
