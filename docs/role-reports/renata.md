# Отчёт участника: Искакова Рената

**Проект:** Mendflow — студенческая социальная и карьерная платформа, https://mendflow.us
**Группа:** ИИВЭ
**Направление:** БД — 151 таблица по разделам, порядок миграций, риски
**Свои функции в коде:** модель текстовой ИИ-цензуры постов и комментариев (S6-R1…R4, S7-R)
**Репозиторий:** https://github.com/marufkhm/projectmendflow
**Основа отчёта:** код `main` на коммите `199b436` (прод, 11.12.2026), полный разбор — `docs/project-breakdown.md`

---

## 1. База данных: 151 таблица по разделам

**СУБД:** MariaDB 11, доступ через PDO и подготовленные запросы. Число таблиц посчитано по `CREATE TABLE` в `sql/` и `api/`. Часть таблиц создаётся только при первом обращении к модулю, поэтому на проде их может быть меньше.

| Раздел | Таблицы |
|---|---|
| Идентичность | `users`, `sessions`, `known_devices`, `email_verifications`, `password_resets`, `rate_limits` |
| Организации | `company_profiles`, `university_profiles`, `organizations` |
| Профиль и приватность | `user_interests`, `user_badges`, `user_blocks`, `profile_views` |
| Граф | `friendships`, `friend_requests`, `friend_rec_impressions`, `friend_rec_dismissals` |
| Лента (12) | `posts`, `likes`, `comments`, `reposts`, `post_dm_shares`, `post_signal_events`, `post_engagement`, `post_distribution`, `user_affinity`, `polls`, `poll_options`, `poll_votes` |
| Чаты и реальное время | `messages`, `voice_notes`, `voice_transcribe_calls`, `realtime_events`, `realtime_presence`, `typing_indicators` |
| Уведомления | `notifications`, `notification_reads`, `club_notifications`, `push_subscriptions`, `inbox_email_log` |
| Проекты (24) | `projects`, `project_members`, `project_join_requests`, `project_followers`, `project_activity`, `project_roles`, `project_role_applications`, `project_tasks`, `project_kanban_columns`, `project_task_comments`, `task_comments`, `task_attachments`, `task_time_logs`, `project_milestones`, `project_docs`, `project_posts`, `project_post_likes`, `project_post_reactions`, `project_post_comments`, `project_resources`, `project_resource_plans`, `project_resource_allocations`, `project_meetings`, `project_meeting_participants` |
| Карьера | `job_vacancies`, `job_applications`, `job_university_partners`, `company_posts`, `company_follows`, `company_likes`, `company_comments`, `company_reposts` |
| Университеты | `uni_courses`, `uni_clubs`, `uni_club_members`, `uni_exchange`, `uni_posts`, `uni_likes`, `uni_follows` |
| Обучение | `mf_courses`, `mf_course_lessons`, `mf_course_enrollments`, `mf_course_lesson_progress`, `mf_course_reviews`, `mf_course_tags`, `articles`, `article_bookmarks`, `article_reactions`, `discussions`, `discussion_answers`, `discussion_votes` |
| События | `events`, `event_tags`, `event_participants`, `event_reviews`, `event_checkin_keys`, `event_checkins` |
| Идеи | `feature_requests`, `feature_request_votes` |
| Поддержка | `support_tickets`, `support_messages`, `support_llm_calls` |
| Модерация и Trust & Safety | `reports`, `moderation_logs`, `ai_moderation_checks`, `trust_signups`, `trust_events`, `trust_reviews` |
| «Развитие» (42) | `pd_*`: карта навыков, диагностика, план, обучение, практика, симулятор, наставник, автопилот, контент, квоты ИИ, согласия, пилот |

---

## 2. Порядок миграций

```
Новая база:   00_schema.sql
Живая база:   10_upgrade_existing.sql → 20_friendships.sql (если старая схема дружбы)
«Развитие»:   30_growth.sql → 31…37_growth_sprint2…8.sql  (api/growth.php применяет сам)
Модули:       38_support → 39_friend_recommendations → 40_growth_autopilot → 41_ai_moderation
              → 42_rec_privacy → 43_polls → 44_sessions → 45_trust_safety
              → 46_event_checkins → 47_voice_notes
Проверка:     90_check.sql (./db-check.sh)
Только тест:  91_reset_email_verification.sql
```
- Все файлы идемпотентны: их можно запускать повторно. На MariaDB 11 новая база и старая база из прежнего `install.sql` дают одинаковый набор колонок.
- Таблицы фич (статьи, курсы, вакансии, модерация и др.) создаёт сам API при первом запросе. Их список — в конце `00_schema.sql`.

---

## 3. Риски базы данных

| Риск | Чем грозит | Что сделать |
|---|---|---|
| Схема в двух местах (`sql/` и `CREATE TABLE` в PHP) | расхождение структуры между базами | перенести всё в `sql/` |
| Номер 37 занят двумя файлами, раньше конфликтовал и 38 | путаница в порядке | перенумеровать, договориться о номерах заранее |
| `40_growth_autopilot.sql` удаляет таблицы групп | безвозвратная потеря данных | бэкап перед каждой миграцией |
| Нет индексов по `created_at` в `likes`, `comments`, `messages`, `reposts`, `users` | «Обзор» на большой базе замедлится (на синтетике 130–250 мс) | добавить индексы или кэш |
| Нет даты смены статуса в `reports` | время решения жалобы не посчитать | добавить колонку |
| Жёсткое удаление постов и сообщений | прошлые дни в графиках уменьшаются задним числом | мягкое удаление или снимки |
| Дубли `friend_requests` / `friendships`, `task_comments` / `project_task_comments` | двойная логика | оставить по одной таблице |
| Персональные данные (`profile_views`, `trust_*`, `voice_notes`) | нужен срок хранения и удаление по запросу | задать сроки; `profile_views` уже живёт 90 дней |

---

## 4. Модель текстовой ИИ-цензуры (S6-R, S7-R)

Подробное описание всей цепочки, таблицы и ролей в БД, проверки качества и тестов — в `docs/role-reports/renata-ai-moderation.md`. Здесь короткая версия.

### 4.1. Как работает
```
текст ─► [правила: мат, язык вражды] ─► найдено ─► не публикуется, автор видит причину (HTTP 422)
                │ нет
                ▼
        [нейросеть: вероятность токсичности p]
     p ≥ 0.70 ──► публикуется и уходит модератору во вкладку «ИИ-проверка»
     p < 0.70 ──► публикуется
сервис недоступен ─► публикуется (fail-open), в журнал пишется error
```
- Модель: `cointegrated/rubert-tiny-toxicity` (MIT). Запасной режим «только правила» включается переменной `MODERATION_USE_MODEL=0`.
- Пороги 0.80 и 0.70, а также режим `review` задаются переменными окружения без правки кода.
- Текст проверяемых сообщений не хранится. Отклонённые правилами тексты не сохраняются вовсе.

### 4.2. Почему нейросеть сама не блокирует
Оценка на независимых данных (mBERT, конвейер, порог 0.80):

| Набор данных | Точность | Полнота |
|---|---:|---:|
| ru paradetox | 0.63 | 0.24 |
| en Civil Comments | 0.33 | 0.56 |

Точности 0.90 нет ни на одном пороге. Поэтому спорное решение принимает модератор.

**Файлы:**
- сервис: `ai-moderation/` (`moderation/rules.py`, `classifier.py`, `pipeline.py`, `service.py`, `eval/evaluate.py`, Docker);
- сторона сайта: `api/ai_moderation_lib.php`, `api/ai_moderation.php`, `js/ai-moderation-admin.js`.

**Таблица:** `ai_moderation_checks` (`sql/41_ai_moderation.sql`).

### 4.3. Роль базы данных в ИИ-проверке
- В базу пишет только PHP. Python-сервис о базе не знает: получает текст и возвращает решение.
- Таблица `ai_moderation_checks` хранит решение, а не текст. `target_id = NULL` — текст отклонён и в базе не появился. `review_status = 'pending'` ставится только опубликованному спорному тексту.
- Индексы: `(review_status, created_at)` для очереди, `(target_type, target_id)` для поиска проверки объекта, `(created_at)` для сводки.
- Решения модераторов дублируются в `moderation_logs` (`ai_confirm`, `ai_dismiss`). При `confirm` объект удаляется из `posts`, `comments` или `company_comments`.
- Доступ к вкладке определяется в `users`: `is_admin`, `role IN ('admin', 'backoffice', 'moderator')` или `is_platform_admin`, плюс пароль панели `MODERATOR_PANEL_PASSWORD`.

### 4.4. Как проверялось качество
- Только независимые данные: `s-nlp/ru_paradetox_toxicity` (6354 предложения, 1506 токсичных) и случайные 3000 из `google/civil_comments`. Датасет textdetox не взят: модель на нём дообучена.
- `eval/evaluate.py` считает три варианта (правила, нейросеть, конвейер) на порогах 0.5–0.9: точность, полноту, F1, долю ложных срабатываний. Ищет порог с точностью ≥ 0.90 и замеряет скорость.
- Порога с точностью 0.90 нет ни у одной модели, поэтому нейросеть ставит текст в очередь, а блокируют только правила. Очередь с 0.70: нейтральный пост получил 0.56.
- На проде rubert-tiny: на русском точность 0.73 против 0.62 у mBERT, ложных срабатываний 2.7% против 4.8%, в 4 раза быстрее (14 мс против 56).

### 4.5. Сквозной сценарий «Пост с ИИ-проверкой»

| Сценарий | Экран и JS | API | Таблицы | Тест |
|---|---|---|---|---|
| Пост с ИИ-проверкой | панель `feedPanelFeed`, `feed.js`; вкладка «ИИ-проверка», `ai-moderation-admin.js` | `posts.php`, `comments.php` → `ai_moderation_lib.php` → сервис `POST /v1/moderate`; `ai_moderation.php` для модератора | `posts`, `comments`, `ai_moderation_checks` | `ai_moderation_test` (35), Python-тесты (15) |

Порядок проверок при публикации: сначала длина текста (S7-M3), затем лимиты Trust & Safety, затем ИИ-проверка, поэтому слишком длинный текст в сервис не уходит.

---

## 5. Подтверждение

| Результат | Подтверждение |
|---|---|
| Правила, решение, HTTP-сервис | 15 тестов Python в `ai-moderation/tests/` |
| PHP-клиент с поддельным сервисом | `tests/ai_moderation_test.php` — 35/35, повторно после слияния веток спринта 7 |
| Сквозная проверка | Docker, `php -S`, MariaDB 11, браузер: 422 на мат, очередь, fail-open при остановленном контейнере, права 401/403, 375 px |
| Прод (03.12.2026) | обычный текст проходит, мат блокируется, оскорбление 0.97 идёт в очередь, без ключа 401, порт 8077 снаружи закрыт |
| Схема БД | `sql/README.md`, `sql/90_check.sql` |
| Описание и лицензии | `ai-moderation/README.md`, отчёт `docs/sprint7/reports/renata.md` |
| Коммиты | `3d0664f`, `17cd91d` |

Коммиты сделаны с аккаунта тимлида `marvinkhm` с пометкой «зона Ренаты».

Открытые компоненты:
- FastAPI 0.115.6 (MIT);
- Uvicorn 0.34.0 (BSD-3);
- Transformers 4.47.1 (Apache-2.0);
- PyTorch 2.5.1 (BSD-3);
- модели `textdetox/bert-multilingual-toxicity-classifier` (OpenRAIL++) и `cointegrated/rubert-tiny-toxicity` (MIT).

---

## 6. Ограничения и что доработать
- Публикация через сайт и вкладка «ИИ-проверка» под настоящим модератором на проде не проверены.
- Качество на реальных постах Mendflow не измерено. Первая метрика — доля подтверждённых модератором отметок (`review_precision`).
- Мягкие оскорбления модель пропускает; rubert-tiny только русская, английскую токсичность ловят лишь правила.
- Не проверяются посты проектов, статьи и личные сообщения.
- Памяти на сервере мало: после запуска свободно около 233 МБ.
- По БД: единая схема в `sql/`, индексы для аналитики, бэкап перед миграциями.
