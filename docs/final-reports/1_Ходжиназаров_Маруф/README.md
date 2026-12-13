# Ходжиназаров Маруф — код и материалы

Роль: тимлид; архитектура и серверная часть.

В этой папке: итоговый отчёт (Word и PDF), слайды своей части презентации, диаграммы. Ниже — файлы кода участника в репозитории; ссылки ведут на актуальную версию в ветке main.

## Архитектура, общее ядро, выкладка

| Файл | Строк |
|---|---:|
| [api/db.php](https://github.com/marufkhm/projectmendflow/blob/main/api/db.php) | 1166 |
| [api/config.php](https://github.com/marufkhm/projectmendflow/blob/main/api/config.php) | 477 |
| [api/llm_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/llm_lib.php) | 408 |
| [js/boot.js](https://github.com/marufkhm/projectmendflow/blob/main/js/boot.js) | 389 |
| [js/api-base.js](https://github.com/marufkhm/projectmendflow/blob/main/js/api-base.js) | 363 |
| [scripts/dev_router.php](https://github.com/marufkhm/projectmendflow/blob/main/scripts/dev_router.php) | 24 |
| [deploy-gcp.sh](https://github.com/marufkhm/projectmendflow/blob/main/deploy-gcp.sh) | 80 |
| [check-server-ready.sh](https://github.com/marufkhm/projectmendflow/blob/main/check-server-ready.sh) | 250 |

## Рекомендации друзей; ускорение чтения данных умной ленты в Спринте 7 (саму ленту в Спринте 3 сделал Абылай)

| Файл | Строк |
|---|---:|
| [api/friend_recommendations.php](https://github.com/marufkhm/projectmendflow/blob/main/api/friend_recommendations.php) | 651 |
| [api/rec_settings_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/rec_settings_lib.php) | 98 |
| [api/rec_metrics_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/rec_metrics_lib.php) | 56 |
| [api/feed_ranking.php](https://github.com/marufkhm/projectmendflow/blob/main/api/feed_ranking.php) | 471 |
| [api/post_signals.php](https://github.com/marufkhm/projectmendflow/blob/main/api/post_signals.php) | 57 |
| [js/feed-ranking.js](https://github.com/marufkhm/projectmendflow/blob/main/js/feed-ranking.js) | 169 |
| [scripts/rec_metrics.php](https://github.com/marufkhm/projectmendflow/blob/main/scripts/rec_metrics.php) | 24 |
| [sql/39_friend_recommendations.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/39_friend_recommendations.sql) | 21 |
| [sql/42_rec_privacy.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/42_rec_privacy.sql) | 12 |

## Раздел «Сеть»

| Файл | Строк |
|---|---:|
| [api/network.php](https://github.com/marufkhm/projectmendflow/blob/main/api/network.php) | 188 |
| [js/network-filters.js](https://github.com/marufkhm/projectmendflow/blob/main/js/network-filters.js) | 178 |

## Помощник поддержки

| Файл | Строк |
|---|---:|
| [api/support.php](https://github.com/marufkhm/projectmendflow/blob/main/api/support.php) | 272 |
| [api/support_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/support_lib.php) | 592 |
| [js/help.js](https://github.com/marufkhm/projectmendflow/blob/main/js/help.js) | 400 |
| [sql/38_support.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/38_support.sql) | 39 |

## Голосовое управление

| Файл | Строк |
|---|---:|
| [js/voice.js](https://github.com/marufkhm/projectmendflow/blob/main/js/voice.js) | 398 |
| [js/voice-intents.js](https://github.com/marufkhm/projectmendflow/blob/main/js/voice-intents.js) | 166 |
| [css/voice.css](https://github.com/marufkhm/projectmendflow/blob/main/css/voice.css) | 74 |

## Нагрузочная проверка (250 агентов)

| Файл | Строк |
|---|---:|
| [scripts/agents/swarm.mjs](https://github.com/marufkhm/projectmendflow/blob/main/scripts/agents/swarm.mjs) | 477 |
| [reports/sprint7/](https://github.com/marufkhm/projectmendflow/tree/main/reports/sprint7/) | папка, 7 файлов |

## Тесты

| Файл | Строк |
|---|---:|
| [tests/friend_recommendations_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/friend_recommendations_test.php) | 311 |
| [tests/feed_ranking_batch_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/feed_ranking_batch_test.php) | 64 |
| [tests/network_filters_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/network_filters_test.php) | 67 |
| [tests/support_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/support_test.php) | 293 |
| [tests/support_api_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/support_api_test.php) | 245 |
| [tests/support_llm_eval.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/support_llm_eval.php) | 140 |
| [tests/voice_intents_test.mjs](https://github.com/marufkhm/projectmendflow/blob/main/tests/voice_intents_test.mjs) | 68 |
| [tests/s7_regression_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/s7_regression_test.php) | 122 |
