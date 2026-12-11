<?php
/**
 * S7-M3: регрессия ошибок, найденных прогоном агентов (reports/sprint7/).
 * Создаёт двух пользователей и переписку (пишет в базу из .env), поэтому только локальный стенд
 * с MAIL_SHOW_CODE=1 и TRUSTED_PROXIES=127.0.0.1.
 * Запуск: MF_TEST_URL=http://localhost:8137 php tests/s7_regression_test.php
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$base = rtrim((string)getenv('MF_TEST_URL'), '/');
if (!preg_match('#^http://(localhost|127\.0\.0\.1)(:\d+)?$#', $base)) { fwrite(STDERR, "MF_TEST_URL должен быть локальным\n"); exit(2); }

$passed = 0; $failed = 0;
function check(string $name, bool $cond, string $detail = ''): void {
    global $passed, $failed;
    if ($cond) { $passed++; return; }
    $failed++;
    echo "  FAIL {$name}" . ($detail !== '' ? " — {$detail}" : '') . "\n";
}
function req(string $method, string $path, ?string $token = null, $body = null, string $ip = '10.200.0.1'): array {
    global $base;
    $ch = curl_init($base . '/api/' . $path);
    $h = ['X-Forwarded-For: ' . $ip];
    if ($token) $h[] = 'Authorization: Bearer ' . $token;
    if ($body !== null) { $h[] = 'Content-Type: application/json'; curl_setopt($ch, CURLOPT_POSTFIELDS, is_string($body) ? $body : json_encode($body)); }
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $h, CURLOPT_TIMEOUT => 30]);
    $raw = (string)curl_exec($ch);
    return ['code' => (int)curl_getinfo($ch, CURLINFO_HTTP_CODE), 'json' => json_decode($raw, true) ?? [], 'raw' => $raw];
}
require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/trust_lib.php'; // S7-A: подписанный токен формы регистрации

function signup(string $tag): array {
    $email = "s7reg.{$tag}." . bin2hex(random_bytes(3)) . '@qa.mendflow.test';
    $pass = 'Qa!Reg' . bin2hex(random_bytes(3)) . 'X1';
    $ip = '10.201.' . random_int(0, 255) . '.' . random_int(1, 254);
    $r = req('POST', 'register.php', null, ['firstName' => 'Рег', 'lastName' => $tag, 'email' => $email, 'password' => $pass, 'form_token' => mfTrustIssueFormToken(time() - 5)], $ip);
    $code = $r['json']['verification_code'] ?? $r['json']['dev_code'] ?? null;
    $v = req('POST', 'verify-email.php', null, ['email' => $email, 'code' => (string)$code], $ip);
    return ['token' => $v['json']['token'] ?? null, 'id' => (int)($v['json']['user']['id'] ?? 0)];
}

$a = signup('A'); $b = signup('B');
check('два пользователя созданы', $a['token'] && $b['token']);

// Дружба: без неё сообщения запрещены.
req('POST', 'friends.php', $a['token'], ['action' => 'send', 'to_id' => $b['id']]);
$inc = req('GET', 'friends.php?type=incoming', $b['token']);
$rid = (int)($inc['json']['requests'][0]['id'] ?? 0);
check('заявка в друзья дошла', $rid > 0);
check('заявка принята', req('POST', 'friends.php', $b['token'], ['action' => 'accept', 'request_id' => $rid])['code'] === 200);

// 1. История переписки: последние сообщения видны, даже если их больше лимита.
// 65 сообщений пишем прямо в базу: через API новый аккаунт упрётся в лимит S7-A (20 за 10 минут),
// а проверяем здесь чтение истории, не отправку. Одно сообщение — через API, чтобы проверить и путь записи.
$pdo = new PDO('mysql:host=' . env('DB_HOST') . ';dbname=' . env('DB_NAME') . ';charset=utf8mb4', env('DB_USER'), env('DB_PASS'), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$ins = $pdo->prepare('INSERT INTO messages (from_id, to_id, content, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP() - INTERVAL ? SECOND)');
for ($i = 1; $i <= 64; $i++) {
    $ins->execute([$i % 2 ? $a['id'] : $b['id'], $i % 2 ? $b['id'] : $a['id'], "сообщение {$i}", 1000 - $i]);
}
$last = req('POST', 'messages.php', $a['token'], ['to_id' => $b['id'], 'content' => 'сообщение 65']);
check('сообщение через API отправлено', $last['code'] === 200, (string)$last['code']);
$h = req('GET', "messages.php?with={$b['id']}&limit=50", $a['token'])['json']['messages'] ?? [];
$texts = array_column($h, 'content');
check('лимит 50 соблюдён', count($h) === 50, (string)count($h));
check('последнее сообщение в истории', end($texts) === 'сообщение 65', (string)end($texts));
check('первое из окна — №16', ($texts[0] ?? '') === 'сообщение 16', (string)($texts[0] ?? ''));
$ids = array_column($h, 'id');
$sorted = $ids; sort($sorted);
check('история по возрастанию', $ids === $sorted);
$older = req('GET', "messages.php?with={$b['id']}&limit=50&before=" . $ids[0], $a['token'])['json']['messages'] ?? [];
check('before отдаёт более ранние', array_column($older, 'content') === array_map(fn($i) => "сообщение {$i}", range(1, 15)));

// 2. Неверный собеседник — 400, а не пустой список.
check('with=-5 → 400', req('GET', 'messages.php?with=-5', $a['token'])['code'] === 400);
check('with=0 → 400', req('GET', 'messages.php?with=0', $a['token'])['code'] === 400);

// 3. Длинный пост и комментарий — 400 без текста SQL.
$huge = req('POST', 'posts.php', $a['token'], ['content' => str_repeat('А', 200000), 'post_type' => 'post']);
check('длинный пост → 400', $huge['code'] === 400, (string)$huge['code']);
check('в ответе нет SQL', !preg_match('/SQLSTATE|mendflow_|Incorrect string/i', $huge['raw']), $huge['raw']);
$ok = req('POST', 'posts.php', $a['token'], ['content' => str_repeat('Б', 10000), 'post_type' => 'post']);
check('пост ровно 10 000 символов принят', $ok['code'] === 200, (string)$ok['code']);
$pid = (int)($ok['json']['post']['id'] ?? 0);
$hc = req('POST', 'comments.php', $b['token'], ['postId' => $pid, 'content' => str_repeat('В', 50000)]);
check('длинный комментарий → 400', $hc['code'] === 400, (string)$hc['code']);
check('обычный комментарий принят', req('POST', 'comments.php', $b['token'], ['postId' => $pid, 'content' => 'ок'])['code'] === 200);

// 4. Одновременное создание 20 проектов с одним русским названием: без 500, slug разные,
//    транслитерация вместо project-N, владелец есть у каждого проекта.
$title = 'Стартап Қазақ'; // только кириллица: на старом коде все такие проекты делили базу slug «project»
$mh = curl_multi_init(); $hs = [];
for ($i = 0; $i < 20; $i++) {
    $ch = curl_init($base . '/api/projects.php');
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $a['token'], 'X-Forwarded-For: 10.203.0.' . ($i + 1)],
        CURLOPT_POSTFIELDS => json_encode(['action' => 'create', 'title' => $title, 'description' => 'гонка', 'is_public' => 1])]);
    curl_multi_add_handle($mh, $ch); $hs[] = $ch;
}
do { curl_multi_exec($mh, $run); curl_multi_select($mh); } while ($run > 0);
$codes = []; $slugs = []; $pids = [];
foreach ($hs as $ch) {
    $codes[] = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $j = json_decode((string)curl_multi_getcontent($ch), true) ?? [];
    if (!empty($j['project']['id'])) { $pids[] = (int)$j['project']['id']; $slugs[] = (string)($j['project']['slug'] ?? ''); }
}
check('20 одновременных созданий без 500', !in_array(500, $codes, true) && count($pids) === 20, implode(',', $codes));
check('slug у всех разные', count(array_unique($slugs)) === count($slugs) && !in_array('', $slugs, true), implode(' ', $slugs));
check('slug из транслитерации, не project-N', (bool)array_filter($slugs, fn($x) => str_starts_with($x, 'startap-qazaq')), implode(' ', $slugs));
if ($pids) {
    $own = (int)$pdo->query('SELECT COUNT(DISTINCT project_id) FROM project_members WHERE permission_role = "owner" AND project_id IN (' . implode(',', $pids) . ')')->fetchColumn();
    check('у каждого проекта есть владелец', $own === count($pids), "$own из " . count($pids));
}

// 5. Лента рекомендаций отвечает и не ломается после пакетной загрузки.
$t0 = microtime(true);
$rec = req('GET', 'posts.php?page=1&mode=recommendations', $b['token']);
$ms = (microtime(true) - $t0) * 1000;
check('лента рекомендаций 200', $rec['code'] === 200 && isset($rec['json']['posts']));
echo sprintf("  лента рекомендаций: %.0f мс, постов %d\n", $ms, count($rec['json']['posts'] ?? []));

echo "s7_regression_test: {$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
