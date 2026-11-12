<?php
/**
 * S6-M5: метрики рекомендаций друзей за период.
 * Запуск на сервере: php scripts/rec_metrics.php [дней=7]
 * Считает только по реальным данным базы; если событий нет, так и выводит.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/rec_metrics_lib.php';

$days = max(1, (int)($argv[1] ?? 7));
$pdo = new PDO(
    'mysql:host=' . env('DB_HOST') . ';dbname=' . env('DB_NAME') . ';charset=utf8mb4',
    env('DB_USER'),
    env('DB_PASS'),
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
);
$pdo->exec("SET time_zone = '+00:00'");

echo mfRecMetricsReport(mfRecMetrics($pdo, $days), $days);
