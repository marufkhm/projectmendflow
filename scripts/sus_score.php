<?php
/**
 * Sprint 6, S6-D3: подсчёт балла SUS по CSV с реальными ответами.
 * Формат строки: id,q1,...,q10 (ответы от 1 до 5). Первая строка может быть заголовком.
 * Запуск: php scripts/sus_score.php docs/ux/sus-sprint6.csv
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

function susScore(array $answers): float
{
    if (count($answers) !== 10) throw new InvalidArgumentException('Нужно 10 ответов');
    $sum = 0;
    foreach (array_values($answers) as $i => $a) {
        $a = (int)$a;
        if ($a < 1 || $a > 5) throw new InvalidArgumentException('Ответ вне шкалы 1–5');
        $sum += ($i % 2 === 0) ? $a - 1 : 5 - $a;
    }
    return $sum * 2.5;
}

if (realpath($argv[0] ?? '') === realpath(__FILE__)) {
    $file = $argv[1] ?? '';
    if (!is_file($file)) { fwrite(STDERR, "Файл с ответами не найден: {$file}\n"); exit(2); }
    $scores = [];
    foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
        $cells = str_getcsv($line);
        if (!is_numeric($cells[1] ?? null)) continue;
        $scores[] = susScore(array_slice($cells, 1, 10));
    }
    if (!$scores) { echo "Ответов нет\n"; exit(1); }
    printf("Участников: %d\nСредний SUS: %.1f\n", count($scores), array_sum($scores) / count($scores));
    if (count($scores) < 5) echo "Меньше 5 участников: результат нельзя считать полноценным тестом.\n";
}
