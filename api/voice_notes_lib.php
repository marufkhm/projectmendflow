<?php
/**
 * Sprint 7, S7-D2 (Аделя): голосовые сообщения в чате и расшифровка.
 *
 * - Запись делает браузер (MediaRecorder), сервер принимает файл до 2 МБ и до 2 минут.
 * - Файл лежит в VOICE_STORAGE_DIR или uploads/.voice/ под случайным 128-битным именем, которое
 *   API наружу не отдаёт; файл отдаётся только отправителю и получателю через api/voice_notes.php.
 * - Расшифровка только по нажатию «Текст»: аудио уходит в Google Gemini, поэтому без
 *   явного действия человека ничего не отправляется. Результат сохраняется и виден обоим.
 * - Ключ отдельный: VOICE_GEMINI_API_KEY. Без ключа кнопка честно сообщает, что
 *   расшифровка не настроена.
 */

const MF_VOICE_MAX_BYTES = 2 * 1024 * 1024;
const MF_VOICE_MAX_MS = 120000;
const MF_VOICE_MIN_MS = 500;
const MF_VOICE_MIMES = [
    'audio/webm' => 'webm',
    'audio/ogg' => 'ogg',
    'audio/mp4' => 'm4a',
    'audio/mpeg' => 'mp3',
    'audio/wav' => 'wav',
];
const MF_VOICE_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const MF_VOICE_DEFAULT_DAILY_LIMIT = 300;
const MF_VOICE_TIMEOUT_S = 25;
const MF_VOICE_MESSAGE_TEXT = '🎤 Голосовое сообщение';
const MF_VOICE_PROMPT = 'Расшифруй это голосовое сообщение дословно на языке оригинала. '
    . 'Верни только текст без пояснений, кавычек и меток времени. '
    . 'Если речи нет или её нельзя разобрать, верни пустую строку.';

function mfVoiceEnsureSchema(PDO $pdo): void
{
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS voice_notes (
            id                INT AUTO_INCREMENT PRIMARY KEY,
            message_id        INT NOT NULL,
            from_id           INT NOT NULL,
            to_id             INT NOT NULL,
            file_name         VARCHAR(80) NOT NULL,
            mime              VARCHAR(40) NOT NULL,
            size_bytes        INT NOT NULL,
            duration_ms       INT NOT NULL,
            transcript        TEXT NULL,
            transcript_status ENUM('none','done','failed','empty') NOT NULL DEFAULT 'none',
            transcript_model  VARCHAR(80) NULL,
            transcribed_at    DATETIME NULL,
            created_at        DATETIME NOT NULL,
            UNIQUE KEY uq_voice_notes_message (message_id),
            KEY idx_voice_notes_pair (from_id, to_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS voice_transcribe_calls (
            id          INT AUTO_INCREMENT PRIMARY KEY,
            user_id     INT NOT NULL,
            model       VARCHAR(80) NOT NULL,
            http_status INT NOT NULL,
            error       VARCHAR(40) NULL,
            latency_ms  INT NOT NULL,
            created_at  DATETIME NOT NULL,
            KEY idx_voice_calls_time (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    ");
}

function mfVoiceDir(): string
{
    // По умолчанию uploads/.voice: скрытые пути nginx на проде не отдаёт (проверено: /uploads/.htaccess → 404),
    // в Apache каталог закрыт .htaccess. VOICE_STORAGE_DIR — каталог вне веб-корня, если нужен.
    $env = function_exists('env') ? env('VOICE_STORAGE_DIR', '') : getenv('VOICE_STORAGE_DIR');
    $dir = $env ?: (__DIR__ . '/../uploads/.voice');
    if (!is_dir($dir)) {
        // Каталог создаёт сам PHP, чтобы у пользователя PHP-FPM было право записи (как у остальных папок uploads/).
        @mkdir($dir, 0750, true);
    }
    if (!$env && is_dir($dir) && !is_file($dir . '/.htaccess')) {
        @file_put_contents($dir . '/.htaccess', "# S7-D2: голосовые приватны, отдаются только через api/voice_notes.php\nRequire all denied\n");
    }
    return rtrim($dir, '/');
}

/** Тип без параметров: «audio/webm;codecs=opus» → «audio/webm». */
function mfVoiceBaseMime(string $mime): string
{
    return strtolower(trim(explode(';', $mime)[0]));
}

/**
 * Проверка по содержимому, а не по заявленному типу: сигнатуры контейнеров.
 * @return string|null тип audio/* или null
 */
function mfVoiceSniff(string $bytes): ?string
{
    if (strncmp($bytes, "\x1A\x45\xDF\xA3", 4) === 0) return 'audio/webm';
    if (strncmp($bytes, 'OggS', 4) === 0) return 'audio/ogg';
    if (substr($bytes, 4, 4) === 'ftyp') return 'audio/mp4';
    if (strncmp($bytes, 'RIFF', 4) === 0 && substr($bytes, 8, 4) === 'WAVE') return 'audio/wav';
    if (strncmp($bytes, 'ID3', 3) === 0 || (strlen($bytes) > 1 && ord($bytes[0]) === 0xFF && (ord($bytes[1]) & 0xE0) === 0xE0)) return 'audio/mpeg';
    return null;
}

/**
 * Проверяет запись. @return array{error?:string,code?:int,mime?:string,bytes?:string,duration_ms?:int}
 */
function mfVoiceValidate(string $base64, $durationMs): array
{
    $bytes = base64_decode($base64, true);
    if ($bytes === false || $bytes === '') {
        return ['error' => 'Запись не получена', 'code' => 400];
    }
    if (strlen($bytes) > MF_VOICE_MAX_BYTES) {
        return ['error' => 'Запись больше 2 МБ', 'code' => 413];
    }
    $mime = mfVoiceSniff($bytes);
    if ($mime === null || !isset(MF_VOICE_MIMES[$mime])) {
        return ['error' => 'Неподдерживаемый формат записи', 'code' => 415];
    }
    $ms = (int)$durationMs;
    if ($ms < MF_VOICE_MIN_MS) {
        return ['error' => 'Запись слишком короткая', 'code' => 400];
    }
    if ($ms > MF_VOICE_MAX_MS + 1500) { // запас на задержку остановки рекордера
        return ['error' => 'Голосовое сообщение длиннее 2 минут', 'code' => 400];
    }
    return ['mime' => $mime, 'bytes' => $bytes, 'duration_ms' => min($ms, MF_VOICE_MAX_MS)];
}

/**
 * Сохраняет файл и создаёт сообщение + запись voice_notes. Права (дружба, блокировки)
 * проверяет вызывающий код.
 * @return array{message_id:int,voice_id:int}
 */
function mfVoiceStore(PDO $pdo, int $fromId, int $toId, string $mime, string $bytes, int $durationMs): array
{
    $name = bin2hex(random_bytes(16)) . '.' . MF_VOICE_MIMES[$mime];
    $path = mfVoiceDir() . '/' . $name;
    if (file_put_contents($path, $bytes) !== strlen($bytes)) {
        throw new RuntimeException('Не удалось сохранить запись');
    }
    $now = gmdate('Y-m-d H:i:s');
    try {
        $pdo->beginTransaction();
        $pdo->prepare('INSERT INTO messages (from_id, to_id, content, created_at) VALUES (?, ?, ?, ?)')
            ->execute([$fromId, $toId, MF_VOICE_MESSAGE_TEXT, $now]);
        $messageId = (int)$pdo->lastInsertId();
        $pdo->prepare(
            'INSERT INTO voice_notes (message_id, from_id, to_id, file_name, mime, size_bytes, duration_ms, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$messageId, $fromId, $toId, $name, $mime, strlen($bytes), $durationMs, $now]);
        $voiceId = (int)$pdo->lastInsertId();
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        @unlink($path);
        throw $e;
    }
    return ['message_id' => $messageId, 'voice_id' => $voiceId];
}

/** Запись, если пользователь — отправитель или получатель; иначе null. */
function mfVoiceForUser(PDO $pdo, int $voiceId, int $userId): ?array
{
    $st = $pdo->prepare('SELECT * FROM voice_notes WHERE id = ? AND (from_id = ? OR to_id = ?)');
    $st->execute([$voiceId, $userId, $userId]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

/** Публичный вид для чата: без имени файла. */
function mfVoicePublic(array $v): array
{
    return [
        'id' => (int)$v['id'],
        'duration_ms' => (int)$v['duration_ms'],
        'transcript_status' => (string)$v['transcript_status'],
        'transcript' => $v['transcript_status'] === 'done' ? (string)$v['transcript'] : null,
    ];
}

/** Голосовые для списка сообщений: [message_id => public]. */
function mfVoiceForMessages(PDO $pdo, array $messageIds): array
{
    $ids = array_values(array_unique(array_filter(array_map('intval', $messageIds))));
    if (!$ids) return [];
    $st = $pdo->prepare('SELECT * FROM voice_notes WHERE message_id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
    $st->execute($ids);
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $v) {
        $out[(int)$v['message_id']] = mfVoicePublic($v);
    }
    return $out;
}

/* ── Расшифровка через Gemini ─────────────────────────────────────────── */

function mfVoiceKey(): string
{
    return trim((string)(function_exists('env') ? env('VOICE_GEMINI_API_KEY', '') : getenv('VOICE_GEMINI_API_KEY')));
}

function mfVoiceModel(): string
{
    $m = trim((string)(function_exists('env') ? env('VOICE_GEMINI_MODEL', '') : getenv('VOICE_GEMINI_MODEL')));
    return $m !== '' ? $m : MF_VOICE_DEFAULT_MODEL;
}

function mfVoiceDailyLimit(): int
{
    $v = function_exists('env') ? env('VOICE_TRANSCRIBE_DAILY_LIMIT', null) : getenv('VOICE_TRANSCRIBE_DAILY_LIMIT');
    return ($v === null || $v === false || $v === '') ? MF_VOICE_DEFAULT_DAILY_LIMIT : max(0, (int)$v);
}

function mfVoiceRequestBody(string $mime, string $bytes): array
{
    return [
        'contents' => [[
            'role' => 'user',
            'parts' => [
                ['text' => MF_VOICE_PROMPT],
                ['inline_data' => ['mime_type' => $mime, 'data' => base64_encode($bytes)]],
            ],
        ]],
        'generationConfig' => ['temperature' => 0, 'maxOutputTokens' => 2048],
    ];
}

/** @return array{0:int,1:string} */
function mfVoiceHttp(string $key, string $model, string $payload): array
{
    $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'x-goog-api-key: ' . $key],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => MF_VOICE_TIMEOUT_S,
    ]);
    $raw = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    return [$code, is_string($raw) ? $raw : ''];
}

/** Достаёт текст из ответа generateContent. @return array{text:string,error:string} */
function mfVoiceParseResponse(int $code, string $raw): array
{
    if ($code < 200 || $code >= 300) {
        return ['text' => '', 'error' => 'http_' . $code];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        return ['text' => '', 'error' => 'bad_json'];
    }
    $cand = $data['candidates'][0] ?? null;
    if (!is_array($cand)) {
        return ['text' => '', 'error' => 'no_candidate'];
    }
    $finish = (string)($cand['finishReason'] ?? '');
    if ($finish !== '' && $finish !== 'STOP') {
        return ['text' => '', 'error' => 'finish_' . strtolower($finish)];
    }
    $text = '';
    foreach (($cand['content']['parts'] ?? []) as $part) {
        $text .= (string)($part['text'] ?? '');
    }
    $text = trim($text, " \t\n\r\0\x0B\"«»");
    return ['text' => mb_substr($text, 0, 5000), 'error' => ''];
}

/**
 * Расшифровывает запись, если её ещё не расшифровали. Повторный вызов возвращает сохранённый текст.
 * @param callable|null $transport fn(string $key, string $model, string $payload): array{0:int,1:string} — подмена в тестах
 * @return array{error?:string,code?:int,voice?:array}
 */
function mfVoiceTranscribe(PDO $pdo, int $voiceId, int $userId, ?callable $transport = null): array
{
    $v = mfVoiceForUser($pdo, $voiceId, $userId);
    if (!$v) {
        return ['error' => 'Голосовое сообщение не найдено', 'code' => 404];
    }
    if (in_array($v['transcript_status'], ['done', 'empty'], true)) {
        return ['voice' => mfVoicePublic($v)];
    }
    $key = mfVoiceKey();
    if ($key === '') {
        return ['error' => 'Расшифровка не настроена на сервере', 'code' => 503];
    }
    $st = $pdo->prepare('SELECT COUNT(*) FROM voice_transcribe_calls WHERE created_at >= ?');
    $st->execute([gmdate('Y-m-d 00:00:00')]);
    if ((int)$st->fetchColumn() >= mfVoiceDailyLimit()) {
        return ['error' => 'Дневной лимит расшифровок исчерпан, попробуйте завтра', 'code' => 429];
    }
    $bytes = @file_get_contents(mfVoiceDir() . '/' . basename((string)$v['file_name']));
    if ($bytes === false || $bytes === '') {
        return ['error' => 'Файл записи не найден', 'code' => 410];
    }

    $model = mfVoiceModel();
    $t0 = hrtime(true);
    [$code, $raw] = ($transport ?? 'mfVoiceHttp')($key, $model, (string)json_encode(mfVoiceRequestBody((string)$v['mime'], $bytes)));
    $parsed = mfVoiceParseResponse((int)$code, (string)$raw);
    try {
        $pdo->prepare('INSERT INTO voice_transcribe_calls (user_id, model, http_status, error, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$userId, $model, (int)$code, $parsed['error'] !== '' ? $parsed['error'] : null,
                (int)((hrtime(true) - $t0) / 1000000), gmdate('Y-m-d H:i:s')]);
    } catch (Throwable $e) {
    }

    if ($parsed['error'] !== '') {
        $pdo->prepare("UPDATE voice_notes SET transcript_status = 'failed', transcript_model = ? WHERE id = ?")
            ->execute([$model, $voiceId]);
        return ['error' => 'Не удалось расшифровать, попробуйте ещё раз', 'code' => 502];
    }
    $status = $parsed['text'] === '' ? 'empty' : 'done';
    $pdo->prepare('UPDATE voice_notes SET transcript = ?, transcript_status = ?, transcript_model = ?, transcribed_at = ? WHERE id = ?')
        ->execute([$parsed['text'] !== '' ? $parsed['text'] : null, $status, $model, gmdate('Y-m-d H:i:s'), $voiceId]);
    return ['voice' => mfVoicePublic(mfVoiceForUser($pdo, $voiceId, $userId))];
}
