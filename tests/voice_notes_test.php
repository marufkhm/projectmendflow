<?php
/**
 * Sprint 7, S7-D2: голосовые сообщения и расшифровка. Gemini подменяется поддельным транспортом,
 * настоящий ключ не нужен и сеть не используется.
 * Запуск: MF_TEST_DSN='mysql:host=127.0.0.1;port=...;dbname=...' MF_TEST_USER=root MF_TEST_PASS=... php tests/voice_notes_test.php
 * Тест создаёт и удаляет свои записи (пользователи 9301–9303), файлы пишет во временную папку.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$dsn = getenv('MF_TEST_DSN');
if (!$dsn) { fwrite(STDERR, "MF_TEST_DSN не задан\n"); exit(2); }

$tmpDir = sys_get_temp_dir() . '/mf_voice_test_' . getmypid();
putenv('VOICE_STORAGE_DIR=' . $tmpDir);
putenv('VOICE_GEMINI_API_KEY=');
require_once __DIR__ . '/../api/voice_notes_lib.php';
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
function cleanup(PDO $pdo): void
{
    $pdo->exec('DELETE FROM voice_notes WHERE from_id BETWEEN 9301 AND 9303');
    $pdo->exec('DELETE FROM voice_transcribe_calls WHERE user_id BETWEEN 9301 AND 9303');
    $pdo->exec('DELETE FROM messages WHERE from_id BETWEEN 9301 AND 9303');
    $pdo->exec('DELETE FROM users WHERE id BETWEEN 9301 AND 9303');
}

mfVoiceEnsureSchema($pdo);
cleanup($pdo);
foreach ([9301, 9302, 9303] as $id) {
    $pdo->prepare("INSERT INTO users (id, first_name, last_name, email, password_hash, role) VALUES (?, 'Тест', 'Голос', ?, 'x', 'student')")
        ->execute([$id, "voice{$id}@test.local"]);
}
// Синтетическая «запись»: заголовок WebM (EBML) + нули. Для проверки формата и хранения этого достаточно.
$webm = "\x1A\x45\xDF\xA3" . str_repeat("\0", 2000);

echo "Проверка записи\n";
check('не base64 — отказ', (mfVoiceValidate('###', 3000)['code'] ?? 0) === 400);
check('не аудио (PNG) — отказ', (mfVoiceValidate(base64_encode("\x89PNG\r\n\x1a\n" . str_repeat("\0", 100)), 3000)['code'] ?? 0) === 415);
check('больше 2 МБ — отказ', (mfVoiceValidate(base64_encode("\x1A\x45\xDF\xA3" . str_repeat("\0", MF_VOICE_MAX_BYTES)), 3000)['code'] ?? 0) === 413);
check('короче 0,5 с — отказ', (mfVoiceValidate(base64_encode($webm), 100)['code'] ?? 0) === 400);
check('длиннее 2 минут — отказ', (mfVoiceValidate(base64_encode($webm), 200000)['code'] ?? 0) === 400);
$ok = mfVoiceValidate(base64_encode($webm), 4200);
check('WebM 4,2 с принимается', ($ok['mime'] ?? '') === 'audio/webm' && $ok['duration_ms'] === 4200, j(array_diff_key($ok, ['bytes' => 1])));
check('OGG распознаётся', mfVoiceSniff('OggS' . "\0\0") === 'audio/ogg');
check('MP4 распознаётся', mfVoiceSniff("\0\0\0\x20ftypM4A ") === 'audio/mp4');

echo "Хранение и доступ\n";
$ids = mfVoiceStore($pdo, 9301, 9302, 'audio/webm', $webm, 4200);
$v = mfVoiceForUser($pdo, $ids['voice_id'], 9301);
check('сообщение и запись созданы', $v && (int)$v['message_id'] === $ids['message_id']);
check('файл лежит в папке голосовых', is_file($tmpDir . '/' . $v['file_name']) && filesize($tmpDir . '/' . $v['file_name']) === strlen($webm));
check('имя файла случайное, без id пользователя', (bool)preg_match('/^[0-9a-f]{32}\.webm$/', $v['file_name']));
$st = $pdo->prepare('SELECT content FROM messages WHERE id = ?');
$st->execute([$ids['message_id']]);
check('в сообщении понятный текст для превью и push', $st->fetchColumn() === MF_VOICE_MESSAGE_TEXT);
check('получатель имеет доступ', mfVoiceForUser($pdo, $ids['voice_id'], 9302) !== null);
check('посторонний не имеет доступа', mfVoiceForUser($pdo, $ids['voice_id'], 9303) === null);
$pub = mfVoiceForMessages($pdo, [$ids['message_id'], 123456789]);
check('в чат уходит только id, длительность и статус', array_keys($pub) === [$ids['message_id']]
    && !isset($pub[$ids['message_id']]['file_name']) && $pub[$ids['message_id']]['transcript_status'] === 'none', j($pub));

echo "Расшифровка\n";
check('без ключа — честный 503', (mfVoiceTranscribe($pdo, $ids['voice_id'], 9302)['code'] ?? 0) === 503);
putenv('VOICE_GEMINI_API_KEY=test-key');
check('посторонний не может расшифровать — 404', (mfVoiceTranscribe($pdo, $ids['voice_id'], 9303)['code'] ?? 0) === 404);

$sent = null;
$fail = function ($key, $model, $payload) use (&$sent) { $sent = json_decode($payload, true); return [500, '{"error":{}}']; };
$r = mfVoiceTranscribe($pdo, $ids['voice_id'], 9302, $fail);
check('сбой модели — 502 и статус failed', ($r['code'] ?? 0) === 502 && mfVoiceForUser($pdo, $ids['voice_id'], 9302)['transcript_status'] === 'failed', j($r));
check('в запрос ушло аудио нужного типа', ($sent['contents'][0]['parts'][1]['inline_data']['mime_type'] ?? '') === 'audio/webm'
    && base64_decode($sent['contents'][0]['parts'][1]['inline_data']['data']) === $webm);

$calls = 0;
$good = function ($key, $model, $payload) use (&$calls) {
    $calls++;
    return [200, json_encode(['candidates' => [['finishReason' => 'STOP', 'content' => ['parts' => [['text' => " «Привет, встречаемся в шесть у входа» \n"]]]]]], JSON_UNESCAPED_UNICODE)];
};
$r = mfVoiceTranscribe($pdo, $ids['voice_id'], 9302, $good);
check('после сбоя можно повторить, текст очищен', ($r['voice']['transcript'] ?? '') === 'Привет, встречаемся в шесть у входа', j($r));
$r = mfVoiceTranscribe($pdo, $ids['voice_id'], 9301, $good);
check('повторный запрос берёт сохранённый текст без вызова модели', $calls === 1 && ($r['voice']['transcript_status'] ?? '') === 'done');
check('расшифровку видит и отправитель', mfVoiceForMessages($pdo, [$ids['message_id']])[$ids['message_id']]['transcript'] === 'Привет, встречаемся в шесть у входа');

$ids2 = mfVoiceStore($pdo, 9302, 9301, 'audio/webm', $webm, 2000);
$silent = function () { return [200, '{"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":""}]}}]}']; };
$r = mfVoiceTranscribe($pdo, $ids2['voice_id'], 9301, $silent);
check('тишина — статус empty', ($r['voice']['transcript_status'] ?? '') === 'empty' && $r['voice']['transcript'] === null, j($r));
$p = mfVoiceParseResponse(200, '{"candidates":[{"finishReason":"SAFETY","content":{"parts":[]}}]}');
check('блок по безопасности — ошибка, а не пустой текст', $p['error'] === 'finish_safety');

$st = $pdo->query('SELECT COUNT(*) FROM voice_transcribe_calls WHERE user_id BETWEEN 9301 AND 9303');
check('журнал: 3 вызова модели', (int)$st->fetchColumn() === 3);
$st = $pdo->query("SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'voice_transcribe_calls' AND COLUMN_NAME IN ('transcript','text','audio')");
check('в журнале нет текста и аудио', (int)$st->fetchColumn() === 0);

putenv('VOICE_TRANSCRIBE_DAILY_LIMIT=3');
$ids3 = mfVoiceStore($pdo, 9301, 9302, 'audio/webm', $webm, 2000);
check('дневной лимит — 429', (mfVoiceTranscribe($pdo, $ids3['voice_id'], 9302, $good)['code'] ?? 0) === 429);

cleanup($pdo);
array_map('unlink', glob($tmpDir . '/*') ?: []);
@rmdir($tmpDir);

echo "\nИтого: {$passed} ok, {$failed} fail\n";
exit($failed ? 1 : 0);
