<?php
/**
 * Sprint 6, S6-D7: опросы в ленте на уровне базы.
 * Запуск: MF_TEST_DSN='mysql:host=127.0.0.1;port=...;dbname=...' MF_TEST_USER=root MF_TEST_PASS=... php tests/polls_test.php
 * Тест удаляет свои записи (пользователи 9101–9103), но запускать его стоит на тестовой базе.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$dsn = getenv('MF_TEST_DSN');
if (!$dsn) { fwrite(STDERR, "MF_TEST_DSN не задан\n"); exit(2); }

require_once __DIR__ . '/../api/polls_lib.php';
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

ensurePollsSchema($pdo);
$pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
$pdo->exec('DELETE v FROM poll_votes v JOIN polls p ON p.id = v.poll_id WHERE p.user_id BETWEEN 9101 AND 9103');
$pdo->exec('DELETE o FROM poll_options o JOIN polls p ON p.id = o.poll_id WHERE p.user_id BETWEEN 9101 AND 9103');
$pdo->exec('DELETE FROM polls WHERE user_id BETWEEN 9101 AND 9103');
$pdo->exec('DELETE FROM posts WHERE user_id BETWEEN 9101 AND 9103');
$pdo->exec('DELETE FROM users WHERE id BETWEEN 9101 AND 9103');
$pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
foreach ([9101, 9102, 9103] as $id) {
    $pdo->prepare("INSERT INTO users (id, first_name, last_name, email, password_hash, role) VALUES (?, 'Тест', 'Опрос', ?, 'x', 'student')")->execute([$id, "poll{$id}@test.local"]);
}
$pdo->exec("INSERT INTO posts (user_id, text) VALUES (9101, 'Какой стек выбрать?')");
$postId = (int)$pdo->lastInsertId();

echo "Варианты\n";
check('меньше двух вариантов нельзя', is_string(mfPollCleanOptions(['один'])));
check('больше шести нельзя', is_string(mfPollCleanOptions(['1', '2', '3', '4', '5', '6', '7'])));
check('повторы нельзя', is_string(mfPollCleanOptions(['PHP', 'php'])));
check('пустые строки отбрасываются', mfPollCleanOptions(['PHP', ' ', 'Node']) === ['PHP', 'Node']);
check('слишком длинный вариант нельзя', is_string(mfPollCleanOptions([str_repeat('я', 81), 'b'])));

echo "Создание\n";
check('к чужому посту нельзя', (mfPollCreate($pdo, 9102, $postId, ['a', 'b'])['code'] ?? 0) === 403);
$r = mfPollCreate($pdo, 9101, $postId, ['PHP', 'Node', 'Python']);
check('автор создаёт опрос', isset($r['id']), json_encode($r, JSON_UNESCAPED_UNICODE));
$pollId = (int)($r['id'] ?? 0);
check('второй опрос к тому же посту нельзя', (mfPollCreate($pdo, 9101, $postId, ['a', 'b'])['code'] ?? 0) === 409);
check('к несуществующему посту нельзя', (mfPollCreate($pdo, 9101, 999999999, ['a', 'b'])['code'] ?? 0) === 404);

echo "Голосование\n";
$view = mfPollsForPosts($pdo, 9102, [$postId])[$postId];
check('до голоса результатов не видно', $view['total'] === null && $view['options'][0]['votes'] === null);
check('автор видит результаты сразу', mfPollsForPosts($pdo, 9101, [$postId])[$postId]['total'] === 0);
$optA = $view['options'][0]['id'];
$optB = $view['options'][1]['id'];
check('голос принимается', isset(mfPollVote($pdo, 9102, $pollId, $optA)['ok']));
check('повторный голос отклоняется', (mfPollVote($pdo, 9102, $pollId, $optB)['code'] ?? 0) === 409);
check('вариант из другого опроса не принимается', (mfPollVote($pdo, 9103, $pollId, 999999999)['code'] ?? 0) === 400);
mfPollVote($pdo, 9103, $pollId, $optB);
$view = mfPollsForPosts($pdo, 9102, [$postId])[$postId];
check('после голоса видны результаты', $view['total'] === 2 && $view['my_vote'] === $optA);
check('проценты считаются', $view['options'][0]['percent'] === 50 && $view['options'][1]['percent'] === 50);
check('у поста без опроса нет данных', mfPollsForPosts($pdo, 9102, [999999998]) === []);

$pdo->exec("DELETE FROM posts WHERE id = {$postId}");
check('опрос удалённого поста не отдаётся', mfPollsForPosts($pdo, 9102, [$postId]) === []);

echo "\nИтого: {$passed} ok, {$failed} fail\n";
exit($failed ? 1 : 0);
