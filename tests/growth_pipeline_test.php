<?php
/**
 * Ворота конвейера и фикстура блока 1 без живого LLM.
 * Запуск: php tests/growth_pipeline_test.php
 * С базой: GROWTH_SMOKE_DB=1 и переменные DB_HOST, DB_NAME, DB_USER, DB_PASS.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/growth_quality_lib.php';
require_once __DIR__ . '/../api/growth_sources_lib.php';
require_once __DIR__ . '/../api/growth_block1_lib.php';
require_once __DIR__ . '/../api/growth_schema_lib.php';
require_once __DIR__ . '/../api/growth_content.php';
require_once __DIR__ . '/../api/growth_blocks_2_6.php';
require_once __DIR__ . '/../api/growth_blocks_7_10.php';
require_once __DIR__ . '/../api/growth_reports_lib.php';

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

function criticScores(int $n = 5): array
{
    $scores = [];
    foreach (GROWTH_CRITIC_KEYS as $key) {
        $scores[$key] = $n;
    }
    return $scores;
}

function goodQuiz(array $patch = []): array
{
    $base = [
        'target' => 'item',
        'usage_mode' => 'verbatim',
        'license_code' => 'CC-BY-SA-4.0',
        'attribution_text' => 'Источник: Википедия, «Менеджер по продукту». CC BY-SA 4.0.',
        'source_url' => 'https://ru.wikipedia.org/wiki/Test',
        'url_ok' => true,
        'derivation' => 'summary',
        'payload' => [
            'type' => 'quiz',
            'prompt' => 'Кто управляет продуктом и отвечает за анализ рынка?',
            'options' => [
                ['id' => 'a', 'text' => 'Менеджер по продукту', 'correct' => true],
                ['id' => 'b', 'text' => 'Только курьер склада', 'correct' => false],
                ['id' => 'c', 'text' => 'Только охранник офиса', 'correct' => false],
                ['id' => 'd', 'text' => 'Только внешний аудитор', 'correct' => false],
            ],
        ],
        'evidence' => [
            'prompt' => 'человек, управляющий продуктом',
            'key' => 'анализ рынка',
        ],
        'critic' => criticScores(),
        'cross' => ['scores' => criticScores(), 'key_agrees' => true],
        'blind_answers' => ['a', 'a'],
    ];
    foreach ($patch as $key => $value) {
        if ($key === 'payload' && is_array($value)) {
            $base['payload'] = array_replace($base['payload'], $value);
        } else {
            $base[$key] = $value;
        }
    }
    return $base;
}

$sourceText = growthBlock1Sources()['wiki_ru_pm']['text'];

echo "Статусы и правила испытательного срока\n";
check('draft → probation', growthMapLegacyItemStatus('draft') === 'probation');
check('reviewed → live', growthMapLegacyItemStatus('reviewed') === 'live');
check('live остаётся live', growthMapLegacyItemStatus('live') === 'live');
check('flagged → hidden', growthMapLegacyItemStatus('flagged') === 'hidden');
check('verbatim хранит текст', growthStoredSourceText('verbatim', 'абзац') === 'абзац');
check('пересказ не кладёт полный текст в базу', growthStoredSourceText('summary_link', 'абзац') === null);
check('только ссылка не хранит текст', growthStoredSourceText('link_only', 'секрет') === null);
check('флаг скрывает сразу', growthReportShouldHide('flag', 0, 0));
check('одна жалоба не скрывает', !growthReportShouldHide('report', 1, 100));
check('три жалобы скрывают', growthReportShouldHide('report', 3, 10));
check('5% ответивших скрывают', growthReportShouldHide('report', 1, 20));
check('сотрудник университета может ставить флаг', growthRoleCanFlag('university'));
check('админ может ставить флаг', growthRoleCanFlag('admin') && growthRoleCanFlag(null, true));
check('ученик не ставит флаг', !growthRoleCanFlag('student'));
$mix = growthLimitProbationShare([
    ['id' => 1, 'status' => 'live'],
    ['id' => 2, 'status' => 'live'],
    ['id' => 3, 'status' => 'probation'],
    ['id' => 4, 'status' => 'probation'],
    ['id' => 5, 'status' => 'probation'],
    ['id' => 6, 'status' => 'hidden'],
], 0.3);
$prob = 0;
$shown = 0;
foreach ($mix as $item) {
    if ($item['status'] === 'hidden') {
        continue;
    }
    $shown++;
    if ($item['status'] === 'probation') {
        $prob++;
    }
}
check('в наборе не больше 30% probation', $shown > 0 && $prob / $shown <= 0.3 + 1e-9, (string)$prob . '/' . $shown);

echo "Реестр источников\n";
$registry = growthContentSourceRegistry();
check('в реестре не меньше 20 источников', count($registry) >= 20, (string)count($registry));
$byCode = [];
foreach ($registry as $row) {
    $byCode[$row['code']] = $row;
}
check('Википедия verbatim и CC BY-SA', $byCode['wikipedia']['usage_mode'] === 'verbatim' && $byCode['wikipedia']['share_alike'] === 1);
check('Хабр только ссылка', $byCode['habr']['usage_mode'] === 'link_only');
check('vc.ru выключен', (int)$byCode['vc_ru']['enabled'] === 0 && $byCode['vc_ru']['usage_mode'] === 'link_only');
check('OpenStax помечен как некоммерческий', (int)$byCode['openstax']['non_commercial'] === 1);
$messages = growthContentPromptMessages('Роль', 'Менеджер по продукту', $sourceText);
$prompt = $messages[0]['content'] . $messages[1]['content'];
check('промпт фиксирует версию и JSON-поля', str_contains($prompt, GROWTH_CONTENT_PROMPT_VERSION) && str_contains($prompt, 'evidence') && str_contains($prompt, 'blind_answers'));

echo "Годный вопрос проходит все ворота\n";
$good = growthQualityEvaluate(goodQuiz(), $sourceText);
check('годный квиз опубликован бы', $good['passed'], growthQualityFailedReason($good));

echo "30 заведомо плохих вопросов\n";
$bad = [];
$bad[] = goodQuiz(['payload' => ['options' => [
    ['id' => 'a', 'text' => 'Менеджер по продукту', 'correct' => true],
    ['id' => 'b', 'text' => 'Тот же человек', 'correct' => true],
    ['id' => 'c', 'text' => 'Только курьер', 'correct' => false],
    ['id' => 'd', 'text' => 'Только аудитор', 'correct' => false],
]]]);
$bad[] = goodQuiz(['payload' => ['prompt' => 'Кто смотрит на рынок продукта в компании?']]);
$bad[1]['payload']['options'][1]['correct'] = true;
$bad[] = goodQuiz();
$bad[2]['payload']['options'][2]['correct'] = true;
$bad[] = goodQuiz();
$bad[3]['payload']['options'][3]['correct'] = true;
$bad[] = goodQuiz();
foreach ($bad[4]['payload']['options'] as $i => $opt) {
    $bad[4]['payload']['options'][$i]['correct'] = false;
}
$bad[] = goodQuiz(['payload' => ['prompt' => 'Кто в компании управляет продуктом целиком?']]);
foreach ($bad[5]['payload']['options'] as $i => $opt) {
    $bad[5]['payload']['options'][$i]['correct'] = false;
}
$long = 'Менеджер по продукту смотрит на рынок, требования и результат для компании';
for ($i = 0; $i < 3; $i++) {
    $q = goodQuiz();
    $q['payload']['options'][0]['text'] = $long . str_repeat(' и качество сервиса', $i + 1);
    foreach ([1, 2, 3] as $k) {
        $q['payload']['options'][$k]['text'] = 'нет';
    }
    $bad[] = $q;
}
for ($i = 0; $i < 3; $i++) {
    $q = goodQuiz();
    $q['payload']['options'][3]['text'] = 'все перечисленное';
    $bad[] = $q;
}
for ($i = 0; $i < 3; $i++) {
    $q = goodQuiz();
    unset($q['evidence']['prompt']);
    $bad[] = $q;
}
for ($i = 0; $i < 3; $i++) {
    $q = goodQuiz();
    $q['evidence']['key'] = 'этой цитаты нет в тексте источника номер ' . $i;
    $bad[] = $q;
}
$bad[] = goodQuiz(['payload' => [
    'prompt' => 'Who owns the product strategy and the market outcomes?',
    'options' => [
        ['id' => 'a', 'text' => 'The product manager owns outcomes', 'correct' => true],
        ['id' => 'b', 'text' => 'Only the courier does this work', 'correct' => false],
        ['id' => 'c', 'text' => 'Only the office guard', 'correct' => false],
        ['id' => 'd', 'text' => 'Only the external auditor', 'correct' => false],
    ],
]]);
$bad[] = goodQuiz(['payload' => [
    'prompt' => 'Which role specifies functional requirements for the product?',
    'options' => [
        ['id' => 'a', 'text' => 'Product manager specifies requirements', 'correct' => true],
        ['id' => 'b', 'text' => 'Only warehouse courier', 'correct' => false],
        ['id' => 'c', 'text' => 'Only night guard', 'correct' => false],
        ['id' => 'd', 'text' => 'Only tax auditor', 'correct' => false],
    ],
]]);
$bad[] = goodQuiz(['payload' => ['prompt' => 'Напишите на почту pm@example.com, кто управляет продуктом?']]);
$bad[] = goodQuiz(['payload' => ['prompt' => 'Позвоните +7 999 123-45-67 и скажите, кто управляет продуктом?']]);
$bad[] = goodQuiz(['payload' => ['prompt' => 'Какой дурак управляет продуктом и смотрит на рынок?']]);
$bad[] = goodQuiz(['payload' => ['prompt' => 'Почему этот идиот не смотрит на анализ рынка продукта?']]);
$text = 'Кто управляет продуктом и отвечает за анализ рынка? Менеджер по продукту Только курьер склада Только охранник офиса Только внешний аудитор';
$hash = growthContentHash($text);
$sim = growthSimhash($text);
$bad[] = goodQuiz();
$bad[count($bad) - 1]['existing_override'] = [['hash' => $hash, 'simhash' => $sim]];
$q = goodQuiz(['payload' => ['prompt' => 'Кто отвечает за продукт, рынок и требования к нему?']]);
$q['url_ok'] = false;
$bad[] = $q;
$copied = growthNormalizeText($sourceText);
$bad[] = goodQuiz([
    'usage_mode' => 'summary_link',
    'payload' => ['prompt' => mb_substr($copied, 0, 280) . ' Кто здесь главный?'],
]);
$q = goodQuiz();
$q['critic']['clarity'] = 2;
$bad[] = $q;
$q = goodQuiz();
$q['cross']['key_agrees'] = false;
$bad[] = $q;
$q = goodQuiz();
$q['blind_answers'] = ['b', 'b'];
$bad[] = $q;

check('собрано 30 плохих вопросов', count($bad) === 30, (string)count($bad));
$rejected = 0;
foreach ($bad as $i => $candidate) {
    $existing = $candidate['existing_override'] ?? [];
    unset($candidate['existing_override']);
    $textForHash = growthPayloadStrings($candidate['payload']);
    if ($existing && isset($bad[$i]['existing_override']) === false) {
        // exact dup: hash of the same payload, recomputed inside the gate
    }
    if ($i === 24) {
        $existing = [['hash' => growthContentHash($textForHash), 'simhash' => growthSimhash($textForHash)]];
    }
    $eval = growthQualityEvaluate($candidate, $sourceText, $existing);
    if (!$eval['passed']) {
        $rejected++;
    } else {
        echo '    пропущен плохой #' . ($i + 1) . "\n";
    }
}
check('ворота отсекают не меньше 90%', $rejected >= 27, $rejected . ' из ' . count($bad));

echo "Фикстура блока 1\n";
$sources = growthBlock1Sources();
$existing = [];
$fixturePass = 0;
$fixtureN = 0;
foreach (growthBlock1Candidates() as $candidate) {
    $fixtureN++;
    $prepared = growthBlock1Prepare($candidate, $sources);
    $doc = $sources[$prepared['source_key']]['text'];
    $eval = growthQualityEvaluate($prepared, $doc, $existing);
    if ($eval['passed']) {
        $fixturePass++;
        $existing[] = [
            'hash' => growthContentHash(growthPayloadStrings($prepared['payload'])),
            'simhash' => growthSimhash(growthPayloadStrings($prepared['payload'])),
        ];
    } else {
        echo '    фикстура не прошла ' . $prepared['target'] . ' — ' . growthQualityFailedReason($eval) . "\n";
    }
}
check('все карточки фикстуры проходят G1–G7', $fixturePass === $fixtureN, $fixturePass . '/' . $fixtureN);
$case = null;
foreach (growthBlock1Candidates() as $candidate) {
    if ($candidate['target'] === 'case') {
        $case = growthBlock1Prepare($candidate, $sources);
    }
}
check('кейс содержит ссылку и «что пошло не так»', $case && str_starts_with($case['source_url'], 'https://') && trim($case['payload']['what_went_wrong']) !== '');
$noQuote = goodQuiz();
$noQuote['evidence'] = [];
check('кандидат без цитаты не проходит', !growthQualityEvaluate($noQuote, $sourceText)['passed']);

echo "Фикстура блоков 2–6\n";
$pack26 = growthBlocks26Pack();
$existing26 = [];
$pass26 = 0;
$topics26 = [];
foreach ($pack26['candidates'] as $candidate) {
    $topics26[$candidate['topic_code']] = true;
    $doc = $pack26['sources'][$candidate['source_key']]['text'];
    $eval = growthQualityEvaluate($candidate, $doc, $existing26);
    if ($eval['passed']) {
        $pass26++;
        $existing26[] = [
            'hash' => growthContentHash(growthPayloadStrings($candidate['payload'])),
            'simhash' => growthSimhash(growthPayloadStrings($candidate['payload'])),
        ];
    } else {
        echo '    ' . growthQualityFailedReason($eval) . ' — ' . $candidate['topic_code'] . "\n";
    }
}
check('блоки 2–6: все кандидаты проходят G1–G7', $pass26 === count($pack26['candidates']), $pass26 . '/' . count($pack26['candidates']));
check('блоки 2–6 закрывают 25 тем', count($topics26) === 25, (string)count($topics26));
$interviewItems = 0;
foreach ($pack26['candidates'] as $candidate) {
    if ($candidate['topic_code'] === 'pm.b02.interviews' && $candidate['target'] === 'item') {
        $interviewItems++;
    }
}
check('у интервью хватает вопросов на мини-тест', $interviewItems >= 6, (string)$interviewItems);

echo "Фикстура блоков 7–10 и soft skills\n";
$pack710 = growthBlocks710Pack();
$existing710 = [];
$pass710 = 0;
$topics710 = [];
$soft710 = 0;
foreach ($pack710['candidates'] as $candidate) {
    $topics710[$candidate['topic_code']] = true;
    if (str_starts_with((string)$candidate['topic_code'], 'soft.')) {
        $soft710++;
    }
    $doc = $pack710['sources'][$candidate['source_key']]['text'];
    $eval = growthQualityEvaluate($candidate, $doc, $existing710);
    if ($eval['passed']) {
        $pass710++;
        $existing710[] = [
            'hash' => growthContentHash(growthPayloadStrings($candidate['payload'])),
            'simhash' => growthSimhash(growthPayloadStrings($candidate['payload'])),
        ];
    } else {
        echo '    ' . growthQualityFailedReason($eval) . ' — ' . $candidate['topic_code'] . ' ' . $candidate['target'] . "\n";
    }
}
check('блоки 7–10 и soft skills проходят G1–G7', $pass710 === count($pack710['candidates']), $pass710 . '/' . count($pack710['candidates']));
check('закрыты 20 тем PM и 10 soft skills', count($topics710) === 30, (string)count($topics710));
check('есть карточки soft skills', $soft710 >= 10, (string)$soft710);

echo "Фикстура блоков 11–13\n";
$pack1113 = growthBlocks1113Pack();
$existing1113 = [];
$pass1113 = 0;
$topics1113 = [];
$rubrics1113 = 0;
foreach ($pack1113['candidates'] as $candidate) {
    $topics1113[$candidate['topic_code']] = true;
    if (($candidate['target'] ?? '') === 'rubric') {
        $rubrics1113++;
    }
    $doc = $pack1113['sources'][$candidate['source_key']]['text'];
    $eval = growthQualityEvaluate($candidate, $doc, $existing1113);
    if ($eval['passed']) {
        $pass1113++;
        $existing1113[] = [
            'hash' => growthContentHash(growthPayloadStrings($candidate['payload'])),
            'simhash' => growthSimhash(growthPayloadStrings($candidate['payload'])),
        ];
    } else {
        echo '    ' . growthQualityFailedReason($eval) . ' — ' . $candidate['topic_code'] . ' ' . $candidate['target'] . "\n";
    }
}
check('блоки 11–13 проходят G1–G7', $pass1113 === count($pack1113['candidates']), $pass1113 . '/' . count($pack1113['candidates']));
check('закрыты 13 тем блоков 11–13', count($topics1113) === 13, (string)count($topics1113));
check('у рубрик блоков 11–13 есть слепые эталоны', $rubrics1113 === 3, (string)$rubrics1113);
require_once __DIR__ . '/../api/growth_quota_lib.php';
$quotaText = growthQuotaReportText(['day' => '2026-10-01', 'rows' => [], 'calls' => 3, 'from_cache' => 2]);
check('отчёт квот называет день и кэш', str_contains($quotaText, '2026-10-01') && str_contains($quotaText, 'из кэша: 2'));

if (getenv('GROWTH_SMOKE_DB') === '1') {
    echo "База\n";
    $pdo = new PDO(
        'mysql:host=' . getenv('DB_HOST') . ';dbname=' . getenv('DB_NAME') . ';charset=utf8mb4',
        getenv('DB_USER'),
        getenv('DB_PASS'),
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
    );
    $pdo->exec("CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        role VARCHAR(40) NOT NULL DEFAULT 'student',
        is_admin TINYINT NOT NULL DEFAULT 0,
        email VARCHAR(190) DEFAULT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    require_once __DIR__ . '/../api/growth_seed_lib.php';
    ensureGrowthSchema($pdo);
    ensureGrowthSeed($pdo);

    $skillId = (int)$pdo->query('SELECT id FROM pd_skills LIMIT 1')->fetchColumn();
    $pdo->exec("ALTER TABLE pd_items MODIFY status ENUM('draft','reviewed','live','flagged') NOT NULL DEFAULT 'draft'");
    $ins = $pdo->prepare('INSERT INTO pd_items (skill_id, type, prompt, status, origin) VALUES (?, \'quiz\', ?, ?, \'manual\')');
    $legacy = ['draft' => 'probation', 'reviewed' => 'live', 'live' => 'live', 'flagged' => 'hidden'];
    $ids = [];
    foreach ($legacy as $old => $new) {
        $prompt = 'legacy-status-' . $old;
        $ins->execute([$skillId, $prompt, $old]);
        $ids[$old] = [(int)$pdo->lastInsertId(), $prompt, $new];
    }
    $before = (int)$pdo->query('SELECT COUNT(*) FROM pd_items')->fetchColumn();
    growthMigrateItemStatus($pdo);
    $after = (int)$pdo->query('SELECT COUNT(*) FROM pd_items')->fetchColumn();
    check('миграция не удаляет строки', $before === $after, $before . '→' . $after);
    $type = growthColumnType($pdo, 'pd_items', 'status');
    check('в ENUM больше нет draft', $type !== null && !str_contains($type, 'draft'), (string)$type);
    foreach ($ids as $old => [$id, $prompt, $expect]) {
        $st = $pdo->prepare('SELECT prompt, status FROM pd_items WHERE id = ?');
        $st->execute([$id]);
        $row = $st->fetch();
        check('строка ' . $old . ' сохранилась как ' . $expect, $row && $row['prompt'] === $prompt && $row['status'] === $expect);
    }

    $run = growthContentRunBlock1($pdo, ['mode' => 'fixture']);
    check('фикстура публикуется без отказов', $run['rejected'] === 0, json_encode(array_filter($run['items'], fn($i) => $i['status'] === 'rejected'), JSON_UNESCAPED_UNICODE));
    $concepts = (int)$pdo->query("SELECT COUNT(*) FROM pd_concepts c JOIN pd_skills s ON s.id=c.skill_id WHERE s.code LIKE 'pm.b01.%' AND c.status='probation'")->fetchColumn();
    $items = (int)$pdo->query("SELECT COUNT(*) FROM pd_items i JOIN pd_skills s ON s.id=i.skill_id WHERE s.code LIKE 'pm.b01.%' AND i.status='probation'")->fetchColumn();
    $cases = (int)$pdo->query("SELECT COUNT(*) FROM pd_cases WHERE source_url LIKE 'https://%' AND what_went_wrong <> '' AND status='probation'")->fetchColumn();
    $rubrics = (int)$pdo->query("SELECT COUNT(*) FROM pd_rubrics WHERE code='pm.b01.role_diff'")->fetchColumn();
    check('в блоке 1 есть понятия', $concepts >= 12, (string)$concepts);
    check('в блоке 1 есть вопросы', $items >= 9, (string)$items);
    check('в блоке 1 есть кейс', $cases >= 1, (string)$cases);
    check('в блоке 1 есть рубрика', $rubrics === 1, (string)$rubrics);
    $raw = $pdo->query("SELECT raw_text FROM pd_source_docs WHERE canonical_url LIKE '%Google_Glass%'")->fetchColumn();
    check('текст CC BY-SA сохранён', is_string($raw) && $raw !== '');
    $habr = (int)$pdo->query("SELECT id FROM pd_sources WHERE code='habr'")->fetchColumn();
    $linkId = growthContentUpsertDoc($pdo, $habr, [
        'url' => 'https://habr.com/ru/example-link-only',
        'title' => 'Пример',
        'lang' => 'ru',
        'text' => 'этот полный текст хранить нельзя',
    ], 'link_only');
    $stored = $pdo->prepare('SELECT raw_text FROM pd_source_docs WHERE id=?');
    $stored->execute([$linkId]);
    check('link_only не сохраняет тело', $stored->fetchColumn() === null);

    $again = growthContentRunBlock1($pdo, ['mode' => 'fixture']);
    check('повторный прогон не плодит карточки', $again['published'] === 0 && $again['skipped'] >= 12, 'published ' . $again['published']);

    $pdo->exec("INSERT INTO users (role, email) VALUES ('student','s1@example.test'),('student','s2@example.test'),('student','s3@example.test'),('university','t@example.test')");
    $uids = $pdo->query("SELECT id, role FROM users WHERE email LIKE '%@example.test' ORDER BY id")->fetchAll();
    $conceptId = (int)$pdo->query("SELECT c.id FROM pd_concepts c JOIN pd_skills s ON s.id=c.skill_id WHERE s.code='pm.b01.pm_role.who'")->fetchColumn();
    $itemId = (int)$pdo->query("SELECT i.id FROM pd_items i WHERE i.prompt LIKE 'За что отвечает менеджер по продукту%' LIMIT 1")->fetchColumn();
    $hidden = false;
    foreach ($uids as $u) {
        if ($u['role'] !== 'student') {
            continue;
        }
        $r = growthSubmitReport($pdo, (int)$u['id'], [
            'entity' => 'concept', 'entity_id' => $conceptId, 'reason' => 'fact_error', 'kind' => 'report',
        ], false);
        $hidden = $r['hidden'];
    }
    $st = $pdo->prepare('SELECT status FROM pd_concepts WHERE id=?');
    $st->execute([$conceptId]);
    check('три жалобы скрывают понятие', $hidden && $st->fetchColumn() === 'hidden');
    $teacher = null;
    foreach ($uids as $u) {
        if ($u['role'] === 'university') {
            $teacher = (int)$u['id'];
        }
    }
    $flag = growthSubmitReport($pdo, $teacher, [
        'entity' => 'item', 'entity_id' => $itemId, 'reason' => 'wrong_key', 'kind' => 'flag',
    ], true);
    $st = $pdo->prepare('SELECT status FROM pd_items WHERE id=?');
    $st->execute([$itemId]);
    check('флаг сотрудника скрывает задание', $flag['hidden'] && $st->fetchColumn() === 'hidden');
    $threw = false;
    try {
        growthSubmitReport($pdo, (int)$uids[0]['id'], [
            'entity' => 'item', 'entity_id' => $itemId, 'reason' => 'other', 'kind' => 'flag',
        ], false);
    } catch (InvalidArgumentException $e) {
        $threw = true;
    }
    check('ученик не может поставить флаг', $threw);
}

echo "\n{$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
