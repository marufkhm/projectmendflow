<?php
/**
 * Симулятор, тренажёр, итог блока и автоснятие. Без LLM и без MariaDB.
 * Запуск: php tests/growth_sprint6_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/growth_sim_fixture.php';
require_once __DIR__ . '/../api/growth_stats_lib.php';
require_once __DIR__ . '/../api/growth_learn_lib.php';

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

$scenarios = growthSimScenarios();
check('сценарий есть у каждого из 13 блоков', count($scenarios) === 13, (string)count($scenarios));

$scenario = growthSimScenario('pm.b12_growth');
$a = growthSimStart($scenario, 42);
$b = growthSimStart($scenario, 42);
$c = growthSimStart($scenario, 43);
check('одно зерно даёт те же параметры', $a['params'] === $b['params']);
check('другое зерно меняет параметры', $a['params'] !== $c['params']);

$public = growthSimPublic($scenario, $a, true);
check('до разбора оптимальный путь не виден', !isset($public['optimal']) && !str_contains(json_encode($public, JSON_UNESCAPED_UNICODE), 'Один шаг оставляет'));
check('новичку подсказка есть', isset($public['hint']) && growthSimHintsAllowed(0.3));
check('при p ≥ 0.7 подсказки нет', !growthSimHintsAllowed(0.7));

$run = growthSimChoose($scenario, $a, 'thin');
$run = growthSimChoose($scenario, $run, 'watch');
check('конец сценария ещё не засчитан', !empty($run['finished']) && empty($run['counted']));
$run = growthSimDebrief($scenario, $run, ['Личная фраза один.', 'Личная фраза два.', 'Лишняя третья.']);
check('разбор засчитывает прохождение', !empty($run['counted']) && $run['score'] === 1.0);
check('бюджет модели — две фразы', $run['llm_calls'] === 2 && !str_contains($run['debrief'], 'Лишняя'));
check('шаблон называет решение', str_contains($run['debrief'], 'Оптимально было'));

$bad = growthSimStart($scenario, 7);
$bad = growthSimChoose($scenario, $bad, 'all', 1);
$bad = growthSimChoose($scenario, $bad, 'ignore', 1);
$bad = growthSimDebrief($scenario, $bad);
check('неоптимальный путь даёт 0', $bad['score'] === 0.0);
check('подсказка снижает вес', abs($bad['weight'] - 0.75) < 1e-9, (string)$bad['weight']);
check('здоровье решения упало', $bad['params']['health'] < growthSimStart($scenario, 7)['params']['health']);

$dialog = growthDialogStakeholder();
$state = growthDialogStart($dialog);
$state = growthDialogReply($dialog, $state, 'name');
$state = growthDialogReply($dialog, $state, 'listen');
check('хороший диалог закончен и засчитан', !empty($state['counted']) && $state['turns'] && count($state['turns']) === 2);
check('лучшая реплика — вопрос про боль', str_contains($state['best_line'], 'какой шаг'));
check('разбор диалога собран без модели', str_contains($state['debrief'], 'без модели'));

$poor = growthDialogStart($dialog);
$poor = growthDialogReply($dialog, $poor, 'defend');
$poor = growthDialogReply($dialog, $poor, 'again');
check('слабая реплика названа', str_contains($poor['worst_line'], 'не переживайте') || str_contains($poor['worst_line'], 'подождите'));
check('ход учитывается', count($poor['turns']) === 2);

$unfinished = growthDialogStart($dialog);
check('диалог без конца не засчитан', empty($unfinished['counted']));

$cap = growthSimCapstone('pm.b13_stakeholders');
$grade = growthCapstoneGrade($cap, 'a');
$finale = growthApplyFinale('На своём продукте оставлю шаг выбора врача.', $grade);
check('проект попадает в портфолио', $finale['portfolio']);
check('верный сквозной кейс даёт перенос', $finale['transfer']);
$noCap = growthApplyFinale('Текст проекта', growthCapstoneGrade($cap, 'b'));
$ps = ['понятие' => 0.96];
check('без переноса тема не освоена', !growthIsTopicMastered($ps, true, $noCap['transfer'])['ok']);
check('с переносом и повторением тема освоена', growthIsTopicMastered($ps, true, $finale['transfer'])['ok']);
check('без отложенного повторения всё ещё не освоена', !growthIsTopicMastered($ps, false, true)['ok']);
check('бейдж только при освоении', growthMayAwardBadge(true) && !growthMayAwardBadge(false));

$card = growthKanbanCard('Пройти симулятор запуска');
check('шаг встаёт в личный план', $card['project_title'] === 'Мой план развития' && $card['status'] === 'backlog' && $card['is_public'] === 0);

$easy = [];
for ($i = 0; $i < 50; $i++) {
    $easy[] = ['score' => 1, 'theta' => 0.2, 'option_id' => 'a', 'correct_option' => 'a', 'seconds' => 20];
}
$easy[49]['score'] = 0;
$easy[49]['option_id'] = 'b';
$easyStats = growthItemStats($easy);
$easyDecision = growthNightlyDecision($easyStats, 'live');
check('доля 0.98 снимает задание', abs($easyStats['p_correct'] - 0.98) < 1e-9 && $easyDecision['action'] === 'retire', (string)$easyStats['p_correct']);

$flip = [];
for ($i = 0; $i < 30; $i++) {
    $high = $i < 15;
    $flip[] = [
        'score' => $high ? 0 : 1,
        'theta' => $high ? 1.5 : -1.5,
        'option_id' => $high ? 'b' : 'a',
        'correct_option' => 'a',
        'seconds' => 30,
    ];
}
$flipStats = growthItemStats($flip);
$flipDecision = growthNightlyDecision($flipStats, 'live');
check('отрицательная различающая способность снимает', $flipStats['discrimination'] < 0 && $flipDecision['reason'] === 'negative_discrimination', (string)$flipStats['discrimination']);

$okRows = [];
for ($i = 0; $i < 30; $i++) {
    $theta = $i / 10;
    $score = $theta > 1.2 ? 1 : 0;
    $okRows[] = ['score' => $score, 'theta' => $theta, 'option_id' => $score ? 'a' : 'b', 'correct_option' => 'a', 'seconds' => 25];
}
$okStats = growthItemStats($okRows);
$live = growthNightlyDecision($okStats, 'probation');
check('нормальная статистика переводит probation в live', $live['action'] === 'live', $live['reason'] . ' disc=' . $okStats['discrimination']);

$weak = $okRows;
foreach ($weak as &$row) {
    if ($row['option_id'] === 'b' && count(array_filter($weak, fn($r) => $r['option_id'] === 'c')) < 0) {
        $row['option_id'] = 'c';
    }
}
unset($row);
$withRare = [];
for ($i = 0; $i < 40; $i++) {
    $withRare[] = ['score' => 1, 'theta' => 0.4, 'option_id' => 'a', 'correct_option' => 'a', 'seconds' => 20];
}
$withRare[0]['option_id'] = 'c';
$withRare[0]['score'] = 0;
$rare = growthItemStats($withRare);
check('редкий дистрактор отмечен', in_array('c', $rare['weak_distractors'], true));

check('третья замена на место запрещена', !growthNoteReplacement(2)['ok'] && growthNoteReplacement(1)['attempts'] === 2);

$kept = growthReplayMastery([
    ['score' => 1], ['score' => 1], ['score' => 1],
    ['score' => 0, 'retired' => true],
]);
$withWrong = growthReplayMastery([
    ['score' => 1], ['score' => 1], ['score' => 1],
    ['score' => 0],
]);
check('снятый ответ не снижает пересчитанный уровень', $kept > $withWrong, $kept . ' vs ' . $withWrong);

check('три жалобы скрывают сразу', growthReportNext(3, 100, null) === 'hide_now');
check('одна жалоба идёт на перепроверку', growthReportNext(1, 100, null) === 'recheck');
check('провал G5 подтверждает скрытие', growthReportNext(1, 100, ['G3' => true, 'G4' => true, 'G5' => false]) === 'hide_confirmed');
check('пройденные G3–G5 оставляют задание', growthReportNext(1, 40, ['G3' => true, 'G4' => true, 'G5' => true]) === 'keep');

$publicCap = growthCapstonePublic(growthSimCapstone('pm.b01_role'));
check('сквозной кейс на экране без ключа', !str_contains(json_encode($publicCap), 'correct') && count($publicCap['options']) === 4);

$catalog = growthPracticeCatalog();
check('каталог показывает 13 симуляторов и диалог', count($catalog['sims']) === 13 && $catalog['dialog']['title'] === 'Недовольный стейкхолдер');

$day = 86400;
check('повтор в тот же день не отложенный', !growthHasDelayedReview([
    ['score' => 0, 'phase' => 'test', 'at' => 1000],
    ['score' => 1, 'phase' => 'review', 'at' => 2000],
]));
check('верный повтор через день засчитан', growthHasDelayedReview([
    ['score' => 0, 'phase' => 'test', 'at' => 1000],
    ['score' => 1, 'phase' => 'review', 'at' => 1000 + $day],
]));

$tables = growthUserDataTables();
foreach (['pd_sim_runs', 'pd_coach_threads', 'pd_block_finales'] as $table) {
    check('удаление забирает ' . $table, in_array($table, $tables, true));
}

$schema = file_get_contents(__DIR__ . '/../sql/35_growth_sprint6.sql');
check('схема хранит зерно и разбор', str_contains($schema, 'pd_sim_runs') && str_contains($schema, 'pd_sim_debriefs') && str_contains($schema, 'pd_coach_threads'));

$src = file_get_contents(__DIR__ . '/../api/growth_sim_lib.php')
    . file_get_contents(__DIR__ . '/../api/growth_stats_lib.php')
    . file_get_contents(__DIR__ . '/../api/growth_sim_fixture.php')
    . file_get_contents(__DIR__ . '/../api/growth_practice_lib.php');
check('новые правила не вызывают модель', !str_contains($src, 'llmChat') && !str_contains($src, 'llmHttp'));
check('живая фраза разбора идёт только в Groq', str_contains(file_get_contents(__DIR__ . '/../api/growth_practice_lib.php'), 'growthLearnerGroqChat') && !str_contains($src, "llmHttpChatProvider('gemini'"));

echo "\n{$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
