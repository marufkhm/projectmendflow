# Агенты-персоны: нагрузочный и QA-прогон (S7-M2)

`swarm.mjs` запускает N агентов, каждый — отдельный пользователь, который ходит по настоящему HTTP API Mendflow и проверяет инварианты. Подробно о персонах, оракулах и результатах: `docs/sprint-7-maruf.md`.

Только локальная база или тестовый стенд: агенты создают пользователей, посты и переписку. Без `--allow-remote` скрипт работает только с localhost.

## Стенд

`.env` (не коммитится):
```
DB_HOST=127.0.0.1
DB_USER=...
DB_PASS=...
DB_NAME=mendflow_qa
APP_ENV=development
MAIL_SHOW_CODE=1                 # код подтверждения в ответе регистрации
TRUSTED_PROXIES=127.0.0.1,::1    # у каждого агента свой IP в X-Forwarded-For
```
```bash
PHP_CLI_SERVER_WORKERS=16 php -S localhost:8137 scripts/dev_router.php
```

## Запуск

```bash
node scripts/agents/swarm.mjs --base http://localhost:8137 --agents 250 --duration 180 --out reports/sprint7/my-run
```

| Параметр | По умолчанию | Смысл |
|---|---|---|
| `--agents` | 250 | число агентов |
| `--duration` | 180 | секунд работы после регистрации |
| `--ramp` | 30 | за сколько секунд стартуют все агенты |
| `--think` | 1500 | средняя пауза между действиями, мс |
| `--adversarial` | 0.1 | доля «злоумышленников» |
| `--seed` | 7 | зерно: тот же seed — те же персоны и решения |
| `--brain` | rule | `llm` — тексты пишет LLM (`AGENT_LLM_URL`, `AGENT_LLM_KEY`, `AGENT_LLM_MODEL`, OpenAI-совместимый API) |
| `--llm-budget` | 300 | максимум вызовов LLM за прогон |

Результат: `summary.json` (сводка, эндпоинты, нарушения, 5xx, нагрузка по секундам), `violations.jsonl`, `report.md`.
Зависимостей нет, нужен Node 18+.
