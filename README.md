# Mendflow

Студенческая социальная и карьерная платформа.

- Сайт: https://mendflow.us
- Стек: SPA (`index.html`) + PHP API + MariaDB
- Сервер: Google Cloud, nginx + PHP-FPM

## Что используется

| Путь | Назначение |
|------|------------|
| `index.html` | Приложение (UI и клиентская логика) |
| `style.css`, `mobile.css` | Стили |
| `js/` | Скрипты, которые подключены из `index.html` |
| `api/` | PHP API |
| `sql/` | Схема БД (`sql/README.md`) |
| `p.php`, `sitemap.php`, `robots.txt` | Публичные страницы проектов `/p/{slug}` |
| `uploads/` | Файлы пользователей (не коммитить) |
| `deploy/` | nginx и одноразовые фиксы на сервере |
| `ai-moderation/` | Сервис ИИ-модерации постов и комментариев (Python, Docker). Запуск, оценка качества и лицензии — в `ai-moderation/README.md` |

## Локально

1. Скопируйте `.env.example` → `.env` и заполните БД и `RESEND_API_KEY`.
2. Поднимите PHP + MariaDB (или откройте папку через nginx/PHP-FPM).
3. Новая база: `sql/00_schema.sql`. Живая: `sql/10_upgrade_existing.sql`.

## Деплой на production

```bash
./check-server-ready.sh          # должно быть OK
./deploy-gcp.sh "что изменилось" # commit + push + pull на VM
```

Не перезаписывайте на сервере `.env` и `uploads/`.

ИИ-модерация запускается отдельно: `cd ai-moderation && MODERATION_API_KEY=... docker compose up -d --build`, затем в `.env` сайта задать `AI_MODERATION_URL` и `AI_MODERATION_KEY`. Без них посты публикуются без проверки.

## Не коммитить

`.env`, `uploads/*`, `.git/`
