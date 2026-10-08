<?php
/**
 * Сид синтетических учеников для проверки индексов и нагрузки.
 * Не вызывается из обычного запроса. Запуск: php api/growth_synthetic.php
 * Почта вида growth-synth-00001@invalid.mendflow — войти ею нельзя.
 */

require_once __DIR__ . '/growth_schema_lib.php';
require_once __DIR__ . '/growth_seed_lib.php';
require_once __DIR__ . '/growth_engine.php';

function growthSyntheticEmail(int $n): string
{
    return sprintf('growth-synth-%05d@invalid.mendflow', $n);
}

function growthSyntheticIsEmail(string $email): bool
{
    return (bool)preg_match('/^growth-synth-\d{5}@invalid\.mendflow$/', $email);
}

/**
 * @return array{users:int,mastery:int,reviews:int}
 */
function growthSeedSyntheticLearners(PDO $pdo, int $n = 1000): array
{
    $n = max(1, min(5000, $n));
    ensureGrowthSchema($pdo);
    ensureGrowthSeed($pdo);
    $roleId = (int)$pdo->query("SELECT id FROM pd_roles WHERE code = 'pm'")->fetchColumn();
    if ($roleId <= 0) {
        throw new RuntimeException('Нет роли pm');
    }
    $skills = $pdo->query(
        "SELECT id FROM pd_skills WHERE role_id = " . $roleId . " AND parent_id IS NOT NULL ORDER BY id LIMIT 12"
    )->fetchAll(PDO::FETCH_COLUMN);
    if (!$skills) {
        $skills = $pdo->query(
            "SELECT id FROM pd_skills WHERE role_id = " . $roleId . " ORDER BY id LIMIT 12"
        )->fetchAll(PDO::FETCH_COLUMN);
    }
    $itemId = $pdo->query(
        "SELECT i.id FROM pd_items i JOIN pd_skills s ON s.id = i.skill_id
         WHERE s.role_id = " . $roleId . " AND i.status IN ('probation','live') ORDER BY i.id LIMIT 1"
    )->fetchColumn();

    $hash = password_hash('synthetic-not-a-login', PASSWORD_DEFAULT);
    $find = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $insUser = $pdo->prepare(
        'INSERT INTO users (first_name, last_name, role, email, password_hash, email_verified_at, specialty)
         VALUES (?, ?, \'student\', ?, ?, NOW(), \'growth-synthetic\')'
    );
    $goal = $pdo->prepare(
        'INSERT INTO pd_user_goals (user_id, role_id, hours_per_week, status) VALUES (?, ?, 3, \'active\')'
    );
    $hasGoal = $pdo->prepare(
        "SELECT id FROM pd_user_goals WHERE user_id = ? AND role_id = ? AND status = 'active' LIMIT 1"
    );
    $mastery = $pdo->prepare(
        'INSERT INTO pd_mastery (user_id, skill_id, theta, p, n_attempts, status)
         VALUES (?, ?, ?, ?, ?, \'available\')
         ON DUPLICATE KEY UPDATE theta = VALUES(theta), p = VALUES(p)'
    );
    $review = $itemId ? $pdo->prepare(
        'INSERT INTO pd_review_cards (user_id, item_id, source, step, due_at, fsrs_stability, fsrs_difficulty)
         VALUES (?, ?, \'error\', 0, ?, 2.4, 5)
         ON DUPLICATE KEY UPDATE due_at = VALUES(due_at)'
    ) : null;

    $users = 0;
    $masteryN = 0;
    $reviews = 0;
    $state = 20261003;
    $pdo->beginTransaction();
    try {
        for ($i = 1; $i <= $n; $i++) {
            $email = growthSyntheticEmail($i);
            $find->execute([$email]);
            $id = $find->fetchColumn();
            if (!$id) {
                $insUser->execute(['Синтез', (string)$i, $email, $hash]);
                $id = (int)$pdo->lastInsertId();
                $users++;
            } else {
                $id = (int)$id;
            }
            $hasGoal->execute([$id, $roleId]);
            if (!$hasGoal->fetchColumn()) {
                $goal->execute([$id, $roleId]);
            }
            foreach ($skills as $k => $skillId) {
                if ((($i + $k) % 3) !== 0) {
                    continue;
                }
                $roll = growthLcg($state);
                $p = 0.2 + 0.6 * $roll;
                $mastery->execute([$id, (int)$skillId, ($roll - 0.5) * 2, $p, 1 + ($i % 5)]);
                $masteryN++;
            }
            if ($review && $i % 5 === 0) {
                $due = gmdate('Y-m-d H:i:s', time() - 3600);
                $review->execute([$id, (int)$itemId, $due]);
                $reviews++;
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    return ['users' => $users, 'mastery' => $masteryN, 'reviews' => $reviews];
}

function growthSyntheticCli(array $argv): void
{
    global $pdo;
    require_once __DIR__ . '/db.php';
    $n = 1000;
    foreach (array_slice($argv, 1) as $arg) {
        if (ctype_digit($arg)) {
            $n = (int)$arg;
        }
    }
    $result = growthSeedSyntheticLearners($pdo, $n);
    echo "Новых учеников: {$result['users']}, строк уровня: {$result['mastery']}, карточек на сегодня: {$result['reviews']}\n";
}

if (PHP_SAPI === 'cli' && isset($argv[0]) && realpath($argv[0]) === __FILE__) {
    growthSyntheticCli($argv);
}
