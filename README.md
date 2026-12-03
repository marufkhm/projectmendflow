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

### Сторонние компоненты (добавлено в Sprint 7)

| Компонент | Версия | Лицензия | Где | Ссылка |
|-----------|--------|----------|-----|--------|
| qrcode-generator (Kazuhiko Arase) | 1.4.4 | MIT | QR-код отметки на мероприятии, `js/event-checkin.js` | https://github.com/kazuhikoarase/qrcode-generator |
| Google Gemini API | `gemini-3.5-flash-lite` (настраивается) | коммерческий API, условия Google | Расшифровка голосовых по кнопке «Текст», `api/voice_notes_lib.php` | https://ai.google.dev/gemini-api/docs/audio |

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

## Не коммитить

`.env`, `uploads/*`, `.git/`
