<?php
/**
 * Фильтры людей в «Сети»: проверка через HTTP на локальном сервере с тестовой базой.
 * Запуск: MF_TEST_URL=http://localhost:8119 MF_TEST_EMAIL=... MF_TEST_PASS=... php tests/network_filters_test.php
 * Тест только читает данные.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$base = rtrim((string)getenv('MF_TEST_URL'), '/');
if ($base === '') { fwrite(STDERR, "MF_TEST_URL не задан\n"); exit(2); }

$passed = 0;
$failed = 0;
function check(string $name, bool $cond, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) { $passed++; return; }
    $failed++;
    echo "  FAIL {$name}" . ($detail !== '' ? " — {$detail}" : '') . "\n";
}
function req(string $path, ?string $token = null, ?array $body = null): array
{
    global $base;
    $ch = curl_init($base . '/api/' . $path);
    $h = $token ? ['Authorization: Bearer ' . $token] : [];
    if ($body !== null) { $h[] = 'Content-Type: application/json'; curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body)); }
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $h, CURLOPT_TIMEOUT => 20]);
    $raw = (string)curl_exec($ch);
    return ['code' => (int)curl_getinfo($ch, CURLINFO_HTTP_CODE), 'json' => json_decode($raw, true) ?? []];
}

check('без входа список людей закрыт', req('network.php')['code'] === 401);
$login = req('login.php', null, ['email' => getenv('MF_TEST_EMAIL'), 'password' => getenv('MF_TEST_PASS')]);
$token = $login['json']['token'] ?? null;
$me = (int)($login['json']['user']['id'] ?? 0);
check('вход тестового пользователя', (bool)$token);
$net = static fn(array $p) => req('network.php' . ($p ? '?' . http_build_query($p) : ''), $token)['json'];

$all = $net([]);
$ids = array_column($all['people'] ?? [], 'id');
check('себя в списке нет', !in_array($me, $ids, true));
check('общее число совпадает со списком', ($all['people_total'] ?? -1) === count($ids));

// Число у каждого варианта равно числу людей после его выбора.
foreach ([[], ['active' => 30], ['mutual' => 1]] as $start) {
    $d = $net($start);
    foreach (['organization', 'city', 'specialty', 'country', 'education', 'interest'] as $key) {
        foreach ($d['facets'][$key] ?? [] as $o) {
            if (($start[$key] ?? null) === $o['value']) continue;
            $got = $net($start + [$key => $o['value']])['people_total'] ?? -1;
            check("вариант {$key}={$o['value']} при " . json_encode($start, JSON_UNESCAPED_UNICODE), $got === $o['count'], "в списке {$o['count']}, найдено {$got}");
        }
    }
    $got = $net($start + ['mutual' => 1])['people_total'] ?? -1;
    check('счётчик «есть общие друзья» ' . json_encode($start), $got === ($d['facets']['mutual'] ?? -2));
}

$bad = $net(['sort' => 'drop table', 'active' => 999]);
check('неизвестные значения игнорируются', ($bad['people_total'] ?? -1) === ($all['people_total'] ?? -2) && !isset($bad['filters']['sort']) && !isset($bad['filters']['active']));
$none = $net(['city' => 'Нет такого города']);
check('выбранный пустой вариант остаётся в списке', ($none['people_total'] ?? -1) === 0 && in_array('Нет такого города', array_column($none['facets']['city'] ?? [], 'value'), true));

$byName = array_column($net(['sort' => 'name'])['people'] ?? [], 'title');
$sorted = $byName; usort($sorted, static fn($a, $b) => strcmp($a, $b));
check('сортировка по имени', $byName === $sorted);

echo "{$passed} passed, {$failed} failed\n";
exit($failed ? 1 : 0);
