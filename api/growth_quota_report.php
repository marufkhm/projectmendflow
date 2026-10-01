<?php
/**
 * Утренний отчёт о квотах. На сервере:
 *   15 6 * * * cd /var/www/html/mendflow && php api/growth_quota_report.php
 */
require_once __DIR__ . '/growth_quota_lib.php';
growthQuotaReportCli($argv);
