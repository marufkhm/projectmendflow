<?php
/**
 * S6-A1: восстановление пароля на уровне базы. Сценарий в браузере проверен отдельно.
 * Запуск: MF_TEST_DSN='mysql:host=127.0.0.1;port=...;dbname=...' MF_TEST_USER=root MF_TEST_PASS=... php tests/password_reset_test.php
 * База очищается: только одноразовая тестовая.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
$dsn = getenv('MF_TEST_DSN');
if (!$dsn) { fwrite(STDERR, "MF_TEST_DSN не задан\n"); exit(2); }

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/auth_email.php';

$pdo = new PDO($dsn, getenv('MF_TEST_USER') ?: 'root', getenv('MF_TEST_PASS') ?: '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
date_default_timezone_set('UTC');
$pdo->exec("SET time_zone = '+00:00'");

$passed = 0;
$failed = 0;
function check(string $name, bool $cond, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) { $passed++; echo "  ok   {$name}\n"; return; }
    $failed++;
    echo "  FAIL {$name}" . ($detail !== '' ? " — {$detail}" : '') . "\n";
}

ensureAuthEmailSchema($pdo);
$pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
$pdo->exec('DELETE FROM password_resets');
$pdo->exec("DELETE FROM sessions WHERE user_id = 9001");
$pdo->exec("DELETE FROM users WHERE id = 9001");
$pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
$pdo->prepare("INSERT INTO users (id, first_name, last_name, email, password_hash, role) VALUES (9001, 'Тест', 'Сброс', 'reset@test.local', ?, 'student')")
    ->execute([password_hash('Old-pass-123!', PASSWORD_DEFAULT)]);
$pdo->exec("INSERT INTO sessions (user_id, token, expires_at) VALUES (9001, 'old-session-token', NOW() + INTERVAL 1 DAY)");

$token = static function () use ($pdo): string {
    return (string)$pdo->query('SELECT token FROM password_resets WHERE user_id = 9001 AND used_at IS NULL ORDER BY id DESC LIMIT 1')->fetchColumn();
};

check('запрос для несуществующей почты не раскрывает отсутствие аккаунта', requestPasswordReset($pdo, 'nobody@test.local') === true);
requestPasswordReset($pdo, 'reset@test.local');
$t1 = $token();
check('создаётся ссылка сброса', strlen($t1) === 64);

check('слабый пароль отклоняется', !empty(resetPasswordWithToken($pdo, $t1, 'weak')['error']));
check('неверный токен отклоняется', !empty(resetPasswordWithToken($pdo, str_repeat('0', 64), 'New-pass-456!')['error']));

$r = resetPasswordWithToken($pdo, $t1, 'New-pass-456!');
check('новый пароль сохраняется', empty($r['error']), json_encode($r, JSON_UNESCAPED_UNICODE));
$hash = (string)$pdo->query('SELECT password_hash FROM users WHERE id = 9001')->fetchColumn();
check('вход новым паролем', password_verify('New-pass-456!', $hash));
check('старый пароль больше не подходит', !password_verify('Old-pass-123!', $hash));
check('старые сессии завершены', (int)$pdo->query('SELECT COUNT(*) FROM sessions WHERE user_id = 9001')->fetchColumn() === 0);
check('ссылкой нельзя воспользоваться повторно', !empty(resetPasswordWithToken($pdo, $t1, 'Other-pass-789!')['error']));

requestPasswordReset($pdo, 'reset@test.local');
$t2 = $token();
requestPasswordReset($pdo, 'reset@test.local');
check('новый запрос отменяет прежнюю ссылку', !empty(resetPasswordWithToken($pdo, $t2, 'Other-pass-789!')['error']));
$t3 = $token();
$pdo->prepare('UPDATE password_resets SET expires_at = NOW() - INTERVAL 1 MINUTE WHERE token = ?')->execute([$t3]);
check('просроченная ссылка отклоняется', !empty(resetPasswordWithToken($pdo, $t3, 'Other-pass-789!')['error']));

$app = file_get_contents(__DIR__ . '/../js/app.js');
check('гость по ссылке из письма попадает на форму нового пароля, а не на регистрацию',
    (bool)preg_match("/function mfOpenAuthFromHash\(\) \{\s*\/\/[^\n]*\n\s*if \(new URLSearchParams\(location\.search\)\.get\('reset'\)\) \{ showAuth\('reset'\); return; \}/", $app));

echo "\nИтого: {$passed} ok, {$failed} fail\n";
exit($failed ? 1 : 0);
