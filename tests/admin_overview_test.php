<?php
/**
 * Экран «Обзор»: расчёты на известных данных. Создаёт отдельную базу mf_ov_test
 * рядом с базой из .env (структура берётся из неё) и пересоздаёт её при каждом запуске.
 * Только для тестового окружения (APP_ENV=development).
 *
 * Запуск: php tests/admin_overview_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/config.php';

if (env('APP_ENV') !== 'development') {
    exit("Только для тестовой базы: нужен APP_ENV=development\n");
}

$source = (string)env('DB_NAME');
$testDb = 'mf_ov_test';
$tables = ['users', 'sessions', 'posts', 'comments', 'likes', 'reposts', 'messages', 'reports', 'moderation_logs',
    'support_tickets', 'support_messages', 'support_llm_calls', 'user_blocks', 'friend_requests',
    'job_applications', 'mf_course_enrollments', 'event_participants', 'projects', 'project_tasks',
    'pd_attempts', 'pd_llm_calls', 'feature_requests', 'discussions', 'articles'];

$admin = new PDO('mysql:host=' . env('DB_HOST') . ';charset=utf8mb4', env('DB_USER'), env('DB_PASS'), [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
]);
$admin->exec("DROP DATABASE IF EXISTS `{$testDb}`");
$admin->exec("CREATE DATABASE `{$testDb}` CHARACTER SET utf8mb4");
foreach ($tables as $t) {
    $admin->exec("CREATE TABLE `{$testDb}`.`{$t}` LIKE `{$source}`.`{$t}`");
}
$admin = null;

putenv("DB_NAME={$testDb}");
$_ENV['DB_NAME'] = $testDb;
require_once __DIR__ . '/../api/db.php';
require_once __DIR__ . '/../api/moderation_lib.php';
require_once __DIR__ . '/../api/admin_overview_lib.php';

$passed = 0;
$failed = 0;
function check(string $name, bool $cond, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
    } else {
        $failed++;
        echo "  FAIL {$name}" . ($detail !== '' ? " ({$detail})" : '') . "\n";
    }
}
function same(string $name, $actual, $expected): void
{
    check($name, $actual === $expected, 'получено ' . json_encode($actual) . ', ожидалось ' . json_encode($expected));
}

global $pdo;
$now = strtotime('2026-03-20 12:00:00 UTC');
const SECRET = 'СЕКРЕТНЫЙ_ТЕКСТ_ПЕРЕПИСКИ';

function user(int $id, string $at, bool $verified = true): void
{
    global $pdo;
    $pdo->prepare('INSERT INTO users (id, first_name, last_name, email, password_hash, created_at, email_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$id, 'Имя' . $id, 'Фамилия' . $id, "u{$id}@example.test", 'x', $at, $verified ? $at : null]);
}
function post(int $userId, string $at): void
{
    global $pdo;
    $pdo->prepare('INSERT INTO posts (user_id, text, created_at) VALUES (?, ?, ?)')->execute([$userId, 'текст', $at]);
}
function message(int $from, int $to, string $at): void
{
    global $pdo;
    $pdo->prepare('INSERT INTO messages (from_id, to_id, content, created_at) VALUES (?, ?, ?, ?)')->execute([$from, $to, SECRET, $at]);
}
function report(string $status, string $reason, string $type, int $target, string $at): void
{
    global $pdo;
    $pdo->prepare('INSERT INTO reports (reporter_id, target_type, target_id, reason, status, created_at) VALUES (1, ?, ?, ?, ?, ?)')
        ->execute([$type, $target, $reason, $status, $at]);
}

// Платформа работает давно, поэтому сравнение доступно.
user(1, '2025-10-01 10:00:00');
// Границы 7-дневного периода: с 14 марта 00:00 по 20 марта 12:00.
user(2, '2026-03-13 23:59:59');          // до периода, но позже точки сравнения
user(8, '2026-03-13 11:00:00');          // прошлый период, до той же точки суток
user(3, '2026-03-14 00:00:00');          // первая секунда периода
user(4, '2026-03-20 11:00:00');          // сегодня
user(5, '2026-03-20 13:00:00');          // позже текущего момента, в счёт не идёт
user(6, '2026-03-15 09:00:00', false);   // без подтверждения почты, но с действиями
user(7, '2026-03-13 13:00:00');          // в прошлом периоде позже 12:00, в сравнение не идёт

post(1, '2026-03-14 08:00:00');
post(1, '2026-03-14 09:00:00');
post(3, '2026-03-16 09:00:00');
post(3, '2026-03-13 09:00:00');          // прошлый период, до 12:00 последнего его дня
message(1, 3, '2026-03-14 10:00:00');    // пользователь 1 уже посчитан за этот день
message(4, 1, '2026-03-20 11:30:00');
post(6, '2026-03-16 10:00:00');          // без подтверждения: активен, но не в воронке
$pdo->prepare('INSERT INTO likes (user_id, post_id, created_at) VALUES (3, 1, ?)')->execute(['2026-03-14 11:00:00']);

report('new', 'spam', 'post', 1, '2026-03-14 12:00:00');
report('new', 'spam', 'post', 1, '2026-03-15 12:00:00');
report('reviewed', 'fraud', 'user', 2, '2026-03-15 13:00:00');
report('resolved', 'spam', 'comment', 3, '2026-03-16 12:00:00');
report('resolved', 'other', 'post', 9, '2026-02-01 12:00:00');     // старая, вне периода

$pdo->prepare("INSERT INTO moderation_logs (admin_id, action, created_at) VALUES (1, 'platform_ban', ?), (1, 'platform_ban', ?), (1, 'delete_content', ?)")
    ->execute(['2026-03-14 10:00:00', '2026-03-15 10:00:00', '2026-03-15 11:00:00']);
$pdo->prepare("INSERT INTO support_llm_calls (user_id, model, http_status, error, tokens_in, tokens_out, created_at) VALUES (1, 'm', 200, NULL, 10, 5, ?), (1, 'm', 500, 'boom', 0, 0, ?)")
    ->execute(['2026-03-15 10:00:00', '2026-03-19 10:00:00']);

echo "Неделя\n";
$d = mfAdminOverview($pdo, 7, $now);
same('период', $d['period']['from'], '2026-03-14');
same('сравнение доступно', $d['period']['delta_available'], true);
same('семь корзин', count($d['buckets']), 7);
same('последняя корзина сегодня', $d['buckets'][6], ['from' => '2026-03-20', 'to' => '2026-03-20']);
same('регистрации по дням', $d['series']['registrations'], [1, 1, 0, 0, 0, 0, 1]);
same('регистрации всего', $d['kpi']['registrations']['value'], 3);
same('регистрации в прошлом периоде до того же момента', $d['kpi']['registrations']['prev'], 1);
same('посты по дням', $d['series']['activity']['posts'], [2, 0, 2, 0, 0, 0, 0]);
same('посты всего и прошлые', [$d['kpi']['posts']['value'], $d['kpi']['posts']['prev']], [4, 1]);
same('активные по дням без повторов', $d['series']['active_users'], [2, 0, 2, 0, 0, 0, 1]);
same('активные за период', $d['kpi']['active_users']['value'], 4);
same('сообщения считаются', $d['kpi']['messages']['value'], 2);

same('жалобы новые', $d['series']['reports_by_status']['new'], [1, 1, 0, 0, 0, 0, 0]);
same('жалобы решённые', $d['series']['reports_by_status']['resolved'], [0, 0, 1, 0, 0, 0, 0]);
same('жалобы всего', $d['kpi']['reports']['value'], 4);
same('причина на первом месте', [$d['breakdowns']['report_reasons'][0]['key'], $d['breakdowns']['report_reasons'][0]['value']], ['spam', 3]);
same('подпись причины', $d['breakdowns']['report_reasons'][0]['label'], 'Спам');
same('действия модераторов', $d['breakdowns']['mod_actions'][0], ['key' => 'platform_ban', 'value' => 2]);

$funnel = array_column($d['funnel'], 'value', 'key');
// Зарегистрировались 3, 4, 6. Почту подтвердили 3, 4. Действовали оба. В 2 дня и больше: только 3.
same('воронка', $funnel, ['registered' => 3, 'verified' => 2, 'acted' => 2, 'returned' => 1]);
$values = array_values($funnel);
for ($i = 1; $i < count($values); $i++) {
    check('этапы воронки вложены', $values[$i] <= $values[$i - 1]);
}

$queue = array_column($d['queue'], null, 'key');
same('очередь: новые жалобы', $queue['reports_new']['count'], 2);
same('очередь: самая старая', $queue['reports_new']['oldest_at'], '2026-03-14T12:00:00Z');
same('очередь: повторные жалобы', $queue['reports_repeat']['count'], 1);
same('очередь: сбои ИИ', $queue['ai_failures_7d']['count'], 1);
same('токены поддержки за период', $d['ai_tokens'], 15);

$json = json_encode($d, JSON_UNESCAPED_UNICODE);
check('нет текста переписки', strpos($json, SECRET) === false);
check('нет почты', strpos($json, '@example.test') === false);
check('нет имён', strpos($json, 'Фамилия') === false);
check('нет идентификаторов пользователей', strpos($json, 'user_id') === false && strpos($json, 'reporter_id') === false);

echo "13 недель и неизвестный период\n";
$w = mfAdminOverview($pdo, 91, $now);
same('корзины по 7 дней', $w['period']['bucket_days'], 7);
same('13 корзин', count($w['buckets']), 13);
same('неделя кончается сегодня', $w['buckets'][12], ['from' => '2026-03-14', 'to' => '2026-03-20']);
same('сумма корзин равна итогу', array_sum($w['series']['registrations']), $w['kpi']['registrations']['value']);
same('неизвестный период заменяется на 30', mfAdminOverview($pdo, 12, $now)['period']['days'], 30);

echo "Молодая платформа\n";
$pdo->exec('DELETE FROM users WHERE id IN (1, 2, 7, 8)');
$pdo->exec('UPDATE posts SET created_at = "2026-03-15 08:00:00"');
$y = mfAdminOverview($pdo, 30, $now);
same('сравнения нет', $y['period']['delta_available'], false);
same('прошлого значения нет', $y['kpi']['registrations']['prev'], null);
same('график начинается с первой записи', $y['buckets'][0]['from'], '2026-03-14');
same('дней до платформы нет', count($y['buckets']), 7);

echo "Пустая база\n";
foreach (['users', 'posts', 'comments', 'likes', 'messages', 'reports', 'moderation_logs', 'support_tickets', 'support_llm_calls'] as $t) {
    $pdo->exec("DELETE FROM `{$t}`");
}
$e = mfAdminOverview($pdo, 7, $now);
same('в пустой базе нет начала платформы', $e['period']['platform_start'], null);
same('в пустой базе нет сравнения', $e['period']['delta_available'], false);
same('в пустой базе нули, а не выдумки', $e['kpi']['registrations']['value'], 0);
same('воронка пустая', $e['funnel'][0]['value'], 0);

$pdo->exec("DROP DATABASE `{$testDb}`");
echo "Пройдено: {$passed}, ошибок: {$failed}\n";
exit($failed ? 1 : 0);
