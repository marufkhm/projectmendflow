<?php
/**
 * growth_task_lib.php — сдача открытого ответа и вызов Groq.
 *
 * Сюда можно звать модель. growth_learn_lib.php модель не вызывает.
 * Ответы ученика идут только в Groq (основная модель, затем запасная).
 * Общий чат адаптера не вызывается: его цепочка может включить Gemini и OpenRouter.
 * Нулевое хранение Groq включается в кабинете провайдера, не заголовком запроса.
 * Бюджет ai_growth_<uid> отдельный от лимита ai_chat_ остального приложения.
 */

require_once __DIR__ . '/growth_grade_lib.php';
require_once __DIR__ . '/llm_lib.php';
require_once __DIR__ . '/growth_groups_lib.php';

function growthHintsLimit(): int
{
    if (function_exists('llmUserDailyCallLimit')) {
        return max(1, llmUserDailyCallLimit());
    }
    return 20;
}

function growthGrowthCallsToday(PDO $pdo, int $userId): int
{
    $st = $pdo->prepare(
        "SELECT COUNT(*) FROM pd_llm_calls
         WHERE user_id = ? AND from_cache = 0
           AND purpose IN ('grade','coach','debrief')
           AND created_at >= CURDATE()"
    );
    $st->execute([$userId]);
    return (int)$st->fetchColumn();
}

/** @throws LlmQuotaException */
function growthAssertAiGrowthBudget(PDO $pdo, int $userId): void
{
    $limit = growthHintsLimit();
    if (growthGrowthCallsToday($pdo, $userId) >= $limit) {
        throw new LlmQuotaException('Дневной бюджет «Развития» исчерпан.');
    }
    if (function_exists('checkRateLimit') && !checkRateLimit('ai_growth_' . $userId, $limit, 86400)) {
        throw new LlmQuotaException('Дневной бюджет «Развития» исчерпан.');
    }
}

function growthTaskAiReady(PDO $pdo, int $userId): bool
{
    if (!function_exists('llmProviderKey') || llmProviderKey('groq') === '') {
        return false;
    }
    $consent = growthConsentGet($pdo, $userId);
    if (empty($consent['ai_ok'])) {
        return false;
    }
    if (growthGrowthCallsToday($pdo, $userId) >= growthHintsLimit()) {
        return false;
    }
    $st = $pdo->prepare(
        "SELECT rpd_limit, tpd_limit, requests_used, tokens_used, blocked_until
         FROM pd_llm_quota WHERE day = ? AND provider = 'groq'"
    );
    $st->execute([gmdate('Y-m-d')]);
    return growthQuotaIsOpen($st->fetchAll(), date('Y-m-d H:i:s'));
}

function growthCoachBudget(PDO $pdo, int $userId): array
{
    $used = growthGrowthCallsToday($pdo, $userId);
    $limit = growthHintsLimit();
    return [
        'hints_left' => growthHintsLeft($used, $limit),
        'hints_limit' => $limit,
        'used' => $used,
        'ai_available' => growthTaskAiReady($pdo, $userId),
    ];
}

/** @param array<string,mixed> $item */
function growthItemRubric(array $item): array
{
    $payload = is_array($item['payload'] ?? null) ? $item['payload'] : [];
    if (!empty($payload['rubric']) && is_array($payload['rubric'])) {
        return $payload['rubric'];
    }
    $criteria = ['полнота ответа', 'опора на условие'];
    if (!empty($payload['key_ideas']) && is_array($payload['key_ideas'])) {
        $criteria = array_values(array_map('strval', $payload['key_ideas']));
    }
    return [
        'title' => mb_substr((string)($item['prompt'] ?? 'Открытый ответ'), 0, 180),
        'criteria' => $criteria,
    ];
}

/**
 * Один ответ Groq. Сначала основная модель, при 429 или обрыве — запасная.
 * Другие провайдеры не вызываются.
 *
 * @param list<array{role:string,content:string}> $messages
 * @throws LlmNotConfiguredException
 * @throws LlmQuotaException
 */
function growthLearnerGroqChat(PDO $pdo, int $userId, array $messages, string $purpose, float $temperature = 0.7): string
{
    if (!in_array($purpose, ['grade', 'coach', 'debrief'], true)) {
        throw new InvalidArgumentException('Назначение вызова');
    }
    growthAssertAiGrowthBudget($pdo, $userId);
    if (llmProviderKey('groq') === '') {
        throw new LlmNotConfiguredException('Нет ключа Groq');
    }
    $last = null;
    foreach ([false, true] as $useFallback) {
        if ($useFallback && llmProviderModel('groq', true) === llmProviderModel('groq', false)) {
            continue;
        }
        $res = llmHttpChatProvider('groq', $messages, $temperature, 700, [
            'json_mode' => $purpose === 'grade',
        ], $useFallback);
        if (!empty($res['skip'])) {
            throw new LlmNotConfiguredException('Нет ключа Groq');
        }
        $code = (int)$res['code'];
        if ($code >= 200 && $code < 300) {
            $text = trim((string)($res['data']['choices'][0]['message']['content'] ?? ''));
            $usage = is_array($res['data']['usage'] ?? null) ? $res['data']['usage'] : [];
            llmLogCall(
                $pdo,
                $userId,
                'groq',
                (string)$res['model'],
                $purpose,
                (int)($usage['prompt_tokens'] ?? 0),
                (int)($usage['completion_tokens'] ?? 0),
                $code,
                false,
                (int)$res['latency']
            );
            return $text;
        }
        if ($code === 429) {
            $last = new LlmQuotaException('Квота Groq исчерпана');
            continue;
        }
        $last = new RuntimeException('Groq HTTP ' . $code);
        if ($code !== 0 && $code < 500 && $code !== 404) {
            break;
        }
    }
    throw $last ?? new LlmQuotaException('Groq недоступен');
}

/** @param mixed $parsed @return list<array{criterion:string,level:int,evidence_quote:string,advice:string}> */
function growthNormalizeGradeRun(mixed $parsed): array
{
    if (is_array($parsed) && isset($parsed['criteria']) && is_array($parsed['criteria'])) {
        $parsed = $parsed['criteria'];
    }
    if (!is_array($parsed)) {
        return [];
    }
    $rows = [];
    foreach ($parsed as $row) {
        if (!is_array($row) || !isset($row['criterion'], $row['level'], $row['evidence_quote'])) {
            continue;
        }
        $rows[] = [
            'criterion' => (string)$row['criterion'],
            'level' => (int)$row['level'],
            'evidence_quote' => (string)$row['evidence_quote'],
            'advice' => (string)($row['advice'] ?? ''),
        ];
    }
    return $rows;
}

/**
 * Два прогона, третий только при расхождении. Невалидный JSON не считается прогоном.
 * Больше четырёх запросов за сдачу не делаем.
 *
 * @param list<array{role:string,content:string}> $messages
 * @return list<list<array<string,mixed>>>
 */
function growthCollectGradeRuns(PDO $pdo, int $userId, array $messages): array
{
    $runs = [];
    $want = 2;
    $calls = 0;
    while (count($runs) < $want && $calls < 4) {
        $calls++;
        $text = growthLearnerGroqChat($pdo, $userId, $messages, 'grade', 0.7);
        $parsed = llmParseJson($text);
        $run = growthNormalizeGradeRun($parsed);
        if (!$run) {
            continue;
        }
        $runs[] = $run;
        $want = growthGradeRunsNeeded($runs);
    }
    if (count($runs) < 2) {
        throw new RuntimeException('Оценка не собралась');
    }
    return $runs;
}

/**
 * @param list<string> $secrets
 */
function growthSubmitTask(PDO $pdo, int $userId, array $in, array $secrets, string $now = 'now'): array
{
    $item = growthLoadItem($pdo, (int)($in['item_id'] ?? 0));
    if (!$item || !in_array($item['status'], ['live', 'probation'], true)) {
        throw new InvalidArgumentException('Задание недоступно');
    }
    $payload = $item['payload'];
    $auto = !empty($payload['options']) && is_array($payload['options']);
    if ($auto) {
        return growthLearnAnswer($pdo, $userId, $in, $now);
    }

    growthRequireDataConsent($pdo, $userId);
    $text = trim((string)($in['text'] ?? ''));
    if ($text === '') {
        throw new InvalidArgumentException('Напишите ответ');
    }
    $phase = (string)($in['phase'] ?? 'case');
    if (!in_array($phase, ['probe', 'pf', 'lesson', 'test', 'review', 'case', 'project'], true)) {
        throw new InvalidArgumentException('Неизвестный шаг');
    }
    $confidence = max(1, min(3, (int)($in['confidence'] ?? 2)));
    $ideas = is_array($payload['key_ideas'] ?? null) ? $payload['key_ideas'] : [];
    $hits = $ideas ? growthKeyIdeaHits($text, $ideas) : null;

    $aiReady = growthTaskAiReady($pdo, $userId);
    $runs = null;
    if ($aiReady) {
        try {
            $built = growthGradeMessages($text, growthItemRubric($item), $secrets);
            $runs = growthCollectGradeRuns($pdo, $userId, $built['messages']);
        } catch (GrowthConsentException $e) {
            throw $e;
        } catch (LlmNotConfiguredException | LlmQuotaException | RuntimeException $e) {
            $runs = null;
            $aiReady = false;
        }
    }
    $route = growthTaskRoute(false, $aiReady, $runs, $text);

    $skillId = (int)($item['concept_skill_id'] ?: $item['skill_id']);
    $mastery = growthLoadMastery($pdo, $userId, $skillId);
    $clock = $now === 'now' ? date('Y-m-d H:i:s') : $now;
    $stored = [
        'text' => $text,
        'criteria' => $route['criteria'] ?? [],
    ];
    $own = !$pdo->inTransaction();
    if ($own) {
        $pdo->beginTransaction();
    }
    try {
        if (($route['mode'] ?? '') !== 'grade') {
            $source = ($route['mode'] ?? '') === 'queue' ? 'llm' : 'auto';
            $pdo->prepare(
                'INSERT INTO pd_attempts (user_id, item_id, topic_test_id, phase, hint_level, answer, confidence, score, grade_source, weight)
                 VALUES (?, ?, ?, ?, 0, ?, ?, NULL, ?, 0)'
            )->execute([
                $userId,
                (int)$item['id'],
                $in['topic_test_id'] ?? null,
                $phase,
                json_encode($stored, JSON_UNESCAPED_UNICODE),
                $confidence,
                $source,
            ]);
            $attemptId = (int)$pdo->lastInsertId();
            if (function_exists('growthTeacherEnqueueAttempt')) {
                growthTeacherEnqueueAttempt($pdo, $attemptId, $userId, false, (float)($route['agreement'] ?? 0));
            } else {
                $pdo->prepare("INSERT INTO pd_review_queue (attempt_id, status) VALUES (?, 'open')")->execute([$attemptId]);
            }
            if ($own) {
                $pdo->commit();
            }
            return [
                'ok' => true,
                'deferred' => true,
                'queued' => true,
                'counted' => false,
                'counts' => false,
                'attempt_id' => $attemptId,
                'weight' => 0,
                'criteria' => $route['criteria'] ?? [],
                'key_ideas' => $hits,
                'ai_available' => growthTaskAiReady($pdo, $userId),
                'message' => (string)($route['message'] ?? 'Оценим позже. Уровень не изменился.'),
                'mastery' => ['p' => round($mastery['p'], 3), 'n' => $mastery['n']],
                'hints_left' => growthCoachBudget($pdo, $userId)['hints_left'],
            ];
        }

        $applied = growthApplyAnswer(
            $mastery,
            [
                'difficulty' => (float)$item['difficulty'],
                'status' => $item['status'],
                'n_answers' => (int)$item['n_answers'],
            ],
            (float)$route['score'],
            $phase,
            $confidence,
            0,
            'llm',
            (float)$route['agreement']
        );
        $pdo->prepare(
            'INSERT INTO pd_attempts (user_id, item_id, topic_test_id, phase, hint_level, answer, confidence, score, grade_source, weight)
             VALUES (?, ?, ?, ?, 0, ?, ?, ?, \'llm\', ?)'
        )->execute([
            $userId,
            (int)$item['id'],
            isset($in['topic_test_id']) ? (int)$in['topic_test_id'] : null,
            $phase,
            json_encode($stored, JSON_UNESCAPED_UNICODE),
            $confidence,
            $route['score'],
            $applied['weight'],
        ]);
        $attemptId = (int)$pdo->lastInsertId();
        growthSaveMastery($pdo, $userId, $skillId, $applied);
        if ($applied['counted']) {
            $pdo->prepare('UPDATE pd_items SET difficulty_elo = ?, n_answers = n_answers + 1 WHERE id = ?')
                ->execute([$applied['difficulty'], (int)$item['id']]);
        }
        if ($applied['review']) {
            growthUpsertReview($pdo, $userId, $item, $applied['review'], $clock, $phase === 'review');
        }
        if ($own) {
            $pdo->commit();
        }
    } catch (Throwable $e) {
        if ($own && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    return [
        'ok' => true,
        'deferred' => false,
        'queued' => false,
        'counted' => $applied['counted'],
        'counts' => $applied['counted'],
        'attempt_id' => $attemptId,
        'weight' => $applied['weight'],
        'agreement' => $route['agreement'],
        'score' => $route['score'],
        'criteria' => $route['criteria'] ?? [],
        'ai_available' => true,
        'mastery' => ['p' => round($applied['p'], 3), 'n' => $applied['n'], 'theta' => round($applied['theta'], 3)],
        'review' => $applied['review'] ? [
            'due_days' => (int)$applied['review']['due_days'],
            'due_at' => growthReviewDueFromNow((int)$applied['review']['due_days'], $clock),
        ] : null,
        'hints_left' => growthCoachBudget($pdo, $userId)['hints_left'],
    ];
}
