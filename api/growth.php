<?php
/**
 * growth.php — «Развитие»: помощник личного развития (спринт 1).
 *
 * GET  action=map | today | plan | consent | privacy | diagnostic | topic | week_summary | catalog | item | coach | practice | my_groups
 * POST action=report | consent | diagnostic | answer | begin_test | reflect | level_claim | delete_my_data | submit_task | coach | sim_start | sim_hint | sim_choose | sim_debrief | dialog_start | dialog_reply | finale | kanban | join_group | group_consent
 * Квизы, план и повторения считаются без LLM. Открытая сдача идёт в Groq или в очередь.
 * report — прежний обработчик жалоб, в том числе «не согласен с оценкой».
 *
 * Роль берётся из активной цели пользователя (pd_user_goals), иначе ?role, иначе pm.
 */
error_reporting(0);
ini_set('display_errors', 0);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/llm_lib.php';
require_once __DIR__ . '/growth_engine.php';
require_once __DIR__ . '/growth_schema_lib.php';
require_once __DIR__ . '/growth_seed_lib.php';
require_once __DIR__ . '/growth_reports_lib.php';
require_once __DIR__ . '/growth_learn_lib.php';
require_once __DIR__ . '/growth_task_lib.php';
require_once __DIR__ . '/growth_coach.php';
require_once __DIR__ . '/growth_practice_lib.php';
require_once __DIR__ . '/growth_groups_lib.php';

const GROWTH_SESSION_MINUTES = 25;
const GROWTH_DEFAULT_HOURS_PER_WEEK = 3;

function grJson($data, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function grRound(?float $x, int $digits = 3): ?float
{
    return $x === null ? null : round($x, $digits);
}

/** Имя, почта и id снимаются до промпта. В промпт уходит только результат growthAnonymizeText. */
function grLearnerSecrets(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare('SELECT first_name, last_name, email FROM users WHERE id = ?');
    $st->execute([$userId]);
    $row = $st->fetch() ?: [];
    $first = trim((string)($row['first_name'] ?? ''));
    $last = trim((string)($row['last_name'] ?? ''));
    $full = trim($first . ' ' . $last);
    return array_values(array_filter(
        [$first, $last, $full, trim((string)($row['email'] ?? '')), (string)$userId],
        fn($s) => $s !== ''
    ));
}

/** @return array{0: array, 1: ?array} [роль, активная цель] */
function grResolveRole(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare(
        "SELECT g.id, g.role_id, g.hours_per_week, r.code, r.name_ru
         FROM pd_user_goals g JOIN pd_roles r ON r.id = g.role_id
         WHERE g.user_id = ? AND g.status = 'active'
         ORDER BY g.updated_at DESC, g.id DESC LIMIT 1"
    );
    $st->execute([$userId]);
    $goal = $st->fetch() ?: null;

    if ($goal) {
        $role = ['id' => (int)$goal['role_id'], 'code' => $goal['code'], 'name_ru' => $goal['name_ru']];
        return [$role, ['id' => (int)$goal['id'], 'hours_per_week' => (float)$goal['hours_per_week']]];
    }

    $code = preg_replace('/[^a-z0-9_.-]/', '', strtolower((string)($_GET['role'] ?? 'pm'))) ?: 'pm';
    $st = $pdo->prepare('SELECT id, code, name_ru FROM pd_roles WHERE code = ? AND is_active = 1 LIMIT 1');
    $st->execute([$code]);
    $role = $st->fetch();
    if (!$role) {
        grJson(['error' => 'Роль не найдена'], 404);
    }
    $role['id'] = (int)$role['id'];
    return [$role, null];
}

/**
 * Карта роли с уровнями пользователя. Непройденное понятие считается
 * со стартовым p(L) = 0.3, но помечается touched = false.
 */
function grBuildMap(PDO $pdo, int $roleId, int $userId): array
{
    $st = $pdo->prepare('SELECT id, code, ord, title_ru, description FROM pd_blocks WHERE role_id = ? ORDER BY ord, id');
    $st->execute([$roleId]);
    $blocks = $st->fetchAll();

    $st = $pdo->prepare(
        "SELECT t.id, t.block_id, t.skill_id, t.ord, t.element_interactivity, t.pf_allowed, t.test_threshold,
                s.code, s.name_ru, s.layer, s.importance, s.description
         FROM pd_topics t
         JOIN pd_skills s ON s.id = t.skill_id
         JOIN pd_blocks b ON b.id = t.block_id
         WHERE b.role_id = ?
         ORDER BY b.ord, t.ord, t.id"
    );
    $st->execute([$roleId]);
    $topics = $st->fetchAll();

    $st = $pdo->prepare(
        "SELECT c.id, c.topic_id, c.skill_id, c.ord, c.problem, c.concept, c.example, c.typical_mistake,
                c.status, c.attribution_text, c.source_url,
                s.code, s.name_ru
         FROM pd_concepts c
         JOIN pd_skills s ON s.id = c.skill_id
         JOIN pd_topics t ON t.id = c.topic_id
         JOIN pd_blocks b ON b.id = t.block_id
         WHERE b.role_id = ? AND c.status IN ('probation','live')
         ORDER BY c.topic_id, c.ord, c.id"
    );
    $st->execute([$roleId]);
    $conceptsByTopic = [];
    foreach ($st->fetchAll() as $c) {
        $conceptsByTopic[(int)$c['topic_id']][] = $c;
    }

    $st = $pdo->prepare(
        "SELECT m.skill_id, m.theta, m.p, m.n_attempts, m.status, m.last_seen
         FROM pd_mastery m JOIN pd_skills s ON s.id = m.skill_id
         WHERE m.user_id = ? AND s.role_id = ?"
    );
    $st->execute([$userId, $roleId]);
    $mastery = [];
    foreach ($st->fetchAll() as $m) {
        $mastery[(int)$m['skill_id']] = $m;
    }

    $st = $pdo->prepare(
        "SELECT i.skill_id, COUNT(*) AS n, SUM(i.difficulty_elo) AS sum_d
         FROM pd_items i JOIN pd_skills s ON s.id = i.skill_id
         WHERE s.role_id = ? AND i.status IN ('probation','live')
         GROUP BY i.skill_id"
    );
    $st->execute([$roleId]);
    $items = [];
    foreach ($st->fetchAll() as $row) {
        $items[(int)$row['skill_id']] = ['n' => (int)$row['n'], 'sum_d' => (float)$row['sum_d']];
    }

    $st = $pdo->prepare(
        "SELECT e.from_skill_id, e.to_skill_id, e.kind
         FROM pd_skill_edges e JOIN pd_skills a ON a.id = e.from_skill_id
         WHERE a.role_id = ?"
    );
    $st->execute([$roleId]);
    $edges = $st->fetchAll();

    $attemptSt = $pdo->prepare(
        "SELECT i.concept_id,
                SUM(CASE WHEN a.score >= 0.999 THEN 1 ELSE 0 END) AS correct_n,
                COUNT(*) AS total_n,
                SUM(CASE WHEN a.score < 0.999 AND a.confidence = 3 THEN 1 ELSE 0 END) AS confident_n
         FROM pd_attempts a
         JOIN pd_items i ON i.id = a.item_id
         WHERE a.user_id = ? AND a.weight > 0 AND i.concept_id IS NOT NULL
         GROUP BY i.concept_id"
    );
    $attemptSt->execute([$userId]);
    $attemptsByConcept = [];
    foreach ($attemptSt->fetchAll() as $row) {
        $attemptsByConcept[(int)$row['concept_id']] = $row;
    }
    $progressSt = $pdo->prepare(
        'SELECT topic_id, entry_mode, step, test_fails, status, probe_score FROM pd_topic_progress WHERE user_id = ?'
    );
    $progressSt->execute([$userId]);
    $progressByTopic = [];
    foreach ($progressSt->fetchAll() as $row) {
        $progressByTopic[(int)$row['topic_id']] = $row;
    }

    $p0 = GROWTH_BKT_DEFAULTS['p0'];
    $topicBySkill = [];
    foreach ($topics as $i => $t) {
        $topicBySkill[(int)$t['skill_id']] = $i;
    }

    foreach ($topics as $i => $t) {
        $concepts = [];
        $ps = [];
        $nItems = $items[(int)$t['skill_id']]['n'] ?? 0;
        $sumD = $items[(int)$t['skill_id']]['sum_d'] ?? 0.0;
        foreach ($conceptsByTopic[(int)$t['id']] ?? [] as $c) {
            $m = $mastery[(int)$c['skill_id']] ?? null;
            $p = $m ? (float)$m['p'] : $p0;
            $ps[$c['code']] = $p;
            $nItems += $items[(int)$c['skill_id']]['n'] ?? 0;
            $sumD += $items[(int)$c['skill_id']]['sum_d'] ?? 0.0;
            $att = $attemptsByConcept[(int)$c['id']] ?? null;
            $days = null;
            if ($m && !empty($m['last_seen'])) {
                $days = (int)floor((time() - strtotime((string)$m['last_seen'])) / 86400);
            }
            $concepts[] = [
                'id'              => (int)$c['id'],
                'skill_id'        => (int)$c['skill_id'],
                'code'            => $c['code'],
                'name'            => $c['name_ru'],
                'p'               => grRound($p),
                'why'             => growthExplainLevel(
                    $p,
                    $att ? (int)$att['correct_n'] : 0,
                    $att ? (int)$att['total_n'] : 0,
                    $att ? (int)$att['confident_n'] : 0,
                    $days
                ),
                'touched'         => $m !== null && (int)$m['n_attempts'] > 0,
                'n_attempts'      => $m ? (int)$m['n_attempts'] : 0,
                'hint_stage'      => growthHintStage($p),
                'problem'         => $c['problem'],
                'concept'         => $c['concept'],
                'example'         => $c['example'],
                'typical_mistake' => $c['typical_mistake'],
                'content_status'  => $c['status'],
                'attribution'     => $c['attribution_text'],
                'source_url'      => $c['source_url'],
            ];
        }
        $tm = $mastery[(int)$t['skill_id']] ?? null;
        $topics[$i]['_ps'] = $ps;
        $topics[$i]['_concepts'] = $concepts;
        $topics[$i]['_level'] = growthTopicLevel(array_values($ps), $tm ? (float)$tm['p'] : $p0);
        $topics[$i]['_mastery'] = $tm;
        $topics[$i]['_n_items'] = $nItems;
        $topics[$i]['_avg_d'] = $nItems ? $sumD / $nItems : null;
        $topics[$i]['_prereqs'] = [];
        $topics[$i]['_similar'] = [];
        $topics[$i]['_unlocks'] = 0;
    }

    foreach ($edges as $e) {
        $from = $topicBySkill[(int)$e['from_skill_id']] ?? null;
        $to = $topicBySkill[(int)$e['to_skill_id']] ?? null;
        if ($from === null || $to === null) {
            continue;
        }
        if ($e['kind'] === 'prereq') {
            $topics[$to]['_prereqs'][] = $from;
            $topics[$from]['_unlocks']++;
        } else {
            $topics[$to]['_similar'][] = $from;
            $topics[$from]['_similar'][] = $to;
        }
    }

    $caseSt = $pdo->prepare(
        "SELECT c.id, c.topic_id, c.context, c.problem, c.what_went_wrong, c.source_url,
                c.status, c.attribution_text
         FROM pd_cases c
         JOIN pd_topics t ON t.id = c.topic_id
         JOIN pd_blocks b ON b.id = t.block_id
         WHERE b.role_id = ? AND c.status IN ('probation','live')
         ORDER BY c.id"
    );
    $caseSt->execute([$roleId]);
    $casesByTopic = [];
    foreach ($caseSt->fetchAll() as $c) {
        $casesByTopic[(int)$c['topic_id']][] = [
            'id' => (int)$c['id'],
            'context' => $c['context'],
            'problem' => $c['problem'],
            'what_went_wrong' => $c['what_went_wrong'],
            'source_url' => $c['source_url'],
            'content_status' => $c['status'],
            'attribution' => $c['attribution_text'],
        ];
    }
    foreach ($topics as $i => $t) {
        $topics[$i]['_cases'] = $casesByTopic[(int)$t['id']] ?? [];
    }

    $stats = ['topics' => 0, 'concepts' => 0, 'mastered' => 0, 'available' => 0, 'later' => 0];
    foreach ($topics as $i => $t) {
        $prereqLevels = array_map(fn($j) => $topics[$j]['_level'], $t['_prereqs']);
        $mastered = ($t['_mastery']['status'] ?? '') === 'mastered';
        $topics[$i]['_status'] = growthSkillStatus($t['_level'], $prereqLevels, $mastered);
        $topics[$i]['_weak_prereq'] = $topics[$i]['_status'] === 'later';
        $topics[$i]['_progress'] = $progressByTopic[(int)$t['id']] ?? null;
        $stats['topics']++;
        $stats['concepts'] += count($t['_concepts']);
        $stats[$topics[$i]['_status']]++;
    }

    return ['blocks' => $blocks, 'topics' => $topics, 'stats' => $stats];
}

function grTopicSummary(array $topics, int $i): array
{
    $t = $topics[$i];
    $ref = fn($j) => ['id' => (int)$topics[$j]['id'], 'code' => $topics[$j]['code'], 'name' => $topics[$j]['name_ru']];
    return [
        'id'         => (int)$t['id'],
        'skill_id'   => (int)$t['skill_id'],
        'code'       => $t['code'],
        'name'       => $t['name_ru'],
        'layer'      => $t['layer'],
        'importance' => (float)$t['importance'],
        'level'      => grRound($t['_level']),
        'touched'    => (bool)array_filter($t['_concepts'], fn($c) => $c['touched']),
        'status'     => $t['_status'],
        'n_items'    => $t['_n_items'],
        'entry'      => [
            'pf_allowed'            => (bool)$t['pf_allowed'],
            'element_interactivity' => $t['element_interactivity'],
            'test_threshold'        => (float)$t['test_threshold'],
        ],
        'prereqs'    => array_map($ref, $t['_prereqs']),
        'similar'    => array_map($ref, array_values(array_unique($t['_similar']))),
        'steps'      => growthTopicStepBar(
            (string)($t['_progress']['step'] ?? 'entry'),
            ($t['_progress']['status'] ?? '') === 'mastered' || $t['_status'] === 'mastered'
        ),
        'progress'   => $t['_progress'] ? [
            'entry_mode' => $t['_progress']['entry_mode'],
            'step' => $t['_progress']['step'],
            'test_fails' => (int)$t['_progress']['test_fails'],
            'status' => $t['_progress']['status'],
        ] : ['entry_mode' => 'novice', 'step' => 'entry', 'test_fails' => 0, 'status' => 'active'],
    ];
}

/** Режим входа в тему по Эло темы и средней сложности её заданий (п. 5.0.8). */
function grEntryMode(array $t): string
{
    $m = $t['_mastery'];
    $pSuccess = ($m && (int)$m['n_attempts'] > 0 && $t['_avg_d'] !== null)
        ? growthEloExpected((float)$m['theta'], (float)$t['_avg_d'])
        : null;
    return growthEntryMode($pSuccess, null, 3, (bool)$t['pf_allowed']);
}

function grWeekStart(): string
{
    return date('Y-m-d', strtotime('monday this week'));
}

/** Карточки повторения с due_at раньше $until. */
function grDueReviews(PDO $pdo, int $userId, int $roleId, string $until, int $limit = 50): array
{
    $st = $pdo->prepare(
        "SELECT rc.id, rc.item_id, rc.due_at, rc.source, rc.confident_error, rc.step,
                i.type, i.prompt, i.est_minutes, s.name_ru AS skill_name
         FROM pd_review_cards rc
         JOIN pd_items i ON i.id = rc.item_id
         JOIN pd_skills s ON s.id = i.skill_id
         WHERE rc.user_id = ? AND s.role_id = ? AND rc.due_at < ?
           AND i.status IN ('probation','live')
         ORDER BY rc.confident_error DESC, rc.due_at ASC
         LIMIT " . max(1, $limit)
    );
    $st->execute([$userId, $roleId, $until]);
    return array_map(fn($r) => [
        'id'         => (int)$r['id'],
        'item_id'    => (int)$r['item_id'],
        'due_at'     => $r['due_at'],
        'source'     => $r['source'],
        'confident_error' => (bool)$r['confident_error'],
        'type'       => $r['type'],
        'prompt'     => mb_substr((string)$r['prompt'], 0, 200),
        'minutes'    => max(1, (int)$r['est_minutes']),
        'skill_name' => $r['skill_name'],
    ], $st->fetchAll());
}

function grBuildPlan(PDO $pdo, int $userId, array $role, ?array $goal, array $map): array
{
    $hours = $goal ? $goal['hours_per_week'] : GROWTH_DEFAULT_HOURS_PER_WEEK;
    $budget = (int)round($hours * 60);
    $topics = $map['topics'];

    $blockTitles = array_column($map['blocks'], 'title_ru', 'id');
    $candidates = [];
    foreach ($topics as $i => $t) {
        if ($t['_status'] === 'mastered') {
            continue;
        }
        $next = null;
        foreach ($t['_concepts'] as $c) {
            if ($c['p'] < GROWTH_ADVANCE_P) {
                $next = ['id' => $c['id'], 'name' => $c['name']];
                break;
            }
        }
        $candidates[] = [
            'key'          => 'topic:' . $t['id'],
            'topic_id'     => (int)$t['id'],
            'title'        => $t['name_ru'],
            'block'        => $blockTitles[$t['block_id']] ?? '',
            'layer'        => $t['layer'],
            'status'       => $t['_status'],
            'level'        => grRound($t['_level']),
            'entry_mode'   => grEntryMode($t),
            'next_concept' => $next,
            'minutes'      => GROWTH_SESSION_MINUTES,
            'value'        => growthStepValue($t['_level'], (float)$t['importance'], $t['_unlocks'], $t['_weak_prereq']),
        ];
    }

    $weekEnd = date('Y-m-d 00:00:00', strtotime(grWeekStart() . ' +7 days'));
    $reviews = array_map(
        fn($r) => $r + ['key' => 'review:' . $r['id'], 'title' => $r['skill_name']],
        grDueReviews($pdo, $userId, $role['id'], $weekEnd, 200)
    );

    $plan = growthPlanWeek($candidates, $reviews, $budget);
    $assigned = growthTeacherOpenAssignments($pdo, $userId);
    if ($assigned) {
        $plan['steps'] = array_values(array_merge($assigned, $plan['steps']));
        $plan['minutes_used'] = (int)($plan['minutes_used'] ?? 0) + count($assigned) * GROWTH_SESSION_MINUTES;
    }
    $plan['steps'] = array_map(function ($s) {
        if (isset($s['value'])) {
            $s['value'] = grRound($s['value']);
        }
        return $s;
    }, $plan['steps']);

    $ready = $plan + [
        'week_start' => grWeekStart(),
        'hours_per_week' => (float)$hours,
    ];
    $ready['id'] = growthPersistPlan($pdo, $userId, $goal['id'] ?? null, $ready);
    $ready['persisted'] = true;
    return $ready;
}

function grRoleOut(array $role, ?array $goal): array
{
    return [
        'role' => ['code' => $role['code'], 'name' => $role['name_ru']],
        'goal' => $goal ? ['hours_per_week' => $goal['hours_per_week']] : null,
    ];
}

function grReadJson(): array
{
    $raw = file_get_contents('php://input') ?: '';
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

try {
    $userId = verifyToken();
    if (!checkRateLimit('growth_' . $userId, 300, 600)) {
        grJson(['error' => 'Слишком много запросов. Попробуйте через несколько минут.'], 429);
    }

    ensureGrowthSchema($pdo);
    ensureGrowthSeed($pdo);

    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $data = grReadJson();
        $action = trim((string)($data['action'] ?? ''));
        if ($action === 'report') {
            if (!checkRateLimit('growth_report_' . $userId, 30, 600)) {
                grJson(['error' => 'Слишком много жалоб. Попробуйте позже.'], 429);
            }
            if (($data['kind'] ?? 'report') === 'flag') {
                grJson(['error' => 'Флаг ставится из кабинета преподавателя'], 403);
            }
            try {
                $result = growthSubmitReport($pdo, $userId, $data, false);
                if (($data['reason'] ?? '') === 'disagree_grade' && !empty($data['entity_id'])) {
                    growthTeacherMarkAppeal($pdo, $userId, (int)$data['entity_id']);
                }
            } catch (InvalidArgumentException $e) {
                grJson(['error' => $e->getMessage()], 400);
            }
            grJson(['ok' => true] + $result, $result['already'] ? 200 : 201);
        }
        [$role, $goal] = grResolveRole($pdo, $userId);
        try {
            if ($action === 'submit_task') {
                $out = growthSubmitTask($pdo, $userId, $data, grLearnerSecrets($pdo, $userId));
            } elseif ($action === 'coach') {
                $topicId = isset($data['topic_id']) ? (int)$data['topic_id'] : null;
                $out = growthCoachAsk(
                    $pdo,
                    $userId,
                    (int)$role['id'],
                    (string)($data['question'] ?? ''),
                    grLearnerSecrets($pdo, $userId),
                    $topicId
                );
            } elseif (in_array($action, ['sim_start', 'sim_hint', 'sim_choose', 'sim_debrief', 'dialog_start', 'dialog_reply', 'finale', 'kanban'], true)) {
                growthRequireDataConsent($pdo, $userId);
                $live = $action === 'sim_debrief' && growthLearnAiAvailable($pdo, $userId);
                $out = growthPracticePost($pdo, $userId, $action, $data, $live);
            } elseif ($action === 'join_group') {
                $out = growthTeacherJoinGroup($pdo, $userId, (string)($data['code'] ?? ''));
            } elseif ($action === 'group_consent') {
                $out = growthTeacherSetMemberConsent(
                    $pdo,
                    $userId,
                    (int)($data['group_id'] ?? 0),
                    !empty($data['consent_visible']),
                    array_key_exists('push_ok', $data) ? (bool)$data['push_ok'] : null
                );
            } else {
                $out = growthLearnPost($pdo, $userId, $action, $data, $role, $goal);
            }
        } catch (GrowthConsentException $e) {
            grJson(['error' => $e->getMessage(), 'needs_consent' => true], 403);
        } catch (InvalidArgumentException $e) {
            grJson(['error' => $e->getMessage()], 400);
        }
        if ($out === null) {
            grJson(['error' => 'Неизвестный action'], 400);
        }
        grJson($out, !empty($out['created']) ? 201 : 200);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        grJson(['error' => 'Метод не разрешён'], 405);
    }

    $action = trim((string)($_GET['action'] ?? 'map'));
    [$role, $goal] = grResolveRole($pdo, $userId);

    if ($action === 'coach') {
        grJson(growthCoachBudget($pdo, $userId));
    }

    if ($action === 'practice') {
        grJson(growthPracticeCatalog() + [
            'ai_available' => growthLearnAiAvailable($pdo, $userId),
            'ai_note' => 'Последствия считает движок. Если ИИ выключен, разбор — готовый шаблон, квизы и план работают как раньше.',
        ]);
    }

    if ($action === 'my_groups') {
        grJson(['groups' => growthTeacherMyGroups($pdo, $userId)]);
    }

    if (in_array($action, ['consent', 'privacy', 'diagnostic', 'topic', 'item', 'week_summary', 'catalog'], true)) {
        try {
            $out = growthLearnGet($pdo, $userId, $action, $role, $goal);
        } catch (InvalidArgumentException $e) {
            grJson(['error' => $e->getMessage()], 400);
        }
        if ($out === null) {
            grJson(['error' => 'Неизвестный action'], 400);
        }
        grJson($out);
    }

    if ($action === 'map') {
        $map = grBuildMap($pdo, $role['id'], $userId);
        $topicsByBlock = [];
        foreach ($map['topics'] as $i => $t) {
            $topicsByBlock[(int)$t['block_id']][] = grTopicSummary($map['topics'], $i) + [
                'concepts' => $t['_concepts'],
                'cases' => $t['_cases'] ?? [],
            ];
        }
        grJson(grRoleOut($role, $goal) + [
            'blocks' => array_map(fn($b) => [
                'id'          => (int)$b['id'],
                'code'        => $b['code'],
                'title'       => $b['title_ru'],
                'description' => $b['description'],
                'topics'      => $topicsByBlock[(int)$b['id']] ?? [],
            ], $map['blocks']),
            'stats'  => $map['stats'],
        ]);
    }

    if ($action === 'today') {
        $map = grBuildMap($pdo, $role['id'], $userId);
        $tomorrow = date('Y-m-d 00:00:00', strtotime('tomorrow'));
        $reviews = grDueReviews($pdo, $userId, $role['id'], $tomorrow, 20);

        $plan = grBuildPlan($pdo, $userId, $role, $goal, $map);
        $next = null;
        foreach ($plan['steps'] as $s) {
            if ($s['kind'] === 'new' && ($next === null || $s['value'] > $next['value'])) {
                $next = $s;
            }
        }

        $st = $pdo->prepare(
            "SELECT COUNT(*) AS n, COALESCE(SUM(i.est_minutes), 0) AS minutes,
                    COUNT(DISTINCT DATE(a.created_at)) AS days
             FROM pd_attempts a JOIN pd_items i ON i.id = a.item_id
             WHERE a.user_id = ? AND a.created_at >= ?"
        );
        $st->execute([$userId, grWeekStart() . ' 00:00:00']);
        $week = $st->fetch();

        grJson(grRoleOut($role, $goal) + [
            'session_minutes' => GROWTH_SESSION_MINUTES,
            'reviews'         => $reviews,
            'reviews_count'   => count($reviews),
            'next'            => $next,
            'week'            => [
                'start'          => grWeekStart(),
                'attempts'       => (int)$week['n'],
                'minutes_done'   => (int)$week['minutes'],
                'active_days'    => (int)$week['days'],
                'minutes_budget' => $plan['minutes_budget'],
            ],
            'stats'           => $map['stats'],
            'ai_available'    => growthLearnAiAvailable($pdo, $userId),
        ]);
    }

    if ($action === 'plan') {
        $map = grBuildMap($pdo, $role['id'], $userId);
        grJson(grRoleOut($role, $goal) + ['plan' => grBuildPlan($pdo, $userId, $role, $goal, $map)]);
    }

    grJson(['error' => 'Неизвестный action'], 400);
} catch (GrowthConsentException $e) {
    grJson(['error' => $e->getMessage(), 'needs_consent' => true], 403);
} catch (PDOException $e) {
    grJson(['error' => 'DB: ' . $e->getMessage()], 500);
} catch (Throwable $e) {
    grJson(['error' => $e->getMessage()], 500);
}
