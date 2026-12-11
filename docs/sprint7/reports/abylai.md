# Индивидуальный отчёт по финальному спринту

**Название проекта:** Mendflow
**ФИО:** Асылхан Абылай
**Группа:** ИИВЭ
**Роль / зона ответственности:** вход и сессии, безопасность доступа, помощник поддержки; в спринте 7 — Trust & Safety: защита от фейковых аккаунтов и ботов (S7-A)
**Репозиторий проекта:** https://github.com/marufkhm/projectmendflow

---

## 1. Общая характеристика проекта

Раздел 1 — общий для команды: см. [common-section.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint7/common-section.md). Схема архитектуры: [docs/sprint7/architecture.svg](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint7/architecture.svg).

---

## 2. Индивидуальный вклад и реализованные результаты

### 2.1. S7-A. Trust & Safety: фейки и боты

**Что реализовано.** Защита в три слоя:
1. **Регистрация.** Поле-ловушка, подписанный одноразовый токен формы (форму нельзя отправить быстрее 3 секунд), запрет одноразовой почты. Работает для всех трёх типов аккаунтов: студент, компания, университет.
2. **Лимиты действий на аккаунт.** Посты, комментарии, сообщения и заявки в друзья. Для аккаунтов младше суток и подозрительных лимиты строже. Один и тот же текст нельзя отправить больше 3 раз в час.
3. **Оценка риска 0–100** по объяснимым правилам и вкладка «Модерация → Фейки и боты» с решениями «Это человек» и «Фейк — забанить». Добавлена причина жалобы «Фейковый аккаунт или бот».

**Назначение.** Mendflow открыт для регистрации. До спринта 7 был только лимит по IP (15 регистраций в час, 30 сообщений в минуту). Он не мешал боту, который меняет адрес, и не замечал подозрительное поведение уже созданного аккаунта.

**Интеграция.**
- Вся логика в одной библиотеке [api/trust_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/trust_lib.php), точка входа API — [api/trust.php](https://github.com/marufkhm/projectmendflow/blob/main/api/trust.php).
- Регистрация: [api/register.php](https://github.com/marufkhm/projectmendflow/blob/main/api/register.php), `register-company.php`, `register-university.php` вызывают `mfTrustCheckSignup()` и `mfTrustRecordSignup()`.
- Действия: [api/posts.php](https://github.com/marufkhm/projectmendflow/blob/main/api/posts.php), `comments.php`, `messages.php`, `friends.php` вызывают `mfTrustGuardOrExit()` перед записью.
- Клиент: `js/auth.js` получает и отправляет токен, [js/trust-admin.js](https://github.com/marufkhm/projectmendflow/blob/main/js/trust-admin.js) и `css/trust-safety.css` — вкладка модератора.
- База: [sql/45_trust_safety.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/45_trust_safety.sql), таблицы `trust_signups`, `trust_events`, `trust_reviews`.
- Список одноразовых доменов: `api/data/disposable_email_domains.txt` (56 доменов, составлен вручную). Сторонних библиотек нет.

Схема работы ([docs/trust-safety.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/trust-safety.md)):

```
Форма регистрации ──► trust.php?action=signup_token ──► подписанный токен (время выдачи)
        ▼
register*.php ──► mfTrustCheckSignup ──► отказ (ловушка, без токена, < 3 с, повтор, одноразовая почта)
        ▼
  аккаунт создан ──► trust_signups (подсеть /24, время заполнения)

posts / comments / messages / friends ──► mfTrustGuard ──► 429 при превышении
        ▼
mfTrustFactsBulk ──► mfTrustScoreFromFacts (0–100) ──► вкладка «Фейки и боты»
```

### 2.2. Спринт 6: вход, сессии, безопасность, помощник (S6-A1…A6)

S6-A1 — исправлено восстановление пароля; S6-A2 — список активных сессий и их завершение; S6-A3 — уведомление о входе с нового устройства; S6-A4 — аудит доступа (закрыты поиск по email и список пользователей без входа); S6-A5, S6-A6 — кнопка помощника и статьи справки. Таблица задач с файлами — в приложении А.3.

---

## 3. Техническая реализация и обоснование решений

### 3.1. Токен формы: подпись времени вместо CAPTCHA

**Почему так.** CAPTCHA требует внешнего сервиса и ключа, а сторонний скрипт на странице регистрации ухудшает приватность. Вместо неё сервер выдаёт токен `время.случайное.HMAC-SHA256` и при регистрации проверяет подпись и возраст:

```php
// api/trust_lib.php
function mfTrustVerifyFormToken(?string $token, ?float $nowMs = null): array
{
    $token = trim((string)$token);
    if ($token === '') return ['ok' => false, 'kind' => 'signup_no_token'];
    $parts = explode('.', $token);
    if (count($parts) !== 3 || !ctype_digit($parts[0]) || !ctype_xdigit($parts[1])) {
        return ['ok' => false, 'kind' => 'signup_bad_token'];
    }
    $expected = hash_hmac('sha256', $parts[0] . '.' . $parts[1], mfTrustSecret());
    if (!hash_equals($expected, $parts[2])) return ['ok' => false, 'kind' => 'signup_bad_token'];
    $nowMs  = $nowMs ?? microtime(true) * 1000;
    $fillMs = (int)round($nowMs - (int)$parts[0] * 1000);
    if ($fillMs < MF_TRUST_MIN_FILL_SEC * 1000) return ['ok' => false, 'kind' => 'signup_too_fast'];
    if ($fillMs > MF_TRUST_TOKEN_TTL * 1000)    return ['ok' => false, 'kind' => 'signup_expired'];
    return ['ok' => true, 'fill_ms' => $fillMs, 'nonce' => $parts[1]];
}
```

**Как это работает.**
- Подделать время нельзя: без ключа сервера подпись не сойдётся. Сравнение через `hash_equals`, чтобы время сравнения не выдавало совпавшие символы.
- Меньше 3 секунд — `signup_too_fast`: человек форму из пяти полей быстрее не заполнит.
- Токен одноразовый: использованный записывается в `trust_events` (`signup_token_used`), повтор отклоняется. Срок жизни 2 часа.
- Ключ — `TRUST_FORM_SECRET` из `.env`. Если его нет, ключ выводится из учётных данных БД сервера, поэтому в репозитории его нет.
- На ловушку, поддельный и повторный токен ответ общий («Обновите страницу»), чтобы не подсказывать боту причину. Человеку, который просто поспешил, причина объясняется.

Пример. Получение токена и слишком быстрая регистрация:

```http
GET /api/trust.php?action=signup_token
→ 200 {"token":"1796280000.9f3c1a2b7d4e5f60.4b1e…","min_fill_sec":3}

POST /api/register.php   (через 1 с, form_token из ответа выше)
→ 400 {"error":"Форма отправлена слишком быстро. Подождите пару секунд и нажмите ещё раз."}
  (в trust_events пишется причина signup_too_fast)
```

**Ограничение.** Бот с настоящим браузером (Playwright) пройдёт ловушку и токен, если подождёт 3 секунды. Его остановят следующие слои: лимиты на аккаунт и очередь модератора.

### 3.2. Лимиты на аккаунт и защита от рассылки

Лимит считается по аккаунту (`rate_limits.ip = 'u:<id>'`), поэтому смена IP не помогает. Одинаковый текст определяется по SHA-1 нормализованной строки: сам текст не хранится.

```php
// api/trust_lib.php, mfTrustGuard()
[$normal, $strict, $window] = MF_TRUST_LIMITS[$action];
$profile = mfTrustProfile($pdo, $userId);
$limit   = $profile['strict'] ? $strict : $normal;
$key     = 'u:' . $userId;
if (mfTrustCountHits($pdo, $key, 'trust:' . $action, $window) >= $limit) { … 429 … }
$norm = mfTrustNormalizeText($text);
if ($action !== 'friend_request' && mb_strlen($norm) >= MF_TRUST_DUP_MIN_LEN) {
    $dupAction = 'dup:' . sha1($norm);
    if (mfTrustCountHits($pdo, $key, $dupAction, 3600) >= MF_TRUST_DUP_MAX) { … 429 … }
}
```

| Действие | Обычный аккаунт | Новый (< 24 ч) или подозрительный | Окно |
|---|---|---|---|
| Пост | 10 | 3 | 10 минут |
| Комментарий | 30 | 8 | 10 минут |
| Сообщение | 120 | 20 | 10 минут |
| Заявка в друзья | 40 | 10 | 1 час |

Тексты короче 20 символов в проверку повторов не попадают: «ок» и «спасибо» в чате — не рассылка. Если сама проверка упала (например, нет таблицы), `catch` пишет ошибку в журнал и пропускает действие: защита не должна ломать публикацию.

### 3.3. Оценка риска: чистая функция с объяснимыми правилами

`mfTrustScoreFromFacts()` получает факты об аккаунте и возвращает баллы, уровень и список сработавших правил. Модератор видит каждое правило с баллами, поэтому решение можно проверить.

```php
// api/trust_lib.php
if (empty($f['email_verified']))   $add('email_unverified', 'Почта не подтверждена', 10);
if (!empty($f['disposable_email'])) $add('disposable_email', 'Одноразовая почта', 30);
…
// Общая подсеть — обычное дело для студентов (Wi-Fi университета), поэтому признак слабый.
if ($cluster >= 6)     $add('signup_cluster', "Ещё {$cluster} регистраций из той же подсети за сутки …", 20);
elseif ($cluster >= 3) $add('signup_cluster', "Ещё {$cluster} регистрации из той же подсети за сутки …", 15);
```

Признаки: неподтверждённая почта (10), одноразовая почта (30), пустой профиль (10), подозрительное имя (10), форма быстрее 6 с (10), регистрации из одной подсети (15/20), много непринятых заявок в друзья (20), срабатывания антиспама (5 за каждое, до 20), жалобы (10/25), жалобы «фейк» (15/25), 5+ действий в первые сутки (10). Уровни: 0–29 норма, 30–59 «наблюдать», 60–100 «подозрительный».

**Почему правила, а не модель.** Размеченных фейков на проде нет, обучать не на чем. Правила понятны модератору, их можно проверить тестом на известных данных. Оценка никого не банит сама: подозрительный аккаунт получает строгие лимиты и попадает в очередь, а решение принимает человек.

**Поправки по результатам тестов.** Срабатывания антиспама сначала весили 10 (до 30): тестовый «человек», трижды упёршийся в лимит, стал «подозрительным» — снижено до 5 (до 20). Подсеть давала 20/30, но студенты одного вуза регистрируются с общего Wi-Fi — снижено до 15/20.

### 3.4. Очередь модератора: пакетная загрузка фактов

Первая версия собирала факты 10 запросами на каждого кандидата: 118 пользователей — 5,5 с, клиент обрывал запрос по таймауту 4,5 с. `mfTrustFactsBulk()` делает около 10 запросов на всю очередь: 0,07 с, а на 3175 синтетических пользователях — 75–90 мс. Очередь закрыта как вся панель: вход, права модератора, пароль панели.

### 3.5. Приватность

- Полный IP не хранится: только подсеть `/24` (IPv4) или `/48` (IPv6) — `mfTrustIpPrefix()`. Тест проверяет, что в ответе очереди нет полного адреса.
- В `trust_events` нет почты, только причина и подсеть.
- Для проверки повторов хранится только хеш текста.

### 3.6. Сессии и помощник (спринт 6)

Уведомление о входе с нового устройства (`mfSessionsTrackLogin()`, `mfNotifyNewDevice()`) и устройство помощника поддержки (`supportAnswer()`) описаны в приложении А.

---

## 4. Подтверждение выполненной работы

Коммиты в текущей истории сделаны с аккаунта тимлида `marvinkhm` и помечены «зона Абылая». Основное подтверждение — файлы и тесты.

| Компонент / результат | Подтверждение |
|---|---|
| Токен формы, ловушка, одноразовая почта, лимиты, оценка, очередь | [api/trust_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/trust_lib.php), [api/trust.php](https://github.com/marufkhm/projectmendflow/blob/main/api/trust.php); коммит `6ef2247` в текущей истории, помечен «зона Абылая» |
| Таблицы Trust & Safety | [sql/45_trust_safety.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/45_trust_safety.sql) |
| Вкладка «Фейки и боты» | [js/trust-admin.js](https://github.com/marufkhm/projectmendflow/blob/main/js/trust-admin.js), `css/trust-safety.css` |
| Описание модуля | [docs/trust-safety.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/trust-safety.md) |
| Тест, 68 проверок | [tests/trust_safety_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/trust_safety_test.php) |
| Проверки и найденные ошибки | раздел Абылая в [TESTING.md](https://github.com/marufkhm/projectmendflow/blob/main/TESTING.md) |
| Выкладка на прод 03.12.2026 | коммит `722bd62`, запись в [docs/status.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/status.md) |
| S6-A1…A6: пароль, сессии, новое устройство, аудит, «?», статьи | файлы в таблице раздела 2.2; коммит `97a6413` «S6-A: вход, сессии, безопасность, помощник (зона Абылая)» |
| Помощник: правила, поиск, ответ модели, передача модератору | [api/support_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/support_lib.php); коммиты `1196c47`, `0d5526a`, `12898ea` |
| Тесты безопасности и помощника | [tests/security_regression_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/security_regression_test.php), [tests/support_api_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/support_api_test.php), [tests/password_reset_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/password_reset_test.php) |

---

## 5. Проверка работоспособности и дальнейшая доработка

### 5.1. Автотесты

Данные в тестах синтетические (`@example.test`), создаются и удаляются самими тестами на одноразовой MariaDB 11.

| Тест | Результат |
|---|---|
| `tests/trust_safety_test.php` без БД (токен, подделка времени, чужой ключ, срок, одноразовая почта, имена, подсети, оценка) | 29 / 29 |
| `tests/trust_safety_test.php` через API и БД (регистрация трёх типов, антиспам, ферма ботов, права, решения модератора) | 68 / 68, два прогона подряд |
| `tests/security_regression_test.php` | 74 / 74, четыре прогона подряд; повторно 74 / 74 на чистой базе 03.12 после слияния всех веток спринта 7 |
| `tests/support_api_test.php` | 57 / 57 на слитом коде |

Что проверяется в `trust_safety_test.php`: обычный студент — 0 баллов, новичок без профиля — норма, группа с одного Wi-Fi — норма, ферма из 4 аккаунтов с одной подсети с жалобами «фейк» — 100 и в очереди; 4-й пост нового аккаунта за 10 минут — 429; 4-й одинаковый комментарий — 429, регистр и пробелы не обходят проверку; без входа 401, студент 403, модератор без пароля панели 403; «Фейк» банит и завершает сессии.

### 5.2. Проверка в браузере

Локально: регистрация через форму с клавиатуры (время заполнения 8,4 с записано), поле-ловушка не видно и отсутствует в дереве доступности, форма, отправленная автоматизацией быстрее 3 с, получила понятное сообщение, повторное нажатие прошло. Вкладка «Фейки и боты» под тестовым модератором: сводка, очередь с баллами, «Это человек» убирает аккаунт из списка (29 → 28). Светлая и тёмная тема, 1440 и 375 px.

На проде (https://mendflow.us, 03.12.2026): регистрация без токена — отказ `signup_no_token`; с токеном сразу — `signup_too_fast`; через 4 с — проходит до проверки почты и останавливается на `signup_disposable` (mailinator); очередь без входа — 401.

### 5.3. Найденные ошибки и исправления

| Что нашли | Причина | Исправление |
|---|---|---|
| Очередь не открывалась, клиент обрывал запрос через 4,5 с | 10 запросов к БД на каждого кандидата | `mfTrustFactsBulk`: около 10 запросов на всю очередь, 0,07 с |
| Тестовый «человек» стал «подозрительным» | Антиспам весил 10 за случай, подсеть до 30 | Антиспам 5 (до 20), подсеть 15/20 |
| Плавающий тест сессий спринта 6 падал примерно раз из трёх | Два входа в одну секунду, сортировка по времени их не различала | Сессия ищется по токену |
| Токен запрашивался при каждой загрузке страницы, лимит 60 с IP | За общим NAT университета регистрация упёрлась бы в лимит | Токен — при первом фокусе в форме, лимит 300 |
| Слабый пароль расходовал токен | Проверка токена стояла до проверки пароля | Перенесена после проверки пароля |
| Тесты других модулей перестали регистрировать пользователей | Регистрация теперь требует токен | Тесты создают токен через `mfTrustIssueFormToken` |

### 5.4. Достигнутые результаты

Регистрация защищена от скриптов, массовые действия ограничены по аккаунту, у модератора есть очередь с объяснимой оценкой. Модуль выложен на прод 03.12.2026 и проверен там через API.

### 5.5. Ограничения и доработка к экзамену

- Вкладка «Фейки и боты» на проде под настоящим модератором и регистрация живым человеком через форму не проверены.
- Веса оценки не проверены на реальных фейках: нет размеченной выборки. Первая метрика — доля решений «Фейк» среди просмотренных модератором.
- Лимиты не действуют на посты проектов, статьи и комментарии к задачам.
- Список одноразовых доменов короткий (56) и обновляется вручную.
- Оценка не учитывается в рекомендациях друзей — нужно решение команды.
- Старые вкладки браузера с закэшированным `auth.js` не отправляют токен; версия скрипта в `index.html` обновлена.
- На 375 px кнопка «?» (`js/help-fab.js`) частично перекрывает кнопку отправки в чате — исправить к экзамену.

---

## Приложение А. Сессии и помощник поддержки (спринт 6)

### А.1. Сессии и вход с нового устройства (S6-A2, S6-A3)

При входе `mfSessionsTrackLogin()` записывает устройство сессии и сравнивает хеш описания устройства со списком `known_devices`. Если устройство новое, а у пользователя уже были другие, вызывается `mfNotifyNewDevice()`: уведомление в приложении и письмо с замаскированным IP (`mfMaskIp()`) и ссылкой на «Активные сессии». Первое устройство уведомления не вызывает, чтобы не пугать при регистрации.

### А.2. Помощник поддержки

`supportAnswer()` в [api/support_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/support_lib.php) работает по шагам: чувствительные темы (угроза безопасности, взлом и блокировка аккаунта, персональные данные, платежи, юридические вопросы) сразу передаются модератору (`supportSensitiveTopic()`), приветствия обрабатываются правилами, затем поиск по базе статей (`supportSearch()`) и черновик ответа модели только по найденным статьям (`supportLlmDraft()`), с проверкой, что ответ ссылается на разрешённые статьи (`supportCheckDraft()`). Модель — Google Gemini через совместимый с OpenAI endpoint. Перед отправкой в модель личные данные вырезаются (`supportRedact()`). Если ничего не найдено, после третьей неудачной попытки предлагается модератор.

### А.3. Задачи спринта 6 (S6-A1…A6)

| Задача | Что сделано | Файлы |
|---|---|---|
| S6-A1 Восстановление пароля | Исправлено: ссылка сброса открывала регистрацию вместо формы нового пароля | [api/forgot-password.php](https://github.com/marufkhm/projectmendflow/blob/main/api/forgot-password.php), [api/reset-password.php](https://github.com/marufkhm/projectmendflow/blob/main/api/reset-password.php), [tests/password_reset_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/password_reset_test.php) |
| S6-A2 Активные сессии | Список устройств в настройках, завершение отдельной сессии и «всех, кроме текущей» | [api/sessions_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/sessions_lib.php), [api/session.php](https://github.com/marufkhm/projectmendflow/blob/main/api/session.php), [js/sessions.js](https://github.com/marufkhm/projectmendflow/blob/main/js/sessions.js), [sql/44_sessions.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/44_sessions.sql) |
| S6-A3 Вход с нового устройства | Уведомление в приложении и письмо, IP в письме замаскирован | `mfSessionsTrackLogin()`, `mfNotifyNewDevice()` в [api/sessions_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/sessions_lib.php) |
| S6-A4 Аудит доступа | Закрыты поиск по email и список пользователей без входа, добавлен лимит сообщений | `api/search.php`, `api/users.php`, `api/messages.php`, [tests/security_regression_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/security_regression_test.php) |
| S6-A5 Кнопка помощника | Кнопка «?» на всех страницах со статьями текущего раздела | [js/help-fab.js](https://github.com/marufkhm/projectmendflow/blob/main/js/help-fab.js), `css/help.css` |
| S6-A6 Помощник и статьи | Пять новых статей справки | [api/support_kb.php](https://github.com/marufkhm/projectmendflow/blob/main/api/support_kb.php) |

Помощник поддержки целиком — [api/support_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/support_lib.php), [api/support.php](https://github.com/marufkhm/projectmendflow/blob/main/api/support.php), [js/help.js](https://github.com/marufkhm/projectmendflow/blob/main/js/help.js): поиск по базе статей, ответ модели только по найденным статьям, передача обращения модератору.
