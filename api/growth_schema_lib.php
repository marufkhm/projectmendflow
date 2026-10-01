<?php
/**
 * growth_schema_lib.php — ленивое создание таблиц «Развития» (pd_*).
 * Единственный источник DDL — sql/30_growth.sql; здесь он только применяется.
 */

const GROWTH_SCHEMA_FILE = __DIR__ . '/../sql/30_growth.sql';

const GROWTH_TABLES = [
    'pd_roles', 'pd_skills', 'pd_skill_edges', 'pd_blocks', 'pd_topics', 'pd_concepts',
    'pd_rubrics', 'pd_items', 'pd_materials', 'pd_user_goals', 'pd_mastery',
    'pd_attempts', 'pd_rubric_anchors', 'pd_review_cards',
    'pd_sources', 'pd_source_docs', 'pd_content_candidates', 'pd_quality_checks', 'pd_library_log',
    'pd_llm_calls', 'pd_llm_quota', 'pd_llm_cache',
];

function growthMissingTables(PDO $pdo): array
{
    $in = implode(',', array_fill(0, count(GROWTH_TABLES), '?'));
    $st = $pdo->prepare(
        "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ($in)"
    );
    $st->execute(GROWTH_TABLES);
    $have = array_map('strtolower', $st->fetchAll(PDO::FETCH_COLUMN));
    return array_values(array_diff(GROWTH_TABLES, $have));
}

/** @return string[] */
function growthSplitSql(string $sql): array
{
    $lines = [];
    foreach (preg_split('/\r?\n/', $sql) as $line) {
        if (preg_match('/^\s*--/', $line)) {
            continue;
        }
        $lines[] = $line;
    }
    $parts = preg_split('/;\s*$/m', implode("\n", $lines));
    return array_values(array_filter(array_map('trim', $parts), fn($s) => $s !== ''));
}

/**
 * Если users не InnoDB (старые инсталляции), FK на users(id) не создать —
 * повторяем без него, как ensureSessionsSchema() в db.php.
 */
function growthStripUserForeignKeys(string $stmt): string
{
    return preg_replace(
        '/,\s*CONSTRAINT\s+\w+\s+FOREIGN KEY\s*\(user_id\)\s*REFERENCES\s+users\s*\(id\)[^,\n]*/i',
        '',
        $stmt
    );
}

function ensureGrowthSchema(PDO $pdo): void
{
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;

    if (!growthMissingTables($pdo)) {
        return;
    }
    $sql = is_readable(GROWTH_SCHEMA_FILE) ? file_get_contents(GROWTH_SCHEMA_FILE) : false;
    if ($sql === false) {
        throw new RuntimeException('Не найден sql/30_growth.sql — залейте папку sql/ на сервер');
    }
    foreach (growthSplitSql($sql) as $stmt) {
        try {
            $pdo->exec($stmt);
        } catch (PDOException $e) {
            $fallback = growthStripUserForeignKeys($stmt);
            if ($fallback === $stmt) {
                throw $e;
            }
            $pdo->exec($fallback);
        }
    }
    $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');

    $missing = growthMissingTables($pdo);
    if ($missing) {
        throw new RuntimeException('Не созданы таблицы: ' . implode(', ', $missing));
    }
}
