<?php
/**
 * llm_lib.php — адаптер LLM-провайдеров (только бесплатные тарифы).
 *
 * Все провайдеры ниже говорят на OpenAI-совместимом /chat/completions.
 * .env:
 *   LLM_PROVIDER=groq                       основной (по умолчанию groq)
 *   LLM_FALLBACK_PROVIDERS=gemini,openrouter  запасные при 429 / 5xx / сети
 *   <PROVIDER>_API_KEY, <PROVIDER>_MODEL    ключ и модель провайдера
 *
 * Если ключей нет или квоты исчерпаны — бросается исключение, а вызывающий
 * код работает без ИИ (квизы и план «Развития» от LLM не зависят).
 */

class LlmNotConfiguredException extends RuntimeException {}
class LlmQuotaException extends RuntimeException {}

const LLM_PROVIDERS = [
    'groq' => [
        'label'    => 'Groq',
        'url'      => 'https://api.groq.com/openai/v1/chat/completions',
        'key_env'  => 'GROQ_API_KEY',
        'model_env' => 'GROQ_MODEL',
        // llama-3.3-70b-versatile снята с Groq (авг. 2026); переопределите GROQ_MODEL в .env
        'model'    => 'openai/gpt-oss-120b',
        'fallback_model_env' => 'GROQ_FALLBACK_MODEL',
        'fallback_model' => 'qwen/qwen3.8-27b',
        'json_mode' => true,
    ],
    'gemini' => [
        'label'    => 'Gemini',
        'url'      => 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        'key_env'  => 'GEMINI_API_KEY',
        'model_env' => 'GEMINI_MODEL',
        'model'    => 'gemini-2.0-flash',
        'json_mode' => true,
    ],
    'openrouter' => [
        'label'    => 'OpenRouter',
        'url'      => 'https://openrouter.ai/api/v1/chat/completions',
        'key_env'  => 'OPENROUTER_API_KEY',
        'model_env' => 'OPENROUTER_MODEL',
        'model'    => 'meta-llama/llama-3.3-70b-instruct:free',
        'json_mode' => false,
    ],
    'cerebras' => [
        'label'    => 'Cerebras',
        'url'      => 'https://api.cerebras.ai/v1/chat/completions',
        'key_env'  => 'CEREBRAS_API_KEY',
        'model_env' => 'CEREBRAS_MODEL',
        'model'    => 'llama-3.3-70b',
        'json_mode' => true,
    ],
];

function llmPrimaryProvider(): string
{
    $name = strtolower(trim((string)env('LLM_PROVIDER', 'groq')));
    return isset(LLM_PROVIDERS[$name]) ? $name : 'groq';
}

/** Основной провайдер + запасные, без дублей и неизвестных имён. */
function llmProviderChain(): array
{
    $chain = [llmPrimaryProvider()];
    foreach (explode(',', (string)env('LLM_FALLBACK_PROVIDERS', '')) as $name) {
        $name = strtolower(trim($name));
        if ($name !== '' && isset(LLM_PROVIDERS[$name]) && !in_array($name, $chain, true)) {
            $chain[] = $name;
        }
    }
    return $chain;
}

function llmProviderKey(string $provider): string
{
    return (string)env(LLM_PROVIDERS[$provider]['key_env'], '');
}

function llmProviderModel(string $provider, bool $useFallback = false): string
{
    $cfg = LLM_PROVIDERS[$provider];
    if ($useFallback && !empty($cfg['fallback_model_env'])) {
        return (string)env($cfg['fallback_model_env'], $cfg['fallback_model'] ?? $cfg['model']);
    }
    return (string)env($cfg['model_env'], $cfg['model']);
}

function llmUserDailyCallLimit(): int
{
    $n = (int)env('LLM_USER_DAILY_CALLS', '20');
    return max(0, $n);
}

/** Лениво создаёт pd_llm_* (через growth_schema_lib). */
function llmEnsureTables(PDO $pdo): void
{
    require_once __DIR__ . '/growth_schema_lib.php';
    ensureGrowthSchema($pdo);
}

function llmCacheKey(string $purpose, string $payload): string
{
    return hash('sha256', $purpose . "\0" . $payload);
}

function llmCacheGet(PDO $pdo, string $cacheKey): ?string
{
    $st = $pdo->prepare('SELECT response FROM pd_llm_cache WHERE cache_key = ? AND expires_at > NOW() LIMIT 1');
    $st->execute([$cacheKey]);
    $row = $st->fetchColumn();
    if ($row === false) {
        return null;
    }
    $pdo->prepare('UPDATE pd_llm_cache SET hits = hits + 1 WHERE cache_key = ?')->execute([$cacheKey]);
    return (string)$row;
}

function llmCachePut(PDO $pdo, string $cacheKey, string $purpose, ?int $itemId, string $response, int $ttlSec = 86400): void
{
    $st = $pdo->prepare(
        'INSERT INTO pd_llm_cache (cache_key, purpose, item_id, response, hits, expires_at)
         VALUES (?, ?, ?, ?, 0, DATE_ADD(NOW(), INTERVAL ? SECOND))
         ON DUPLICATE KEY UPDATE response = VALUES(response), expires_at = VALUES(expires_at), hits = 0'
    );
    $st->execute([$cacheKey, $purpose, $itemId, $response, $ttlSec]);
}

function llmCountUserCallsToday(PDO $pdo, int $userId): int
{
    $st = $pdo->prepare(
        'SELECT COUNT(*) FROM pd_llm_calls
         WHERE user_id = ? AND from_cache = 0 AND created_at >= CURDATE()'
    );
    $st->execute([$userId]);
    return (int)$st->fetchColumn();
}

/** @throws LlmQuotaException */
function llmAssertUserBudget(PDO $pdo, int $userId): void
{
    $limit = llmUserDailyCallLimit();
    if ($limit <= 0) {
        return;
    }
    llmEnsureTables($pdo);
    if (llmCountUserCallsToday($pdo, $userId) >= $limit) {
        throw new LlmQuotaException('Дневной лимит вызовов ИИ исчерпан. Попробуйте завтра или продолжайте без ИИ.');
    }
}

function llmLogCall(
    PDO $pdo,
    ?int $userId,
    string $provider,
    string $model,
    string $purpose,
    int $tokensIn,
    int $tokensOut,
    int $httpStatus,
    bool $fromCache,
    ?int $latencyMs
): void {
    llmEnsureTables($pdo);
    $pdo->prepare(
        'INSERT INTO pd_llm_calls (user_id, provider, model, purpose, tokens_in, tokens_out, http_status, from_cache, latency_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )->execute([
        $userId, $provider, $model, $purpose, $tokensIn, $tokensOut, $httpStatus,
        $fromCache ? 1 : 0, $latencyMs,
    ]);
    $pdo->prepare(
        'INSERT INTO pd_llm_quota (provider, model, day, requests_used, tokens_used)
         VALUES (?, ?, CURDATE(), 1, ?)
         ON DUPLICATE KEY UPDATE requests_used = requests_used + 1, tokens_used = tokens_used + VALUES(tokens_used)'
    )->execute([$provider, $model, $tokensIn + $tokensOut]);
}

/** Один запрос к провайдеру с опциональной запасной моделью Groq. */
function llmHttpChatProvider(string $provider, array $messages, float $temperature, int $maxTokens, array $opts, bool $useFallback): array
{
    $cfg = LLM_PROVIDERS[$provider];
    $key = llmProviderKey($provider);
    if ($key === '') {
        return ['skip' => true];
    }
    $body = [
        'model'       => llmProviderModel($provider, $useFallback),
        'messages'    => $messages,
        'temperature' => $temperature,
        'max_tokens'  => $maxTokens,
    ];
    if (!empty($opts['json_mode']) && $cfg['json_mode']) {
        $body['response_format'] = ['type' => 'json_object'];
    }
    $t0 = hrtime(true);
    [$code, $data, $raw] = llmHttpPost($cfg['url'], $key, json_encode($body, JSON_UNESCAPED_UNICODE));
    $latency = (int)((hrtime(true) - $t0) / 1_000_000);
    return [
        'provider' => $provider,
        'model'    => $body['model'],
        'code'     => $code,
        'data'     => $data,
        'raw'      => $raw,
        'latency'  => $latency,
        'label'    => $cfg['label'],
    ];
}

/** Есть ли хотя бы один провайдер с ключом. */
function llmIsConfigured(): bool
{
    foreach (llmProviderChain() as $provider) {
        if (llmProviderKey($provider) !== '') {
            return true;
        }
    }
    return false;
}

/** Сообщение «ИИ не настроен» для основного провайдера. */
function llmNotConfiguredMessage(): string
{
    return 'AI не настроен. Добавьте ' . LLM_PROVIDERS[llmPrimaryProvider()]['key_env'] . ' в .env';
}

/**
 * Один запрос к провайдеру. Возвращает [httpCode, decodedBody|null, rawBody].
 * httpCode = 0 — сетевая ошибка.
 */
function llmHttpPost(string $url, string $apiKey, string $payload, int $timeout = 45): array
{
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $payload,
            CURLOPT_HTTPHEADER     => [
                'Content-Type: application/json',
                'Authorization: Bearer ' . $apiKey,
            ],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => $timeout,
        ]);
        $resp = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        return [$resp === false ? 0 : $code, $resp === false ? null : json_decode($resp, true), (string)$resp];
    }

    $ctx = stream_context_create([
        'http' => [
            'method'        => 'POST',
            'header'        => "Content-Type: application/json\r\nAuthorization: Bearer " . $apiKey . "\r\n",
            'content'       => $payload,
            'timeout'       => $timeout,
            'ignore_errors' => true,
        ],
    ]);
    $resp = @file_get_contents($url, false, $ctx);
    if ($resp === false) {
        return [0, null, ''];
    }
    $code = 200;
    foreach ($http_response_header ?? [] as $h) {
        if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) {
            $code = (int)$m[1];
        }
    }
    return [$code, json_decode($resp, true), $resp];
}

/**
 * Чат-запрос через цепочку провайдеров. Возвращает текст ответа.
 *
 * @param array $opts json_mode (bool) — попросить у провайдера JSON-объект
 * @throws LlmNotConfiguredException ни у одного провайдера нет ключа
 * @throws LlmQuotaException         все провайдеры ответили 429
 * @throws RuntimeException          иная ошибка последнего провайдера
 */
function llmChat(array $messages, float $temperature = 0.4, int $maxTokens = 1200, array $opts = []): string
{
    global $pdo;
    $purpose = (string)($opts['purpose'] ?? 'chat');
    $userId = isset($opts['user_id']) ? (int)$opts['user_id'] : null;

    if ($userId && $pdo instanceof PDO) {
        llmAssertUserBudget($pdo, $userId);
    }

    if (!empty($opts['cache_key']) && $pdo instanceof PDO) {
        llmEnsureTables($pdo);
        $cached = llmCacheGet($pdo, $opts['cache_key']);
        if ($cached !== null) {
            llmLogCall($pdo, $userId, 'cache', 'local', $purpose, 0, 0, 200, true, 0);
            return $cached;
        }
    }

    $lastError = null;
    $tried = 0;
    $quotaHits = 0;

    foreach (llmProviderChain() as $provider) {
        if (llmProviderKey($provider) === '') {
            continue;
        }
        $slots = !empty($opts['fallback_only']) ? [true] : [false, true];
        foreach ($slots as $useFallback) {
            if ($useFallback && empty(LLM_PROVIDERS[$provider]['fallback_model_env'])) {
                continue;
            }
            if ($useFallback && llmProviderModel($provider, true) === llmProviderModel($provider, false)) {
                continue;
            }
            $tried++;
            $res = llmHttpChatProvider($provider, $messages, $temperature, $maxTokens, $opts, $useFallback);
            if (!empty($res['skip'])) {
                continue;
            }
            $code = $res['code'];
            $data = $res['data'];
            $raw = $res['raw'];
            $cfgLabel = $res['label'];

            if ($code >= 200 && $code < 300) {
                $text = trim($data['choices'][0]['message']['content'] ?? '');
                $usage = $data['usage'] ?? [];
                if ($pdo instanceof PDO) {
                    llmLogCall(
                        $pdo,
                        $userId,
                        $res['provider'],
                        $res['model'],
                        $purpose,
                        (int)($usage['prompt_tokens'] ?? 0),
                        (int)($usage['completion_tokens'] ?? 0),
                        $code,
                        false,
                        $res['latency']
                    );
                    if (!empty($opts['cache_key']) && $text !== '') {
                        llmCachePut($pdo, $opts['cache_key'], $purpose, $opts['item_id'] ?? null, $text);
                    }
                }
                return $text;
            }
            if ($code === 0) {
                $lastError = new RuntimeException($cfgLabel . ' API недоступен');
            } else {
                $msg = $cfgLabel . ' API: HTTP ' . $code . ' ' . substr((string)$raw, 0, 200);
                if ($code === 429) {
                    $quotaHits++;
                    $lastError = new LlmQuotaException($msg);
                } else {
                    $lastError = new RuntimeException($msg);
                }
            }
            $retryable = $code === 0 || $code === 429 || $code >= 500 || ($code === 404 && $useFallback === false);
            if (!$retryable && !$useFallback) {
                break 2;
            }
            if (!$retryable && $useFallback) {
                break;
            }
        }
    }

    if ($tried === 0) {
        throw new LlmNotConfiguredException(llmNotConfiguredMessage());
    }
    if ($tried > 1 && $quotaHits === $tried) {
        throw new LlmQuotaException('Лимит бесплатного ИИ исчерпан', 429, $lastError);
    }
    throw $lastError;
}

/** Достаёт JSON из ответа модели (с ```json-обёрткой или текстом вокруг). */
function llmParseJson(string $text)
{
    $clean = preg_replace('/```json\s*|```/i', '', $text);
    $clean = trim($clean);
    $decoded = json_decode($clean, true);
    if (json_last_error() === JSON_ERROR_NONE) return $decoded;
    if (preg_match('/\[[\s\S]*\]/', $clean, $m)) {
        $decoded = json_decode($m[0], true);
        if (json_last_error() === JSON_ERROR_NONE) return $decoded;
    }
    if (preg_match('/\{[\s\S]*\}/', $clean, $m)) {
        $decoded = json_decode($m[0], true);
        if (json_last_error() === JSON_ERROR_NONE) return $decoded;
    }
    return null;
}

/**
 * Запрос, который должен вернуть JSON. Повторяет один раз при невалидном
 * ответе или если $validate вернул false. Возвращает null, если не удалось.
 */
function llmChatJson(array $messages, float $temperature = 0.2, int $maxTokens = 1200, ?callable $validate = null, int $retries = 1)
{
    for ($i = 0; $i <= $retries; $i++) {
        $parsed = llmParseJson(llmChat($messages, $temperature, $maxTokens, ['json_mode' => true]));
        if ($parsed !== null && ($validate === null || $validate($parsed))) {
            return $parsed;
        }
    }
    return null;
}
