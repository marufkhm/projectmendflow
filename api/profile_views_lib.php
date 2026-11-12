<?php
/**
 * Заходы на чужие профили — скрытый сигнал для рекомендаций друзей.
 * Данные нигде не показываются и не отдаются через API.
 */

require_once __DIR__ . '/rec_settings_lib.php';

const MF_PROFILE_VIEW_RETENTION_DAYS = 90;
const MF_PROFILE_VIEW_DEDUPE_MINUTES = 30;

function ensureProfileViewsSchema(PDO $pdo): void
{
    static $done = false;
    if ($done) return;
    $done = true;
    $pdo->exec("CREATE TABLE IF NOT EXISTS profile_views (
        viewer_id      INT NOT NULL,
        viewed_id      INT NOT NULL,
        visit_count    INT NOT NULL DEFAULT 1,
        last_viewed_at DATETIME NOT NULL,
        PRIMARY KEY (viewer_id, viewed_id),
        KEY idx_profile_views_viewed (viewed_id, last_viewed_at),
        KEY idx_profile_views_time (last_viewed_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

/** Заход считается один раз в 30 минут; после 90 дней тишины счётчик начинается заново. */
function mfRecordProfileView(PDO $pdo, int $viewerId, int $viewedId): void
{
    if ($viewerId <= 0 || $viewedId <= 0 || $viewerId === $viewedId) return;
    if (mfRecActivityOptedOut($pdo, $viewerId)) return;
    try {
        ensureProfileViewsSchema($pdo);
        $dedupe = MF_PROFILE_VIEW_DEDUPE_MINUTES;
        $retention = MF_PROFILE_VIEW_RETENTION_DAYS;
        // Порядок присваиваний важен: visit_count читает ещё старый last_viewed_at.
        $pdo->prepare("
            INSERT INTO profile_views (viewer_id, viewed_id, visit_count, last_viewed_at)
            VALUES (?, ?, 1, NOW())
            ON DUPLICATE KEY UPDATE
                visit_count = CASE
                    WHEN last_viewed_at < DATE_SUB(NOW(), INTERVAL {$retention} DAY) THEN 1
                    WHEN last_viewed_at < DATE_SUB(NOW(), INTERVAL {$dedupe} MINUTE) THEN visit_count + 1
                    ELSE visit_count
                END,
                last_viewed_at = CASE
                    WHEN last_viewed_at < DATE_SUB(NOW(), INTERVAL {$dedupe} MINUTE) THEN NOW()
                    ELSE last_viewed_at
                END
        ")->execute([$viewerId, $viewedId]);

        if (random_int(1, 100) === 1) {
            mfPurgeOldProfileViews($pdo);
        }
    } catch (Throwable $e) {
        error_log('mfRecordProfileView: ' . $e->getMessage());
    }
}

function mfPurgeOldProfileViews(PDO $pdo): void
{
    $retention = MF_PROFILE_VIEW_RETENTION_DAYS;
    $pdo->exec("DELETE FROM profile_views WHERE last_viewed_at < DATE_SUB(NOW(), INTERVAL {$retention} DAY)");
}

/**
 * Удаление аккаунта: стираем следы поведения в обе стороны.
 * Вызывается внутри транзакции, поэтому без CREATE TABLE: DDL закрыл бы её раньше времени.
 */
function mfDeleteRecommendationTraces(PDO $pdo, int $userId): void
{
    $tables = [
        'profile_views' => 'viewer_id = ? OR viewed_id = ?',
        'friend_rec_impressions' => 'user_id = ? OR candidate_id = ?',
        'friend_rec_dismissals' => 'user_id = ? OR candidate_id = ?',
    ];
    foreach ($tables as $table => $where) {
        if ($pdo->query("SHOW TABLES LIKE '{$table}'")->fetchColumn()) {
            $pdo->prepare("DELETE FROM {$table} WHERE {$where}")->execute([$userId, $userId]);
        }
    }
}
