<?php
/**
 * growth_seed_lib.php — стартовая карта навыков Product Manager для «Развития».
 *
 * Полная карта блоков и тем (п. 5.13); понятия — демо-набор для части тем.
 * Записи ищутся по code: повторный запуск ничего не дублирует.
 *
 *   php api/growth_seed_lib.php
 */

require_once __DIR__ . '/growth_seed_map.php';
require_once __DIR__ . '/growth_seed_concepts.php';

const GROWTH_SEED_PM = [
    'role' => [
        'code'        => 'pm',
        'name_ru'     => 'Product Manager',
        'description' => 'Менеджер продукта: исследует пользователей, выбирает, что делать, и проверяет результат метриками.',
    ],
];

/** Собирает сид: карта + оверлеи понятий. */
function growthSeedPmData(): array
{
    $map = growthSeedMapBlocks();
    $overlays = growthSeedConceptOverlays();
    $blocks = [];
    foreach ($map['blocks'] as $block) {
        $topics = [];
        foreach ($block['topics'] as $topic) {
            $code = $topic['code'];
            if (!empty($overlays[$code])) {
                $topic['concepts'] = $overlays[$code];
            }
            $topics[] = $topic;
        }
        $block['topics'] = $topics;
        $blocks[] = $block;
    }
    return [
        'role'   => GROWTH_SEED_PM['role'],
        'blocks' => $blocks,
        'edges'  => $map['edges'],
    ];
}

/** Все коды узлов pd_skills из сида (темы и понятия). */
function growthSeedSkillCodes(?array $seed = null): array
{
    $seed ??= growthSeedPmData();
    $codes = [];
    foreach ($seed['blocks'] as $block) {
        foreach ($block['topics'] as $topic) {
            $codes[] = $topic['code'];
            foreach ($topic['concepts'] ?? [] as $c) {
                $codes[] = $c['code'];
            }
        }
    }
    return $codes;
}

/** INSERT … ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id) → id новой или существующей строки. */
function growthSeedUpsert(PDO $pdo, string $sql, array $params): int
{
    $pdo->prepare($sql . ' ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)')->execute($params);
    return (int)$pdo->lastInsertId();
}

/** Удаляет блоки роли, которых нет в текущем сиде (устаревшие коды спринта 1). */
function growthSeedPruneBlocks(PDO $pdo, int $roleId, array $blockCodes): void
{
    if (!$blockCodes) {
        return;
    }
    $in = implode(',', array_fill(0, count($blockCodes), '?'));
    $st = $pdo->prepare("SELECT id FROM pd_blocks WHERE role_id = ? AND code NOT IN ($in)");
    $st->execute(array_merge([$roleId], $blockCodes));
    $ids = $st->fetchAll(PDO::FETCH_COLUMN);
    if (!$ids) {
        return;
    }
    $del = $pdo->prepare('DELETE FROM pd_blocks WHERE id = ?');
    foreach ($ids as $id) {
        $del->execute([(int)$id]);
    }
}

/** Загружает сид. Возвращает число узлов карты навыков. */
function growthSeedPm(PDO $pdo, ?array $seed = null): int
{
    $seed ??= growthSeedPmData();
    $pdo->beginTransaction();
    try {
        $r = $seed['role'];
        $roleId = growthSeedUpsert($pdo,
            'INSERT INTO pd_roles (code, name_ru, description) VALUES (?, ?, ?)',
            [$r['code'], $r['name_ru'], $r['description']]);

        growthSeedPruneBlocks($pdo, $roleId, array_column($seed['blocks'], 'code'));

        $skillIds = [];
        $nodes = 0;
        foreach ($seed['blocks'] as $bi => $block) {
            $blockId = growthSeedUpsert($pdo,
                'INSERT INTO pd_blocks (role_id, code, ord, title_ru, description) VALUES (?, ?, ?, ?, ?)',
                [$roleId, $block['code'], $bi + 1, $block['title'], $block['description']]);

            foreach ($block['topics'] as $ti => $t) {
                $layer = $t['layer'] ?? 'pro';
                $topicSkillId = growthSeedUpsert($pdo,
                    'INSERT INTO pd_skills (role_id, parent_id, code, layer, importance, name_ru) VALUES (?, NULL, ?, ?, ?, ?)',
                    [$roleId, $t['code'], $layer, $t['importance'], $t['name']]);
                $skillIds[$t['code']] = $topicSkillId;
                $nodes++;

                $topicId = growthSeedUpsert($pdo,
                    'INSERT INTO pd_topics (block_id, skill_id, ord, element_interactivity, pf_allowed) VALUES (?, ?, ?, ?, ?)',
                    [$blockId, $topicSkillId, $ti + 1, $t['interactivity'], $t['pf_allowed']]);

                foreach ($t['concepts'] ?? [] as $ci => $c) {
                    $conceptSkillId = growthSeedUpsert($pdo,
                        'INSERT INTO pd_skills (role_id, parent_id, code, layer, importance, name_ru) VALUES (?, ?, ?, ?, ?, ?)',
                        [$roleId, $topicSkillId, $c['code'], $layer, $t['importance'], $c['name']]);
                    $skillIds[$c['code']] = $conceptSkillId;
                    $nodes++;

                    growthSeedUpsert($pdo,
                        'INSERT INTO pd_concepts (topic_id, skill_id, ord, problem, concept, example, typical_mistake) VALUES (?, ?, ?, ?, ?, ?, ?)',
                        [$topicId, $conceptSkillId, $ci + 1, $c['problem'], $c['concept'], $c['example'], $c['mistake']]);
                }
            }
        }

        $edge = $pdo->prepare('INSERT IGNORE INTO pd_skill_edges (from_skill_id, to_skill_id, kind, weight) VALUES (?, ?, ?, ?)');
        foreach ($seed['edges'] as [$from, $to, $kind, $weight]) {
            if (isset($skillIds[$from], $skillIds[$to])) {
                $edge->execute([$skillIds[$from], $skillIds[$to], $kind, $weight]);
            }
        }

        $pdo->commit();
        return $nodes;
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

/** Догружает сид, если в базе нет каких-то его узлов (первый запуск или новая версия сида). */
function ensureGrowthSeed(PDO $pdo): void
{
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;

    $codes = growthSeedSkillCodes();
    $in = implode(',', array_fill(0, count($codes), '?'));
    $st = $pdo->prepare("SELECT COUNT(*) FROM pd_skills WHERE code IN ($in)");
    $st->execute($codes);
    if ((int)$st->fetchColumn() < count($codes)) {
        growthSeedPm($pdo);
    }
}

if (PHP_SAPI === 'cli' && isset($argv[0]) && realpath($argv[0]) === __FILE__) {
    require_once __DIR__ . '/db.php';
    require_once __DIR__ . '/growth_schema_lib.php';
    ensureGrowthSchema($pdo);
    echo 'Сид PM: ' . growthSeedPm($pdo) . " узлов карты навыков\n";
    $blocks = count(growthSeedPmData()['blocks']);
    $topics = 0;
    foreach (growthSeedPmData()['blocks'] as $b) {
        $topics += count($b['topics']);
    }
    echo "Блоков: $blocks, тем: $topics\n";
}
