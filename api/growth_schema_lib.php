<?php
/**
 * growth_schema_lib.php — ленивое создание таблиц «Развития» (pd_*).
 * DDL — sql/30_growth.sql и файлы следующих спринтов; здесь они только применяются.
 */

const GROWTH_SCHEMA_FILE = __DIR__ . '/../sql/30_growth.sql';
const GROWTH_SCHEMA_SPRINT2_FILE = __DIR__ . '/../sql/31_growth_sprint2.sql';
const GROWTH_SCHEMA_SPRINT3_FILE = __DIR__ . '/../sql/32_growth_sprint3.sql';
const GROWTH_SCHEMA_SPRINT4_FILE = __DIR__ . '/../sql/33_growth_sprint4.sql';
const GROWTH_SCHEMA_SPRINT5_FILE = __DIR__ . '/../sql/34_growth_sprint5.sql';
const GROWTH_SCHEMA_SPRINT6_FILE = __DIR__ . '/../sql/35_growth_sprint6.sql';
const GROWTH_SCHEMA_SPRINT7_FILE = __DIR__ . '/../sql/36_growth_sprint7.sql';
const GROWTH_SCHEMA_SPRINT8_FILE = __DIR__ . '/../sql/37_growth_sprint8.sql';
const GROWTH_SCHEMA_AUTOPILOT_FILE = __DIR__ . '/../sql/40_growth_autopilot.sql';

const GROWTH_TABLES = [
    'pd_roles', 'pd_skills', 'pd_skill_edges', 'pd_blocks', 'pd_topics', 'pd_concepts',
    'pd_rubrics', 'pd_items', 'pd_materials', 'pd_user_goals', 'pd_mastery',
    'pd_attempts', 'pd_rubric_anchors', 'pd_review_cards',
    'pd_sources', 'pd_source_docs', 'pd_content_candidates', 'pd_quality_checks', 'pd_library_log',
    'pd_cases', 'pd_item_reports', 'pd_item_stats',
    'pd_llm_calls', 'pd_llm_quota', 'pd_llm_cache',
    'pd_level_claims', 'pd_topic_progress', 'pd_topic_tests',
    'pd_plans', 'pd_plan_steps', 'pd_reflections', 'pd_review_queue', 'pd_worked_examples',
    'pd_consents', 'pd_coach_turns',
    'pd_sim_scenarios', 'pd_sim_runs', 'pd_sim_debriefs', 'pd_coach_threads', 'pd_block_finales',
    'pd_pilot_settings', 'pd_autopilot_events',
];

/**
 * Старые статусы задания → статусы ER (п. 5.12). Строка не удаляется.
 * draft — ещё не в бою, становится испытательным сроком;
 * reviewed — уже принято человеком, остаётся полным весом (live);
 * flagged — скрыто до перепроверки.
 */
function growthMapLegacyItemStatus(string $status): string
{
    return match ($status) {
        'draft' => 'probation',
        'reviewed' => 'live',
        'live' => 'live',
        'flagged' => 'hidden',
        'probation', 'hidden', 'retired' => $status,
        default => 'probation',
    };
}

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

function growthExecSqlFile(PDO $pdo, string $path): void
{
    $sql = is_readable($path) ? file_get_contents($path) : false;
    if ($sql === false) {
        throw new RuntimeException('Не найден ' . basename($path) . ' — залейте папку sql/ на сервер');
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
}

function growthColumnType(PDO $pdo, string $table, string $column): ?string
{
    $st = $pdo->prepare(
        'SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?'
    );
    $st->execute([$table, $column]);
    $type = $st->fetchColumn();
    return $type === false ? null : (string)$type;
}

/**
 * Переводит pd_items.status на probation/live/hidden/retired.
 * Пока в ENUM есть draft, сначала расширяем набор значений, потом
 * переписываем старые метки, потом сужаем ENUM. Идентификаторы строк не меняются.
 */
function growthMigrateItemStatus(PDO $pdo): void
{
    $type = growthColumnType($pdo, 'pd_items', 'status');
    if ($type === null || !str_contains($type, 'draft')) {
        return;
    }
    $pdo->exec(
        "ALTER TABLE pd_items MODIFY status
         ENUM('draft','reviewed','live','flagged','probation','hidden','retired')
         NOT NULL DEFAULT 'probation'"
    );
    $pdo->exec("UPDATE pd_items SET status = 'probation' WHERE status = 'draft'");
    $pdo->exec("UPDATE pd_items SET status = 'live' WHERE status = 'reviewed'");
    $pdo->exec("UPDATE pd_items SET status = 'hidden' WHERE status = 'flagged'");
    $pdo->exec(
        "ALTER TABLE pd_items MODIFY status
         ENUM('probation','live','hidden','retired')
         NOT NULL DEFAULT 'probation'"
    );
}

/** Внешние ключи попытки на план и мини-тест: таблицы появляются в спринте 3. */
function growthLinkAttemptForeignKeys(PDO $pdo): void
{
    $names = [
        'fk_pd_attempts_plan_step' => 'ALTER TABLE pd_attempts ADD CONSTRAINT fk_pd_attempts_plan_step FOREIGN KEY (plan_step_id) REFERENCES pd_plan_steps(id) ON DELETE SET NULL',
        'fk_pd_attempts_topic_test' => 'ALTER TABLE pd_attempts ADD CONSTRAINT fk_pd_attempts_topic_test FOREIGN KEY (topic_test_id) REFERENCES pd_topic_tests(id) ON DELETE SET NULL',
    ];
    $st = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = DATABASE() AND CONSTRAINT_NAME = ?'
    );
    foreach ($names as $name => $sql) {
        $st->execute([$name]);
        if ((int)$st->fetchColumn() > 0) {
            continue;
        }
        try {
            $pdo->exec($sql);
        } catch (PDOException $e) {
            // Родитель без InnoDB или колонка ещё не создана — уровень не теряется.
        }
    }
}

/**
 * Полнотекст по каталогу. Уроки курсов создаются лениво в api/courses.php,
 * поэтому отсутствующая таблица или повторный индекс не роняют схему.
 */
function growthEnsureSprint5Search(PDO $pdo): void
{
    growthAddFulltext($pdo, 'pd_materials', 'ft_pd_materials_text', 'title, summary');
    try {
        $st = $pdo->query(
            "SELECT COUNT(*) FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'mf_course_lessons'"
        );
        if ($st && (int)$st->fetchColumn() > 0) {
            growthAddFulltext($pdo, 'mf_course_lessons', 'ft_mf_lessons_title', 'title');
        }
    } catch (PDOException $e) {
        // Таблица уроков необязательна для «Развития».
    }
}

function growthAddFulltext(PDO $pdo, string $table, string $index, string $columns): void
{
    $allowed = [
        'pd_materials' => ['ft_pd_materials_text' => 'title, summary'],
        'mf_course_lessons' => ['ft_mf_lessons_title' => 'title'],
    ];
    if (($allowed[$table][$index] ?? '') !== $columns) {
        return;
    }
    $st = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?'
    );
    $st->execute([$table, $index]);
    if ((int)$st->fetchColumn() > 0) {
        return;
    }
    try {
        $pdo->exec('ALTER TABLE `' . $table . '` ADD FULLTEXT INDEX `' . $index . '` (' . $columns . ')');
    } catch (PDOException $e) {
        // Движок без полнотекста или таблица ещё не InnoDB.
    }
}

function ensureGrowthSchema(PDO $pdo): void
{
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;

    growthExecSqlFile($pdo, GROWTH_SCHEMA_FILE);
    growthExecSqlFile($pdo, GROWTH_SCHEMA_SPRINT2_FILE);
    growthExecSqlFile($pdo, GROWTH_SCHEMA_SPRINT3_FILE);
    growthExecSqlFile($pdo, GROWTH_SCHEMA_SPRINT4_FILE);
    growthExecSqlFile($pdo, GROWTH_SCHEMA_SPRINT5_FILE);
    growthExecSqlFile($pdo, GROWTH_SCHEMA_SPRINT6_FILE);
    growthExecSqlFile($pdo, GROWTH_SCHEMA_SPRINT7_FILE);
    growthExecSqlFile($pdo, GROWTH_SCHEMA_SPRINT8_FILE);
    growthExecSqlFile($pdo, GROWTH_SCHEMA_AUTOPILOT_FILE);
    growthEnsureSprint5Search($pdo);
    growthMigrateItemStatus($pdo);
    growthLinkAttemptForeignKeys($pdo);
    $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');

    $missing = growthMissingTables($pdo);
    if ($missing) {
        throw new RuntimeException('Не созданы таблицы: ' . implode(', ', $missing));
    }
}
