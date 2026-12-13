# Индивидуальный отчёт по финальному спринту

**Название проекта:** Mendflow
**ФИО:** Искакова Рената
**Группа:** ИИВЭ
**Роль / зона ответственности:** база данных (150 таблиц, порядок миграций, риски) и модель текстовой ИИ-цензуры: сервис проверки текста, оценка качества, подключение к постам и комментариям, вкладка «ИИ-проверка» для модераторов (S6-R1…R4, S7-R)
**Репозиторий проекта:** https://github.com/marufkhm/projectmendflow

---

## 1. Общая характеристика проекта

Раздел 1 — общий для команды: см. [common-section.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint7/common-section.md). Схема архитектуры: [docs/sprint7/architecture.svg](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint7/architecture.svg).

---

## 2. Индивидуальный вклад и реализованные результаты

### 2.0. База данных

Моя вторая зона, кроме ИИ-цензуры, — база данных: схема, порядок миграций, ограничения целостности и риски. СУБД — MariaDB 11, движок InnoDB, кодировка `utf8mb4`. Сервер ходит в базу только через PDO с подготовленными запросами.

**Объём.** 150 таблиц: столько разных имён в `CREATE TABLE` в `sql/` и `api/`. Часть таблиц создаёт сам API при первом обращении к модулю (статьи, курсы, вакансии и др.), поэтому на пустой базе их меньше. В `00_schema.sql` описано 64 внешних ключа.

| Раздел | Таблиц | Основные таблицы |
|---|---|---|
| Идентичность и вход | 6 | `users`, `sessions`, `known_devices`, `email_verifications`, `password_resets`, `rate_limits` |
| Профиль, граф, организации | 11 | `friendships`, `friend_requests`, `profile_views`, `user_blocks`, `company_profiles`, `university_profiles` |
| Лента и опросы | 12 | `posts`, `likes`, `comments`, `post_signal_events`, `post_engagement`, `polls`, `poll_votes` |
| Чаты и реальное время | 6 | `messages`, `voice_notes`, `realtime_events`, `typing_indicators` |
| Уведомления | 5 | `notifications`, `notification_reads`, `push_subscriptions` |
| Проекты | 24 | `projects`, `project_members`, `project_tasks`, `project_milestones`, `project_roles` |
| Карьера, вузы, обучение, события, идеи | 35 | `job_vacancies`, `uni_clubs`, `mf_courses`, `articles`, `events`, `event_checkins`, `feature_requests` |
| Поддержка, модерация, Trust & Safety | 9 | `support_tickets`, `reports`, `moderation_logs`, `ai_moderation_checks`, `trust_events` |
| «Развитие» | 42 | `pd_*`: навыки, попытки, повторы, учёт вызовов LLM |

Полный список по разделам — в [отчёте по ролям](https://github.com/marufkhm/projectmendflow/blob/main/docs/role-reports/renata.md).

**ER-диаграмма ядра** (нотация Crow's Foot: PK — первичный ключ, FK — внешний ключ, пунктир — связь без ограничения FOREIGN KEY). Показаны 15 ключевых таблиц. Подпись «из 55+ таблиц» на рисунке устарела: всего в схеме 150 таблиц.

![ER-диаграмма ядра базы данных](../diagrams/renata_er.png)

**Целостность на уровне базы.** Ограничения стоят в схеме, а не только в коде, поэтому повтор не появится даже при двух одновременных запросах:

| Правило | Ограничение | Файл |
|---|---|---|
| Один аккаунт на адрес почты | `users.email UNIQUE` | `sql/00_schema.sql` |
| Один лайк от человека на пост | `UNIQUE KEY unique_like (user_id, post_id)` | `sql/00_schema.sql` |
| Одна связь между двумя людьми | `UNIQUE KEY uq_friendship (sender_id, receiver_id)` | `sql/00_schema.sql` |
| Уникальный адрес проекта | `UNIQUE INDEX idx_projects_slug (slug)` | `sql/00_schema.sql` |
| Одна отметка на мероприятии | первичный ключ `(event_id, user_id)` | `sql/46_event_checkins.sql` |
| Один голос в опросе | первичный ключ `(poll_id, user_id)` | `sql/43_polls.sql` |

**Порядок миграций.** Файлы пронумерованы и идемпотентны: их можно запускать повторно.

```
Новая база:   00_schema.sql
Живая база:   10_upgrade_existing.sql → 20_friendships.sql
«Развитие»:   30_growth.sql → 31…37_growth_sprint2…8.sql
Модули:       38_support → 39_friend_recommendations → 40_growth_autopilot → 41_ai_moderation
              → 42_rec_privacy → 43_polls → 44_sessions → 45_trust_safety
              → 46_event_checkins → 47_voice_notes
Проверка:     90_check.sql (./db-check.sh)
```

Каждый участник добавляет свои таблицы своей миграцией с новым номером. Моя миграция — `41_ai_moderation.sql`: таблица `ai_moderation_checks` и три индекса под запросы вкладки: `(review_status, created_at)` для очереди, `(target_type, target_id)` для поиска по посту и `(created_at)` для сводки.

**Роли доступа к данным.**

| Кто | Что может в базе |
|---|---|
| PHP API | единственный, кто подключается к MariaDB; права проверяет до запроса |
| Студент, компания, университет | только через API: свои посты, сообщения, профиль |
| Модератор | через API с паролем панели: очереди жалоб, «ИИ-проверка», «Фейки и боты»; решения пишутся в `moderation_logs` |
| Сервис ИИ-модерации | в базу не ходит: получает текст и возвращает решение |

**Риски схемы и что с ними делать.**

| Риск | Чем грозит | Что сделать |
|---|---|---|
| Схема в двух местах (`sql/` и `CREATE TABLE` в PHP) | структура разных баз расходится | перенести всё в `sql/` |
| Номер 37 занят двумя файлами | путаница в порядке миграций | перенумеровать, договариваться о номерах заранее |
| `40_growth_autopilot.sql` удаляет таблицы групп | безвозвратная потеря данных | бэкап перед каждой миграцией |
| Нет индексов по `created_at` в `likes`, `comments`, `messages` | «Обзор» модерации замедлится на большой базе | добавить индексы или кэш |
| Жёсткое удаление постов и сообщений | графики прошлых дней меняются задним числом | мягкое удаление |
| Дубли `friend_requests` / `friendships`, `task_comments` / `project_task_comments` | двойная логика | оставить по одной таблице |
| Персональные данные (`profile_views`, `trust_*`, `voice_notes`) | нужен срок хранения | задать сроки; `profile_views` уже хранится 90 дней |

### 2.1. Сервис проверки текста (S6-R1 → S7)

**Что реализовано.** Двухуровневый конвейер модерации на Python ([ai-moderation/](https://github.com/marufkhm/projectmendflow/tree/main/ai-moderation)):
1. **Правила** ([moderation/rules.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/moderation/rules.py)) — нормализация текста и шаблоны мата и языка вражды, включая обходы вида «х у й», «х.у.й», «пиzдец», «пи3дец», «f.u.c.k».
2. **Нейросеть** ([moderation/classifier.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/moderation/classifier.py)) — модель Hugging Face оценивает вероятность токсичности. На проде — `cointegrated/rubert-tiny-toxicity`.
3. **Решение** ([moderation/pipeline.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/moderation/pipeline.py)) — `approved`, `needs_review`, `rejected` или `error`.

HTTP-сервис на FastAPI ([service.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/service.py)): `GET /health`, `POST /v1/moderate`, доступ по ключу `X-Api-Key`, лимит длины, загрузка модели при старте. Запуск — Docker Compose, сервис слушает только `127.0.0.1:8077`.

Основа — мой исходный прототип `app.py` (двухуровневый конвейер, нормализация, маскирование, демо на Streamlit). Демо сохранено. Код сервиса доработан с помощью AI-инструмента Claude Code на основе этого прототипа (указано в README сервиса).

**Назначение.** Не дать опубликовать мат и оскорбления и показать модератору спорные тексты, не заставляя его читать всю ленту.

### 2.2. Оценка качества (S6-R2 → S7-R2)

Скрипт [eval/evaluate.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/eval/evaluate.py) считает точность, полноту, F1, долю ложных срабатываний и время ответа на независимых наборах; результаты — в [eval/results/](https://github.com/marufkhm/projectmendflow/tree/main/ai-moderation/eval/results). По итогам оценки выбраны пороги и режим работы нейросети (раздел 3.3).

### 2.3. Подключение к постам и комментариям (S6-R3)

PHP-клиент [api/ai_moderation_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/ai_moderation_lib.php) вызывается из [api/posts.php](https://github.com/marufkhm/projectmendflow/blob/main/api/posts.php) и [api/comments.php](https://github.com/marufkhm/projectmendflow/blob/main/api/comments.php) перед записью (точки подключения помечены `S7-R3`). Результат каждой проверки пишется в таблицу `ai_moderation_checks` ([sql/41_ai_moderation.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/41_ai_moderation.sql)).

### 2.4. Вкладка «ИИ-проверка» (S6-R4)

В панели модерации ([js/ai-moderation-admin.js](https://github.com/marufkhm/projectmendflow/blob/main/js/ai-moderation-admin.js), `css/ai-moderation.css`, API [api/ai_moderation.php](https://github.com/marufkhm/projectmendflow/blob/main/api/ai_moderation.php)): сводка, фильтры, очередь отмеченных текстов с вероятностью и причиной, решения «Ложная тревога» и «Нарушение: удалить». Доступ — права модератора и пароль панели.

**Интеграция в целом.** Автор поста видит понятную причину отказа, модератор — очередь, а сайт продолжает работать, даже если сервис модерации упал.

---

## 3. Техническая реализация и обоснование решений

### 3.1. Конвейер: правила → нейросеть → порог

```
текст ─► [правила: мат, язык вражды] ─► найдено ─► не публикуется, автор видит причину
                │ нет
                ▼
        [нейросеть: вероятность токсичности p]
                │
     p ≥ 0.70 ──┴──► публикуется и попадает модератору во вкладку «ИИ-проверка»
     p < 0.70 ─────► публикуется
сервис недоступен ─► публикуется (fail-open), в журнал пишется error
```

```python
# ai-moderation/moderation/pipeline.py, moderate_text()
if use_regex:
    rx = regex_check(text)
    if rx["hit"]:
        result["toxicity"] = 1.0
        reason = "HATE_SLUR_RULE" if "slur" in rx["kinds"] else "PROFANITY_RULE"
        return finish("rejected", reason, "regex")
try:
    clf = classifier or get_classifier(model_name)
    score = clf.predict(text)
except Exception as exc:  # нет модели, нет памяти и т.п.
    return finish("error", "MODEL_UNAVAILABLE", "system")
if score >= threshold:
    return finish("rejected", "TOXICITY_MODEL", "neural")
if score >= review_from:
    return finish("needs_review", "BORDERLINE_TOXICITY", "neural")
return finish("approved", None, "neural")
```

**Почему два уровня.** Правила дают точность 1.00 на русском наборе: если правило сработало, это почти наверняка мат. Они работают за 1–2 мс и не требуют памяти. Но полнота правил — меньше 1%: оскорбление без мата («ты тупой неудачник») правилам не видно. Нейросеть ловит такие тексты, но ошибается чаще, поэтому её решение проверяет человек.

Пороги заданы переменными окружения (`MODERATION_THRESHOLD = 0.80`, `MODERATION_REVIEW_MARGIN = 0.10`), чтобы менять их после оценки без правки кода.

### 3.2. Fail-open: публикация не зависит от сервиса

PHP ждёт ответ не дольше 2,5 с (`AI_MODERATION_TIMEOUT_MS`), соединение — не дольше 0,5 с. Если сервис не ответил или вернул что-то неизвестное, клиент возвращает `error`, и пост публикуется:

```php
// api/ai_moderation_lib.php, mfAiModerationCheck()
$known = ['approved', 'needs_review', 'rejected', 'error'];
if ($code !== 200 || !is_array($data) || !in_array($data['status'] ?? '', $known, true)) {
    return ['status' => 'error', 'reason' => 'SERVICE_UNAVAILABLE', 'latency_ms' => $latency,
        'detected_by' => 'system'] + $base;
}
```

Блокирует публикацию только `mfAiModerationBlocks()`, и только когда сработали правила (или нейросеть — если явно включён режим `block`):

```php
function mfAiModerationBlocks(array $check): bool
{
    if (($check['status'] ?? '') !== 'rejected') return false;
    $by = $check['detected_by'] ?? '';
    if ($by === 'regex') return true;
    return $by === 'neural' && aiModConfig()['model_action'] === 'block';
}
```

**Почему так.** Модерация — вспомогательная функция. Если из-за нехватки памяти упадёт контейнер, студенты всё равно должны публиковать посты. В исходном демо было fail-closed (при ошибке — запрет); в Mendflow сознательно сделано наоборот, по плану S6-R3. Демо Streamlit осталось fail-closed.

Пример ответа автору при мате:

```http
POST /api/posts.php   {"content":"…текст с матом…"}
→ 422 {"error":"Текст не прошёл автоматическую проверку: в нём есть ненормативная лексика. Уберите её и опубликуйте снова.",
       "moderation":{"reason":"PROFANITY_RULE","fragments":["…"]}}
```

### 3.3. Почему нейросеть сама не блокирует: оценка качества

**Почему не датасет textdetox.** По карточке модели она дообучена на всём `textdetox/multilingual_toxicity_dataset`, включая тестовую часть. Проверка на нём завысила бы результат, поэтому взяты независимые наборы.

| Набор | Вариант | Точность | Полнота | F1 | Ложные срабатывания |
|---|---|---|---|---|---|
| ru: `s-nlp/ru_paradetox_toxicity`, 6354 текста (1506 токсичных) | только правила | 1.00 | 0.009 | — | 0.0% |
| | mBERT, порог 0.80 | 0.63 | 0.24 | 0.34 | 4.3% |
| | rubert-tiny, порог 0.70 | 0.73 | 0.23 | 0.35 | 2.7% |
| | rubert-tiny, порог 0.80 | 0.75 | 0.22 | 0.33 | 2.3% |
| en: `google/civil_comments`, 3000 случайных (230 токсичных) | mBERT, порог 0.80 | 0.33 | 0.56 | 0.41 | 9.5% |

Время ответа: mBERT p50 56 мс, rubert-tiny p50 14 мс / p95 26 мс; через PHP-клиент на живом сервисе — 38–140 мс.

**Вывод.** Скрипт ищет порог с точностью не ниже 0.90 и не находит его ни для одной модели. Если бы нейросеть блокировала сама, каждый четвёртый заблокированный пост был бы нормальным. Поэтому режим `AI_MODERATION_MODEL_ACTION=review`: отмеченное нейросетью публикуется и идёт модератору, блокируют только правила. Порог очереди 0.70, а не 0.50: нейтральный пост «Кто идёт на хакатон в субботу? Ищу фронтендера.» получил 0.56 и стал бы ложной тревогой.

**Почему rubert-tiny на проде.** На русском она точнее mBERT (0.73 против 0.62 при пороге 0.70, ложных срабатываний 2.7% против 4.8%) и занимает около 257 МБ памяти против 470 МБ — важно для сервера с 1 ГБ. Минус: модель только русская, английскую токсичность ловят лишь правила.

### 3.4. Доработки исходного прототипа

1. **Ложные срабатывания правил:** «Мы страхуем риски», «застрахуйте», «Fukushima», «Slutsk» блокировались. Приставки к корню перечислены явно, английские шаблоны сужены.
2. **Обходы, которые прототип обещал, но не ловил:** «х у й», «х.у.й», «f.u.c.k», «м у д а к», «asssshole», «пиzдец», «пи3дец».
3. **Fail-closed → fail-open** для Mendflow.
4. **HTTP-сервис** вместо импорта из Streamlit: ключ доступа, лимит длины, технические ошибки не уходят клиенту, текст запросов не логируется.
5. **Многометочные модели** (rubert-tiny), блокировка на время вызова, ограничение числа кусков у длинных текстов.
6. **Тесты и оценка качества** — в прототипе их не было.

### 3.5. Приватность и хранение

Текст проверяемых сообщений в журнале не хранится: модератор видит текущий текст объекта (`aiModTargetPreview()`). Тексты, отклонённые правилами, не сохраняются вовсе. Сервис не логирует текст запросов.

---

## 4. Подтверждение выполненной работы

Коммиты в текущей истории сделаны с аккаунта тимлида `marvinkhm` и помечены «зона Ренаты». Основное подтверждение — файлы, тесты и результаты оценки.

| Компонент / результат | Подтверждение |
|---|---|
| Правила, нейросеть, решение | [ai-moderation/moderation/](https://github.com/marufkhm/projectmendflow/tree/main/ai-moderation/moderation); коммит `3d0664f` в текущей истории, помечен «зона Ренаты» |
| HTTP-сервис, Docker | [ai-moderation/service.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/service.py), [docker-compose.yml](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/docker-compose.yml), [Dockerfile](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/Dockerfile) |
| Исходный прототип и демо | [ai-moderation/app.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/app.py) |
| Оценка качества | [ai-moderation/eval/evaluate.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/eval/evaluate.py), [eval/results/](https://github.com/marufkhm/projectmendflow/tree/main/ai-moderation/eval/results) |
| PHP-клиент, журнал, очередь, решения | [api/ai_moderation_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/ai_moderation_lib.php), [api/ai_moderation.php](https://github.com/marufkhm/projectmendflow/blob/main/api/ai_moderation.php) |
| Вкладка «ИИ-проверка» | [js/ai-moderation-admin.js](https://github.com/marufkhm/projectmendflow/blob/main/js/ai-moderation-admin.js), `css/ai-moderation.css` |
| Таблица журнала | [sql/41_ai_moderation.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/41_ai_moderation.sql) |
| Тесты Python (15) и PHP (35) | [ai-moderation/tests/](https://github.com/marufkhm/projectmendflow/tree/main/ai-moderation/tests), [tests/ai_moderation_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/ai_moderation_test.php) |
| Описание, оценка, лицензии | [ai-moderation/README.md](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/README.md) |
| Выкладка на прод 03.12.2026 | коммит `17cd91d` (статус), запись в [docs/status.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/status.md) |

Открытые компоненты (все раскрыты в README сервиса): FastAPI 0.115.6 (MIT), Uvicorn 0.34.0 (BSD-3), Transformers 4.47.1 (Apache-2.0), PyTorch 2.5.1 (BSD-3), модели `textdetox/bert-multilingual-toxicity-classifier` (OpenRAIL++) и `cointegrated/rubert-tiny-toxicity` (MIT), датасеты для оценки `s-nlp/ru_paradetox_toxicity` (OpenRAIL++) и `google/civil_comments` (CC0).

---

## 5. Проверка работоспособности и дальнейшая доработка

### 5.1. Автотесты

| Тест | Результат |
|---|---|
| Python `unittest` в `ai-moderation/tests/` — правила, решение, HTTP-сервис, режим «только правила» | 15 тестов |
| `tests/ai_moderation_test.php` — PHP-клиент с поддельным сервисом на MariaDB 11 | 35 / 35; повторно 35 / 35 03.12 после слияния всех веток спринта 7 |

### 5.2. Сквозная проверка (Docker, `php -S`, MariaDB 11, браузер)

- Обычный пост опубликован; мат в посте и комментарии — HTTP 422 с причиной.
- Оскорбления без мата (0.997 и 0.998) опубликованы и попали в очередь; «Мы страхуем риски» опубликован.
- Сервис остановлен — пост опубликован за 0,02 с, в журнале `error` (fail-open работает).
- Вкладка: сводка, фильтры, «Ложная тревога», «Нарушение: удалить» (пост удалён, повторное решение — 409), ширина 375 px.
- Права: без токена 401, студент 403, модератор без пароля панели 403.

### 5.3. Проверка на проде (03.12.2026)

Через PHP-клиент на сервере: обычный текст и «страхуем» проходят, мат блокируется, оскорбление (0.97) идёт в очередь, без ключа сервис отвечает 401, порт 8077 снаружи закрыт. Контейнер с rubert-tiny занимает около 304 МБ из лимита 500 МБ.

### 5.4. Достигнутые результаты

ИИ-модерация работает на проде в составе Mendflow: мат не публикуется, спорные тексты попадают модератору, сбой сервиса не останавливает публикации. Выбор модели и порогов обоснован измерениями на независимых данных.

### 5.5. Ограничения и доработка к экзамену

- Публикация через сайт и вкладка «ИИ-проверка» под настоящим аккаунтом модератора на проде не проверены.
- Качество на реальных постах Mendflow не измерено. Первая оценка — доля подтверждённых модератором отметок (поле `review_precision` во вкладке).
- Мягкие оскорбления («глупая, без причины» — 0.014) модель пропускает; полнота на русском около 0.23.
- rubert-tiny только русская: английскую токсичность ловят лишь правила.
- Не проверяются посты проектов, статьи и личные сообщения.
- Памяти на сервере мало (после запуска свободно около 233 МБ). Запасной режим — `MODERATION_USE_MODEL=0`, только правила.
- Происхождение текстов `ru_paradetox_toxicity` в карточке не указано: пересечение с обучающими данными модели исключить нельзя.
