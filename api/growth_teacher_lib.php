<?php
/**
 * growth_teacher_lib.php — правила кабинета преподавателя без БД и без модели.
 *
 * Без согласия «видно преподавателю» виден только факт участия.
 * Один флаг преподавателя скрывает задание в его группе и ставит перепроверку.
 * Два флага от разных преподавателей снимают задание.
 * Оценка преподавателя — полный шаг BKT и новый эталон рубрики.
 */

require_once __DIR__ . '/growth_engine.php';
require_once __DIR__ . '/growth_grade_lib.php';

const GROWTH_TEACHER_FLAGS_RETIRE = 2;

function growthTeacherMaySeeProgress(bool $consentVisible): bool
{
    return $consentVisible;
}

/**
 * Карточка студента для кабинета. Без согласия — только участие.
 *
 * @param array{user_id:int,name?:string,consent_visible?:bool} $member
 * @param array{levels?:array,stuck?:list,overdue?:int,calibration?:?float} $progress
 */
function growthTeacherStudentCard(array $member, array $progress = []): array
{
    $visible = !empty($member['consent_visible']);
    $out = [
        'user_id' => (int)$member['user_id'],
        'name' => (string)($member['name'] ?? ''),
        'consent_visible' => $visible,
        'progress_visible' => $visible,
    ];
    if (!$visible) {
        $out['note'] = 'Студент не открыл прогресс преподавателю. Виден только факт участия.';
        return $out;
    }
    return $out + [
        'levels' => $progress['levels'] ?? [],
        'stuck' => $progress['stuck'] ?? [],
        'overdue' => (int)($progress['overdue'] ?? 0),
        'calibration' => $progress['calibration'] ?? null,
    ];
}

/**
 * @return array{group_hide:bool,recheck:bool,retire:bool,reason:string}
 */
function growthTeacherFlagOutcome(int $distinctTeacherFlags): array
{
    $n = max(0, $distinctTeacherFlags);
    if ($n <= 0) {
        return ['group_hide' => false, 'recheck' => false, 'retire' => false, 'reason' => 'no_flag'];
    }
    if ($n >= GROWTH_TEACHER_FLAGS_RETIRE) {
        return [
            'group_hide' => true,
            'recheck' => true,
            'retire' => true,
            'reason' => 'two_teacher_flags',
        ];
    }
    return [
        'group_hide' => true,
        'recheck' => true,
        'retire' => false,
        'reason' => 'group_hide',
    ];
}

function growthTeacherGradeWeight(): float
{
    return growthAttemptWeight('case', 0, 'teacher', null, 'live');
}

/**
 * Оценка преподавателя двигает p(L) полным шагом.
 *
 * @return array{p:float,weight:float,grade_source:string,anchor:bool}
 */
function growthTeacherApplyGrade(float $pBefore, float $score): array
{
    $weight = growthTeacherGradeWeight();
    return [
        'p' => growthBktUpdate($pBefore, $score, GROWTH_BKT_DEFAULTS, $weight),
        'weight' => $weight,
        'grade_source' => 'teacher',
        'anchor' => true,
    ];
}

/**
 * Новая версия задания: старое скрывается, новое ссылается через variant_of.
 *
 * @return array{old_status:string,new_status:string,variant_of:int}
 */
function growthTeacherItemRevision(int $oldItemId): array
{
    if ($oldItemId <= 0) {
        throw new InvalidArgumentException('Нет задания для правки');
    }
    return [
        'old_status' => 'hidden',
        'new_status' => 'probation',
        'variant_of' => $oldItemId,
    ];
}

/**
 * В очередь кабинета: низкое согласие модели или апелляция.
 * Без группы работа остаётся в общей очереди / второй модели, не у преподавателя.
 */
function growthTeacherQueueForCabinet(bool $inGroup, float $agreement, bool $appeal): bool
{
    if (!$inGroup) {
        return false;
    }
    if ($appeal) {
        return true;
    }
    return $agreement + 1e-9 < GROWTH_GRADE_AGREEMENT_MIN;
}

function growthTeacherQueueReason(float $agreement, bool $appeal): string
{
    if ($appeal) {
        return 'appeal';
    }
    if ($agreement + 1e-9 < GROWTH_GRADE_AGREEMENT_MIN) {
        return 'low_agreement';
    }
    return 'open';
}

/**
 * Назначение попадает в план недели студента.
 *
 * @return array{kind:string,title:string,topic_id:?int,block_code:?string,due_at:?string,status:string,est_minutes:int}
 */
function growthTeacherAssignStep(string $title, ?int $topicId = null, ?string $blockCode = null, ?string $dueAt = null): array
{
    $title = trim($title);
    if ($title === '') {
        throw new InvalidArgumentException('Пустое назначение');
    }
    if ($topicId === null && ($blockCode === null || $blockCode === '')) {
        throw new InvalidArgumentException('Нужна тема или блок');
    }
    return [
        'kind' => 'new',
        'title' => $title,
        'topic_id' => $topicId,
        'block_code' => $blockCode,
        'due_at' => $dueAt,
        'status' => 'todo',
        'est_minutes' => 25,
    ];
}

/**
 * Метрики группы. Без согласия студент даёт только участие.
 *
 * @param list<array{consent_visible?:bool,stuck?:int,overdue?:int,confidence_correct?:int,confidence_total?:int}> $members
 * @return array{members:int,visible:int,hidden:int,stuck_topics:int,overdue_reviews:int,calibration:?float}
 */
function growthTeacherGroupMetrics(array $members): array
{
    $visible = 0;
    $stuck = 0;
    $overdue = 0;
    $correct = 0;
    $total = 0;
    foreach ($members as $member) {
        if (empty($member['consent_visible'])) {
            continue;
        }
        $visible++;
        $stuck += (int)($member['stuck'] ?? 0);
        $overdue += (int)($member['overdue'] ?? 0);
        $correct += (int)($member['confidence_correct'] ?? 0);
        $total += (int)($member['confidence_total'] ?? 0);
    }
    return [
        'members' => count($members),
        'visible' => $visible,
        'hidden' => count($members) - $visible,
        'stuck_topics' => $stuck,
        'overdue_reviews' => $overdue,
        'calibration' => $total > 0 ? $correct / $total : null,
    ];
}

/** Код приглашения: 8 символов без неоднозначных букв. */
function growthTeacherInviteCode(string $entropy = ''): string
{
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $raw = $entropy !== '' ? $entropy : (string)random_int(1, PHP_INT_MAX) . microtime(true);
    $hash = strtoupper(hash('sha256', $raw));
    $out = '';
    for ($i = 0; $i < 8; $i++) {
        $out .= $alphabet[hexdec($hash[$i * 2] . $hash[$i * 2 + 1]) % strlen($alphabet)];
    }
    return $out;
}

/**
 * CSV-строка. Без согласия прогресс пустой.
 *
 * @return list<string>
 */
function growthTeacherCsvRow(array $member, array $progress = []): array
{
    $card = growthTeacherStudentCard($member, $progress);
    if (!$card['progress_visible']) {
        return [(string)$card['user_id'], (string)$card['name'], '0', '', '', ''];
    }
    $levels = $card['levels'] ?? [];
    $levelBits = [];
    foreach ($levels as $code => $p) {
        $levelBits[] = $code . ':' . round((float)$p, 2);
    }
    return [
        (string)$card['user_id'],
        (string)$card['name'],
        '1',
        implode('|', $levelBits),
        (string)count($card['stuck'] ?? []),
        (string)(int)($card['overdue'] ?? 0),
    ];
}

function growthTeacherCsvHeader(): array
{
    return ['user_id', 'name', 'consent', 'levels', 'stuck', 'overdue'];
}

/**
 * @return array{teacher_id:int,student_id:int,group_id:int,action:string}
 */
function growthTeacherAccessLogEntry(int $teacherId, int $studentId, int $groupId, string $action = 'view_card'): array
{
    if ($teacherId <= 0 || $studentId <= 0 || $groupId <= 0) {
        throw new InvalidArgumentException('Журнал доступа требует группу и людей');
    }
    return [
        'teacher_id' => $teacherId,
        'student_id' => $studentId,
        'group_id' => $groupId,
        'action' => $action !== '' ? $action : 'view_card',
    ];
}

function growthTeacherMayPush(bool $studentOptIn): bool
{
    return $studentOptIn;
}

/**
 * Скрыто ли задание для ученика группы.
 *
 * @param list<int> $hiddenItemIds
 */
function growthTeacherItemHiddenForGroup(int $itemId, array $hiddenItemIds): bool
{
    return in_array($itemId, $hiddenItemIds, true);
}
