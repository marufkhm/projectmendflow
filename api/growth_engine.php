<?php
/**
 * growth_engine.php — движок «Развития»: чистые функции без БД и HTTP.
 * Формулы и пороги — docs/assistant-research.md, п. 5.0.8–5.0.10 и 5.4.
 * Тесты: php tests/growth_engine_test.php
 */

const GROWTH_ELO_ALPHA = 0.8;
const GROWTH_ELO_BETA = 0.05;

const GROWTH_BKT_DEFAULTS = ['p0' => 0.3, 'pT' => 0.1, 'pG' => 0.2, 'pS' => 0.1];

const GROWTH_ADVANCE_P = 0.7;
const GROWTH_MASTERED_P = 0.95;
const GROWTH_DEFAULT_TEST_THRESHOLD = 0.8;
const GROWTH_ENTRY_BASE_P = 0.5;
const GROWTH_PREREQ_PENALTY = 0.3;
const GROWTH_ERROR_REVIEW_DAYS = [1, 7, 30];
const GROWTH_PROBATION_WEIGHT = 0.5;

/** Испытательный срок даёт половину шага; скрытое и снятое задание уровень не двигает. */
function growthItemStatusWeight(string $status): float
{
    return match ($status) {
        'probation' => GROWTH_PROBATION_WEIGHT,
        'live' => 1.0,
        default => 0.0,
    };
}

// ── Эло ─────────────────────────────────────────────────────────────────────

/** P(успех) = 1 / (1 + exp(-(θ − d))). */
function growthEloExpected(float $theta, float $difficulty): float
{
    return 1.0 / (1.0 + exp(-($theta - $difficulty)));
}

/** K убывает с числом попыток: α / (1 + β·n). */
function growthEloK(int $n): float
{
    return GROWTH_ELO_ALPHA / (1.0 + GROWTH_ELO_BETA * max(0, $n));
}

/**
 * Сдвиг θ ученика и d задания на K · (результат − P(успех)), с весом ответа.
 *
 * @param float $result 0..1 (доля баллов)
 * @return array{theta: float, difficulty: float, expected: float}
 */
function growthEloUpdate(float $theta, float $difficulty, float $result, int $userAttempts, int $itemAnswers, float $weight = 1.0): array
{
    $result = growthClamp01($result);
    $weight = growthClamp01($weight);
    $expected = growthEloExpected($theta, $difficulty);
    $delta = $result - $expected;
    return [
        'theta'      => $theta + $weight * growthEloK($userAttempts) * $delta,
        'difficulty' => $difficulty - $weight * growthEloK($itemAnswers) * $delta,
        'expected'   => $expected,
    ];
}

// ── BKT ─────────────────────────────────────────────────────────────────────

/**
 * Одно наблюдение BKT: апостериорная p(L) по ответу, затем переход p(T).
 * Дробный $score (оценка по рубрике) смешивает апостериорные «верно» и «неверно».
 * Вес < 1 (подсказка, оценка LLM) даёт частичный шаг: p + w · (p_new − p).
 */
function growthBktUpdate(float $pL, float $score, array $params = GROWTH_BKT_DEFAULTS, float $weight = 1.0): float
{
    $pL = growthClamp01($pL);
    $score = growthClamp01($score);
    $weight = growthClamp01($weight);
    $pT = $params['pT'];
    $pG = $params['pG'];
    $pS = $params['pS'];

    $right = $pL * (1 - $pS);
    $postRight = $right / ($right + (1 - $pL) * $pG);
    $wrong = $pL * $pS;
    $postWrong = $wrong / ($wrong + (1 - $pL) * (1 - $pG));

    $post = $score * $postRight + (1 - $score) * $postWrong;
    $full = $post + (1 - $post) * $pT;
    return $pL + $weight * ($full - $pL);
}

/** Прогон последовательности ответов (1/0 или доли) от стартовой p(L). */
function growthBktRun(array $scores, ?float $p0 = null, array $params = GROWTH_BKT_DEFAULTS): float
{
    $p = $p0 ?? $params['p0'];
    foreach ($scores as $s) {
        $p = growthBktUpdate($p, (float)$s, $params);
    }
    return $p;
}

// ── Вес ответа ──────────────────────────────────────────────────────────────

/**
 * Вес шага Эло/BKT по шагу алгоритма, ступени подсказки и источнику оценки.
 * «Попробуйте сами» (pf) и самообъяснение в уроке — 0; подсказка 1/2/3 — 0.75/0.5/0;
 * оценка LLM — 0.5 · agreement; человек и автопроверка — полный шаг.
 * Задание на испытательном сроке (probation) дополнительно умножается на 0.5.
 */
function growthAttemptWeight(string $phase, int $hintLevel = 0, string $gradeSource = 'auto', ?float $agreement = null, string $itemStatus = 'live'): float
{
    if ($phase === 'pf' || $phase === 'lesson') {
        return 0.0;
    }
    $hint = [0 => 1.0, 1 => 0.75, 2 => 0.5][$hintLevel] ?? 0.0;
    $source = $gradeSource === 'llm' ? 0.5 * growthClamp01($agreement ?? 0.0) : 1.0;
    return $hint * $source * growthItemStatusWeight($itemStatus);
}

// ── Пороги (п. 5.0.9) ───────────────────────────────────────────────────────

/** Уровень темы — минимум p(L) по её понятиям. */
function growthTopicLevel(array $conceptPs, float $fallback = 0.0): float
{
    return $conceptPs ? (float)min($conceptPs) : $fallback;
}

/**
 * Можно идти дальше по теме: мини-тест ≥ порога темы И p(L) ≥ 0.7 по каждому понятию.
 *
 * @param array<string|int, float> $conceptPs ключ — id/код понятия
 * @return array{ok: bool, test_ok: bool, weak_concepts: array, reasons: string[]}
 */
function growthCanAdvanceTopic(float $testScore, ?float $threshold, array $conceptPs): array
{
    $threshold = $threshold ?? GROWTH_DEFAULT_TEST_THRESHOLD;
    $testOk = $testScore + 1e-9 >= $threshold;
    $weak = array_keys(array_filter($conceptPs, fn($p) => $p < GROWTH_ADVANCE_P));

    $reasons = [];
    if (!$testOk) {
        $reasons[] = sprintf('Мини-тест %d%% — нужно %d%%', round($testScore * 100), round($threshold * 100));
    }
    if (!$conceptPs) {
        $reasons[] = 'Нет данных по понятиям темы';
    } elseif ($weak) {
        $reasons[] = 'Понятия ниже 0.7: ' . implode(', ', $weak);
    }
    return [
        'ok'            => $testOk && $conceptPs && !$weak,
        'test_ok'       => $testOk,
        'weak_concepts' => $weak,
        'reasons'       => $reasons,
    ];
}

/**
 * Тема освоена: p(L) ≥ 0.95 по всем понятиям И успешное отложенное повторение
 * (не раньше чем через день) И пройден перенос (кейс, симулятор или итог блока).
 *
 * @return array{ok: bool, reasons: string[]}
 */
function growthIsTopicMastered(array $conceptPs, bool $delayedReviewOk, bool $transferOk): array
{
    $low = array_keys(array_filter($conceptPs, fn($p) => $p < GROWTH_MASTERED_P));
    $reasons = [];
    if (!$conceptPs) {
        $reasons[] = 'Нет данных по понятиям темы';
    } elseif ($low) {
        $reasons[] = 'Понятия ниже 0.95: ' . implode(', ', $low);
    }
    if (!$delayedReviewOk) {
        $reasons[] = 'Нет успешного отложенного повторения';
    }
    if (!$transferOk) {
        $reasons[] = 'Не пройдено задание на перенос';
    }
    return ['ok' => !$reasons, 'reasons' => $reasons];
}

/** Статус навыка на карте: освоен / доступен / рекомендуется позже (мягкий граф). */
function growthSkillStatus(float $level, array $prereqLevels, bool $mastered = false): string
{
    if ($mastered) {
        return 'mastered';
    }
    foreach ($prereqLevels as $p) {
        if ($p < GROWTH_ADVANCE_P) {
            return 'later';
        }
    }
    return 'available';
}

// ── Вход в тему и подсказки (п. 5.0.8, 5.0.10) ──────────────────────────────

/**
 * «base» (есть база), если тема допускает старт с задачи, шанс по Эло ≥ 0.5
 * и (когда быстрая проверка была) верно хотя бы 2/3. Нет данных — «novice».
 */
function growthEntryMode(?float $pSuccess, ?int $probeCorrect = null, int $probeTotal = 3, bool $pfAllowed = true): string
{
    if (!$pfAllowed || $pSuccess === null || $pSuccess < GROWTH_ENTRY_BASE_P) {
        return 'novice';
    }
    if ($probeCorrect !== null && $probeTotal > 0 && $probeCorrect * 3 < $probeTotal * 2) {
        return 'novice';
    }
    return 'base';
}

/** Ступень лесенки подсказок по p(L) понятия. */
function growthHintStage(float $p): string
{
    if ($p < 0.4) return 'full_example';
    if ($p < GROWTH_ADVANCE_P) return 'faded_example';
    if ($p < GROWTH_MASTERED_P) return 'hints_on_request';
    return 'transfer_only';
}

/** Интервал (дни) для карточки ошибки на шаге 0–2; null — дальше ведёт FSRS. */
function growthErrorReviewDays(int $step): ?int
{
    return GROWTH_ERROR_REVIEW_DAYS[$step] ?? null;
}

// ── План недели (п. 5.4) ────────────────────────────────────────────────────

/** ценность = (1 − p) × важность × (1 + разблокирует × 0.2), штраф 0.3 за слабую предпосылку. */
function growthStepValue(float $level, float $importance, int $unlocks = 0, bool $weakPrereq = false): float
{
    $v = (1 - growthClamp01($level)) * $importance * (1 + max(0, $unlocks) * 0.2);
    return $weakPrereq ? $v * GROWTH_PREREQ_PENALTY : $v;
}

/**
 * Жадный план: сначала повторения (не меньше $reviewShare бюджета, если они есть),
 * затем один soft-skill шаг, затем лучшие по ценности на минуту.
 *
 * @param array $candidates [['key', 'value', 'minutes', 'layer'?, ...], ...]
 * @param array $reviews    [['key', 'minutes', ...], ...] в порядке срочности
 * @return array{steps: array, minutes_budget: int, minutes_used: int, review_minutes: int}
 */
function growthPlanWeek(array $candidates, array $reviews, int $budget, float $reviewShare = 0.2): array
{
    $steps = [];
    $used = 0;
    $reviewMinutes = 0;
    $quota = (int)ceil(max(0, $budget) * $reviewShare);

    foreach ($reviews as $r) {
        $m = max(1, (int)($r['minutes'] ?? 1));
        if ($reviewMinutes >= $quota || $used + $m > $budget) {
            break;
        }
        $steps[] = $r + ['kind' => 'review'];
        $used += $m;
        $reviewMinutes += $m;
    }

    $ratio = fn($c) => ($c['value'] ?? 0) / max(1, (int)($c['minutes'] ?? 1));
    $pool = array_values(array_filter($candidates, fn($c) => ($c['value'] ?? 0) > 0));
    usort($pool, fn($a, $b) => [$ratio($b), $b['value']] <=> [$ratio($a), $a['value']]);

    $take = function (int $i) use (&$pool, &$steps, &$used) {
        $c = $pool[$i];
        $steps[] = $c + ['kind' => 'new'];
        $used += max(1, (int)$c['minutes']);
        array_splice($pool, $i, 1);
    };

    foreach ($pool as $i => $c) {
        if (($c['layer'] ?? 'pro') === 'soft' && $used + max(1, (int)$c['minutes']) <= $budget) {
            $take($i);
            break;
        }
    }
    for ($i = 0; $i < count($pool);) {
        if ($used + max(1, (int)$pool[$i]['minutes']) <= $budget) {
            $take($i);
        } else {
            $i++;
        }
    }

    return [
        'steps'          => $steps,
        'minutes_budget' => $budget,
        'minutes_used'   => $used,
        'review_minutes' => $reviewMinutes,
    ];
}

function growthClamp01(float $x): float
{
    return max(0.0, min(1.0, $x));
}
