<?php
/**
 * S7-M3: пакетная загрузка данных ленты не меняет оценки.
 * Для каждого зрителя сравнивает frComputePostScore по-старому (запросы на каждый пост)
 * и с контекстом frPreloadScoreContext. Только чтение.
 * Запуск (локальная база с данными, например после scripts/agents/swarm.mjs):
 *   php tests/feed_ranking_batch_test.php
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$_SERVER['REQUEST_METHOD'] = 'GET';
require_once __DIR__ . '/../api/db.php';
require_once __DIR__ . '/../api/feed_ranking.php';

$passed = 0; $failed = 0;
function check(string $name, bool $cond, string $detail = ''): void {
    global $passed, $failed;
    if ($cond) { $passed++; return; }
    $failed++;
    echo "  FAIL {$name}" . ($detail !== '' ? " — {$detail}" : '') . "\n";
}

$cols = $pdo->query('SHOW COLUMNS FROM posts')->fetchAll(PDO::FETCH_COLUMN);
$textCol = in_array('text', $cols, true) ? 'text' : 'content';
$imageCol = in_array('image_url', $cols, true) ? 'image_url' : 'image';

$viewers = $pdo->query('SELECT DISTINCT user_id FROM posts ORDER BY user_id LIMIT 25')->fetchAll(PDO::FETCH_COLUMN);
check('в базе есть посты для проверки', count($viewers) > 0, 'запустите прогон агентов');

$totalPosts = 0; $nonZero = 0;
// frTimeDecay фиксирует «сейчас» на весь процесс, поэтому оценки сравниваются точно.
function frBatchCompare(PDO $pdo, int $v, string $textCol, string $imageCol): array {
    $cands = frFetchRecommendedCandidates($pdo, $v, [$v], $textCol, $imageCol, 200);
    if (!$cands) return [];
    $circles = [];
    foreach ($cands as $p) { $a = (int)$p['user_id']; $circles[$a] ??= frAuthorSecondCircle($pdo, $a); }
    $ctx = frPreloadScoreContext($pdo, $cands, $v);
    $ctx['author_second_circles'] = $circles;
    $rows = [];
    foreach ($cands as $p) {
        $rows[] = [$p['id'], frComputePostScore($pdo, $p, $v, ['author_second_circles' => $circles]), frComputePostScore($pdo, $p, $v, $ctx)];
    }
    $ranked = array_column(frRankPosts($pdo, $cands, $v), 'id');
    $manual = $cands;
    foreach ($manual as &$p) $p['feed_score'] = frComputePostScore($pdo, $p, $v, ['author_second_circles' => $circles]);
    unset($p);
    usort($manual, fn($a, $b) => ((float)$b['feed_score'] <=> (float)$a['feed_score']) ?: strcmp($b['created_at'] ?? '', $a['created_at'] ?? ''));
    return ['rows' => $rows, 'ranked' => $ranked, 'manual' => array_column($manual, 'id')];
}

foreach ($viewers as $v) {
    $v = (int)$v;
    $res = frBatchCompare($pdo, $v, $textCol, $imageCol);
    if (!$res) continue;
    foreach ($res['rows'] as [$id, $old, $new]) {
        $totalPosts++;
        if ($old != 0.0) $nonZero++;
        check("оценка поста {$id} для {$v}", $old === $new, "старая {$old}, новая {$new}");
    }
    check("порядок ленты для {$v}", $res['ranked'] === $res['manual']);
}
check('сравнение не на одних нулях', $nonZero > 0, "ненулевых оценок {$nonZero} из {$totalPosts}");

echo "feed_ranking_batch_test: {$passed} passed, {$failed} failed ({$totalPosts} оценок)\n";
exit($failed ? 1 : 0);
