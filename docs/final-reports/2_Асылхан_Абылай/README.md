# Асылхан Абылай — код и материалы

Роль: безопасность платформы; full stack.

В этой папке: итоговый отчёт (Word и PDF), слайды своей части презентации, диаграммы. Ниже — файлы кода участника в репозитории; ссылки ведут на актуальную версию в ветке main.

## Регистрация и защита от ботов (Trust & Safety)

| Файл | Строк |
|---|---:|
| [api/trust_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/trust_lib.php) | 591 |
| [api/trust.php](https://github.com/marufkhm/projectmendflow/blob/main/api/trust.php) | 79 |
| [api/data/disposable_email_domains.txt](https://github.com/marufkhm/projectmendflow/blob/main/api/data/disposable_email_domains.txt) | 60 |
| [js/trust-admin.js](https://github.com/marufkhm/projectmendflow/blob/main/js/trust-admin.js) | 144 |
| [css/trust-safety.css](https://github.com/marufkhm/projectmendflow/blob/main/css/trust-safety.css) | 59 |
| [sql/45_trust_safety.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/45_trust_safety.sql) | 34 |

## Код почты, вход, сброс пароля

| Файл | Строк |
|---|---:|
| [api/register.php](https://github.com/marufkhm/projectmendflow/blob/main/api/register.php) | 97 |
| [api/login.php](https://github.com/marufkhm/projectmendflow/blob/main/api/login.php) | 121 |
| [api/verify-email.php](https://github.com/marufkhm/projectmendflow/blob/main/api/verify-email.php) | 59 |
| [api/resend-verification.php](https://github.com/marufkhm/projectmendflow/blob/main/api/resend-verification.php) | 56 |
| [api/forgot-password.php](https://github.com/marufkhm/projectmendflow/blob/main/api/forgot-password.php) | 41 |
| [api/reset-password.php](https://github.com/marufkhm/projectmendflow/blob/main/api/reset-password.php) | 46 |
| [api/auth_email.php](https://github.com/marufkhm/projectmendflow/blob/main/api/auth_email.php) | 266 |

## Сессии и устройства

| Файл | Строк |
|---|---:|
| [api/session.php](https://github.com/marufkhm/projectmendflow/blob/main/api/session.php) | 69 |
| [api/sessions_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/sessions_lib.php) | 153 |
| [js/sessions.js](https://github.com/marufkhm/projectmendflow/blob/main/js/sessions.js) | 82 |
| [sql/44_sessions.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/44_sessions.sql) | 14 |

## Умная лента, Спринт 3: сбор сигналов и формула (в Спринте 7 Маруф ускорил чтение данных)

| Файл | Строк |
|---|---:|
| [api/feed_ranking.php](https://github.com/marufkhm/projectmendflow/blob/main/api/feed_ranking.php) | 471 |
| [api/post_signals.php](https://github.com/marufkhm/projectmendflow/blob/main/api/post_signals.php) | 57 |
| [js/feed-ranking.js](https://github.com/marufkhm/projectmendflow/blob/main/js/feed-ranking.js) | 169 |

## Заголовки безопасности

| Файл | Строк |
|---|---:|
| [deploy/nginx-security-headers.conf](https://github.com/marufkhm/projectmendflow/blob/main/deploy/nginx-security-headers.conf) | 30 |

## Кнопка «?»

| Файл | Строк |
|---|---:|
| [js/help-fab.js](https://github.com/marufkhm/projectmendflow/blob/main/js/help-fab.js) | 46 |

## Тесты

| Файл | Строк |
|---|---:|
| [tests/trust_safety_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/trust_safety_test.php) | 283 |
| [tests/security_regression_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/security_regression_test.php) | 278 |
| [tests/password_reset_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/password_reset_test.php) | 74 |
