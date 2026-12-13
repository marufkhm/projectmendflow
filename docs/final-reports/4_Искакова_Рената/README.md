# Искакова Рената — код и материалы

Роль: база данных; ИИ-модерация.

В этой папке: итоговый отчёт (Word и PDF), слайды своей части презентации, диаграммы. Ниже — файлы кода участника в репозитории; ссылки ведут на актуальную версию в ветке main.

## База данных

| Файл | Строк |
|---|---:|
| [sql/00_schema.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/00_schema.sql) | 799 |
| [sql/10_upgrade_existing.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/10_upgrade_existing.sql) | 611 |
| [sql/20_friendships.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/20_friendships.sql) | 166 |
| [sql/90_check.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/90_check.sql) | 237 |
| [sql/README.md](https://github.com/marufkhm/projectmendflow/blob/main/sql/README.md) | 47 |
| [db-check.sh](https://github.com/marufkhm/projectmendflow/blob/main/db-check.sh) | 43 |

## Сервис ИИ-модерации

| Файл | Строк |
|---|---:|
| [ai-moderation/moderation/rules.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/moderation/rules.py) | 163 |
| [ai-moderation/moderation/classifier.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/moderation/classifier.py) | 121 |
| [ai-moderation/moderation/pipeline.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/moderation/pipeline.py) | 111 |
| [ai-moderation/service.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/service.py) | 89 |
| [ai-moderation/Dockerfile](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/Dockerfile) | 22 |
| [ai-moderation/docker-compose.yml](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/docker-compose.yml) | 21 |
| [ai-moderation/requirements.txt](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/requirements.txt) | 7 |
| [ai-moderation/README.md](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/README.md) | 181 |
| [ai-moderation/app.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/app.py) | 221 |

## Оценка качества

| Файл | Строк |
|---|---:|
| [ai-moderation/eval/evaluate.py](https://github.com/marufkhm/projectmendflow/blob/main/ai-moderation/eval/evaluate.py) | 165 |
| [ai-moderation/eval/results/](https://github.com/marufkhm/projectmendflow/tree/main/ai-moderation/eval/results/) | папка, 3 файлов |

## Подключение к сайту и вкладка «ИИ-проверка»

| Файл | Строк |
|---|---:|
| [api/ai_moderation_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/ai_moderation_lib.php) | 350 |
| [api/ai_moderation.php](https://github.com/marufkhm/projectmendflow/blob/main/api/ai_moderation.php) | 55 |
| [js/ai-moderation-admin.js](https://github.com/marufkhm/projectmendflow/blob/main/js/ai-moderation-admin.js) | 169 |
| [css/ai-moderation.css](https://github.com/marufkhm/projectmendflow/blob/main/css/ai-moderation.css) | 39 |
| [sql/41_ai_moderation.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/41_ai_moderation.sql) | 24 |

## Тесты

| Файл | Строк |
|---|---:|
| [ai-moderation/tests/](https://github.com/marufkhm/projectmendflow/tree/main/ai-moderation/tests/) | папка, 2 файлов |
| [tests/ai_moderation_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/ai_moderation_test.php) | 173 |
| [tests/fixtures/ai_moderation_stub.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/fixtures/ai_moderation_stub.php) | 27 |
