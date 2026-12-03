# SQL — порядок сборки

Папка заменяет разрозненные `*.sql` в корне репозитория.

## Новая база

```bash
mysql -u mendflow -p mendflow < sql/00_schema.sql
```

## Живая база (users уже есть)

```bash
mysql -u mendflow -p mendflow < sql/10_upgrade_existing.sql
mysql -u mendflow -p mendflow < sql/20_friendships.sql   # если ошибка Unknown column status
mysql -u mendflow -p mendflow < sql/90_check.sql
```

## Файлы

| Файл | Когда |
|------|--------|
| `00_schema.sql` | Пустая БД. Полная схема по спринтам 1→19 |
| `10_upgrade_existing.sql` | Production без DROP TABLE |
| `20_friendships.sql` | Старая схема `user1_id` → `sender_id` / `status` |
| `30_growth.sql` | «Развитие»: таблицы `pd_*` (спринт 1). `api/growth.php` применяет файл сам при первом запросе, стартовая карта PM — `api/growth_seed_lib.php` |
| `31_growth_sprint2.sql` | Спринт 2: кейсы, жалобы, поля источника. Статусы `pd_items` `draft/reviewed/flagged` → `probation/live/hidden` переносит `growthMigrateItemStatus()` без удаления строк |
| `32_growth_sprint3.sql` | Спринт 3: путь по теме, мини-тесты, план недели, рефлексия, заявки уровня, очередь проверки |
| `33_growth_sprint4.sql` | Спринт 4: согласие на данные и отдельно на ИИ, состав мини-теста |
| `34_growth_sprint5.sql` | Спринт 5: обезличенные реплики наставника. Полнотекст каталога добавляет `growthEnsureSprint5Search()` |
| `38_support.sql` | Помощник поддержки: обращения для панели модерации |
| `39_friend_recommendations.sql` | Рекомендации друзей: заходы на профили и учёт показов |
| `41_ai_moderation.sql` | Sprint 7, Рената: журнал ИИ-проверки постов и комментариев (без текста сообщений) |
| `42_rec_privacy.sql` | Sprint 6, Маруф: отказ от учёта активности, «Не интересно», источник заявки |
| `43_polls.sql` | Sprint 6, Аделя: опросы в ленте |
| `44_sessions.sql` | Sprint 6, Абылай: устройства сессий и известные устройства |
| `45_trust_safety.sql` | Sprint 7, Абылай: Trust & Safety — регистрации, срабатывания защиты, решения модератора |
| `46_event_checkins.sql` | Sprint 7, Аделя: QR-отметка на мероприятии. Таблицы создаёт и `api/event_checkin_lib.php` |
| `47_voice_notes.sql` | Sprint 7, Аделя: голосовые в чате и журнал расшифровок. Таблицы создаёт и `api/voice_notes_lib.php` |
| `90_check.sql` | Диагностика (`./db-check.sh`) |
| `91_reset_email_verification.sql` | Только тест: сброс `email_verified_at` |

Все файлы идемпотентны (можно запускать повторно). Проверено на MariaDB 11: новая БД (`00` → `10` → `20` → `90`) и старая БД из прежнего `install.sql` (`10` → `20`) дают одинаковый набор колонок.

Таблицы фич (статьи, курсы, вакансии, модерация и др.) API создаёт само при первом запросе — список в конце `00_schema.sql`.

Удалены из корня (есть в истории git): `install.sql`, `mendflow_schema.sql`, `check_database.sql`, `migration.sql`, `migration_v2.sql`, `migration_friendships.sql`, `migration_users_profile.sql`, `uni_*_migration.sql`, `university_migration.sql`, `uni_all_migration.sql` (был DROP TABLE), `events_migration.sql`, `projects_migration.sql`, sprint-миграции 5–19, `migration_resource_*.sql`, `migration_feed_ranking.sql`, `fix_missing_core_tables.sql`, `reset_email_verification.sql`.
