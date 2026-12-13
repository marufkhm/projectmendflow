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
| `scripts/agents/` | Нагрузочный и QA-прогон агентами-персонами, только локально (`scripts/agents/README.md`) |
| `scripts/dev_router.php` | Роутер для локального `php -S` |

## Trust & Safety: фейки и боты

Защита от ботов и фейковых аккаунтов (Sprint 7, Абылай). Подробно: `docs/trust-safety.md`, проверки: `TESTING.md`.

- Регистрация: поле-ловушка, подписанный одноразовый токен формы (не быстрее 3 секунд), запрет одноразовой почты.
- Лимиты на аккаунт для постов, комментариев, сообщений и заявок в друзья, строже для новых и подозрительных; запрет одного текста больше 3 раз в час.
- Оценка риска 0–100 по объяснимым правилам и вкладка «Модерация → Фейки и боты». Банит только модератор.
- Сторонних библиотек нет: PHP, MariaDB, ванильный JS. Список одноразовых доменов составлен вручную.

### Сторонние компоненты (добавлено в Sprint 7)

| Компонент | Версия | Лицензия | Где | Ссылка |
|-----------|--------|----------|-----|--------|
| qrcode-generator (Kazuhiko Arase) | 1.4.4 | MIT | QR-код отметки на мероприятии, `js/event-checkin.js`; подключена с unpkg с проверкой целостности (SRI) | https://github.com/kazuhikoarase/qrcode-generator |
| Leaflet | 1.9.4 | BSD-2-Clause | Карта мероприятий, `js/events-map.js`; подключена с unpkg с проверкой целостности (SRI) | https://github.com/Leaflet/Leaflet |
| Google Gemini API | `gemini-3.5-flash-lite` (настраивается) | коммерческий API, условия Google | Расшифровка голосовых по кнопке «Текст», `api/voice_notes_lib.php` | https://ai.google.dev/gemini-api/docs/audio |
| Web Speech API (`SpeechRecognition`, `speechSynthesis`) | встроен в браузер | API браузера, без библиотек и ключей | Голосовое управление и диктовка, `js/voice.js` | https://developer.mozilla.org/docs/Web/API/Web_Speech_API |

Голосовое управление (Sprint 7) работает на встроенных в браузер Web Speech API (`SpeechRecognition`, `speechSynthesis`): сторонних библиотек и ключей нет. В Chrome и Edge распознавание речи выполняет облачный сервис производителя браузера; это указано в панели голосового управления.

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
