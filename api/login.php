<?php
// Sprint 9: rate limiting | Sprint 10: блокировка входа без подтверждённого email
error_reporting(0);
ini_set('display_errors', 0);
require_once 'db.php';
require_once 'auth_email.php';
require_once 'moderation_lib.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Метод не разрешён']);
    exit;
}

if (!checkRateLimit('login', 40, 900)) {
    http_response_code(429);
    echo json_encode([
        'error' => 'Слишком много попыток входа. Подождите 15 минут и попробуйте снова.',
        'retry_after' => 900,
    ]);
    exit;
}

try {
    $data     = json_decode(file_get_contents('php://input'), true);
    $email    = trim(strtolower($data['email'] ?? ''));
    $password = $data['password'] ?? '';

    if (!$email || !$password) {
        http_response_code(400);
        echo json_encode(['error' => 'Email и пароль обязательны']);
        exit;
    }

    if (mfAccountAttemptsExceeded('login', $email, 20, 900)) {
        http_response_code(429);
        echo json_encode([
            'error' => 'Слишком много неудачных попыток входа в этот аккаунт. Подождите 15 минут.',
            'retry_after' => 900,
        ]);
        exit;
    }

    ensureAuthEmailSchema($pdo);
    ensureSessionsSchema($pdo);
    ensureUserAccountSchema();
    ensurePlatformBanSchema();

    $userCols   = tableColumns('users');
    $selectCols = ['id', 'first_name', 'last_name', 'password_hash'];
    if (in_array('email_verified_at', $userCols, true)) {
        $selectCols[] = 'email_verified_at';
    }
    if (in_array('is_deleted', $userCols, true)) {
        $selectCols[] = 'is_deleted';
    }
    if (in_array('is_banned', $userCols, true)) {
        $selectCols[] = 'is_banned';
    }
    if (in_array('ban_reason', $userCols, true)) {
        $selectCols[] = 'ban_reason';
    }

    $stmt = $pdo->prepare('SELECT ' . implode(', ', $selectCols) . ' FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user || !password_verify($password, $user['password_hash'])) {
        mfRecordAccountFailure('login', $email);
        http_response_code(401);
        echo json_encode(['error' => 'Неверный email или пароль']);
        exit;
    }

    if (!empty($user['is_deleted'])) {
        http_response_code(403);
        echo json_encode(['error' => 'Аккаунт удалён. Восстановление через поддержку недоступно из интерфейса.']);
        exit;
    }

    if (in_array('is_banned', $userCols, true) && !empty($user['is_banned'])) {
        http_response_code(403);
        $banMsg = 'Аккаунт заблокирован администрацией платформы.';
        if (!empty($user['ban_reason'])) {
            $banMsg .= ' Причина: ' . $user['ban_reason'];
        }
        echo json_encode(['error' => $banMsg, 'banned' => true]);
        exit;
    }

    $needsEmailVerify = in_array('email_verified_at', $userCols, true)
        && empty($user['email_verified_at']);

    if ($needsEmailVerify) {
        $verify = createAndSendVerification($pdo, (int)$user['id'], $email, getUserDisplayName($user));
        http_response_code(403);
        echo json_encode(array_merge([
            'error'                 => 'Email не подтверждён. Введите код, отправленный на почту.',
            'requires_verification' => true,
            'email'                 => $email,
            'expires_in'            => $verify['expires_in'],
            'message'               => verificationSuccessMessage($verify),
        ], verificationApiFields($verify)));
        exit;
    }

    // S6-A2, S6-A3: запоминаем устройство сессии и предупреждаем о входе с нового.
    require_once __DIR__ . '/sessions_lib.php';
    $token = generateToken($user['id']);
    mfSessionsTrackLogin($pdo, (int)$user['id'], $token, (string)($_SERVER['HTTP_USER_AGENT'] ?? ''), mfClientIp());

    echo json_encode([
        'success' => true,
        'token'   => $token,
        'user'    => getUser($user['id']),
    ]);

} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Ошибка сервера при входе']);
}
