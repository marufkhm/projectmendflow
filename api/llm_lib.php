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
        'model'    => 'llama-3.3-70b-versatile',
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

function llmProviderModel(string $provider): string
{
    $cfg = LLM_PROVIDERS[$provider];
    return (string)env($cfg['model_env'], $cfg['model']);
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
        curl_close($ch);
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
    $lastError = null;
    $tried = 0;
    $quotaHits = 0;

    foreach (llmProviderChain() as $provider) {
        $cfg = LLM_PROVIDERS[$provider];
        $key = llmProviderKey($provider);
        if ($key === '') {
            continue;
        }
        $tried++;

        $body = [
            'model'       => llmProviderModel($provider),
            'messages'    => $messages,
            'temperature' => $temperature,
            'max_tokens'  => $maxTokens,
        ];
        if (!empty($opts['json_mode']) && $cfg['json_mode']) {
            $body['response_format'] = ['type' => 'json_object'];
        }

        [$code, $data, $raw] = llmHttpPost($cfg['url'], $key, json_encode($body, JSON_UNESCAPED_UNICODE));

        if ($code >= 200 && $code < 300) {
            return trim($data['choices'][0]['message']['content'] ?? '');
        }
        if ($code === 0) {
            $lastError = new RuntimeException($cfg['label'] . ' API недоступен');
        } else {
            $msg = $cfg['label'] . ' API: HTTP ' . $code . ' ' . substr($raw, 0, 200);
            if ($code === 429) {
                $quotaHits++;
                $lastError = new LlmQuotaException($msg);
            } else {
                $lastError = new RuntimeException($msg);
            }
        }
        $retryable = $code === 0 || $code === 429 || $code >= 500;
        if (!$retryable) {
            break;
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
