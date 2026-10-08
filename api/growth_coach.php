<?php
/**
 * growth_coach.php — сократический наставник по каталогу платформы.
 *
 * Без фрагмента каталога ответ не показывается и курс не выдумывается.
 * Когда ИИ выключен, остаётся локальная подсказка с цитатой фрагмента.
 * В базу пишется только обезличенный вопрос.
 */

require_once __DIR__ . '/growth_task_lib.php';

/** @return list<array{excerpt:string,url:string,name:string}> */
function growthCoachSearch(PDO $pdo, int $roleId, string $q): array
{
    $q = trim($q);
    if (mb_strlen($q) < 2) {
        return [];
    }
    $frags = [];
    $found = growthCatalogSearch($pdo, $roleId, $q);
    foreach ($found['items'] ?? [] as $item) {
        $excerpt = trim((string)($item['concept'] ?: $item['problem'] ?? ''));
        if ($excerpt === '') {
            continue;
        }
        $frags[] = [
            'excerpt' => mb_substr($excerpt, 0, 500),
            'url' => (string)($item['source_url'] ?? ''),
            'name' => (string)($item['name'] ?? ''),
        ];
        if (count($frags) >= 3) {
            return $frags;
        }
    }

    $like = '%' . addcslashes($q, '%_\\') . '%';
    try {
        $st = $pdo->prepare(
            'SELECT title, summary, url FROM pd_materials
             WHERE MATCH(title, summary) AGAINST (? IN NATURAL LANGUAGE MODE)
             LIMIT 3'
        );
        $st->execute([$q]);
        $rows = $st->fetchAll();
    } catch (PDOException $e) {
        $rows = [];
        try {
            $st = $pdo->prepare(
                'SELECT title, summary, url FROM pd_materials
                 WHERE title LIKE ? OR summary LIKE ? LIMIT 3'
            );
            $st->execute([$like, $like]);
            $rows = $st->fetchAll();
        } catch (PDOException $e2) {
            $rows = [];
        }
    }
    foreach ($rows as $row) {
        $excerpt = trim((string)($row['summary'] ?: $row['title']));
        if ($excerpt === '') {
            continue;
        }
        $frags[] = [
            'excerpt' => mb_substr($excerpt, 0, 500),
            'url' => (string)($row['url'] ?? ''),
            'name' => (string)$row['title'],
        ];
    }
    return array_slice($frags, 0, 5);
}

/** @param list<string> $urls */
function growthCoachSave(PDO $pdo, int $userId, ?int $topicId, string $question, string $answer, array $urls): void
{
    $pdo->prepare(
        'INSERT INTO pd_coach_turns (user_id, topic_id, question, answer, source_urls)
         VALUES (?, ?, ?, ?, ?)'
    )->execute([
        $userId,
        $topicId,
        mb_substr($question, 0, 2000),
        $answer,
        json_encode(array_values($urls), JSON_UNESCAPED_UNICODE),
    ]);
}

/**
 * @param list<string> $secrets
 */
function growthCoachAsk(PDO $pdo, int $userId, int $roleId, string $question, array $secrets, ?int $topicId = null): array
{
    growthRequireDataConsent($pdo, $userId);
    $question = trim($question);
    if (mb_strlen($question) < 2) {
        throw new InvalidArgumentException('Напишите вопрос');
    }
    $anon = growthAnonymizeText($question, $secrets);
    $fragments = growthCoachSearch($pdo, $roleId, $anon);
    $model = null;
    $ai = growthTaskAiReady($pdo, $userId);
    $budget = growthCoachBudget($pdo, $userId);
    if ($ai && $fragments && $budget['hints_left'] > 0) {
        try {
            $system = 'Ты наставник Mendflow. Задай один наводящий вопрос и не выдавай готовое решение. '
                . 'Опирайся только на переданные фрагменты каталога и процитируй один из них дословно. '
                . 'Не предлагай курсы, которых нет в этих фрагментах. Не называй имя ученика.';
            $user = "Фрагменты каталога:\n" . json_encode($fragments, JSON_UNESCAPED_UNICODE)
                . "\nВопрос:\n" . $anon;
            $model = growthLearnerGroqChat($pdo, $userId, [
                ['role' => 'system', 'content' => $system],
                ['role' => 'user', 'content' => $user],
            ], 'coach', 0.4);
        } catch (GrowthConsentException $e) {
            throw $e;
        } catch (LlmNotConfiguredException | LlmQuotaException | RuntimeException $e) {
            $model = null;
            $ai = false;
        }
    }
    $reply = growthCoachReply($fragments, $ai ? $model : null);
    if ($reply['show']) {
        $urls = [];
        foreach ($fragments as $frag) {
            $url = trim((string)($frag['url'] ?? ''));
            if ($url !== '') {
                $urls[] = $url;
            }
        }
        growthCoachSave($pdo, $userId, $topicId, $anon, (string)$reply['answer'], $urls);
    }
    $budget = growthCoachBudget($pdo, $userId);
    return [
        'ok' => true,
        'show' => $reply['show'],
        'answer' => $reply['answer'],
        'message' => $reply['message'],
        'source_url' => $reply['source_url'],
        'ai_available' => $budget['ai_available'],
        'hints_left' => $budget['hints_left'],
        'hints_limit' => $budget['hints_limit'],
    ];
}
