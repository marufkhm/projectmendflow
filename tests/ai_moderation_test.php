<?php
/**
 * S7-R3/R4: ИИ-модерация на стороне PHP — клиент, fail-open, журнал, очередь, решения модератора.
 * Вместо Python-сервиса поднимается подделка tests/fixtures/ai_moderation_stub.php.
 *
 * Запуск (только тестовая база, нужна схема sql/00_schema.sql):
 *   APP_ENV=development DB_HOST='127.0.0.1;port=...' DB_USER=root DB_PASS=... DB_NAME=... php tests/ai_moderation_test.php
 * Тест удаляет свои записи (пользователи 9201–9203).
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

require_once __DIR__ . '/../api/config.php';
if (env('APP_ENV') !== 'development') {
    exit("Только для тестовой базы: нужен APP_ENV=development\n");
}
require_once __DIR__ . '/../api/db.php';
require_once __DIR__ . '/../api/moderation_lib.php';
require_once __DIR__ . '/../api/ai_moderation_lib.php';
global $pdo;
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

$passed = 0;
$failed = 0;
function check(string $name, bool $cond, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) { $passed++; echo "  ok   {$name}\n"; return; }
    $failed++;
    echo "  FAIL {$name}" . ($detail !== '' ? " — {$detail}" : '') . "\n";
}
function setEnv(string $k, ?string $v): void
{
    if ($v === null) { putenv($k); unset($_ENV[$k]); return; }
    putenv("{$k}={$v}");
    $_ENV[$k] = $v;
}
function freePort(): int
{
    $s = stream_socket_server('tcp://127.0.0.1:0');
    $port = (int)substr(strrchr(stream_socket_get_name($s, false), ':'), 1);
    fclose($s);
    return $port;
}

// ── Подделка сервиса ──────────────────────────────────────────
$port = freePort();
$stub = proc_open([PHP_BINARY, '-S', "127.0.0.1:{$port}", __DIR__ . '/fixtures/ai_moderation_stub.php'],
    [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
for ($i = 0; $i < 50 && !@fsockopen('127.0.0.1', $port); $i++) usleep(100000);
register_shutdown_function(static function () use ($stub) { proc_terminate($stub); });

// ── Данные ────────────────────────────────────────────────────
aiModEnsureSchema($pdo);
$pdo->exec('DELETE FROM ai_moderation_checks WHERE user_id BETWEEN 9201 AND 9203');
$pdo->exec('DELETE FROM comments WHERE user_id BETWEEN 9201 AND 9203');
$pdo->exec('DELETE FROM posts WHERE user_id BETWEEN 9201 AND 9203');
$pdo->exec('DELETE FROM users WHERE id BETWEEN 9201 AND 9203');
foreach ([9201, 9202, 9203] as $id) {
    $pdo->prepare("INSERT INTO users (id, first_name, last_name, email, password_hash, role) VALUES (?, 'Тест', 'ИИ', ?, 'x', 'student')")
        ->execute([$id, "aimod{$id}@test.local"]);
}
$postText = aiModTextColumn($pdo, 'posts');
$commentText = aiModTextColumn($pdo, 'comments');
function makePost(PDO $pdo, string $col, int $uid, string $text): int
{
    $pdo->prepare("INSERT INTO posts (user_id, {$col}) VALUES (?, ?)")->execute([$uid, $text]);
    return (int)$pdo->lastInsertId();
}

echo "Выключено\n";
setEnv('AI_MODERATION_URL', null);
$r = mfAiModerationCheck('любой текст TOXIC');
check('без AI_MODERATION_URL проверка пропускается', $r['status'] === 'skipped');
check('пропуск не пишется в журнал', mfAiModerationRecord($pdo, $r, 'post', 1, 9201) === null);

echo "Сервис недоступен (fail-open)\n";
setEnv('AI_MODERATION_URL', 'http://127.0.0.1:' . freePort());
setEnv('AI_MODERATION_KEY', 'test-key');
$t0 = microtime(true);
$r = mfAiModerationCheck('обычный текст');
$elapsed = microtime(true) - $t0;
check('закрытый порт → error', $r['status'] === 'error' && $r['reason'] === 'SERVICE_UNAVAILABLE', json_encode($r));
check('закрытый порт не тормозит публикацию (< 1 с)', $elapsed < 1.0, round($elapsed, 3) . ' с');
check('error не блокирует публикацию', !mfAiModerationBlocks($r));

setEnv('AI_MODERATION_URL', "http://127.0.0.1:{$port}");
check('неверный ключ → error, не блокирует', (function () {
    setEnv('AI_MODERATION_KEY', 'wrong');
    $r = mfAiModerationCheck('MAT');
    setEnv('AI_MODERATION_KEY', 'test-key');
    return $r['status'] === 'error' && !mfAiModerationBlocks($r);
})());
check('не JSON → error', mfAiModerationCheck('BADJSON')['status'] === 'error');
check('HTTP 500 → error', mfAiModerationCheck('HTTP500')['status'] === 'error');
setEnv('AI_MODERATION_TIMEOUT_MS', '500');
$t0 = microtime(true);
$r = mfAiModerationCheck('SLOW');
check('долгий ответ обрывается по таймауту → error', $r['status'] === 'error' && microtime(true) - $t0 < 1.2);
setEnv('AI_MODERATION_TIMEOUT_MS', null);

echo "Решения сервиса\n";
$ok = mfAiModerationCheck('Отличная лекция');
check('обычный текст → approved', $ok['status'] === 'approved' && $ok['model'] === 'stub-model');
$mat = mfAiModerationCheck('MAT');
check('мат по правилам → блокируется', $mat['status'] === 'rejected' && mfAiModerationBlocks($mat));
check('автор видит понятную причину', strpos(mfAiModerationUserMessage($mat), 'ненормативная') !== false);
$toxic = mfAiModerationCheck('TOXIC');
setEnv('AI_MODERATION_MODEL_ACTION', 'block');
check('нейросеть, режим block → блокируется', mfAiModerationBlocks($toxic));
setEnv('AI_MODERATION_MODEL_ACTION', 'review');
check('нейросеть, режим review → публикуется', !mfAiModerationBlocks($toxic));
check('правила блокируют и в режиме review', mfAiModerationBlocks($mat));
setEnv('AI_MODERATION_MODEL_ACTION', null);
$border = mfAiModerationCheck('BORDER');
check('пограничный текст публикуется', $border['status'] === 'needs_review' && !mfAiModerationBlocks($border));

echo "Журнал\n";
$cols = $pdo->query('SHOW COLUMNS FROM ai_moderation_checks')->fetchAll(PDO::FETCH_COLUMN);
check('в журнале нет колонки с текстом', !array_intersect($cols, ['text', 'content', 'body']), implode(',', $cols));
$blockedId = mfAiModerationRecord($pdo, $mat, 'post', null, 9201);
$row = $pdo->query("SELECT * FROM ai_moderation_checks WHERE id = {$blockedId}")->fetch(PDO::FETCH_ASSOC);
check('отклонённый: без объекта и не в очереди', $row['target_id'] === null && $row['review_status'] === 'none' && $row['categories'] === 'profanity_ru');

$p1 = makePost($pdo, $postText, 9202, 'Пограничный пост');
$c1 = mfAiModerationRecord($pdo, $border, 'post', $p1, 9202);
$p2 = makePost($pdo, $postText, 9202, 'Ещё один пограничный пост');
$c2 = mfAiModerationRecord($pdo, $border, 'post', $p2, 9202);
$pdo->prepare("INSERT INTO comments (post_id, user_id, {$commentText}) VALUES (?, 9203, 'спорный комментарий')")->execute([$p2]);
$cm = (int)$pdo->lastInsertId();
setEnv('AI_MODERATION_MODEL_ACTION', 'review');
$c3 = mfAiModerationRecord($pdo, $toxic, 'comment', $cm, 9203);
setEnv('AI_MODERATION_MODEL_ACTION', null);
$c4 = mfAiModerationRecord($pdo, $ok, 'post', makePost($pdo, $postText, 9201, 'Нормальный пост'), 9201);
$pending = array_column(array_filter(mfAiModerationList($pdo, 'pending', 200), fn ($i) => $i['user_id'] >= 9201 && $i['user_id'] <= 9203), null, 'id');
check('пограничные посты в очереди', isset($pending[$c1], $pending[$c2]));
check('отклонённый нейросетью в режиме review — в очереди', isset($pending[$c3]));
check('одобренный не в очереди', !isset($pending[$c4]));
check('модератор видит текущий текст и автора', ($pending[$c1]['text'] ?? '') === 'Пограничный пост' && $pending[$c1]['author_name'] === 'Тест ИИ');
check('у комментария есть ссылка на пост', ($pending[$c3]['post_id'] ?? 0) === $p2);
$blocked = array_column(mfAiModerationList($pdo, 'blocked', 200), null, 'id');
check('фильтр «Не опубликовано»: объекта нет', isset($blocked[$blockedId]) && $blocked[$blockedId]['exists'] === false);

echo "Решения модератора\n";
$d = mfAiModerationDecide($pdo, 9201, $c1, 'confirm');
$exists = (int)$pdo->query("SELECT COUNT(*) FROM posts WHERE id = {$p1}")->fetchColumn();
check('confirm удаляет пост', $d['ok'] && $d['deleted'] && $exists === 0, json_encode($d));
$d = mfAiModerationDecide($pdo, 9201, $c2, 'dismiss');
$exists = (int)$pdo->query("SELECT COUNT(*) FROM posts WHERE id = {$p2}")->fetchColumn();
check('dismiss оставляет пост', $d['ok'] && !$d['deleted'] && $exists === 1);
check('повторное решение → 409', mfAiModerationDecide($pdo, 9201, $c2, 'confirm')['code'] === 409);
check('неизвестное решение → 400', mfAiModerationDecide($pdo, 9201, $c3, 'ban')['code'] === 400);
check('нет проверки → 404', mfAiModerationDecide($pdo, 9201, 999999999, 'dismiss')['code'] === 404);
$d = mfAiModerationDecide($pdo, 9201, $c3, 'confirm');
$exists = (int)$pdo->query("SELECT COUNT(*) FROM comments WHERE id = {$cm}")->fetchColumn();
check('confirm удаляет комментарий', $d['ok'] && $exists === 0);
$log = (int)$pdo->query("SELECT COUNT(*) FROM moderation_logs WHERE admin_id = 9201 AND action LIKE 'ai_%'")->fetchColumn();
check('решения записаны в журнал модераторов', $log >= 3, (string)$log);

echo "Сводка\n";
$s = mfAiModerationStats($pdo, 30);
check('«не опубликовано» считает только отклонённые без объекта', $s['blocked'] >= 1 && $s['blocked'] < $s['total']);
check('сводка считает решения', $s['review']['confirmed'] >= 2 && $s['review']['dismissed'] >= 1);
check('точность очереди в диапазоне 0..1', $s['review_precision'] !== null && $s['review_precision'] > 0 && $s['review_precision'] <= 1);
check('есть p95 времени ответа', $s['latency_ms']['p95'] !== null);

$pdo->exec('DELETE FROM moderation_logs WHERE admin_id = 9201');
$pdo->exec('DELETE FROM ai_moderation_checks WHERE user_id BETWEEN 9201 AND 9203');
$pdo->exec('DELETE FROM comments WHERE user_id BETWEEN 9201 AND 9203');
$pdo->exec('DELETE FROM posts WHERE user_id BETWEEN 9201 AND 9203');
$pdo->exec('DELETE FROM users WHERE id BETWEEN 9201 AND 9203');

echo "\nИтого: {$passed} ok, {$failed} fail\n";
exit($failed ? 1 : 0);
