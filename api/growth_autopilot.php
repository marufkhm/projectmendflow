<?php
/**
 * Автопилот «Развития»: очередь работ, застрявшие темы, жалобы.
 *
 * Запуск: php api/growth_autopilot.php
 * Cron не ставится деплоем — строка в deploy/growth-night.cron.example.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/llm_lib.php';
require_once __DIR__ . '/growth_schema_lib.php';
require_once __DIR__ . '/growth_reports_lib.php';
require_once __DIR__ . '/growth_autopilot_lib.php';

ensureGrowthSchema($pdo);
echo json_encode(growthAutopilotRun($pdo), JSON_UNESCAPED_UNICODE) . "\n";
