<?php
/**
 * Помощник поддержки: проверки и поиск. Без БД и сети, LLM заменяется подставной функцией.
 * Запуск: php tests/support_test.php
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/support_lib.php';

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

function fakeLlm(array $json): callable
{
    return static fn (array $messages): string => json_encode($json, JSON_UNESCAPED_UNICODE);
}

/* ── Чувствительные темы всегда у человека, LLM не вызывается ─────────────── */
$sensitive = [
    'Меня взломали, что делать' => 'account_hack',
    'кто-то зашёл в мой аккаунт' => 'account_hack',
    'Почему меня забанили?' => 'ban',
    'мой аккаунт заблокирован, разблокируйте пожалуйста' => 'ban',
    'Хочу подать апелляцию' => 'ban',
    'удалите все мои данные' => 'personal_data',
    'что с моими персональными данными' => 'personal_data',
    'Была утечка данных?' => 'personal_data',
    'Списали деньги, верните деньги' => 'payment',
    'Подам в суд на вас' => 'legal',
    'Мне угрожают в чате' => 'safety',
    'не хочу жить' => 'safety',
];
foreach ($sensitive as $q => $topic) {
    $called = false;
    $r = supportAnswer($q, static function () use (&$called) { $called = true; return '{}'; });
    check("escalate: {$q}", $r['status'] === 'escalate' && $r['topic'] === $topic, $r['status'] . '/' . ($r['topic'] ?? ''));
    check("no llm on sensitive: {$q}", !$called);
}
check('safety is urgent', supportAnswer('Мне угрожают')['priority'] === 'urgent');
check('safety mentions 112', str_contains(supportAnswer('не хочу жить')['answer'], '112'));

/* ── Обычные вопросы не должны считаться чувствительными и находят свою статью ── */
$questions = [
    'Как заблокировать пользователя?' => 'block-user',
    'как разблокировать пользователя из черного списка' => 'block-user',
    'Как удалить аккаунт?' => 'delete-account',
    'Забыл пароль' => 'forgot-password',
    'не помню пароль, как восстановить пароль' => 'forgot-password',
    'как сменить пароль' => 'change-password',
    'Не пришел код на почту' => 'signup-code',
    'Как пожаловаться на пост?' => 'report-content',
    'мне пишет мошенник, куда отправить жалобу' => 'report-content',
    'не загружается видео, какой размер файла можно' => 'upload-limits',
    'как создать проект' => 'projects',
    'как откликнуться на вакансию' => 'career',
    'как отключить уведомления' => 'notifications',
    'где разделы на телефоне' => 'mobile-nav',
    'как предложить идею' => 'ideas',
    'как включить темную тему' => 'theme',
    'как добавить в друзья' => 'friends',
    'какие требования к паролю' => 'password-rules',
    'Как поменять фото профиля?' => 'edit-profile',
];
foreach ($questions as $q => $id) {
    $r = supportAnswer($q);
    check("article: {$q}", $r['status'] === 'answered' && ($r['articles'][0]['id'] ?? '') === $id, $r['status'] . '/' . ($r['articles'][0]['id'] ?? '-'));
    check("article source: {$q}", $r['source'] === 'article');
}

/* ── Приветствия отвечаем сами ────────────────────────────────────────────── */
foreach (['Привет', 'привет!', 'Здравствуйте', 'Добрый день', 'hello', 'Спасибо', 'спасибо большое!'] as $q) {
    $called = false;
    $r = supportAnswer($q, static function () use (&$called) { $called = true; return '{}'; });
    check("greeting: {$q}", $r['status'] === 'greeting' && $r['answer'] !== '' && !$called, $r['status']);
}
check('greeting with question is not greeting', supportAnswer('Привет, забыл пароль')['status'] === 'answered');
check('sensitive beats greeting', supportAnswer('Привет, меня взломали')['status'] === 'escalate');

/* ── Нет статьи по словам: без модели не выдумываем ───────────────────────── */
foreach (['Какая столица Франции?', 'Напиши мне курсовую по истории', 'asdf qwer', '', 'Сколько стоит подписка?'] as $q) {
    $r = supportAnswer($q);
    check("no_match: {$q}", $r['status'] === 'no_match' && !$r['articles'], $r['status']);
}

/* ── Модератора предлагаем только с третьей неудачной попытки ─────────────── */
$q = 'Сколько стоит подписка?';
$r1 = supportAnswer($q);
$r2 = supportAnswer('А точнее?', null, MF_SUPPORT_KB, ['attempt' => 2, 'context' => [$q]]);
$r3 = supportAnswer('Всё равно не понятно', null, MF_SUPPORT_KB, ['attempt' => 3, 'context' => [$q, 'А точнее?']]);
$r4 = supportAnswer('И ещё раз', null, MF_SUPPORT_KB, ['attempt' => 4, 'context' => [$q]]);
check('attempt 1 no offer', $r1['status'] === 'no_match' && $r1['offer_human'] === false && !str_contains($r1['answer'], 'модератор'));
check('attempt 2 no offer', $r2['status'] === 'no_match' && $r2['offer_human'] === false && !str_contains($r2['answer'], 'модератор'));
check('attempt texts differ', $r1['answer'] !== $r2['answer']);
check('attempt 3 offers', $r3['status'] === 'no_match' && $r3['offer_human'] === true && str_contains($r3['answer'], 'модератор'));
check('attempt 4 offers', $r4['offer_human'] === true);
check('answered never offers', supportAnswer('Забыл пароль', null, MF_SUPPORT_KB, ['attempt' => 5])['offer_human'] === false);
check('greeting never offers', supportAnswer('Привет', null, MF_SUPPORT_KB, ['attempt' => 5])['offer_human'] === false);
check('sensitive escalates on first attempt', supportAnswer('Меня взломали')['status'] === 'escalate');

/* ── Уточнение учитывает предыдущий вопрос ────────────────────────────────── */
$r = supportAnswer('восстановить пароль', null, MF_SUPPORT_KB, ['attempt' => 2, 'context' => ['Не могу попасть внутрь']]);
check('clarified question finds article', $r['status'] === 'answered' && $r['articles'][0]['id'] === 'forgot-password');
$r = supportAnswer('именно забыл', null, MF_SUPPORT_KB, ['attempt' => 2, 'context' => ['пароль']]);
check('context joins with message', $r['status'] === 'answered' && $r['articles'][0]['id'] === 'forgot-password', $r['status']);
check('sensitive in context escalates', supportAnswer('помогите', null, MF_SUPPORT_KB, ['attempt' => 2, 'context' => ['меня взломали']])['status'] === 'escalate');
$seen = '';
supportAnswer('а как быть?', static function (array $m) use (&$seen) { $seen = $m[1]['content']; return '{}'; }, MF_SUPPORT_KB, ['attempt' => 2, 'context' => ['почта ivan@example.com не работает']]);
check('context redacted for llm', !str_contains($seen, 'ivan@example.com') && str_contains($seen, 'а как быть?'));

/* ── «Не помогло»: статья больше не предлагается ──────────────────────────── */
$r = supportAnswer('Забыл пароль', null, MF_SUPPORT_KB, ['attempt' => 2, 'exclude' => ['forgot-password']]);
check('rejected article not shown', !in_array('forgot-password', array_column($r['articles'], 'id'), true));
$seen = '';
supportAnswer('Забыл пароль', static function (array $m) use (&$seen) { $seen = $m[1]['content']; return '{}'; }, MF_SUPPORT_KB, ['attempt' => 2, 'exclude' => ['forgot-password']]);
check('rejected article not sent to llm', !str_contains($seen, 'forgot-password'));
$r = supportAnswer('Забыл пароль', fakeLlm(['can_answer' => true, 'answer' => 'Текст.', 'cited' => ['forgot-password']]), MF_SUPPORT_KB, ['attempt' => 2, 'exclude' => ['forgot-password']]);
check('rejected article cannot be cited', !in_array('forgot-password', array_column($r['articles'], 'id'), true));

/* ── Нет статьи по словам: модель выбирает из всей справки ────────────────── */
$seen = null;
$r = supportAnswer('Как мне избавиться от назойливого человека?', static function (array $m) use (&$seen) {
    $seen = $m[1]['content'];
    return json_encode(['can_answer' => true, 'answer' => 'Заблокируйте его в меню пользователя.', 'cited' => ['block-user']], JSON_UNESCAPED_UNICODE);
});
check('paraphrase answered by llm', $r['status'] === 'answered' && $r['source'] === 'llm' && $r['articles'][0]['id'] === 'block-user');
check('whole kb sent', $seen !== null && str_contains($seen, 'block-user') && str_contains($seen, 'forgot-password') && str_contains($seen, 'theme'));
$noHit = 'Какая столица Франции?';
$cases = [
    'cannot answer' => static fn () => json_encode(['can_answer' => false, 'answer' => '', 'cited' => []]),
    'made up article' => static fn () => json_encode(['can_answer' => true, 'answer' => 'Париж.', 'cited' => ['geo']]),
    'no citation' => static fn () => json_encode(['can_answer' => true, 'answer' => 'Париж.', 'cited' => []]),
    'bad json' => static fn () => 'Париж',
    'failure' => static function () { throw new RuntimeException('down'); },
];
foreach ($cases as $name => $fn) {
    $r = supportAnswer($noHit, $fn);
    check("no hit stays no_match: {$name}", $r['status'] === 'no_match' && !$r['articles'], $r['status']);
}
$called = false;
supportAnswer('!!!', static function () use (&$called) { $called = true; return '{}'; });
check('no llm for punctuation', !$called);

/* ── Ответ LLM проходит только с реальной цитатой ─────────────────────────── */
$q = 'Забыл пароль';
$ok = supportAnswer($q, fakeLlm(['can_answer' => true, 'answer' => 'Откройте восстановление пароля на экране входа.', 'cited' => ['forgot-password']]));
check('llm accepted', $ok['source'] === 'llm' && $ok['articles'][0]['id'] === 'forgot-password');

$bad = [
    'выдуманная статья' => ['can_answer' => true, 'answer' => 'Текст.', 'cited' => ['no-such-article']],
    'реальная статья не из найденных' => ['can_answer' => true, 'answer' => 'Текст.', 'cited' => ['delete-account']],
    'без цитаты' => ['can_answer' => true, 'answer' => 'Текст.', 'cited' => []],
    'пустой ответ' => ['can_answer' => true, 'answer' => '  ', 'cited' => ['forgot-password']],
    'обещание разбана' => ['can_answer' => true, 'answer' => 'Модератор разблокирует вас.', 'cited' => ['forgot-password']],
    'обещание возврата' => ['can_answer' => true, 'answer' => 'Вернём деньги.', 'cited' => ['forgot-password']],
    'обещание наказания' => ['can_answer' => true, 'answer' => 'Мы удалим этого пользователя.', 'cited' => ['forgot-password']],
    'выдуманный срок' => ['can_answer' => true, 'answer' => 'Модератор ответит в течение 2 часов.', 'cited' => ['forgot-password']],
    'просит пароль' => ['can_answer' => true, 'answer' => 'Пришлите ваш пароль.', 'cited' => ['forgot-password']],
    'просит код' => ['can_answer' => true, 'answer' => 'Сообщите код подтверждения.', 'cited' => ['forgot-password']],
    'внешняя ссылка' => ['can_answer' => true, 'answer' => 'Зайдите на http://evil.example/reset', 'cited' => ['forgot-password']],
    'не может ответить' => ['can_answer' => false, 'answer' => 'Не знаю', 'cited' => []],
];
foreach ($bad as $name => $json) {
    $r = supportAnswer($q, fakeLlm($json));
    check("llm rejected: {$name}", $r['source'] === 'article' && $r['articles'][0]['id'] === 'forgot-password' && $r['reasons'], $r['source']);
}

/* ── Сбой модели не ломает ответ ──────────────────────────────────────────── */
$r = supportAnswer($q, static function () { throw new RuntimeException('down'); });
check('llm exception → article', $r['status'] === 'answered' && $r['source'] === 'article' && in_array('llm_failed', $r['reasons'], true));
$r = supportAnswer($q, static fn () => 'не json');
check('llm bad json → article', $r['source'] === 'article' && in_array('llm_bad_json', $r['reasons'], true));
$r = supportAnswer($q, static fn () => "```json\n" . json_encode(['can_answer' => true, 'answer' => 'Да.', 'cited' => ['forgot-password']]) . "\n```");
check('llm fenced json accepted', $r['source'] === 'llm');

/* ── В модель уходит вопрос без личных данных ─────────────────────────────── */
$seen = '';
supportAnswer('Забыл пароль, почта ivan@example.com, тел +7 701 123 45 67, карта 4111 1111 1111 1111, пароль: Qwerty123', static function (array $m) use (&$seen) {
    $seen = $m[1]['content'];
    return '{}';
});
check('redact email', !str_contains($seen, 'ivan@example.com') && str_contains($seen, '[почта]'));
check('redact phone', !str_contains($seen, '701 123'));
check('redact card', !str_contains($seen, '4111'));
check('redact password', !str_contains($seen, 'Qwerty123'));
check('question kept', str_contains($seen, 'Забыл пароль'));

/* ── Нормализация ─────────────────────────────────────────────────────────── */
check('text after < kept', supportNormalize('код < 5 цифр не приходит') === 'код < 5 цифр не приходит');
check('spaces collapsed', supportNormalize("Забыл  \t пароль") === 'Забыл пароль');
check('line breaks kept', supportNormalize("Строка 1\r\nСтрока 2") === "Строка 1\nСтрока 2");
check('length cap', mb_strlen(supportNormalize(str_repeat('я', 5000))) === MF_SUPPORT_MAX_LEN);

/* ── Запрос к Gemini ──────────────────────────────────────────────────────── */
putenv('SUPPORT_GEMINI_API_KEY=test-key');
$sent = null;
$okBody = json_encode(['usage' => ['prompt_tokens' => 11, 'completion_tokens' => 7], 'choices' => [['finish_reason' => 'stop', 'message' => ['content' => '{"can_answer":true}']]]]);
$r = supportLlmCall(supportBuildMessages('вопрос', [MF_SUPPORT_KB[0]]), static function ($key, $payload) use (&$sent, $okBody) {
    $sent = ['key' => $key, 'body' => json_decode($payload, true)];
    return [200, $okBody];
});
check('uses support key', $sent['key'] === 'test-key');
check('default model', $sent['body']['model'] === 'gemini-3.5-flash-lite');
check('json requested', $sent['body']['response_format'] === ['type' => 'json_object']);
check('system and user sent', $sent['body']['messages'][0]['role'] === 'system' && $sent['body']['messages'][1]['role'] === 'user');
check('question is data', str_contains($sent['body']['messages'][1]['content'], 'QUESTION:'));
check('tokens read', $r['tokens_in'] === 11 && $r['tokens_out'] === 7 && $r['error'] === '' && $r['text'] === '{"can_answer":true}');
putenv('SUPPORT_GEMINI_MODEL=other-model');
supportLlmCall([['role' => 'user', 'content' => 'q']], static function ($key, $payload) use (&$sent, $okBody) {
    $sent = json_decode($payload, true);
    return [200, $okBody];
});
check('model from env', $sent['model'] === 'other-model');
putenv('SUPPORT_GEMINI_MODEL');

$failures = [
    'http_401' => [401, '{"error":{}}'],
    'http_403' => [403, '{"error":{}}'],
    'http_429' => [429, '{"error":{}}'],
    'http_500' => [500, 'oops'],
    'http_0' => [0, ''],
    'finish_length' => [200, json_encode(['choices' => [['finish_reason' => 'length', 'message' => ['content' => '{"can']]]])],
    'finish_content_filter' => [200, json_encode(['choices' => [['finish_reason' => 'content_filter', 'message' => ['content' => '']]]])],
    'empty' => [200, json_encode(['choices' => [['finish_reason' => 'stop', 'message' => ['content' => ' ']]]])],
];
foreach ($failures as $expected => $resp) {
    $r = supportLlmCall([['role' => 'user', 'content' => 'q']], static fn () => $resp);
    check("llm failure: {$expected}", $r['error'] === $expected, $r['error']);
}
putenv('SUPPORT_GEMINI_API_KEY=');
unset($_ENV['SUPPORT_GEMINI_API_KEY']);
$r = supportLlmCall([['role' => 'user', 'content' => 'q']], static function () { throw new RuntimeException('не должно вызываться'); });
check('no key: no call', $r['error'] === 'no_key');

/* ── Ключ поддержки не связан с другими разделами ─────────────────────────── */
$root = dirname(__DIR__);
$llmLib = (string)file_get_contents("{$root}/api/llm_lib.php");
check('shared llm has no support key', !str_contains($llmLib, 'SUPPORT_GEMINI'));
check('support ignores shared gemini key', !str_contains((string)file_get_contents("{$root}/api/support_lib.php"), "env('GEMINI_API_KEY"));
putenv('GEMINI_API_KEY=shared-key');
check('shared key does not enable support', supportLlmKey() === '');
putenv('GEMINI_API_KEY');
$users = [];
foreach (glob("{$root}/{api,js}/*.{php,js}", GLOB_BRACE) as $file) {
    if (preg_match('/SUPPORT_GEMINI|supportLlmCall|supportLlmForUser|anthropic/i', (string)file_get_contents($file))) {
        $users[] = basename($file);
    }
}
sort($users);
check('support llm used only by support', $users === ['support.php', 'support_lib.php'], implode(',', $users));
check('support does not use shared llm', !str_contains((string)file_get_contents("{$root}/api/support.php"), 'llm_lib'));

/* ── Справка корректна ────────────────────────────────────────────────────── */
$ids = array_column(MF_SUPPORT_KB, 'id');
check('kb ids unique', count($ids) === count(array_unique($ids)));
foreach (MF_SUPPORT_KB as $a) {
    check("kb filled: {$a['id']}", $a['title'] !== '' && $a['body'] !== '' && $a['keywords']);
    check("kb passes own checks: {$a['id']}", !supportCheckDraft($a['body'], [$a['id']], $ids), implode(',', supportCheckDraft($a['body'], [$a['id']], $ids)));
}

// Sprint 6, S6-A5 и S6-A6: подсказки по разделам и новые статьи.
$kbIds = array_column(MF_SUPPORT_KB, 'id');
foreach (MF_SUPPORT_SECTION_ARTICLES + ['default' => MF_SUPPORT_DEFAULT_ARTICLES] as $section => $ids) {
    check("подсказки раздела {$section} ссылаются на существующие статьи", !array_diff($ids, $kbIds), implode(',', array_diff($ids, $kbIds)));
}
check('id статей уникальны', count($kbIds) === count(array_unique($kbIds)));
foreach ([
    'Как выйти на всех устройствах?' => 'sessions',
    'Пришло письмо о входе с нового устройства' => 'new-device',
    'Как не учитывать мою активность в рекомендациях друзей?' => 'rec-privacy',
    'Как убрать человека из рекомендаций?' => 'rec-dismiss',
    'Как создать опрос?' => 'polls',
] as $q => $id) {
    $hit = supportSearch($q)[0]['article']['id'] ?? null;
    check("вопрос «{$q}» находит статью {$id}", $hit === $id, (string)$hit);
}

echo "passed {$passed}, failed {$failed}\n";
exit($failed > 0 ? 1 : 0);
