<?php
/**
 * Sprint 7, S7-D1 (Аделя): отметка на мероприятии по QR-коду.
 *
 * Организатор показывает на экране QR-код, участник сканирует его камерой телефона.
 * В коде — ссылка с одноразовым по времени токеном: HMAC-SHA256 от секрета мероприятия
 * и номера 30-секундного окна. Код меняется каждые 30 секунд, принимаются текущее
 * и предыдущее окно, поэтому снимок экрана, пересланный другу, быстро перестаёт работать.
 *
 * Чистые функции и функции с PDO, без вывода: их вызывает api/events.php и тест
 * tests/event_checkin_test.php.
 */

const MF_CHECKIN_WINDOW_S = 30;      // шаг смены кода
const MF_CHECKIN_OPEN_BEFORE_S = 7200;   // отметка открывается за 2 часа до начала
const MF_CHECKIN_CLOSE_AFTER_S = 7200;   // и закрывается через 2 часа после конца
const MF_CHECKIN_DEFAULT_LENGTH_S = 14400; // если конец не указан, считаем 4 часа

function mfCheckinEnsureSchema(PDO $pdo): void
{
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS event_checkin_keys (
            event_id   INT NOT NULL PRIMARY KEY,
            secret     CHAR(64) NOT NULL,
            created_at DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS event_checkins (
            event_id      INT NOT NULL,
            user_id       INT NOT NULL,
            checked_in_at DATETIME NOT NULL,
            PRIMARY KEY (event_id, user_id),
            KEY idx_event_checkins_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    ");
}

/** Секрет мероприятия: создаётся при первом показе QR и хранится только на сервере. */
function mfCheckinSecret(PDO $pdo, int $eventId): string
{
    $st = $pdo->prepare('SELECT secret FROM event_checkin_keys WHERE event_id = ?');
    $st->execute([$eventId]);
    $secret = $st->fetchColumn();
    if (is_string($secret) && strlen($secret) === 64) {
        return $secret;
    }
    $secret = bin2hex(random_bytes(32));
    $pdo->prepare('INSERT IGNORE INTO event_checkin_keys (event_id, secret, created_at) VALUES (?, ?, ?)')
        ->execute([$eventId, $secret, gmdate('Y-m-d H:i:s')]);
    // При гонке двух запросов побеждает первый записанный секрет.
    $st->execute([$eventId]);
    return (string)$st->fetchColumn();
}

function mfCheckinWindow(int $now): int
{
    return intdiv($now, MF_CHECKIN_WINDOW_S);
}

/** Токен из 16 hex-символов (64 бита) — коротко для QR и достаточно для 30-секундного окна. */
function mfCheckinToken(string $secret, int $eventId, int $window): string
{
    return substr(hash_hmac('sha256', $eventId . ':' . $window, $secret), 0, 16);
}

function mfCheckinTokenValid(string $secret, int $eventId, string $token, int $now): bool
{
    if (!preg_match('/^[0-9a-f]{16}$/', $token)) {
        return false;
    }
    $w = mfCheckinWindow($now);
    foreach ([$w, $w - 1] as $window) {
        if (hash_equals(mfCheckinToken($secret, $eventId, $window), $token)) {
            return true;
        }
    }
    return false;
}

/**
 * Окно, когда отметка открыта: [начало − 2 ч; конец + 2 ч].
 * Время мероприятий хранится в той же зоне, что и `NOW()` сервера, поэтому сравниваем через strtotime.
 * @return array{0:int,1:int}
 */
function mfCheckinPeriod(array $event): array
{
    $start = strtotime((string)$event['start_datetime']);
    $end = !empty($event['end_datetime']) ? strtotime((string)$event['end_datetime']) : false;
    if ($end === false || $end < $start) {
        $end = $start + MF_CHECKIN_DEFAULT_LENGTH_S;
    }
    return [$start - MF_CHECKIN_OPEN_BEFORE_S, $end + MF_CHECKIN_CLOSE_AFTER_S];
}

function mfCheckinLoadEvent(PDO $pdo, int $eventId): ?array
{
    $st = $pdo->prepare(
        'SELECT id, creator_id, event_format, status, visibility, max_participants, start_datetime, end_datetime
         FROM events WHERE id = ?'
    );
    $st->execute([$eventId]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

/**
 * QR для организатора.
 * @return array{error?:string,code?:int,token?:string,expires_in?:int,window_s?:int,opens_at?:int,closes_at?:int,open?:bool}
 */
function mfCheckinIssue(PDO $pdo, int $userId, int $eventId, int $now): array
{
    $event = mfCheckinLoadEvent($pdo, $eventId);
    if (!$event) {
        return ['error' => 'Мероприятие не найдено', 'code' => 404];
    }
    if ((int)$event['creator_id'] !== $userId) {
        return ['error' => 'QR-код показывает только организатор', 'code' => 403];
    }
    if ($event['event_format'] !== 'offline') {
        return ['error' => 'Отметка по QR есть только у офлайн-мероприятий', 'code' => 400];
    }
    if ($event['status'] !== 'active') {
        return ['error' => 'Мероприятие отменено или завершено', 'code' => 400];
    }
    [$opens, $closes] = mfCheckinPeriod($event);
    $window = mfCheckinWindow($now);
    return [
        'token' => mfCheckinToken(mfCheckinSecret($pdo, $eventId), $eventId, $window),
        'expires_in' => ($window + 1) * MF_CHECKIN_WINDOW_S - $now,
        'window_s' => MF_CHECKIN_WINDOW_S,
        'opens_at' => $opens,
        'closes_at' => $closes,
        'open' => $now >= $opens && $now <= $closes,
    ];
}

/**
 * Отметка участника. Если человек не записывался, его записывают в «Участвую», пока есть места.
 * @return array{error?:string,code?:int,ok?:bool,already?:bool,checked_in_at?:string,checked_in_count?:int}
 */
function mfCheckinRegister(PDO $pdo, int $userId, int $eventId, string $token, int $now): array
{
    $event = mfCheckinLoadEvent($pdo, $eventId);
    if (!$event || $event['status'] !== 'active') {
        return ['error' => 'Мероприятие не найдено или отменено', 'code' => 404];
    }
    if ($event['event_format'] !== 'offline') {
        return ['error' => 'Отметка по QR есть только у офлайн-мероприятий', 'code' => 400];
    }
    $st = $pdo->prepare('SELECT secret FROM event_checkin_keys WHERE event_id = ?');
    $st->execute([$eventId]);
    $secret = (string)$st->fetchColumn();
    if ($secret === '' || !mfCheckinTokenValid($secret, $eventId, $token, $now)) {
        return ['error' => 'QR-код устарел. Отсканируйте код на экране организатора ещё раз.', 'code' => 400];
    }
    [$opens, $closes] = mfCheckinPeriod($event);
    if ($now < $opens) {
        return ['error' => 'Отметка откроется за 2 часа до начала', 'code' => 400];
    }
    if ($now > $closes) {
        return ['error' => 'Отметка уже закрыта', 'code' => 400];
    }

    $st = $pdo->prepare('SELECT checked_in_at FROM event_checkins WHERE event_id = ? AND user_id = ?');
    $st->execute([$eventId, $userId]);
    $existing = $st->fetchColumn();
    if ($existing) {
        return ['ok' => true, 'already' => true, 'checked_in_at' => (string)$existing,
            'checked_in_count' => mfCheckinCount($pdo, $eventId)];
    }

    $pdo->beginTransaction();
    try {
        // Блокируем строку мероприятия, чтобы два последних места не заняли трое.
        $pdo->prepare('SELECT id FROM events WHERE id = ? FOR UPDATE')->execute([$eventId]);
        $st = $pdo->prepare('SELECT status FROM event_participants WHERE event_id = ? AND user_id = ?');
        $st->execute([$eventId, $userId]);
        $status = $st->fetchColumn();
        if ($status !== 'going') {
            if ($event['max_participants']) {
                $cnt = $pdo->prepare("SELECT COUNT(*) FROM event_participants WHERE event_id = ? AND status = 'going'");
                $cnt->execute([$eventId]);
                if ((int)$cnt->fetchColumn() >= (int)$event['max_participants']) {
                    $pdo->rollBack();
                    return ['error' => 'Мест больше нет: отметиться могут только записавшиеся', 'code' => 409];
                }
            }
            $pdo->prepare(
                "INSERT INTO event_participants (event_id, user_id, status) VALUES (?, ?, 'going')
                 ON DUPLICATE KEY UPDATE status = 'going'"
            )->execute([$eventId, $userId]);
        }
        $at = gmdate('Y-m-d H:i:s', $now);
        $pdo->prepare('INSERT IGNORE INTO event_checkins (event_id, user_id, checked_in_at) VALUES (?, ?, ?)')
            ->execute([$eventId, $userId, $at]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
    return ['ok' => true, 'already' => false, 'checked_in_at' => $at, 'checked_in_count' => mfCheckinCount($pdo, $eventId)];
}

function mfCheckinCount(PDO $pdo, int $eventId): int
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM event_checkins WHERE event_id = ?');
    $st->execute([$eventId]);
    return (int)$st->fetchColumn();
}

function mfCheckinIsCheckedIn(PDO $pdo, int $eventId, int $userId): bool
{
    $st = $pdo->prepare('SELECT 1 FROM event_checkins WHERE event_id = ? AND user_id = ?');
    $st->execute([$eventId, $userId]);
    return (bool)$st->fetchColumn();
}

/**
 * Явка для организатора: кто записался и кто пришёл.
 * @return array{error?:string,code?:int,going?:int,checked_in?:int,people?:array}
 */
function mfCheckinAttendance(PDO $pdo, int $userId, int $eventId): array
{
    $event = mfCheckinLoadEvent($pdo, $eventId);
    if (!$event) {
        return ['error' => 'Мероприятие не найдено', 'code' => 404];
    }
    if ((int)$event['creator_id'] !== $userId) {
        return ['error' => 'Явку видит только организатор', 'code' => 403];
    }
    $st = $pdo->prepare(
        "SELECT u.id, u.first_name, u.last_name, u.avatar, c.checked_in_at
         FROM event_checkins c JOIN users u ON u.id = c.user_id
         WHERE c.event_id = ? ORDER BY c.checked_in_at DESC LIMIT 500"
    );
    $st->execute([$eventId]);
    $people = $st->fetchAll(PDO::FETCH_ASSOC);
    foreach ($people as &$p) {
        $p['id'] = (int)$p['id'];
        $p['checked_in_at'] = gmdate('Y-m-d\TH:i:s\Z', strtotime($p['checked_in_at'] . ' UTC'));
    }
    unset($p);
    $going = $pdo->prepare("SELECT COUNT(*) FROM event_participants WHERE event_id = ? AND status = 'going'");
    $going->execute([$eventId]);
    return [
        'going' => (int)$going->fetchColumn(),
        'checked_in' => count($people),
        'people' => $people,
    ];
}

/** Ключи «отметился на месте» для отзывов: [user_id => true]. */
function mfCheckinUserSet(PDO $pdo, int $eventId): array
{
    $st = $pdo->prepare('SELECT user_id FROM event_checkins WHERE event_id = ?');
    $st->execute([$eventId]);
    return array_fill_keys(array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN)), true);
}
