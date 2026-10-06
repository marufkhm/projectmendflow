<?php
/**
 * Синтетический «день пилота» против бесплатных квот. Без живого LLM и без БД.
 *   php api/growth_pilot_day.php
 *   php api/growth_pilot_day.php 40 1 2
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/growth_pilot_lib.php';

$learners = isset($argv[1]) ? (int)$argv[1] : 40;
$grades = isset($argv[2]) ? (int)$argv[2] : 1;
$models = isset($argv[3]) ? (int)$argv[3] : 2;
$day = growthPilotDay($learners, $grades, $models);
$day['learners_in_pilot_range'] = growthPilotLearnersInRange($learners);
$day['checklist_open'] = array_map(
    static fn($r) => $r['id'],
    growthFz152ChecklistOpen()
);
$day['acceptance_no_ai'] = growthAcceptanceNoAiPass();
echo json_encode($day, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT) . "\n";
