<?php
/**
 * growth_sim_lib.php — симулятор, тренажёр и итог блока без вызова модели.
 *
 * Последствия считает движок по графу и зерну. Разбор — шаблон.
 * Модель может дописать не больше GROWTH_SIM_LLM_BUDGET фраз на прохождение.
 * Прохождение без разбора не засчитывается. Тренажёр без ИИ идёт по веткам.
 */

require_once __DIR__ . '/growth_engine.php';

const GROWTH_SIM_LLM_BUDGET = 2;
const GROWTH_PLAN_PROJECT_TITLE = 'Мой план развития';

function growthSimRoll(int $seed): int
{
    $next = (1103515245 * $seed + 12345) & 0x7fffffff;
    return $next === 0 ? 1 : $next;
}

/** Одно и то же зерно даёт одни и те же стартовые параметры. */
function growthSimJitter(array $params, int $seed): array
{
    $state = $seed > 0 ? $seed : 1;
    $out = [];
    foreach ($params as $key => $value) {
        $state = growthSimRoll($state);
        $delta = ($state % 11) - 5;
        $out[$key] = (int)$value + $delta;
    }
    return $out;
}

function growthSimStart(array $scenario, int $seed): array
{
    $start = (string)($scenario['start'] ?? '');
    if ($start === '' || empty($scenario['nodes'][$start])) {
        throw new InvalidArgumentException('У сценария нет старта');
    }
    return [
        'seed' => $seed,
        'node' => $start,
        'params' => growthSimJitter($scenario['params'] ?? ['health' => 50], $seed),
        'history' => [],
        'llm_calls' => 0,
        'hint_level' => 0,
        'finished' => !empty($scenario['nodes'][$start]['end']),
        'debriefed' => false,
        'counted' => false,
        'weight' => 0.0,
        'score' => null,
    ];
}

function growthSimHintsAllowed(float $p): bool
{
    return $p < 0.7;
}

function growthSimMayCallLlm(array $run, int $budget = GROWTH_SIM_LLM_BUDGET): bool
{
    return (int)($run['llm_calls'] ?? 0) < $budget;
}

/** Узел для экрана: без оптимального пути и без причин, пока нет разбора. */
function growthSimPublic(array $scenario, array $run, bool $hints = false): array
{
    $nodeId = (string)$run['node'];
    $node = $scenario['nodes'][$nodeId] ?? [];
    $choices = [];
    foreach ($node['choices'] ?? [] as $choice) {
        $choices[] = [
            'id' => (string)$choice['id'],
            'label' => (string)$choice['label'],
        ];
    }
    $out = [
        'code' => (string)($scenario['code'] ?? ''),
        'title' => (string)($scenario['title'] ?? ''),
        'node' => $nodeId,
        'prompt' => (string)($node['prompt'] ?? ''),
        'choices' => $choices,
        'params' => $run['params'],
        'finished' => !empty($run['finished']),
        'debriefed' => !empty($run['debriefed']),
        'counted' => !empty($run['counted']),
        'history' => $run['history'],
        'llm_calls' => (int)$run['llm_calls'],
        'llm_budget' => GROWTH_SIM_LLM_BUDGET,
    ];
    if ($hints && !$run['finished']) {
        $out['hint'] = 'Сначала один шаг, у которого видно последствие.';
    }
    return $out;
}

function growthSimChoose(array $scenario, array $run, string $choiceId, int $hintLevel = 0): array
{
    if (!empty($run['finished'])) {
        throw new InvalidArgumentException('Прохождение уже закончено');
    }
    $node = $scenario['nodes'][$run['node']] ?? null;
    if (!$node) {
        throw new InvalidArgumentException('Нет такого состояния');
    }
    $picked = null;
    foreach ($node['choices'] ?? [] as $choice) {
        if ((string)$choice['id'] === $choiceId) {
            $picked = $choice;
            break;
        }
    }
    if (!$picked) {
        throw new InvalidArgumentException('Такого решения нет');
    }
    $params = $run['params'];
    foreach ($picked['delta'] ?? [] as $key => $delta) {
        $params[$key] = (int)($params[$key] ?? 0) + (int)$delta;
    }
    $next = (string)$picked['next'];
    $nextNode = $scenario['nodes'][$next] ?? null;
    if (!$nextNode) {
        throw new InvalidArgumentException('Переход ведёт в пустоту');
    }
    $left = (string)$run['node'];
    $run['params'] = $params;
    $run['node'] = $next;
    $run['hint_level'] = max((int)$run['hint_level'], $hintLevel);
    $run['history'][] = [
        'from_node' => $left,
        'choice' => $choiceId,
        'label' => (string)$picked['label'],
        'why' => (string)($picked['why'] ?? ''),
    ];
    $run['finished'] = !empty($nextNode['end']);
    $run['counted'] = false;
    return $run;
}

/**
 * Разбор из шаблона. Личные фразы модели принимаются, пока не исчерпан бюджет.
 * Без этого вызова прохождение не засчитывается.
 *
 * @param list<string> $llmNotes
 */
function growthSimDebrief(array $scenario, array $run, array $llmNotes = [], int $budget = GROWTH_SIM_LLM_BUDGET): array
{
    if (empty($run['finished'])) {
        throw new InvalidArgumentException('Сначала дойдите до конца сценария');
    }
    $optimal = array_map('strval', $scenario['optimal'] ?? []);
    $chosen = array_map(fn($step) => (string)$step['choice'], $run['history']);
    $matched = $chosen === $optimal;
    $lines = ['Вы решили: ' . implode(' → ', array_map(fn($step) => $step['label'], $run['history'])) . '.'];
    $optimalLabels = [];
    foreach ($optimal as $id) {
        $optimalLabels[] = growthSimChoiceLabel($scenario, $id);
    }
    $lines[] = 'Оптимально было: ' . implode(' → ', $optimalLabels) . '.';
    foreach ($run['history'] as $step) {
        if (($step['why'] ?? '') !== '') {
            $lines[] = $step['label'] . ': ' . $step['why'];
        }
    }
    $accepted = [];
    $calls = (int)$run['llm_calls'];
    foreach ($llmNotes as $note) {
        $note = trim((string)$note);
        if ($note === '' || $calls >= $budget) {
            continue;
        }
        $accepted[] = $note;
        $calls++;
    }
    if ($accepted) {
        $lines[] = 'Лично: ' . implode(' ', $accepted);
    }
    $run['llm_calls'] = $calls;
    $run['debriefed'] = true;
    $run['counted'] = true;
    $run['score'] = $matched ? 1.0 : 0.0;
    $run['weight'] = growthAttemptWeight('test', (int)$run['hint_level'], 'auto', null, 'live');
    $run['debrief'] = implode(' ', $lines);
    return $run;
}

function growthSimChoiceLabel(array $scenario, string $choiceId): string
{
    foreach ($scenario['nodes'] as $node) {
        foreach ($node['choices'] ?? [] as $choice) {
            if ((string)$choice['id'] === $choiceId) {
                return (string)$choice['label'];
            }
        }
    }
    return $choiceId;
}

function growthDialogStart(array $scenario): array
{
    $start = (string)($scenario['start'] ?? '');
    if ($start === '' || empty($scenario['nodes'][$start])) {
        throw new InvalidArgumentException('У диалога нет старта');
    }
    return [
        'node' => $start,
        'turns' => [],
        'finished' => !empty($scenario['nodes'][$start]['end']),
        'counted' => false,
    ];
}

function growthDialogPublic(array $scenario, array $state): array
{
    $node = $scenario['nodes'][$state['node']] ?? [];
    $replies = [];
    foreach ($node['replies'] ?? [] as $reply) {
        $replies[] = ['id' => (string)$reply['id'], 'text' => (string)$reply['text']];
    }
    return [
        'code' => (string)($scenario['code'] ?? ''),
        'title' => (string)($scenario['title'] ?? ''),
        'speaker' => (string)($node['speaker'] ?? ''),
        'line' => (string)($node['line'] ?? ''),
        'replies' => $replies,
        'turns' => count($state['turns']),
        'finished' => !empty($state['finished']),
        'counted' => !empty($state['counted']),
    ];
}

function growthDialogReply(array $scenario, array $state, string $replyId): array
{
    if (!empty($state['finished'])) {
        throw new InvalidArgumentException('Диалог уже закончен');
    }
    $node = $scenario['nodes'][$state['node']] ?? null;
    $picked = null;
    foreach ($node['replies'] ?? [] as $reply) {
        if ((string)$reply['id'] === $replyId) {
            $picked = $reply;
            break;
        }
    }
    if (!$picked) {
        throw new InvalidArgumentException('Такой реплики нет');
    }
    $state['turns'][] = [
        'id' => $replyId,
        'text' => (string)$picked['text'],
        'score' => (int)($picked['score'] ?? 0),
    ];
    $next = (string)$picked['next'];
    $nextNode = $scenario['nodes'][$next] ?? null;
    if (!$nextNode) {
        throw new InvalidArgumentException('Ветка оборвана');
    }
    $state['node'] = $next;
    $state['finished'] = !empty($nextNode['end']);
    if ($state['finished']) {
        $scores = array_map(fn($turn) => (int)$turn['score'], $state['turns']);
        $best = null;
        $worst = null;
        foreach ($state['turns'] as $turn) {
            if ($best === null || $turn['score'] > $best['score']) {
                $best = $turn;
            }
            if ($worst === null || $turn['score'] <= $worst['score']) {
                $worst = $turn;
            }
        }
        $state['counted'] = true;
        $state['score'] = $scores ? array_sum($scores) / (count($scores) * 2) : 0.0;
        $state['best_line'] = $best['text'] ?? '';
        $state['worst_line'] = ($worst && $best && $worst['text'] !== $best['text']) ? $worst['text'] : '';
        $state['debrief'] = 'Ходов: ' . count($state['turns'])
            . '. Лучшая реплика: ' . $state['best_line']
            . ($state['worst_line'] !== '' ? '. Слабая реплика: ' . $state['worst_line'] : '')
            . '. Разбор собран по веткам, без модели.';
    }
    return $state;
}

/**
 * Итог блока: мини-проект попадает в портфолио, сквозной кейс даёт перенос.
 * Без верного сквозного кейса переноса нет.
 *
 * @param array{score?:float,known?:bool}|null $capstone
 */
function growthApplyFinale(string $projectText, ?array $capstone): array
{
    $text = trim($projectText);
    $score = $capstone !== null && !empty($capstone['known']) ? (float)($capstone['score'] ?? 0) : null;
    return [
        'portfolio' => $text !== '',
        'project_text' => $text,
        'capstone_score' => $score,
        'transfer' => $score !== null && $score >= 1,
    ];
}

function growthCapstoneGrade(array $question, string $optionId): array
{
    $known = false;
    $correct = false;
    foreach ($question['options'] ?? [] as $opt) {
        if ((string)($opt['id'] ?? '') !== $optionId) {
            continue;
        }
        $known = true;
        $correct = !empty($opt['correct']);
    }
    return ['known' => $known, 'score' => $correct ? 1.0 : 0.0];
}

/** Экран сквозного кейса: без отметки верного варианта. */
function growthCapstonePublic(array $question): array
{
    $options = [];
    foreach ($question['options'] ?? [] as $opt) {
        if (!is_array($opt)) {
            continue;
        }
        $options[] = [
            'id' => (string)($opt['id'] ?? ''),
            'text' => (string)($opt['text'] ?? ''),
        ];
    }
    return [
        'block' => (string)($question['block'] ?? ''),
        'prompt' => (string)($question['prompt'] ?? ''),
        'options' => $options,
    ];
}

/**
 * Успешное повторение не раньше чем через день после первого ответа по теме.
 *
 * @param list<array{score?:float,phase?:string,at?:int}> $attempts
 */
function growthHasDelayedReview(array $attempts, int $minGap = 86400): bool
{
    $first = null;
    foreach ($attempts as $attempt) {
        $at = (int)($attempt['at'] ?? 0);
        if ($at <= 0) {
            continue;
        }
        if ($first === null || $at < $first) {
            $first = $at;
        }
    }
    if ($first === null) {
        return false;
    }
    foreach ($attempts as $attempt) {
        if (($attempt['phase'] ?? '') !== 'review') {
            continue;
        }
        if ((float)($attempt['score'] ?? 0) < 1) {
            continue;
        }
        if ((int)($attempt['at'] ?? 0) >= $first + $minGap) {
            return true;
        }
    }
    return false;
}

function growthKanbanCard(string $stepTitle): array
{
    $title = trim($stepTitle);
    if ($title === '') {
        throw new InvalidArgumentException('Пустой шаг плана');
    }
    return [
        'project_title' => GROWTH_PLAN_PROJECT_TITLE,
        'is_public' => 0,
        'task_title' => $title,
        'status' => 'backlog',
        'priority' => 'medium',
    ];
}

function growthMayAwardBadge(bool $mastered): bool
{
    return $mastered;
}

function growthBadgeKey(string $skillCode): string
{
    $code = strtolower(preg_replace('/[^a-z0-9_]+/', '_', $skillCode) ?? '');
    return 'growth_' . trim($code, '_');
}
