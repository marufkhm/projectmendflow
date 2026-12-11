# Индивидуальный отчёт по финальному спринту

**Название проекта:** Mendflow
**ФИО:** Нургали Аделя
**Группа:** ИИВЭ
**Роль / зона ответственности:** UI/UX: дизайн-система, экраны и их состояния, мобильная версия; в спринте 7 — QR-код для отметки на мероприятиях (S7-D1) и преобразование голосовых сообщений в текст (S7-D2)
**Репозиторий проекта:** https://github.com/marufkhm/projectmendflow

---

## 1. Общая характеристика проекта

Раздел 1 — общий для команды: см. [common-section.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint7/common-section.md). Схема архитектуры: [docs/sprint7/architecture.svg](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint7/architecture.svg).

---

## 2. Индивидуальный вклад и реализованные результаты

Каждая моя функция в спринтах 6 и 7 сделана целиком: таблица в базе, API, экран и тест. Это требование плана спринта 6 ([docs/sprint-6-plan.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint-6-plan.md)), где за мной закреплены свои файлы.

### 2.0. UI/UX: дизайн-система и экраны

Дизайн-система, все экраны с их состояниями (загрузка, пусто, ошибка, нет прав) и известные проблемы интерфейса описаны в [отчёте по ролям](https://github.com/marufkhm/projectmendflow/blob/main/docs/role-reports/adelya.md).

### 2.1. S7-D1. Отметка на мероприятии по QR-коду

**Что реализовано.** На странице офлайн-мероприятия организатор нажимает «QR для входа». На весь экран открывается QR-код, рядом счётчик «Пришли N из M записавшихся» и список отметившихся со временем. Гость наводит камеру телефона на код, открывается сайт, отметка проходит сама, и показывается плашка «✓ Вы отметились на месте». Если гость не вошёл в аккаунт, отметка выполнится после входа. В отзывах о мероприятии появилась метка «был на месте».

**Назначение.** Раньше кнопка «Участвую» означала только намерение. Организатор не знал, кто пришёл на самом деле, а отзыв мог оставить человек, которого не было на месте. Теперь явка подтверждается физическим присутствием у экрана организатора.

**Интеграция.**
- Сервер: логика в отдельной библиотеке [api/event_checkin_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/event_checkin_lib.php). В общий файл [api/events.php](https://github.com/marufkhm/projectmendflow/blob/main/api/events.php) добавлены только три действия: `checkin_qr` (QR для организатора), `attendance` (явка) и `checkin` (отметка гостя), а в ответ `detail` — поля `checked_in_count`, `my_checked_in`, `is_owner` и метка `attended` у отзывов.
- База: две таблицы в [sql/46_event_checkins.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/46_event_checkins.sql): `event_checkin_keys` (секрет мероприятия) и `event_checkins` (кто и когда отметился, первичный ключ `(event_id, user_id)`).
- Клиент: [js/event-checkin.js](https://github.com/marufkhm/projectmendflow/blob/main/js/event-checkin.js) рисует QR, обновляет его и список, обрабатывает ссылку `?checkin=ID.TOKEN`. В [js/app.js](https://github.com/marufkhm/projectmendflow/blob/main/js/app.js) — две строки подключения. Стили в `css/events-view.css`.
- Сторонний компонент: библиотека qrcode-generator 1.4.4 (MIT), подключена в `index.html` и раскрыта в [README.md](https://github.com/marufkhm/projectmendflow/blob/main/README.md).

### 2.2. S7-D2. Голосовые сообщения в чате с расшифровкой

**Что реализовано.** В форме чата появилась кнопка микрофона. Первое нажатие начинает запись (виден таймер и «Отмена»), второе отправляет. Максимум 2 минуты и 2 МБ. В переписке голосовое показано плеером с полосой прогресса и длительностью, в списке диалогов и в push виден текст «🎤 Голосовое сообщение». Кнопка «Текст» расшифровывает запись через Google Gemini. Расшифровка сохраняется, её видят оба собеседника, повторного вызова модели нет.

**Назначение.** Быстро ответить, когда неудобно печатать, и при этом дать собеседнику прочитать сообщение текстом, если слушать неудобно.

**Интеграция.**
- Сервер: [api/voice_notes_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/voice_notes_lib.php) (проверка, хранение, расшифровка) и точка входа [api/voice_notes.php](https://github.com/marufkhm/projectmendflow/blob/main/api/voice_notes.php) (`send`, `transcribe`, `GET ?id=`). В [api/messages.php](https://github.com/marufkhm/projectmendflow/blob/main/api/messages.php) история переписки дополняется полем `voice` через `mfVoiceForMessages()`.
- База: [sql/47_voice_notes.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/47_voice_notes.sql), таблицы `voice_notes` и `voice_transcribe_calls`.
- Клиент: [js/voice-notes.js](https://github.com/marufkhm/projectmendflow/blob/main/js/voice-notes.js) (запись через MediaRecorder, плеер, кнопка «Текст»), в `js/chat.js` — отрисовка голосового и блокировка кнопки, стили в `css/chat.css`.
- Сервер nginx: инструкция [deploy/nginx-private-voice.conf](https://github.com/marufkhm/projectmendflow/blob/main/deploy/nginx-private-voice.conf).
- Внешний сервис: Google Gemini API, ключ `VOICE_GEMINI_API_KEY` (в `.env.example` без значения).

### 2.3. Спринт 6: интерфейс и вовлечение (S6-D1…D7)

Опросы в ленте, быстрые действия по ⌘K, карточка профиля при наведении, режим «Фокус», единые размеры и проверка мобильной версии. Таблица задач с файлами — в приложении А. Дополнительные задачи S6-D8…D11 не сделаны и в результаты не включены.

---

## 3. Техническая реализация и обоснование решений

### 3.1. QR-код: окно отметки и срок жизни кода

**Почему так.** Самый простой вариант — постоянная ссылка на мероприятие. Но её можно переслать в чат, и «отметятся» люди, которых нет в зале. Поэтому код в QR меняется каждые 30 секунд и вычисляется на сервере из секрета мероприятия. Это та же идея, что у одноразовых кодов TOTP: сервер не хранит выданные коды, он пересчитывает их по времени.

**Как реализовано.** Секрет (32 случайных байта) создаётся при первом показе QR функцией `mfCheckinSecret()` и наружу не отдаётся. Токен — первые 16 hex-символов HMAC-SHA256 от `event_id:номер_окна`:

```php
// api/event_checkin_lib.php (L62–79)
function mfCheckinToken(string $secret, int $eventId, int $window): string
{
    return substr(hash_hmac('sha256', $eventId . ':' . $window, $secret), 0, 16);
}

function mfCheckinTokenValid(string $secret, int $eventId, string $token, int $now): bool
{
    if (!preg_match('/^[0-9a-f]{16}$/', $token)) {
        return false;
    }
    $w = mfCheckinWindow($now);
    foreach ([$w, $w - 1] as $window) {
        if (hash_equals(mfCheckinToken($secret, $eventId, $window), $token)) {
            return true;
        }
    }
    return false;
}
```
[Открыть в репозитории](https://github.com/marufkhm/projectmendflow/blob/main/api/event_checkin_lib.php#L62-L79)

**Срок жизни кода: 30–60 секунд.** Окно — 30 секунд (`MF_CHECKIN_WINDOW_S`). Принимаются текущее и предыдущее окно: если гость отсканировал код в последнюю секунду окна, у него ещё есть 30 секунд, чтобы сайт открылся. Значит, любой код работает от 30 до 60 секунд, а снимок экрана, пересланный в чат, быстро перестаёт работать. Сравнение идёт через `hash_equals`, чтобы время сравнения не выдавало совпавшие символы. Клиент перерисовывает QR по полю `expires_in` из ответа (`refreshQr()` в `js/event-checkin.js`).

**Окно отметки: от «начало − 2 ч» до «конец + 2 ч».** Его считает `mfCheckinPeriod()`. Если конец мероприятия не указан, длительность считается 4 часа (`MF_CHECKIN_DEFAULT_LENGTH_S = 14400`). Два часа до начала нужны для регистрации у входа, два часа после конца — для тех, кто пришёл поздно или забыл отметиться.

```php
// api/event_checkin_lib.php (L86–94)
function mfCheckinPeriod(array $event): array
{
    $start = strtotime((string)$event['start_datetime']);
    $end = !empty($event['end_datetime']) ? strtotime((string)$event['end_datetime']) : false;
    if ($end === false || $end < $start) {
        $end = $start + MF_CHECKIN_DEFAULT_LENGTH_S;
    }
    return [$start - MF_CHECKIN_OPEN_BEFORE_S, $end + MF_CHECKIN_CLOSE_AFTER_S];
}
```

**Места и гонка.** Если гость не записывался, `mfCheckinRegister()` записывает его в «Участвую», пока есть места. Внутри транзакции строка мероприятия блокируется `SELECT … FOR UPDATE`, поэтому два последних места не займут трое одновременно. Если мест нет, отметиться может только записавшийся (ответ 409). Повторная отметка не дублируется: первичный ключ `(event_id, user_id)` и `INSERT IGNORE`.

**Права.** QR и явку получает только создатель события, остальным — 403. Отметка ограничена 20 попытками в минуту (`checkRateLimit('event_checkin', 20, 60)` в `api/events.php`). QR есть только у офлайн-мероприятий в статусе `active`.

Пример запроса и ответа отметки — в приложении Б.1.

**Ограничения.** Если гость сначала долго входит в аккаунт, код успевает устареть, и нужно отсканировать ещё раз. Это сознательный компромисс в пользу защиты от пересылки.

### 3.2. Голосовые: почему расшифровка только по кнопке

**Почему так.** Расшифровка отправляет аудио во внешний сервис Google. Голосовое в личной переписке — приватные данные. Если расшифровывать автоматически, каждая запись уходила бы третьей стороне без действия человека. Поэтому аудио уходит в Gemini **только по нажатию «Текст»**, и подсказка на кнопке говорит это прямо: «Расшифровать. Запись будет отправлена в Google Gemini». Второе соображение — стоимость: модель вызывается только тогда, когда текст нужен.

**Как реализовано.** `mfVoiceTranscribe()` в [api/voice_notes_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/voice_notes_lib.php#L277-L320):

```php
// api/voice_notes_lib.php (L279–294)
$v = mfVoiceForUser($pdo, $voiceId, $userId);
if (!$v) {
    return ['error' => 'Голосовое сообщение не найдено', 'code' => 404];
}
if (in_array($v['transcript_status'], ['done', 'empty'], true)) {
    return ['voice' => mfVoicePublic($v)];
}
$key = mfVoiceKey();
if ($key === '') {
    return ['error' => 'Расшифровка не настроена на сервере', 'code' => 503];
}
$st = $pdo->prepare('SELECT COUNT(*) FROM voice_transcribe_calls WHERE created_at >= ?');
$st->execute([gmdate('Y-m-d 00:00:00')]);
if ((int)$st->fetchColumn() >= mfVoiceDailyLimit()) {
    return ['error' => 'Дневной лимит расшифровок исчерпан, попробуйте завтра', 'code' => 429];
}
```

Порядок проверок важен: сначала права (посторонний получает 404, а не «нет ключа»), затем сохранённый результат (повторный вызов модели не нужен), затем ключ и дневной лимит на весь сайт (по умолчанию 300). Запрос к Gemini — `generateContent` с аудио в `inline_data` и `temperature: 0` (`mfVoiceRequestBody()`). Ответ разбирает `mfVoiceParseResponse()`: если модель остановилась не по `STOP` (например, по безопасности), это ошибка, а не пустой текст. Если речи нет, статус `empty` и сообщение «Речь не распознана». В журнал `voice_transcribe_calls` пишутся только модель, код ответа, ошибка и задержка, без текста и аудио. Для тестов транспорт подменяется параметром `$transport`.

### 3.3. Где лежит аудио и почему nginx его не отдаёт

Файл лежит в `uploads/.voice/` под случайным 128-битным именем, которое API наружу не отдаёт. nginx не читает `.htaccess`, поэтому каталог перенесён в скрытый путь, на который у nginx действует общий запрет (коммит `e7ab185`); снаружи `/uploads/.voice/` отвечает 404. Файл отдаёт только PHP после проверки, что запрашивает отправитель или получатель (`mfVoiceForUser()`), формат проверяется по сигнатуре (`mfVoiceSniff()`). Подробно — в приложении Б.2.

---

## 4. Подтверждение выполненной работы

Все коммиты в текущей истории сделаны с аккаунта тимлида `marvinkhm` и помечены «зона Адели» — по решению команды при выкладке (это записано в [docs/status.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/status.md)). Основное подтверждение — файлы и тесты.

| Компонент / результат | Подтверждение |
|---|---|
| QR-отметка: токен, окно, отметка, явка | [api/event_checkin_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/event_checkin_lib.php), действия в [api/events.php](https://github.com/marufkhm/projectmendflow/blob/main/api/events.php); коммит `cf3b1ab` в текущей истории, помечен «зона Адели» |
| Экран QR, ссылка `?checkin=` | [js/event-checkin.js](https://github.com/marufkhm/projectmendflow/blob/main/js/event-checkin.js) |
| Таблицы отметок | [sql/46_event_checkins.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/46_event_checkins.sql) |
| Тест QR-отметки, 29 проверок | [tests/event_checkin_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/event_checkin_test.php) |
| Голосовые: хранение, права, расшифровка | [api/voice_notes_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/voice_notes_lib.php), [api/voice_notes.php](https://github.com/marufkhm/projectmendflow/blob/main/api/voice_notes.php); коммит `cf3b1ab` |
| Перенос аудио в `uploads/.voice/` | коммит `e7ab185` в текущей истории, помечен «зона Адели»; [deploy/nginx-private-voice.conf](https://github.com/marufkhm/projectmendflow/blob/main/deploy/nginx-private-voice.conf) |
| Запись и плеер | [js/voice-notes.js](https://github.com/marufkhm/projectmendflow/blob/main/js/voice-notes.js), `js/chat.js` |
| Таблицы голосовых | [sql/47_voice_notes.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/47_voice_notes.sql) |
| Тест голосовых, 27 проверок | [tests/voice_notes_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/voice_notes_test.php) |
| Описание спринта 7 | [docs/sprint-7-adelya.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint-7-adelya.md) |
| Выкладка на прод 03.12.2026 | коммит `2400087` (статус выкладки), запись в [docs/status.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/status.md) |
| Опросы, ⌘K, карточка, «Фокус», токены, мобильная проверка | коммит `dba68cd` «S6-D: интерфейс и вовлечение (зона Адели)»; файлы в таблице раздела 2.3 |
| Тест опросов, 18 проверок | [tests/polls_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/polls_test.php) |
| Открытая библиотека QR | qrcode-generator 1.4.4, MIT — в таблице компонентов [README.md](https://github.com/marufkhm/projectmendflow/blob/main/README.md) |

---

## 5. Проверка работоспособности и дальнейшая доработка

### 5.1. Автотесты

Тесты запускались на MariaDB 11 в Docker. Пользователи и мероприятия в тестах синтетические (id 9201–9205, 9301–9303), Gemini подменён поддельным транспортом.

| Тест | Результат | Что проверяется |
|---|---|---|
| `tests/event_checkin_test.php` | 29 / 29 | текущее и предыдущее окно принимаются, через два окна — отказ; токен другого мероприятия и с другим секретом — отказ; чужой не получает QR (403); незаписавшийся записывается, пока есть места, без мест — 409; вчерашнее и завтрашнее мероприятие — отказ; в явке нет почты |
| `tests/voice_notes_test.php` | 27 / 27 | не base64 и PNG — отказ, больше 2 МБ — 413, короче 0,5 с и длиннее 2 минут — отказ; имя файла случайное; посторонний не имеет доступа и не может расшифровать (404); без ключа — 503; сбой модели — 502 и повтор; повторный запрос без вызова модели; тишина — `empty`; блок по безопасности — ошибка; в журнале нет текста и аудио; дневной лимит — 429 |
| `tests/polls_test.php` (S6) | 18 / 18 | проходит и после правок S7 |

После слияния моей ветки с ветками Абылая (S7-A) и Ренаты (S7-R) на общем коде прошли также `security_regression` 74/74 и `trust_safety` 68/68 (записано в [docs/status.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/status.md)).

### 5.2. Проверка в браузере и через curl

- Локальный сервер `php -S` и QA-база с синтетическими пользователями «Организатор Тестовый» и «Гость Тестовый»: организатор открыл QR, таймер и счётчик работают; гость открыл ссылку из QR, отметка записана в базу, гость автоматически записан в «Участвую», параметр убран из адреса, плашка показана.
- Голосовое записано через MediaRecorder и отправлено. Микрофона в тестовом браузере нет, поэтому источником был синтезированный тон: получился настоящий файл WebM/Opus, 37 КБ, 2,6 с. После перезагрузки голосовое воспроизводится, в списке диалогов — «🎤 Голосовое сообщение». «Текст» без ключа показывает честное сообщение. Ширина 375 px — без горизонтальной прокрутки.
- curl: без токена — 401, посторонний с токеном — 404 на файл и на расшифровку, отправка не другу — 403, явка чужого мероприятия — 403.
- Прод https://mendflow.us после выкладки 03.12: новые API без токена отвечают 401, скрипты и библиотека QR загружаются, ссылка `?checkin=` обрабатывается и убирается из адреса, `/uploads/.voice/` — 404, новых ошибок в консоли нет.

### 5.3. Исправленные ошибки

1. **Аудио могло отдаваться nginx напрямую.** В первой версии каталог `uploads/voice/` закрывался только `.htaccess`, который nginx не читает. Исправлено переносом в `uploads/.voice/` под общий запрет скрытых путей (коммит `e7ab185`); каталог и `.htaccess` создаёт сам PHP, чтобы у PHP-FPM было право записи.
2. **Перекрытие нижней панели на телефоне (S6-D1).** Кнопка помощника «?» на узком экране закрывала правый пункт нижней панели; теперь она поднимается над панелью.

### 5.4. Достигнутые результаты

- Организатор видит реальную явку «пришли N из M», а отзывы отметившихся помечены «был на месте».
- Голосовые сообщения работают в чате от записи до воспроизведения, файл недоступен посторонним, расшифровка не отправляет аудио без действия человека.
- Обе функции выложены на прод 03.12.2026 и закрыты 56 автоматическими проверками.

### 5.5. Ограничения и доработка к экзамену

- **Ключ Gemini на сервере не задан.** Пока его нет, «Текст» на проде отвечает «Расшифровка не настроена на сервере». Формат запроса соответствует документации `generateContent`, но качество на реальной речи (русский, казахский, шум) не измерено. К экзамену: добавить ключ на сервер и проверить на 10–20 настоящих записях.
- **Не проверено на устройствах:** сканирование настоящей камерой телефона, запись с настоящего микрофона, Safari/iOS (там MediaRecorder пишет `audio/mp4`, сервер его принимает, но на устройстве не проверялось).
- **Под настоящим аккаунтом на проде не проверялось** — проверка на проде шла без входа.
- **Код живёт 30–60 секунд:** если вход в аккаунт занял дольше, нужно отсканировать ещё раз.
- **На 375 px** кнопка «?» помощника (зона Абылая) частично перекрывает кнопку отправки в чате; передано Абылаю.
- **Комментарий в `sql/47_voice_notes.sql`** всё ещё упоминает старый путь `uploads/voice/`; фактический путь задаёт `mfVoiceDir()`. Поправить комментарий.
- **S6-D3:** SUS-опрос с реальными пользователями не проведён, балла SUS нет. S6-D1 остаётся открытой до проверки на реальном телефоне.

---

## Приложение А. Спринт 6: интерфейс и вовлечение

### А.1. Задачи спринта 6 (S6-D1…D7)

| Задача | Что сделано | Файлы |
|---|---|---|
| S6-D7 Опросы в ленте | Кнопка «Опрос» в форме поста, от 2 до 6 вариантов, один голос от пользователя, результаты в процентах после голосования | [api/polls_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/polls_lib.php), [api/polls.php](https://github.com/marufkhm/projectmendflow/blob/main/api/polls.php), [js/polls.js](https://github.com/marufkhm/projectmendflow/blob/main/js/polls.js), [sql/43_polls.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/43_polls.sql), [tests/polls_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/polls_test.php) |
| S6-D4 Быстрые действия по ⌘K | Палитра команд: «Создать пост», «Переключить тему», «Открыть мои отклики», переходы по разделам | [js/command-palette.js](https://github.com/marufkhm/projectmendflow/blob/main/js/command-palette.js) |
| S6-D5 Карточка при наведении | В «Ленте» и «Событиях» карточка с ролью, вузом и числом общих друзей (поле `stats.mutual` из S6-M3 Маруфа), кнопка «Добавить в сеть» | [js/hover-card.js](https://github.com/marufkhm/projectmendflow/blob/main/js/hover-card.js) |
| S6-D6 Режим «Фокус» | В «Развитии», «Подготовке» и курсе боковое меню сворачивается в полоску, выбор сохраняется в браузере | [js/focus-mode.js](https://github.com/marufkhm/projectmendflow/blob/main/js/focus-mode.js), `css/focus-mode.css` |
| S6-D2 Единые размеры | Отступы, размеры и шрифты вынесены в токены | `css/tokens.css` |
| S6-D1 Мобильная версия | Проверка кнопок на 375×812, найдено и исправлено перекрытие нижней панели кнопкой «?» | [docs/ux/sprint6-mobile-check.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/ux/sprint6-mobile-check.md) |
| S6-D3 SUS-тестирование | Подготовлены опросник и скрипт подсчёта балла; опрос с реальными пользователями **не проведён** | [docs/ux/sus-questionnaire.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/ux/sus-questionnaire.md), `scripts/sus_score.php` |

Дополнительные задачи S6-D8…D11 (подтверждение навыков, «Сейчас работаю над…», счётчик дней, «Ищу напарника») не сделаны и по правилу плана перенесены. Я не включаю их в результаты.

### А.2. Опросы (S6-D7): один голос на уровне базы

Один голос от пользователя гарантирует не клиент, а первичный ключ `poll_votes (poll_id, user_id)`. `mfPollVote()` делает `INSERT IGNORE`, и если строка не вставилась, возвращает 409 «Вы уже проголосовали в этом опросе». Так повторный голос невозможен даже при двух одновременных запросах. Счётчики голосов отдаются только автору и проголосовавшим (`mfPollsForPosts()`), чтобы результаты не влияли на выбор.

### А.3. Карточка при наведении (S6-D5)

Карточка берёт данные из `GET /api/profile.php?user_id=N` **без** `view=1`. Это важно для рекомендаций друзей Маруфа: заходом на профиль считается только запрос с `view=1`, поэтому наведение мыши не превращается в сигнал «заходил на профиль». Ответы кэшируются в памяти страницы, карточка показывается через 400 мс и прячется при прокрутке, чтобы не мешать на телефоне.

## Приложение Б. Детали QR-отметки и хранения аудио

### Б.1. Пример запроса отметки

Гость открыл ссылку `https://mendflow.us/?checkin=42.3f9a0c1d7e2b5a64` (числа условные). Клиент отправляет:

```http
POST /api/events.php?action=checkin
Authorization: Bearer <токен>
Content-Type: application/json

{"action":"checkin","event_id":42,"token":"3f9a0c1d7e2b5a64"}
```

Ответ при успехе (поля из `mfCheckinRegister()`):

```json
{"success":true,"ok":true,"already":false,"checked_in_at":"2026-12-03 09:15:02","checked_in_count":17}
```

Ответ на устаревший код: `400 {"error":"QR-код устарел. Отсканируйте код на экране организатора ещё раз."}`. Параметр `checkin` сразу убирается из адреса (`readLinkParam()`), чтобы ссылку нельзя было повторно открыть из истории.

### Б.2. Где лежит аудио и почему nginx его не отдаёт

**Где лежит.** Файл сохраняет `mfVoiceStore()` в каталог `uploads/.voice/` (или в `VOICE_STORAGE_DIR`, если задан каталог вне веб-корня). Имя файла — 128 случайных бит: `bin2hex(random_bytes(16)) . '.webm'`. В нём нет id пользователя и сообщения, и API это имя наружу не отдаёт: `mfVoicePublic()` возвращает только `id`, длительность, статус и текст расшифровки.

**Почему nginx его не отдаёт.** Первоначально (коммит `cf3b1ab`) файлы лежали в `uploads/voice/`, а закрывал их `.htaccess`. Но на проде работает nginx, который `.htaccess` не читает. Каталог перенесён в `uploads/.voice/` (коммит `e7ab185`): на сервере уже действует общий запрет nginx на скрытые пути (начинающиеся с точки). Это проверено снаружи: `/uploads/.htaccess` и `/.env` дают 404, а `/uploads/.voice/` после выкладки — тоже 404. Файл отдаёт только PHP после проверки прав:

```php
// api/voice_notes_lib.php (L162–168)
function mfVoiceForUser(PDO $pdo, int $voiceId, int $userId): ?array
{
    $st = $pdo->prepare('SELECT * FROM voice_notes WHERE id = ? AND (from_id = ? OR to_id = ?)');
    $st->execute([$voiceId, $userId, $userId]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}
```

Если запрашивает не отправитель и не получатель, `GET /api/voice_notes.php?id=N` отвечает 404 — так нельзя даже узнать, существует ли запись. Защита трёхслойная: запрет скрытых путей в nginx, непредсказуемое имя файла и проверка прав в PHP. На случай, если общий запрет когда-нибудь уберут, в [deploy/nginx-private-voice.conf](https://github.com/marufkhm/projectmendflow/blob/main/deploy/nginx-private-voice.conf) готово правило `location ^~ /uploads/.voice/ { deny all; return 404; }`; для Apache PHP сам кладёт в каталог `.htaccess` с `Require all denied` (`mfVoiceDir()`).

**Проверка содержимого.** Формат проверяется по сигнатуре файла, а не по заявленному браузером типу (`mfVoiceSniff()`): WebM, OGG, MP4, MP3, WAV. PNG, переименованный в `.webm`, получает 415. Отправлять можно только друзьям, с учётом блокировок, не чаще 10 голосовых в минуту.
