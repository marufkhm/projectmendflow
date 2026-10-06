# 152-ФЗ: чек-лист модуля «Развитие»

Кодовый источник правды: `growthFz152Checklist()` в `api/growth_pilot_lib.php`.
Панель качества (`growth_admin.php?action=quality`) показывает только открытые пункты.

## Закрыто в продукте

| id | Что сделано |
|---|---|
| `consent_data` | Согласие на обработку ответов (`data_ok`) — без него ответы не пишутся |
| `consent_ai_crossborder` | Отдельное `ai_ok` = трансграничная передача зарубежному ИИ; без него квизы/план/повторения локально |
| `teacher_visible` | Флаг «видно преподавателю» в группе (`consent_visible` / `group_consent`) |
| `portfolio_publish` | Отдельное `portfolio_ok` + `portfolio_at` в `pd_consents` |
| `delete_my_data` | Кнопка «Удалить мои данные» → POST `delete_my_data` |
| `access_log` | Журнал доступа преподавателя к карточке студента |
| `anonymize_prompt` | Имя, почта и id не уходят в промпт |

## Ещё открыто (вне кода)

| id | Кто | Что нужно |
|---|---|---|
| `lawyer_crossborder` | юрист | Подтвердить трансграничную передачу ответов (Groq / Gemini / Mistral) |
| `backup_rollback` | ops | Бэкап стенда + прогон `sql/37_growth_sprint8_rollback.sql.example` |
| `pilot_group_date` | ops | Согласовать пилотную группу и дату; выставить `pd_pilot_settings` |

## Как проверить локально

```bash
php tests/growth_sprint8_test.php
php api/growth_pilot_day.php 40 1 2
```

Миграция: `sql/37_growth_sprint8.sql` (или через `ensureGrowthSchema`).
Откат только на стенде после бэкапа — см. пример rollback.
