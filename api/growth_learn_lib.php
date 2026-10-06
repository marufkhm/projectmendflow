<?php
/**
 * growth_learn_lib.php — диагностика, ответ и повторение без вызова LLM.
 * Квиз проверяется по ключу, открытый ответ — по ключевым идеям эталона.
 * Если идей нет, работа встаёт в очередь «оценим позже» и уровень не двигает.
 * Тест без базы: php tests/growth_learn_test.php
 */

require_once __DIR__ . '/growth_engine.php';
require_once __DIR__ . '/growth_pilot_lib.php';

class GrowthConsentException extends RuntimeException {}

const GROWTH_AUTO_TYPES = ['quiz', 'recall', 'find_error', 'which_method', 'first_step', 'case_question'];

/** ИИ можно звать только при ключе, согласии на ИИ и открытой квоте. */
function growthAiIsOn(bool $configured, bool $aiConsent, bool $quotaOpen): bool
{
    return $configured && $aiConsent && $quotaOpen;
}

/** Пустой список квот — лимит ещё не исчерпан. Любая закрытая строка дня выключает ИИ. */
function growthQuotaIsOpen(array $rows, string $now = 'now'): bool
{
    $ts = strtotime($now);
    foreach ($rows as $row) {
        $blocked = $row['blocked_until'] ?? null;
        if ($blocked && strtotime((string)$blocked) > $ts) {
            return false;
        }
        if ($row['rpd_limit'] !== null && $row['rpd_limit'] !== '' && (int)$row['requests_used'] >= (int)$row['rpd_limit']) {
            return false;
        }
        if ($row['tpd_limit'] !== null && $row['tpd_limit'] !== '' && (int)$row['tokens_used'] >= (int)$row['tpd_limit']) {
            return false;
        }
    }
    return true;
}

function growthMayStoreAnswer(bool $dataConsent): bool
{
    return $dataConsent;
}

/**
 * @param array{options?:list<array>} $payload
 * @return array{score:float,correct_id:?string,correct_text:string,explanation:string,mistake:?string,known_option:bool}
 */
function growthGradeChoice(array $payload, string $optionId): array
{
    $correct = null;
    $chosen = null;
    foreach ($payload['options'] ?? [] as $opt) {
        if (!is_array($opt)) {
            continue;
        }
        if (!empty($opt['correct'])) {
            $correct = $opt;
        }
        if ((string)($opt['id'] ?? '') === $optionId) {
            $chosen = $opt;
        }
    }
    $ok = $correct && $chosen && (string)$chosen['id'] === (string)$correct['id'];
    return [
        'score' => $ok ? 1.0 : 0.0,
        'correct_id' => isset($correct['id']) ? (string)$correct['id'] : null,
        'correct_text' => (string)($correct['text'] ?? ''),
        'explanation' => (string)($payload['explanation'] ?? ''),
        'mistake' => isset($chosen['mistake']) ? (string)$chosen['mistake'] : null,
        'known_option' => $chosen !== null,
    ];
}

function growthNoAiExplain(bool $correct, string $rightText, ?string $mistake = null): string
{
    if ($correct) {
        return $rightText !== '' ? 'Верно. ' . $rightText : 'Верно.';
    }
    $why = $mistake ? ' ' . $mistake : '';
    $right = $rightText !== '' ? ' Верный вариант: ' . $rightText : '';
    return 'Пока не то.' . $why . $right;
}

/**
 * Самопроверка по ключевым идеям эталона. Хватает половины фраз, минимум одной.
 *
 * @param list<string> $ideas
 * @return array{hits:list<string>,need:int,enough:bool}
 */
function growthKeyIdeaHits(string $text, array $ideas): array
{
    $norm = mb_strtolower($text);
    $hits = [];
    foreach ($ideas as $idea) {
        $needle = mb_strtolower(trim((string)$idea));
        if ($needle !== '' && mb_strpos($norm, $needle) !== false) {
            $hits[] = (string)$idea;
        }
    }
    $need = max(1, (int)ceil(count($ideas) / 2));
    if (!$ideas) {
        $need = 0;
    }
    return ['hits' => $hits, 'need' => $need, 'enough' => $ideas ? count($hits) >= $need : false];
}

/**
 * Один ответ: новый уровень и, если ошибка засчитана, карточка на 1 день.
 * «Попробуйте сами» и самообъяснение урока вес не имеют и карточку не ставят.
 *
 * @param array{p?:float,theta?:float,n?:int,stability?:?float,difficulty?:?float} $mastery
 * @param array{difficulty?:float,status?:string,n_answers?:int,card_source?:string,card_step?:int,card_stability?:?float,card_difficulty?:?float,elapsed_days?:float} $item
 * @return array{p:float,theta:float,difficulty:float,n:int,weight:float,counted:bool,review:?array,stability:?float,fsrs_difficulty:?float}
 */
function growthApplyAnswer(array $mastery, array $item, float $score, string $phase, int $confidence = 2, int $hintLevel = 0, string $gradeSource = 'auto', ?float $agreement = null): array
{
    $status = (string)($item['status'] ?? 'live');
    $weight = growthAttemptWeight($phase, $hintLevel, $gradeSource, $agreement, $status);
    $p0 = (float)($mastery['p'] ?? GROWTH_BKT_DEFAULTS['p0']);
    $theta0 = (float)($mastery['theta'] ?? 0);
    $n = (int)($mastery['n'] ?? 0);
    $elo = growthEloUpdate(
        $theta0,
        (float)($item['difficulty'] ?? 0),
        $score,
        $n,
        (int)($item['n_answers'] ?? 0),
        $weight
    );
    $p = growthBktUpdate($p0, $score, GROWTH_BKT_DEFAULTS, $weight);
    $counted = $weight > 0;
    $confidentWrong = $confidence >= 3 && $score < 1.0;
    $review = null;
    $stability = $mastery['stability'] ?? null;
    $fsrsD = $mastery['difficulty'] ?? null;

    if ($counted && $score < 1.0) {
        $sched = growthScheduleReview([
            'source' => 'error',
            'step' => 0,
            'stability' => $stability,
            'difficulty' => $fsrsD,
        ], 1, 0);
        $review = $sched + ['confident_error' => $confidentWrong];
        $stability = $sched['stability'];
        $fsrsD = $sched['difficulty'];
    } elseif ($counted && $phase === 'review') {
        $rating = $confidence >= 3 ? 4 : ($confidence <= 1 ? 2 : 3);
        $sched = growthScheduleReview([
            'source' => (string)($item['card_source'] ?? 'regular'),
            'step' => (int)($item['card_step'] ?? 0),
            'stability' => $item['card_stability'] ?? $stability,
            'difficulty' => $item['card_difficulty'] ?? $fsrsD,
        ], $rating, (float)($item['elapsed_days'] ?? 0));
        $review = $sched + ['confident_error' => false];
        $stability = $sched['stability'];
        $fsrsD = $sched['difficulty'];
    }

    return [
        'p' => $p,
        'theta' => $elo['theta'],
        'difficulty' => $elo['difficulty'],
        'n' => $n + ($counted ? 1 : 0),
        'weight' => $weight,
        'counted' => $counted,
        'review' => $review,
        'stability' => $stability !== null ? (float)$stability : null,
        'fsrs_difficulty' => $fsrsD !== null ? (float)$fsrsD : null,
    ];
}

function growthReviewDueFromNow(int $dueDays, string $now = 'now'): string
{
    $base = new DateTimeImmutable($now);
    return $base->modify('+' . max(0, $dueDays) . ' days')->format('Y-m-d H:i:s');
}

function growthShowExplanation(string $feedbackMode, bool $testFinished): bool
{
    return $feedbackMode !== 'end' || $testFinished;
}

function growthMasteryLabel(float $p, int $n): string
{
    if ($p + 1e-9 >= GROWTH_MASTERED_P && $n >= 3) {
        return 'mastered';
    }
    return 'available';
}

function growthMeanScore(array $scores): float
{
    if (!$scores) {
        return 0.0;
    }
    return array_sum(array_map('floatval', $scores)) / count($scores);
}

/**
 * @param array<string|int,float> $conceptPs
 * @return array{passed:bool,step:string,status:string,next_action:?string,postpone_days:int,reasons:list<string>}
 */
function growthCloseTest(float $score, array $conceptPs, float $threshold, int $nTry, bool $weakPrereq, int $conceptAttempts = 0): array
{
    $gate = growthCanAdvanceTopic($score, $threshold, $conceptPs);
    if ($gate['ok']) {
        return [
            'passed' => true,
            'step' => 'cases',
            'status' => 'active',
            'next_action' => 'cases',
            'postpone_days' => 0,
            'reasons' => [],
        ];
    }
    $fail = growthAfterTestFail($nTry, $weakPrereq, $conceptAttempts);
    return [
        'passed' => false,
        'step' => 'lesson',
        'status' => $fail['status'],
        'next_action' => $fail['next_action'],
        'postpone_days' => (int)$fail['postpone_days'],
        'reasons' => $gate['reasons'],
    ];
}

/**
 * Мини-тест: не больше 30% заданий на испытательном сроке, если живых хватает.
 * Если живых мало, probation всё равно берётся — у него вес 0.5.
 *
 * @param list<array{status?:string,type?:string}> $items
 * @return list<array>
 */
function growthAssembleTest(array $items, int $want = 6): array
{
    $usable = [];
    foreach ($items as $item) {
        $status = (string)($item['status'] ?? 'live');
        $type = (string)($item['type'] ?? '');
        if (in_array($status, ['live', 'probation'], true) && in_array($type, GROWTH_AUTO_TYPES, true)) {
            $usable[] = $item;
        }
    }
    $live = array_values(array_filter($usable, fn($i) => ($i['status'] ?? '') === 'live'));
    $picked = $live;
    foreach ($usable as $item) {
        if (($item['status'] ?? '') !== 'probation') {
            continue;
        }
        $next = count($picked) + 1;
        $probN = 0;
        foreach ($picked as $have) {
            if (($have['status'] ?? '') === 'probation') {
                $probN++;
            }
        }
        if (($probN + 1) / $next <= 0.3 + 1e-9) {
            $picked[] = $item;
        }
    }
    if (count($picked) < min($want, count($usable))) {
        $picked = $usable;
    }
    return array_slice($picked, 0, max(1, $want));
}

/** Таблицы, из которых delete_my_data убирает строки пользователя. */
function growthUserDataTables(): array
{
    return [
        'pd_review_cards',
        'pd_attempts',
        'pd_topic_tests',
        'pd_topic_progress',
        'pd_reflections',
        'pd_plan_steps',
        'pd_plans',
        'pd_level_claims',
        'pd_mastery',
        'pd_user_goals',
        'pd_item_reports',
        'pd_consents',
        'pd_llm_calls',
        'pd_coach_turns',
        'pd_sim_runs',
        'pd_coach_threads',
        'pd_block_finales',
        'pd_group_members',
        'pd_teacher_access_log',
    ];
}

function growthReflectPrompt(string $kind): string
{
    if ($kind === 'week') {
        return 'Какой один навык заметно сдвинулся за эту неделю?';
    }
    return 'Что было самым трудным и где это пригодится в работе?';
}

function growthPublicItem(array $row): array
{
    $payload = $row['payload'] ?? [];
    if (is_string($payload)) {
        $payload = json_decode($payload, true) ?: [];
    }
    $options = [];
    foreach ($payload['options'] ?? [] as $opt) {
        if (!is_array($opt)) {
            continue;
        }
        $options[] = ['id' => (string)($opt['id'] ?? ''), 'text' => (string)($opt['text'] ?? '')];
    }
    return [
        'id' => (int)$row['id'],
        'type' => (string)($row['type'] ?? 'quiz'),
        'prompt' => (string)($row['prompt'] ?? ''),
        'options' => $options,
        'needs_text' => $options === [],
        'est_minutes' => max(1, (int)($row['est_minutes'] ?? 2)),
        'status' => (string)($row['status'] ?? 'live'),
    ];
}

function growthDecodePayload(mixed $payload): array
{
    if (is_array($payload)) {
        return $payload;
    }
    if (is_string($payload) && $payload !== '') {
        $decoded = json_decode($payload, true);
        return is_array($decoded) ? $decoded : [];
    }
    return [];
}

function growthConsentGet(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare(
        'SELECT data_ok, ai_ok, data_at, ai_at,
                COALESCE(portfolio_ok, 0) AS portfolio_ok, portfolio_at
         FROM pd_consents WHERE user_id = ?'
    );
    try {
        $st->execute([$userId]);
        $row = $st->fetch();
    } catch (PDOException $e) {
        $st = $pdo->prepare('SELECT data_ok, ai_ok, data_at, ai_at FROM pd_consents WHERE user_id = ?');
        $st->execute([$userId]);
        $row = $st->fetch();
        if ($row) {
            $row['portfolio_ok'] = 0;
            $row['portfolio_at'] = null;
        }
    }
    if (!$row) {
        return [
            'data_ok' => 0,
            'ai_ok' => 0,
            'portfolio_ok' => 0,
            'data_at' => null,
            'ai_at' => null,
            'portfolio_at' => null,
        ];
    }
    return [
        'data_ok' => (int)$row['data_ok'],
        'ai_ok' => (int)$row['ai_ok'],
        'portfolio_ok' => (int)($row['portfolio_ok'] ?? 0),
        'data_at' => $row['data_at'],
        'ai_at' => $row['ai_at'],
        'portfolio_at' => $row['portfolio_at'] ?? null,
    ];
}

function growthConsentSave(PDO $pdo, int $userId, ?bool $dataOk, ?bool $aiOk, ?bool $portfolioOk = null): array
{
    $cur = growthConsentGet($pdo, $userId);
    $data = $dataOk === null ? (int)$cur['data_ok'] : ($dataOk ? 1 : 0);
    $ai = $aiOk === null ? (int)$cur['ai_ok'] : ($aiOk ? 1 : 0);
    $portfolio = $portfolioOk === null ? (int)$cur['portfolio_ok'] : ($portfolioOk ? 1 : 0);
    $now = date('Y-m-d H:i:s');
    $dataAt = $data ? ($cur['data_at'] ?: $now) : null;
    $aiAt = $ai ? ($cur['ai_at'] ?: $now) : null;
    $portfolioAt = $portfolio ? ($cur['portfolio_at'] ?: $now) : null;
    try {
        $pdo->prepare(
            'INSERT INTO pd_consents (user_id, data_ok, ai_ok, portfolio_ok, data_at, ai_at, portfolio_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE data_ok = VALUES(data_ok), ai_ok = VALUES(ai_ok),
               portfolio_ok = VALUES(portfolio_ok), data_at = VALUES(data_at), ai_at = VALUES(ai_at),
               portfolio_at = VALUES(portfolio_at)'
        )->execute([$userId, $data, $ai, $portfolio, $dataAt, $aiAt, $portfolioAt]);
    } catch (PDOException $e) {
        $pdo->prepare(
            'INSERT INTO pd_consents (user_id, data_ok, ai_ok, data_at, ai_at)
             VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE data_ok = VALUES(data_ok), ai_ok = VALUES(ai_ok), data_at = VALUES(data_at), ai_at = VALUES(ai_at)'
        )->execute([$userId, $data, $ai, $dataAt, $aiAt]);
    }
    return growthConsentGet($pdo, $userId);
}

function growthLearnAiAvailable(PDO $pdo, int $userId): bool
{
    $configured = function_exists('llmIsConfigured') && llmIsConfigured();
    $consent = growthConsentGet($pdo, $userId);
    $st = $pdo->prepare(
        'SELECT rpd_limit, tpd_limit, requests_used, tokens_used, blocked_until
         FROM pd_llm_quota WHERE day = ?'
    );
    $st->execute([gmdate('Y-m-d')]);
    return growthAiIsOn($configured, (bool)$consent['ai_ok'], growthQuotaIsOpen($st->fetchAll(), date('Y-m-d H:i:s')));
}

function growthRequireDataConsent(PDO $pdo, int $userId): void
{
    $consent = growthConsentGet($pdo, $userId);
    if (!growthMayStoreAnswer((bool)$consent['data_ok'])) {
        throw new GrowthConsentException('Нужно согласие на обработку ответов в «Развитии».');
    }
}

/** Настройки приватности: согласия + флаг «видно преподавателю» по группам. */
function growthPrivacyBundle(PDO $pdo, int $userId): array
{
    $consent = growthConsentGet($pdo, $userId);
    $teacherVisible = false;
    if (function_exists('growthTeacherMyGroups')) {
        foreach (growthTeacherMyGroups($pdo, $userId) as $group) {
            if (!empty($group['consent_visible'])) {
                $teacherVisible = true;
                break;
            }
        }
    } else {
        try {
            $st = $pdo->prepare('SELECT COUNT(*) FROM pd_group_members WHERE user_id = ? AND consent_visible = 1');
            $st->execute([$userId]);
            $teacherVisible = (int)$st->fetchColumn() > 0;
        } catch (PDOException $e) {
            $teacherVisible = false;
        }
    }
    return growthPrivacySettings(
        (bool)$consent['data_ok'],
        (bool)$consent['ai_ok'],
        (bool)$consent['portfolio_ok'],
        $teacherVisible
    ) + ['consent' => $consent];
}

function growthLoadItem(PDO $pdo, int $itemId): ?array
{
    $st = $pdo->prepare(
        "SELECT i.id, i.skill_id, i.concept_id, i.type, i.prompt, i.payload, i.difficulty_elo, i.n_answers,
                i.status, i.est_minutes, c.skill_id AS concept_skill_id, c.topic_id AS concept_topic_id,
                ts.id AS skill_topic_id, COALESCE(tc.element_interactivity, ts.element_interactivity, 'low') AS element_interactivity,
                COALESCE(tc.pf_allowed, ts.pf_allowed, 1) AS pf_allowed,
                COALESCE(tc.test_threshold, ts.test_threshold, 0.8) AS test_threshold,
                s.layer, s.role_id
         FROM pd_items i
         JOIN pd_skills s ON s.id = i.skill_id
         LEFT JOIN pd_concepts c ON c.id = i.concept_id
         LEFT JOIN pd_topics tc ON tc.id = c.topic_id
         LEFT JOIN pd_topics ts ON ts.skill_id = i.skill_id
         WHERE i.id = ?"
    );
    $st->execute([$itemId]);
    $row = $st->fetch();
    if (!$row) {
        return null;
    }
    $row['payload'] = growthDecodePayload($row['payload']);
    $row['topic_id'] = $row['concept_topic_id'] ?: $row['skill_topic_id'];
    $row['difficulty'] = (float)$row['difficulty_elo'];
    return $row;
}

function growthLoadMastery(PDO $pdo, int $userId, int $skillId): array
{
    $st = $pdo->prepare(
        'SELECT p, theta, n_attempts, fsrs_stability, fsrs_difficulty FROM pd_mastery WHERE user_id = ? AND skill_id = ?'
    );
    $st->execute([$userId, $skillId]);
    $row = $st->fetch();
    if (!$row) {
        return ['p' => GROWTH_BKT_DEFAULTS['p0'], 'theta' => 0.0, 'n' => 0, 'stability' => null, 'difficulty' => null];
    }
    return [
        'p' => (float)$row['p'],
        'theta' => (float)$row['theta'],
        'n' => (int)$row['n_attempts'],
        'stability' => $row['fsrs_stability'] !== null ? (float)$row['fsrs_stability'] : null,
        'difficulty' => $row['fsrs_difficulty'] !== null ? (float)$row['fsrs_difficulty'] : null,
    ];
}

function growthSaveMastery(PDO $pdo, int $userId, int $skillId, array $applied): void
{
    $status = growthMasteryLabel((float)$applied['p'], (int)$applied['n']);
    $delta = !empty($applied['counted']) ? 1 : 0;
    $pdo->prepare(
        'INSERT INTO pd_mastery (user_id, skill_id, theta, p, fsrs_stability, fsrs_difficulty, last_seen, n_attempts, status)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), ?, ?)
         ON DUPLICATE KEY UPDATE
           theta = VALUES(theta), p = VALUES(p),
           fsrs_stability = VALUES(fsrs_stability), fsrs_difficulty = VALUES(fsrs_difficulty),
           last_seen = NOW(), n_attempts = n_attempts + ?, status = VALUES(status)'
    )->execute([
        $userId, $skillId, $applied['theta'], $applied['p'],
        $applied['stability'], $applied['fsrs_difficulty'],
        $delta, $status, $delta,
    ]);
}

function growthUpsertReview(PDO $pdo, int $userId, array $item, array $review, string $now, bool $reviewedNow): void
{
    $due = growthReviewDueFromNow((int)$review['due_days'], $now);
    $source = ($review['source'] ?? '') === 'error' ? 'error' : 'regular';
    $pdo->prepare(
        'INSERT INTO pd_review_cards
           (user_id, item_id, concept_id, source, confident_error, step, due_at, fsrs_stability, fsrs_difficulty, last_review_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           source = VALUES(source), confident_error = VALUES(confident_error), step = VALUES(step),
           due_at = VALUES(due_at), fsrs_stability = VALUES(fsrs_stability), fsrs_difficulty = VALUES(fsrs_difficulty),
           last_review_at = VALUES(last_review_at)'
    )->execute([
        $userId,
        (int)$item['id'],
        $item['concept_id'] ? (int)$item['concept_id'] : null,
        $source,
        !empty($review['confident_error']) ? 1 : 0,
        (int)$review['step'],
        $due,
        $review['stability'] ?? null,
        $review['difficulty'] ?? null,
        $reviewedNow ? $now : null,
    ]);
}

function growthLearnAnswer(PDO $pdo, int $userId, array $in, string $now = 'now'): array
{
    growthRequireDataConsent($pdo, $userId);
    $item = growthLoadItem($pdo, (int)($in['item_id'] ?? 0));
    if (!$item || !in_array($item['status'], ['live', 'probation'], true)) {
        throw new InvalidArgumentException('Задание недоступно');
    }
    $phase = (string)($in['phase'] ?? 'test');
    if (!in_array($phase, ['probe', 'pf', 'lesson', 'test', 'review', 'case', 'project'], true)) {
        throw new InvalidArgumentException('Неизвестный шаг');
    }
    $confidence = max(1, min(3, (int)($in['confidence'] ?? 2)));
    $payload = $item['payload'];
    $stored = ['diagnostic' => !empty($in['diagnostic']) ? 1 : 0];
    $deferred = false;
    $grade = null;

    if (!empty($payload['options']) && is_array($payload['options'])) {
        $optionId = trim((string)($in['option_id'] ?? ''));
        if ($optionId === '') {
            throw new InvalidArgumentException('Выберите вариант');
        }
        $grade = growthGradeChoice($payload, $optionId);
        if (!$grade['known_option']) {
            throw new InvalidArgumentException('Такого варианта нет');
        }
        $stored['option_id'] = $optionId;
    } else {
        $text = trim((string)($in['text'] ?? ''));
        if ($text === '') {
            throw new InvalidArgumentException('Напишите ответ');
        }
        $stored['text'] = $text;
        $ideas = is_array($payload['key_ideas'] ?? null) ? $payload['key_ideas'] : [];
        if ($ideas) {
            $hits = growthKeyIdeaHits($text, $ideas);
            $grade = [
                'score' => $hits['enough'] ? 1.0 : 0.0,
                'correct_id' => null,
                'correct_text' => implode('; ', array_map('strval', $ideas)),
                'explanation' => '',
                'mistake' => $hits['enough'] ? null : 'В ответе не хватает ключевых идей эталона.',
                'known_option' => true,
            ];
        } else {
            $deferred = true;
        }
    }

    $skillId = (int)($item['concept_skill_id'] ?: $item['skill_id']);
    $mastery = growthLoadMastery($pdo, $userId, $skillId);
    $clock = $now === 'now' ? date('Y-m-d H:i:s') : $now;
    $own = !$pdo->inTransaction();
    if ($own) {
        $pdo->beginTransaction();
    }
    try {
        if ($deferred) {
            $pdo->prepare(
                'INSERT INTO pd_attempts (user_id, item_id, topic_test_id, phase, hint_level, answer, confidence, score, grade_source, weight)
                 VALUES (?, ?, ?, ?, 0, ?, ?, NULL, \'auto\', 0)'
            )->execute([
                $userId, (int)$item['id'], $in['topic_test_id'] ?? null, $phase,
                json_encode($stored, JSON_UNESCAPED_UNICODE), $confidence,
            ]);
            $attemptId = (int)$pdo->lastInsertId();
            if (function_exists('growthTeacherEnqueueAttempt')) {
                growthTeacherEnqueueAttempt($pdo, $attemptId, $userId, false, 0.0);
            } else {
                $pdo->prepare('INSERT INTO pd_review_queue (attempt_id, status) VALUES (?, \'open\')')->execute([$attemptId]);
            }
            if ($own) {
                $pdo->commit();
            }
            return [
                'ok' => true,
                'deferred' => true,
                'counted' => false,
                'ai_available' => growthLearnAiAvailable($pdo, $userId),
                'message' => 'Оценим позже. Уровень не изменился: ИИ недоступен, а в задании нет ключевых идей для самопроверки.',
                'mastery' => ['p' => round($mastery['p'], 3), 'n' => $mastery['n']],
            ];
        }

        $card = null;
        if ($phase === 'review') {
            $st = $pdo->prepare(
                'SELECT source, step, fsrs_stability, fsrs_difficulty, last_review_at, due_at
                 FROM pd_review_cards WHERE user_id = ? AND item_id = ?'
            );
            $st->execute([$userId, (int)$item['id']]);
            $card = $st->fetch() ?: null;
        }
        $elapsed = 0.0;
        if ($card && !empty($card['last_review_at'])) {
            $elapsed = max(0, (strtotime($clock) - strtotime((string)$card['last_review_at'])) / 86400);
        }
        $applied = growthApplyAnswer($mastery, [
            'difficulty' => (float)$item['difficulty'],
            'status' => $item['status'],
            'n_answers' => (int)$item['n_answers'],
            'card_source' => $card['source'] ?? 'regular',
            'card_step' => $card ? (int)$card['step'] : 0,
            'card_stability' => $card['fsrs_stability'] ?? null,
            'card_difficulty' => $card['fsrs_difficulty'] ?? null,
            'elapsed_days' => $elapsed,
        ], (float)$grade['score'], $phase, $confidence);

        $testId = isset($in['topic_test_id']) ? (int)$in['topic_test_id'] : null;
        $pdo->prepare(
            'INSERT INTO pd_attempts (user_id, item_id, topic_test_id, phase, hint_level, answer, confidence, score, grade_source, weight)
             VALUES (?, ?, ?, ?, 0, ?, ?, ?, \'auto\', ?)'
        )->execute([
            $userId, (int)$item['id'], $testId ?: null, $phase,
            json_encode($stored, JSON_UNESCAPED_UNICODE), $confidence, $grade['score'], $applied['weight'],
        ]);
        growthSaveMastery($pdo, $userId, $skillId, $applied);
        if ($applied['counted']) {
            $pdo->prepare('UPDATE pd_items SET difficulty_elo = ?, n_answers = n_answers + 1 WHERE id = ?')
                ->execute([$applied['difficulty'], (int)$item['id']]);
        }
        if ($applied['review']) {
            growthUpsertReview($pdo, $userId, $item, $applied['review'], $clock, $phase === 'review');
        }
        if ($phase === 'pf' && !empty($item['topic_id'])) {
            $pdo->prepare(
                "UPDATE pd_topic_progress SET step = 'lesson' WHERE user_id = ? AND topic_id = ? AND step = 'entry'"
            )->execute([$userId, (int)$item['topic_id']]);
        }

        $closed = null;
        $nextItem = null;
        if ($phase === 'test' && $testId) {
            [$closed, $nextItem] = growthFinishIfReady($pdo, $userId, $testId);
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

    $mode = 'immediate';
    if ($testId) {
        $fm = $pdo->prepare('SELECT feedback_mode FROM pd_topic_tests WHERE id = ? AND user_id = ?');
        $fm->execute([$testId, $userId]);
        $storedMode = $fm->fetchColumn();
        if ($storedMode === 'end' || $storedMode === 'immediate') {
            $mode = $storedMode;
        }
    }
    $finished = $closed !== null;
    $show = growthShowExplanation($mode, $finished || $phase !== 'test');
    $correct = $grade['score'] >= 1;
    $out = [
        'ok' => true,
        'deferred' => false,
        'counted' => $applied['counted'],
        'show_now' => $show,
        'ai_available' => growthLearnAiAvailable($pdo, $userId),
        'mastery' => ['p' => round($applied['p'], 3), 'n' => $applied['n'], 'theta' => round($applied['theta'], 3)],
        'review' => $applied['review'] ? [
            'due_days' => (int)$applied['review']['due_days'],
            'due_at' => growthReviewDueFromNow((int)$applied['review']['due_days'], $clock),
            'confident_error' => (bool)$applied['confident_error'],
        ] : null,
    ];
    if ($show) {
        $out['correct'] = $correct;
        $out['explanation'] = growthNoAiExplain($correct, $grade['correct_text'], $grade['mistake']);
        if ($grade['explanation'] !== '') {
            $out['explanation'] .= ' ' . $grade['explanation'];
        }
    } else {
        $out['message'] = 'Ответ записан. Разбор откроется после мини-теста.';
    }
    if ($applied['review'] && $show && $grade['score'] < 1) {
        $out['explanation'] = ($out['explanation'] ?? '') . ' Карточка вернётся завтра.';
    }
    if ($closed) {
        $out['test'] = $closed;
    }
    if ($nextItem) {
        $out['next_item'] = growthPublicItem($nextItem);
    }
    return $out;
}

/** @return array{0:?array,1:?array} */
function growthFinishIfReady(PDO $pdo, int $userId, int $testId): array
{
    $st = $pdo->prepare('SELECT * FROM pd_topic_tests WHERE id = ? AND user_id = ?');
    $st->execute([$testId, $userId]);
    $test = $st->fetch();
    if (!$test || $test['passed'] !== null) {
        return [null, null];
    }
    $ids = growthDecodePayload($test['item_ids']);
    if (!$ids) {
        return [null, null];
    }
    $ids = array_map('intval', $ids);
    $ans = $pdo->prepare('SELECT item_id, score FROM pd_attempts WHERE topic_test_id = ? AND user_id = ? ORDER BY id');
    $ans->execute([$testId, $userId]);
    $byItem = [];
    foreach ($ans->fetchAll() as $row) {
        $byItem[(int)$row['item_id']] = $row['score'] === null ? null : (float)$row['score'];
    }
    foreach ($ids as $id) {
        if (!array_key_exists($id, $byItem) || $byItem[$id] === null) {
            $next = growthLoadItem($pdo, $id);
            return [null, $next];
        }
    }
    $scores = [];
    foreach ($ids as $id) {
        $scores[] = (float)$byItem[$id];
    }
    $topicId = (int)$test['topic_id'];
    $ps = growthTopicConceptPs($pdo, $userId, $topicId);
    $weak = growthTopicWeakPrereq($pdo, $userId, $topicId);
    $closed = growthCloseTest(
        growthMeanScore($scores),
        $ps,
        (float)$test['threshold_used'],
        (int)$test['n_try'],
        $weak
    );
    $pdo->prepare(
        'UPDATE pd_topic_tests SET score = ?, passed = ?, next_action = ? WHERE id = ?'
    )->execute([
        growthMeanScore($scores),
        $closed['passed'] ? 1 : 0,
        $closed['next_action'],
        $testId,
    ]);
    $resume = $closed['postpone_days'] > 0
        ? date('Y-m-d H:i:s', time() + $closed['postpone_days'] * 86400)
        : null;
    $pdo->prepare(
        'UPDATE pd_topic_progress
         SET step = ?, status = ?, test_fails = test_fails + ?, resume_at = ?
         WHERE user_id = ? AND topic_id = ?'
    )->execute([
        $closed['step'],
        $closed['status'],
        $closed['passed'] ? 0 : 1,
        $resume,
        $userId,
        $topicId,
    ]);
    return [$closed + ['score' => round(growthMeanScore($scores), 3)], null];
}

function growthTopicConceptPs(PDO $pdo, int $userId, int $topicId): array
{
    $st = $pdo->prepare(
        'SELECT c.id, COALESCE(m.p, ?) AS p
         FROM pd_concepts c
         LEFT JOIN pd_mastery m ON m.skill_id = c.skill_id AND m.user_id = ?
         WHERE c.topic_id = ? AND c.status IN (\'probation\',\'live\')'
    );
    $st->execute([GROWTH_BKT_DEFAULTS['p0'], $userId, $topicId]);
    $ps = [];
    foreach ($st->fetchAll() as $row) {
        $ps[(int)$row['id']] = (float)$row['p'];
    }
    return $ps;
}

function growthTopicWeakPrereq(PDO $pdo, int $userId, int $topicId): bool
{
    $st = $pdo->prepare(
        'SELECT COALESCE(MIN(m.p), ?) AS p
         FROM pd_topics t
         JOIN pd_skill_edges e ON e.to_skill_id = t.skill_id AND e.kind = \'prereq\'
         JOIN pd_topics src ON src.skill_id = e.from_skill_id
         LEFT JOIN pd_concepts c ON c.topic_id = src.id
         LEFT JOIN pd_mastery m ON m.skill_id = c.skill_id AND m.user_id = ?
         WHERE t.id = ?'
    );
    $st->execute([GROWTH_BKT_DEFAULTS['p0'], $userId, $topicId]);
    $p = $st->fetchColumn();
    if ($p === false || $p === null) {
        return false;
    }
    return (float)$p < GROWTH_ADVANCE_P;
}

function growthTopicItems(PDO $pdo, int $topicId): array
{
    $st = $pdo->prepare(
        "SELECT i.id, i.type, i.prompt, i.payload, i.difficulty_elo AS difficulty, i.status, i.est_minutes, i.n_answers, i.concept_id
         FROM pd_items i
         JOIN pd_skills s ON s.id = i.skill_id
         LEFT JOIN pd_concepts c ON c.id = i.concept_id
         JOIN pd_topics t ON t.id = ?
         WHERE i.status IN ('probation','live')
           AND (c.topic_id = t.id OR s.id = t.skill_id)
         ORDER BY i.id"
    );
    $st->execute([$topicId]);
    return $st->fetchAll();
}

function growthBeginTest(PDO $pdo, int $userId, int $topicId): array
{
    growthRequireDataConsent($pdo, $userId);
    $topic = growthLoadTopic($pdo, $topicId);
    if (!$topic) {
        throw new InvalidArgumentException('Тема не найдена');
    }
    $items = growthAssembleTest(growthTopicItems($pdo, $topicId), 6);
    if (function_exists('growthTeacherHiddenItemIds')) {
        $hidden = array_flip(growthTeacherHiddenItemIds($pdo, $userId));
        $items = array_values(array_filter($items, static fn($item) => !isset($hidden[(int)$item['id']])));
    }
    if (!$items) {
        throw new InvalidArgumentException('В теме пока нет вопросов с автопроверкой');
    }
    $st = $pdo->prepare('SELECT COUNT(*) FROM pd_topic_tests WHERE user_id = ? AND topic_id = ?');
    $st->execute([$userId, $topicId]);
    $n = (int)$st->fetchColumn() + 1;
    $progress = growthEnsureProgress($pdo, $userId, $topic);
    $mode = growthFeedbackMode($progress['entry_mode'], (string)$topic['element_interactivity']);
    $ids = array_map(fn($i) => (int)$i['id'], $items);
    $pdo->prepare(
        'INSERT INTO pd_topic_tests (user_id, topic_id, n_try, threshold_used, feedback_mode, item_ids)
         VALUES (?, ?, ?, ?, ?, ?)'
    )->execute([
        $userId, $topicId, min(255, $n), (float)$topic['test_threshold'], $mode,
        json_encode($ids),
    ]);
    $testId = (int)$pdo->lastInsertId();
    $pdo->prepare(
        'UPDATE pd_topic_progress SET step = \'test\' WHERE user_id = ? AND topic_id = ?'
    )->execute([$userId, $topicId]);
    return [
        'ok' => true,
        'test_id' => $testId,
        'n_try' => $n,
        'total' => count($ids),
        'feedback_mode' => $mode,
        'threshold' => (float)$topic['test_threshold'],
        'item' => growthPublicItem($items[0]),
        'ai_available' => growthLearnAiAvailable($pdo, $userId),
    ];
}

function growthLoadTopic(PDO $pdo, int $topicId): ?array
{
    $st = $pdo->prepare(
        'SELECT t.id, t.skill_id, t.element_interactivity, t.pf_allowed, t.test_threshold,
                s.name_ru, s.layer, s.code
         FROM pd_topics t JOIN pd_skills s ON s.id = t.skill_id
         WHERE t.id = ?'
    );
    $st->execute([$topicId]);
    $row = $st->fetch();
    return $row ?: null;
}

function growthEnsureProgress(PDO $pdo, int $userId, array $topic): array
{
    $st = $pdo->prepare('SELECT entry_mode, step, test_fails, status FROM pd_topic_progress WHERE user_id = ? AND topic_id = ?');
    $st->execute([$userId, (int)$topic['id']]);
    $row = $st->fetch();
    if ($row) {
        return [
            'entry_mode' => $row['entry_mode'],
            'step' => $row['step'],
            'test_fails' => (int)$row['test_fails'],
            'status' => $row['status'],
        ];
    }
    $mode = growthTopicEntryMode($pdo, $userId, $topic);
    $pdo->prepare(
        'INSERT INTO pd_topic_progress (user_id, topic_id, entry_mode, step) VALUES (?, ?, ?, \'entry\')'
    )->execute([$userId, (int)$topic['id'], $mode]);
    return ['entry_mode' => $mode, 'step' => 'entry', 'test_fails' => 0, 'status' => 'active'];
}

function growthTopicEntryMode(PDO $pdo, int $userId, array $topic): string
{
    $st = $pdo->prepare(
        'SELECT AVG(m.theta) AS theta, AVG(i.difficulty_elo) AS d, SUM(m.n_attempts) AS n
         FROM pd_concepts c
         LEFT JOIN pd_mastery m ON m.skill_id = c.skill_id AND m.user_id = ?
         LEFT JOIN pd_items i ON i.concept_id = c.id AND i.status IN (\'probation\',\'live\')
         WHERE c.topic_id = ?'
    );
    $st->execute([$userId, (int)$topic['id']]);
    $row = $st->fetch() ?: [];
    $n = (int)($row['n'] ?? 0);
    $pSuccess = ($n > 0 && $row['d'] !== null && $row['theta'] !== null)
        ? growthEloExpected((float)$row['theta'], (float)$row['d'])
        : null;
    return growthEntryMode($pSuccess, null, 3, (bool)$topic['pf_allowed']);
}

function growthTopicCase(PDO $pdo, int $topicId): ?array
{
    $st = $pdo->prepare(
        "SELECT id, context, problem, method, result, what_went_wrong, source_url, attribution_text
         FROM pd_cases
         WHERE topic_id = ? AND status IN ('probation','live')
         ORDER BY id LIMIT 1"
    );
    $st->execute([$topicId]);
    $row = $st->fetch();
    if (!$row) {
        return null;
    }
    return [
        'id' => (int)$row['id'],
        'context' => $row['context'],
        'problem' => $row['problem'],
        'method' => $row['method'],
        'result' => $row['result'],
        'what_went_wrong' => $row['what_went_wrong'],
        'source_url' => $row['source_url'],
        'attribution' => $row['attribution_text'],
    ];
}

function growthTopicOpenItem(PDO $pdo, int $topicId): ?array
{
    $st = $pdo->prepare(
        "SELECT i.id
         FROM pd_items i
         LEFT JOIN pd_concepts c ON c.id = i.concept_id
         LEFT JOIN pd_topics ts ON ts.skill_id = i.skill_id
         WHERE i.status IN ('probation','live') AND i.type IN ('explain','task')
           AND (c.topic_id = ? OR (i.concept_id IS NULL AND ts.id = ?))
         ORDER BY i.id LIMIT 1"
    );
    $st->execute([$topicId, $topicId]);
    $id = $st->fetchColumn();
    if (!$id) {
        return null;
    }
    $item = growthLoadItem($pdo, (int)$id);
    return $item ? growthPublicItem($item) : null;
}

function growthLearnTopic(PDO $pdo, int $userId, int $topicId): array
{
    $topic = growthLoadTopic($pdo, $topicId);
    if (!$topic) {
        throw new InvalidArgumentException('Тема не найдена');
    }
    $progress = growthEnsureProgress($pdo, $userId, $topic);
    $cardSt = $pdo->prepare(
        'SELECT id, problem, concept, example, typical_mistake, attribution_text, source_url, status
         FROM pd_concepts WHERE topic_id = ? AND status IN (\'probation\',\'live\') ORDER BY ord, id LIMIT 1'
    );
    $cardSt->execute([$topicId]);
    $card = $cardSt->fetch() ?: null;
    $try = null;
    if ($progress['entry_mode'] === 'base' && $progress['step'] === 'entry' && (int)$topic['pf_allowed']) {
        $items = growthAssembleTest(growthTopicItems($pdo, $topicId), 1);
        if ($items) {
            $try = growthPublicItem($items[0]);
        }
    }
    $ai = growthLearnAiAvailable($pdo, $userId);
    return [
        'topic' => [
            'id' => (int)$topic['id'],
            'name' => $topic['name_ru'],
            'code' => $topic['code'],
            'layer' => $topic['layer'],
            'pf_allowed' => (bool)$topic['pf_allowed'],
            'threshold' => (float)$topic['test_threshold'],
        ],
        'entry_mode' => $progress['entry_mode'],
        'entry_note' => $progress['entry_mode'] === 'base'
            ? 'Начнём с задачи «попробуйте сами», объяснение — после'
            : 'Начнём с короткого объяснения и разобранного примера',
        'step' => $progress['step'],
        'steps' => growthTopicStepBar($progress['step'], $progress['status'] === 'mastered'),
        'card' => $card ? [
            'id' => (int)$card['id'],
            'problem' => $card['problem'],
            'concept' => $card['concept'],
            'example' => $card['example'],
            'typical_mistake' => $card['typical_mistake'],
            'attribution' => $card['attribution_text'],
            'source_url' => $card['source_url'],
        ] : null,
        'try_item' => $try,
        'case' => growthTopicCase($pdo, $topicId),
        'open_item' => growthTopicOpenItem($pdo, $topicId),
        'consent' => growthConsentGet($pdo, $userId),
        'ai_available' => $ai,
        'ai_note' => $ai ? null : 'ИИ сейчас недоступен — вопрос проверяется по ключу, без модели.',
    ];
}

function growthCountDiagnostic(PDO $pdo, int $userId, int $roleId): int
{
    $st = $pdo->prepare(
        "SELECT COUNT(*) FROM pd_attempts a
         JOIN pd_items i ON i.id = a.item_id
         JOIN pd_skills s ON s.id = i.skill_id
         WHERE a.user_id = ? AND s.role_id = ? AND a.phase = 'probe'
           AND JSON_UNQUOTE(JSON_EXTRACT(a.answer, '$.diagnostic')) = '1'"
    );
    $st->execute([$userId, $roleId]);
    return (int)$st->fetchColumn();
}

function growthEnsureGoal(PDO $pdo, int $userId, int $roleId): array
{
    $st = $pdo->prepare(
        "SELECT id, hours_per_week FROM pd_user_goals WHERE user_id = ? AND role_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1"
    );
    $st->execute([$userId, $roleId]);
    $row = $st->fetch();
    if ($row) {
        return ['id' => (int)$row['id'], 'hours_per_week' => (float)$row['hours_per_week']];
    }
    $pdo->prepare(
        'INSERT INTO pd_user_goals (user_id, role_id, hours_per_week, status) VALUES (?, ?, ?, \'active\')'
    )->execute([$userId, $roleId, 3]);
    return ['id' => (int)$pdo->lastInsertId(), 'hours_per_week' => 3.0];
}

function growthNextDiagnosticItem(PDO $pdo, int $userId, int $roleId, float $theta): ?array
{
    $st = $pdo->prepare(
        "SELECT i.id, i.type, i.prompt, i.payload, i.difficulty_elo AS difficulty, i.status, i.est_minutes, i.n_answers
         FROM pd_items i
         JOIN pd_skills s ON s.id = i.skill_id
         WHERE s.role_id = ? AND i.status IN ('probation','live')
           AND i.type IN ('quiz','recall','find_error','which_method','first_step','case_question')
           AND i.id NOT IN (
             SELECT a.item_id FROM pd_attempts a
             WHERE a.user_id = ? AND a.phase = 'probe'
               AND JSON_UNQUOTE(JSON_EXTRACT(a.answer, '$.diagnostic')) = '1'
           )"
    );
    $st->execute([$roleId, $userId]);
    $items = $st->fetchAll();
    return $items ? growthPickItem($theta, $items) : null;
}

function growthLearnDiagnostic(PDO $pdo, int $userId, array $role, ?array $goal, array $in): array
{
    $consent = growthConsentGet($pdo, $userId);
    $ai = growthLearnAiAvailable($pdo, $userId);
    if (!(int)$consent['data_ok']) {
        return [
            'needs_consent' => true,
            'asked' => 0,
            'length' => GROWTH_DIAGNOSTIC_LENGTH,
            'ai_available' => $ai,
            'consent' => $consent,
        ];
    }
    if (!$goal && !empty($in['item_id'])) {
        $goal = growthEnsureGoal($pdo, $userId, (int)$role['id']);
    }
    $last = null;
    if (!empty($in['item_id'])) {
        $in['phase'] = 'probe';
        $in['diagnostic'] = 1;
        $last = growthLearnAnswer($pdo, $userId, $in);
    }
    $asked = growthCountDiagnostic($pdo, $userId, (int)$role['id']);
    $base = [
        'asked' => $asked,
        'length' => GROWTH_DIAGNOSTIC_LENGTH,
        'ai_available' => $ai,
        'ai_note' => $ai ? null : 'ИИ сейчас недоступен — диагностика идёт по ключу ответа.',
        'last' => $last,
        'goal' => $goal,
    ];
    if ($asked >= GROWTH_DIAGNOSTIC_LENGTH) {
        return $base + [
            'done' => true,
            'message' => 'Диагностика готова. Карта уже учитывает эти ответы.',
        ];
    }
    $thetaSt = $pdo->prepare(
        'SELECT AVG(m.theta) FROM pd_mastery m JOIN pd_skills s ON s.id = m.skill_id
         WHERE m.user_id = ? AND s.role_id = ? AND m.n_attempts > 0'
    );
    $thetaSt->execute([$userId, (int)$role['id']]);
    $theta = $thetaSt->fetchColumn();
    $item = growthNextDiagnosticItem($pdo, $userId, (int)$role['id'], $theta === null ? 0.0 : (float)$theta);
    if (!$item) {
        return $base + [
            'done' => true,
            'message' => 'В библиотеке пока нет новых вопросов для диагностики.',
        ];
    }
    return $base + ['done' => false, 'item' => growthPublicItem($item)];
}

function growthLearnReflect(PDO $pdo, int $userId, array $in): array
{
    growthRequireDataConsent($pdo, $userId);
    $text = trim((string)($in['answer'] ?? ''));
    if (mb_strlen($text) < 2) {
        throw new InvalidArgumentException('Напишите пару слов');
    }
    $kind = ($in['kind'] ?? '') === 'week' ? 'week' : 'session';
    $planId = null;
    $st = $pdo->prepare('SELECT id FROM pd_plans WHERE user_id = ? ORDER BY week_start DESC, id DESC LIMIT 1');
    $st->execute([$userId]);
    $found = $st->fetchColumn();
    if ($found) {
        $planId = (int)$found;
    }
    $pdo->prepare(
        'INSERT INTO pd_reflections (user_id, plan_id, kind, answer) VALUES (?, ?, ?, ?)'
    )->execute([$userId, $planId, $kind, $text]);
    return ['ok' => true, 'created' => true, 'id' => (int)$pdo->lastInsertId(), 'prompt' => growthReflectPrompt($kind)];
}

function growthWeekSummary(PDO $pdo, int $userId, int $roleId, string $weekStart): array
{
    $st = $pdo->prepare(
        "SELECT COUNT(*) AS n,
                SUM(CASE WHEN score >= 1 THEN 1 ELSE 0 END) AS correct,
                COUNT(DISTINCT DATE(created_at)) AS days
         FROM pd_attempts WHERE user_id = ? AND created_at >= ?"
    );
    $st->execute([$userId, $weekStart . ' 00:00:00']);
    $row = $st->fetch() ?: ['n' => 0, 'correct' => 0, 'days' => 0];
    $due = $pdo->prepare(
        "SELECT COUNT(*) FROM pd_review_cards rc
         JOIN pd_items i ON i.id = rc.item_id
         JOIN pd_skills s ON s.id = i.skill_id
         WHERE rc.user_id = ? AND s.role_id = ? AND rc.due_at < ?"
    );
    $tomorrow = date('Y-m-d 00:00:00', strtotime('tomorrow'));
    $due->execute([$userId, $roleId, $tomorrow]);
    return [
        'week_start' => $weekStart,
        'attempts' => (int)$row['n'],
        'correct' => (int)$row['correct'],
        'active_days' => (int)$row['days'],
        'reviews_due' => (int)$due->fetchColumn(),
        'prompt' => growthReflectPrompt('week'),
        'ai_available' => growthLearnAiAvailable($pdo, $userId),
    ];
}

function growthLearnClaim(PDO $pdo, int $userId, array $in): array
{
    growthRequireDataConsent($pdo, $userId);
    if (!empty($in['claim_id']) && is_array($in['answers'] ?? null)) {
        return growthGradeClaim($pdo, $userId, (int)$in['claim_id'], $in['answers']);
    }
    $topic = growthLoadTopic($pdo, (int)($in['topic_id'] ?? 0));
    if (!$topic) {
        throw new InvalidArgumentException('Тема не найдена');
    }
    $claim = ($in['claim'] ?? '') === 'dont_know' ? 'dont_know' : 'know';
    $pdo->prepare(
        'INSERT INTO pd_level_claims (user_id, skill_id, claim, outcome) VALUES (?, ?, ?, \'pending\')'
    )->execute([$userId, (int)$topic['skill_id'], $claim]);
    $id = (int)$pdo->lastInsertId();
    $items = growthAssembleTest(growthTopicItems($pdo, (int)$topic['id']), 3);
    return [
        'ok' => true,
        'claim_id' => $id,
        'outcome' => 'pending',
        'note' => 'Самооценка уровень не меняет. Ниже короткая проверка.',
        'items' => array_map('growthPublicItem', $items),
    ];
}

function growthGradeClaim(PDO $pdo, int $userId, int $claimId, array $answers): array
{
    $st = $pdo->prepare(
        'SELECT id, claim, outcome FROM pd_level_claims WHERE id = ? AND user_id = ?'
    );
    $st->execute([$claimId, $userId]);
    $claim = $st->fetch();
    if (!$claim || $claim['outcome'] !== 'pending') {
        throw new InvalidArgumentException('Проверка уже закрыта');
    }
    $correct = 0;
    $n = 0;
    $last = null;
    foreach ($answers as $answer) {
        if (!is_array($answer) || empty($answer['item_id'])) {
            continue;
        }
        $answer['phase'] = 'probe';
        $last = growthLearnAnswer($pdo, $userId, $answer);
        $n++;
        if (!empty($last['correct'])) {
            $correct++;
        }
    }
    if ($n === 0) {
        throw new InvalidArgumentException('Нет ответов для проверки');
    }
    $majority = $correct * 2 >= $n;
    $outcome = ($claim['claim'] === 'know') === $majority ? 'confirmed' : 'rejected';
    $pdo->prepare('UPDATE pd_level_claims SET outcome = ? WHERE id = ?')->execute([$outcome, $claimId]);
    return [
        'ok' => true,
        'claim_id' => $claimId,
        'outcome' => $outcome,
        'correct' => $correct,
        'n' => $n,
        'note' => 'Уровень сдвинули ответы, а не формулировка «я это знаю».',
        'last' => $last,
    ];
}

function growthDeleteUserData(PDO $pdo, int $userId): array
{
    $allowed = array_flip(growthUserDataTables());
    $own = !$pdo->inTransaction();
    if ($own) {
        $pdo->beginTransaction();
    }
    $gone = [];
    try {
        $step = $pdo->prepare(
            'DELETE ps FROM pd_plan_steps ps JOIN pd_plans p ON p.id = ps.plan_id WHERE p.user_id = ?'
        );
        $step->execute([$userId]);
        $gone['pd_plan_steps'] = $step->rowCount();
        foreach (growthUserDataTables() as $table) {
            if ($table === 'pd_plan_steps' || !isset($allowed[$table])) {
                continue;
            }
            $del = $pdo->prepare('DELETE FROM ' . $table . ' WHERE user_id = ?');
            $del->execute([$userId]);
            $gone[$table] = $del->rowCount();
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
    return ['ok' => true, 'deleted' => $gone];
}

function growthCatalogSearch(PDO $pdo, int $roleId, string $q): array
{
    $q = trim($q);
    if (mb_strlen($q) < 2) {
        return ['items' => []];
    }
    $like = '%' . addcslashes($q, '%_\\') . '%';
    $st = $pdo->prepare(
        "SELECT c.id, s.name_ru, c.problem, c.concept, c.source_url, t.id AS topic_id, ts.name_ru AS topic_name
         FROM pd_concepts c
         JOIN pd_skills s ON s.id = c.skill_id
         JOIN pd_topics t ON t.id = c.topic_id
         JOIN pd_skills ts ON ts.id = t.skill_id
         JOIN pd_blocks b ON b.id = t.block_id
         WHERE b.role_id = ? AND c.status IN ('probation','live')
           AND (s.name_ru LIKE ? OR c.problem LIKE ? OR c.concept LIKE ?)
         ORDER BY s.name_ru
         LIMIT 8"
    );
    $st->execute([$roleId, $like, $like, $like]);
    $items = [];
    foreach ($st->fetchAll() as $row) {
        $items[] = [
            'id' => (int)$row['id'],
            'name' => $row['name_ru'],
            'topic_id' => (int)$row['topic_id'],
            'topic' => $row['topic_name'],
            'problem' => $row['problem'],
            'concept' => $row['concept'],
            'source_url' => $row['source_url'],
        ];
    }
    return ['items' => $items, 'ai_available' => false, 'note' => 'Это поиск по каталогу, не ответ модели.'];
}

function growthPersistPlan(PDO $pdo, int $userId, ?int $goalId, array $plan): int
{
    $week = (string)($plan['week_start'] ?? date('Y-m-d'));
    $budget = (int)($plan['minutes_budget'] ?? 180);
    $pdo->prepare(
        'INSERT INTO pd_plans (user_id, goal_id, week_start, minutes_budget)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE goal_id = VALUES(goal_id), minutes_budget = VALUES(minutes_budget)'
    )->execute([$userId, $goalId, $week, $budget]);
    $st = $pdo->prepare('SELECT id FROM pd_plans WHERE user_id = ? AND week_start = ?');
    $st->execute([$userId, $week]);
    $planId = (int)$st->fetchColumn();
    $pdo->prepare('DELETE FROM pd_plan_steps WHERE plan_id = ?')->execute([$planId]);
    $ins = $pdo->prepare(
        'INSERT INTO pd_plan_steps (plan_id, item_id, topic_id, kind, title, est_minutes, status, ord)
         VALUES (?, ?, ?, ?, ?, ?, \'todo\', ?)'
    );
    foreach (array_values($plan['steps'] ?? []) as $i => $step) {
        $kind = ($step['kind'] ?? '') === 'review' ? 'review' : ((($step['layer'] ?? '') === 'soft') ? 'soft' : 'new');
        $ins->execute([
            $planId,
            isset($step['item_id']) ? (int)$step['item_id'] : null,
            isset($step['topic_id']) ? (int)$step['topic_id'] : null,
            $kind,
            mb_substr((string)($step['title'] ?? ''), 0, 200),
            max(1, (int)($step['minutes'] ?? 25)),
            $i,
        ]);
    }
    return $planId;
}

function growthLearnPost(PDO $pdo, int $userId, string $action, array $data, array $role, ?array $goal): ?array
{
    return match ($action) {
        'consent' => ['ok' => true, 'consent' => growthConsentSave(
            $pdo,
            $userId,
            array_key_exists('data_ok', $data) ? (bool)$data['data_ok'] : null,
            array_key_exists('ai_ok', $data) ? (bool)$data['ai_ok'] : null,
            array_key_exists('portfolio_ok', $data) ? (bool)$data['portfolio_ok'] : null
        )],
        'answer' => growthLearnAnswer($pdo, $userId, $data),
        'diagnostic' => growthLearnDiagnostic($pdo, $userId, $role, $goal, $data),
        'begin_test' => growthBeginTest($pdo, $userId, (int)($data['topic_id'] ?? 0)),
        'reflect' => growthLearnReflect($pdo, $userId, $data),
        'level_claim' => growthLearnClaim($pdo, $userId, $data),
        'delete_my_data' => growthDeleteUserData($pdo, $userId),
        default => null,
    };
}

function growthLearnGet(PDO $pdo, int $userId, string $action, array $role, ?array $goal): ?array
{
    return match ($action) {
        'consent' => [
            'consent' => growthConsentGet($pdo, $userId),
            'privacy' => growthPrivacyBundle($pdo, $userId),
            'ai_available' => growthLearnAiAvailable($pdo, $userId),
        ],
        'privacy' => [
            'privacy' => growthPrivacyBundle($pdo, $userId),
            'checklist' => growthFz152Checklist(),
            'ai_available' => growthLearnAiAvailable($pdo, $userId),
        ],
        'diagnostic' => growthLearnDiagnostic($pdo, $userId, $role, $goal, []),
        'topic' => growthLearnTopic($pdo, $userId, (int)($_GET['id'] ?? 0)),
        'item' => growthLearnPublicItem($pdo, (int)($_GET['id'] ?? 0)),
        'week_summary' => growthWeekSummary($pdo, $userId, (int)$role['id'], date('Y-m-d', strtotime('monday this week'))),
        'catalog' => growthCatalogSearch($pdo, (int)$role['id'], (string)($_GET['q'] ?? '')),
        default => null,
    };
}

function growthLearnPublicItem(PDO $pdo, int $itemId): array
{
    $item = growthLoadItem($pdo, $itemId);
    if (!$item || !in_array($item['status'], ['live', 'probation'], true)) {
        throw new InvalidArgumentException('Задание недоступно');
    }
    return ['item' => growthPublicItem($item)];
}
