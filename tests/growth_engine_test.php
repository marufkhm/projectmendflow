<?php
/**
 * Тесты движка «Развития» (api/growth_engine.php).
 * Запуск: php tests/growth_engine_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/growth_engine.php';

$passed = 0;
$failed = 0;

function check(string $name, bool $cond, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  ok   {$name}\n";
    } else {
        $failed++;
        echo "  FAIL {$name}" . ($detail !== '' ? " — {$detail}" : '') . "\n";
    }
}

function near(float $a, float $b, float $eps = 0.01): bool
{
    return abs($a - $b) <= $eps;
}

echo "Эло\n";
check('P(успех) при θ = d равна 0.5', near(growthEloExpected(0, 0), 0.5, 1e-9));
check('P(успех) растёт с θ', growthEloExpected(1, 0) > growthEloExpected(0, 0));
check('K убывает с числом попыток', growthEloK(0) > growthEloK(10) && growthEloK(10) > growthEloK(100));
$u = growthEloUpdate(0, 0, 1, 0, 0);
check('верный ответ: θ вверх, d вниз', $u['theta'] > 0 && $u['difficulty'] < 0);
check('шаг при θ = d, n = 0 равен α/2', near($u['theta'], GROWTH_ELO_ALPHA / 2, 1e-9));
$u = growthEloUpdate(0, 0, 0, 0, 0);
check('неверный ответ: θ вниз, d вверх', $u['theta'] < 0 && $u['difficulty'] > 0);
$u = growthEloUpdate(0.3, -0.2, 1, 5, 5, 0);
check('вес 0 не меняет θ и d', $u['theta'] === 0.3 && $u['difficulty'] === -0.2);
$half = growthEloUpdate(0, 0, 1, 0, 0, 0.5);
check('вес 0.5 даёт половину шага', near($half['theta'], GROWTH_ELO_ALPHA / 4, 1e-9));
$u = growthEloUpdate(0, 0, 7, 0, 0);
check('результат вне 0..1 обрезается', near($u['theta'], GROWTH_ELO_ALPHA / 2, 1e-9));

echo "BKT (числа из п. 5.0.9)\n";
$p = growthBktRun([1, 1, 1]);
check('три верных подряд → p(L) ≈ 0.98', near($p, 0.98), sprintf('%.4f', $p));
$p = growthBktRun([1, 1, 1, 0, 0]);
check('верно×3, неверно×2 → p(L) ≈ 0.55', near($p, 0.55), sprintf('%.4f', $p));
$p = growthBktRun([0, 0, 1, 1, 1]);
check('неверно×2, верно×3 → p(L) ≈ 0.95', near($p, 0.95), sprintf('%.4f', $p));
check('верный ответ поднимает p(L)', growthBktUpdate(0.3, 1) > 0.3);
check('неверный ответ опускает p(L)', growthBktUpdate(0.6, 0) < 0.6);
check('вес 0 не меняет p(L)', growthBktUpdate(0.42, 1, GROWTH_BKT_DEFAULTS, 0) === 0.42);
$full = growthBktUpdate(0.3, 1);
$part = growthBktUpdate(0.3, 1, GROWTH_BKT_DEFAULTS, 0.5);
check('вес 0.5 — половина шага', near($part, 0.3 + 0.5 * ($full - 0.3), 1e-9));
$mid = growthBktUpdate(0.3, 0.5);
check('оценка 0.5 между «верно» и «неверно»', $mid < $full && $mid > growthBktUpdate(0.3, 0));
check('p(L) остаётся в 0..1 на краях', growthBktUpdate(1, 0) <= 1 && growthBktUpdate(0, 1) >= 0);

echo "Вес ответа\n";
check('«попробуйте сами» — 0', growthAttemptWeight('pf') === 0.0);
check('самообъяснение в уроке — 0', growthAttemptWeight('lesson') === 0.0);
check('тест без подсказки — 1', growthAttemptWeight('test') === 1.0);
check('подсказка 1 — 0.75', growthAttemptWeight('test', 1) === 0.75);
check('подсказка 2 — 0.5', growthAttemptWeight('review', 2) === 0.5);
check('после частичного разбора — 0', growthAttemptWeight('test', 3) === 0.0);
check('LLM с agreement 1 — 0.5', near(growthAttemptWeight('case', 0, 'llm', 1.0), 0.5, 1e-9));
check('LLM с agreement 0.67 — 0.335', near(growthAttemptWeight('case', 0, 'llm', 0.67), 0.335, 1e-9));
check('преподаватель — полный шаг', growthAttemptWeight('project', 0, 'teacher') === 1.0);
check('испытательный срок — половина шага', growthAttemptWeight('test', 0, 'auto', null, 'probation') === 0.5);
check('скрытое задание не двигает уровень', growthAttemptWeight('test', 0, 'auto', null, 'hidden') === 0.0);
check('снятое задание не двигает уровень', growthAttemptWeight('test', 0, 'teacher', null, 'retired') === 0.0);

echo "Порог прохода темы (тест ≥ порога И p ≥ 0.7 по каждому понятию)\n";
$r = growthCanAdvanceTopic(0.8, 0.8, ['a' => 0.75, 'b' => 0.9]);
check('80% и все понятия ≥ 0.7 → проход', $r['ok']);
$r = growthCanAdvanceTopic(0.79, 0.8, ['a' => 0.9, 'b' => 0.9]);
check('79% при пороге 80% → нет', !$r['ok'] && !$r['test_ok']);
$r = growthCanAdvanceTopic(1.0, 0.8, ['a' => 0.99, 'b' => 0.65]);
check('100%, но одно понятие 0.65 → нет', !$r['ok'] && $r['weak_concepts'] === ['b']);
$r = growthCanAdvanceTopic(0.7, 0.7, ['a' => 0.8]);
check('порог темы из админки (70%) учитывается', $r['ok']);
$r = growthCanAdvanceTopic(0.9, null, ['a' => 0.8]);
check('порог по умолчанию 80%', $r['ok'] && !growthCanAdvanceTopic(0.75, null, ['a' => 0.8])['ok']);
check('без понятий проход закрыт', !growthCanAdvanceTopic(1.0, 0.8, [])['ok']);
check('0.7 ровно — проход', growthCanAdvanceTopic(0.9, 0.8, ['a' => 0.7])['ok']);

echo "Освоение темы (0.95 + отложенное повторение + перенос)\n";
check('всё выполнено → освоена', growthIsTopicMastered(['a' => 0.96, 'b' => 0.97], true, true)['ok']);
check('без отложенного повторения → нет', !growthIsTopicMastered(['a' => 0.99], false, true)['ok']);
check('без переноса → нет', !growthIsTopicMastered(['a' => 0.99], true, false)['ok']);
check('понятие 0.94 → нет', !growthIsTopicMastered(['a' => 0.99, 'b' => 0.94], true, true)['ok']);
$p3 = growthBktRun([1, 1, 1]);
check('три верных в одной сессии без повторения — не «освоен»',
    $p3 >= GROWTH_MASTERED_P && !growthIsTopicMastered(['a' => $p3], false, false)['ok']);
check('уровень темы — минимум по понятиям', growthTopicLevel([0.9, 0.4, 0.7]) === 0.4);

echo "Статус на карте\n";
check('освоен', growthSkillStatus(0.96, [], true) === 'mastered');
check('предпосылка < 0.7 → позже', growthSkillStatus(0.1, [0.5]) === 'later');
check('предпосылки ≥ 0.7 → доступен', growthSkillStatus(0.1, [0.7, 0.9]) === 'available');
check('без предпосылок → доступен', growthSkillStatus(0.0, []) === 'available');

echo "Вход в тему (новичок / есть база)\n";
check('нет данных → новичок', growthEntryMode(null) === 'novice');
check('шанс 0.6 без проверки → база', growthEntryMode(0.6) === 'base');
check('шанс 0.6, проверка 2/3 → база', growthEntryMode(0.6, 2, 3) === 'base');
check('шанс 0.6, проверка 1/3 → новичок', growthEntryMode(0.6, 1, 3) === 'novice');
check('шанс 0.45 → новичок', growthEntryMode(0.45, 3, 3) === 'novice');
check('тема без старта с задачи → новичок', growthEntryMode(0.9, 3, 3, false) === 'novice');

echo "Подсказки и повторения\n";
check('p 0.3 → полный пример', growthHintStage(0.3) === 'full_example');
check('p 0.5 → пример без последних шагов', growthHintStage(0.5) === 'faded_example');
check('p 0.8 → подсказки по запросу', growthHintStage(0.8) === 'hints_on_request');
check('p 0.95 → только перенос', growthHintStage(0.95) === 'transfer_only');
check('ошибки: 1 / 7 / 30 дней, затем FSRS',
    growthErrorReviewDays(0) === 1 && growthErrorReviewDays(1) === 7 && growthErrorReviewDays(2) === 30 && growthErrorReviewDays(3) === null);

echo "План недели\n";
check('ценность по формуле', near(growthStepValue(0.5, 0.8, 2), 0.5 * 0.8 * 1.4, 1e-9));
check('слабая предпосылка × 0.3', near(growthStepValue(0.5, 0.8, 0, true), 0.5 * 0.8 * 0.3, 1e-9));
check('освоенный навык ценности не имеет', growthStepValue(1.0, 1.0, 3) === 0.0);
$cands = [
    ['key' => 'a', 'value' => 0.9, 'minutes' => 25, 'layer' => 'pro'],
    ['key' => 'b', 'value' => 0.5, 'minutes' => 25, 'layer' => 'pro'],
    ['key' => 's', 'value' => 0.1, 'minutes' => 25, 'layer' => 'soft'],
    ['key' => 'c', 'value' => 0.8, 'minutes' => 25, 'layer' => 'pro'],
    ['key' => 'z', 'value' => 0.0, 'minutes' => 5, 'layer' => 'pro'],
];
$reviews = array_map(fn($i) => ['key' => "r{$i}", 'minutes' => 5], range(1, 10));
$plan = growthPlanWeek($cands, $reviews, 100);
$keys = array_column($plan['steps'], 'key');
check('бюджет не превышен', $plan['minutes_used'] <= 100);
check('повторения ≥ 20% бюджета', $plan['review_minutes'] >= 20, (string)$plan['review_minutes']);
check('повторений не больше квоты', $plan['review_minutes'] === 20);
check('есть soft-шаг', in_array('s', $keys, true));
check('лучший шаг взят, слабый вытеснен', in_array('a', $keys, true) && in_array('c', $keys, true) && !in_array('b', $keys, true));
check('нулевая ценность не попадает', !in_array('z', $keys, true));
$plan = growthPlanWeek($cands, [], 60);
check('без повторений бюджет уходит на новое', $plan['review_minutes'] === 0 && count($plan['steps']) === 2);
$plan = growthPlanWeek([], [], 0);
check('пустой бюджет — пустой план', $plan['steps'] === [] && $plan['minutes_used'] === 0);

echo "Подбор задания около P = 0.7\n";
$bank = [
    ['id' => 1, 'difficulty' => -2, 'status' => 'live'],
    ['id' => 2, 'difficulty' => -0.85, 'status' => 'live'],
    ['id' => 3, 'difficulty' => 2, 'status' => 'live'],
    ['id' => 4, 'difficulty' => -0.85, 'status' => 'hidden'],
];
$picked = growthPickItem(0, $bank);
check('при θ = 0 берётся сложность около −0.85 (P≈0.7)', $picked && (int)$picked['id'] === 2, json_encode($picked));
$near = growthPickItem(0, [
    ['id' => 10, 'difficulty' => -0.847, 'status' => 'probation'],
    ['id' => 11, 'difficulty' => 0, 'status' => 'live'],
]);
check('ближе к 0.7, чем к 0.5, даже на испытательном сроке', $near && (int)$near['id'] === 10);
check('скрытое и снятое не выбираются', growthPickItem(0, [
    ['id' => 1, 'difficulty' => 0, 'status' => 'hidden'],
    ['id' => 2, 'difficulty' => 0, 'status' => 'retired'],
]) === null);
check('при равном расстоянии до 0.7 берётся меньшая сложность', growthPickItem(0, [
    ['id' => 2, 'difficulty' => -0.405, 'status' => 'live'],
    ['id' => 1, 'difficulty' => -1.386, 'status' => 'live'],
])['id'] === 1);

echo "Повторный провал (У4) и момент разбора (У6)\n";
check('первый провал — повтор урока', growthAfterTestFail(1, false)['next_action'] === 'relesson');
check('второй провал и слабая предпосылка — сначала она', growthAfterTestFail(2, true)['next_action'] === 'prereq');
check('второй провал без дыры в предпосылках — другая подача', growthAfterTestFail(2, false)['next_action'] === 'relesson');
$third = growthAfterTestFail(3, false);
check('третий провал — пауза и статус «застрял»', $third['next_action'] === 'postpone' && $third['status'] === 'stuck' && $third['postpone_days'] === 2);
check('10 попыток на понятие — длинная пауза', growthAfterTestFail(1, false, 10)['next_action'] === 'remediate');
check('новичку разбор сразу', growthFeedbackMode('novice', 'low') === 'immediate');
check('связная тема — разбор сразу даже с базой', growthFeedbackMode('base', 'high') === 'immediate');
check('подготовленному на лёгкой теме — после теста', growthFeedbackMode('base', 'low') === 'end');

echo "Полоса шагов и объяснение уровня\n";
$bar = growthTopicStepBar('test');
check('на тесте вход и урок уже пройдены', $bar[0]['state'] === 'done' && $bar[1]['state'] === 'done' && $bar[2]['state'] === 'current');
check('освоенная тема закрывает все семь шагов', count(array_filter(growthTopicStepBar('entry', true), fn($s) => $s['state'] === 'done')) === 7);
$why = growthExplainLevel(0.62, 4, 5, 1, 9);
check('объяснение называет долю, уверенную ошибку и давность', str_contains($why, '4 из 5') && str_contains($why, 'уверенн') && str_contains($why, '9'));
check('без ответов уровень честно стартовый', str_contains(growthExplainLevel(0.3, 0, 0), 'стартовая'));

echo "FSRS\n";
check('R(0) = 1', growthFsrsRetrievability(0, 10) === 1.0);
check('при t = S извлекаемость 0.9', near(growthFsrsRetrievability(10, 10), 0.9, 1e-9));
check('интервал до R=0.9 равен стабильности', near(growthFsrsIntervalDays(10), 10, 1e-6));
check('R падает со временем', growthFsrsRetrievability(30, 10) < growthFsrsRetrievability(1, 10));
check('стартовая стабильность «хорошо» = w[2]', near(growthFsrsInitStability(3), 2.4, 1e-9));
check('стартовая сложность «хорошо» зажата в 1', near(growthFsrsInitDifficulty(3), 1.0, 1e-9));
check('после «хорошо» стабильность совпадает с эталоном', near(growthFsrsNextStability(1.0, 2.4, 0.9, 3), 11.684959658273549, 1e-6));
check('после «снова» стабильность совпадает с эталоном', near(growthFsrsNextStability(1.0, 2.4, 0.9, 1), 1.2759626626838807, 1e-6));
$scheduled = growthScheduleReview(['source' => 'error', 'step' => 0, 'stability' => 2.4, 'difficulty' => 1], 3, 1);
check('первая ошибка возвращается через 1 день', $scheduled['due_days'] === 1 && $scheduled['step'] === 1);
$scheduled = growthScheduleReview(['source' => 'error', 'step' => 1, 'stability' => 2.4, 'difficulty' => 1], 3, 1);
check('вторая ступень ошибки — 7 дней', $scheduled['due_days'] === 7 && $scheduled['step'] === 2);
$scheduled = growthScheduleReview(['source' => 'error', 'step' => 2, 'stability' => 2.4, 'difficulty' => 1], 3, 7);
check('третья ступень ошибки — 30 дней', $scheduled['due_days'] === 30 && $scheduled['step'] === 3);
$scheduled = growthScheduleReview(['source' => 'error', 'step' => 3, 'stability' => 10, 'difficulty' => 5], 3, 30);
check('с четвёртого повторения интервал назначает FSRS', $scheduled['due_days'] !== 1 && $scheduled['due_days'] !== 7 && $scheduled['due_days'] !== 30);
$again = growthScheduleReview(['source' => 'regular', 'step' => 5, 'stability' => 20, 'difficulty' => 5], 1, 10);
check('провал повторения возвращает карточку на 1 день', $again['due_days'] === 1 && $again['source'] === 'error' && $again['step'] === 0);
$fresh = growthScheduleReview(['source' => 'regular', 'step' => 0], 3, 0);
check('карточка без ошибки сразу живёт по FSRS', $fresh['source'] === 'regular' && $fresh['due_days'] >= 1);
$eff = growthEffectiveMastery(0.9, 0.3, 10, 10);
check('забывание тянет уровень к априору пропорционально R', near($eff, 0.3 + 0.6 * 0.9, 1e-6));
check('нулевая стабильность обнуляет извлекаемость', growthFsrsRetrievability(3, 0) === 0.0);

echo "Чередование повторений\n";
$mixed = growthInterleaveReviews([
    ['topic_id' => 1, 'id' => 'a'],
    ['topic_id' => 1, 'id' => 'b'],
    ['topic_id' => 1, 'id' => 'c'],
    ['topic_id' => 2, 'id' => 'd'],
]);
$ids = array_column($mixed, 'id');
check('не больше двух подряд из одной темы', $ids === ['a', 'b', 'd', 'c'], implode(',', $ids));
$only = growthInterleaveReviews([['topic_id' => 1], ['topic_id' => 1], ['topic_id' => 1]]);
check('одна тема не застревает в очереди', count($only) === 3);

echo "Симуляция диагностики (1PL, та же модель, что catsim)\n";
$sim = growthSimulateDiagnostic();
$chosen = $sim['chosen'];
echo '  выбрано α=' . $chosen['alpha'] . ' длина=' . $chosen['length'] . ' RMSE=' . round($chosen['rmse'], 3) . "\n";
$curve = $sim['convergence'];
echo '  |ошибка θ| по вопросам: ' . implode(' ', array_map(fn($x) => sprintf('%.2f', $x), $curve)) . "\n";
check('симуляция подтверждает записанные α и длину', abs($chosen['alpha'] - GROWTH_ELO_ALPHA) < 1e-9 && $chosen['length'] === GROWTH_DIAGNOSTIC_LENGTH, 'α ' . $chosen['alpha'] . ' L ' . $chosen['length']);
check('оценка θ к концу диагностики ближе, чем после первого вопроса', $curve[count($curve) - 1] < $curve[0]);

echo "\n{$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
