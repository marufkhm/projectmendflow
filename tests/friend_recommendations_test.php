<?php
/**
 * Рекомендации друзей на настоящей БД с синтетическими пользователями.
 * Запуск: FR_TEST_DSN='mysql:host=127.0.0.1;port=33341;dbname=mf_rec;charset=utf8mb4' \
 *         FR_TEST_USER=root FR_TEST_PASS=... php tests/friend_recommendations_test.php
 * База очищается: указывайте только одноразовую тестовую.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$dsn = getenv('FR_TEST_DSN');
if (!$dsn) {
    fwrite(STDERR, "FR_TEST_DSN не задан\n");
    exit(2);
}
$pdo = new PDO($dsn, getenv('FR_TEST_USER') ?: 'root', getenv('FR_TEST_PASS') ?: '', [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
]);
if (strpos((string)$pdo->query('SELECT DATABASE()')->fetchColumn(), 'mf_rec') !== 0) {
    fwrite(STDERR, "Ожидается база mf_rec*\n");
    exit(2);
}

require_once __DIR__ . '/../api/friend_recommendations.php';

$passed = 0;
$failed = 0;

function check(string $name, bool $cond, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  ok   {$name}\n";
        return;
    }
    $failed++;
    echo "  FAIL {$name}" . ($detail !== '' ? " — {$detail}" : '') . "\n";
}

function reset_db(PDO $pdo): void
{
    $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
    foreach (['post_signal_events', 'post_dm_shares', 'profile_views', 'friend_rec_impressions', 'messages', 'likes',
        'comments', 'reposts', 'posts', 'friendships', 'friend_requests', 'friend_rec_dismissals', 'project_members', 'user_interests', 'users'] as $t) {
        if (frRecTableExists($pdo, $t)) $pdo->exec("TRUNCATE TABLE {$t}");
    }
    $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
}

function user(PDO $pdo, int $id, array $extra = []): void
{
    $row = $extra + ['role' => 'student', 'last_seen' => gmdate('Y-m-d H:i:s')];
    $cols = array_merge(['id', 'first_name', 'last_name', 'email', 'password_hash'], array_keys($row));
    $vals = array_merge([$id, "Тест{$id}", 'Синтетический', "u{$id}@test.local", 'x'], array_values($row));
    $pdo->prepare('INSERT INTO users (' . implode(',', $cols) . ') VALUES (' . implode(',', array_fill(0, count($vals), '?')) . ')')->execute($vals);
}

function friends(PDO $pdo, int $a, int $b, string $at = 'NOW() - INTERVAL 200 DAY'): void
{
    $pdo->prepare("INSERT INTO friendships (sender_id, receiver_id, status, created_at) VALUES (?, ?, 'accepted', {$at})")->execute([$a, $b]);
}

function post(PDO $pdo, int $id, int $authorId): void
{
    $pdo->prepare("INSERT INTO posts (id, user_id, text) VALUES (?, ?, 'тест')")->execute([$id, $authorId]);
}

function rec_ids(PDO $pdo, int $userId, int $limit = 12): array
{
    return array_column(frGetRecommendations($pdo, $userId, $limit)['recommendations'], 'id');
}

ensureFeedRankingSchema($pdo);
ensureProfileViewsSchema($pdo);
frRecEnsureImpressions($pdo);
$pdo->exec('CREATE TABLE IF NOT EXISTS reposts (id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, post_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY unique_user_post (user_id, post_id))');
// Статический кэш frGetFriendIds живёт весь процесс, поэтому у сценариев разные id зрителя.

echo "Чистые функции\n";
check('насыщение: 10 заходов весят меньше 10 одиночных', frRecSignalScore('profile_visit', 10) < 10 * frRecSignalScore('profile_visit', 1));
check('насыщение не превышает вес', frRecSignalScore('profile_visit', 1e6) <= FR_REC_SIGNALS['profile_visit']['weight']);
check('чужой заход сам по себе ничего не даёт', frRecBaseScore(['profile_visit_in' => 5.0]) == 0.0);
check('чужой заход усиливает подходящего', frRecBaseScore(['profile_visit_in' => 5.0, 'same_university' => 1.0]) > frRecBaseScore(['same_university' => 1.0]));
check('усталость снижает вес и имеет нижнюю границу', frRecFatigueFactor(3) === 1.0 && frRecFatigueFactor(6) < 1.0 && frRecFatigueFactor(100) === 0.4);
check('новичок без истории заявок нейтрален', frRecAcceptFactor(0, 0) === 1.0);
check('кто отклоняет всё, ниже того, кто принимает', frRecAcceptFactor(0, 10) < frRecAcceptFactor(10, 10));

echo "Общие друзья (раньше сигнал всегда был пустым)\n";
reset_db($pdo);
foreach ([100, 101, 102, 103] as $i) user($pdo, $i);
friends($pdo, 100, 101);
friends($pdo, 101, 102);
$signals = [];
frRecMutualFriends($pdo, 100, [101], $signals);
check('кандидат через общего друга найден', isset($signals[102]['mutual_friends']), json_encode($signals));
check('друг из узкого круга весит больше популярного', (function () use ($pdo) {
    reset_db($pdo);
    foreach ([110, 111, 112, 113, 114] as $i) user($pdo, $i);
    friends($pdo, 110, 111);
    friends($pdo, 110, 112);
    friends($pdo, 111, 113);
    friends($pdo, 112, 114);
    for ($i = 120; $i < 150; $i++) { user($pdo, $i); friends($pdo, 112, $i); }
    $s = [];
    frRecMutualFriends($pdo, 110, [111, 112], $s);
    return $s[113]['mutual_friends'] > $s[114]['mutual_friends'];
})());

echo "Заходы на профиль\n";
reset_db($pdo);
foreach ([200, 201, 202] as $i) user($pdo, $i, ['university_id' => null]);
mfRecordProfileView($pdo, 200, 201);
mfRecordProfileView($pdo, 200, 201);
$row = $pdo->query('SELECT visit_count FROM profile_views WHERE viewer_id = 200 AND viewed_id = 201')->fetch(PDO::FETCH_ASSOC);
check('повторный заход в течение 30 минут не считается', (int)$row['visit_count'] === 1);
$pdo->exec('UPDATE profile_views SET last_viewed_at = NOW() - INTERVAL 2 HOUR');
mfRecordProfileView($pdo, 200, 201);
$row = $pdo->query('SELECT visit_count FROM profile_views WHERE viewer_id = 200 AND viewed_id = 201')->fetch(PDO::FETCH_ASSOC);
check('заход спустя два часа считается', (int)$row['visit_count'] === 2);
mfRecordProfileView($pdo, 200, 200);
check('свой профиль не считается', (int)$pdo->query('SELECT COUNT(*) FROM profile_views WHERE viewer_id = viewed_id')->fetchColumn() === 0);
$first = rec_ids($pdo, 200)[0] ?? null;
check('человек, к которому заходили, в начале списка', $first === 201, (string)$first);

echo "Анонимность захода\n";
reset_db($pdo);
foreach ([300, 301] as $i) user($pdo, $i);
$pdo->exec("INSERT INTO profile_views VALUES (301, 300, 9, NOW())");
$s = [];
frRecProfileVisits($pdo, 300, $s);
check('входящий заход записан как отдельный сигнал', isset($s[301]['profile_visit_in']) && !isset($s[301]['profile_visit']));
check('сам по себе не даёт очков', frRecBaseScore($s[301]) == 0.0);

echo "Скрытые сигналы\n";
reset_db($pdo);
foreach ([400, 401, 402, 403, 404] as $i) user($pdo, $i);
post($pdo, 1, 401);
post($pdo, 2, 402);
post($pdo, 3, 400);
$pdo->exec("INSERT INTO likes (user_id, post_id) VALUES (400, 1)");
$pdo->exec("INSERT INTO post_signal_events (post_id, user_id, signal_type, value) VALUES (2, 400, 'read_ms', 999999999)");
$pdo->exec("INSERT INTO comments (user_id, post_id, text) VALUES (403, 3, 'тест')");
$pdo->exec("INSERT INTO messages (from_id, to_id, content) VALUES (400, 404, 'тест')");
$s = frRecCollectSignals($pdo, 400, []);
check('лайк чужого поста', ($s[401]['engagement_out'] ?? 0) > 0);
check('время чтения чужого поста', ($s[402]['post_attention'] ?? 0) > 0);
check('накрутка времени чтения ограничена', ($s[402]['post_attention'] ?? 99) <= 6.01, (string)($s[402]['post_attention'] ?? ''));
check('комментарий кандидата под моим постом', ($s[403]['engagement_in'] ?? 0) > 0);
check('переписка', ($s[404]['messages'] ?? 0) > 0);

$pdo->exec("INSERT INTO messages (from_id, to_id, content, created_at) VALUES (400, 403, 'тест', NOW() - INTERVAL 150 DAY)");
$s = frRecCollectSignals($pdo, 400, []);
check('свежая переписка весит больше старой', ($s[404]['messages'] ?? 0) > ($s[403]['messages'] ?? 0));

echo "Вес группы зависит от её размера\n";
reset_db($pdo);
foreach (range(500, 530) as $i) user($pdo, $i);
post($pdo, 10, 530);
post($pdo, 11, 530);
$pdo->exec('INSERT INTO likes (user_id, post_id) VALUES (500, 10), (501, 10), (500, 11)');
foreach (range(502, 529) as $i) $pdo->exec("INSERT INTO likes (user_id, post_id) VALUES ({$i}, 11)");
$s = frRecCollectSignals($pdo, 500, []);
check('лайк редкого поста весит больше вирусного', $s[501]['co_engagement'] > $s[502]['co_engagement']);

echo "Кого нельзя рекомендовать\n";
reset_db($pdo);
user($pdo, 600);
user($pdo, 601);
user($pdo, 602, ['is_deleted' => 1]);
user($pdo, 603, ['is_banned' => 1]);
user($pdo, 604, ['role' => 'company']);
user($pdo, 605);
user($pdo, 606);
user($pdo, 607);
user($pdo, 608);
foreach ([601, 602, 603, 604, 605, 606, 607, 608] as $i) $pdo->exec("INSERT INTO profile_views VALUES (600, {$i}, 3, NOW())");
$pdo->exec("INSERT INTO friend_requests (from_id, to_id, status) VALUES (605, 600, 'rejected'), (600, 606, 'rejected'), (600, 607, 'pending')");
friends($pdo, 600, 608);
$ids = rec_ids($pdo, 600);
check('подходящий кандидат остался', in_array(601, $ids, true), json_encode($ids));
foreach ([602 => 'удалённый', 603 => 'забаненный', 604 => 'компания', 605 => 'я отклонил', 606 => 'он отклонил', 607 => 'заявка висит', 608 => 'уже друг'] as $id => $label) {
    check("исключён: {$label}", !in_array($id, $ids, true), json_encode($ids));
}

echo "Активность и усталость\n";
reset_db($pdo);
user($pdo, 700);
user($pdo, 701, ['last_seen' => gmdate('Y-m-d H:i:s', time() - 200 * 86400)]);
user($pdo, 702);
$pdo->exec("INSERT INTO profile_views VALUES (700, 701, 3, NOW()), (700, 702, 3, NOW())");
check('активный выше неактивного при равных сигналах', (rec_ids($pdo, 700)[0] ?? 0) === 702);

reset_db($pdo);
user($pdo, 710);
user($pdo, 711);
user($pdo, 712);
$pdo->exec("INSERT INTO profile_views VALUES (710, 711, 3, NOW()), (710, 712, 2, NOW())");
check('до показов первым идёт сильный кандидат', (rec_ids($pdo, 710)[0] ?? 0) === 711);
$pdo->exec("UPDATE friend_rec_impressions SET shown_count = 12 WHERE user_id = 710 AND candidate_id = 711");
check('после многих показов без реакции уступает место', (rec_ids($pdo, 710)[0] ?? 0) === 712);
$before = (int)$pdo->query("SELECT shown_count FROM friend_rec_impressions WHERE user_id = 710 AND candidate_id = 712")->fetchColumn();
rec_ids($pdo, 710);
check('повторная загрузка за 12 часов не считается новым показом',
    (int)$pdo->query("SELECT shown_count FROM friend_rec_impressions WHERE user_id = 710 AND candidate_id = 712")->fetchColumn() === $before);

echo "Ответ API\n";
reset_db($pdo);
user($pdo, 800);
user($pdo, 801);
$pdo->exec("INSERT INTO profile_views VALUES (800, 801, 3, NOW()), (801, 800, 3, NOW())");
$resp = frGetRecommendations($pdo, 800);
$json = json_encode($resp, JSON_UNESCAPED_UNICODE);
check('есть рекомендация', count($resp['recommendations']) === 1);
foreach (['reasons', 'primary_reason', 'score', 'logic', 'profile_visit', 'weight'] as $leak) {
    check("в ответе нет «{$leak}»", strpos($json, $leak) === false, $json);
}

echo "Холодный старт\n";
reset_db($pdo);
user($pdo, 900);
user($pdo, 901);
check('без сигналов предлагаем активных людей', rec_ids($pdo, 900) === [901]);

echo "Список не добирается случайными людьми\n";
reset_db($pdo);
foreach (range(1000, 1016) as $i) user($pdo, $i);
$pdo->exec("INSERT INTO profile_views VALUES (1000, 1001, 3, NOW())");
$ids = rec_ids($pdo, 1000);
check('показан только человек с сигналом', $ids === [1001], json_encode($ids));

reset_db($pdo);
foreach (range(1020, 1036) as $i) user($pdo, $i);
$ids = rec_ids($pdo, 1020);
check('без сигналов показываем не больше шести активных', count($ids) === FR_REC_COLD_START_LIMIT, json_encode($ids));

reset_db($pdo);
foreach (range(1040, 1046) as $i) user($pdo, $i, ['city' => 'Тестоград']);
$ids = rec_ids($pdo, 1040);
check('одного города недостаточно: включается холодный старт с лимитом', count($ids) <= FR_REC_COLD_START_LIMIT, json_encode($ids));
$s = frRecCollectSignals($pdo, 1040, []);
check('город ниже порога', frRecBaseScore($s[1041]) < FR_REC_MIN_SCORE);

check('специальность проходит порог', frRecBaseScore(['same_specialty' => 1.0]) >= FR_REC_MIN_SCORE);
check('вуз проходит порог', frRecBaseScore(['same_university' => 1.0]) >= FR_REC_MIN_SCORE);
check('один заход на профиль проходит порог', frRecBaseScore(['profile_visit' => 1.0]) >= FR_REC_MIN_SCORE);
check('один лайк не проходит порог', frRecBaseScore(['engagement_out' => 1.0]) < FR_REC_MIN_SCORE);
check('город и интерес вместе проходят порог', frRecBaseScore(['same_city' => 1.0, 'shared_interests' => 1.0]) >= FR_REC_MIN_SCORE);

echo "S6-M1: отказ от учёта активности\n";
reset_db($pdo);
ensureRecSettingsSchema($pdo);
foreach ([1100, 1101, 1102] as $i) user($pdo, $i, ['university_id' => 7]);
$pdo->exec("INSERT INTO profile_views VALUES (1100, 1101, 5, NOW())");
$s = frRecCollectSignals($pdo, 1100, []);
check('до отказа заход учитывается', isset($s[1101]['profile_visit']));
mfSetRecActivityOptOut($pdo, 1100, true);
$s = frRecCollectSignals($pdo, 1100, []);
check('после отказа свои заходы не учитываются', !isset($s[1101]['profile_visit']));
check('после отказа вуз по-прежнему учитывается', isset($s[1101]['same_university']));
mfRecordProfileView($pdo, 1100, 1102);
check('новые заходы отказавшегося не записываются', (int)$pdo->query('SELECT COUNT(*) FROM profile_views WHERE viewer_id = 1100 AND viewed_id = 1102')->fetchColumn() === 0);
mfSetRecActivityOptOut($pdo, 1100, false);
mfSetRecActivityOptOut($pdo, 1101, true);
$pdo->exec("INSERT INTO profile_views VALUES (1101, 1100, 5, NOW())");
$s = frRecCollectSignals($pdo, 1100, []);
check('действия отказавшегося кандидата не учитываются', !isset($s[1101]['profile_visit_in']));
mfSetRecActivityOptOut($pdo, 1101, false);

echo "S6-M2: «Не интересно»\n";
reset_db($pdo);
ensureRecSettingsSchema($pdo);
$pdo->exec('TRUNCATE TABLE friend_rec_dismissals');
foreach ([1200, 1201, 1202] as $i) user($pdo, $i);
$pdo->exec("INSERT INTO profile_views VALUES (1200, 1201, 3, NOW()), (1200, 1202, 3, NOW())");
check('до скрытия оба в списке', count(rec_ids($pdo, 1200)) === 2);
mfRecDismiss($pdo, 1200, 1201);
$ids = rec_ids($pdo, 1200);
check('скрытый пропал из списка', $ids === [1202], json_encode($ids));
$pdo->exec("UPDATE friend_rec_dismissals SET created_at = NOW() - INTERVAL 91 DAY");
check('через 90 дней снова может появиться', in_array(1201, rec_ids($pdo, 1200), true));

echo "S6-M5: метрики\n";
require_once __DIR__ . '/../api/rec_metrics_lib.php';
reset_db($pdo);
foreach ([1300, 1301, 1302, 1303] as $i) user($pdo, $i);
$pdo->exec('TRUNCATE TABLE friend_rec_dismissals');
$pdo->exec("INSERT INTO friend_rec_impressions VALUES (1300, 1301, 1, NOW()), (1300, 1302, 1, NOW()), (1303, 1301, 1, NOW() - INTERVAL 30 DAY)");
$pdo->exec("INSERT INTO friend_requests (from_id, to_id, status, source) VALUES (1300, 1301, 'accepted', 'recommendation'), (1300, 1302, 'pending', 'recommendation'), (1303, 1302, 'accepted', NULL)");
$m = mfRecMetrics($pdo, 7);
check('показы за период', $m['shown_pairs'] === 2 && $m['viewers'] === 1, json_encode($m));
check('заявки только из рекомендаций', $m['requests'] === 2 && $m['accepted'] === 1 && $m['pending'] === 1, json_encode($m));
check('доля принятых среди решённых', abs($m['accept_rate'] - 1.0) < 1e-9);
check('отчёт предупреждает о малой выборке', strpos(mfRecMetricsReport($m, 7), 'выводы делать рано') !== false);
check('источник заявки только из белого списка', mfRecNormalizeSource('recommendation') === 'recommendation' && mfRecNormalizeSource('x') === null);

echo "Удаление аккаунта\n";
reset_db($pdo);
user($pdo, 950);
user($pdo, 951);
$pdo->exec("INSERT INTO profile_views VALUES (950, 951, 1, NOW()), (951, 950, 1, NOW())");
$pdo->exec("INSERT INTO friend_rec_impressions VALUES (950, 951, 1, NOW()), (951, 950, 1, NOW())");
mfDeleteRecommendationTraces($pdo, 950);
check('заходы стёрты в обе стороны', (int)$pdo->query('SELECT COUNT(*) FROM profile_views')->fetchColumn() === 0);
check('показы стёрты в обе стороны', (int)$pdo->query('SELECT COUNT(*) FROM friend_rec_impressions')->fetchColumn() === 0);

echo "\nИтого: {$passed} ok, {$failed} fail\n";
exit($failed ? 1 : 0);
