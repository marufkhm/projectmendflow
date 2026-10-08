<?php
/**
 * growth_grade_lib.php — протокол оценки по рубрике без вызова модели.
 *
 * Уверенность — согласие прогонов, не самоотчёт модели.
 * Два прогона, третий только если они разошлись.
 * Цитата обязана быть точной подстрокой ответа, иначе критерий не считается.
 * agreement ниже 0.67 или разброс больше одного уровня — очередь человеку,
 * вес 0, уровень не двигается. Иначе вес 0.5 × agreement (всегда меньше 1).
 * Вес 0.25 — только у второй модели, и только если её согласие само высокое.
 */

require_once __DIR__ . '/growth_learn_lib.php';

const GROWTH_GRADE_AGREEMENT_MIN = 0.67;

function growthAnonymizeText(string $text, array $secrets): string
{
    $out = preg_replace(
        '/[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/iu',
        '[скрыто]',
        $text
    ) ?? $text;
    foreach ($secrets as $secret) {
        $secret = trim((string)$secret);
        if ($secret === '' || mb_strlen($secret) < 2) {
            continue;
        }
        if (preg_match('/^\d+$/', $secret)) {
            $out = preg_replace('/(?<!\d)' . preg_quote($secret, '/') . '(?!\d)/u', '[скрыто]', $out) ?? $out;
            continue;
        }
        $out = str_ireplace($secret, '[скрыто]', $out);
    }
    return $out;
}

function growthQuoteExact(string $quote, string $answer): bool
{
    $quote = trim($quote);
    if ($quote === '') {
        return false;
    }
    return str_contains($answer, $quote);
}

/** @param list<int|float> $nums */
function growthMedian(array $nums): float
{
    $vals = array_values($nums);
    sort($vals, SORT_NUMERIC);
    $n = count($vals);
    if ($n === 0) {
        return 0.0;
    }
    $mid = intdiv($n, 2);
    if ($n % 2 === 1) {
        return (float)$vals[$mid];
    }
    return ((float)$vals[$mid - 1] + (float)$vals[$mid]) / 2;
}

/**
 * @param list<list<array<string,mixed>>> $runs
 * @return array<string,array<int,int>>
 */
function growthGradeLevelsByCriterion(array $runs): array
{
    $by = [];
    foreach ($runs as $i => $run) {
        if (!is_array($run)) {
            continue;
        }
        foreach ($run as $row) {
            if (!is_array($row)) {
                continue;
            }
            $name = trim((string)($row['criterion'] ?? ''));
            if ($name === '') {
                continue;
            }
            $by[$name][$i] = (int)($row['level'] ?? 0);
        }
    }
    return $by;
}

/** Прогоны разошлись, если уровень критерия не один и тот же во всех прогонах. */
function growthRunsDisagree(array $runs): bool
{
    $n = count($runs);
    if ($n < 2) {
        return false;
    }
    foreach (growthGradeLevelsByCriterion($runs) as $levels) {
        if (count($levels) < $n || count(array_unique($levels)) > 1) {
            return true;
        }
    }
    return false;
}

/** Сколько прогонов нужно: два, третий только при расхождении. */
function growthGradeRunsNeeded(array $runs): int
{
    $n = count($runs);
    if ($n < 2) {
        return 2;
    }
    if ($n === 2 && growthRunsDisagree($runs)) {
        return 3;
    }
    return $n;
}

function growthGradeIsLow(float $agreement, int $spread, int $counted): bool
{
    if ($counted < 1) {
        return true;
    }
    if ($agreement + 1e-9 < GROWTH_GRADE_AGREEMENT_MIN) {
        return true;
    }
    return $spread > 1;
}

/** 0.25 только когда второй прогон сам уверен. Иначе 0 — работа остаётся в очереди. */
function growthEscalatedWeight(float $agreement, int $spread, int $counted): float
{
    if (growthGradeIsLow($agreement, $spread, $counted)) {
        return 0.0;
    }
    return 0.25;
}

/**
 * @param list<list<array<string,mixed>>> $runs
 * @return array{agreement:float,spread:int,counted:int,score:?float,criteria:list<array>}
 */
function growthMergeGradeRuns(array $runs, string $answer): array
{
    $nRuns = count($runs);
    $bag = [];
    foreach ($runs as $run) {
        if (!is_array($run)) {
            continue;
        }
        foreach ($run as $row) {
            if (!is_array($row)) {
                continue;
            }
            $name = trim((string)($row['criterion'] ?? ''));
            if ($name === '') {
                continue;
            }
            $bag[$name][] = [
                'level' => (int)($row['level'] ?? 0),
                'quote' => trim((string)($row['evidence_quote'] ?? '')),
                'advice' => trim((string)($row['advice'] ?? '')),
            ];
        }
    }

    $criteria = [];
    $matched = 0;
    $counted = 0;
    $spread = 0;
    $scores = [];
    foreach ($bag as $name => $rows) {
        if (count($rows) < $nRuns) {
            continue;
        }
        $quotesOk = true;
        $levels = [];
        foreach ($rows as $row) {
            if (!growthQuoteExact($row['quote'], $answer)) {
                $quotesOk = false;
            }
            $levels[] = $row['level'];
        }
        if (!$quotesOk) {
            continue;
        }
        $counted++;
        $rowSpread = max($levels) - min($levels);
        if ($rowSpread > $spread) {
            $spread = $rowSpread;
        }
        $same = count(array_unique($levels)) === 1;
        if ($same) {
            $matched++;
        }
        $median = growthMedian($levels);
        $scores[] = max(0.0, min(3.0, $median)) / 3;
        $criteria[] = [
            'criterion' => $name,
            'level' => (int)round($median),
            'evidence_quote' => $rows[0]['quote'],
            'advice' => $rows[0]['advice'],
            'spread' => $rowSpread,
            'agreed' => $same,
        ];
    }

    return [
        'agreement' => $counted > 0 ? $matched / $counted : 0.0,
        'spread' => $spread,
        'counted' => $counted,
        'score' => $scores ? array_sum($scores) / count($scores) : null,
        'criteria' => $criteria,
    ];
}

/**
 * @param list<list<array<string,mixed>>> $runs
 * @return array{queue:bool,move_mastery:bool,weight:float,agreement:float,spread:int,score:?float,criteria:list<array>,reason:string,grade_source?:string}
 */
function growthDecideGrade(array $runs, string $answer, bool $escalated = false): array
{
    $merged = growthMergeGradeRuns($runs, $answer);
    $low = growthGradeIsLow($merged['agreement'], $merged['spread'], $merged['counted']);
    if ($low) {
        return [
            'queue' => true,
            'move_mastery' => false,
            'weight' => 0.0,
            'agreement' => $merged['agreement'],
            'spread' => $merged['spread'],
            'score' => null,
            'criteria' => $merged['criteria'],
            'reason' => 'low_confidence',
        ];
    }
    $weight = $escalated
        ? growthEscalatedWeight($merged['agreement'], $merged['spread'], $merged['counted'])
        : growthAttemptWeight('case', 0, 'llm', $merged['agreement'], 'live');
    return [
        'queue' => false,
        'move_mastery' => $weight > 0,
        'weight' => $weight,
        'agreement' => $merged['agreement'],
        'spread' => $merged['spread'],
        'score' => $merged['score'],
        'criteria' => $merged['criteria'],
        'grade_source' => 'llm',
        'reason' => $escalated ? 'second_model' : 'agreement',
    ];
}

/**
 * Низкая уверенность не вызывает обновление уровня: p остаётся прежней.
 *
 * @param array{p?:float,theta?:float,n?:int} $mastery
 * @param array<string,mixed> $item
 * @param array<string,mixed> $decision
 */
function growthMasteryAfterGrade(array $mastery, array $item, array $decision, string $phase = 'case'): array
{
    $p = (float)($mastery['p'] ?? GROWTH_BKT_DEFAULTS['p0']);
    if (empty($decision['move_mastery']) || $decision['score'] === null) {
        return [
            'p' => $p,
            'n' => (int)($mastery['n'] ?? 0),
            'weight' => 0.0,
            'counted' => false,
            'queued' => true,
        ];
    }
    $applied = growthApplyAnswer(
        $mastery,
        $item,
        (float)$decision['score'],
        $phase,
        2,
        0,
        'llm',
        (float)$decision['agreement']
    );
    $applied['queued'] = false;
    return $applied;
}

/**
 * @param array<string,mixed> $rubric
 * @param list<string> $secrets
 * @return array{messages:list<array{role:string,content:string}>,anonymized:string}
 */
function growthGradeMessages(string $answer, array $rubric, array $secrets): array
{
    $clean = growthAnonymizeText($answer, $secrets);
    $system = 'Оцени ответ ученика по рубрике. Верни JSON с ключом criteria: массив объектов {criterion, level, evidence_quote, advice}. '
        . 'level — целое 0, 1, 2 или 3. evidence_quote — точная подстрока ответа, не пересказ. '
        . 'Не упоминай имя, почту и идентификатор. Длина ответа не критерий.';
    $user = "Рубрика:\n" . json_encode($rubric, JSON_UNESCAPED_UNICODE)
        . "\nОтвет:\n" . $clean;
    return [
        'messages' => [
            ['role' => 'system', 'content' => $system],
            ['role' => 'user', 'content' => $user],
        ],
        'anonymized' => $clean,
    ];
}

/** Модели ученика: только Groq и его запасная модель. Gemini, OpenRouter и Mistral сюда не входят. */
function growthLearnerModelOrder(): array
{
    if (!defined('LLM_PROVIDERS')) {
        require_once __DIR__ . '/llm_lib.php';
    }
    $groq = LLM_PROVIDERS['groq'];
    return [(string)$groq['model'], (string)$groq['fallback_model']];
}

/** @return list<string> */
function growthLearnerProviderNames(): array
{
    return ['groq'];
}

function growthHintsLeft(int $used, int $limit): int
{
    return max(0, $limit - max(0, $used));
}

/**
 * Днём 70% дневного лимита закреплено за учениками: контент берёт только остаток.
 * Ночью (вне 08:00–22:00 UTC) контент может брать остаток всего лимита.
 */
function growthContentMaySpend(int $hourUtc, int $learnerUsed, int $contentUsed, int $dailyLimit): bool
{
    if ($dailyLimit <= 0 || $learnerUsed + $contentUsed >= $dailyLimit) {
        return false;
    }
    $hour = (($hourUtc % 24) + 24) % 24;
    if ($hour >= 8 && $hour < 22) {
        $contentCap = $dailyLimit - (int)floor($dailyLimit * 0.7);
        return $contentUsed < $contentCap;
    }
    return true;
}

/**
 * Ответ наставника показывается только с цитатой или ссылкой из каталога.
 * Пустой каталог — ничего не выдумываем. Текст модели без опоры отбрасывается,
 * вместо него остаётся локальный вопрос по фрагменту.
 *
 * @param list<array{excerpt?:string,url?:string,source_url?:string}> $fragments
 * @return array{show:bool,answer:string,message:string,model_rejected:bool,source_url:string}
 */
function growthCoachGuard(string $reply, array $fragments): bool
{
    foreach ($fragments as $frag) {
        if (!is_array($frag)) {
            continue;
        }
        $excerpt = trim((string)($frag['excerpt'] ?? ''));
        $url = trim((string)($frag['url'] ?? $frag['source_url'] ?? ''));
        if ($excerpt !== '' && str_contains($reply, $excerpt)) {
            return true;
        }
        if ($url !== '' && str_contains($reply, $url)) {
            return true;
        }
    }
    return false;
}

function growthCoachReply(array $fragments, ?string $modelText = null): array
{
    if (!$fragments) {
        return [
            'show' => false,
            'answer' => '',
            'message' => 'Курс не будет выдуман: в каталоге платформы нет фрагмента, на который можно опереться.',
            'model_rejected' => false,
            'source_url' => '',
        ];
    }
    $rejected = false;
    $modelText = $modelText !== null ? trim($modelText) : null;
    if ($modelText !== null && $modelText !== '') {
        $quoted = growthCoachGuard($modelText, $fragments);
        $asks = str_contains($modelText, '?');
        if (!$quoted || !$asks) {
            $rejected = true;
            $modelText = null;
        }
    }
    if ($modelText !== null && $modelText !== '') {
        $url = trim((string)($fragments[0]['url'] ?? $fragments[0]['source_url'] ?? ''));
        return [
            'show' => true,
            'answer' => $modelText,
            'message' => '',
            'model_rejected' => false,
            'source_url' => $url,
        ];
    }
    $frag = $fragments[0];
    $excerpt = trim((string)($frag['excerpt'] ?? ''));
    $url = trim((string)($frag['url'] ?? $frag['source_url'] ?? ''));
    $question = 'Какой один шаг из этого фрагмента вы проверите на своём продукте до того, как менять экран?';
    $answer = 'Подсказка из каталога: «' . $excerpt . '».'
        . ($url !== '' ? ' ' . $url : '')
        . ' ' . $question;
    return [
        'show' => true,
        'answer' => $answer,
        'message' => '',
        'model_rejected' => $rejected,
        'source_url' => $url,
    ];
}

/**
 * Квиз с вариантами уходит в автопроверку. Открытый ответ без готовых прогонов
 * или без ИИ встаёт в очередь и уровень не двигает.
 *
 * @param list<list<array<string,mixed>>>|null $runs
 */
function growthTaskRoute(bool $autoGradable, bool $aiReady, ?array $runs, string $answer, bool $escalated = false): array
{
    if ($autoGradable) {
        return ['mode' => 'auto', 'move_mastery' => true, 'queue' => false, 'weight' => 1.0];
    }
    if (!$aiReady || !is_array($runs) || count($runs) < 2) {
        return [
            'mode' => 'defer',
            'queue' => true,
            'move_mastery' => false,
            'weight' => 0.0,
            'score' => null,
            'agreement' => 0.0,
            'criteria' => [],
            'message' => 'Оценим позже. Уровень не изменился.',
        ];
    }
    $decision = growthDecideGrade($runs, $answer, $escalated);
    $decision['mode'] = !empty($decision['queue']) ? 'queue' : 'grade';
    $decision['message'] = !empty($decision['queue'])
        ? 'Оценим позже: прогоны разошлись, уровень не изменился.'
        : '';
    return $decision;
}
