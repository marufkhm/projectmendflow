<?php
// Sprint 10: email verification
error_reporting(0);
ini_set('display_errors', 0);
require_once 'db.php';
require_once 'auth_email.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Метод не разрешён']);
    exit;
}

if (!checkRateLimit('register', 15, 3600)) {
    http_response_code(429);
    echo json_encode(['error' => 'Слишком много попыток регистрации. Попробуйте через час.']);
    exit;
}

try {
    $data        = json_decode(file_get_contents('php://input'), true);
    $companyName = trim($data['companyName'] ?? '');
    $email       = trim(strtolower($data['email'] ?? ''));
    $password    = $data['password'] ?? '';
    $industry    = trim($data['industry'] ?? '');
    $website     = trim($data['website'] ?? '');
    $city        = trim($data['city'] ?? '');
    $countryName = trim($data['countryName'] ?? '');
    $description = trim($data['description'] ?? '');

    if (!$companyName || !$email || !$password) {
        http_response_code(400);
        echo json_encode(['error' => 'Название компании, email и пароль обязательны']);
        exit;
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        http_response_code(400);
        echo json_encode(['error' => 'Неверный формат email']);
        exit;
    }
    $pwErr = validatePasswordStrength($password);
    if ($pwErr) {
        http_response_code(400);
        echo json_encode(['error' => $pwErr]);
        exit;
    }

    // S7-A: Trust & Safety — ловушка для ботов, токен формы, одноразовая почта
    require_once __DIR__ . '/trust_lib.php';
    $trustErr = mfTrustCheckSignup($pdo, is_array($data) ? $data : [], $email);
    if ($trustErr) {
        http_response_code($trustErr['code']);
        echo json_encode(['error' => $trustErr['error'], 'trust_block' => $trustErr['kind']], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($website && !filter_var($website, FILTER_VALIDATE_URL)) {
        http_response_code(400);
        echo json_encode(['error' => 'Неверный формат сайта']);
        exit;
    }

    ensureAuthEmailSchema($pdo);

    $check = $pdo->prepare("SELECT id, email_verified_at FROM users WHERE email = ? LIMIT 1");
    $check->execute([$email]);
    $existing = $check->fetch(PDO::FETCH_ASSOC);
    if ($existing) {
        if (empty($existing['email_verified_at'])) {
            $verify = createAndSendVerification($pdo, (int)$existing['id'], $email, $companyName);
            echo json_encode(array_merge([
                'success'               => true,
                'requires_verification' => true,
                'email_verified'        => false,
                'email'                 => $email,
                'message'               => verificationSuccessMessage($verify),
            ], verificationApiFields($verify)));
            exit;
        }
        http_response_code(409);
        echo json_encode(['error' => 'Этот email уже зарегистрирован']);
        exit;
    }

    $pdo->beginTransaction();

    $pdo->prepare("INSERT INTO users (first_name, last_name, email, password_hash, role, email_verified_at) VALUES (?, '', ?, ?, 'company', NULL)")
        ->execute([$companyName, $email, password_hash($password, PASSWORD_DEFAULT)]);

    $userId = (int)$pdo->lastInsertId();
    mfTrustRecordSignup($pdo, $userId);

    $pdo->prepare("
        INSERT INTO company_profiles (user_id, company_name, industry, website, city, country_name, description, verified)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    ")->execute([$userId, $companyName, $industry ?: null, $website ?: null, $city ?: null, $countryName ?: null, $description ?: null]);

    $pdo->commit();

    $verify = createAndSendVerification($pdo, $userId, $email, $companyName);
    echo mfJsonEncode(array_merge([
        'success'               => true,
        'requires_verification' => true,
        'email_verified'        => false,
        'email'                 => $email,
        'message'               => 'Аккаунт компании создан. ' . verificationSuccessMessage($verify),
    ], verificationApiFields($verify)));

} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    http_response_code(500);
    echo mfJsonEncode(['error' => 'Ошибка сервера при регистрации']);
}
