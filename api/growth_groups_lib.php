<?php
/**
 * growth_groups_lib.php — группы, назначения и очередь кабинета.
 * Правила — в growth_teacher_lib.php. Здесь только запись и чтение.
 */

require_once __DIR__ . '/growth_teacher_lib.php';
require_once __DIR__ . '/growth_quality_lib.php';

function growthTeacherIsStaff(PDO $pdo, int $userId): bool
{
    $platform = function_exists('canPlatformAdmin') && canPlatformAdmin($userId);
    $role = null;
    if (function_exists('tableColumns') && in_array('role', tableColumns('users'), true)) {
        $st = $pdo->prepare('SELECT role FROM users WHERE id = ?');
        $st->execute([$userId]);
        $value = $st->fetchColumn();
        $role = $value === false ? null : (string)$value;
    }
    return growthRoleCanFlag($role, $platform);
}

function growthTeacherOwnGroup(PDO $pdo, int $teacherId, int $groupId): array
{
    $st = $pdo->prepare('SELECT id, teacher_id, university_id, title, invite_code FROM pd_groups WHERE id = ?');
    $st->execute([$groupId]);
    $row = $st->fetch();
    if (!$row) {
        throw new InvalidArgumentException('Группа не найдена');
    }
    if ((int)$row['teacher_id'] === $teacherId) {
        return $row;
    }
    $platform = function_exists('canPlatformAdmin') && canPlatformAdmin($teacherId);
    if (!$platform) {
        throw new InvalidArgumentException('Это не ваша группа');
    }
    return $row;
}

function growthTeacherCreateGroup(PDO $pdo, int $teacherId, string $title, ?int $universityId = null): array
{
    $title = trim($title);
    if ($title === '') {
        throw new InvalidArgumentException('Нужно название группы');
    }
    if ($universityId === null && function_exists('tableColumns') && in_array('university_id', tableColumns('users'), true)) {
        $st = $pdo->prepare('SELECT university_id FROM users WHERE id = ?');
        $st->execute([$teacherId]);
        $uni = $st->fetchColumn();
        $universityId = $uni !== false && $uni !== null ? (int)$uni : null;
    }
    $code = growthTeacherInviteCode($teacherId . '|' . $title . '|' . microtime(true));
    for ($i = 0; $i < 5; $i++) {
        try {
            $pdo->prepare(
                'INSERT INTO pd_groups (teacher_id, university_id, title, invite_code) VALUES (?, ?, ?, ?)'
            )->execute([$teacherId, $universityId, mb_substr($title, 0, 200), $code]);
            break;
        } catch (PDOException $e) {
            $code = growthTeacherInviteCode($code . $i . microtime(true));
            if ($i === 4) {
                throw $e;
            }
        }
    }
    return [
        'id' => (int)$pdo->lastInsertId(),
        'title' => $title,
        'invite_code' => $code,
    ];
}

function growthTeacherListGroups(PDO $pdo, int $teacherId): array
{
    $st = $pdo->prepare(
        'SELECT g.id, g.title, g.invite_code, COUNT(m.user_id) AS members
         FROM pd_groups g
         LEFT JOIN pd_group_members m ON m.group_id = g.id
         WHERE g.teacher_id = ?
         GROUP BY g.id
         ORDER BY g.id DESC'
    );
    $st->execute([$teacherId]);
    return array_map(static function ($row) {
        return [
            'id' => (int)$row['id'],
            'title' => $row['title'],
            'invite_code' => $row['invite_code'],
            'members' => (int)$row['members'],
        ];
    }, $st->fetchAll());
}

function growthTeacherJoinGroup(PDO $pdo, int $userId, string $code): array
{
    $code = strtoupper(trim($code));
    if ($code === '') {
        throw new InvalidArgumentException('Введите код приглашения');
    }
    $st = $pdo->prepare('SELECT id, title, invite_code FROM pd_groups WHERE invite_code = ?');
    $st->execute([$code]);
    $group = $st->fetch();
    if (!$group) {
        throw new InvalidArgumentException('Код не найден');
    }
    $pdo->prepare(
        'INSERT INTO pd_group_members (group_id, user_id, consent_visible, push_ok)
         VALUES (?, ?, 0, 1)
         ON DUPLICATE KEY UPDATE user_id = user_id'
    )->execute([(int)$group['id'], $userId]);
    return [
        'ok' => true,
        'group_id' => (int)$group['id'],
        'title' => $group['title'],
        'consent_visible' => false,
        'note' => 'Вы в группе. Чтобы преподаватель видел прогресс, включите согласие.',
    ];
}

function growthTeacherSetMemberConsent(PDO $pdo, int $userId, int $groupId, bool $visible, ?bool $pushOk = null): array
{
    $st = $pdo->prepare('SELECT consent_visible, push_ok FROM pd_group_members WHERE group_id = ? AND user_id = ?');
    $st->execute([$groupId, $userId]);
    $row = $st->fetch();
    if (!$row) {
        throw new InvalidArgumentException('Вы не в этой группе');
    }
    $push = $pushOk === null ? (int)$row['push_ok'] : ($pushOk ? 1 : 0);
    $pdo->prepare(
        'UPDATE pd_group_members SET consent_visible = ?, push_ok = ? WHERE group_id = ? AND user_id = ?'
    )->execute([$visible ? 1 : 0, $push, $groupId, $userId]);
    return [
        'ok' => true,
        'group_id' => $groupId,
        'consent_visible' => $visible,
        'push_ok' => (bool)$push,
    ];
}

function growthTeacherMyGroups(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare(
        'SELECT g.id, g.title, g.invite_code, m.consent_visible, m.push_ok
         FROM pd_group_members m
         JOIN pd_groups g ON g.id = m.group_id
         WHERE m.user_id = ?
         ORDER BY g.id DESC'
    );
    $st->execute([$userId]);
    return array_map(static function ($row) {
        return [
            'id' => (int)$row['id'],
            'title' => $row['title'],
            'invite_code' => $row['invite_code'],
            'consent_visible' => (bool)$row['consent_visible'],
            'push_ok' => (bool)$row['push_ok'],
        ];
    }, $st->fetchAll());
}

/** @return list<int> */
function growthTeacherUserGroupIds(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare('SELECT group_id FROM pd_group_members WHERE user_id = ?');
    $st->execute([$userId]);
    return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
}

function growthTeacherPrimaryGroupId(PDO $pdo, int $userId): ?int
{
    $ids = growthTeacherUserGroupIds($pdo, $userId);
    return $ids ? $ids[0] : null;
}

/** @return list<int> */
function growthTeacherHiddenItemIds(PDO $pdo, int $userId): array
{
    $ids = growthTeacherUserGroupIds($pdo, $userId);
    if (!$ids) {
        return [];
    }
    $in = implode(',', array_fill(0, count($ids), '?'));
    $st = $pdo->prepare("SELECT DISTINCT item_id FROM pd_group_item_hides WHERE group_id IN ($in)");
    $st->execute($ids);
    return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
}

function growthTeacherTagQueue(PDO $pdo, int $attemptId, ?int $groupId, string $kind, string $reason): void
{
    $pdo->prepare(
        'UPDATE pd_review_queue SET group_id = ?, kind = ?, reason = ? WHERE attempt_id = ?'
    )->execute([$groupId, $kind, $reason, $attemptId]);
}

function growthTeacherEnqueueAttempt(PDO $pdo, int $attemptId, int $userId, bool $appeal = false, float $agreement = 0.0): void
{
    $groupId = growthTeacherPrimaryGroupId($pdo, $userId);
    $inGroup = $groupId !== null;
    $forCabinet = growthTeacherQueueForCabinet($inGroup, $agreement, $appeal);
    $kind = $appeal ? 'appeal' : ($forCabinet ? 'low_agreement' : 'open');
    $reason = growthTeacherQueueReason($agreement, $appeal);
    $pdo->prepare(
        "INSERT INTO pd_review_queue (attempt_id, group_id, status, kind, reason)
         VALUES (?, ?, 'open', ?, ?)
         ON DUPLICATE KEY UPDATE group_id = VALUES(group_id), kind = VALUES(kind), reason = VALUES(reason), status = 'open'"
    )->execute([$attemptId, $forCabinet ? $groupId : null, $kind, $reason]);
}

function growthTeacherMarkAppeal(PDO $pdo, int $userId, int $attemptId): void
{
    $st = $pdo->prepare('SELECT id FROM pd_attempts WHERE id = ? AND user_id = ?');
    $st->execute([$attemptId, $userId]);
    if (!$st->fetchColumn()) {
        return;
    }
    growthTeacherEnqueueAttempt($pdo, $attemptId, $userId, true, 1.0);
}

function growthTeacherMemberProgress(PDO $pdo, int $userId): array
{
    $levels = [];
    $st = $pdo->prepare(
        'SELECT s.code, m.p
         FROM pd_mastery m
         JOIN pd_skills s ON s.id = m.skill_id
         WHERE m.user_id = ? AND s.parent_id IS NULL
         ORDER BY s.code
         LIMIT 40'
    );
    $st->execute([$userId]);
    foreach ($st->fetchAll() as $row) {
        $levels[(string)$row['code']] = round((float)$row['p'], 3);
    }
    $stuck = $pdo->prepare(
        "SELECT s.name_ru
         FROM pd_topic_progress p
         JOIN pd_topics t ON t.id = p.topic_id
         JOIN pd_skills s ON s.id = t.skill_id
         WHERE p.user_id = ? AND p.status = 'stuck'
         LIMIT 20"
    );
    $stuck->execute([$userId]);
    $stuckNames = $stuck->fetchAll(PDO::FETCH_COLUMN);
    $overdue = $pdo->prepare(
        'SELECT COUNT(*) FROM pd_review_cards WHERE user_id = ? AND due_at < NOW()'
    );
    $overdue->execute([$userId]);
    $cal = $pdo->prepare(
        'SELECT
            SUM(CASE WHEN confidence = 3 AND score >= 1 THEN 1 ELSE 0 END) AS correct,
            SUM(CASE WHEN confidence = 3 THEN 1 ELSE 0 END) AS total
         FROM pd_attempts
         WHERE user_id = ? AND score IS NOT NULL'
    );
    $cal->execute([$userId]);
    $row = $cal->fetch() ?: ['correct' => 0, 'total' => 0];
    return [
        'levels' => $levels,
        'stuck' => array_values($stuckNames),
        'overdue' => (int)$overdue->fetchColumn(),
        'calibration' => ((int)$row['total'] > 0) ? ((int)$row['correct'] / (int)$row['total']) : null,
        'confidence_correct' => (int)$row['correct'],
        'confidence_total' => (int)$row['total'],
    ];
}

function growthTeacherGroupProgress(PDO $pdo, int $teacherId, int $groupId): array
{
    growthTeacherOwnGroup($pdo, $teacherId, $groupId);
    $st = $pdo->prepare(
        'SELECT m.user_id, m.consent_visible, u.name
         FROM pd_group_members m
         JOIN users u ON u.id = m.user_id
         WHERE m.group_id = ?
         ORDER BY u.name'
    );
    $st->execute([$groupId]);
    $members = [];
    $metricRows = [];
    foreach ($st->fetchAll() as $row) {
        $progress = growthTeacherMemberProgress($pdo, (int)$row['user_id']);
        $card = growthTeacherStudentCard([
            'user_id' => (int)$row['user_id'],
            'name' => (string)$row['name'],
            'consent_visible' => (bool)$row['consent_visible'],
        ], $progress);
        $members[] = $card;
        $metricRows[] = [
            'consent_visible' => (bool)$row['consent_visible'],
            'stuck' => count($progress['stuck']),
            'overdue' => $progress['overdue'],
            'confidence_correct' => $progress['confidence_correct'],
            'confidence_total' => $progress['confidence_total'],
        ];
    }
    return [
        'group_id' => $groupId,
        'members' => $members,
        'metrics' => growthTeacherGroupMetrics($metricRows),
    ];
}

function growthTeacherViewStudent(PDO $pdo, int $teacherId, int $groupId, int $studentId): array
{
    growthTeacherOwnGroup($pdo, $teacherId, $groupId);
    $st = $pdo->prepare(
        'SELECT m.user_id, m.consent_visible, u.name
         FROM pd_group_members m
         JOIN users u ON u.id = m.user_id
         WHERE m.group_id = ? AND m.user_id = ?'
    );
    $st->execute([$groupId, $studentId]);
    $row = $st->fetch();
    if (!$row) {
        throw new InvalidArgumentException('Студент не в этой группе');
    }
    $log = growthTeacherAccessLogEntry($teacherId, $studentId, $groupId, 'view_card');
    $pdo->prepare(
        'INSERT INTO pd_teacher_access_log (teacher_id, student_id, group_id, action) VALUES (?, ?, ?, ?)'
    )->execute([$log['teacher_id'], $log['student_id'], $log['group_id'], $log['action']]);
    $progress = growthTeacherMemberProgress($pdo, $studentId);
    return growthTeacherStudentCard([
        'user_id' => (int)$row['user_id'],
        'name' => (string)$row['name'],
        'consent_visible' => (bool)$row['consent_visible'],
    ], $progress) + ['logged' => true];
}

function growthTeacherQueue(PDO $pdo, int $teacherId, int $groupId): array
{
    growthTeacherOwnGroup($pdo, $teacherId, $groupId);
    $st = $pdo->prepare(
        "SELECT q.id, q.attempt_id, q.kind, q.reason, q.status, a.user_id, a.answer, a.agreement, a.item_id, i.prompt, u.name
         FROM pd_review_queue q
         JOIN pd_attempts a ON a.id = q.attempt_id
         JOIN pd_items i ON i.id = a.item_id
         JOIN users u ON u.id = a.user_id
         JOIN pd_group_members m ON m.user_id = a.user_id AND m.group_id = ?
         WHERE q.status = 'open' AND (q.group_id = ? OR q.kind IN ('appeal','low_agreement'))
         ORDER BY q.id ASC
         LIMIT 50"
    );
    $st->execute([$groupId, $groupId]);
    $items = [];
    foreach ($st->fetchAll() as $row) {
        $items[] = [
            'queue_id' => (int)$row['id'],
            'attempt_id' => (int)$row['attempt_id'],
            'kind' => $row['kind'],
            'reason' => $row['reason'],
            'user_id' => (int)$row['user_id'],
            'name' => $row['name'],
            'item_id' => (int)$row['item_id'],
            'prompt' => $row['prompt'],
            'agreement' => $row['agreement'] !== null ? (float)$row['agreement'] : null,
            'answer' => $row['answer'],
        ];
    }
    return ['group_id' => $groupId, 'items' => $items];
}

function growthTeacherGradeAttempt(PDO $pdo, int $teacherId, int $groupId, int $queueId, float $score, array $levels = []): array
{
    growthTeacherOwnGroup($pdo, $teacherId, $groupId);
    $score = max(0.0, min(1.0, $score));
    $st = $pdo->prepare(
        "SELECT q.id, q.attempt_id, a.user_id, a.item_id, i.skill_id, i.concept_id, i.rubric_id, c.skill_id AS concept_skill_id
         FROM pd_review_queue q
         JOIN pd_attempts a ON a.id = q.attempt_id
         JOIN pd_items i ON i.id = a.item_id
         LEFT JOIN pd_concepts c ON c.id = i.concept_id
         JOIN pd_group_members m ON m.user_id = a.user_id AND m.group_id = ?
         WHERE q.id = ? AND q.status = 'open'"
    );
    $st->execute([$groupId, $queueId]);
    $row = $st->fetch();
    if (!$row) {
        throw new InvalidArgumentException('Работы нет в очереди группы');
    }
    $skillId = (int)($row['concept_skill_id'] ?: $row['skill_id']);
    $mastery = null;
    if (function_exists('growthLoadMastery')) {
        $mastery = growthLoadMastery($pdo, (int)$row['user_id'], $skillId);
    } else {
        $mst = $pdo->prepare('SELECT p, theta, n_attempts FROM pd_mastery WHERE user_id = ? AND skill_id = ?');
        $mst->execute([(int)$row['user_id'], $skillId]);
        $mastery = $mst->fetch() ?: ['p' => 0.3, 'theta' => 0.0, 'n_attempts' => 0];
    }
    $applied = growthTeacherApplyGrade((float)$mastery['p'], $score);
    $pdo->prepare(
        "UPDATE pd_attempts
         SET score = ?, grade_source = 'teacher', weight = ?, agreement = 1
         WHERE id = ?"
    )->execute([$score, $applied['weight'], (int)$row['attempt_id']]);
    $pdo->prepare(
        "UPDATE pd_review_queue
         SET status = 'done', reviewer_id = ?, human_levels = ?
         WHERE id = ?"
    )->execute([
        $teacherId,
        $levels ? json_encode($levels, JSON_UNESCAPED_UNICODE) : null,
        $queueId,
    ]);
    $pdo->prepare(
        'INSERT INTO pd_mastery (user_id, skill_id, p, theta, n_attempts, last_seen)
         VALUES (?, ?, ?, ?, 1, NOW())
         ON DUPLICATE KEY UPDATE p = VALUES(p), n_attempts = n_attempts + 1, last_seen = NOW()'
    )->execute([(int)$row['user_id'], $skillId, $applied['p'], (float)($mastery['theta'] ?? 0)]);
    if (!empty($row['rubric_id']) && $levels) {
        foreach ($levels as $criterion => $level) {
            $pdo->prepare(
                'INSERT INTO pd_rubric_anchors (rubric_id, criterion, level, answer_text, source_attempt_id)
                 VALUES (?, ?, ?, ?, ?)'
            )->execute([
                (int)$row['rubric_id'],
                mb_substr((string)$criterion, 0, 80),
                max(0, min(3, (int)$level)),
                'Эталон преподавателя',
                (int)$row['attempt_id'],
            ]);
        }
    } elseif (!empty($row['rubric_id'])) {
        $pdo->prepare(
            'INSERT INTO pd_rubric_anchors (rubric_id, criterion, level, answer_text, source_attempt_id)
             VALUES (?, ?, ?, ?, ?)'
        )->execute([
            (int)$row['rubric_id'],
            'teacher',
            (int)round($score * 3),
            'Эталон преподавателя',
            (int)$row['attempt_id'],
        ]);
    }
    return [
        'ok' => true,
        'attempt_id' => (int)$row['attempt_id'],
        'p' => round($applied['p'], 3),
        'weight' => $applied['weight'],
        'grade_source' => 'teacher',
    ];
}

function growthTeacherFlagItem(PDO $pdo, int $teacherId, int $groupId, int $itemId, string $reason = 'fact_error'): array
{
    growthTeacherOwnGroup($pdo, $teacherId, $groupId);
    $st = $pdo->prepare('SELECT id FROM pd_items WHERE id = ?');
    $st->execute([$itemId]);
    if (!$st->fetchColumn()) {
        throw new InvalidArgumentException('Задание не найдено');
    }
    $pdo->prepare(
        'INSERT INTO pd_item_reports (user_id, entity, entity_id, reporter_role, kind, reason, status)
         VALUES (?, \'item\', ?, \'teacher\', \'flag\', ?, \'rechecking\')'
    )->execute([$teacherId, $itemId, $reason]);
    $pdo->prepare(
        'INSERT INTO pd_group_item_hides (group_id, item_id, teacher_id)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE teacher_id = VALUES(teacher_id)'
    )->execute([$groupId, $itemId, $teacherId]);
    $flags = $pdo->prepare(
        "SELECT COUNT(DISTINCT user_id) FROM pd_item_reports
         WHERE entity = 'item' AND entity_id = ? AND kind = 'flag' AND reporter_role = 'teacher'"
    );
    $flags->execute([$itemId]);
    $n = (int)$flags->fetchColumn();
    $outcome = growthTeacherFlagOutcome($n);
    $pdo->prepare(
        'INSERT INTO pd_quality_checks (entity, entity_id, gate, passed, reason)
         VALUES (\'item\', ?, \'recheck\', 0, ?)'
    )->execute([$itemId, $outcome['reason']]);
    if ($outcome['retire']) {
        $pdo->prepare("UPDATE pd_items SET status = 'retired' WHERE id = ?")->execute([$itemId]);
        $pdo->prepare(
            "UPDATE pd_item_reports SET status = 'confirmed'
             WHERE entity = 'item' AND entity_id = ? AND kind = 'flag'"
        )->execute([$itemId]);
    }
    $pdo->prepare(
        'INSERT INTO pd_library_log (actor_id, entity, entity_id, action, diff)
         VALUES (?, \'item\', ?, \'flag\', ?)'
    )->execute([
        $teacherId,
        $itemId,
        json_encode(['group_id' => $groupId, 'outcome' => $outcome], JSON_UNESCAPED_UNICODE),
    ]);
    return ['ok' => true, 'item_id' => $itemId, 'flags' => $n] + $outcome;
}

function growthTeacherReviseItem(PDO $pdo, int $teacherId, int $groupId, int $itemId, string $prompt, array $payload = []): array
{
    growthTeacherOwnGroup($pdo, $teacherId, $groupId);
    $st = $pdo->prepare(
        'SELECT id, skill_id, concept_id, case_id, rubric_id, type, difficulty_elo, bloom_level, est_minutes
         FROM pd_items WHERE id = ?'
    );
    $st->execute([$itemId]);
    $old = $st->fetch();
    if (!$old) {
        throw new InvalidArgumentException('Задание не найдено');
    }
    $prompt = trim($prompt);
    if ($prompt === '') {
        throw new InvalidArgumentException('Пустой текст задания');
    }
    $rev = growthTeacherItemRevision($itemId);
    $pdo->prepare("UPDATE pd_items SET status = ? WHERE id = ?")->execute([$rev['old_status'], $itemId]);
    $pdo->prepare(
        'INSERT INTO pd_items (skill_id, concept_id, case_id, variant_of, rubric_id, type, prompt, payload,
            difficulty_elo, bloom_level, status, origin, est_minutes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, \'manual\', ?)'
    )->execute([
        $old['skill_id'],
        $old['concept_id'],
        $old['case_id'],
        $rev['variant_of'],
        $old['rubric_id'],
        $old['type'],
        $prompt,
        json_encode($payload ?: new stdClass(), JSON_UNESCAPED_UNICODE),
        $old['difficulty_elo'],
        $old['bloom_level'],
        $rev['new_status'],
        $old['est_minutes'],
    ]);
    $newId = (int)$pdo->lastInsertId();
    $pdo->prepare(
        'INSERT INTO pd_library_log (actor_id, entity, entity_id, action, diff)
         VALUES (?, \'item\', ?, \'revise\', ?)'
    )->execute([
        $teacherId,
        $newId,
        json_encode(['from' => $itemId, 'group_id' => $groupId], JSON_UNESCAPED_UNICODE),
    ]);
    return ['ok' => true, 'old_id' => $itemId, 'new_id' => $newId] + $rev;
}

function growthTeacherAssign(PDO $pdo, int $teacherId, int $groupId, string $title, ?int $topicId, ?string $blockCode, ?string $dueAt): array
{
    growthTeacherOwnGroup($pdo, $teacherId, $groupId);
    $step = growthTeacherAssignStep($title, $topicId, $blockCode, $dueAt);
    $pdo->prepare(
        'INSERT INTO pd_assignments (group_id, topic_id, block_code, title, due_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?)'
    )->execute([
        $groupId,
        $step['topic_id'],
        $step['block_code'],
        $step['title'],
        $step['due_at'],
        $teacherId,
    ]);
    $assignmentId = (int)$pdo->lastInsertId();
    $members = $pdo->prepare('SELECT user_id, push_ok FROM pd_group_members WHERE group_id = ?');
    $members->execute([$groupId]);
    $notified = 0;
    foreach ($members->fetchAll() as $member) {
        if (!(int)$member['push_ok'] || !growthTeacherMayPush(true)) {
            continue;
        }
        if (is_readable(__DIR__ . '/push_helper.php')) {
            require_once __DIR__ . '/push_helper.php';
            if (function_exists('mfSendWebPush')) {
                mfSendWebPush(
                    $pdo,
                    (int)$member['user_id'],
                    'Назначение в «Развитии»',
                    $step['title'],
                    './#growth'
                );
                $notified++;
            }
        }
    }
    return ['ok' => true, 'id' => $assignmentId, 'notified' => $notified] + $step;
}

/** @return list<array> */
function growthTeacherOpenAssignments(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare(
        'SELECT a.id, a.topic_id, a.block_code, a.title, a.due_at
         FROM pd_assignments a
         JOIN pd_group_members m ON m.group_id = a.group_id AND m.user_id = ?
         ORDER BY a.due_at IS NULL, a.due_at, a.id
         LIMIT 20'
    );
    $st->execute([$userId]);
    $out = [];
    foreach ($st->fetchAll() as $row) {
        $out[] = [
            'kind' => 'new',
            'assignment' => true,
            'assignment_id' => (int)$row['id'],
            'topic_id' => $row['topic_id'] !== null ? (int)$row['topic_id'] : null,
            'block_code' => $row['block_code'],
            'title' => $row['title'],
            'due_at' => $row['due_at'],
            'minutes' => 25,
            'value' => 1.0,
            'layer' => 'pro',
        ];
    }
    return $out;
}

function growthTeacherCsv(PDO $pdo, int $teacherId, int $groupId): string
{
    $progress = growthTeacherGroupProgress($pdo, $teacherId, $groupId);
    $lines = [implode(',', growthTeacherCsvHeader())];
    foreach ($progress['members'] as $member) {
        $row = growthTeacherCsvRow([
            'user_id' => $member['user_id'],
            'name' => $member['name'],
            'consent_visible' => $member['consent_visible'],
        ], [
            'levels' => $member['levels'] ?? [],
            'stuck' => $member['stuck'] ?? [],
            'overdue' => $member['overdue'] ?? 0,
        ]);
        $lines[] = implode(',', array_map(static function ($cell) {
            $cell = str_replace('"', '""', (string)$cell);
            return '"' . $cell . '"';
        }, $row));
    }
    return implode("\n", $lines) . "\n";
}

function growthTeacherComplaints(PDO $pdo, int $teacherId, int $groupId): array
{
    growthTeacherOwnGroup($pdo, $teacherId, $groupId);
    $st = $pdo->prepare(
        "SELECT r.id, r.entity, r.entity_id, r.reason, r.status, r.kind
         FROM pd_item_reports r
         JOIN pd_attempts a ON a.item_id = r.entity_id AND r.entity = 'item'
         JOIN pd_group_members m ON m.user_id = a.user_id AND m.group_id = ?
         GROUP BY r.id
         ORDER BY r.id DESC
         LIMIT 30"
    );
    $st->execute([$groupId]);
    return ['items' => $st->fetchAll()];
}
