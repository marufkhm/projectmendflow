<?php
/**
 * Ответ → уровень → следующее повторение. Без LLM и без MariaDB.
 * Запуск: php tests/growth_learn_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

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

$item = ['difficulty' => 0.0, 'status' => 'live', 'n_answers' => 0];
$state = ['p' => 0.3, 'theta' => 0.0, 'n' => 0, 'stability' => null, 'difficulty' => null];

echo "Ответ двигает уровень и ставит повтор\n";
$wrong = growthApplyAnswer($state, $item, 0, 'test', 2);
check('неверный ответ снижает p(L)', $wrong['p'] < $state['p'], (string)$wrong['p']);
check('неверный ответ двигает θ вниз', $wrong['theta'] < $state['theta']);
check('ошибка засчитана', $wrong['counted'] && $wrong['n'] === 1 && $wrong['weight'] === 1.0);
check('следующее повторение через 1 день', $wrong['review'] && $wrong['review']['due_days'] === 1 && $wrong['review']['source'] === 'error');
$due = growthReviewDueFromNow(1, '2026-10-05 10:00:00');
check('дата карточки — следующий день', str_starts_with($due, '2026-10-06'));

$right = growthApplyAnswer($state, $item, 1, 'test', 2);
check('верный ответ поднимает p(L)', $right['p'] > $state['p']);
check('верный тест не создаёт карточку ошибки', $right['review'] === null);

$sure = growthApplyAnswer($state, $item, 0, 'test', 3);
check('уверенная ошибка помечена', $sure['review'] && $sure['review']['confident_error'] === true && $sure['review']['due_days'] === 1);

$pf = growthApplyAnswer($state, $item, 0, 'pf', 3);
check('«попробуйте сами» не меняет уровень', $pf['p'] === $state['p'] && $pf['theta'] === $state['theta'] && $pf['n'] === 0);
check('«попробуйте сами» не ставит повтор', $pf['review'] === null && $pf['weight'] === 0.0);

$lesson = growthApplyAnswer($state, $item, 1, 'lesson', 2);
check('самообъяснение урока не двигает p(L)', $lesson['p'] === $state['p'] && !$lesson['counted']);

$prob = growthApplyAnswer($state, ['difficulty' => 0, 'status' => 'probation', 'n_answers' => 0], 0, 'test', 1);
check('испытательный срок — половина шага', abs($prob['weight'] - 0.5) < 1e-9);
check('половина шага всё ещё ставит повтор', $prob['review'] && $prob['review']['due_days'] === 1);

$hidden = growthApplyAnswer($state, ['difficulty' => 0, 'status' => 'hidden', 'n_answers' => 4], 0, 'test', 3);
check('скрытое задание не двигает уровень и не ставит повтор', !$hidden['counted'] && $hidden['review'] === null && $hidden['p'] === 0.3);

echo "Повтор уже поставленной карточки\n";
$card = $item + ['card_source' => 'error', 'card_step' => 0, 'elapsed_days' => 1];
$again = growthApplyAnswer($wrong, $card, 1, 'review', 2);
check('успешный повтор ошибки остаётся на лесенке', $again['review'] && $again['review']['due_days'] === 1 && $again['review']['step'] === 1);
$failReview = growthApplyAnswer($wrong, $card, 0, 'review', 2);
check('провал повторения снова через 1 день', $failReview['review'] && $failReview['review']['due_days'] === 1 && $failReview['review']['step'] === 0);

echo "Проверка без модели\n";
$payload = [
    'options' => [
        ['id' => 'a', 'text' => 'Прошлый поступок', 'correct' => true],
        ['id' => 'b', 'text' => 'Мнение о будущем', 'correct' => false, 'mistake' => 'Это догадка, не факт.'],
    ],
    'explanation' => 'Спрашивают, что человек уже делал.',
];
$good = growthGradeChoice($payload, 'a');
$bad = growthGradeChoice($payload, 'b');
check('верный вариант даёт 1', $good['score'] === 1.0 && $good['correct_id'] === 'a');
check('неверный вариант даёт 0 и текст ошибки', $bad['score'] === 0.0 && $bad['mistake'] === 'Это догадка, не факт.');
check('чужой id не принимается', !growthGradeChoice($payload, 'z')['known_option']);
$explain = growthNoAiExplain(false, $bad['correct_text'], $bad['mistake']);
check('разбор без ИИ называет верный вариант', str_contains($explain, 'Прошлый поступок') && str_contains($explain, 'догадка'));

$hits = growthKeyIdeaHits('человек уже записывался к врачу сам', ['записывался к врачу', 'цена подписки']);
check('хватает половины ключевых идей', $hits['enough'] && $hits['need'] === 1);
$miss = growthKeyIdeaHits('не знаю', ['прошлый визит', 'старый способ']);
check('пустой ответ идеи не закрывает', !$miss['enough']);

check('ИИ выключен без ключа', !growthAiIsOn(false, true, true));
check('ИИ выключен без согласия', !growthAiIsOn(true, false, true));
check('ИИ выключен при закрытой квоте', !growthAiIsOn(true, true, false));
check('ИИ включён только когда всё открыто', growthAiIsOn(true, true, true));
check('пустая квота ещё открыта', growthQuotaIsOpen([]));
check('исчерпанный дневной лимит закрывает ИИ', !growthQuotaIsOpen([['rpd_limit' => 10, 'requests_used' => 10, 'tpd_limit' => null, 'tokens_used' => 0, 'blocked_until' => null]]));
check('без согласия ответ не сохраняется', !growthMayStoreAnswer(false) && growthMayStoreAnswer(true));

$src = file_get_contents(__DIR__ . '/../api/growth_learn_lib.php');
check('модуль ответа не вызывает LLM', !str_contains($src, 'llmChat') && !str_contains($src, 'llm_lib'));

echo "Мини-тест и удаление\n";
check('разбор в конце теста скрыт до последнего вопроса', !growthShowExplanation('end', false) && growthShowExplanation('end', true));
check('новичку разбор виден сразу', growthShowExplanation('immediate', false));
$closed = growthCloseTest(0.5, [1 => 0.9], 0.8, 1, false);
check('50% при пороге 80% не проходит', !$closed['passed'] && $closed['step'] === 'lesson' && $closed['next_action'] === 'relesson');
$ok = growthCloseTest(0.8, [1 => 0.7], 0.8, 1, false);
check('80% и p = 0.7 проходят', $ok['passed'] && $ok['next_action'] === 'cases');
$onlyProb = growthAssembleTest([
    ['id' => 1, 'status' => 'probation', 'type' => 'quiz'],
    ['id' => 2, 'status' => 'probation', 'type' => 'recall'],
], 2);
check('без живых заданий probation всё равно попадает в тест', count($onlyProb) === 2);
$mixed = growthAssembleTest([
    ['id' => 1, 'status' => 'live', 'type' => 'quiz'],
    ['id' => 2, 'status' => 'probation', 'type' => 'quiz'],
    ['id' => 3, 'status' => 'hidden', 'type' => 'quiz'],
], 1);
check('скрытое задание в тест не берётся', count($mixed) === 1 && $mixed[0]['id'] === 1);

$tables = growthUserDataTables();
foreach (['pd_mastery', 'pd_attempts', 'pd_review_cards', 'pd_consents'] as $table) {
    check('удаление захватывает ' . $table, in_array($table, $tables, true));
}
check('длина диагностики — 12', GROWTH_DIAGNOSTIC_LENGTH === 12);
$pub = growthPublicItem([
    'id' => 7,
    'type' => 'quiz',
    'prompt' => 'Вопрос',
    'status' => 'probation',
    'payload' => ['options' => [
        ['id' => 'a', 'text' => 'Да', 'correct' => true],
        ['id' => 'b', 'text' => 'Нет', 'correct' => false],
    ]],
]);
check('клиенту не отдаётся ключ', !isset($pub['options'][0]['correct']) && $pub['options'][0]['id'] === 'a');

echo "\n{$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
