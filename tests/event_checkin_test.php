<?php
/**
 * Sprint 7, S7-D1: отметка на мероприятии по QR-коду.
 * Запуск: MF_TEST_DSN='mysql:host=127.0.0.1;port=...;dbname=...' MF_TEST_USER=root MF_TEST_PASS=... php tests/event_checkin_test.php
 * Тест создаёт и удаляет свои записи (пользователи 9201–9205), запускать на тестовой базе.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$dsn = getenv('MF_TEST_DSN');
if (!$dsn) { fwrite(STDERR, "MF_TEST_DSN не задан\n"); exit(2); }

require_once __DIR__ . '/../api/event_checkin_lib.php';
$pdo = new PDO($dsn, getenv('MF_TEST_USER') ?: 'root', getenv('MF_TEST_PASS') ?: '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

$passed = 0;
$failed = 0;
function check(string $name, bool $cond, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) { $passed++; echo "  ok   {$name}\n"; return; }
    $failed++;
    echo "  FAIL {$name}" . ($detail !== '' ? " — {$detail}" : '') . "\n";
}
function j($v): string { return json_encode($v, JSON_UNESCAPED_UNICODE); }

mfCheckinEnsureSchema($pdo);
$ids = range(9201, 9205);
$in = implode(',', $ids);
$pdo->exec("DELETE c FROM event_checkins c JOIN events e ON e.id = c.event_id WHERE e.creator_id IN ($in)");
$pdo->exec("DELETE k FROM event_checkin_keys k JOIN events e ON e.id = k.event_id WHERE e.creator_id IN ($in)");
$pdo->exec("DELETE p FROM event_participants p JOIN events e ON e.id = p.event_id WHERE e.creator_id IN ($in)");
$pdo->exec("DELETE FROM events WHERE creator_id IN ($in)");
$pdo->exec("DELETE FROM users WHERE id IN ($in)");
foreach ($ids as $id) {
    $pdo->prepare("INSERT INTO users (id, first_name, last_name, email, password_hash, role) VALUES (?, 'Тест', 'QR', ?, 'x', 'student')")
        ->execute([$id, "qr{$id}@test.local"]);
}
$now = time();
function mkEvent(PDO $pdo, int $creator, string $format, int $startOffset, ?int $max, string $status = 'active'): int
{
    global $now;
    $pdo->prepare("INSERT INTO events (title, description, creator_id, event_format, city, location, meeting_link, start_datetime, end_datetime, max_participants, status)
                   VALUES ('Тест QR', 'Синтетическое мероприятие теста', ?, ?, 'Алматы', 'ул. Тестовая, 1', ?, ?, ?, ?, ?)")
        ->execute([$creator, $format, $format === 'online' ? 'https://example.test/meet' : null,
            date('Y-m-d H:i:s', $now + $startOffset), date('Y-m-d H:i:s', $now + $startOffset + 3600), $max, $status]);
    $id = (int)$pdo->lastInsertId();
    $pdo->prepare("INSERT INTO event_participants (event_id, user_id, status) VALUES (?, ?, 'going')")->execute([$id, $creator]);
    return $id;
}
$ev = mkEvent($pdo, 9201, 'offline', 600, 3);          // начинается через 10 минут, 3 места
$evOnline = mkEvent($pdo, 9201, 'online', 600, null);
$evLater = mkEvent($pdo, 9201, 'offline', 86400, null); // завтра
$evPast = mkEvent($pdo, 9201, 'offline', -86400, null); // вчера

echo "Токен\n";
$secret = str_repeat('ab', 32);
$w = mfCheckinWindow($now);
$t = mfCheckinToken($secret, 5, $w);
check('токен — 16 hex-символов', (bool)preg_match('/^[0-9a-f]{16}$/', $t));
check('текущее окно принимается', mfCheckinTokenValid($secret, 5, $t, $now));
check('предыдущее окно принимается', mfCheckinTokenValid($secret, 5, $t, $now + MF_CHECKIN_WINDOW_S));
check('через два окна — отказ', !mfCheckinTokenValid($secret, 5, $t, $now + 2 * MF_CHECKIN_WINDOW_S));
check('токен другого мероприятия — отказ', !mfCheckinTokenValid($secret, 6, $t, $now));
check('токен с другим секретом — отказ', !mfCheckinTokenValid(str_repeat('cd', 32), 5, $t, $now));
check('мусор — отказ', !mfCheckinTokenValid($secret, 5, 'zzzz', $now));

echo "QR организатора\n";
check('чужой не получает QR', (mfCheckinIssue($pdo, 9202, $ev, $now)['code'] ?? 0) === 403);
check('для онлайн-мероприятия нет QR', (mfCheckinIssue($pdo, 9201, $evOnline, $now)['code'] ?? 0) === 400);
check('несуществующее — 404', (mfCheckinIssue($pdo, 9201, 999999999, $now)['code'] ?? 0) === 404);
$q = mfCheckinIssue($pdo, 9201, $ev, $now);
check('организатор получает QR', isset($q['token']) && $q['open'] === true, j($q));
check('срок жизни в пределах окна', ($q['expires_in'] ?? 0) >= 1 && $q['expires_in'] <= MF_CHECKIN_WINDOW_S);
check('секрет не меняется между запросами', mfCheckinIssue($pdo, 9201, $ev, $now)['token'] === $q['token']);
check('завтрашнее — отметка ещё закрыта', mfCheckinIssue($pdo, 9201, $evLater, $now)['open'] === false);

echo "Отметка\n";
check('неверный токен — отказ', (mfCheckinRegister($pdo, 9202, $ev, '0000000000000000', $now)['code'] ?? 0) === 400);
check('устаревший токен — отказ', (mfCheckinRegister($pdo, 9202, $ev, $q['token'], $now + 3 * MF_CHECKIN_WINDOW_S)['code'] ?? 0) === 400);
$pdo->prepare("INSERT INTO event_participants (event_id, user_id, status) VALUES (?, 9202, 'going')")->execute([$ev]);
$r = mfCheckinRegister($pdo, 9202, $ev, $q['token'], $now);
check('записавшийся отмечается', ($r['ok'] ?? false) && !$r['already'] && $r['checked_in_count'] === 1, j($r));
$r = mfCheckinRegister($pdo, 9202, $ev, $q['token'], $now);
check('повторная отметка не дублируется', ($r['already'] ?? false) && $r['checked_in_count'] === 1, j($r));
$r = mfCheckinRegister($pdo, 9203, $ev, $q['token'], $now);
$st = $pdo->prepare('SELECT status FROM event_participants WHERE event_id = ? AND user_id = 9203');
$st->execute([$ev]);
check('незаписавшийся записывается и отмечается, пока есть места', ($r['ok'] ?? false) && $st->fetchColumn() === 'going', j($r));
// мест было 3: организатор, 9202, 9203 — заполнено
$r = mfCheckinRegister($pdo, 9204, $ev, $q['token'], $now);
check('когда мест нет — незаписавшемуся отказ', ($r['code'] ?? 0) === 409, j($r));
$pdo->prepare("INSERT INTO event_participants (event_id, user_id, status) VALUES (?, 9205, 'interested')")->execute([$ev]);
check('«интересуется» без мест — тоже отказ', (mfCheckinRegister($pdo, 9205, $ev, $q['token'], $now)['code'] ?? 0) === 409);

$qPast = mfCheckinIssue($pdo, 9201, $evPast, $now);
check('вчерашнее — отметка закрыта', (mfCheckinRegister($pdo, 9202, $evPast, $qPast['token'], $now)['code'] ?? 0) === 400);
$qLater = mfCheckinIssue($pdo, 9201, $evLater, $now);
check('завтрашнее — отметка ещё не открыта', (mfCheckinRegister($pdo, 9202, $evLater, $qLater['token'], $now)['code'] ?? 0) === 400);
$pdo->prepare("UPDATE events SET status = 'cancelled' WHERE id = ?")->execute([$evLater]);
check('отменённое — 404', (mfCheckinRegister($pdo, 9202, $evLater, $qLater['token'], $now)['code'] ?? 0) === 404);

echo "Явка\n";
check('чужой не видит явку', (mfCheckinAttendance($pdo, 9202, $ev)['code'] ?? 0) === 403);
$a = mfCheckinAttendance($pdo, 9201, $ev);
check('организатор видит: пришли 2 из 3', $a['checked_in'] === 2 && $a['going'] === 3, j($a));
check('в явке только имя и время, без почты', !isset($a['people'][0]['email']) && isset($a['people'][0]['checked_in_at']));
check('метки отзывов: отметившиеся', array_keys(mfCheckinUserSet($pdo, $ev)) == [9202, 9203] || array_keys(mfCheckinUserSet($pdo, $ev)) == [9203, 9202]);
check('mfCheckinIsCheckedIn', mfCheckinIsCheckedIn($pdo, $ev, 9202) && !mfCheckinIsCheckedIn($pdo, $ev, 9204));

$pdo->exec("DELETE c FROM event_checkins c JOIN events e ON e.id = c.event_id WHERE e.creator_id IN ($in)");
$pdo->exec("DELETE k FROM event_checkin_keys k JOIN events e ON e.id = k.event_id WHERE e.creator_id IN ($in)");
$pdo->exec("DELETE p FROM event_participants p JOIN events e ON e.id = p.event_id WHERE e.creator_id IN ($in)");
$pdo->exec("DELETE FROM events WHERE creator_id IN ($in)");
$pdo->exec("DELETE FROM users WHERE id IN ($in)");

echo "\nИтого: {$passed} ok, {$failed} fail\n";
exit($failed ? 1 : 0);
