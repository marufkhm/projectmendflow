<?php
/**
 * Автопилот «Развития». Правила — без БД и без модели; модель всегда подменяется заглушкой.
 * Запуск: php tests/growth_autopilot_test.php
 * С базой: GROWTH_SMOKE_DB=1 DB_HOST=… DB_NAME=… DB_USER=… DB_PASS=… php tests/growth_autopilot_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/llm_lib.php';
require_once __DIR__ . '/../api/growth_autopilot_lib.php';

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

$answer = 'Сначала смотрю на метрику удержания, потом проверяю гипотезу на сегменте';
$quote = 'метрику удержания';
$run = static fn(int $level) => [
    ['criterion' => 'полнота ответа', 'level' => $level, 'evidence_quote' => $quote, 'advice' => 'Добавьте вывод'],
];

echo "Решения по работе\n";
$wait = growthAutopilotDecide('open', false, null, $answer, null, 10);
check('ИИ недоступен и прошло мало времени — ждём', $wait['action'] === 'wait');
$late = growthAutopilotDecide('open', false, null, $answer, null, 72);
check('ИИ недоступен 72 часа — перепроверка заданием', $late['action'] === 'retest');
$graded = growthAutopilotDecide('open', true, [$run(2), $run(2)], $answer, null, 1);
check('отложенная работа: панель сошлась — оценка', $graded['action'] === 'grade', json_encode($graded, JSON_UNESCAPED_UNICODE));
check('оценка панели равна уровню из рубрики', abs($graded['score'] - 2 / 3) < 1e-9, (string)($graded['score'] ?? ''));
$low = growthAutopilotDecide('low_agreement', true, [$run(2), $run(2)], $answer, null, 1);
check('спорная работа идёт с весом 0.25', abs(growthAttemptWeight('case', 0, 'llm', $low['agreement'], 'live') - 0.25) < 1e-9);
$split = growthAutopilotDecide('low_agreement', true, [$run(0), $run(3), $run(1)], $answer, null, 1);
check('панель разошлась — оценки нет, перепроверка заданием', $split['action'] === 'retest' && $split['reason'] === 'panel_split', json_encode($split, JSON_UNESCAPED_UNICODE));

echo "Апелляция\n";
$raise = growthAutopilotDecide('appeal', true, [$run(3), $run(3)], $answer, 0.33, 0);
check('панель выше прежней оценки — апелляция принята', $raise['action'] === 'raise');
$same = growthAutopilotDecide('appeal', true, [$run(1), $run(1)], $answer, 0.33, 0);
check('панель не выше — оценка остаётся', $same['action'] === 'uphold');
$lower = growthAutopilotDecide('appeal', true, [$run(0), $run(0)], $answer, 1.0, 0);
check('панель ниже — оценка всё равно не снижается', $lower['action'] === 'uphold');

echo "Выбор задания и жалобы\n";
$rows = [
    ['id' => 1, 'payload' => '{"options":[{"id":"a"}]}', 'attempted' => 0],
    ['id' => 2, 'payload' => '{"key_ideas":["x"]}', 'attempted' => 0],
    ['id' => 3, 'payload' => '{"options":[{"id":"a"}]}', 'attempted' => 4],
    ['id' => 4, 'payload' => '{"options":[{"id":"a"}]}', 'attempted' => 1],
];
check('исходное задание не выбирается', growthAutopilotPickRetest($rows, 1) === 4);
check('открытое задание не выбирается', growthAutopilotPickRetest([$rows[1]], 0) === null);
check('жалоба отклонена, только если оба подтвердили', growthAutopilotRecheckDecide([['ok' => true], ['ok' => true]])['action'] === 'reject');
check('одно сомнение скрывает материал', growthAutopilotRecheckDecide([['ok' => true], ['ok' => false, 'problem' => 'x']])['action'] === 'hide');
check('ответ без ok считается сомнением', growthAutopilotRecheckDecide([['ok' => true], ['ok' => 'true']])['action'] === 'hide');
check('нет ответа модели — ждём', growthAutopilotRecheckDecide([['ok' => true], null])['action'] === 'wait');
$messages = growthAutopilotRecheckMessages(['body' => 'Вопрос', 'extra' => null, 'raw_text' => ''], 'fact_error');
check('текст жалобы в модель не уходит', !str_contains(json_encode($messages, JSON_UNESCAPED_UNICODE), 'comment'));

echo "Застрявшая тема\n";
$stuck = growthAfterTestFail(1, false, 10);
check('10 попыток не ведут к человеку', $stuck['next_action'] === 'remediate' && $stuck['postpone_days'] > 0);
check('журнал удаляется вместе с данными ученика', in_array('pd_autopilot_events', growthUserDataTables(), true));

if (getenv('GROWTH_SMOKE_DB') === '1') {
    echo "База\n";
    $pdo = new PDO(
        'mysql:host=' . getenv('DB_HOST') . ';port=' . (getenv('DB_PORT') ?: '3306') . ';dbname=' . getenv('DB_NAME') . ';charset=utf8mb4',
        getenv('DB_USER'),
        getenv('DB_PASS'),
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
    );
    $pdo->exec("CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        role VARCHAR(40) NOT NULL DEFAULT 'student',
        is_admin TINYINT NOT NULL DEFAULT 0,
        first_name VARCHAR(80) DEFAULT NULL,
        last_name VARCHAR(80) DEFAULT NULL,
        email VARCHAR(190) DEFAULT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    require_once __DIR__ . '/../api/growth_schema_lib.php';
    require_once __DIR__ . '/../api/growth_seed_lib.php';
    ensureGrowthSchema($pdo);
    ensureGrowthSeed($pdo);

    $tag = 'autopilot-test-' . uniqid();
    $pdo->prepare('INSERT INTO users (email, first_name, last_name) VALUES (?, ?, ?)')->execute([$tag . '@test.local', 'Айгерим', 'Тестова']);
    $userId = (int)$pdo->lastInsertId();
    $pdo->prepare('INSERT INTO pd_consents (user_id, data_ok, ai_ok) VALUES (?, 1, 1)')->execute([$userId]);
    $skillId = (int)$pdo->query('SELECT id FROM pd_skills ORDER BY id LIMIT 1')->fetchColumn();
    $newItem = $pdo->prepare("INSERT INTO pd_items (skill_id, type, prompt, payload, status, origin) VALUES (?, ?, ?, ?, 'live', 'manual')");
    $newItem->execute([$skillId, 'task', $tag . ' открытое', '{"key_ideas":["метрика"]}']);
    $openId = (int)$pdo->lastInsertId();
    $newItem->execute([$skillId, 'quiz', $tag . ' тест', '{"options":[{"id":"a","text":"Да","correct":true},{"id":"b","text":"Нет","correct":false}]}']);
    $quizId = (int)$pdo->lastInsertId();

    $attempt = static function (?float $score = null, float $weight = 0) use ($pdo, $userId, $openId, $answer): int {
        $pdo->prepare(
            "INSERT INTO pd_attempts (user_id, item_id, phase, answer, confidence, score, grade_source, weight) VALUES (?, ?, 'case', ?, 2, ?, 'llm', ?)"
        )->execute([$userId, $openId, json_encode(['text' => $answer, 'criteria' => []], JSON_UNESCAPED_UNICODE), $score, $weight]);
        return (int)$pdo->lastInsertId();
    };
    $mastery = static function () use ($pdo, $userId, $skillId): array {
        return growthLoadMastery($pdo, $userId, $skillId);
    };
    $status = static function (int $attemptId) use ($pdo): string {
        $st = $pdo->prepare('SELECT status FROM pd_review_queue WHERE attempt_id = ?');
        $st->execute([$attemptId]);
        return (string)$st->fetchColumn();
    };
    $seen = [];
    $chatLevels = static function (array $levels) use (&$seen, $quote): callable {
        $i = 0;
        return static function (array $messages, bool $second) use (&$i, $levels, &$seen, $quote): string {
            $seen[] = json_encode($messages, JSON_UNESCAPED_UNICODE);
            $level = $levels[$i++ % count($levels)];
            return json_encode(['criteria' => [
                ['criterion' => 'полнота ответа', 'level' => $level, 'evidence_quote' => $quote, 'advice' => 'Совет'],
            ]], JSON_UNESCAPED_UNICODE);
        };
    };

    // 1. Работа вне группы больше не висит в очереди: панель сходится, уровень растёт.
    $a1 = $attempt();
    growthAutopilotEnqueue($pdo, $a1, 'open', 'ai_unavailable');
    $before = $mastery();
    $r1 = growthAutopilotResolve($pdo, growthAutopilotQueueRows($pdo, 1, $a1)[0], $chatLevels([3, 3]));
    $after = $mastery();
    check('работа вне группы оценена и закрыта', $r1['action'] === 'grade' && $status($a1) === 'done', json_encode($r1, JSON_UNESCAPED_UNICODE));
    check('оценка подняла уровень', $after['p'] > $before['p'], $before['p'] . ' -> ' . $after['p']);
    check('в модель не ушли имя и почта', !str_contains(implode('', $seen), 'Айгерим') && !str_contains(implode('', $seen), '@test.local'));

    // 2. Панель разошлась: уровень прежний, ученику поставлен вопрос с автопроверкой.
    $a2 = $attempt();
    growthAutopilotEnqueue($pdo, $a2, 'low_agreement', 'low_agreement');
    $before = $mastery();
    $r2 = growthAutopilotResolve($pdo, growthAutopilotQueueRows($pdo, 1, $a2)[0], $chatLevels([0, 3, 1]));
    check('разошлись — перепроверка', $r2['action'] === 'retest' && $status($a2) === 'done', json_encode($r2, JSON_UNESCAPED_UNICODE));
    check('разошлись — уровень не изменился', abs($mastery()['p'] - $before['p']) < 1e-9);
    $card = $pdo->prepare('SELECT COUNT(*) FROM pd_review_cards WHERE user_id = ? AND item_id = ?');
    $card->execute([$userId, $r2['retest_item_id'] ?? 0]);
    check('вопрос с автопроверкой в повторениях', (int)$card->fetchColumn() === 1 && ($r2['retest_item_id'] ?? 0) !== $openId);

    // 3. Апелляция поднимает и никогда не снижает.
    $a3 = $attempt(0.34, 0.25);
    $before = $mastery();
    $r3 = growthAutopilotAppeal($pdo, $userId, $a3, $chatLevels([3, 3]));
    $score = $pdo->prepare('SELECT score FROM pd_attempts WHERE id = ?');
    $score->execute([$a3]);
    check('апелляция принята', $r3['action'] === 'raise' && abs((float)$score->fetchColumn() - 1.0) < 1e-9, json_encode($r3, JSON_UNESCAPED_UNICODE));
    check('апелляция не считается новой попыткой', $mastery()['n'] === $before['n'] && $mastery()['p'] >= $before['p']);
    $a4 = $attempt(1.0, 0.25);
    $before = $mastery();
    $r4 = growthAutopilotAppeal($pdo, $userId, $a4, $chatLevels([0, 0]));
    $score->execute([$a4]);
    check('апелляция не снижает оценку', $r4['action'] === 'uphold' && abs((float)$score->fetchColumn() - 1.0) < 1e-9);
    check('апелляция не снижает уровень', abs($mastery()['p'] - $before['p']) < 1e-9);

    // 4. Чужую работу оспорить нельзя.
    check('чужая работа не оспаривается', growthAutopilotAppeal($pdo, $userId + 100000, $a4, $chatLevels([3, 3])) === null);

    // 5. Без согласия на ИИ работа не уходит в модель.
    $pdo->prepare('UPDATE pd_consents SET ai_ok = 0 WHERE user_id = ?')->execute([$userId]);
    $a5 = $attempt();
    growthAutopilotEnqueue($pdo, $a5, 'open', 'ai_unavailable');
    $seen = [];
    $r5 = growthAutopilotResolve($pdo, growthAutopilotQueueRows($pdo, 1, $a5)[0], $chatLevels([3, 3]));
    check('нет согласия — модель не вызвана', $r5['action'] === 'wait' && $seen === [], json_encode($r5, JSON_UNESCAPED_UNICODE));
    $r5b = growthAutopilotResolve($pdo, growthAutopilotQueueRows($pdo, 1, $a5)[0], $chatLevels([3, 3]), date('Y-m-d H:i:s', time() + 73 * 3600));
    check('через 72 часа без согласия — перепроверка заданием', $r5b['action'] === 'retest' && $seen === []);
    $pdo->prepare('UPDATE pd_consents SET ai_ok = 1 WHERE user_id = ?')->execute([$userId]);

    // 6. Застрявшая тема открывается сама.
    $topicId = (int)$pdo->query('SELECT id FROM pd_topics ORDER BY id LIMIT 1')->fetchColumn();
    $pdo->prepare(
        "INSERT INTO pd_topic_progress (user_id, topic_id, entry_mode, step, status, test_fails, resume_at)
         VALUES (?, ?, 'base', 'lesson', 'stuck', 3, DATE_SUB(NOW(), INTERVAL 1 HOUR))"
    )->execute([$userId, $topicId]);
    check('автопилот открыл тему', growthAutopilotUnstick($pdo) >= 1);
    $st = $pdo->prepare('SELECT status, test_fails FROM pd_topic_progress WHERE user_id = ? AND topic_id = ?');
    $st->execute([$userId, $topicId]);
    $progress = $st->fetch();
    check('статус active, счётчик сброшен', $progress['status'] === 'active' && (int)$progress['test_fails'] === 0);

    // 7. Жалоба: подтверждена, материал скрыт. Отклонена — материал остаётся.
    $report = $pdo->prepare(
        "INSERT INTO pd_item_reports (user_id, entity, entity_id, reporter_role, kind, reason, status)
         VALUES (?, 'item', ?, 'learner', 'report', 'fact_error', 'rechecking')"
    );
    $report->execute([$userId, $quizId]);
    $pdo->exec("UPDATE pd_item_reports SET status = 'rejected' WHERE status IN ('open','rechecking') AND entity_id <> {$quizId}");
    $reject = growthAutopilotRecheckReports($pdo, 5, static fn() => '{"ok":true,"problem":""}');
    $item = $pdo->prepare('SELECT status FROM pd_items WHERE id = ?');
    $item->execute([$quizId]);
    check('оба подтвердили — материал остался', $reject['rejected'] === 1 && $item->fetchColumn() === 'live', json_encode($reject));
    $report->execute([$userId, $quizId]);
    $hide = growthAutopilotRecheckReports($pdo, 5, static fn(array $m, bool $second) => $second ? '{"ok":false,"problem":"Неверный ключ"}' : '{"ok":true,"problem":""}');
    $item->execute([$quizId]);
    check('сомнение — материал скрыт', $hide['hidden'] === 1 && $item->fetchColumn() === 'hidden', json_encode($hide));
    check('без источника замена не создаётся', $hide['replaced'] === 0);

    // 8. Замена из источника проходит ворота, плохой кандидат — нет.
    $source = 'Метрика удержания показывает, какая доля пользователей возвращается в продукт через заданный период времени после первого использования.';
    $pdo->exec("INSERT IGNORE INTO pd_sources (code, name, license_code, usage_mode) VALUES ('autopilot_test', 'Тест', 'CC-BY-SA-4.0', 'summary_link')");
    $sourceRow = (int)$pdo->query("SELECT id FROM pd_sources WHERE code = 'autopilot_test'")->fetchColumn();
    $pdo->prepare(
        "INSERT INTO pd_source_docs (source_id, url, canonical_url, title, fetched_at, http_status, content_hash, simhash, raw_text)
         VALUES (?, ?, ?, 'Тест', NOW(), 200, ?, 0, ?)"
    )->execute([$sourceRow, 'https://example.org/' . $tag, 'https://example.org/' . $tag, hash('sha256', $tag), $source]);
    $docId = (int)$pdo->lastInsertId();
    $pdo->prepare(
        "UPDATE pd_items SET source_doc_id = ?, source_url = 'https://example.org', license_code = 'CC-BY-SA-4.0', derivation = 'summary', attribution_text = 'Тест, CC BY-SA' WHERE id = ?"
    )->execute([$docId, $quizId]);
    $scores = array_fill_keys(GROWTH_CRITIC_KEYS, 5);
    $good = json_encode([
        'prompt' => 'Что показывает метрика удержания в продукте?',
        'options' => [
            ['id' => 'a', 'text' => 'Долю возвращающихся пользователей', 'correct' => true],
            ['id' => 'b', 'text' => 'Долю новых платящих клиентов', 'correct' => false],
            ['id' => 'c', 'text' => 'Среднюю длительность одного визита', 'correct' => false],
        ],
        'evidence' => ['prompt' => 'Метрика удержания показывает', 'key' => 'какая доля пользователей возвращается'],
        'critic' => $scores,
    ], JSON_UNESCAPED_UNICODE);
    $call = 0;
    $newId = growthAutopilotReplaceItem($pdo, $quizId, 'Неверный ключ', static function () use (&$call, $good, $scores) {
        return $call++ === 0 ? $good : json_encode(['answer' => 'a', 'scores' => $scores]);
    });
    check('замена создана', $newId !== null, (string)$pdo->query("SELECT message FROM pd_autopilot_events WHERE item_id = {$quizId} ORDER BY id DESC LIMIT 1")->fetchColumn());
    if ($newId) {
        $st = $pdo->prepare('SELECT status, origin, variant_of FROM pd_items WHERE id = ?');
        $st->execute([$newId]);
        $row = $st->fetch();
        check('замена на испытательном сроке', $row['status'] === 'probation' && $row['origin'] === 'llm' && (int)$row['variant_of'] === $quizId);
    }
    $call = 0;
    $bad = growthAutopilotReplaceItem($pdo, $quizId, 'Неверный ключ', static function () use (&$call, $good, $scores) {
        return $call++ === 0 ? $good : json_encode(['answer' => 'b', 'scores' => $scores]);
    });
    check('слепой прогон не совпал с ключом — замены нет', $bad === null);

    // 8б. Таблицы кабинета удаляются и на старой базе.
    $pdo->exec('CREATE TABLE IF NOT EXISTS pd_groups (id INT PRIMARY KEY)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS pd_group_members (group_id INT, user_id INT, CONSTRAINT fk_t_gm FOREIGN KEY (group_id) REFERENCES pd_groups(id))');
    $pdo->exec('ALTER TABLE pd_review_queue ADD COLUMN IF NOT EXISTS group_id INT DEFAULT NULL');
    growthExecSqlFile($pdo, GROWTH_SCHEMA_AUTOPILOT_FILE);
    $left = $pdo->query("SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME IN ('pd_groups','pd_group_members','pd_assignments','pd_group_item_hides','pd_teacher_access_log')")->fetchColumn();
    check('таблицы кабинета удалены', (int)$left === 0);
    check('колонка group_id удалена', growthColumnType($pdo, 'pd_review_queue', 'group_id') === null);
    check('причины в очереди остались', growthColumnType($pdo, 'pd_review_queue', 'kind') !== null);

    // 9. Журнал виден ученику и удаляется вместе с его данными.
    check('ученик видит решения', count(growthAutopilotFeed($pdo, $userId, 20)) >= 5);
    $pdo->prepare('DELETE FROM pd_autopilot_events WHERE user_id = ?')->execute([$userId]);
    check('журнал чистится', growthAutopilotFeed($pdo, $userId) === []);
}

echo "\n{$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
