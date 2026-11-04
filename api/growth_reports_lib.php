<?php
/**
 * growth_reports_lib.php — «Сообщить об ошибке» и флаг сотрудника.
 * Три жалобы разных учеников, 5% ответивших или один флаг скрывают материал.
 */

require_once __DIR__ . '/growth_quality_lib.php';

function growthReportEntityTable(string $entity): ?string
{
    return match ($entity) {
        'item' => 'pd_items',
        'case' => 'pd_cases',
        'concept' => 'pd_concepts',
        'grade' => null,
        default => null,
    };
}

function growthReportEntityExists(PDO $pdo, string $entity, int $entityId): bool
{
    if ($entity === 'grade') {
        $st = $pdo->prepare('SELECT id FROM pd_attempts WHERE id = ?');
        $st->execute([$entityId]);
        return (bool)$st->fetchColumn();
    }
    $table = growthReportEntityTable($entity);
    if ($table === null || $entityId <= 0) {
        return false;
    }
    $st = $pdo->prepare("SELECT id FROM {$table} WHERE id = ?");
    $st->execute([$entityId]);
    return (bool)$st->fetchColumn();
}

function growthReportAnswerCount(PDO $pdo, string $entity, int $entityId): int
{
    if ($entity !== 'item') {
        return 0;
    }
    $st = $pdo->prepare('SELECT n_answers FROM pd_items WHERE id = ?');
    $st->execute([$entityId]);
    return (int)$st->fetchColumn();
}

/**
 * @param array{entity?:string,entity_id?:int,reason?:string,comment?:string,kind?:string} $input
 * @return array{id:int,status:string,hidden:bool,already:bool}
 */
function growthSubmitReport(PDO $pdo, int $userId, array $input, bool $staff): array
{
    $entity = (string)($input['entity'] ?? '');
    $entityId = (int)($input['entity_id'] ?? 0);
    $reason = (string)($input['reason'] ?? '');
    $comment = trim((string)($input['comment'] ?? ''));
    $kind = (string)($input['kind'] ?? 'report');

    if (!in_array($entity, ['item', 'case', 'concept', 'grade'], true)) {
        throw new InvalidArgumentException('Неизвестная сущность');
    }
    if (!in_array($reason, GROWTH_REPORT_REASONS, true)) {
        throw new InvalidArgumentException('Укажите причину');
    }
    if ($kind === 'flag') {
        if (!$staff) {
            throw new InvalidArgumentException('Флаг доступен сотруднику университета или администратору');
        }
    } elseif ($kind !== 'report' && $kind !== 'appeal') {
        throw new InvalidArgumentException('Неизвестный тип обращения');
    }
    if (!growthReportEntityExists($pdo, $entity, $entityId)) {
        throw new InvalidArgumentException('Материал не найден');
    }

    $dup = $pdo->prepare(
        "SELECT id, status FROM pd_item_reports
         WHERE user_id = ? AND entity = ? AND entity_id = ? AND kind = ?
           AND status IN ('open','rechecking','confirmed')
         LIMIT 1"
    );
    $dup->execute([$userId, $entity, $entityId, $kind === 'flag' ? 'flag' : $kind]);
    $prev = $dup->fetch();
    if ($prev && $kind !== 'flag') {
        return [
            'id' => (int)$prev['id'],
            'status' => (string)$prev['status'],
            'hidden' => false,
            'already' => true,
        ];
    }

    $role = $staff && $kind === 'flag' ? 'teacher' : 'learner';
    $pdo->prepare(
        'INSERT INTO pd_item_reports (user_id, entity, entity_id, reporter_role, kind, reason, comment, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )->execute([
        $userId, $entity, $entityId, $role, $kind, $reason,
        $comment !== '' ? $comment : null,
        'rechecking',
    ]);
    $reportId = (int)$pdo->lastInsertId();

    $distinct = 0;
    if ($kind !== 'flag') {
        $st = $pdo->prepare(
            "SELECT COUNT(DISTINCT user_id) FROM pd_item_reports
             WHERE entity = ? AND entity_id = ? AND kind = 'report' AND reporter_role = 'learner'"
        );
        $st->execute([$entity, $entityId]);
        $distinct = (int)$st->fetchColumn();
    }
    $hide = growthReportShouldHide($kind === 'flag' ? 'flag' : 'report', $distinct, growthReportAnswerCount($pdo, $entity, $entityId));

    $pdo->prepare(
        'INSERT INTO pd_quality_checks (entity, entity_id, gate, passed, reason)
         VALUES (?, ?, ?, 0, ?)'
    )->execute([
        $entity,
        $entityId,
        'recheck',
        $hide
            ? 'Материал скрыт: порог жалоб или флаг сотрудника'
            : 'Жалоба поставлена в перепроверку G3–G5',
    ]);

    if ($hide) {
        $table = growthReportEntityTable($entity);
        if ($table !== null) {
            $pdo->prepare("UPDATE {$table} SET status = 'hidden' WHERE id = ?")->execute([$entityId]);
        }
        $pdo->prepare(
            "UPDATE pd_item_reports SET status = 'confirmed'
             WHERE entity = ? AND entity_id = ? AND status IN ('open','rechecking')"
        )->execute([$entity, $entityId]);
        $pdo->prepare(
            'INSERT INTO pd_library_log (actor_id, entity, entity_id, action, diff)
             VALUES (?, ?, ?, ?, ?)'
        )->execute([
            $userId,
            $entity,
            $entityId,
            'flag',
            json_encode(['status' => 'hidden', 'report_id' => $reportId, 'kind' => $kind], JSON_UNESCAPED_UNICODE),
        ]);
    }

    return [
        'id' => $reportId,
        'status' => $hide ? 'confirmed' : 'rechecking',
        'hidden' => $hide,
        'already' => false,
    ];
}
