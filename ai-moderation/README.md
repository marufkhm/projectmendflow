# ИИ-модерация постов и комментариев (Рената, S6-R1…R4 → S7)

Проверяет текст нового поста и комментария до публикации. Работает как отдельный сервис на Python рядом с PHP.

```
текст ─► [правила: мат, язык вражды] ─► найдено ─► не публикуется, автор видит причину
                │ нет
                ▼
        [нейросеть: вероятность токсичности p]
                │
     p ≥ 0.70 ──┴──► публикуется и попадает модератору во вкладку «ИИ-проверка»
     p < 0.70 ─────► публикуется
сервис недоступен ─► публикуется (fail-open), в журнал пишется error
```

## Файлы

| Путь | Что |
|---|---|
| `moderation/rules.py` | Нормализация и правила (уровень 1) |
| `moderation/classifier.py` | Нейросеть Hugging Face (уровень 2) |
| `moderation/pipeline.py` | Решение: `approved`, `needs_review`, `rejected`, `error` |
| `service.py` | HTTP-сервис FastAPI: `GET /health`, `POST /v1/moderate` |
| `app.py` | Демо на Streamlit (исходный интерфейс Ренаты) |
| `eval/evaluate.py` | Оценка качества (S7-R2), результаты в `eval/results/` |
| `tests/` | Тесты правил, решения и HTTP-сервиса |
| `Dockerfile`, `docker-compose.yml` | Запуск на сервере |
| `../api/ai_moderation_lib.php` | PHP-клиент, журнал, очередь, решения модератора |
| `../api/ai_moderation.php` | API вкладки «ИИ-проверка» (права модератора и пароль панели) |
| `../js/ai-moderation-admin.js`, `../css/ai-moderation.css` | Вкладка в панели модерации |
| `../sql/41_ai_moderation.sql` | Таблица `ai_moderation_checks` |
| `../tests/ai_moderation_test.php` | PHP-тест с поддельным сервисом |

Точки подключения в общих файлах помечены `S7-R3` / `S7-R4`: `api/posts.php`, `api/comments.php`, `index.html`, `js/app.js`.

## Запуск

**Сколько нужно памяти** (замер в Linux-контейнере, `VmHWM` — пик):

| Режим | Память в работе | Пик | Время ответа |
|---|---|---|---|
| mBERT (по умолчанию) | ~470 МБ | — | p50 56 мс |
| `MODERATION_MODEL=cointegrated/rubert-tiny-toxicity` | ~257 МБ | 384 МБ | 15–19 мс |
| `MODERATION_USE_MODEL=0` (только правила) | ~38 МБ | 55 МБ | < 3 мс |

Для сервера с 1 ГБ памяти (GCP e2-micro): rubert-tiny и `MODERATION_MEM_LIMIT=500m`.
Если памяти всё равно не хватит, `MODERATION_USE_MODEL=0`.

**Сервер (одна команда):**
```bash
cd ai-moderation
MODERATION_API_KEY=<случайная строка> docker compose up -d --build
curl -s 127.0.0.1:8077/health          # {"ok":true,"model_loaded":true,...}
```
В `.env` сайта: `AI_MODERATION_URL=http://127.0.0.1:8077`, `AI_MODERATION_KEY=<та же строка>`.
Сервис слушает только `127.0.0.1`. Первый запуск скачивает модель (~0.7 ГБ) в том `hf-models`.
Образ ~0.9 ГБ, сервис с mBERT занимает ~470 МБ памяти. `MODERATION_API_KEY` нужен и для `docker compose stop/start`:
без него compose завершается с ошибкой, ничего не остановив.

**Локально без Docker:**
```bash
cd ai-moderation
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
MODERATION_ALLOW_NO_KEY=1 .venv/bin/uvicorn service:app --port 8077
.venv/bin/streamlit run app.py          # демо-интерфейс
```

**Тесты:**
```bash
cd ai-moderation && .venv/bin/python -m unittest discover -s tests          # 15 тестов
APP_ENV=development DB_HOST=... DB_USER=... DB_PASS=... DB_NAME=... php tests/ai_moderation_test.php   # из корня, 35 проверок
```

## Настройки

| Переменная | По умолчанию | Где | Смысл |
|---|---|---|---|
| `MODERATION_API_KEY` | — (обязательно) | сервис | Ключ в заголовке `X-Api-Key` |
| `MODERATION_MODEL` | `textdetox/bert-multilingual-toxicity-classifier` | сервис | Модель Hugging Face |
| `MODERATION_THRESHOLD` | `0.80` | сервис | `p ≥` порога → `rejected` |
| `MODERATION_REVIEW_MARGIN` | `0.10` | сервис | `p ≥ порог − margin` → `needs_review` |
| `MODERATION_USE_MODEL` | `1` | сервис | `0`: только правила, нейросеть не загружается (запасной режим) |
| `MODERATION_MEM_LIMIT` | `2g` | compose | Предел памяти контейнера |
| `AI_MODERATION_URL` | пусто (выключено) | PHP | Адрес сервиса |
| `AI_MODERATION_TIMEOUT_MS` | `2500` | PHP | Сколько ждать ответа |
| `AI_MODERATION_MODEL_ACTION` | `review` | PHP | `review`: отмеченное нейросетью публикуется и идёт в очередь; `block`: не публикуется |

## Оценка качества (S7-R2)

`python eval/evaluate.py --model textdetox/bert-multilingual-toxicity-classifier`, seed 42, CPU Apple M-серии.
rubert-tiny: `--model cointegrated/rubert-tiny-toxicity --skip-en` в Linux-контейнере сервиса (модель только русская,
английский набор для неё не считался).
Полные числа и все пороги: `eval/results/*.json`. «Конвейер» = правила ИЛИ нейросеть ≥ порога.

**Почему не датасет textdetox:** по карточке модели она дообучена на всём `textdetox/multilingual_toxicity_dataset`,
включая тестовую часть. Проверка на нём завысила бы результат.

| Набор | Что | Точность | Полнота | F1 | Ложные срабатывания |
|---|---|---|---|---|---|
| ru: `s-nlp/ru_paradetox_toxicity`, 6354 (1506 токсичных) | только правила | 1.00 | 0.009 | — | 0.0% |
| | конвейер, порог 0.70 | 0.62 | 0.25 | 0.35 | 4.8% |
| | конвейер, порог 0.80 | 0.63 | 0.24 | 0.34 | 4.3% |
| | конвейер rubert-tiny, порог 0.70 | 0.73 | 0.23 | 0.35 | 2.7% |
| | конвейер rubert-tiny, порог 0.80 | 0.75 | 0.22 | 0.33 | 2.3% |
| en: `google/civil_comments` test, случайные 3000 (230 токсичных, toxicity ≥ 0.5) | только правила | 0.58 | 0.03 | — | 0.2% |
| | конвейер, порог 0.70 | 0.32 | 0.62 | 0.42 | 10.7% |
| | конвейер, порог 0.80 | 0.33 | 0.56 | 0.41 | 9.5% |

Время одного запроса (по одному тексту, как в сервисе): ru p50 56 мс / p95 76 мс, en p50 58 мс / p95 155 мс;
rubert-tiny ru p50 14 мс / p95 26 мс.
Через PHP-клиент на живом сервисе: 38–140 мс, мат отсекается правилами за 1–2 мс.

**Сквозная проверка (Docker-образ, `php -S`, MariaDB 11, браузер):** обычный пост опубликован; мат в посте и
комментарии → HTTP 422 с причиной; оскорбления без мата (0.997 и 0.998) опубликованы и попали в очередь;
«Мы страхуем риски» опубликован; сервис остановлен → пост опубликован за 0.02 с, в журнале `error`.
Вкладка: сводка, фильтры, «Ложная тревога», «Нарушение: удалить» (пост удалён, повторное решение → 409),
ширина 375 px без горизонтальной прокрутки. Права: без токена 401, студент 403, модератор без пароля панели 403.
Нейтральный пост «Кто идёт на хакатон в субботу? Ищу фронтендера.» получил 0.56: при пороге очереди 0.50 он стал бы
ложной тревогой, поэтому очередь начинается с 0.70.

**Выводы:**
- Ни на одном пороге точность не достигает 0.90 (скрипт ищет такой порог и не находит). Поэтому нейросеть
  не блокирует сама, а ставит текст в очередь модератору (`AI_MODERATION_MODEL_ACTION=review`).
  Блокируют только правила.
- На русском модель ловит явные оскорбления («ты тупой неудачник» — 0.997), но пропускает мягкие
  («глупая, без причины» — 0.014). В наборе paradetox таких мягких примеров большинство.
- Английские «ложные» срабатывания правил — настоящая брань («shit», «bitching», «dumbass»), которую
  разметчики Civil Comments не сочли токсичной. Это разница в определении, а не ошибка шаблонов.

**Ограничения (честно):**
- Происхождение предложений `ru_paradetox_toxicity` в карточке не указано: пересечение с обучающими данными
  модели исключить нельзя. Набор — перефразы, а не обычные посты.
- Данных Mendflow в оценке нет: точность на реальных постах покажет вкладка «ИИ-проверка»
  (доля подтверждённых модератором, поле `review_precision`).
- `cointegrated/rubert-tiny-toxicity` на русском точнее mBERT (0.73 против 0.62 при пороге 0.70, ложных срабатываний
  2.7% против 4.8%) при почти той же полноте. Но она только русская: английскую токсичность ловят лишь правила.
  Обучена на русских комментариях (2ch, ok.ru и др.): пересечение с `ru_paradetox_toxicity` исключить нельзя.
  На macOS torch 2.5.1 падает с Bus error, поэтому оценивалась в Linux-контейнере.
- Окно подтверждения у кнопки «Нарушение: удалить» (`confirm()`) встроенный браузер проверки не показывает;
  само действие проверено тем же запросом из страницы и PHP-тестом.
- `textdetox/xlmr-large-toxicity-classifier` (выбор по умолчанию в исходном `app.py`) не оценивалась: ~1–2 ГБ,
  на сервере может не хватить памяти. Сравнение — задача на следующий спринт.

## Что изменено относительно исходного `app.py` (S6-R1)

Исходная логика Ренаты (двухуровневый конвейер, нормализация, маскирование, Streamlit) сохранена. Доработки:

1. **Ложные срабатывания правил:** «Мы страхуем риски», «застрахуйте», «Fukushima», «Slutsk» блокировались.
   Приставки к «ху…» перечислены явно, английские шаблоны сужены.
2. **Обходы, которые обещал docstring, но не ловил код:** «х у й», «х.у.й», «f.u.c.k», «м у д а к»,
   «asssshole», «пиzдец», «пи3дец».
3. **Fail-closed → fail-open в Mendflow:** при недоступной модели посты не блокируются (план S6-R3).
   В демо осталось fail-closed.
4. **HTTP-сервис** вместо импорта из Streamlit: ключ доступа, лимит длины, загрузка модели при старте,
   технические ошибки не уходят клиенту, текст запросов не логируется.
5. **Модели:** поддержка многометочных моделей (rubert-tiny), блокировка на время вызова, ограничение
   числа кусков у длинных текстов, по умолчанию лёгкая mBERT вместо XLM-R Large.
6. **Тесты и оценка:** их не было.

## Открытые компоненты

| Компонент | Версия | Лицензия | Ссылка |
|---|---|---|---|
| FastAPI | 0.115.6 | MIT | https://github.com/fastapi/fastapi |
| Uvicorn | 0.34.0 | BSD-3-Clause | https://github.com/encode/uvicorn |
| Pydantic | 2.10.4 | MIT | https://github.com/pydantic/pydantic |
| Transformers | 4.47.1 | Apache-2.0 | https://github.com/huggingface/transformers |
| PyTorch | 2.5.1 | BSD-3-Clause | https://github.com/pytorch/pytorch |
| SentencePiece | 0.2.0 | Apache-2.0 | https://github.com/google/sentencepiece |
| Streamlit (демо) | 1.41.1 | Apache-2.0 | https://github.com/streamlit/streamlit |
| pandas, pyarrow, httpx (оценка, тесты) | 2.2.3, 18.1.0, 0.28.1 | BSD-3-Clause, Apache-2.0, BSD-3-Clause | pypi.org |
| Модель textdetox/bert-multilingual-toxicity-classifier | — | OpenRAIL++ | https://huggingface.co/textdetox/bert-multilingual-toxicity-classifier |
| Модель textdetox/xlmr-large-toxicity-classifier (опция) | — | OpenRAIL++ | https://huggingface.co/textdetox/xlmr-large-toxicity-classifier |
| Модель cointegrated/rubert-tiny-toxicity (опция) | — | MIT | https://huggingface.co/cointegrated/rubert-tiny-toxicity |
| Датасет s-nlp/ru_paradetox_toxicity (только оценка) | — | OpenRAIL++ | https://huggingface.co/datasets/s-nlp/ru_paradetox_toxicity |
| Датасет google/civil_comments (только оценка) | — | CC0-1.0 | https://huggingface.co/datasets/google/civil_comments |

Модели и датасеты в репозиторий не входят: скачиваются при запуске. Статья о моделях textdetox:
Dementieva et al., *Overview of the Multilingual Text Detoxification Task at PAN 2025*, CLEF 2025 Working Notes.

Код подготовлен с помощью AI-инструмента Claude Code на основе исходного `app.py` Ренаты.
