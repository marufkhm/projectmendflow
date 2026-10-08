<?php
/**
 * Утренний отчёт о расходе бесплатных квот (pd_llm_quota, pd_llm_calls).
 *   php api/growth_quota_report.php
 *   php api/growth_quota_report.php 2026-10-01
 */

require_once __DIR__ . '/growth_schema_lib.php';

/** @return array{day:string,rows:list<array>,calls:int,from_cache:int} */
function growthQuotaReport(PDO $pdo, ?string $day = null): array
{
    $day = $day && preg_match('/^\d{4}-\d{2}-\d{2}$/', $day) ? $day : gmdate('Y-m-d');
    ensureGrowthSchema($pdo);
    $st = $pdo->prepare(
        'SELECT provider, model, rpd_limit, tpd_limit, requests_used, tokens_used, blocked_until
         FROM pd_llm_quota WHERE day = ? ORDER BY provider, model'
    );
    $st->execute([$day]);
    $rows = $st->fetchAll();
    $calls = $pdo->prepare(
        'SELECT COUNT(*) AS n, COALESCE(SUM(from_cache), 0) AS cached
         FROM pd_llm_calls WHERE created_at >= ? AND created_at < ?'
    );
    $calls->execute([$day . ' 00:00:00', $day . ' 23:59:59']);
    $agg = $calls->fetch() ?: ['n' => 0, 'cached' => 0];
    return [
        'day' => $day,
        'rows' => $rows,
        'calls' => (int)$agg['n'],
        'from_cache' => (int)$agg['cached'],
    ];
}

function growthQuotaReportText(array $report): string
{
    $lines = ['Квоты ИИ за ' . $report['day']];
    $lines[] = 'Вызовов: ' . (int)$report['calls'] . ', из кэша: ' . (int)$report['from_cache'];
    if (!$report['rows']) {
        $lines[] = 'Записей квоты за этот день нет.';
        return implode("\n", $lines);
    }
    foreach ($report['rows'] as $row) {
        $req = (int)$row['requests_used'];
        $tok = (int)$row['tokens_used'];
        $rpd = $row['rpd_limit'] !== null ? (int)$row['rpd_limit'] : null;
        $tpd = $row['tpd_limit'] !== null ? (int)$row['tpd_limit'] : null;
        $bit = $row['provider'] . ' / ' . $row['model'] . ': запросов ' . $req;
        if ($rpd) {
            $bit .= ' из ' . $rpd;
        }
        $bit .= ', токенов ' . $tok;
        if ($tpd) {
            $bit .= ' из ' . $tpd;
        }
        if (!empty($row['blocked_until'])) {
            $bit .= ', пауза до ' . $row['blocked_until'];
        }
        $lines[] = $bit;
    }
    return implode("\n", $lines);
}

function growthQuotaReportCli(array $argv): void
{
    global $pdo;
    require_once __DIR__ . '/db.php';
    $day = $argv[1] ?? null;
    echo growthQuotaReportText(growthQuotaReport($pdo, is_string($day) ? $day : null)), "\n";
}

if (PHP_SAPI === 'cli' && isset($argv[0]) && realpath($argv[0]) === __FILE__) {
    growthQuotaReportCli($argv);
}
