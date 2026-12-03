<?php
/**
 * Sprint 7, Абылай: Trust & Safety — фейки и боты.
 *
 * Часть 1 (без БД): токен формы, одноразовые почты, имена, подсети, оценка риска.
 * Часть 2 (HTTP + БД): регистрация ботом и человеком, антиспам, очередь модератора, права.
 *   Нужны APP_ENV=development, локальная БД и MODERATOR_PANEL_PASSWORD; база очищается от тестовых строк.
 *
 * Запуск:
 *   php tests/trust_safety_test.php
 *   MF_TEST_URL=http://localhost:8140 APP_ENV=development DB_HOST='127.0.0.1;port=3318' DB_USER=root DB_PASS=qa \
 *     DB_NAME=mendflow MODERATOR_PANEL_PASSWORD=trust-local-only php tests/trust_safety_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/trust_lib.php';

$passed = 0;
$failed = 0;
function check(string $name, bool $cond, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) { $passed++; echo "  ok   {$name}\n"; return; }
    $failed++;
    echo "  FAIL {$name}" . ($detail !== '' ? " — {$detail}" : '') . "\n";
}

echo "── Токен формы\n";
$now = time();
$t = mfTrustIssueFormToken($now - 10);
$v = mfTrustVerifyFormToken($t, $now * 1000.0);
check('токен 10 секунд назад принимается', $v['ok'] === true);
check('время заполнения считается', ($v['fill_ms'] ?? 0) === 10000, (string)($v['fill_ms'] ?? ''));
check('токен 1 секунду назад — слишком быстро', mfTrustVerifyFormToken(mfTrustIssueFormToken($now - 1), $now * 1000.0)['kind'] === 'signup_too_fast');
check('токен старше 2 часов — устарел', mfTrustVerifyFormToken(mfTrustIssueFormToken($now - 7300), $now * 1000.0)['kind'] === 'signup_expired');
check('без токена', mfTrustVerifyFormToken('', null)['kind'] === 'signup_no_token');
check('мусор вместо токена', mfTrustVerifyFormToken('abc', null)['kind'] === 'signup_bad_token');
[$ts, $nonce, $sig] = explode('.', $t);
check('подделанное время с чужой подписью', mfTrustVerifyFormToken(($ts - 100) . ".{$nonce}.{$sig}", $now * 1000.0)['kind'] === 'signup_bad_token');
check('подпись другого секрета', mfTrustVerifyFormToken("{$ts}.{$nonce}." . hash_hmac('sha256', "{$ts}.{$nonce}", 'guess'), $now * 1000.0)['kind'] === 'signup_bad_token');

echo "── Почта, имя, подсеть\n";
check('mailinator — одноразовая', mfTrustIsDisposableEmail('bot1@mailinator.com'));
check('поддомен одноразового сервиса', mfTrustIsDisposableEmail('x@abc.mailinator.com'));
check('регистр не важен', mfTrustIsDisposableEmail('X@YopMail.COM'));
check('gmail — обычная', !mfTrustIsDisposableEmail('student@gmail.com'));
check('похожий, но другой домен', !mfTrustIsDisposableEmail('a@notmailinator.com.kz'));
check('цифры в имени', mfTrustNameSuspicious('user8812', 'Bot'));
check('ссылка в имени', mfTrustNameSuspicious('Купи', 'www.spam.ru'));
check('имя = фамилия', mfTrustNameSuspicious('Test', 'test'));
check('обычное имя', !mfTrustNameSuspicious('Абылай', 'Асылхан'));
check('IPv4 → /24', mfTrustIpPrefix('203.0.113.45') === '203.0.113.0/24');
check('IPv6 → /48', mfTrustIpPrefix('2001:db8:abcd:12::1') === '2001:db8:abcd::/48');
check('мусор → unknown', mfTrustIpPrefix('xx') === 'unknown');

echo "── Оценка риска\n";
$human = [
    'age_hours' => 400, 'email_verified' => true, 'disposable_email' => false, 'has_avatar' => true,
    'has_profile_text' => true, 'name_suspicious' => false, 'fill_ms' => 42000, 'signup_cluster' => 0,
    'fr_sent_30d' => 6, 'fr_accepted_30d' => 5, 'guard_events_7d' => 0, 'reporters' => 0, 'fake_reporters' => 0,
    'early_actions' => 0, 'review' => null,
];
$r = mfTrustScoreFromFacts($human);
check('обычный студент: 0 баллов, норма', $r['score'] === 0 && $r['level'] === 'ok', json_encode($r, JSON_UNESCAPED_UNICODE));

$newbie = ['age_hours' => 2, 'has_avatar' => false, 'has_profile_text' => false] + $human;
$r = mfTrustScoreFromFacts($newbie);
check('новичок без профиля: только «пустой профиль», норма', $r['score'] === 10 && $r['level'] === 'ok');

$classmates = ['signup_cluster' => 4] + $newbie;
$r = mfTrustScoreFromFacts($classmates);
check('группа однокурсников с одного Wi-Fi остаётся в норме', $r['level'] === 'ok' && $r['score'] === 25, json_encode($r, JSON_UNESCAPED_UNICODE));

$bot = [
    'age_hours' => 3, 'email_verified' => true, 'disposable_email' => false, 'has_avatar' => false,
    'has_profile_text' => false, 'name_suspicious' => true, 'fill_ms' => 3400, 'signup_cluster' => 7,
    'fr_sent_30d' => 25, 'fr_accepted_30d' => 1, 'guard_events_7d' => 2, 'reporters' => 1, 'fake_reporters' => 1,
    'early_actions' => 30, 'review' => null,
];
$r = mfTrustScoreFromFacts($bot);
check('бот из фермы: подозрительный', $r['level'] === 'suspect' && $r['score'] === 100, json_encode($r, JSON_UNESCAPED_UNICODE));
$codes = array_column($r['signals'], 'code');
check('у бота видны все причины', !array_diff(['empty_profile', 'name_suspicious', 'fast_signup', 'signup_cluster', 'friend_spam', 'guard_blocks', 'reports', 'fake_reports', 'early_burst'], $codes), implode(',', $codes));
check('оценка не выше 100', $r['score'] <= 100);
$r = mfTrustScoreFromFacts(['review' => 'legit'] + $bot);
check('проверенный модератором — «проверен», даже с высокими баллами', $r['level'] === 'trusted');
$r = mfTrustScoreFromFacts(['fr_sent_30d' => 9, 'fr_accepted_30d' => 0] + $human);
check('меньше 10 заявок — не спам заявками', !in_array('friend_spam', array_column($r['signals'], 'code'), true));
$r = mfTrustScoreFromFacts(['disposable_email' => true, 'email_verified' => false] + $human);
check('одноразовая неподтверждённая почта — наблюдать', $r['level'] === 'watch' && $r['score'] === 40);

/* ═══ Часть 2: HTTP API и БД ═══════════════════════════════════ */
$base = rtrim((string)getenv('MF_TEST_URL'), '/');
if ($base === '') {
    echo "MF_TEST_URL не задан: API-проверки пропущены\n{$passed} passed, {$failed} failed\n";
    exit($failed ? 1 : 0);
}
if (env('APP_ENV') !== 'development' || !preg_match('/^(127\.0\.0\.1|localhost)/', (string)env('DB_HOST'))) {
    echo "Нужны APP_ENV=development и локальная БД\n";
    exit(1);
}
$modPw = (string)env('MODERATOR_PANEL_PASSWORD', '');

$pdo = new PDO('mysql:host=' . env('DB_HOST') . ';dbname=' . env('DB_NAME') . ';charset=utf8mb4', env('DB_USER'), env('DB_PASS'),
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

function call(?string $token, string $method, string $path, ?array $body = null, array $headers = []): array
{
    global $base;
    $ch = curl_init($base . '/api/' . $path);
    $h = $headers;
    if ($token) $h[] = 'Authorization: Bearer ' . $token;
    if ($body !== null) {
        $h[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
    }
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $h, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10]);
    $text = (string)curl_exec($ch);
    return ['code' => (int)curl_getinfo($ch, CURLINFO_HTTP_CODE), 'json' => json_decode($text, true) ?? [], 'text' => $text];
}

$tag = 'tns' . bin2hex(random_bytes(3));
$pdo->exec("DELETE FROM rate_limits");
$pdo->exec("DELETE FROM trust_events");

function regBody(string $first, string $last, string $email, array $extra = []): array
{
    return array_merge(['firstName' => $first, 'lastName' => $last, 'email' => $email, 'password' => 'Qa!Test1234'], $extra);
}
function verifyAndLogin(string $email): array
{
    global $pdo;
    $st = $pdo->prepare('SELECT code FROM email_verifications WHERE email = ? ORDER BY id DESC LIMIT 1');
    $st->execute([$email]);
    $r = call(null, 'POST', 'verify-email.php', ['email' => $email, 'code' => $st->fetchColumn()]);
    return ['token' => $r['json']['token'] ?? null, 'id' => (int)($r['json']['user']['id'] ?? 0)];
}
function userExists(string $email): bool
{
    global $pdo;
    $st = $pdo->prepare('SELECT 1 FROM users WHERE email = ?');
    $st->execute([$email]);
    return (bool)$st->fetchColumn();
}

echo "── Регистрация: боты\n";
$e = "{$tag}a@example.test";
$r = call(null, 'POST', 'register.php', regBody('Бот', 'Прямой', $e));
check('прямой запрос без токена отклонён', $r['code'] === 400 && ($r['json']['trust_block'] ?? '') === 'signup_no_token' && !userExists($e), $r['text']);

$r = call(null, 'POST', 'register.php', regBody('Бот', 'Ловушка', $e, ['form_token' => mfTrustIssueFormToken(time() - 10), 'contact_note' => 'http://spam']));
check('заполненное скрытое поле — отказ', $r['code'] === 400 && ($r['json']['trust_block'] ?? '') === 'signup_honeypot' && !userExists($e), $r['text']);

$tok = call(null, 'GET', 'trust.php?action=signup_token');
check('API выдаёт токен формы без входа', $tok['code'] === 200 && substr_count($tok['json']['token'] ?? '', '.') === 2);
$r = call(null, 'POST', 'register.php', regBody('Бот', 'Быстрый', $e, ['form_token' => $tok['json']['token'] ?? '']));
check('отправка сразу после получения токена — слишком быстро', $r['code'] === 400 && ($r['json']['trust_block'] ?? '') === 'signup_too_fast', $r['text']);

$r = call(null, 'POST', 'register.php', regBody('Бот', 'Почта', "{$tag}@mailinator.com", ['form_token' => mfTrustIssueFormToken(time() - 10)]));
check('одноразовая почта — отказ с понятным текстом', $r['code'] === 400 && ($r['json']['trust_block'] ?? '') === 'signup_disposable' && str_contains($r['json']['error'] ?? '', 'одноразовой'), $r['text']);

$r = call(null, 'POST', 'register-company.php', ['companyName' => 'Bot LLC', 'email' => "{$tag}c@example.test", 'password' => 'Qa!Test1234']);
check('регистрация компании без токена тоже закрыта', $r['code'] === 400 && ($r['json']['trust_block'] ?? '') === 'signup_no_token', $r['text']);
$r = call(null, 'POST', 'register-university.php', ['universityName' => 'Bot Uni', 'email' => "{$tag}u@example.test", 'password' => 'Qa!Test1234']);
check('регистрация университета без токена тоже закрыта', $r['code'] === 400 && ($r['json']['trust_block'] ?? '') === 'signup_no_token', $r['text']);

echo "── Регистрация: человек\n";
$reuse = mfTrustIssueFormToken(time() - 25);
$r = call(null, 'POST', 'register.php', regBody('Абылай', 'Тестов', $e, ['form_token' => $reuse]));
check('человек с токеном регистрируется', $r['code'] === 200 && !empty($r['json']['requires_verification']) && userExists($e), $r['text']);
$st = $pdo->prepare('SELECT ts.fill_ms, ts.ip_prefix FROM trust_signups ts JOIN users u ON u.id = ts.user_id WHERE u.email = ?');
$st->execute([$e]);
$sig = $st->fetch(PDO::FETCH_ASSOC);
check('записаны время заполнения и подсеть (не полный IP)', $sig && (int)$sig['fill_ms'] >= 25000 && str_ends_with($sig['ip_prefix'], '/24') || ($sig && str_ends_with($sig['ip_prefix'], '/48')), json_encode($sig));
$r = call(null, 'POST', 'register.php', regBody('Бот', 'Повтор', "{$tag}b@example.test", ['form_token' => $reuse]));
check('тот же токен второй раз — отказ', $r['code'] === 400 && ($r['json']['trust_block'] ?? '') === 'signup_token_reuse' && !userExists("{$tag}b@example.test"), $r['text']);

$human = verifyAndLogin($e);
check('человек подтвердил почту и вошёл', (bool)$human['token']);

echo "── Антиспам действий\n";
$pdo->exec('DELETE FROM rate_limits');
$codes = [];
for ($i = 1; $i <= 4; $i++) {
    $codes[] = call($human['token'], 'POST', 'posts.php', ['content' => "Пост номер {$i}: ищу команду на хакатон по ML"])['code'];
}
check('новый аккаунт: 3 поста за 10 минут проходят, 4-й — 429', $codes === [200, 200, 200, 429], implode(',', $codes));
$r = call($human['token'], 'POST', 'posts.php', ['content' => 'ещё один']);
check('ответ 429 объясняет причину', $r['code'] === 429 && str_contains($r['json']['error'] ?? '', 'Новым аккаунтам') && ($r['json']['trust_block'] ?? '') === 'rate_post', $r['text']);

// «Состарим» аккаунт: обычные лимиты, но одинаковый текст больше 3 раз в час запрещён.
$pdo->prepare('UPDATE users SET created_at = NOW() - INTERVAL 30 DAY WHERE id = ?')->execute([$human['id']]);
$pdo->exec('DELETE FROM rate_limits');
$postId = (int)$pdo->query('SELECT id FROM posts WHERE user_id = ' . (int)$human['id'] . ' ORDER BY id DESC LIMIT 1')->fetchColumn();
$codes = [];
for ($i = 1; $i <= 4; $i++) {
    $codes[] = call($human['token'], 'POST', 'comments.php', ['postId' => $postId, 'content' => 'Заходите на мой канал, там бесплатные курсы!!!'])['code'];
}
check('одинаковый комментарий: 3 проходят, 4-й — 429', $codes === [200, 200, 200, 429], implode(',', $codes));
$r = call($human['token'], 'POST', 'comments.php', ['postId' => $postId, 'content' => 'А другой текст можно написать сразу']);
check('другой текст после блокировки проходит', $r['code'] === 200, $r['text']);
$r = call($human['token'], 'POST', 'comments.php', ['postId' => $postId, 'content' => '  ЗАХОДИТЕ на мой   канал, там бесплатные курсы!!! ']);
check('регистр и пробелы не обходят проверку', $r['code'] === 429 && ($r['json']['trust_block'] ?? '') === 'dup_text', $r['text']);
$r = call($human['token'], 'POST', 'comments.php', ['postId' => $postId, 'content' => 'ок']);
$r2 = call($human['token'], 'POST', 'comments.php', ['postId' => $postId, 'content' => 'ок']);
$r3 = call($human['token'], 'POST', 'comments.php', ['postId' => $postId, 'content' => 'ок']);
$r4 = call($human['token'], 'POST', 'comments.php', ['postId' => $postId, 'content' => 'ок']);
check('короткие ответы («ок») не считаются рассылкой', $r4['code'] === 200, $r4['text']);

echo "── Ферма ботов → очередь модератора\n";
$pdo->exec('DELETE FROM rate_limits');
$farm = [];
for ($i = 1; $i <= 4; $i++) {
    $em = "{$tag}farm{$i}@example.test";
    call(null, 'POST', 'register.php', regBody("user{$i}{$i}77", 'Promo', $em, ['form_token' => mfTrustIssueFormToken(time() - 3)]));
    $farm[] = verifyAndLogin($em);
}
check('4 аккаунта фермы созданы', count(array_filter($farm, fn($f) => $f['token'])) === 4);
$bot = $farm[0];
$targets = [];
for ($i = 1; $i <= 12; $i++) {
    $pdo->prepare("INSERT INTO users (first_name, last_name, email, password_hash, email_verified_at) VALUES ('Цель', ?, ?, 'x', NOW())")
        ->execute(["N{$i}", "{$tag}t{$i}@example.test"]);
    $targets[] = (int)$pdo->lastInsertId();
}
$codes = [];
foreach ($targets as $tid) {
    $codes[] = call($bot['token'], 'POST', 'friends.php', ['action' => 'send', 'user_id' => $tid, 'to_id' => $tid])['code'];
}
$okCount = count(array_filter($codes, fn($c) => $c === 200));
check('новый аккаунт: не больше 10 заявок в друзья за час', $okCount === 10 && in_array(429, $codes, true), implode(',', $codes));
call($human['token'], 'POST', 'reports.php', ['target_type' => 'user', 'target_id' => $bot['id'], 'reason' => 'fake', 'comment' => 'Шлёт всем заявки']);
$r = call($human['token'], 'POST', 'reports.php', ['target_type' => 'user', 'target_id' => $bot['id'], 'reason' => 'fake']);
check('жалоба с причиной «фейк» принимается', $r['code'] === 200, $r['text']);

echo "── Доступ к очереди\n";
check('без входа — 401', call(null, 'GET', 'trust.php?action=queue')['code'] === 401);
check('обычный пользователь — 403', call($human['token'], 'GET', 'trust.php?action=queue', null, ["X-Moderator-Password: {$modPw}"])['code'] === 403);
$pdo->prepare("INSERT INTO users (first_name, last_name, email, password_hash, role, email_verified_at) VALUES ('Мод', 'Тест', ?, ?, 'moderator', NOW())")
    ->execute(["{$tag}mod@example.test", password_hash('Qa!Test1234', PASSWORD_DEFAULT)]);
$login = call(null, 'POST', 'login.php', ['email' => "{$tag}mod@example.test", 'password' => 'Qa!Test1234']);
$mod = $login['json']['token'] ?? null;
check('модератор вошёл', (bool)$mod, $login['text']);
check('модератор без пароля панели — 403', call($mod, 'GET', 'trust.php?action=queue')['code'] === 403);
check('модератор с неверным паролем — 403', call($mod, 'GET', 'trust.php?action=queue', null, ['X-Moderator-Password: wrong'])['code'] === 403);

$q = call($mod, 'GET', 'trust.php?action=queue', null, ["X-Moderator-Password: {$modPw}"]);
check('очередь открывается модератору', $q['code'] === 200, $q['text']);
$byId = [];
foreach ($q['json']['users'] ?? [] as $u) $byId[$u['user_id']] = $u;
$botRow = $byId[$bot['id']] ?? null;
check('бот из фермы в очереди как подозрительный', $botRow && $botRow['level'] === 'suspect', json_encode($botRow, JSON_UNESCAPED_UNICODE));
$codes = $botRow ? array_column($botRow['signals'], 'code') : [];
check('причины у бота: кластер, имя, заявки, антиспам, жалобы «фейк»', !array_diff(['signup_cluster', 'name_suspicious', 'guard_blocks', 'fake_reports'], $codes), implode(',', $codes));
check('человек не попал в подозрительные', !isset($byId[$human['id']]) || $byId[$human['id']]['level'] !== 'suspect');
$st = $q['json']['stats'] ?? [];
check('сводка: регистрации остановлены по причинам', ($st['signup_blocked']['signup_no_token'] ?? 0) >= 3 && ($st['signup_blocked']['signup_honeypot'] ?? 0) >= 1 && ($st['signup_blocked']['signup_disposable'] ?? 0) >= 1, json_encode($st));
check('сводка: действия заблокированы', ($st['action_blocked']['rate_post'] ?? 0) >= 1 && ($st['action_blocked']['dup_text'] ?? 0) >= 1 && ($st['action_blocked']['rate_friend_request'] ?? 0) >= 1, json_encode($st));
check('в ответе нет полного IP', !preg_match('/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.(?!0\/)\d{1,3}\b/', $q['text']));

echo "── Решения модератора\n";
$r = call($mod, 'POST', 'trust.php', ['action' => 'review', 'user_id' => $farm[1]['id'], 'verdict' => 'legit', 'note' => 'однокурсник'], ["X-Moderator-Password: {$modPw}"]);
check('«Это человек» сохраняется', $r['code'] === 200 && ($r['json']['verdict'] ?? '') === 'legit', $r['text']);
$q2 = call($mod, 'GET', 'trust.php?action=queue&min_score=0', null, ["X-Moderator-Password: {$modPw}"]);
check('проверенный аккаунт уходит из очереди', !in_array($farm[1]['id'], array_column($q2['json']['users'] ?? [], 'user_id'), true));
$pdo->exec('DELETE FROM rate_limits');
$codes = [];
for ($i = 1; $i <= 4; $i++) $codes[] = call($farm[1]['token'], 'POST', 'posts.php', ['content' => "Проверенный новичок, пост {$i}"])['code'];
check('у проверенного новичка обычные лимиты (4 поста подряд)', $codes === [200, 200, 200, 200], implode(',', $codes));

$r = call($mod, 'POST', 'trust.php', ['action' => 'review', 'user_id' => $bot['id'], 'verdict' => 'fake', 'note' => 'ферма'], ["X-Moderator-Password: {$modPw}"]);
check('«Фейк» банит аккаунт', $r['code'] === 200 && (int)$pdo->query('SELECT is_banned FROM users WHERE id = ' . (int)$bot['id'])->fetchColumn() === 1, $r['text']);
check('сессии забаненного бота завершены', call($bot['token'], 'GET', 'notifications.php')['code'] === 401);
$log = $pdo->query("SELECT action FROM moderation_logs WHERE target_id = " . (int)$bot['id'] . " ORDER BY id")->fetchAll(PDO::FETCH_COLUMN);
check('решение записано в журнал модераторов', in_array('trust_fake', $log, true) && in_array('platform_ban', $log, true), implode(',', $log));
$r = call($mod, 'POST', 'trust.php', ['action' => 'review', 'user_id' => $bot['id'], 'verdict' => 'delete'], ["X-Moderator-Password: {$modPw}"]);
check('неизвестное решение — 400', $r['code'] === 400);

echo "\n{$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
