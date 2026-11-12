<?php
/**
 * Настройки рекомендаций друзей: отказ от учёта активности, скрытые кандидаты и источник заявки.
 */

const MF_REC_DISMISS_DAYS = 90;
const MF_REC_SOURCES = ['recommendation'];

function mfRecColumnExists(PDO $pdo, string $table, string $column): bool
{
    $st = $pdo->prepare('SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1');
    $st->execute([$table, $column]);
    return (bool)$st->fetchColumn();
}

function ensureRecSettingsSchema(PDO $pdo): void
{
    static $done = false;
    if ($done) return;
    $done = true;
    try {
        if (!mfRecColumnExists($pdo, 'users', 'rec_activity_opt_out')) {
            $pdo->exec('ALTER TABLE users ADD COLUMN rec_activity_opt_out TINYINT(1) NOT NULL DEFAULT 0');
        }
        if (!mfRecColumnExists($pdo, 'friend_requests', 'source')) {
            $pdo->exec('ALTER TABLE friend_requests ADD COLUMN source VARCHAR(20) NULL DEFAULT NULL');
        }
        $pdo->exec("CREATE TABLE IF NOT EXISTS friend_rec_dismissals (
            user_id      INT NOT NULL,
            candidate_id INT NOT NULL,
            created_at   DATETIME NOT NULL,
            PRIMARY KEY (user_id, candidate_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } catch (Throwable $e) {
        error_log('ensureRecSettingsSchema: ' . $e->getMessage());
    }
}

function mfRecActivityOptedOut(PDO $pdo, int $userId): bool
{
    if ($userId <= 0) return false;
    ensureRecSettingsSchema($pdo);
    try {
        $st = $pdo->prepare('SELECT rec_activity_opt_out FROM users WHERE id = ?');
        $st->execute([$userId]);
        return (bool)$st->fetchColumn();
    } catch (Throwable $e) {
        return false;
    }
}

/** Пользователи, отказавшиеся от учёта активности. Их немного, поэтому берём всех сразу. */
function mfRecOptedOutIds(PDO $pdo): array
{
    ensureRecSettingsSchema($pdo);
    try {
        return array_map('intval', $pdo->query('SELECT id FROM users WHERE rec_activity_opt_out = 1')->fetchAll(PDO::FETCH_COLUMN));
    } catch (Throwable $e) {
        return [];
    }
}

function mfSetRecActivityOptOut(PDO $pdo, int $userId, bool $optOut): void
{
    ensureRecSettingsSchema($pdo);
    $pdo->prepare('UPDATE users SET rec_activity_opt_out = ? WHERE id = ?')->execute([$optOut ? 1 : 0, $userId]);
}

/** «Не интересно»: кандидат пропадает из рекомендаций на 90 дней. */
function mfRecDismiss(PDO $pdo, int $userId, int $candidateId): void
{
    if ($userId <= 0 || $candidateId <= 0 || $userId === $candidateId) return;
    ensureRecSettingsSchema($pdo);
    $pdo->prepare('
        INSERT INTO friend_rec_dismissals (user_id, candidate_id, created_at) VALUES (?, ?, NOW())
        ON DUPLICATE KEY UPDATE created_at = NOW()
    ')->execute([$userId, $candidateId]);
}

function mfRecDismissedIds(PDO $pdo, int $userId): array
{
    ensureRecSettingsSchema($pdo);
    $days = MF_REC_DISMISS_DAYS;
    try {
        $st = $pdo->prepare("SELECT candidate_id FROM friend_rec_dismissals
            WHERE user_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL {$days} DAY)");
        $st->execute([$userId]);
        return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
    } catch (Throwable $e) {
        return [];
    }
}

/** Источник заявки принимается только из белого списка, иначе пишется NULL. */
function mfRecNormalizeSource($source): ?string
{
    return in_array($source, MF_REC_SOURCES, true) ? $source : null;
}
