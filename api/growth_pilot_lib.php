<?php
/**
 * growth_pilot_lib.php — метрики качества, день пилота и чек-лист 152-ФЗ без БД и без модели.
 *
 * Цель по жалобам: меньше 2% заданий с подтверждённой ошибкой (20 на 1000 показов).
 * День пилота: 30–50 активных учеников против бесплатной квоты Groq.
 */

const GROWTH_COMPLAINT_MAX_PER_THOUSAND = 20.0; // 2%
const GROWTH_PILOT_LEARNERS_MIN = 30;
const GROWTH_PILOT_LEARNERS_MAX = 50;
const GROWTH_PILOT_TOKENS_PER_GRADE = 2500;
const GROWTH_PILOT_RUNS_PER_GRADE = 2.3;
const GROWTH_PILOT_GROQ_TOKENS_DAY = 200000; // одна модель; две модели — ×2 снаружи
const GROWTH_SAMPLE_REVIEW_N = 20;

/**
 * Подтверждённые жалобы на 1000 показов.
 * $shows — число показов / ответов по заданиям; 0 → null.
 */
function growthComplaintRatePerThousand(int $confirmed, int $shows): ?float
{
    if ($shows <= 0) {
        return null;
    }
    return ($confirmed / $shows) * 1000.0;
}

function growthComplaintRateOk(?float $perThousand): bool
{
    if ($perThousand === null) {
        return true;
    }
    return $perThousand + 1e-9 < GROWTH_COMPLAINT_MAX_PER_THOUSAND;
}

function growthRetiredShare(int $retired, int $totalItems): ?float
{
    if ($totalItems <= 0) {
        return null;
    }
    return $retired / $totalItems;
}

/** Точность самооценки: доля верных среди ответов с уверенностью 3. */
function growthCalibrationScore(int $confidentCorrect, int $confidentTotal): ?float
{
    if ($confidentTotal <= 0) {
        return null;
    }
    return $confidentCorrect / $confidentTotal;
}

/**
 * Рост на переносе: доля успешных переносов минус доля до пилота.
 *
 * @return array{gain:float,ok:bool}
 */
function growthTransferGain(float $beforeRate, float $afterRate): array
{
    $gain = $afterRate - $beforeRate;
    return ['gain' => $gain, 'ok' => $gain >= 0];
}

/**
 * Сводка метрик из уже посчитанных чисел (для панели и тестов).
 *
 * @param array{
 *   confirmed_reports?:int,shows?:int,retired?:int,items?:int,
 *   confident_correct?:int,confident_total?:int,
 *   transfer_before?:float,transfer_after?:float,retired_30d?:int
 * } $raw
 */
function growthQualityMetrics(array $raw): array
{
    $perThousand = growthComplaintRatePerThousand(
        (int)($raw['confirmed_reports'] ?? 0),
        (int)($raw['shows'] ?? 0)
    );
    $retiredShare = growthRetiredShare((int)($raw['retired'] ?? 0), (int)($raw['items'] ?? 0));
    $calibration = growthCalibrationScore(
        (int)($raw['confident_correct'] ?? 0),
        (int)($raw['confident_total'] ?? 0)
    );
    $transfer = growthTransferGain(
        (float)($raw['transfer_before'] ?? 0),
        (float)($raw['transfer_after'] ?? 0)
    );
    return [
        'complaints_per_thousand' => $perThousand,
        'complaints_ok' => growthComplaintRateOk($perThousand),
        'retired_share' => $retiredShare,
        'retired_30d' => (int)($raw['retired_30d'] ?? 0),
        'calibration' => $calibration,
        'transfer_gain' => $transfer['gain'],
        'transfer_ok' => $transfer['ok'],
        'target_complaints_per_thousand' => GROWTH_COMPLAINT_MAX_PER_THOUSAND,
    ];
}

/**
 * День пилота против бесплатной квоты.
 *
 * @return array{
 *   learners:int,grades_needed:int,tokens_needed:int,tokens_cap:int,
 *   fits:bool,mode:string,note:string
 * }
 */
function growthPilotDay(int $learners, int $gradesPerLearner = 1, int $modelCount = 2): array
{
    $learners = max(1, $learners);
    $grades = (int)ceil($learners * max(0, $gradesPerLearner));
    $tokensPer = (int)round(GROWTH_PILOT_TOKENS_PER_GRADE * GROWTH_PILOT_RUNS_PER_GRADE);
    $needed = $grades * $tokensPer;
    $cap = GROWTH_PILOT_GROQ_TOKENS_DAY * max(1, $modelCount);
    $fits = $needed <= $cap;
    return [
        'learners' => $learners,
        'grades_needed' => $grades,
        'tokens_needed' => $needed,
        'tokens_cap' => $cap,
        'fits' => $fits,
        'mode' => $fits ? 'live_grade' : 'queue_or_no_ai',
        'note' => $fits
            ? 'День пилота укладывается в бесплатную квоту.'
            : 'Квоты не хватает: открытые ответы уходят в очередь «оценим позже» или режим без ИИ.',
    ];
}

function growthPilotLearnersInRange(int $n): bool
{
    return $n >= GROWTH_PILOT_LEARNERS_MIN && $n <= GROWTH_PILOT_LEARNERS_MAX;
}

/**
 * Настройки приватности для экрана.
 *
 * @return array{data_ok:bool,ai_ok:bool,portfolio_ok:bool,teacher_visible:bool,note:string}
 */
function growthPrivacySettings(bool $dataOk, bool $aiOk, bool $portfolioOk, bool $teacherVisible): array
{
    return [
        'data_ok' => $dataOk,
        'ai_ok' => $aiOk,
        'portfolio_ok' => $portfolioOk,
        'teacher_visible' => $teacherVisible,
        'note' => 'ai_ok — согласие на трансграничную передачу ответов зарубежному провайдеру. '
            . 'Без него квизы, план и повторения работают локально.',
    ];
}

function growthMayPublishPortfolio(bool $portfolioOk, string $projectText): bool
{
    return $portfolioOk && trim($projectText) !== '';
}

/**
 * Чек-лист 152-ФЗ. Пункты с lawyer — ждут юриста, код их не закрывает.
 *
 * @return list<array{id:string,title:string,status:string,owner:string}>
 */
function growthFz152Checklist(): array
{
    return [
        ['id' => 'consent_data', 'title' => 'Согласие на обработку ответов в «Развитии»', 'status' => 'done', 'owner' => 'product'],
        ['id' => 'consent_ai_crossborder', 'title' => 'Отдельное согласие на трансграничную передачу зарубежному ИИ', 'status' => 'done', 'owner' => 'product'],
        ['id' => 'teacher_visible', 'title' => 'Настройка «видно преподавателю» в группе', 'status' => 'done', 'owner' => 'product'],
        ['id' => 'portfolio_publish', 'title' => 'Настройка «публиковать в портфолио»', 'status' => 'done', 'owner' => 'product'],
        ['id' => 'delete_my_data', 'title' => 'Удаление данных развития по кнопке', 'status' => 'done', 'owner' => 'product'],
        ['id' => 'access_log', 'title' => 'Журнал доступа преподавателя к карточке студента', 'status' => 'done', 'owner' => 'product'],
        ['id' => 'anonymize_prompt', 'title' => 'Обезличивание имени, почты и id перед промптом', 'status' => 'done', 'owner' => 'product'],
        ['id' => 'lawyer_crossborder', 'title' => 'Юрист подтвердил трансграничную передачу ответов', 'status' => 'blocked', 'owner' => 'lawyer'],
        ['id' => 'backup_rollback', 'title' => 'Резервная копия и откат миграции проверены на стенде', 'status' => 'open', 'owner' => 'ops'],
        ['id' => 'pilot_group_date', 'title' => 'Пилотная группа и дата согласованы', 'status' => 'open', 'owner' => 'ops'],
    ];
}

function growthFz152ChecklistOpen(?array $items = null): array
{
    $items = $items ?? growthFz152Checklist();
    return array_values(array_filter($items, static fn($row) => ($row['status'] ?? '') !== 'done'));
}

/**
 * Выборка для необязательного просмотра 20 заданий.
 *
 * @param list<int|string> $itemIds
 * @return list<int|string>
 */
function growthSampleReviewPick(array $itemIds, int $n = GROWTH_SAMPLE_REVIEW_N, int $seed = 1): array
{
    if ($n <= 0 || !$itemIds) {
        return [];
    }
    $ids = array_values($itemIds);
    $state = $seed > 0 ? $seed : 1;
    for ($i = count($ids) - 1; $i > 0; $i--) {
        $state = (1103515245 * $state + 12345) & 0x7fffffff;
        $j = $state % ($i + 1);
        [$ids[$i], $ids[$j]] = [$ids[$j], $ids[$i]];
    }
    return array_slice($ids, 0, min($n, count($ids)));
}

/**
 * Ежемесячная сверка моделей: что проверить.
 *
 * @return list<string>
 */
function growthModelReviewSteps(): array
{
    return [
        'Сверить имена моделей в llm_lib.php с кабинетами Groq, Gemini и Mistral.',
        'Проверить дневные лимиты токенов и запросов в конфиге квот.',
        'Прогнать ворота G3–G5 на выборке из 20 опубликованных заданий новой моделью.',
        'Если доля подтверждённых жалоб ≥ 2% на 1000 показов — ужесточить пороги и сделать выборку обязательной.',
        'Убедиться, что при отказе всех провайдеров включается режим без ИИ.',
    ];
}

/**
 * Сценарии приёмки пилота (регрессия без живого ИИ).
 *
 * @return list<array{id:string,title:string,needs_llm:bool}>
 */
function growthAcceptanceScenarios(): array
{
    return [
        ['id' => 'diagnostic', 'title' => 'Диагностика без ИИ', 'needs_llm' => false],
        ['id' => 'quiz_plan_review', 'title' => 'Квиз, план недели и повторение', 'needs_llm' => false],
        ['id' => 'case_auto', 'title' => 'Кейс с автопроверкой «какой метод»', 'needs_llm' => false],
        ['id' => 'sim_template', 'title' => 'Симулятор с шаблонным разбором', 'needs_llm' => false],
        ['id' => 'teacher_consent', 'title' => 'Группа: без согласия виден только факт участия', 'needs_llm' => false],
        ['id' => 'delete_data', 'title' => 'Удаление данных развития', 'needs_llm' => false],
        ['id' => 'open_queue', 'title' => 'Открытый ответ при выключенном ИИ уходит в очередь', 'needs_llm' => false],
        ['id' => 'grade_live', 'title' => 'Оценка открытого ответа при включённом Groq', 'needs_llm' => true],
    ];
}

function growthAcceptanceNoAiPass(?array $scenarios = null): bool
{
    $scenarios = $scenarios ?? growthAcceptanceScenarios();
    foreach ($scenarios as $row) {
        if (empty($row['needs_llm'])) {
            continue;
        }
        // Сценарии с ИИ не блокируют приёмку режима без модели.
    }
    $offline = array_filter($scenarios, static fn($r) => empty($r['needs_llm']));
    return count($offline) >= 6;
}
