<?php
/**
 * Оценка по рубрике и наставник по каталогу. Без LLM и без MariaDB.
 * Запуск: php tests/growth_grade_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/growth_grade_lib.php';

$passed = 0;
$failed = 0;

function check(string $name, bool $cond, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  ok   {$name}\n";
        return;
    }
    $failed++;
    echo "  FAIL {$name}" . ($detail !== '' ? " — {$detail}" : '') . "\n";
}

$answer = 'Сначала прототип на пяти человеках, и только потом разработка экрана.';
$agree = [
    [
        ['criterion' => 'шаг', 'level' => 2, 'evidence_quote' => 'Сначала прототип', 'advice' => 'Назовите, что именно смотрели.'],
        ['criterion' => 'проверка', 'level' => 3, 'evidence_quote' => 'на пяти человеках', 'advice' => ''],
    ],
    [
        ['criterion' => 'шаг', 'level' => 2, 'evidence_quote' => 'Сначала прототип', 'advice' => ''],
        ['criterion' => 'проверка', 'level' => 3, 'evidence_quote' => 'на пяти человеках', 'advice' => ''],
    ],
];

check('два согласных прогона не просят третий', growthGradeRunsNeeded($agree) === 2);
$decision = growthDecideGrade($agree, $answer);
check('высокое согласие не в очереди', empty($decision['queue']) && !empty($decision['move_mastery']));
check('вес меньше 1', $decision['weight'] < 1 && $decision['weight'] > 0, (string)$decision['weight']);
check('вес равен 0.5 × agreement', abs($decision['weight'] - 0.5 * $decision['agreement']) < 1e-9, (string)$decision['weight']);

$mastery = ['p' => 0.3, 'theta' => 0.0, 'n' => 0];
$item = ['difficulty' => 0.0, 'status' => 'live', 'n_answers' => 0];
$applied = growthMasteryAfterGrade($mastery, $item, $decision, 'case');
check('уровень сдвинулся', $applied['p'] > 0.3, (string)$applied['p']);
check('вес шага меньше 1', $applied['weight'] < 1 && $applied['counted']);

$split = $agree;
$split[1][0]['level'] = 0;
$split[1][1]['level'] = 1;
check('расхождение просит третий прогон', growthRunsDisagree($split) && growthGradeRunsNeeded($split) === 3);
$low = growthDecideGrade($split, $answer);
check('низкое согласие в очереди', !empty($low['queue']) && empty($low['move_mastery']) && $low['weight'] == 0.0);
$stayed = growthMasteryAfterGrade($mastery, $item, $low, 'case');
check('низкая уверенность не двигает уровень', abs($stayed['p'] - 0.3) < 1e-9 && !empty($stayed['queued']));

$badQuote = $agree;
$badQuote[0][1]['evidence_quote'] = 'этой фразы в ответе нет';
$badQuote[1][1]['evidence_quote'] = 'этой фразы в ответе нет';
$dropped = growthMergeGradeRuns($badQuote, $answer);
check('чужая цитата выбрасывает критерий', $dropped['counted'] === 1, (string)$dropped['counted']);

$none = $agree;
foreach ($none as &$run) {
    foreach ($run as &$row) {
        $row['evidence_quote'] = 'выдумано';
    }
}
unset($run, $row);
$empty = growthDecideGrade($none, $answer);
check('без цитат работа в очереди', !empty($empty['queue']) && $empty['weight'] == 0.0);

$almost = [
    [
        ['criterion' => 'а', 'level' => 2, 'evidence_quote' => 'Сначала прототип'],
        ['criterion' => 'б', 'level' => 2, 'evidence_quote' => 'на пяти человеках'],
        ['criterion' => 'в', 'level' => 2, 'evidence_quote' => 'потом разработка'],
    ],
    [
        ['criterion' => 'а', 'level' => 2, 'evidence_quote' => 'Сначала прототип'],
        ['criterion' => 'б', 'level' => 0, 'evidence_quote' => 'на пяти человеках'],
        ['criterion' => 'в', 'level' => 2, 'evidence_quote' => 'потом разработка'],
    ],
];
$twoThirds = growthDecideGrade($almost, $answer);
check('согласие 2/3 ниже порога 0.67', $twoThirds['agreement'] < 0.67 && !empty($twoThirds['queue']), (string)$twoThirds['agreement']);

check('разброс больше уровня сам по себе низкая уверенность', growthGradeIsLow(1.0, 2, 1));
check('согласие 0.67 и разброс в один уровень ещё уверенное', !growthGradeIsLow(0.67, 1, 1));

$secondLow = growthDecideGrade($split, $answer, true);
check('вторая модель с низким согласием всё равно в очереди', !empty($secondLow['queue']) && $secondLow['weight'] == 0.0);
$secondHigh = growthDecideGrade($agree, $answer, true);
check('вторая модель с высоким согласием весит 0.25', abs($secondHigh['weight'] - 0.25) < 1e-9 && empty($secondHigh['queue']));

$secrets = ['Алия Касымова', 'aliya@example.com', '88421'];
$raw = 'Меня зовут Алия Касымова, почта aliya@example.com, id 88421. Сначала прототип.';
$prompt = growthGradeMessages($raw, ['title' => 'Прототип'], $secrets);
$blob = $prompt['anonymized'] . $prompt['messages'][0]['content'] . $prompt['messages'][1]['content'];
check('имя не попадает в промпт', !str_contains($blob, 'Алия') && !str_contains($blob, 'Касымова'));
check('почта не попадает в промпт', !str_contains(mb_strtolower($blob), 'aliya@example.com'));
check('идентификатор не попадает в промпт', !str_contains($blob, '88421'));
check('смысл ответа в промпте остаётся', str_contains($prompt['anonymized'], 'Сначала прототип'));

$models = growthLearnerModelOrder();
check('первая модель ученика — gpt-oss-120b', ($models[0] ?? '') === 'openai/gpt-oss-120b', (string)($models[0] ?? ''));
check('запасная модель — qwen из адаптера', ($models[1] ?? '') === 'qwen/qwen3.8-27b', (string)($models[1] ?? ''));
$joined = implode(',', growthLearnerProviderNames());
check('цепочка ученика только Groq', $joined === 'groq' && !str_contains($joined, 'gemini'));

$off = growthTaskRoute(false, false, null, $answer);
check('без ИИ открытый ответ в очереди', $off['mode'] === 'defer' && empty($off['move_mastery']) && $off['weight'] == 0.0);
$auto = growthTaskRoute(true, false, null, $answer);
check('вопрос с вариантами остаётся автопроверкой', $auto['mode'] === 'auto');
$graded = growthTaskRoute(false, true, $agree, $answer);
check('готовые прогоны с согласием оценивают', $graded['mode'] === 'grade' && $graded['weight'] < 1);

$emptyCoach = growthCoachReply([]);
check('пустой каталог ничего не показывает', $emptyCoach['show'] === false && str_contains($emptyCoach['message'], 'не будет выдуман'));
$frag = [[
    'excerpt' => 'Сначала кликабельный прототип на пяти человеках',
    'url' => 'https://mendflow.us/#growth-notes?t=ux',
]];
$hint = growthCoachReply($frag, null);
check('без модели подсказка цитирует каталог', $hint['show'] && str_contains($hint['answer'], $frag[0]['excerpt']));
check('подсказка задаёт вопрос и не выдаёт решение', str_contains($hint['answer'], '?') && !str_contains($hint['answer'], 'Готовое решение'));
$invented = 'Запишитесь на курс «Секретный PM» и перепишите онбординг целиком.';
$guard = growthCoachReply($frag, $invented);
check('текст без цитаты каталога отброшен', $guard['model_rejected'] && !str_contains($guard['answer'], 'Секретный PM'));
check('вместо выдуманного курса остаётся фрагмент', str_contains($guard['answer'], $frag[0]['excerpt']));

check('остаток подсказок не уходит ниже нуля', growthHintsLeft(20, 20) === 0 && growthHintsLeft(3, 20) === 17);
check('днём контент не съедает резерв учеников', !growthContentMaySpend(14, 0, 30, 100));
check('днём контент берёт только остаток', growthContentMaySpend(14, 10, 10, 100));
check('ночью контент берёт общий остаток', growthContentMaySpend(3, 10, 50, 100));

$taskSrc = file_get_contents(__DIR__ . '/../api/growth_task_lib.php');
$coachSrc = file_get_contents(__DIR__ . '/../api/growth_coach.php');
check('сдача не вызывает общую цепочку llmChat', !str_contains($taskSrc, 'llmChat(') && !str_contains($coachSrc, 'llmChat('));
check('сдача не адресует Gemini', !str_contains($taskSrc, "llmHttpChatProvider('gemini'") && !str_contains($coachSrc, 'gemini'));
$learnSrc = file_get_contents(__DIR__ . '/../api/growth_learn_lib.php');
check('модуль ответа по-прежнему без LLM', !str_contains($learnSrc, 'llmChat') && !str_contains($learnSrc, 'llm_lib'));

echo "\n{$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
