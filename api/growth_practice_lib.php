<?php
/**
 * growth_practice_lib.php — сохранения симулятора, тренажёра и итога блока.
 *
 * Последствия и ветки считаются в growth_sim_lib.php. Здесь только запись.
 * Разбор по умолчанию — шаблон. Одна фраза Groq добавляется, если вызывающий
 * передал $live и бюджет прохождения ещё не исчерпан. Ошибка модели
 * оставляет шаблон. Общий чат адаптера не вызывается.
 */

require_once __DIR__ . '/growth_sim_fixture.php';
require_once __DIR__ . '/growth_stats_lib.php';

function growthPracticeJson(mixed $value): array
{
    if (is_array($value)) {
        return $value;
    }
    if (!is_string($value) || $value === '') {
        return [];
    }
    $decoded = json_decode($value, true);
    return is_array($decoded) ? $decoded : [];
}

function growthEnsureSimRows(PDO $pdo): void
{
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;
    $st = $pdo->prepare(
        'INSERT INTO pd_sim_scenarios (block_code, code, title, state_graph, param_schema)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE title = VALUES(title), state_graph = VALUES(state_graph), param_schema = VALUES(param_schema)'
    );
    foreach (growthSimScenarios() as $code => $scenario) {
        $st->execute([
            $code,
            $code,
            $scenario['title'],
            json_encode($scenario, JSON_UNESCAPED_UNICODE),
            json_encode($scenario['params'] ?? [], JSON_UNESCAPED_UNICODE),
        ]);
    }
}

function growthPracticeScenario(PDO $pdo, string $code): array
{
    growthEnsureSimRows($pdo);
    $st = $pdo->prepare('SELECT state_graph FROM pd_sim_scenarios WHERE code = ?');
    $st->execute([$code]);
    $graph = growthPracticeJson($st->fetchColumn());
    if (!empty($graph['nodes'])) {
        return $graph;
    }
    $fallback = growthSimScenario($code);
    if ($fallback === null) {
        throw new InvalidArgumentException('Нет такого сценария');
    }
    return $fallback;
}

function growthPracticeLoadRun(PDO $pdo, int $userId, int $runId): array
{
    $st = $pdo->prepare('SELECT id, scenario_code, seed, state_json, llm_calls, finished, debriefed, counted FROM pd_sim_runs WHERE id = ? AND user_id = ?');
    $st->execute([$runId, $userId]);
    $row = $st->fetch();
    if (!$row) {
        throw new InvalidArgumentException('Прохождение не найдено');
    }
    $state = growthPracticeJson($row['state_json']);
    $state['llm_calls'] = (int)$row['llm_calls'];
    $state['finished'] = (bool)$row['finished'];
    $state['debriefed'] = (bool)$row['debriefed'];
    $state['counted'] = (bool)$row['counted'];
    $state['seed'] = (int)$row['seed'];
    return ['id' => (int)$row['id'], 'scenario_code' => (string)$row['scenario_code'], 'state' => $state];
}

function growthPracticeSaveRun(PDO $pdo, int $runId, array $state): void
{
    $pdo->prepare(
        'UPDATE pd_sim_runs
         SET state_json = ?, llm_calls = ?, finished = ?, debriefed = ?, counted = ?
         WHERE id = ?'
    )->execute([
        json_encode($state, JSON_UNESCAPED_UNICODE),
        (int)($state['llm_calls'] ?? 0),
        !empty($state['finished']) ? 1 : 0,
        !empty($state['debriefed']) ? 1 : 0,
        !empty($state['counted']) ? 1 : 0,
        $runId,
    ]);
}

/** Одна фраза разбора. Пустая строка — остаётся шаблон, уровень не ждёт модель. */
function growthPracticeDebriefNote(PDO $pdo, int $userId, array $run, string $template, bool $live): string
{
    if (!$live || !growthSimMayCallLlm($run)) {
        return '';
    }
    try {
        require_once __DIR__ . '/growth_task_lib.php';
        $text = growthLearnerGroqChat($pdo, $userId, [
            ['role' => 'system', 'content' => 'Одна короткая фраза к уже готовому разбору. Цифры и последствия не пересчитывай.'],
            ['role' => 'user', 'content' => mb_substr($template, 0, 1200)],
        ], 'debrief', 0.4);
        $text = trim($text);
        return $text === '' ? '' : mb_substr($text, 0, 400);
    } catch (Throwable $e) {
        return '';
    }
}

function growthPracticeSimStart(PDO $pdo, int $userId, string $code, int $seed, float $p): array
{
    if ($p < 0) {
        $p = growthPracticeLearnerP($pdo, $userId, $code);
    }
    $scenario = growthPracticeScenario($pdo, $code);
    if ($seed <= 0) {
        $seed = random_int(1, 2147483646);
    }
    $state = growthSimStart($scenario, $seed);
    $pdo->prepare(
        'INSERT INTO pd_sim_runs (user_id, scenario_code, seed, state_json, llm_calls, finished, debriefed, counted)
         VALUES (?, ?, ?, ?, 0, 0, 0, 0)'
    )->execute([$userId, $code, $seed, json_encode($state, JSON_UNESCAPED_UNICODE)]);
    $id = (int)$pdo->lastInsertId();
    return growthPracticeSimView($scenario, $state, $p, $id);
}

function growthPracticeSimView(array $scenario, array $state, float $p, int $runId): array
{
    $asked = (int)($state['hint_level'] ?? 0) > 0;
    $view = growthSimPublic($scenario, $state, $asked);
    $view['run_id'] = $runId;
    $view['seed'] = (int)$state['seed'];
    $view['hints_allowed'] = growthSimHintsAllowed($p) && empty($state['finished']) && !$asked;
    return $view;
}

function growthPracticeSimChoose(PDO $pdo, int $userId, int $runId, string $choiceId, bool $askHint, float $p): array
{
    $loaded = growthPracticeLoadRun($pdo, $userId, $runId);
    if ($p < 0) {
        $p = growthPracticeLearnerP($pdo, $userId, $loaded['scenario_code']);
    }
    $scenario = growthPracticeScenario($pdo, $loaded['scenario_code']);
    $hint = ($askHint && growthSimHintsAllowed($p)) ? 1 : 0;
    $state = growthSimChoose($scenario, $loaded['state'], $choiceId, $hint);
    growthPracticeSaveRun($pdo, $runId, $state);
    return growthPracticeSimView($scenario, $state, $p, $runId);
}

function growthPracticeSimHint(PDO $pdo, int $userId, int $runId): array
{
    $loaded = growthPracticeLoadRun($pdo, $userId, $runId);
    $p = growthPracticeLearnerP($pdo, $userId, $loaded['scenario_code']);
    if (!growthSimHintsAllowed($p)) {
        throw new InvalidArgumentException('Подсказки на этом уровне выключены');
    }
    $scenario = growthPracticeScenario($pdo, $loaded['scenario_code']);
    $state = $loaded['state'];
    $state['hint_level'] = max(1, (int)($state['hint_level'] ?? 0));
    growthPracticeSaveRun($pdo, $runId, $state);
    return growthPracticeSimView($scenario, $state, $p, $runId);
}

function growthPracticeSimDebrief(PDO $pdo, int $userId, int $runId, bool $live): array
{
    $loaded = growthPracticeLoadRun($pdo, $userId, $runId);
    $scenario = growthPracticeScenario($pdo, $loaded['scenario_code']);
    $state = $loaded['state'];
    if (!empty($state['debriefed'])) {
        $st = $pdo->prepare('SELECT body, llm_note FROM pd_sim_debriefs WHERE run_id = ?');
        $st->execute([$runId]);
        $prev = $st->fetch() ?: ['body' => '', 'llm_note' => null];
        return growthSimPublic($scenario, $state, false) + [
            'run_id' => $runId,
            'debrief' => (string)$prev['body'],
            'score' => $state['score'] ?? null,
            'weight' => $state['weight'] ?? 0,
        ];
    }
    $template = growthSimDebrief($scenario, $state, []);
    $note = growthPracticeDebriefNote($pdo, $userId, $state, (string)$template['debrief'], $live);
    $final = growthSimDebrief($scenario, $state, $note !== '' ? [$note] : []);
    growthPracticeSaveRun($pdo, $runId, $final);
    $pdo->prepare('INSERT INTO pd_sim_debriefs (run_id, body, llm_note) VALUES (?, ?, ?)')->execute([
        $runId,
        (string)$final['debrief'],
        $note !== '' ? $note : null,
    ]);
    return growthSimPublic($scenario, $final, false) + [
        'run_id' => $runId,
        'seed' => (int)$final['seed'],
        'debrief' => (string)$final['debrief'],
        'score' => $final['score'],
        'weight' => $final['weight'],
    ];
}

function growthPracticeDialogStart(PDO $pdo, int $userId): array
{
    $scenario = growthDialogStakeholder();
    $state = growthDialogStart($scenario);
    $pdo->prepare(
        'INSERT INTO pd_coach_threads (user_id, scenario_code, turns, finished, counted)
         VALUES (?, ?, ?, 0, 0)'
    )->execute([$userId, $scenario['code'], json_encode($state, JSON_UNESCAPED_UNICODE)]);
    return ['thread_id' => (int)$pdo->lastInsertId()] + growthDialogPublic($scenario, $state);
}

function growthPracticeLoadThread(PDO $pdo, int $userId, int $threadId): array
{
    $st = $pdo->prepare('SELECT id, turns, finished, counted, debrief, best_line, worst_line, score FROM pd_coach_threads WHERE id = ? AND user_id = ?');
    $st->execute([$threadId, $userId]);
    $row = $st->fetch();
    if (!$row) {
        throw new InvalidArgumentException('Диалог не найден');
    }
    $state = growthPracticeJson($row['turns']);
    $state['finished'] = (bool)$row['finished'];
    $state['counted'] = (bool)$row['counted'];
    if (!empty($row['debrief'])) {
        $state['debrief'] = (string)$row['debrief'];
        $state['best_line'] = (string)$row['best_line'];
        $state['worst_line'] = (string)$row['worst_line'];
        $state['score'] = $row['score'] !== null ? (float)$row['score'] : null;
    }
    return ['id' => (int)$row['id'], 'state' => $state];
}

function growthPracticeDialogReply(PDO $pdo, int $userId, int $threadId, string $replyId): array
{
    $loaded = growthPracticeLoadThread($pdo, $userId, $threadId);
    $scenario = growthDialogStakeholder();
    $state = growthDialogReply($scenario, $loaded['state'], $replyId);
    $pdo->prepare(
        'UPDATE pd_coach_threads
         SET turns = ?, best_line = ?, worst_line = ?, score = ?, finished = ?, counted = ?, debrief = ?
         WHERE id = ? AND user_id = ?'
    )->execute([
        json_encode($state, JSON_UNESCAPED_UNICODE),
        $state['best_line'] ?? null,
        $state['worst_line'] ?? null,
        $state['score'] ?? null,
        !empty($state['finished']) ? 1 : 0,
        !empty($state['counted']) ? 1 : 0,
        $state['debrief'] ?? null,
        $threadId,
        $userId,
    ]);
    $public = growthDialogPublic($scenario, $state);
    if (!empty($state['finished'])) {
        $public['debrief'] = (string)$state['debrief'];
        $public['best_line'] = (string)($state['best_line'] ?? '');
        $public['worst_line'] = (string)($state['worst_line'] ?? '');
        $public['score'] = $state['score'];
    }
    $public['thread_id'] = $threadId;
    return $public;
}

function growthPracticeInsertBadge(PDO $pdo, int $userId, int $skillId, string $skillCode): int
{
    require_once __DIR__ . '/badges_lib.php';
    ensureUserBadgesSchema($pdo);
    $key = growthBadgeKey($skillCode);
    $meta = json_encode(['skill_id' => $skillId], JSON_UNESCAPED_UNICODE);
    $pdo->prepare(
        'INSERT INTO user_badges (user_id, badge_key, meta_json) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE meta_json = VALUES(meta_json)'
    )->execute([$userId, $key, $meta]);
    $st = $pdo->prepare('SELECT id FROM user_badges WHERE user_id = ? AND badge_key = ?');
    $st->execute([$userId, $key]);
    $badgeId = (int)$st->fetchColumn();
    $pdo->prepare(
        "UPDATE pd_mastery SET status = 'mastered', badge_id = ? WHERE user_id = ? AND skill_id = ?"
    )->execute([$badgeId, $userId, $skillId]);
    return $badgeId;
}

/** @return list<array{skill:string,key:string,badge_id:int}> */
function growthPracticeAwardBlock(PDO $pdo, int $userId, string $blockCode, bool $transfer): array
{
    $topics = $pdo->prepare(
        'SELECT t.id, t.skill_id, s.code
         FROM pd_topics t
         JOIN pd_blocks b ON b.id = t.block_id
         JOIN pd_skills s ON s.id = t.skill_id
         WHERE b.code = ?'
    );
    $topics->execute([$blockCode]);
    $awarded = [];
    $concepts = $pdo->prepare(
        'SELECT c.skill_id, m.p
         FROM pd_concepts c
         LEFT JOIN pd_mastery m ON m.skill_id = c.skill_id AND m.user_id = ?
         WHERE c.topic_id = ?'
    );
    $attempts = $pdo->prepare(
        'SELECT a.score, a.phase, UNIX_TIMESTAMP(a.created_at) AS at
         FROM pd_attempts a
         JOIN pd_items i ON i.id = a.item_id
         JOIN pd_concepts c ON c.id = i.concept_id
         WHERE a.user_id = ? AND c.topic_id = ?
         ORDER BY a.id'
    );
    foreach ($topics->fetchAll() as $topic) {
        $concepts->execute([$userId, (int)$topic['id']]);
        $ps = [];
        foreach ($concepts->fetchAll() as $concept) {
            if ($concept['p'] === null) {
                $ps[(string)$concept['skill_id']] = 0.0;
            } else {
                $ps[(string)$concept['skill_id']] = (float)$concept['p'];
            }
        }
        $attempts->execute([$userId, (int)$topic['id']]);
        $rows = [];
        foreach ($attempts->fetchAll() as $attempt) {
            $rows[] = [
                'score' => (float)$attempt['score'],
                'phase' => (string)$attempt['phase'],
                'at' => (int)$attempt['at'],
            ];
        }
        $mastered = growthIsTopicMastered($ps, growthHasDelayedReview($rows), $transfer)['ok'];
        if (!growthMayAwardBadge($mastered)) {
            continue;
        }
        $badgeId = growthPracticeInsertBadge($pdo, $userId, (int)$topic['skill_id'], (string)$topic['code']);
        $pdo->prepare(
            "UPDATE pd_topic_progress SET status = 'mastered', transfer_ok = 1 WHERE user_id = ? AND topic_id = ?"
        )->execute([$userId, (int)$topic['id']]);
        $awarded[] = [
            'skill' => (string)$topic['code'],
            'key' => growthBadgeKey((string)$topic['code']),
            'badge_id' => $badgeId,
        ];
    }
    return $awarded;
}

function growthPracticeFinale(PDO $pdo, int $userId, string $blockCode, string $projectText, string $optionId): array
{
    $question = growthSimCapstone($blockCode);
    if ($question === null) {
        throw new InvalidArgumentException('У этого блока нет итога');
    }
    $applied = growthApplyFinale($projectText, growthCapstoneGrade($question, $optionId));
    $pdo->prepare(
        'INSERT INTO pd_block_finales (user_id, block_code, project_text, capstone_score, portfolio, transfer_ok)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE project_text = VALUES(project_text), capstone_score = VALUES(capstone_score),
             portfolio = VALUES(portfolio), transfer_ok = VALUES(transfer_ok)'
    )->execute([
        $userId,
        $blockCode,
        $applied['project_text'] !== '' ? $applied['project_text'] : null,
        $applied['capstone_score'],
        $applied['portfolio'] ? 1 : 0,
        $applied['transfer'] ? 1 : 0,
    ]);
    if ($applied['transfer']) {
        $pdo->prepare(
            'UPDATE pd_topic_progress p
             JOIN pd_topics t ON t.id = p.topic_id
             JOIN pd_blocks b ON b.id = t.block_id
             SET p.transfer_ok = 1
             WHERE p.user_id = ? AND b.code = ?'
        )->execute([$userId, $blockCode]);
    }
    $badges = growthPracticeAwardBlock($pdo, $userId, $blockCode, $applied['transfer']);
    return $applied + [
        'block' => $blockCode,
        'badges' => $badges,
        'badge_note' => $badges
            ? 'Бейдж виден: тема освоена.'
            : 'Бейдж появится, когда по каждому понятию будет 95%, успешное повторение через день и верный сквозной кейс.',
    ];
}

function growthPracticeKanban(PDO $pdo, int $userId, string $title): array
{
    $card = growthKanbanCard($title);
    $find = $pdo->prepare('SELECT id FROM projects WHERE owner_id = ? AND title = ? ORDER BY id LIMIT 1');
    $find->execute([$userId, GROWTH_PLAN_PROJECT_TITLE]);
    $projectId = (int)$find->fetchColumn();
    $createdProject = false;
    if ($projectId <= 0) {
        $pdo->prepare(
            'INSERT INTO projects (owner_id, title, slug, description, category, stage, is_public)
             VALUES (?, ?, ?, ?, \'other\', \'idea\', 0)'
        )->execute([
            $userId,
            GROWTH_PLAN_PROJECT_TITLE,
            'growth-plan-' . $userId,
            'Личные шаги «Развития». Проект закрыт.',
        ]);
        $projectId = (int)$pdo->lastInsertId();
        $createdProject = true;
    }
    $task = $pdo->prepare('SELECT id FROM project_tasks WHERE project_id = ? AND title = ? LIMIT 1');
    $task->execute([$projectId, $card['task_title']]);
    $taskId = (int)$task->fetchColumn();
    $created = false;
    if ($taskId <= 0) {
        $pdo->prepare(
            "INSERT INTO project_tasks (project_id, created_by, title, status, priority, position)
             VALUES (?, ?, ?, 'backlog', 'medium', 0)"
        )->execute([$projectId, $userId, $card['task_title']]);
        $taskId = (int)$pdo->lastInsertId();
        $created = true;
    }
    return $card + [
        'project_id' => $projectId,
        'task_id' => $taskId,
        'created' => $created || $createdProject,
    ];
}

/** @return list<array{score:float,theta:float,option_id:string}> */
function growthPracticeAttemptRows(PDO $pdo, int $itemId): array
{
    $st = $pdo->prepare(
        'SELECT a.score, a.answer, m.theta
         FROM pd_attempts a
         JOIN pd_items i ON i.id = a.item_id
         LEFT JOIN pd_mastery m ON m.user_id = a.user_id AND m.skill_id = i.skill_id
         WHERE a.item_id = ? AND a.score IS NOT NULL'
    );
    $st->execute([$itemId]);
    $rows = [];
    foreach ($st->fetchAll() as $row) {
        $rows[] = [
            'score' => (float)$row['score'],
            'theta' => $row['theta'] !== null ? (float)$row['theta'] : 0.0,
            'option_id' => (string)$row['answer'],
        ];
    }
    return $rows;
}

function growthPracticeApplyDecision(PDO $pdo, int $itemId, array $decision, int $replaceAttempts): array
{
    if ($decision['action'] === 'retire') {
        $note = growthNoteReplacement($replaceAttempts);
        $pdo->prepare("UPDATE pd_items SET status = 'retired', replace_attempts = ? WHERE id = ?")->execute([
            $note['ok'] ? $note['attempts'] : $replaceAttempts,
            $itemId,
        ]);
        return ['status' => 'retired', 'replace' => $note];
    }
    if ($decision['action'] === 'live') {
        $pdo->prepare("UPDATE pd_items SET status = 'live' WHERE id = ? AND status = 'probation'")->execute([$itemId]);
        return ['status' => 'live'];
    }
    if ($decision['action'] === 'recheck') {
        $pdo->prepare(
            "INSERT INTO pd_quality_checks (entity, entity_id, gate, passed, reason) VALUES ('item', ?, 'recheck', 0, ?)"
        )->execute([$itemId, (string)$decision['reason']]);
        return ['status' => 'recheck'];
    }
    return ['status' => 'keep'];
}

function growthPracticeReplayUserSkill(PDO $pdo, int $userId, int $skillId): float
{
    $st = $pdo->prepare(
        'SELECT a.score, a.weight, i.status
         FROM pd_attempts a
         JOIN pd_items i ON i.id = a.item_id
         WHERE a.user_id = ? AND i.skill_id = ? AND a.score IS NOT NULL
         ORDER BY a.id'
    );
    $st->execute([$userId, $skillId]);
    $attempts = [];
    foreach ($st->fetchAll() as $row) {
        $attempts[] = [
            'score' => (float)$row['score'],
            'weight' => (float)$row['weight'],
            'retired' => (string)$row['status'] === 'retired',
        ];
    }
    $p = growthReplayMastery($attempts);
    $pdo->prepare('UPDATE pd_mastery SET p = ? WHERE user_id = ? AND skill_id = ?')->execute([$p, $userId, $skillId]);
    return $p;
}

function growthPracticeNightly(PDO $pdo): array
{
    $summary = ['retired' => 0, 'live' => 0, 'recheck' => 0, 'kept' => 0];
    $items = $pdo->query('SELECT id, skill_id, status, replace_attempts FROM pd_items')->fetchAll();
    $statsSql = $pdo->prepare(
        'INSERT INTO pd_item_stats (item_id, n_answers, p_correct, discrimination, distractor_share, median_seconds, n_reports)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE n_answers = VALUES(n_answers), p_correct = VALUES(p_correct),
             discrimination = VALUES(discrimination), distractor_share = VALUES(distractor_share),
             median_seconds = VALUES(median_seconds), n_reports = VALUES(n_reports)'
    );
    $reports = $pdo->prepare("SELECT COUNT(*) FROM pd_item_reports WHERE entity = 'item' AND entity_id = ?");
    foreach ($items as $item) {
        $itemId = (int)$item['id'];
        $rows = growthPracticeAttemptRows($pdo, $itemId);
        $stats = growthItemStats($rows);
        $reports->execute([$itemId]);
        $statsSql->execute([
            $itemId,
            $stats['n'],
            $stats['p_correct'],
            $stats['discrimination'],
            json_encode([
                'share' => $stats['distractor_share'],
                'weak' => $stats['weak_distractors'],
            ], JSON_UNESCAPED_UNICODE),
            $stats['median_seconds'] !== null ? (int)round($stats['median_seconds']) : null,
            (int)$reports->fetchColumn(),
        ]);
        $decision = growthNightlyDecision($stats, (string)$item['status']);
        $applied = growthPracticeApplyDecision($pdo, $itemId, $decision, (int)$item['replace_attempts']);
        if ($applied['status'] === 'retired') {
            $summary['retired']++;
            $users = $pdo->prepare('SELECT DISTINCT user_id FROM pd_attempts WHERE item_id = ?');
            $users->execute([$itemId]);
            foreach ($users->fetchAll(PDO::FETCH_COLUMN) as $userId) {
                growthPracticeReplayUserSkill($pdo, (int)$userId, (int)$item['skill_id']);
            }
        } elseif ($applied['status'] === 'live') {
            $summary['live']++;
        } elseif ($applied['status'] === 'recheck') {
            $summary['recheck']++;
        } else {
            $summary['kept']++;
        }
    }
    return $summary;
}

/** Минимальный p понятий блока. Нет строк — уровень новичка, подсказки включены. */
function growthPracticeLearnerP(PDO $pdo, int $userId, string $blockCode): float
{
    $st = $pdo->prepare(
        'SELECT MIN(m.p)
         FROM pd_concepts c
         JOIN pd_topics t ON t.id = c.topic_id
         JOIN pd_blocks b ON b.id = t.block_id
         JOIN pd_mastery m ON m.skill_id = c.skill_id AND m.user_id = ?
         WHERE b.code = ?'
    );
    $st->execute([$userId, $blockCode]);
    $p = $st->fetchColumn();
    return ($p === null || $p === false) ? 0.3 : (float)$p;
}

function growthPracticePost(PDO $pdo, int $userId, string $action, array $data, bool $live): ?array
{
    return match ($action) {
        'sim_start' => growthPracticeSimStart(
            $pdo,
            $userId,
            trim((string)($data['code'] ?? '')),
            (int)($data['seed'] ?? 0),
            -1
        ),
        'sim_hint' => growthPracticeSimHint($pdo, $userId, (int)($data['run_id'] ?? 0)),
        'sim_choose' => growthPracticeSimChoose(
            $pdo,
            $userId,
            (int)($data['run_id'] ?? 0),
            trim((string)($data['choice_id'] ?? '')),
            !empty($data['hint']),
            -1
        ),
        'sim_debrief' => growthPracticeSimDebrief($pdo, $userId, (int)($data['run_id'] ?? 0), $live),
        'dialog_start' => growthPracticeDialogStart($pdo, $userId),
        'dialog_reply' => growthPracticeDialogReply(
            $pdo,
            $userId,
            (int)($data['thread_id'] ?? 0),
            trim((string)($data['reply_id'] ?? ''))
        ),
        'finale' => growthPracticeFinale(
            $pdo,
            $userId,
            trim((string)($data['block_code'] ?? '')),
            (string)($data['project_text'] ?? ''),
            trim((string)($data['option_id'] ?? ''))
        ),
        'kanban' => growthPracticeKanban($pdo, $userId, (string)($data['title'] ?? '')),
        default => null,
    };
}
