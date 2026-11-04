<?php
/**
 * growth_engine.php — движок «Развития»: чистые функции без БД и HTTP.
 * Формулы и пороги — docs/assistant-research.md, п. 5.0.8–5.0.10 и 5.4.
 * Тесты: php tests/growth_engine_test.php
 */

/** α из growthSimulateDiagnostic(): на 80 учениках минимум RMSE у 0.6 и длины 12. */
const GROWTH_ELO_ALPHA = 0.6;
const GROWTH_ELO_BETA = 0.05;

const GROWTH_BKT_DEFAULTS = ['p0' => 0.3, 'pT' => 0.1, 'pG' => 0.2, 'pS' => 0.1];

const GROWTH_ADVANCE_P = 0.7;
const GROWTH_MASTERED_P = 0.95;
const GROWTH_DEFAULT_TEST_THRESHOLD = 0.8;
const GROWTH_ENTRY_BASE_P = 0.5;
const GROWTH_PREREQ_PENALTY = 0.3;
const GROWTH_ERROR_REVIEW_DAYS = [1, 7, 30];
const GROWTH_PROBATION_WEIGHT = 0.5;
/** Длина диагностики — итог той же симуляции, что и α. */
const GROWTH_DIAGNOSTIC_LENGTH = 12;
const GROWTH_FSRS_DECAY = -0.5;
const GROWTH_FSRS_FACTOR = 19 / 81;
const GROWTH_FSRS_REQUEST_R = 0.9;
/** Стартовые веса FSRS-4.5 (17 параметров). Сверка — tests/growth_engine_test.php. */
const GROWTH_FSRS_W = [
    0.4, 0.6, 2.4, 5.8, 4.93, 0.94, 0.86, 0.01, 1.49, 0.14, 0.94,
    2.18, 0.05, 0.34, 1.26, 0.29, 2.61,
];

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

/** K убывает с числом попыток: α / (1 + β·n). $alpha — для симуляции, иначе константа. */
function growthEloK(int $n, ?float $alpha = null): float
{
    $alpha = $alpha ?? GROWTH_ELO_ALPHA;
    return $alpha / (1.0 + GROWTH_ELO_BETA * max(0, $n));
}

/**
 * Сдвиг θ ученика и d задания на K · (результат − P(успех)), с весом ответа.
 *
 * @param float $result 0..1 (доля баллов)
 * @return array{theta: float, difficulty: float, expected: float}
 */
function growthEloUpdate(float $theta, float $difficulty, float $result, int $userAttempts, int $itemAnswers, float $weight = 1.0, ?float $alpha = null): array
{
    $result = growthClamp01($result);
    $weight = growthClamp01($weight);
    $expected = growthEloExpected($theta, $difficulty);
    $delta = $result - $expected;
    return [
        'theta'      => $theta + $weight * growthEloK($userAttempts, $alpha) * $delta,
        'difficulty' => $difficulty - $weight * growthEloK($itemAnswers, $alpha) * $delta,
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

// ── Подбор задания ──────────────────────────────────────────────────────────

/**
 * Задание, у которого P(успех) ближе всего к 0.7.
 * Скрытые и снятые не берутся. При равенстве — меньшая сложность, затем меньший id.
 *
 * @param list<array{id?:int|string,difficulty?:float,difficulty_elo?:float,status?:string}> $items
 */
function growthPickItem(float $theta, array $items, float $target = GROWTH_ADVANCE_P): ?array
{
    $best = null;
    $bestDist = INF;
    foreach ($items as $item) {
        $status = (string)($item['status'] ?? 'live');
        if ($status !== 'live' && $status !== 'probation') {
            continue;
        }
        $d = (float)($item['difficulty'] ?? $item['difficulty_elo'] ?? 0);
        $dist = abs(growthEloExpected($theta, $d) - $target);
        $id = $item['id'] ?? 0;
        $bestD = $best === null ? INF : (float)($best['difficulty'] ?? $best['difficulty_elo'] ?? 0);
        $better = $best === null
            || $dist + 1e-9 < $bestDist
            || (abs($dist - $bestDist) <= 1e-9 && ($d < $bestD || ($d === $bestD && $id < ($best['id'] ?? 0))));
        if ($better) {
            $best = $item;
            $bestDist = $dist;
        }
    }
    return $best;
}

// ── Повторный провал теста (У4) и момент разбора (У6) ───────────────────────

/**
 * После провала мини-теста.
 * 1-й — повтор слабых понятий; 2-й — смена подачи или предпосылка;
 * 3-й — «застрял» и пауза; 10 попыток на понятие — длинная пауза и повторения от автопилота.
 *
 * @return array{next_action:string,status:string,postpone_days:int}
 */
function growthAfterTestFail(int $nTry, bool $weakPrereq, int $conceptAttempts = 0): array
{
    if ($conceptAttempts >= 10) {
        return ['next_action' => 'remediate', 'status' => 'stuck', 'postpone_days' => 3];
    }
    if ($nTry >= 3) {
        return ['next_action' => 'postpone', 'status' => 'stuck', 'postpone_days' => 2];
    }
    if ($nTry === 2 && $weakPrereq) {
        return ['next_action' => 'prereq', 'status' => 'active', 'postpone_days' => 0];
    }
    return ['next_action' => 'relesson', 'status' => 'active', 'postpone_days' => 0];
}

/** Новичку и на связной теме — сразу; подготовленному на лёгкой — после всего теста. */
function growthFeedbackMode(string $entryMode, string $interactivity = 'low'): string
{
    if ($entryMode !== 'base' || $interactivity === 'high') {
        return 'immediate';
    }
    return 'end';
}

/**
 * Полоса из 7 шагов. Повторение в базе не отдельный шаг темы:
 * перед итогом оно текущее, а при «освоен» закрыто вместе с остальными.
 *
 * @return list<array{id:string,state:string}>
 */
function growthTopicStepBar(string $step, bool $mastered = false): array
{
    $order = ['entry', 'lesson', 'test', 'cases', 'sim', 'review', 'done'];
    $current = in_array($step, ['entry', 'lesson', 'test', 'cases', 'sim', 'done'], true) ? $step : 'entry';
    $idx = array_search($current === 'done' ? 'review' : $current, $order, true);
    if ($mastered) {
        $idx = count($order);
    }
    $out = [];
    foreach ($order as $i => $id) {
        if ($i < $idx) {
            $state = 'done';
        } elseif ($i === $idx) {
            $state = 'current';
        } else {
            $state = 'todo';
        }
        $out[] = ['id' => $id, 'state' => $state];
    }
    return $out;
}

/**
 * Открытое объяснение уровня (п. 5.3 и 5.4).
 * Калибровка в число уровня не входит, уверенная ошибка только называется.
 */
function growthExplainLevel(float $p, int $correct, int $total, int $confidentWrong = 0, ?int $daysSinceReview = null): string
{
    $pct = (int)round(growthClamp01($p) * 100);
    if ($total <= 0) {
        return 'Уровень ' . $pct . '% — это стартовая оценка, ответов по понятию ещё не было.';
    }
    $text = 'Уровень ' . $pct . '%, потому что верно ' . $correct . ' из ' . $total;
    if ($confidentWrong === 1) {
        $text .= ', одна ошибка уверенная';
    } elseif ($confidentWrong > 1) {
        $text .= ', уверенных ошибок: ' . $confidentWrong;
    }
    if ($daysSinceReview === null) {
        $text .= ', повторений ещё не было';
    } elseif ($daysSinceReview <= 0) {
        $text .= ', повторение было сегодня';
    } else {
        $text .= ', последнее повторение ' . $daysSinceReview . ' дн. назад';
    }
    return $text . '.';
}

// ── FSRS ────────────────────────────────────────────────────────────────────

/** R(t, S) = (1 + FACTOR · t / S) ^ DECAY. При t = 0 память равна 1. */
function growthFsrsRetrievability(float $elapsedDays, float $stability): float
{
    if ($stability <= 0) {
        return 0.0;
    }
    if ($elapsedDays <= 0) {
        return 1.0;
    }
    return (1 + GROWTH_FSRS_FACTOR * $elapsedDays / $stability) ** GROWTH_FSRS_DECAY;
}

/** Дней до падения R до 0.9. При цели 0.9 интервал равен стабильности. */
function growthFsrsIntervalDays(float $stability, float $requestRetention = GROWTH_FSRS_REQUEST_R): float
{
    if ($stability <= 0) {
        return 1.0;
    }
    $requestRetention = min(0.99, max(0.5, $requestRetention));
    return ($stability / GROWTH_FSRS_FACTOR) * ($requestRetention ** (1 / GROWTH_FSRS_DECAY) - 1);
}

function growthFsrsInitStability(int $rating): float
{
    $rating = max(1, min(4, $rating));
    return (float)GROWTH_FSRS_W[$rating - 1];
}

function growthFsrsInitDifficulty(int $rating): float
{
    $w = GROWTH_FSRS_W;
    $rating = max(1, min(4, $rating));
    $d = $w[4] - exp($w[5] * ($rating - 1)) + 1;
    return max(1.0, min(10.0, $d));
}

function growthFsrsNextDifficulty(float $difficulty, int $rating): float
{
    $w = GROWTH_FSRS_W;
    $rating = max(1, min(4, $rating));
    $next = $difficulty - $w[6] * ($rating - 3);
    $d = $w[7] * growthFsrsInitDifficulty(4) + (1 - $w[7]) * $next;
    return max(1.0, min(10.0, $d));
}

function growthFsrsNextStability(float $difficulty, float $stability, float $retrievability, int $rating): float
{
    $w = GROWTH_FSRS_W;
    $rating = max(1, min(4, $rating));
    $retrievability = growthClamp01($retrievability);
    $stability = max(0.1, $stability);
    $difficulty = max(1.0, min(10.0, $difficulty));
    if ($rating === 1) {
        return $w[11] * ($difficulty ** -$w[12]) * (($stability + 1) ** $w[13] - 1) * exp((1 - $retrievability) * $w[14]);
    }
    $hard = $rating === 2 ? $w[15] : 1.0;
    $easy = $rating === 4 ? $w[16] : 1.0;
    return $stability * (1 + exp($w[8]) * (11 - $difficulty) * ($stability ** -$w[9]) * (exp((1 - $retrievability) * $w[10]) - 1) * $hard * $easy);
}

/** Забывание уровня: p_eff = p_prior + (p − p_prior) · R(Δt). */
function growthEffectiveMastery(float $p, float $pPrior, float $elapsedDays, float $stability): float
{
    $r = growthFsrsRetrievability($elapsedDays, $stability);
    return $pPrior + ($p - $pPrior) * $r;
}

/**
 * Следующее повторение.
 * Ошибка (rating 1) всегда на 1 день, шаг лесенки сбрасывается.
 * Карточка ошибки: шаги 0–2 дают 1 / 7 / 30 дней, дальше интервал берёт FSRS.
 * Материал без ошибок с первого раза идёт по FSRS.
 *
 * @param array{source?:string,step?:int,stability?:?float,difficulty?:?float} $card
 * @return array{due_days:int,step:int,source:string,stability:float,difficulty:float}
 */
function growthScheduleReview(array $card, int $rating, float $elapsedDays = 0): array
{
    $rating = max(1, min(4, $rating));
    $source = ($card['source'] ?? 'regular') === 'error' ? 'error' : 'regular';
    $step = max(0, (int)($card['step'] ?? 0));
    $stability = isset($card['stability']) && $card['stability'] !== null ? (float)$card['stability'] : growthFsrsInitStability($rating);
    $difficulty = isset($card['difficulty']) && $card['difficulty'] !== null ? (float)$card['difficulty'] : growthFsrsInitDifficulty($rating);
    $r = growthFsrsRetrievability(max(0, $elapsedDays), $stability);
    $stability = growthFsrsNextStability($difficulty, $stability, $r, $rating);
    $difficulty = growthFsrsNextDifficulty($difficulty, $rating);

    if ($rating === 1) {
        return [
            'due_days' => 1,
            'step' => 0,
            'source' => 'error',
            'stability' => $stability,
            'difficulty' => $difficulty,
        ];
    }
    if ($source === 'error' && $step < 3) {
        $days = GROWTH_ERROR_REVIEW_DAYS[$step] ?? 1;
        return [
            'due_days' => $days,
            'step' => $step + 1,
            'source' => 'error',
            'stability' => $stability,
            'difficulty' => $difficulty,
        ];
    }
    return [
        'due_days' => max(1, (int)round(growthFsrsIntervalDays($stability))),
        'step' => max(3, $step + 1),
        'source' => $source,
        'stability' => $stability,
        'difficulty' => $difficulty,
    ];
}

/**
 * В одной сессии не больше двух карточек подряд из одной темы,
 * если в очереди есть другая тема.
 *
 * @param list<array{topic_id?:int|string}> $cards
 * @return list<array>
 */
function growthInterleaveReviews(array $cards): array
{
    $pending = array_values($cards);
    $out = [];
    $streakTopic = null;
    $streak = 0;
    while ($pending) {
        $pick = 0;
        if ($streak >= 2) {
            foreach ($pending as $i => $card) {
                $topic = $card['topic_id'] ?? null;
                if ($topic !== $streakTopic) {
                    $pick = $i;
                    break;
                }
            }
        }
        $card = $pending[$pick];
        array_splice($pending, $pick, 1);
        $topic = $card['topic_id'] ?? null;
        if ($topic === $streakTopic) {
            $streak++;
        } else {
            $streakTopic = $topic;
            $streak = 1;
        }
        $out[] = $card;
    }
    return $out;
}

function growthLcg(int &$state): float
{
    $state = (1103515245 * $state + 12345) & 0x7fffffff;
    return $state / 2147483647;
}

/**
 * Симуляция 1PL (логистическая модель catsim.irt при a = 1, c = 0)
 * на синтетических учениках. Выбирает α Эло и длину диагностики по RMSE.
 *
 * @return array{chosen:array{alpha:float,length:int,rmse:float},rows:list<array>,convergence:list<float>}
 */
function growthSimulateDiagnostic(int $learners = 80, int $seed = 20261001): array
{
    $alphas = [0.4, 0.6, 0.8, 1.0];
    $lengths = [8, 10, 12];
    $bank = [];
    for ($i = -8; $i <= 8; $i++) {
        $bank[] = ['id' => $i + 8, 'difficulty' => $i * 0.25, 'status' => 'live'];
    }
    $rows = [];
    $best = null;
    foreach ($alphas as $alpha) {
        foreach ($lengths as $len) {
            $state = $seed;
            $sse = 0.0;
            for ($n = 0; $n < $learners; $n++) {
                $u1 = max(1e-9, growthLcg($state));
                $u2 = growthLcg($state);
                $true = sqrt(-2 * log($u1)) * cos(2 * M_PI * $u2);
                $true = max(-2.5, min(2.5, $true));
                $theta = 0.0;
                for ($q = 0; $q < $len; $q++) {
                    $item = growthPickItem($theta, $bank);
                    $p = growthEloExpected($true, (float)$item['difficulty']);
                    $correct = growthLcg($state) < $p ? 1.0 : 0.0;
                    $theta = growthEloUpdate($theta, (float)$item['difficulty'], $correct, $q, 0, 1.0, $alpha)['theta'];
                }
                $sse += ($theta - $true) ** 2;
            }
            $rmse = sqrt($sse / $learners);
            $row = ['alpha' => $alpha, 'length' => $len, 'rmse' => $rmse];
            $rows[] = $row;
            $take = $best === null || $rmse + 1e-9 < $best['rmse']
                || (abs($rmse - $best['rmse']) <= 0.005 && ($len < $best['length'] || ($len === $best['length'] && $alpha < $best['alpha'])));
            if ($take) {
                $best = $row;
            }
        }
    }

    $state = $seed;
    $curve = array_fill(0, $best['length'], 0.0);
    for ($n = 0; $n < $learners; $n++) {
        $u1 = max(1e-9, growthLcg($state));
        $u2 = growthLcg($state);
        $true = max(-2.5, min(2.5, sqrt(-2 * log($u1)) * cos(2 * M_PI * $u2)));
        $theta = 0.0;
        for ($q = 0; $q < $best['length']; $q++) {
            $item = growthPickItem($theta, $bank);
            $p = growthEloExpected($true, (float)$item['difficulty']);
            $correct = growthLcg($state) < $p ? 1.0 : 0.0;
            $theta = growthEloUpdate($theta, (float)$item['difficulty'], $correct, $q, 0, 1.0, $best['alpha'])['theta'];
            $curve[$q] += abs($theta - $true);
        }
    }
    foreach ($curve as $i => $sum) {
        $curve[$i] = $sum / $learners;
    }
    return ['chosen' => $best, 'rows' => $rows, 'convergence' => $curve];
}
