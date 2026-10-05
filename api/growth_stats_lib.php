<?php
/**
 * growth_stats_lib.php — ночная статистика и автоснятие без модели и без базы.
 *
 * После 30 ответов доля верных ≥ 0.95 или ≤ 0.15 снимает задание.
 * Отрицательная различающая способность снимает сразу.
 * На место снятого — не больше двух замен. Снятые ответы выпадают из пересчёта уровня.
 * Одна жалоба запускает перепроверку G3–G5; три жалобы или 5% скрывают сразу.
 */

require_once __DIR__ . '/growth_engine.php';
require_once __DIR__ . '/growth_quality_lib.php';

const GROWTH_STATS_MIN_N = 30;
const GROWTH_STATS_DISC_MIN_N = 10;
const GROWTH_STATS_EASY = 0.95;
const GROWTH_STATS_HARD = 0.15;
const GROWTH_STATS_DISC_RECHECK = 0.15;
const GROWTH_STATS_DISTRACTOR_MIN = 0.03;
const GROWTH_REPLACE_LIMIT = 2;

/** @param list<float|int> $xs @param list<float|int> $ys */
function growthPearson(array $xs, array $ys): ?float
{
    $n = count($xs);
    if ($n < 2 || $n !== count($ys)) {
        return null;
    }
    $meanX = array_sum($xs) / $n;
    $meanY = array_sum($ys) / $n;
    $num = 0.0;
    $dx = 0.0;
    $dy = 0.0;
    for ($i = 0; $i < $n; $i++) {
        $a = (float)$xs[$i] - $meanX;
        $b = (float)$ys[$i] - $meanY;
        $num += $a * $b;
        $dx += $a * $a;
        $dy += $b * $b;
    }
    if ($dx <= 1e-12 || $dy <= 1e-12) {
        return null;
    }
    return $num / sqrt($dx * $dy);
}

function growthMedianNumber(array $values): ?float
{
    $vals = array_values(array_map('floatval', $values));
    if (!$vals) {
        return null;
    }
    sort($vals, SORT_NUMERIC);
    $n = count($vals);
    $mid = intdiv($n, 2);
    if ($n % 2 === 1) {
        return $vals[$mid];
    }
    return ($vals[$mid - 1] + $vals[$mid]) / 2;
}

/**
 * @param list<array{score?:float|int,theta?:float,option_id?:string,seconds?:int|null,correct_option?:string}> $rows
 * @return array{n:int,p_correct:?float,discrimination:?float,distractor_share:array<string,float>,weak_distractors:list<string>,median_seconds:?float,fast_correct:bool}
 */
function growthItemStats(array $rows): array
{
    $n = count($rows);
    if ($n === 0) {
        return [
            'n' => 0,
            'p_correct' => null,
            'discrimination' => null,
            'distractor_share' => [],
            'weak_distractors' => [],
            'median_seconds' => null,
            'fast_correct' => false,
        ];
    }
    $scores = [];
    $thetas = [];
    $options = [];
    $seconds = [];
    $correctSeconds = [];
    $correctOption = null;
    foreach ($rows as $row) {
        $score = (float)($row['score'] ?? 0);
        $scores[] = $score;
        $thetas[] = (float)($row['theta'] ?? 0);
        $option = (string)($row['option_id'] ?? '');
        if ($option !== '') {
            $options[$option] = ($options[$option] ?? 0) + 1;
        }
        if (isset($row['correct_option'])) {
            $correctOption = (string)$row['correct_option'];
        }
        if (isset($row['seconds']) && $row['seconds'] !== null) {
            $seconds[] = (float)$row['seconds'];
            if ($score >= 1) {
                $correctSeconds[] = (float)$row['seconds'];
            }
        }
    }
    $share = [];
    foreach ($options as $id => $count) {
        $share[$id] = $count / $n;
    }
    $weak = [];
    if ($n >= GROWTH_STATS_MIN_N) {
        foreach ($share as $id => $part) {
            if ($correctOption !== null && $id === $correctOption) {
                continue;
            }
            if ($part + 1e-9 < GROWTH_STATS_DISTRACTOR_MIN) {
                $weak[] = $id;
            }
        }
    }
    $medianCorrect = growthMedianNumber($correctSeconds);
    $p = array_sum($scores) / $n;
    return [
        'n' => $n,
        'p_correct' => $p,
        'discrimination' => growthPearson($scores, $thetas),
        'distractor_share' => $share,
        'weak_distractors' => $weak,
        'median_seconds' => growthMedianNumber($seconds),
        'fast_correct' => $medianCorrect !== null && $medianCorrect <= 3 && count($correctSeconds) >= 10 && $p >= 0.9,
    ];
}

/**
 * @param array{n?:int,p_correct?:?float,discrimination?:?float,fast_correct?:bool} $stats
 * @return array{action:string,reason:string}
 */
function growthNightlyDecision(array $stats, string $status = 'live'): array
{
    $n = (int)($stats['n'] ?? 0);
    $p = $stats['p_correct'];
    $disc = $stats['discrimination'];
    if ($n >= GROWTH_STATS_DISC_MIN_N && $disc !== null && $disc < 0) {
        return ['action' => 'retire', 'reason' => 'negative_discrimination'];
    }
    if ($n >= GROWTH_STATS_MIN_N && $p !== null && ($p >= GROWTH_STATS_EASY || $p <= GROWTH_STATS_HARD)) {
        return ['action' => 'retire', 'reason' => $p >= GROWTH_STATS_EASY ? 'too_easy' : 'too_hard'];
    }
    if ($n >= GROWTH_STATS_MIN_N && $disc !== null && $disc < GROWTH_STATS_DISC_RECHECK) {
        return ['action' => 'recheck', 'reason' => 'weak_discrimination'];
    }
    if (!empty($stats['fast_correct'])) {
        return ['action' => 'recheck', 'reason' => 'fast_correct'];
    }
    if ($status === 'probation' && $n >= GROWTH_STATS_MIN_N) {
        return ['action' => 'live', 'reason' => 'probation_passed'];
    }
    return ['action' => 'keep', 'reason' => 'ok'];
}

function growthMayReplace(int $attempts): bool
{
    return $attempts < GROWTH_REPLACE_LIMIT;
}

/** @return array{ok:bool,attempts:int,reason:string} */
function growthNoteReplacement(int $attempts): array
{
    if (!growthMayReplace($attempts)) {
        return ['ok' => false, 'attempts' => $attempts, 'reason' => 'Лимит двух замен на место'];
    }
    return ['ok' => true, 'attempts' => $attempts + 1, 'reason' => ''];
}

/**
 * Пересчёт p(L) без снятых ответов.
 *
 * @param list<array{score?:float,weight?:float,retired?:bool}> $attempts
 */
function growthReplayMastery(array $attempts): float
{
    $p = GROWTH_BKT_DEFAULTS['p0'];
    foreach ($attempts as $attempt) {
        if (!empty($attempt['retired'])) {
            continue;
        }
        $p = growthBktUpdate(
            $p,
            (float)($attempt['score'] ?? 0),
            GROWTH_BKT_DEFAULTS,
            (float)($attempt['weight'] ?? 1)
        );
    }
    return $p;
}

/**
 * G3–G5. Любой провал подтверждает жалобу и скрывает задание.
 *
 * @param array{G3?:bool,G4?:bool,G5?:bool} $gates
 */
function growthReportRecheck(array $gates): string
{
    foreach (['G3', 'G4', 'G5'] as $gate) {
        if (empty($gates[$gate])) {
            return 'hide';
        }
    }
    return 'keep';
}

/**
 * @param array{G3?:bool,G4?:bool,G5?:bool}|null $gates null — перепроверка ещё не была
 */
function growthReportNext(int $distinctLearners, int $nAnswers, ?array $gates): string
{
    if (growthReportShouldHide('report', $distinctLearners, $nAnswers)) {
        return 'hide_now';
    }
    if ($distinctLearners < 1) {
        return 'open';
    }
    if ($gates === null) {
        return 'recheck';
    }
    return growthReportRecheck($gates) === 'hide' ? 'hide_confirmed' : 'keep';
}
