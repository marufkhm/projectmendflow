# Mendflow — контракты API (счастливый путь)

Базовый URL: `https://mendflow.us/api/`. Тело запросов и ответов — JSON.
Авторизация: заголовок `Authorization: Bearer <token>` (альтернатива — `X-Auth-Token`).
Ошибки: HTTP-код 4xx/5xx и тело `{"error": "..."}`.

## Регистрация и вход

### POST `register.php`

```json
{ "firstName": "Иван", "lastName": "Петров", "email": "ivan@example.com", "password": "..." }
```

`200` — токен **не выдаётся**, нужен код из письма:

```json
{ "success": true, "requires_verification": true, "email_verified": false, "email": "ivan@example.com", "message": "..." }
```

Ошибки: `400` пустые поля / формат email / слабый пароль, `409` email занят, `429` > 15 попыток в час.
Аналоги для других ролей: `register-company.php`, `register-university.php`.

### POST `verify-email.php`

```json
{ "email": "ivan@example.com", "code": "123456" }
```

`200`:

```json
{ "success": true, "email_verified": true, "token": "...", "user": { "id": 1, "first_name": "Иван" }, "message": "Email подтверждён!" }
```

Ошибки: `400` неверный или просроченный код, `429` слишком много попыток.
Повторная отправка кода: `resend-verification.php`.

### POST `login.php`

```json
{ "email": "ivan@example.com", "password": "..." }
```

`200`: `{ "success": true, "token": "...", "user": { ... } }`

Ошибки: `401` неверные данные, `403` email не подтверждён (`requires_verification: true`, код отправлен повторно), `403` аккаунт заблокирован (`banned: true`), `429` > 40 попыток за 15 минут.

### POST `session.php` (auth)

`{ "action": "cookie" }` — HttpOnly-cookie `mf_token` для SSE (EventSource не шлёт заголовки). Обычный API cookie не принимает, токен в URL (`?token=`) не принимается нигде.

`{ "action": "logout" }` — удаляет текущую сессию на сервере и cookie. `200`: `{ "success": true }`.

## Лента

### GET `posts.php?page=1&mode=recommendations`

`mode`: `mixed` (по умолчанию) | `friends` | `subscriptions` | `recommendations`.

`200`: `{ "posts": [ { "id": 10, "content": "...", "author": { ... }, "likes_count": 3 } ], "page": 1, "has_more": true }`

Один пост: `GET posts.php?single=1&id=10` → `{ "post": { ... } }`.

### POST `posts.php` (auth)

```json
{ "content": "Текст", "image": null, "post_type": "post" }
```

`post_type`: `post` | `discussion` | `article`. `200`: `{ "post": { ... } }`. Ошибка: `400` пустой текст.

### DELETE `posts.php?id=10` (auth)

`200`: `{ "success": true }`. Ошибка: `403` не автор.

### POST `post_signals.php` (auth)

```json
{ "action": "batch", "signals": [ { "post_id": 10, "impression": 1, "click": 0, "read_ms": 5400, "watch_ms": 0 } ] }
```

`200`: `{ "success": true, "count": 2 }`. Не более 40 сигналов за запрос.

## Проекты

### POST `projects.php` (auth)

```json
{ "action": "create", "title": "Mendflow", "description": "...", "category": "other", "tags": ["php", "spa"], "is_public": 1 }
```

`200`: `{ "project": { ... }, "seed": { ... } }`. Ошибка: `400` нет названия.

### GET `projects.php?action=...`

| action | Ответ |
|---|---|
| `explore` | `{ "projects": [...] }` |
| `recommended` | `{ "projects": [...] }` |
| `my` | `{ "projects": [...] }` |
| `detail&id=5` | `{ "project": { ... } }`; `404` нет проекта, `403` закрытый |
| `members&id=5` | `{ "members": [...] }` |

Заявка в команду: `POST projects.php` `{ "action": "join_request", "project_id": 5 }`.
Публичная страница: `GET /p/{slug}` (SEO-обёртка `p.php` + SPA).

## Вакансии

### GET `jobs.php?action=list`

`200`: `{ "vacancies": [...] }`. Детали: `action=detail&id=7` → `{ "vacancy": { ... } }`.

### POST `jobs.php` — компания (auth)

```json
{ "action": "create", "title": "Junior PHP", "description": "..." }
```

`200`: `{ "success": true, "vacancy": { ... } }`. Ошибки: `400` нет title, `403` компания не верифицирована (вакансия сохраняется черновиком).

### POST `jobs.php` — отклик студента (auth)

```json
{ "action": "apply", "id": 7, "message": "Здравствуйте!" }
```

`200`: `{ "success": true, "application_id": 12 }`; к отклику прикладывается снимок резюме.
Ошибки: `400` вакансия закрыта, `403` недоступна для профиля, `409` уже откликнулся.

## Развитие (спринт 8)

### GET `growth.php?action=privacy` (auth)

Сводка согласий и флага «видно преподавателю»:

```json
{
  "privacy": {
    "data_ok": true,
    "ai_ok": false,
    "portfolio_ok": false,
    "teacher_visible": false,
    "note": "ai_ok — согласие на трансграничную передачу…",
    "consent": { "data_ok": 1, "ai_ok": 0, "portfolio_ok": 0 }
  }
}
```

### POST `growth.php` — согласия

```json
{ "action": "consent", "data_ok": true, "ai_ok": false, "portfolio_ok": false }
```

`ai_ok` = трансграничная передача зарубежному ИИ. Без него квизы, план и повторения считаются локально.
`portfolio_ok` — можно публиковать итоги в портфолио. Удаление: `{ "action": "delete_my_data" }`.

### GET `growth_admin.php` — панель качества (staff)

| action | Ответ |
|---|---|
| `quality` | ворота, квоты, `metrics`, `pilot_day`, `sample` (20 заданий), `checklist_open`, `pilot` |
| `metrics` | жалобы/1000, калибровка, перенос, retired_30d + день пилота |
| `sample` | выборка на просмотр (`seed` опционально) |
| `pilot` | `pd_pilot_settings` + полный чек-лист 152-ФЗ |
| `checklist` | чек-лист и открытые пункты |

CLI без БД/LLM: `php api/growth_pilot_day.php [learners] [grades] [models]`.
Документы: `docs/growth-152-checklist.md`, `docs/growth-pilot-plan.md`, `docs/growth-model-review.md`.

## Модерация

### GET `admin.php?action=overview&days=7|30|91` — данные экрана «Обзор» (модератор и пароль панели)

Другое значение `days` заменяется на 30. Только агрегаты. Значение `null` означает, что таблицы нет, это не ноль.

```json
{
  "period": { "days": 30, "bucket_days": 1, "from": "2026-10-06", "effective_from": "2026-11-02", "today": "2026-11-04", "platform_start": "2026-11-02", "delta_available": false },
  "test_environment": true,
  "buckets": [{ "from": "2026-11-02", "to": "2026-11-02" }],
  "kpi": { "registrations": { "value": 7, "prev": null } },
  "series": { "registrations": [6], "active_users": [4], "activity": {}, "reports_by_status": {}, "tickets": [0], "mod_actions": [0], "ai_calls": {} },
  "breakdowns": { "report_reasons": [], "report_targets": [], "mod_actions": [], "sections": [] },
  "funnel": [{ "key": "registered", "value": 7 }],
  "ai_tokens": 0,
  "queue": [{ "key": "reports_new", "count": 1, "oldest_at": "2026-11-03T21:44:37Z" }],
  "totals": {}
}
```
