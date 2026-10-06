<?php
/**
 * Кабинет преподавателя: согласие, флаги, назначения, метрики. Без LLM и без MariaDB.
 * Запуск: php tests/growth_sprint7_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/growth_teacher_lib.php';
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

echo "Согласие и карточка\n";
check('без согласия прогресс закрыт', !growthTeacherMaySeeProgress(false));
check('с согласием прогресс открыт', growthTeacherMaySeeProgress(true));
$hidden = growthTeacherStudentCard(['user_id' => 7, 'name' => 'Аня', 'consent_visible' => false], [
    'levels' => ['pm.b01' => 0.9],
    'stuck' => ['Тема'],
    'overdue' => 3,
]);
check('без согласия нет уровней', empty($hidden['levels']) && empty($hidden['stuck']) && $hidden['progress_visible'] === false);
$open = growthTeacherStudentCard(['user_id' => 7, 'name' => 'Аня', 'consent_visible' => true], [
    'levels' => ['pm.b01' => 0.9],
    'stuck' => ['Тема'],
    'overdue' => 2,
]);
check('с согласием уровни видны', ($open['levels']['pm.b01'] ?? 0) === 0.9 && $open['overdue'] === 2);

echo "Флаги и оценка\n";
$one = growthTeacherFlagOutcome(1);
check('один флаг скрывает в группе', $one['group_hide'] && $one['recheck'] && !$one['retire']);
$two = growthTeacherFlagOutcome(2);
check('два флага снимают задание', $two['retire'] && $two['group_hide']);
check('вес оценки преподавателя = 1', abs(growthTeacherGradeWeight() - 1.0) < 1e-9);
$graded = growthTeacherApplyGrade(0.3, 1.0);
$llmish = growthBktUpdate(0.3, 1.0, GROWTH_BKT_DEFAULTS, 0.5);
check('преподаватель двигает уровень сильнее мягкого сигнала', $graded['p'] > $llmish && $graded['anchor']);
$rev = growthTeacherItemRevision(42);
check('правка делает новую версию', $rev['variant_of'] === 42 && $rev['old_status'] === 'hidden' && $rev['new_status'] === 'probation');

echo "Очередь и назначения\n";
check('вне группы кабинет не берёт работу', !growthTeacherQueueForCabinet(false, 0.2, true));
check('низкое согласие в группе — в кабинет', growthTeacherQueueForCabinet(true, 0.5, false));
check('апелляция в группе — в кабинет', growthTeacherQueueForCabinet(true, 0.9, true));
check('причина апелляции', growthTeacherQueueReason(0.9, true) === 'appeal');
check('причина низкого согласия', growthTeacherQueueReason(0.5, false) === 'low_agreement');
$step = growthTeacherAssignStep('Тема воронки', 15, null, '2026-10-20');
check('назначение темы в плане', $step['topic_id'] === 15 && $step['status'] === 'todo' && $step['kind'] === 'new');
$block = growthTeacherAssignStep('Блок метрик', null, 'pm.b07_metrics', null);
check('назначение блока без темы', $block['block_code'] === 'pm.b07_metrics');

echo "Метрики, CSV, журнал\n";
$metrics = growthTeacherGroupMetrics([
    ['consent_visible' => true, 'stuck' => 2, 'overdue' => 1, 'confidence_correct' => 3, 'confidence_total' => 4],
    ['consent_visible' => false, 'stuck' => 9, 'overdue' => 9, 'confidence_correct' => 0, 'confidence_total' => 10],
]);
check('метрики игнорируют закрытый прогресс', $metrics['visible'] === 1 && $metrics['hidden'] === 1 && $metrics['stuck_topics'] === 2 && $metrics['overdue_reviews'] === 1);
check('калибровка только по открытым', abs(($metrics['calibration'] ?? 0) - 0.75) < 1e-9);
$code = growthTeacherInviteCode('seed-demo');
check('код приглашения из 8 символов', strlen($code) === 8 && $code === growthTeacherInviteCode('seed-demo'));
$csv = growthTeacherCsvRow(['user_id' => 3, 'name' => 'Боря', 'consent_visible' => false], ['levels' => ['a' => 1]]);
check('CSV без согласия без уровней', $csv[2] === '0' && $csv[3] === '');
$log = growthTeacherAccessLogEntry(1, 2, 3);
check('журнал пишет просмотр карточки', $log['action'] === 'view_card' && $log['student_id'] === 2);
check('push только при согласии на напоминания', growthTeacherMayPush(true) && !growthTeacherMayPush(false));
check('скрытие в группе по списку', growthTeacherItemHiddenForGroup(9, [9, 11]));

$src = file_get_contents(__DIR__ . '/../api/growth_teacher_lib.php');
check('правила кабинета не вызывают модель', !str_contains($src, 'llmChat') && !str_contains($src, 'llmHttp') && !str_contains($src, 'growthLearnerGroqChat'));

$schema = file_get_contents(__DIR__ . '/../sql/36_growth_sprint7.sql');
check('схема групп и журнала на месте', str_contains($schema, 'pd_groups') && str_contains($schema, 'pd_group_members') && str_contains($schema, 'pd_teacher_access_log') && str_contains($schema, 'pd_assignments'));

$tables = growthUserDataTables();
check('удаление забирает членство в группе', in_array('pd_group_members', $tables, true));

$groupsSrc = file_get_contents(__DIR__ . '/../api/growth_groups_lib.php')
    . file_get_contents(__DIR__ . '/../api/growth_teacher.php');
check('кабинет не зовёт общую цепочку llmChat', !str_contains($groupsSrc, 'llmChat('));

echo "\n{$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
