<?php
/**
 * growth_quality_lib.php — ворота качества G1–G7 (п. 5.12).
 * Чистые функции: без БД и без вызова LLM. Оценки модели передаются снаружи,
 * поэтому набор плохих вопросов гоняется без живого ИИ.
 */

const GROWTH_CONTENT_PROMPT_VERSION = '2026-10-01-s2';
const GROWTH_UNSPECIFIED = 'в источнике не указано';
const GROWTH_NGRAM_N = 8;
const GROWTH_NGRAM_MAX_SHARE = 0.25;
const GROWTH_SIMHASH_DUP = 0.9;
const GROWTH_CRITIC_MIN = 4;
const GROWTH_REPORT_HIDE_COUNT = 3;
const GROWTH_REPORT_HIDE_SHARE = 0.05;

const GROWTH_CRITIC_KEYS = ['relevance', 'clarity', 'single_key', 'distractors', 'no_length_cue', 'bloom'];

const GROWTH_REPORT_REASONS = [
    'wrong_key', 'unclear', 'fact_error', 'broken_link', 'offensive', 'disagree_grade', 'other',
];

/** Термины ветки PM, которые промпт просит держать единообразно. */
function growthContentGlossary(): array
{
    return [
        'product manager' => 'менеджер по продукту',
        'project manager' => 'менеджер проекта',
        'product owner' => 'владелец продукта',
        'lifecycle' => 'жизненный цикл',
        'value' => 'ценность',
    ];
}

function growthRoleCanFlag(?string $role, bool $platformAdmin = false): bool
{
    if ($platformAdmin) {
        return true;
    }
    return in_array((string)$role, ['admin', 'backoffice', 'moderator', 'university', 'teacher'], true);
}

/**
 * Полный текст хранится только в режиме verbatim.
 * summary_link держит текст в памяти до конца ворот, в базу его не кладёт.
 * link_only не скачивает тело.
 */
function growthStoredSourceText(string $usageMode, ?string $body): ?string
{
    return $usageMode === 'verbatim' ? $body : null;
}

/**
 * Скрыть задание: флаг преподавателя сразу; 3 разных ученика;
 * либо жалобы от 5% ответивших (при ненулевом числе ответов).
 */
function growthReportShouldHide(string $kind, int $distinctLearners, int $nAnswers): bool
{
    if ($kind === 'flag') {
        return true;
    }
    if ($distinctLearners >= GROWTH_REPORT_HIDE_COUNT) {
        return true;
    }
    if ($nAnswers > 0 && ($distinctLearners / $nAnswers) >= GROWTH_REPORT_HIDE_SHARE) {
        return true;
    }
    return false;
}

/**
 * В наборе мини-теста доля probation не выше $maxShare.
 * Сначала остаются live, затем probation, пока доля не упрётся в порог.
 *
 * @param list<array{status?:string}> $items
 * @return list<array>
 */
function growthLimitProbationShare(array $items, float $maxShare = 0.3): array
{
    $live = [];
    $probation = [];
    $rest = [];
    foreach ($items as $item) {
        $status = (string)($item['status'] ?? 'live');
        if ($status === 'probation') {
            $probation[] = $item;
        } elseif ($status === 'live') {
            $live[] = $item;
        } else {
            $rest[] = $item;
        }
    }
    $picked = $live;
    foreach ($probation as $item) {
        $next = count($picked) + 1;
        $probN = 0;
        foreach ($picked as $have) {
            if (($have['status'] ?? '') === 'probation') {
                $probN++;
            }
        }
        if (($probN + 1) / $next <= $maxShare + 1e-9) {
            $picked[] = $item;
        }
    }
    return array_merge($picked, $rest);
}

function growthNormalizeText(string $text): string
{
    $text = mb_strtolower(trim($text));
    $text = preg_replace('/\s+/u', ' ', $text) ?? $text;
    return $text;
}

/** @return list<string> */
function growthWordNgrams(string $text, int $n = GROWTH_NGRAM_N): array
{
    $words = preg_split('/[^\p{L}\p{N}]+/u', growthNormalizeText($text), -1, PREG_SPLIT_NO_EMPTY);
    if (!$words) {
        return [];
    }
    if (count($words) < $n) {
        return [implode(' ', $words)];
    }
    $grams = [];
    $last = count($words) - $n;
    for ($i = 0; $i <= $last; $i++) {
        $grams[] = implode(' ', array_slice($words, $i, $n));
    }
    return $grams;
}

/** Доля 8-грамм текста $candidate, которые есть в $source. */
function growthNgramOverlap(string $candidate, string $source, int $n = GROWTH_NGRAM_N): float
{
    $a = array_unique(growthWordNgrams($candidate, $n));
    $b = array_unique(growthWordNgrams($source, $n));
    if (!$a || !$b) {
        return 0.0;
    }
    return count(array_intersect($a, $b)) / count($a);
}

function growthContentHash(string $text): string
{
    return hash('sha256', growthNormalizeText($text));
}

/** 63-битный SimHash (старший бит не используется, чтобы влез в знаковый BIGINT). */
function growthSimhash(string $text): int
{
    $tokens = preg_split('/[^\p{L}\p{N}]+/u', growthNormalizeText($text), -1, PREG_SPLIT_NO_EMPTY);
    $v = array_fill(0, 63, 0);
    if (!$tokens) {
        return 0;
    }
    foreach ($tokens as $token) {
        $bin = hash('sha256', $token, true);
        $n = unpack('J', substr($bin, 0, 8))[1];
        for ($i = 0; $i < 63; $i++) {
            $v[$i] += (($n >> $i) & 1) ? 1 : -1;
        }
    }
    $out = 0;
    for ($i = 0; $i < 63; $i++) {
        if ($v[$i] > 0) {
            $out |= (1 << $i);
        }
    }
    return $out;
}

function growthSimhashSimilarity(int $a, int $b): float
{
    $x = $a ^ $b;
    $hamming = 0;
    for ($i = 0; $i < 63; $i++) {
        if (($x >> $i) & 1) {
            $hamming++;
        }
    }
    return 1.0 - ($hamming / 63.0);
}

function growthIsMostlyRussian(string $text): bool
{
    preg_match_all('/\p{L}/u', $text, $letters);
    $n = count($letters[0]);
    if ($n < 12) {
        return false;
    }
    preg_match_all('/\p{Cyrillic}/u', $text, $cyr);
    return count($cyr[0]) / $n >= 0.6;
}

function growthHasEmail(string $text): bool
{
    return (bool)preg_match('/[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/i', $text);
}

function growthHasPhone(string $text): bool
{
    if (!preg_match_all('/\+?\d[\d\-\s()]{8,}\d/u', $text, $m)) {
        return false;
    }
    foreach ($m[0] as $raw) {
        if (strlen(preg_replace('/\D/', '', $raw) ?? '') >= 10) {
            return true;
        }
    }
    return false;
}

function growthHasInsult(string $text): bool
{
    return (bool)preg_match('/(?:^|[^\p{L}])(дурак\w*|идиот\w*|тупиц\w*|дебил\w*|урод\w*)(?:[^\p{L}]|$)/ui', $text);
}

function growthIsAllOfTheAbove(string $text): bool
{
    return (bool)preg_match('/все\s+(?:перечисленн|выше|из\s+перечислен)/ui', $text);
}

function growthQuoteFound(string $quote, string $source): bool
{
    $quote = trim($quote);
    if ($quote === '' || growthNormalizeText($quote) === growthNormalizeText(GROWTH_UNSPECIFIED)) {
        return false;
    }
    return mb_stripos($source, $quote) !== false;
}

/** @param mixed $value */
function growthPayloadStrings($value): string
{
    if (is_string($value) || is_numeric($value)) {
        return (string)$value;
    }
    if (!is_array($value)) {
        return '';
    }
    $parts = [];
    foreach ($value as $k => $v) {
        if ($k === 'evidence' || $k === 'checks') {
            continue;
        }
        $parts[] = growthPayloadStrings($v);
    }
    return trim(implode("\n", array_filter($parts, fn($s) => $s !== '')));
}

/**
 * @param array<string,mixed> $candidate
 * @return array{passed:bool,reason:string,scores:array}
 */
function growthGateResult(bool $passed, string $reason, array $scores = []): array
{
    return ['passed' => $passed, 'reason' => $reason, 'scores' => $scores];
}

/**
 * G1. У каждого фактического поля есть цитата из источника, и она там есть.
 * «в источнике не указано» допустимо вместо факта, которого в тексте нет.
 *
 * @param array<string,string> $fields
 * @param array<string,string> $evidence
 */
function growthGateG1(array $fields, array $evidence, string $sourceText): array
{
    if (trim($sourceText) === '') {
        return growthGateResult(false, 'Нет текста источника или карточки-опоры');
    }
    $missing = [];
    foreach ($fields as $name => $value) {
        $value = trim((string)$value);
        if ($value === '') {
            $missing[] = $name . ': пусто';
            continue;
        }
        if (growthNormalizeText($value) === growthNormalizeText(GROWTH_UNSPECIFIED)) {
            continue;
        }
        $quote = trim((string)($evidence[$name] ?? ''));
        if ($quote === '' || !growthQuoteFound($quote, $sourceText)) {
            $missing[] = $name . ': нет цитаты в источнике';
        }
    }
    if ($missing) {
        return growthGateResult(false, 'Нет опоры на источник: ' . implode('; ', $missing));
    }
    return growthGateResult(true, 'Цитаты найдены в источнике');
}

/**
 * @param list<array{id?:string,text?:string,correct?:bool}> $options
 * @return array{0:int,1:?int} [число верных, индекс первого верного]
 */
function growthCorrectOption(array $options): array
{
    $n = 0;
    $idx = null;
    foreach ($options as $i => $opt) {
        if (!empty($opt['correct'])) {
            $n++;
            if ($idx === null) {
                $idx = (int)$i;
            }
        }
    }
    return [$n, $idx];
}

function growthLengthCue(array $options, int $correctIndex): bool
{
    $lens = [];
    foreach ($options as $i => $opt) {
        $lens[$i] = mb_strlen(trim((string)($opt['text'] ?? '')));
    }
    if (!isset($lens[$correctIndex])) {
        return false;
    }
    $others = $lens;
    unset($others[$correctIndex]);
    if (!$others) {
        return false;
    }
    $correctLen = $lens[$correctIndex];
    $maxOther = max($others);
    return $correctLen >= 40 && $maxOther > 0 && $correctLen > 1.8 * $maxOther;
}

/**
 * G2. Формат, русский язык, лицензия, один верный ответ, 8-граммы для пересказа.
 *
 * @param array<string,mixed> $candidate
 */
function growthGateG2(array $candidate, string $sourceText): array
{
    $target = (string)($candidate['target'] ?? '');
    $payload = $candidate['payload'] ?? [];
    if (!is_array($payload)) {
        return growthGateResult(false, 'payload не объект');
    }
    $usage = (string)($candidate['usage_mode'] ?? 'verbatim');
    $studentText = growthPayloadStrings($payload);
    $problems = [];

    if (!growthIsMostlyRussian($studentText)) {
        $problems[] = 'текст не на русском';
    }
    $license = trim((string)($candidate['license_code'] ?? ''));
    $derivation = (string)($candidate['derivation'] ?? 'original');
    if ($derivation !== 'original' && $license === '') {
        $problems[] = 'нет кода лицензии';
    }
    if ($derivation !== 'original' && trim((string)($candidate['attribution_text'] ?? '')) === '') {
        $problems[] = 'нет строки атрибуции';
    }
    if ($usage === 'link_only') {
        $problems[] = 'режим «только ссылка» нельзя публиковать как текст задания';
    }
    if (array_key_exists('url_ok', $candidate) && $candidate['url_ok'] === false) {
        $problems[] = 'ссылка не отвечает 200';
    }
    $sourceUrl = trim((string)($candidate['source_url'] ?? ''));
    if ($target === 'case' && !preg_match('#^https://#', $sourceUrl)) {
        $problems[] = 'у кейса нет https-ссылки на источник';
    }

    if (in_array($target, ['concept'], true)) {
        foreach (['problem', 'concept', 'example', 'typical_mistake', 'name'] as $key) {
            if (mb_strlen(trim((string)($payload[$key] ?? ''))) < 8) {
                $problems[] = 'короткое поле ' . $key;
            }
        }
    }
    if ($target === 'case') {
        foreach (['context', 'problem', 'method', 'result', 'what_went_wrong'] as $key) {
            if (trim((string)($payload[$key] ?? '')) === '') {
                $problems[] = 'пустое поле ' . $key;
            }
        }
    }
    if ($target === 'rubric') {
        $anchors = $payload['anchors'] ?? [];
        $levels = [];
        foreach ($anchors as $a) {
            $levels[(int)($a['level'] ?? -1)] = true;
        }
        foreach ([0, 1, 2, 3] as $level) {
            if (empty($levels[$level])) {
                $problems[] = 'нет эталона уровня ' . $level;
            }
        }
    }
    if ($target === 'item') {
        $type = (string)($payload['type'] ?? 'quiz');
        $prompt = trim((string)($payload['prompt'] ?? ''));
        if (mb_strlen($prompt) < 12) {
            $problems[] = 'короткая формулировка';
        }
        if (in_array($type, ['quiz', 'recall', 'find_error', 'which_method', 'first_step', 'case_question'], true)) {
            $options = $payload['options'] ?? [];
            if (!is_array($options) || count($options) < 3 || count($options) > 5) {
                $problems[] = 'нужно 3–5 вариантов';
            } else {
                [$nCorrect, $idx] = growthCorrectOption($options);
                if ($nCorrect !== 1) {
                    $problems[] = 'верных ответов ' . $nCorrect . ', нужен ровно один';
                }
                foreach ($options as $opt) {
                    $text = (string)($opt['text'] ?? '');
                    if (growthIsAllOfTheAbove($text)) {
                        $problems[] = 'вариант «всё перечисленное»';
                    }
                }
                if ($nCorrect === 1 && $idx !== null && growthLengthCue($options, $idx)) {
                    $problems[] = 'верный ответ заметно длиннее остальных';
                }
            }
        }
    }

    if ($usage === 'summary_link' && $sourceText !== '') {
        $share = growthNgramOverlap($studentText, $sourceText);
        if ($share > GROWTH_NGRAM_MAX_SHARE) {
            $problems[] = 'пересказ слишком близок к оригиналу (' . round($share, 2) . ')';
        }
    }

    if ($problems) {
        return growthGateResult(false, implode('; ', $problems));
    }
    return growthGateResult(true, 'Формат и лицензия в порядке');
}

/** @param array<string,int|float> $scores */
function growthCriticFails(array $scores): array
{
    $bad = [];
    foreach (GROWTH_CRITIC_KEYS as $key) {
        if (!isset($scores[$key]) || !is_numeric($scores[$key])) {
            $bad[] = $key . ': нет оценки';
            continue;
        }
        $n = (float)$scores[$key];
        if ($n < GROWTH_CRITIC_MIN || $n > 5) {
            $bad[] = $key . '=' . $n;
        }
    }
    return $bad;
}

/** G3. Самопроверка по чек-листу: каждый пункт 1–5, проходной — все не ниже 4. */
function growthGateG3(?array $scores): array
{
    if (!$scores) {
        return growthGateResult(false, 'Нет самопроверки критика');
    }
    $bad = growthCriticFails($scores);
    if ($bad) {
        return growthGateResult(false, 'Чек-лист ниже 4: ' . implode(', ', $bad), $scores);
    }
    return growthGateResult(true, 'Самопроверка пройдена', $scores);
}

/**
 * G4. Вторая модель. Любое несогласие или балл ниже 4 — отказ.
 *
 * @param array{scores?:array,key_agrees?:bool}|null $cross
 */
function growthGateG4(?array $cross): array
{
    if (!$cross || empty($cross['scores']) || !is_array($cross['scores'])) {
        return growthGateResult(false, 'Нет перекрёстной проверки другой моделью');
    }
    $bad = growthCriticFails($cross['scores']);
    if ($bad) {
        return growthGateResult(false, 'Вторая модель: ' . implode(', ', $bad), $cross['scores']);
    }
    if (empty($cross['key_agrees'])) {
        return growthGateResult(false, 'Вторая модель не согласна с ключом или цитатой', $cross['scores']);
    }
    return growthGateResult(true, 'Перекрёстная проверка согласна', $cross['scores']);
}

/**
 * G5. Решаемость вслепую: два ответа совпали с ключом.
 * Для рубрики — не меньше 3 из 4 эталонов точно, остальные с отклонением не больше 1.
 * Вопрос на вспоминание не должен содержать ключ в формулировке.
 *
 * @param array<string,mixed> $candidate
 */
function growthGateG5(array $candidate): array
{
    $target = (string)($candidate['target'] ?? '');
    $payload = is_array($candidate['payload'] ?? null) ? $candidate['payload'] : [];
    if ($target === 'rubric') {
        $grades = $candidate['blind_grades'] ?? null;
        if (!is_array($grades) || count($grades) < 4) {
            return growthGateResult(false, 'Нет слепой оценки четырёх эталонов');
        }
        $exact = 0;
        $off = [];
        foreach (array_slice(array_values($grades), 0, 4) as $i => $grade) {
            $expected = $i;
            $g = (int)$grade;
            if ($g === $expected) {
                $exact++;
            } elseif (abs($g - $expected) > 1) {
                $off[] = 'уровень ' . $expected . ' оценён как ' . $g;
            }
        }
        if ($exact < 3 || $off) {
            return growthGateResult(false, 'Эталоны рубрики не воспроизведены' . ($off ? ': ' . implode(', ', $off) : ''));
        }
        return growthGateResult(true, 'Эталоны рубрики воспроизведены', ['exact' => $exact]);
    }
    if ($target !== 'item') {
        return growthGateResult(true, 'Для карточки решаемость проверяется опорой на источник');
    }
    $type = (string)($payload['type'] ?? 'quiz');
    if ($type === 'explain') {
        return growthGateResult(true, 'Открытый ответ оценивается рубрикой, не ключом квиза');
    }
    $answers = $candidate['blind_answers'] ?? null;
    if (!is_array($answers) || count($answers) < 2) {
        return growthGateResult(false, 'Нет двух слепых ответов');
    }
    [$nCorrect, $idx] = growthCorrectOption($payload['options'] ?? []);
    if ($nCorrect !== 1 || $idx === null) {
        return growthGateResult(false, 'Нельзя проверить решаемость без единственного ключа');
    }
    $key = growthNormalizeText((string)($payload['options'][$idx]['id'] ?? ''));
    $a = growthNormalizeText((string)$answers[0]);
    $b = growthNormalizeText((string)$answers[1]);
    if ($a === '' || $a !== $key || $b !== $key) {
        return growthGateResult(false, 'Слепые ответы не совпали с ключом');
    }
    if ($type === 'recall') {
        $keyText = growthNormalizeText((string)($payload['options'][$idx]['text'] ?? ''));
        $prompt = growthNormalizeText((string)($payload['prompt'] ?? ''));
        if ($keyText !== '' && mb_stripos($prompt, $keyText) !== false) {
            return growthGateResult(false, 'Вопрос на вспоминание содержит ответ в формулировке');
        }
    }
    return growthGateResult(true, 'Оба слепых ответа совпали с ключом');
}

/**
 * G6. Тот же хеш или SimHash ≥ 0.9 — дубль.
 *
 * @param list<array{hash?:string,simhash?:int,text?:string}> $existing
 */
function growthGateG6(string $text, array $existing): array
{
    $hash = growthContentHash($text);
    $sim = growthSimhash($text);
    foreach ($existing as $row) {
        if (!empty($row['hash']) && hash_equals((string)$row['hash'], $hash)) {
            return growthGateResult(false, 'Точный дубль', ['hash' => $hash]);
        }
        if (isset($row['simhash']) && growthSimhashSimilarity($sim, (int)$row['simhash']) >= GROWTH_SIMHASH_DUP) {
            return growthGateResult(false, 'Почти дубль (SimHash)', ['simhash' => $sim]);
        }
    }
    return growthGateResult(true, 'Дубля нет', ['hash' => $hash, 'simhash' => $sim]);
}

/** G7. Почта, телефон, оскорбления. Публичные компании в кейсе не запрещены. */
function growthGateG7(string $text): array
{
    $problems = [];
    if (growthHasEmail($text)) {
        $problems[] = 'похоже на адрес почты';
    }
    if (growthHasPhone($text)) {
        $problems[] = 'похоже на телефон';
    }
    if (growthHasInsult($text)) {
        $problems[] = 'оскорбительная формулировка';
    }
    if ($problems) {
        return growthGateResult(false, implode('; ', $problems));
    }
    return growthGateResult(true, 'Персональных данных и оскорблений нет');
}

/**
 * Полный прогон G1–G7. Кандидат публикуется только если прошли все ворота.
 *
 * @param array<string,mixed> $candidate
 * @return array{passed:bool,checks:list<array{gate:string,passed:bool,reason:string,scores:array}>,quality_score:float}
 */
function growthQualityEvaluate(array $candidate, string $sourceText, array $existing = []): array
{
    $payload = is_array($candidate['payload'] ?? null) ? $candidate['payload'] : [];
    $evidence = is_array($candidate['evidence'] ?? null) ? $candidate['evidence'] : [];
    $fields = growthFactualFields($candidate);
    $text = growthPayloadStrings($payload);

    $gates = [
        'G1' => growthGateG1($fields, $evidence, $sourceText),
        'G2' => growthGateG2($candidate, $sourceText),
        'G3' => growthGateG3(isset($candidate['critic']) && is_array($candidate['critic']) ? $candidate['critic'] : null),
        'G4' => growthGateG4(isset($candidate['cross']) && is_array($candidate['cross']) ? $candidate['cross'] : null),
        'G5' => growthGateG5($candidate),
        'G6' => growthGateG6($text, $existing),
        'G7' => growthGateG7($text),
    ];
    $checks = [];
    $passedN = 0;
    foreach ($gates as $gate => $result) {
        $checks[] = [
            'gate'    => $gate,
            'passed'  => $result['passed'],
            'reason'  => $result['reason'],
            'scores'  => $result['scores'],
        ];
        if ($result['passed']) {
            $passedN++;
        }
    }
    $ok = $passedN === count($gates);
    return [
        'passed'        => $ok,
        'checks'        => $checks,
        'quality_score' => $passedN / count($gates),
    ];
}

/** @param array<string,mixed> $candidate @return array<string,string> */
function growthFactualFields(array $candidate): array
{
    $payload = is_array($candidate['payload'] ?? null) ? $candidate['payload'] : [];
    $target = (string)($candidate['target'] ?? '');
    if ($target === 'concept') {
        return [
            'problem' => (string)($payload['problem'] ?? ''),
            'concept' => (string)($payload['concept'] ?? ''),
            'example' => (string)($payload['example'] ?? ''),
            'typical_mistake' => (string)($payload['typical_mistake'] ?? ''),
        ];
    }
    if ($target === 'case') {
        return [
            'context' => (string)($payload['context'] ?? ''),
            'problem' => (string)($payload['problem'] ?? ''),
            'method' => (string)($payload['method'] ?? ''),
            'result' => (string)($payload['result'] ?? ''),
            'what_went_wrong' => (string)($payload['what_went_wrong'] ?? ''),
        ];
    }
    if ($target === 'item') {
        $fields = ['prompt' => (string)($payload['prompt'] ?? '')];
        foreach ($payload['options'] ?? [] as $opt) {
            if (!empty($opt['correct'])) {
                $fields['key'] = (string)($opt['text'] ?? '');
                break;
            }
        }
        return $fields;
    }
    if ($target === 'rubric') {
        return ['title' => (string)($payload['title'] ?? '')];
    }
    return [];
}

function growthQualityFailedReason(array $evaluation): string
{
    foreach ($evaluation['checks'] as $check) {
        if (!$check['passed']) {
            return $check['gate'] . ': ' . $check['reason'];
        }
    }
    return '';
}

/** Повторная генерация имеет смысл, если провален только G3. */
function growthQualityOnlyG3Failed(array $evaluation): bool
{
    $failed = [];
    foreach ($evaluation['checks'] as $check) {
        if (!$check['passed']) {
            $failed[] = $check['gate'];
        }
    }
    return $failed === ['G3'];
}
