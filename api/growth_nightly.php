<?php
/**
 * Ночной пересчёт статистики заданий.
 * Снимает слишком лёгкие и слишком трудные, отрицательную различающую способность
 * отправляет в retired, слабую — на перепроверку G3–G5. Модель не вызывается.
 *
 * Запуск: php api/growth_nightly.php
 * Cron не ставится деплоем — строка в deploy/growth-night.cron.example.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/growth_schema_lib.php';
require_once __DIR__ . '/growth_practice_lib.php';

ensureGrowthSchema($pdo);
$summary = growthPracticeNightly($pdo);
echo json_encode($summary, JSON_UNESCAPED_UNICODE) . "\n";
