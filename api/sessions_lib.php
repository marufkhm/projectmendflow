<?php
/**
 * Sprint 6, Абылай: активные сессии и уведомление о входе с нового устройства.
 * Устройство определяется по браузеру и системе из User-Agent. Местоположение не определяется:
 * в списке показывается только начало IP-адреса.
 */

function mfSessionColumnExists(PDO $pdo, string $column): bool
{
    $st = $pdo->prepare("SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sessions' AND COLUMN_NAME = ? LIMIT 1");
    $st->execute([$column]);
    return (bool)$st->fetchColumn();
}

function ensureSessionDevicesSchema(PDO $pdo): void
{
    static $done = false;
    if ($done) return;
    $done = true;
    try {
        if (!mfSessionColumnExists($pdo, 'user_agent')) {
            $pdo->exec('ALTER TABLE sessions ADD COLUMN user_agent VARCHAR(255) NULL, ADD COLUMN ip VARCHAR(45) NULL, ADD COLUMN device VARCHAR(80) NULL');
        }
        $pdo->exec("CREATE TABLE IF NOT EXISTS known_devices (
            user_id     INT NOT NULL,
            device_hash CHAR(64) NOT NULL,
            device      VARCHAR(80) NOT NULL,
            first_seen  DATETIME NOT NULL,
            last_seen   DATETIME NOT NULL,
            PRIMARY KEY (user_id, device_hash)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } catch (Throwable $e) {
        error_log('ensureSessionDevicesSchema: ' . $e->getMessage());
    }
}

/** «Chrome · macOS»: только семейство браузера и системы, без версий. */
function mfDescribeUserAgent(string $ua): string
{
    $browser = 'Браузер';
    foreach ([
        'Edge' => '/Edg\//', 'Opera' => '/OPR\//', 'Яндекс Браузер' => '/YaBrowser\//',
        'Firefox' => '/Firefox\//', 'Chrome' => '/Chrome\//', 'Safari' => '/Safari\//',
    ] as $name => $re) {
        if (preg_match($re, $ua)) { $browser = $name; break; }
    }
    $os = 'неизвестная система';
    foreach ([
        'iOS' => '/iPhone|iPad|iPod/', 'Android' => '/Android/', 'Windows' => '/Windows/',
        'macOS' => '/Mac OS X|Macintosh/', 'Linux' => '/Linux/',
    ] as $name => $re) {
        if (preg_match($re, $ua)) { $os = $name; break; }
    }
    return $browser . ' · ' . $os;
}

/** 203.0.113.45 → 203.0.x.x: полный адрес в интерфейс не отдаём. */
function mfMaskIp(string $ip): string
{
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
        $p = explode('.', $ip);
        return $p[0] . '.' . $p[1] . '.x.x';
    }
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6)) {
        $p = explode(':', $ip);
        return ($p[0] ?? '') . ':' . ($p[1] ?? '') . ':…';
    }
    return '—';
}

/**
 * Вызывается после входа. Возвращает true, если устройство новое и пользователь был предупреждён.
 * Самое первое устройство аккаунта не считается новым: иначе при запуске функции письмо получили бы все.
 */
function mfSessionsTrackLogin(PDO $pdo, int $userId, string $token, string $ua, string $ip): bool
{
    ensureSessionDevicesSchema($pdo);
    $ua = mb_substr($ua, 0, 255);
    $device = mfDescribeUserAgent($ua);
    try {
        $pdo->prepare('UPDATE sessions SET user_agent = ?, ip = ?, device = ? WHERE token = ?')
            ->execute([$ua, mb_substr($ip, 0, 45), $device, $token]);

        $hash = hash('sha256', $device);
        $st = $pdo->prepare('SELECT COUNT(*) AS total, SUM(device_hash = ?) AS same FROM known_devices WHERE user_id = ?');
        $st->execute([$hash, $userId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        $isNew = (int)$row['total'] > 0 && (int)$row['same'] === 0;

        $pdo->prepare('INSERT INTO known_devices (user_id, device_hash, device, first_seen, last_seen) VALUES (?, ?, ?, NOW(), NOW())
            ON DUPLICATE KEY UPDATE last_seen = NOW()')->execute([$userId, $hash, $device]);

        if ($isNew) {
            mfNotifyNewDevice($pdo, $userId, $device, $ip);
        }
        return $isNew;
    } catch (Throwable $e) {
        error_log('mfSessionsTrackLogin: ' . $e->getMessage());
        return false;
    }
}

function mfNotifyNewDevice(PDO $pdo, int $userId, string $device, string $ip): void
{
    if (function_exists('insertAppNotification')) {
        insertAppNotification($pdo, $userId, null, 'new_device', 0, 'Вход с нового устройства: ' . $device);
    }
    if (!function_exists('sendEmailSafe')) return;
    $st = $pdo->prepare('SELECT email, first_name FROM users WHERE id = ?');
    $st->execute([$userId]);
    $u = $st->fetch(PDO::FETCH_ASSOC);
    if (!$u || empty($u['email'])) return;
    $appUrl = rtrim((string)env('APP_URL', 'https://mendflow.us'), '/');
    $e = static fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
    $html = emailTemplate('Вход с нового устройства',
        '<p>Здравствуйте, <strong>' . $e($u['first_name'] ?: 'пользователь') . '</strong>!</p>'
        . '<p>В ваш аккаунт Mendflow вошли с нового устройства: <strong>' . $e($device) . '</strong>, IP ' . $e(mfMaskIp($ip)) . '.</p>'
        . '<p>Если это были не вы, откройте <a href="' . $e($appUrl) . '/#/profile">настройки профиля</a>, в блоке «Активные сессии» завершите чужую сессию и смените пароль.</p>');
    sendEmailSafe($u['email'], 'Вход с нового устройства — Mendflow', $html);
}

function mfSessionsList(PDO $pdo, int $userId, string $currentToken): array
{
    ensureSessionDevicesSchema($pdo);
    $st = $pdo->prepare('SELECT id, token, device, ip, created_at FROM sessions WHERE user_id = ? AND expires_at > NOW() ORDER BY created_at DESC LIMIT 50');
    $st->execute([$userId]);
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $out[] = [
            'id'         => (int)$r['id'],
            'device'     => $r['device'] ?: 'Устройство не определено',
            'ip'         => mfMaskIp((string)$r['ip']),
            'created_at' => function_exists('utcDate') ? utcDate($r['created_at']) : $r['created_at'],
            'is_current' => hash_equals((string)$r['token'], $currentToken),
        ];
    }
    return $out;
}

/** Завершает свою сессию по id. Чужую сессию завершить нельзя: условие по user_id. */
function mfSessionsRevoke(PDO $pdo, int $userId, int $sessionId): bool
{
    $st = $pdo->prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?');
    $st->execute([$sessionId, $userId]);
    return $st->rowCount() > 0;
}

function mfSessionsRevokeOthers(PDO $pdo, int $userId, string $currentToken): int
{
    $st = $pdo->prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?');
    $st->execute([$userId, $currentToken]);
    return $st->rowCount();
}
