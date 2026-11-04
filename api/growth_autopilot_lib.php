<?php
/**
 * growth_autopilot_lib.php — работа преподавателя без преподавателя.
 *
 * Очередь работ: панель из двух-трёх независимых прогонов разных моделей.
 * Спорная работа не получает оценку от модели: уровень не двигается, ученику
 * ставится задание с автопроверкой, и уровень решает его ответ.
 * Апелляция не может снизить уровень.
 * Жалобы: два прогона сверяют материал с источником, материал скрывается при
 * любом сомнении, а вместо скрытого вопроса создаётся новый через ворота G1–G7
 * и выходит на испытательный срок. Рубрики автопилот не меняет.
 *
 * $chat в функциях — подмена модели для тестов: fn(array $messages, bool $second): string.
 */

require_once __DIR__ . '/growth_learn_lib.php';
require_once __DIR__ . '/growth_task_lib.php';
require_once __DIR__ . '/growth_quality_lib.php';
require_once __DIR__ . '/growth_reports_lib.php';
require_once __DIR__ . '/growth_stats_lib.php';

const GROWTH_AUTOPILOT_WAIT_HOURS = 72;
const GROWTH_AUTOPILOT_RAISE_MIN = 0.1;
/** Вес оценки панели: agreement 0.5 в growthAttemptWeight даёт 0.25, как у второй модели. */
const GROWTH_AUTOPILOT_PANEL_AGREEMENT = 0.5;
const GROWTH_AUTOPILOT_REPLACE_LIMIT = 2;

// ── Правила без БД и без модели ─────────────────────────────────────────────

/**
 * @param string $kind appeal | low_agreement | open
 * @param list<list<array<string,mixed>>>|null $runs
 * @return array{action:string,reason:string,score?:?float,agreement?:float,criteria?:list<array>}
 */
function growthAutopilotDecide(string $kind, bool $aiReady, ?array $runs, string $answer, ?float $prevScore, float $ageHours): array
{
    if (!$aiReady || !is_array($runs) || count($runs) < 2) {
        return $ageHours + 1e-9 >= GROWTH_AUTOPILOT_WAIT_HOURS
            ? ['action' => 'retest', 'reason' => 'ai_unavailable']
            : ['action' => 'wait', 'reason' => 'ai_unavailable'];
    }
    $decision = growthDecideGrade($runs, $answer, $kind !== 'open');
    if (!empty($decision['queue']) || $decision['score'] === null) {
        return ['action' => 'retest', 'reason' => 'panel_split', 'criteria' => $decision['criteria']];
    }
    $out = [
        'score' => (float)$decision['score'],
        'agreement' => $kind === 'open' ? (float)$decision['agreement'] : GROWTH_AUTOPILOT_PANEL_AGREEMENT,
        'criteria' => $decision['criteria'],
    ];
    if ($kind !== 'appeal') {
        return ['action' => 'grade', 'reason' => 'panel_agreed'] + $out;
    }
    return $out['score'] - (float)$prevScore + 1e-9 >= GROWTH_AUTOPILOT_RAISE_MIN
        ? ['action' => 'raise', 'reason' => 'appeal_accepted'] + $out
        : ['action' => 'uphold', 'reason' => 'appeal_rejected'] + $out;
}

function growthAutopilotMessage(string $action, string $reason, bool $hasRetest = true): string
{
    $retest = $hasRetest
        ? 'В повторения добавлен вопрос с автопроверкой: уровень изменится по вашему ответу.'
        : 'Вопроса с автопроверкой по этой теме пока нет, поэтому работа не засчитана.';
    return match ($action) {
        'grade' => 'Работа оценена: модели сошлись. Разбор сохранён, уровень обновлён.',
        'raise' => 'Апелляция принята: повторная проверка дала более высокую оценку. Уровень поднят.',
        'uphold' => 'Апелляция рассмотрена: повторная проверка не дала более высокой оценки. Оценка и уровень не изменились.',
        'retest' => ($reason === 'panel_split'
            ? 'Модели разошлись в оценке, поэтому она не засчитана и уровень не изменился. '
            : 'Проверить работу моделями не удалось, поэтому она не засчитана и уровень не изменился. ') . $retest,
        default => '',
    };
}

/**
 * @param list<array{id:int,payload:mixed,attempted?:int}> $rows
 */
function growthAutopilotPickRetest(array $rows, int $excludeItemId): ?int
{
    $best = null;
    foreach ($rows as $row) {
        $id = (int)$row['id'];
        $payload = is_array($row['payload'] ?? null) ? $row['payload'] : growthAutopilotJson($row['payload'] ?? null);
        if ($id === $excludeItemId || empty($payload['options']) || !is_array($payload['options'])) {
            continue;
        }
        $seen = (int)($row['attempted'] ?? 0);
        if ($best === null || $seen < $best[1]) {
            $best = [$id, $seen];
        }
    }
    return $best[0] ?? null;
}

function growthAutopilotJson(mixed $value): array
{
    if (is_array($value)) {
        return $value;
    }
    $decoded = json_decode((string)$value, true);
    return is_array($decoded) ? $decoded : [];
}

/**
 * Жалоба отклоняется, только если оба прогона подтвердили материал.
 *
 * @param list<array{ok?:mixed,problem?:mixed}|null> $runs
 * @return array{action:string,problem:string}
 */
function growthAutopilotRecheckDecide(array $runs): array
{
    if (count($runs) < 2 || in_array(null, $runs, true)) {
        return ['action' => 'wait', 'problem' => ''];
    }
    foreach ($runs as $run) {
        if (($run['ok'] ?? null) !== true) {
            return ['action' => 'hide', 'problem' => mb_substr(trim((string)($run['problem'] ?? '')), 0, 300)];
        }
    }
    return ['action' => 'reject', 'problem' => ''];
}

// ── База: журнал и очередь ──────────────────────────────────────────────────

function growthAutopilotLog(PDO $pdo, ?int $userId, string $kind, string $message, ?int $attemptId = null, ?int $itemId = null, array $detail = []): void
{
    $pdo->prepare(
        'INSERT INTO pd_autopilot_events (user_id, kind, attempt_id, item_id, message, detail)
         VALUES (?, ?, ?, ?, ?, ?)'
    )->execute([
        $userId, $kind, $attemptId, $itemId, $message,
        $detail ? json_encode($detail, JSON_UNESCAPED_UNICODE) : null,
    ]);
}

/** @return list<array{id:int,kind:string,message:string,created_at:string}> */
function growthAutopilotFeed(PDO $pdo, int $userId, int $limit = 5): array
{
    $st = $pdo->prepare(
        'SELECT id, kind, message, created_at FROM pd_autopilot_events
         WHERE user_id = ? ORDER BY id DESC LIMIT ' . max(1, $limit)
    );
    $st->execute([$userId]);
    return array_map(static fn($r) => ['id' => (int)$r['id']] + $r, $st->fetchAll());
}

/** @return list<string> */
function growthLearnerSecrets(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare('SELECT first_name, last_name, email FROM users WHERE id = ?');
    $st->execute([$userId]);
    $row = $st->fetch() ?: [];
    $first = trim((string)($row['first_name'] ?? ''));
    $last = trim((string)($row['last_name'] ?? ''));
    return array_values(array_filter(
        [$first, $last, trim($first . ' ' . $last), trim((string)($row['email'] ?? '')), (string)$userId],
        static fn($s) => $s !== ''
    ));
}

/**
 * Прогоны панели. Первый — основная модель, второй — запасная, третий нужен при расхождении.
 *
 * @return list<list<array<string,mixed>>>
 */
function growthAutopilotPanel(PDO $pdo, int $userId, array $messages, ?callable $chat = null): array
{
    $runs = [];
    $want = 2;
    $calls = 0;
    while (count($runs) < $want && $calls < 4) {
        $second = $calls % 2 === 1;
        $calls++;
        $text = $chat
            ? (string)$chat($messages, $second)
            : growthLearnerGroqChat($pdo, $userId, $messages, 'autopilot', 0.2, $second);
        $run = growthNormalizeGradeRun(llmParseJson($text));
        if ($run) {
            $runs[] = $run;
            $want = growthGradeRunsNeeded($runs);
        }
    }
    return $runs;
}

function growthAutopilotScheduleRetest(PDO $pdo, int $userId, array $item, string $clock): ?int
{
    $st = $pdo->prepare(
        "SELECT i.id, i.payload,
                (SELECT COUNT(*) FROM pd_attempts a WHERE a.item_id = i.id AND a.user_id = ?) AS attempted
         FROM pd_items i
         WHERE i.status IN ('live','probation')
           AND (i.skill_id = ? OR (i.concept_id IS NOT NULL AND i.concept_id = ?))
         ORDER BY i.status = 'live' DESC, i.id
         LIMIT 60"
    );
    $st->execute([$userId, (int)$item['skill_id'], $item['concept_id'] ?? 0]);
    $pick = growthAutopilotPickRetest($st->fetchAll(), (int)$item['id']);
    if ($pick === null) {
        return null;
    }
    $pdo->prepare(
        "INSERT INTO pd_review_cards (user_id, item_id, concept_id, source, step, due_at)
         VALUES (?, ?, ?, 'error', 0, ?)
         ON DUPLICATE KEY UPDATE due_at = VALUES(due_at), source = 'error'"
    )->execute([$userId, $pick, $item['concept_id'] ?? null, $clock]);
    return $pick;
}

/**
 * Решает одну работу из очереди. Модель зовётся до транзакции.
 *
 * @param array<string,mixed> $row строка growthAutopilotQueueRows
 * @return array{action:string,reason:string,message?:string}
 */
function growthAutopilotResolve(PDO $pdo, array $row, ?callable $chat = null, string $now = 'now'): array
{
    $userId = (int)$row['user_id'];
    $attemptId = (int)$row['attempt_id'];
    $clock = $now === 'now' ? date('Y-m-d H:i:s') : $now;
    $kind = (string)$row['kind'];
    $item = growthLoadItem($pdo, (int)$row['item_id']);
    $stored = growthAutopilotJson($row['answer']);
    $text = trim((string)($stored['text'] ?? (is_string($row['answer']) ? $row['answer'] : '')));
    $ageHours = max(0.0, (strtotime($clock) - strtotime((string)$row['created_at'])) / 3600);

    if (!$item || !in_array($item['status'], ['live', 'probation'], true) || $text === '') {
        $message = 'Задание снято с курса, поэтому работа не повлияла на уровень.';
        $pdo->prepare("UPDATE pd_review_queue SET status = 'done' WHERE id = ?")->execute([(int)$row['queue_id']]);
        growthAutopilotLog($pdo, $userId, 'dropped', $message, $attemptId, (int)$row['item_id']);
        return ['action' => 'dropped', 'reason' => 'item_gone', 'message' => $message];
    }

    $aiReady = $chat !== null
        ? !empty(growthConsentGet($pdo, $userId)['ai_ok'])
        : growthTaskAiReady($pdo, $userId);
    $runs = null;
    if ($aiReady) {
        try {
            $built = growthGradeMessages($text, growthItemRubric($item), growthLearnerSecrets($pdo, $userId));
            $runs = growthAutopilotPanel($pdo, $userId, $built['messages'], $chat);
        } catch (LlmNotConfiguredException | LlmQuotaException | RuntimeException $e) {
            $aiReady = false;
        }
    }
    $prev = $row['score'] !== null ? (float)$row['score'] : null;
    $decision = growthAutopilotDecide($kind, $aiReady, $runs, $text, $prev, $ageHours);
    if ($decision['action'] === 'wait') {
        return $decision;
    }

    $own = !$pdo->inTransaction();
    if ($own) {
        $pdo->beginTransaction();
    }
    try {
        $retestId = null;
        if ($decision['action'] === 'retest') {
            $retestId = growthAutopilotScheduleRetest($pdo, $userId, $item, $clock);
        }
        if (in_array($decision['action'], ['grade', 'raise'], true)) {
            growthAutopilotApplyGrade($pdo, $row, $item, $stored, $text, $decision, $clock);
        }
        $pdo->prepare("UPDATE pd_review_queue SET status = 'done' WHERE id = ?")->execute([(int)$row['queue_id']]);
        if ($kind === 'appeal') {
            $pdo->prepare(
                "UPDATE pd_item_reports SET status = ?
                 WHERE entity = 'grade' AND entity_id = ? AND status IN ('open','rechecking')"
            )->execute([$decision['action'] === 'raise' ? 'confirmed' : 'rejected', $attemptId]);
        }
        $message = growthAutopilotMessage($decision['action'], $decision['reason'], $retestId !== null);
        growthAutopilotLog($pdo, $userId, $decision['action'], $message, $attemptId, (int)$item['id'], [
            'reason' => $decision['reason'],
            'score' => $decision['score'] ?? null,
            'previous_score' => $prev,
            'retest_item_id' => $retestId,
        ]);
        if ($own) {
            $pdo->commit();
        }
    } catch (Throwable $e) {
        if ($own && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
    return $decision + ['message' => $message, 'retest_item_id' => $retestId];
}

/** Апелляция только поднимает уровень. Оценка панели идёт с весом 0.25. */
function growthAutopilotApplyGrade(PDO $pdo, array $row, array $item, array $stored, string $text, array $decision, string $clock): void
{
    $userId = (int)$row['user_id'];
    $skillId = (int)($item['concept_skill_id'] ?: $item['skill_id']);
    $mastery = growthLoadMastery($pdo, $userId, $skillId);
    $applied = growthApplyAnswer(
        $mastery,
        ['difficulty' => (float)$item['difficulty'], 'status' => $item['status'], 'n_answers' => (int)$item['n_answers']],
        (float)$decision['score'],
        (string)($row['phase'] ?: 'case'),
        max(1, min(3, (int)($row['confidence'] ?: 2))),
        0,
        'llm',
        (float)$decision['agreement']
    );
    $isAppeal = $decision['action'] === 'raise';
    if ($isAppeal) {
        $applied['p'] = max((float)$mastery['p'], (float)$applied['p']);
        $applied['theta'] = max((float)$mastery['theta'], (float)$applied['theta']);
        $applied['n'] = (int)$mastery['n'];
        $applied['counted'] = false;
        $applied['review'] = null;
    }
    $pdo->prepare(
        "UPDATE pd_attempts SET score = ?, grade_source = 'llm', weight = ?, answer = ? WHERE id = ?"
    )->execute([
        $decision['score'],
        $applied['weight'],
        json_encode(['text' => $text, 'criteria' => $decision['criteria'] ?? []] + $stored, JSON_UNESCAPED_UNICODE),
        (int)$row['attempt_id'],
    ]);
    growthSaveMastery($pdo, $userId, $skillId, $applied);
    if (!empty($applied['counted'])) {
        $pdo->prepare('UPDATE pd_items SET difficulty_elo = ?, n_answers = n_answers + 1 WHERE id = ?')
            ->execute([$applied['difficulty'], (int)$item['id']]);
    }
    if (!empty($applied['review'])) {
        growthUpsertReview($pdo, $userId, $item, $applied['review'], $clock, false);
    }
}

/** @return list<array<string,mixed>> */
function growthAutopilotQueueRows(PDO $pdo, int $limit, ?int $attemptId = null): array
{
    $where = $attemptId !== null ? 'AND q.attempt_id = ?' : '';
    $st = $pdo->prepare(
        "SELECT q.id AS queue_id, q.attempt_id, q.kind, q.reason, q.created_at,
                a.user_id, a.item_id, a.answer, a.score, a.phase, a.confidence
         FROM pd_review_queue q
         JOIN pd_attempts a ON a.id = q.attempt_id
         WHERE q.status = 'open' {$where}
         ORDER BY q.kind = 'appeal' DESC, q.id ASC
         LIMIT " . max(1, $limit)
    );
    $st->execute($attemptId !== null ? [$attemptId] : []);
    return $st->fetchAll();
}

/** @return array{grade:int,raise:int,uphold:int,retest:int,wait:int,dropped:int} */
function growthAutopilotRunQueue(PDO $pdo, int $limit = 50, ?callable $chat = null, string $now = 'now'): array
{
    $summary = ['grade' => 0, 'raise' => 0, 'uphold' => 0, 'retest' => 0, 'wait' => 0, 'dropped' => 0];
    foreach (growthAutopilotQueueRows($pdo, $limit) as $row) {
        $summary[growthAutopilotResolve($pdo, $row, $chat, $now)['action']]++;
    }
    return $summary;
}

/**
 * Апелляция при нажатии кнопки. Если модель недоступна, работу заберёт крон.
 *
 * @return array{action:string,reason:string,message?:string}|null
 */
function growthAutopilotAppeal(PDO $pdo, int $userId, int $attemptId, ?callable $chat = null): ?array
{
    $st = $pdo->prepare('SELECT id FROM pd_attempts WHERE id = ? AND user_id = ? AND score IS NOT NULL');
    $st->execute([$attemptId, $userId]);
    if (!$st->fetchColumn()) {
        return null;
    }
    growthAutopilotEnqueue($pdo, $attemptId, 'appeal', 'appeal');
    $rows = growthAutopilotQueueRows($pdo, 1, $attemptId);
    return $rows ? growthAutopilotResolve($pdo, $rows[0], $chat) : null;
}

// ── Застрявшие темы ─────────────────────────────────────────────────────────

/** Пауза кончилась: тема снова активна, по слабым понятиям ставятся повторения. */
function growthAutopilotUnstick(PDO $pdo, string $now = 'now'): int
{
    $clock = $now === 'now' ? date('Y-m-d H:i:s') : $now;
    $st = $pdo->prepare(
        "SELECT p.user_id, p.topic_id, s.name_ru
         FROM pd_topic_progress p
         JOIN pd_topics t ON t.id = p.topic_id
         JOIN pd_skills s ON s.id = t.skill_id
         WHERE p.status = 'stuck' AND (p.resume_at IS NULL OR p.resume_at <= ?)
         LIMIT 500"
    );
    $st->execute([$clock]);
    $done = 0;
    foreach ($st->fetchAll() as $row) {
        $userId = (int)$row['user_id'];
        $topicId = (int)$row['topic_id'];
        $scheduled = 0;
        foreach (growthTopicConceptPs($pdo, $userId, $topicId) as $conceptId => $p) {
            if ($p >= GROWTH_ADVANCE_P || $scheduled >= 3) {
                continue;
            }
            $items = $pdo->prepare(
                "SELECT id, skill_id, concept_id FROM pd_items
                 WHERE concept_id = ? AND status IN ('live','probation') ORDER BY id LIMIT 1"
            );
            $items->execute([$conceptId]);
            $item = $items->fetch();
            if ($item && growthAutopilotScheduleRetest($pdo, $userId, $item + ['id' => 0], $clock) !== null) {
                $scheduled++;
            }
        }
        $pdo->prepare(
            "UPDATE pd_topic_progress SET status = 'active', step = 'lesson', test_fails = 0, resume_at = NULL
             WHERE user_id = ? AND topic_id = ?"
        )->execute([$userId, $topicId]);
        growthAutopilotLog(
            $pdo,
            $userId,
            'unstuck',
            'Тема «' . $row['name_ru'] . '» снова открыта. Начните с урока'
                . ($scheduled > 0 ? ' и повторений по слабым понятиям: их ' . $scheduled . '.' : '.'),
            null,
            null,
            ['topic_id' => $topicId, 'scheduled' => $scheduled]
        );
        $done++;
    }
    return $done;
}

// ── Жалобы и замена заданий ─────────────────────────────────────────────────

function growthAutopilotEntityText(PDO $pdo, string $entity, int $entityId): ?array
{
    $sql = match ($entity) {
        'item' => 'SELECT e.prompt AS body, e.payload AS extra, e.status, d.raw_text FROM pd_items e LEFT JOIN pd_source_docs d ON d.id = e.source_doc_id WHERE e.id = ?',
        'case' => "SELECT CONCAT_WS('\n', e.context, e.problem, e.method, e.result, e.what_went_wrong) AS body, NULL AS extra, e.status, d.raw_text FROM pd_cases e LEFT JOIN pd_source_docs d ON d.id = e.source_doc_id WHERE e.id = ?",
        'concept' => "SELECT CONCAT_WS('\n', e.problem, e.concept, e.example, e.typical_mistake) AS body, NULL AS extra, e.status, d.raw_text FROM pd_concepts e LEFT JOIN pd_source_docs d ON d.id = e.source_doc_id WHERE e.id = ?",
        default => null,
    };
    if ($sql === null) {
        return null;
    }
    $st = $pdo->prepare($sql);
    $st->execute([$entityId]);
    return $st->fetch() ?: null;
}

/** В проверку идут материал и причина. Свободный текст жалобы модели не передаётся: там могут быть личные данные. */
function growthAutopilotRecheckMessages(array $material, string $reason): array
{
    $body = (string)$material['body'];
    if (!empty($material['extra'])) {
        $body .= "\n" . json_encode(growthAutopilotJson($material['extra']), JSON_UNESCAPED_UNICODE);
    }
    $source = trim((string)($material['raw_text'] ?? ''));
    return [
        ['role' => 'system', 'content' => 'Ты проверяешь учебный материал по жалобе ученика. Ответь одним JSON: {"ok": true или false, "problem": "кратко, что не так"}. '
            . 'ok=true только если материал фактически верен, понятен и в тесте ровно один верный ответ. Сомневаешься — ok=false.'],
        ['role' => 'user', 'content' => "Причина жалобы: {$reason}\nМатериал:\n{$body}\n"
            . ($source !== '' ? "Источник:\n" . mb_substr($source, 0, 6000) : 'Источника нет: проверь по общим знаниям.')],
    ];
}

/** @return array{checked:int,rejected:int,hidden:int,replaced:int,wait:int} */
function growthAutopilotRecheckReports(PDO $pdo, int $limit = 20, ?callable $chat = null): array
{
    $summary = ['checked' => 0, 'rejected' => 0, 'hidden' => 0, 'replaced' => 0, 'wait' => 0];
    $st = $pdo->query(
        "SELECT entity, entity_id, MIN(reason) AS reason
         FROM pd_item_reports
         WHERE status IN ('open','rechecking') AND entity IN ('item','case','concept') AND kind = 'report'
         GROUP BY entity, entity_id
         ORDER BY MIN(id)
         LIMIT " . max(1, $limit)
    );
    foreach ($st->fetchAll() as $report) {
        $entity = (string)$report['entity'];
        $entityId = (int)$report['entity_id'];
        $material = growthAutopilotEntityText($pdo, $entity, $entityId);
        if (!$material) {
            continue;
        }
        $summary['checked']++;
        $messages = growthAutopilotRecheckMessages($material, (string)$report['reason']);
        $runs = [];
        foreach ([false, true] as $second) {
            try {
                $raw = $chat
                    ? (string)$chat($messages, $second)
                    : llmChat($messages, 0.1, 400, ['json_mode' => true, 'purpose' => 'autopilot_recheck', 'fallback_only' => $second]);
                $parsed = llmParseJson($raw);
                $runs[] = is_array($parsed) ? $parsed : null;
            } catch (LlmNotConfiguredException | LlmQuotaException | RuntimeException $e) {
                $runs[] = null;
            }
        }
        $decision = growthAutopilotRecheckDecide($runs);
        if ($decision['action'] === 'wait') {
            $summary['wait']++;
            continue;
        }
        $hide = $decision['action'] === 'hide';
        $table = growthReportEntityTable($entity);
        if ($hide && $table !== null) {
            $pdo->prepare("UPDATE {$table} SET status = 'hidden' WHERE id = ?")->execute([$entityId]);
        }
        $reporters = $pdo->prepare(
            "SELECT DISTINCT user_id FROM pd_item_reports
             WHERE entity = ? AND entity_id = ? AND status IN ('open','rechecking')"
        );
        $reporters->execute([$entity, $entityId]);
        $users = array_map('intval', $reporters->fetchAll(PDO::FETCH_COLUMN));
        $pdo->prepare(
            "UPDATE pd_item_reports SET status = ?
             WHERE entity = ? AND entity_id = ? AND status IN ('open','rechecking')"
        )->execute([$hide ? 'confirmed' : 'rejected', $entity, $entityId]);
        $pdo->prepare(
            "INSERT INTO pd_quality_checks (entity, entity_id, gate, checker_model, passed, reason)
             VALUES (?, ?, 'recheck', 'autopilot', ?, ?)"
        )->execute([$entity, $entityId, $hide ? 0 : 1, $hide ? ($decision['problem'] ?: 'Проверка не подтвердила материал') : 'Оба прогона подтвердили материал']);
        $pdo->prepare(
            "INSERT INTO pd_library_log (actor_id, entity, entity_id, action, diff) VALUES (NULL, ?, ?, 'flag', ?)"
        )->execute([$entity, $entityId, json_encode(['autopilot' => $decision['action'], 'problem' => $decision['problem']], JSON_UNESCAPED_UNICODE)]);
        $message = $hide
            ? 'Жалоба подтвердилась: материал скрыт.'
            : 'Жалоба проверена: две независимые проверки не нашли ошибки, материал оставлен.';
        foreach ($users as $userId) {
            growthAutopilotLog($pdo, $userId, $hide ? 'report_confirmed' : 'report_rejected', $message, null, $entity === 'item' ? $entityId : null);
        }
        if ($hide) {
            $summary['hidden']++;
            if ($entity === 'item' && growthAutopilotReplaceItem($pdo, $entityId, $decision['problem'], $chat) !== null) {
                $summary['replaced']++;
            }
        } else {
            $summary['rejected']++;
        }
    }
    return $summary;
}

/**
 * Кандидат на замену из ответов моделей. Автор не видит слепые прогоны, а прогоны не видят ключ.
 *
 * @param array<string,mixed> $generated
 * @param list<array<string,mixed>> $blind
 * @param array<string,mixed> $old
 */
function growthAutopilotBuildCandidate(array $generated, array $blind, array $old): array
{
    $answers = array_map(static fn($b) => (string)($b['answer'] ?? ''), $blind);
    [$nCorrect, $idx] = growthCorrectOption(is_array($generated['options'] ?? null) ? $generated['options'] : []);
    $keyId = $nCorrect === 1 && $idx !== null ? (string)($generated['options'][$idx]['id'] ?? '') : '';
    $last = $blind ? $blind[count($blind) - 1] : [];
    return [
        'target' => 'item',
        'payload' => [
            'type' => (string)$old['type'],
            'prompt' => trim((string)($generated['prompt'] ?? '')),
            'options' => is_array($generated['options'] ?? null) ? $generated['options'] : [],
            'bloom_level' => (int)$old['bloom_level'],
            'difficulty_elo' => (float)$old['difficulty_elo'],
        ],
        'evidence' => is_array($generated['evidence'] ?? null) ? $generated['evidence'] : [],
        'derivation' => (string)($old['derivation'] ?: 'summary'),
        'usage_mode' => 'summary_link',
        'license_code' => (string)($old['license_code'] ?? ''),
        'attribution_text' => (string)($old['attribution_text'] ?? ''),
        'source_url' => (string)($old['source_url'] ?? ''),
        'critic' => is_array($generated['critic'] ?? null) ? $generated['critic'] : null,
        'cross' => [
            'scores' => is_array($last['scores'] ?? null) ? $last['scores'] : null,
            'key_agrees' => $keyId !== '' && $answers !== [] && !array_diff($answers, [$keyId]),
        ],
        'blind_answers' => $answers,
    ];
}

/**
 * Новый вопрос вместо скрытого: только из источника, только через G1–G7, на испытательный срок.
 * Нет источника, не прошёл ворота или кончился лимит — вопрос просто остаётся скрытым.
 */
function growthAutopilotReplaceItem(PDO $pdo, int $itemId, string $problem, ?callable $chat = null): ?int
{
    $st = $pdo->prepare(
        'SELECT i.*, d.raw_text FROM pd_items i LEFT JOIN pd_source_docs d ON d.id = i.source_doc_id WHERE i.id = ?'
    );
    $st->execute([$itemId]);
    $old = $st->fetch();
    $payload = $old ? growthAutopilotJson($old['payload']) : [];
    $source = trim((string)($old['raw_text'] ?? ''));
    if (!$old || empty($payload['options']) || $source === '' || (int)$old['replace_attempts'] >= GROWTH_AUTOPILOT_REPLACE_LIMIT) {
        growthAutopilotLog($pdo, null, 'replace_skipped', 'Замена не создана: нет источника, вопроса с вариантами или лимит исчерпан.', null, $itemId);
        return null;
    }
    $pdo->prepare('UPDATE pd_items SET replace_attempts = replace_attempts + 1 WHERE id = ?')->execute([$itemId]);
    $ask = static function (array $messages, bool $second) use ($chat): array {
        $raw = $chat
            ? (string)$chat($messages, $second)
            : llmChat($messages, 0.3, 1200, ['json_mode' => true, 'purpose' => 'autopilot_replace', 'fallback_only' => $second]);
        $parsed = llmParseJson($raw);
        return is_array($parsed) ? $parsed : [];
    };
    $scoreKeys = implode(', ', GROWTH_CRITIC_KEYS);
    try {
        $generated = $ask([
            ['role' => 'system', 'content' => 'Составь по источнику один тестовый вопрос на русском. Ответь одним JSON: prompt, options[{id,text,correct}], '
                . 'evidence{prompt,key} — точные подстроки источника, critic{' . $scoreKeys . '} — числа 1–5. Ровно один correct=true, варианты близкой длины.'],
            ['role' => 'user', 'content' => "Старый вопрос снят: {$problem}\nНе повторяй его:\n{$old['prompt']}\nИсточник:\n" . mb_substr($source, 0, 6000)],
        ], false);
        $shown = array_map(
            static fn($o) => ['id' => $o['id'] ?? '', 'text' => $o['text'] ?? ''],
            is_array($generated['options'] ?? null) ? $generated['options'] : []
        );
        $blindMessages = [
            ['role' => 'system', 'content' => 'Реши вопрос только по источнику и оцени его качество. Ответь одним JSON: answer — id варианта, scores{' . $scoreKeys . '} — числа 1–5.'],
            ['role' => 'user', 'content' => json_encode(['prompt' => $generated['prompt'] ?? '', 'options' => $shown], JSON_UNESCAPED_UNICODE) . "\nИсточник:\n" . mb_substr($source, 0, 6000)],
        ];
        $blind = [$ask($blindMessages, false), $ask($blindMessages, true)];
    } catch (LlmNotConfiguredException | LlmQuotaException | RuntimeException $e) {
        growthAutopilotLog($pdo, null, 'replace_skipped', 'Замена отложена: модель недоступна.', null, $itemId);
        return null;
    }
    $candidate = growthAutopilotBuildCandidate($generated, $blind, $old);
    $existing = [];
    $peers = $pdo->prepare('SELECT prompt FROM pd_items WHERE skill_id = ? AND id <> ? LIMIT 200');
    $peers->execute([(int)$old['skill_id'], $itemId]);
    foreach ($peers->fetchAll(PDO::FETCH_COLUMN) as $prompt) {
        $existing[] = ['hash' => growthContentHash((string)$prompt), 'simhash' => growthSimhash((string)$prompt)];
    }
    $evaluation = growthQualityEvaluate($candidate, $source, $existing);
    if (!$evaluation['passed']) {
        growthAutopilotLog($pdo, null, 'replace_rejected', 'Замена не прошла ворота: ' . growthQualityFailedReason($evaluation), null, $itemId);
        return null;
    }
    $pdo->prepare(
        "INSERT INTO pd_items (skill_id, concept_id, case_id, variant_of, rubric_id, type, prompt, payload, difficulty_elo,
            bloom_level, status, origin, est_minutes, source_doc_id, source_url, license_code, derivation, attribution_text)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'probation', 'llm', ?, ?, ?, ?, ?, ?)"
    )->execute([
        $old['skill_id'], $old['concept_id'], $old['case_id'], $itemId, $old['rubric_id'], $old['type'],
        $candidate['payload']['prompt'],
        json_encode(['options' => $candidate['payload']['options']], JSON_UNESCAPED_UNICODE),
        $old['difficulty_elo'], $old['bloom_level'], $old['est_minutes'], $old['source_doc_id'],
        $old['source_url'], $old['license_code'], $old['derivation'], $old['attribution_text'],
    ]);
    $newId = (int)$pdo->lastInsertId();
    $pdo->prepare(
        "INSERT INTO pd_library_log (actor_id, entity, entity_id, action, diff) VALUES (NULL, 'item', ?, 'create', ?)"
    )->execute([$newId, json_encode(['autopilot' => 'replace', 'from' => $itemId], JSON_UNESCAPED_UNICODE)]);
    growthAutopilotLog($pdo, null, 'replaced', 'Создана замена скрытого вопроса, она на испытательном сроке.', null, $newId, ['from' => $itemId]);
    return $newId;
}

function growthAutopilotRun(PDO $pdo, int $limit = 50, ?callable $chat = null, string $now = 'now'): array
{
    return [
        'queue' => growthAutopilotRunQueue($pdo, $limit, $chat, $now),
        'unstuck' => growthAutopilotUnstick($pdo, $now),
        'reports' => growthAutopilotRecheckReports($pdo, 20, $chat),
    ];
}
