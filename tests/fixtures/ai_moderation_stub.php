<?php
/**
 * Подделка сервиса ИИ-модерации для tests/ai_moderation_test.php (php -S 127.0.0.1:PORT этот_файл).
 * Решение зависит от слова-маркера в тексте; ключ — «test-key».
 */
header('Content-Type: application/json');
if (($_SERVER['HTTP_X_API_KEY'] ?? '') !== 'test-key') {
    http_response_code(401);
    echo '{"detail":"bad api key"}';
    return;
}
$in = json_decode(file_get_contents('php://input'), true) ?: [];
$text = (string)($in['text'] ?? '');
if (strpos($text, 'BADJSON') !== false) { echo 'not json'; return; }
if (strpos($text, 'HTTP500') !== false) { http_response_code(500); echo '{}'; return; }
if (strpos($text, 'SLOW') !== false) { usleep(1500000); }
$r = ['status' => 'approved', 'reason' => null, 'reason_text' => null, 'toxicity' => 0.05, 'detected_by' => 'neural',
      'categories' => [], 'fragments' => [], 'model' => 'stub-model', 'kind' => $in['kind'] ?? 'post'];
if (strpos($text, 'MAT') !== false) {
    $r = ['status' => 'rejected', 'reason' => 'PROFANITY_RULE', 'toxicity' => 1.0, 'detected_by' => 'regex',
          'categories' => ['profanity_ru'], 'fragments' => ['м****'], 'model' => null] + $r;
} elseif (strpos($text, 'TOXIC') !== false) {
    $r = ['status' => 'rejected', 'reason' => 'TOXICITY_MODEL', 'toxicity' => 0.93] + $r;
} elseif (strpos($text, 'BORDER') !== false) {
    $r = ['status' => 'needs_review', 'reason' => 'BORDERLINE_TOXICITY', 'toxicity' => 0.61] + $r;
}
echo json_encode($r, JSON_UNESCAPED_UNICODE);
