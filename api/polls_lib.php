<?php
/**
 * Sprint 6, Аделя: опросы в ленте. Опрос привязан к посту автора: вопрос — текст поста,
 * от 2 до 6 вариантов. Один голос на человека, изменить голос нельзя.
 * Результаты видят автор опроса и те, кто уже проголосовал.
 */

const MF_POLL_MIN_OPTIONS = 2;
const MF_POLL_MAX_OPTIONS = 6;
const MF_POLL_OPTION_MAX_LEN = 80;

function ensurePollsSchema(PDO $pdo): void
{
    static $done = false;
    if ($done) return;
    $done = true;
    $pdo->exec("CREATE TABLE IF NOT EXISTS polls (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        post_id    INT NOT NULL,
        user_id    INT NOT NULL,
        created_at DATETIME NOT NULL,
        UNIQUE KEY uq_polls_post (post_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $pdo->exec("CREATE TABLE IF NOT EXISTS poll_options (
        id       INT AUTO_INCREMENT PRIMARY KEY,
        poll_id  INT NOT NULL,
        position TINYINT NOT NULL,
        text     VARCHAR(80) NOT NULL,
        KEY idx_poll_options_poll (poll_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $pdo->exec("CREATE TABLE IF NOT EXISTS poll_votes (
        poll_id    INT NOT NULL,
        user_id    INT NOT NULL,
        option_id  INT NOT NULL,
        created_at DATETIME NOT NULL,
        PRIMARY KEY (poll_id, user_id),
        KEY idx_poll_votes_option (option_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

/** @return string[]|string очищенные варианты или текст ошибки */
function mfPollCleanOptions($options)
{
    if (!is_array($options)) return 'Варианты ответа не переданы';
    $clean = [];
    foreach ($options as $o) {
        $t = trim(preg_replace('/\s+/u', ' ', (string)$o) ?? '');
        if ($t === '') continue;
        if (mb_strlen($t) > MF_POLL_OPTION_MAX_LEN) return 'Вариант длиннее ' . MF_POLL_OPTION_MAX_LEN . ' символов';
        $key = mb_strtolower($t);
        if (isset($clean[$key])) return 'Варианты не должны повторяться';
        $clean[$key] = $t;
    }
    if (count($clean) < MF_POLL_MIN_OPTIONS) return 'Нужно минимум ' . MF_POLL_MIN_OPTIONS . ' варианта';
    if (count($clean) > MF_POLL_MAX_OPTIONS) return 'Не больше ' . MF_POLL_MAX_OPTIONS . ' вариантов';
    return array_values($clean);
}

/** @return array{id:int}|array{error:string,code:int} */
function mfPollCreate(PDO $pdo, int $userId, int $postId, $options): array
{
    ensurePollsSchema($pdo);
    $clean = mfPollCleanOptions($options);
    if (is_string($clean)) return ['error' => $clean, 'code' => 400];

    $st = $pdo->prepare('SELECT user_id FROM posts WHERE id = ?');
    $st->execute([$postId]);
    $author = $st->fetchColumn();
    if ($author === false) return ['error' => 'Пост не найден', 'code' => 404];
    if ((int)$author !== $userId) return ['error' => 'Опрос можно добавить только к своему посту', 'code' => 403];

    $st = $pdo->prepare('SELECT 1 FROM polls WHERE post_id = ?');
    $st->execute([$postId]);
    if ($st->fetchColumn()) return ['error' => 'К этому посту уже добавлен опрос', 'code' => 409];

    $pdo->beginTransaction();
    try {
        $pdo->prepare('INSERT INTO polls (post_id, user_id, created_at) VALUES (?, ?, UTC_TIMESTAMP())')->execute([$postId, $userId]);
        $pollId = (int)$pdo->lastInsertId();
        $ins = $pdo->prepare('INSERT INTO poll_options (poll_id, position, text) VALUES (?, ?, ?)');
        foreach ($clean as $i => $text) {
            $ins->execute([$pollId, $i, $text]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    return ['id' => $pollId];
}

/** @return array{ok:true}|array{error:string,code:int} */
function mfPollVote(PDO $pdo, int $userId, int $pollId, int $optionId): array
{
    ensurePollsSchema($pdo);
    $st = $pdo->prepare('SELECT p.id, p.user_id FROM polls p JOIN posts ps ON ps.id = p.post_id WHERE p.id = ?');
    $st->execute([$pollId]);
    $poll = $st->fetch(PDO::FETCH_ASSOC);
    if (!$poll) return ['error' => 'Опрос не найден', 'code' => 404];
    if (function_exists('mfEitherBlocked') && mfEitherBlocked($pdo, $userId, (int)$poll['user_id'])) {
        return ['error' => 'Опрос недоступен', 'code' => 403];
    }
    $st = $pdo->prepare('SELECT 1 FROM poll_options WHERE id = ? AND poll_id = ?');
    $st->execute([$optionId, $pollId]);
    if (!$st->fetchColumn()) return ['error' => 'Нет такого варианта', 'code' => 400];

    $st = $pdo->prepare('INSERT IGNORE INTO poll_votes (poll_id, user_id, option_id, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())');
    $st->execute([$pollId, $userId, $optionId]);
    if ($st->rowCount() === 0) return ['error' => 'Вы уже проголосовали в этом опросе', 'code' => 409];
    return ['ok' => true];
}

/** Опросы для списка постов. Счётчики голосов отдаются только автору и проголосовавшим. */
function mfPollsForPosts(PDO $pdo, int $viewerId, array $postIds): array
{
    ensurePollsSchema($pdo);
    $postIds = array_values(array_unique(array_filter(array_map('intval', $postIds))));
    if (!$postIds) return [];
    $postIds = array_slice($postIds, 0, 100);
    $ph = implode(',', array_fill(0, count($postIds), '?'));
    $st = $pdo->prepare("SELECT p.id, p.post_id, p.user_id FROM polls p JOIN posts ps ON ps.id = p.post_id WHERE p.post_id IN ($ph)");
    $st->execute($postIds);
    $polls = $st->fetchAll(PDO::FETCH_ASSOC);
    if (!$polls) return [];

    $pollIds = array_map(static fn($p) => (int)$p['id'], $polls);
    $ph2 = implode(',', array_fill(0, count($pollIds), '?'));
    $st = $pdo->prepare("SELECT o.id, o.poll_id, o.text, COUNT(v.user_id) AS votes
        FROM poll_options o LEFT JOIN poll_votes v ON v.option_id = o.id
        WHERE o.poll_id IN ($ph2) GROUP BY o.id, o.poll_id, o.text, o.position ORDER BY o.poll_id, o.position");
    $st->execute($pollIds);
    $options = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $o) {
        $options[(int)$o['poll_id']][] = ['id' => (int)$o['id'], 'text' => $o['text'], 'votes' => (int)$o['votes']];
    }
    $st = $pdo->prepare("SELECT poll_id, option_id FROM poll_votes WHERE user_id = ? AND poll_id IN ($ph2)");
    $st->execute(array_merge([$viewerId], $pollIds));
    $mine = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $v) $mine[(int)$v['poll_id']] = (int)$v['option_id'];

    $out = [];
    foreach ($polls as $p) {
        $pid = (int)$p['id'];
        $showResults = isset($mine[$pid]) || (int)$p['user_id'] === $viewerId;
        $opts = $options[$pid] ?? [];
        $total = array_sum(array_column($opts, 'votes'));
        $out[(int)$p['post_id']] = [
            'id'        => $pid,
            'my_vote'   => $mine[$pid] ?? null,
            'total'     => $showResults ? $total : null,
            'options'   => array_map(static fn($o) => [
                'id'      => $o['id'],
                'text'    => $o['text'],
                'votes'   => $showResults ? $o['votes'] : null,
                'percent' => $showResults && $total > 0 ? (int)round($o['votes'] * 100 / $total) : null,
            ], $opts),
        ];
    }
    return $out;
}
