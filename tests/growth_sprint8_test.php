<?php
/**
 * Пилот, метрики качества и 152-ФЗ. Без LLM и без MariaDB.
 * Запуск: php tests/growth_sprint8_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/growth_pilot_lib.php';
require_once __DIR__ . '/../api/growth_learn_lib.php';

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

echo "Метрики\n";
$rate = growthComplaintRatePerThousand(1, 1000);
check('1 жалоба на 1000 — ниже 2%', $rate !== null && abs($rate - 1.0) < 1e-9 && growthComplaintRateOk($rate));
check('25 на 1000 — выше цели', !growthComplaintRateOk(growthComplaintRatePerThousand(25, 1000)));
check('без показов метрика пустая', growthComplaintRatePerThousand(3, 0) === null);
$m = growthQualityMetrics([
    'confirmed_reports' => 5,
    'shows' => 1000,
    'retired' => 2,
    'items' => 100,
    'confident_correct' => 8,
    'confident_total' => 10,
    'transfer_before' => 0.4,
    'transfer_after' => 0.55,
    'retired_30d' => 2,
]);
check('доля снятых 2%', abs(($m['retired_share'] ?? -1) - 0.02) < 1e-9);
check('калибровка 0.8', abs(($m['calibration'] ?? 0) - 0.8) < 1e-9);
check('рост переноса положительный', $m['transfer_ok'] && abs($m['transfer_gain'] - 0.15) < 1e-9);

echo "День пилота\n";
$okDay = growthPilotDay(40, 1, 2);
check('40 учеников с одной оценкой укладываются', $okDay['fits'] && $okDay['mode'] === 'live_grade');
$over = growthPilotDay(50, 4, 1);
check('перегруз уходит в очередь или без ИИ', !$over['fits'] && $over['mode'] === 'queue_or_no_ai');
check('диапазон пилота 30–50', growthPilotLearnersInRange(30) && growthPilotLearnersInRange(50) && !growthPilotLearnersInRange(10));

echo "Приватность и 152-ФЗ\n";
$priv = growthPrivacySettings(true, false, true, false);
check('без ai_ok квизы всё равно описаны', str_contains($priv['note'], 'локально') && $priv['ai_ok'] === false);
check('портфолио только с согласием и текстом', growthMayPublishPortfolio(true, 'MVP') && !growthMayPublishPortfolio(false, 'MVP') && !growthMayPublishPortfolio(true, '  '));
$list = growthFz152Checklist();
$open = growthFz152ChecklistOpen($list);
check('чек-лист содержит согласие и удаление', count($list) >= 8);
check('юрист и стенд ещё открыты', count(array_filter($open, fn($r) => $r['id'] === 'lawyer_crossborder' || $r['id'] === 'backup_rollback')) === 2);

echo "Выборка и приёмка\n";
$pick = growthSampleReviewPick(range(1, 50), 20, 7);
check('выборка ровно 20', count($pick) === 20);
check('то же зерно — тот же порядок', $pick === growthSampleReviewPick(range(1, 50), 20, 7));
check('другое зерно меняет набор или порядок', $pick !== growthSampleReviewPick(range(1, 50), 20, 8));
check('шаги сверки моделей есть', count(growthModelReviewSteps()) >= 4);
check('офлайн-сценарии приёмки проходят', growthAcceptanceNoAiPass());

$tables = growthUserDataTables();
check('удаление по-прежнему забирает согласия', in_array('pd_consents', $tables, true));

$src = file_get_contents(__DIR__ . '/../api/growth_pilot_lib.php');
check('пилот не вызывает модель', !str_contains($src, 'llmChat') && !str_contains($src, 'llmHttp') && !str_contains($src, 'growthLearnerGroqChat'));

$schema = file_get_contents(__DIR__ . '/../sql/37_growth_sprint8.sql');
check('схема хранит portfolio_ok', str_contains($schema, 'portfolio_ok') && str_contains($schema, 'pd_pilot_settings'));

$dayCli = file_get_contents(__DIR__ . '/../api/growth_pilot_day.php');
check('день пилота — CLI без HTTP', str_contains($dayCli, 'growthPilotDay') && str_contains($dayCli, 'PHP_SAPI'));

$metricsSrc = file_get_contents(__DIR__ . '/../api/growth_metrics_lib.php');
check('метрики не зовут модель', !str_contains($metricsSrc, 'llmChat') && !str_contains($metricsSrc, 'llmHttp'));

$ui = file_get_contents(__DIR__ . '/../js/growth.js');
$index = file_get_contents(__DIR__ . '/../index.html');
check('UI шлёт portfolio_ok', str_contains($ui, 'portfolio_ok') && str_contains($ui, 'Метрики пилота'));
check('cache-bust s8', str_contains($index, 'growth.js?v=20261007-growth-s8'));
check('док 152-ФЗ на месте', is_file(__DIR__ . '/../docs/growth-152-checklist.md'));
check('док пилота на месте', is_file(__DIR__ . '/../docs/growth-pilot-plan.md'));
check('док сверки моделей на месте', is_file(__DIR__ . '/../docs/growth-model-review.md'));

echo "\n{$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
