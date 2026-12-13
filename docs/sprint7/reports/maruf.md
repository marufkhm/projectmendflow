# Индивидуальный отчёт по финальному спринту

**Название проекта:** Mendflow
**ФИО:** Ходжиназаров Маруф
**Группа:** ИИВЭ
**Роль / зона ответственности:** тимлид; системный архитектор, архитектор кода и серверная часть; ядро рекомендаций (друзья и умная лента) и ядро помощи (помощник поддержки), раздел «Сеть», профиль и приватность, сборка и выкладка; в спринте 7 — голосовое управление (S7-M1), нагрузочный и QA-прогон агентами (S7-M2), исправление найденных ошибок (S7-M3)
**Репозиторий проекта:** https://github.com/marufkhm/projectmendflow

---

## 1. Общая характеристика проекта

Раздел 1 — общий для команды: см. [common-section.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint7/common-section.md). Схема архитектуры: [docs/sprint7/architecture.svg](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint7/architecture.svg).

---

## 2. Индивидуальный вклад и реализованные результаты

### 2.0. Что моё, а что нет

В отчёте много пунктов, потому что у меня две роли: свои функции и работа тимлида. Работа тимлида — сборка и проверка чужих веток, а не их написание. Ниже граница по каждому пункту.

| Что | Чьё | Что делал я |
|---|---|---|
| Ядро рекомендаций (друзья, умная лента), S6-M1…M5 | **моё** | написал целиком |
| Ядро помощи: помощник поддержки и обращения | **моё** | написал целиком |
| S7-M1 голосовое управление, S7-M2 прогон 250 агентов, S7-M3 шесть исправлений | **моё** | написал целиком |
| Архитектура, серверный каркас (`api/db.php`, `verifyToken()`, `mfPublicError()`), выкладка | **моё** | написал и поддерживаю |
| Trust & Safety, вход, код почты, сброс пароля, сессии, заголовки | Абылай | слил ветку, прогнал тесты на слитом коде, перенёс его заголовки в конфиг nginx при выкладке |
| ИИ-модерация: сервис, оценка качества, вкладка | Рената | слил ветку и выложил на прод |
| База данных: схема, миграции | Рената | мои функции добавляют свои миграции (`39_friend_recommendations.sql`, `42_rec_privacy.sql`, `38_support.sql`) |
| QR-отметка, голосовые сообщения, дизайн и экраны | Аделя | слил ветку и выложил на прод |
| Кнопка «?» и статьи справки | Абылай | кнопка и мой помощник берут статьи из одной базы справки `api/support_kb.php` |

Чужие функции в разделах 3–5 упоминаются, только когда мой прогон агентов или мои исправления их задевали. Например, `mfPublicError()` прошла по 37 файлам API всех участников, поэтому я перезапускал их тесты.

### 2.1. Роль тимлида

**Что сделано.** После спринта 5 преподаватель отметил, что задачи участников не разграничены. Я составил план спринта 6 ([docs/sprint-6-plan.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint-6-plan.md)): каждый отвечает за свою функцию целиком — от таблицы в базе до экрана, у каждого файла один владелец, у каждой задачи номер (`S6-M1`, `S7-A` …). В спринте 7 я сливал ветки участников (`feature/s7-r-ai-moderation`, `feature/s7-a-trust-safety`, `feature/s7-d-events-voice`) в `main`, прогонял тесты на слитом коде, выкладывал на прод скриптом [deploy-gcp.sh](https://github.com/marufkhm/projectmendflow/blob/main/deploy-gcp.sh) и проверял результат на https://mendflow.us. Каждый этап записан в [docs/status.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/status.md): что сделано, что проверено, риски.

**Назначение.** Сделать вклад каждого проверяемым и не сломать прод при слиянии четырёх независимых веток.

**Интеграция.** Все функции спринта 7 работают в одном приложении на проде: ИИ-модерация Ренаты, защита от ботов Абылая, QR-отметка и голосовые Адели.

### 2.2. Рекомендации друзей (ядро до спринта 6 и S6-M1…M5)

Ядро рекомендаций на скрытых сигналах ([api/friend_recommendations.php](https://github.com/marufkhm/projectmendflow/blob/main/api/friend_recommendations.php)): 15+ сигналов, наружу уходят только карточки людей. В спринте 6 — задачи S6-M1…M5: выключатель приватности, «Не интересно», общие друзья, фильтры «Сети», метрики. Исправлены пустой сигнал «общие друзья» и холодный старт (коммит `e1a93a6`). Подробно — в приложении Б.

### 2.2а. Ядро помощи: помощник поддержки и обращения

Раздел «Помощь» ([api/support_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/support_lib.php), [api/support.php](https://github.com/marufkhm/projectmendflow/blob/main/api/support.php), [api/support_kb.php](https://github.com/marufkhm/projectmendflow/blob/main/api/support_kb.php), [js/help.js](https://github.com/marufkhm/projectmendflow/blob/main/js/help.js)). `supportAnswer()` работает по шагам: чувствительные темы (взлом, персональные данные, платежи, юридические вопросы) сразу уходят модератору; приветствия обрабатываются правилами; затем поиск по базе статей, а если поиск по словам ничего не нашёл, модель выбирает статью из всей справки; черновик ответа модели строится только по найденным статьям и проверяется, что ссылается на разрешённые статьи; личные данные вырезаются до отправки в модель (Google Gemini). Модератор предлагается только с третьей неудачной попытки. Обращения видны во вкладке «Обращения» панели модерации. Коммиты `1196c47`, `0d5526a`, `12898ea`; тесты `support_test.php`, `support_api_test.php` (57/57 на слитом коде), `support_llm_eval.php`.

### 2.2б. Архитектура и серверная часть

Устройство системы целиком, контракты API по группам эндпоинтов, фоновые задачи, переменные окружения, требования к скорости и надёжности и системные риски — в [отчёте по ролям](https://github.com/marufkhm/projectmendflow/blob/main/docs/role-reports/maruf.md).

### 2.3. S7-M1. Голосовое управление и диктовка

**Что реализовано.** Кнопка микрофона в поле поиска и сочетание **Alt+V**. Открывается панель: «Слушаю…», живая расшифровка, режимы «Команда» и «Диктовка в поле», выбор языка (русский, английский, казахский), озвучивание ответов. Команды: открыть любой раздел, найти, создать пост с текстом, спросить помощника, сменить тему, прочитать ответ, «что ты умеешь», «стоп». В режиме диктовки текст пишется в поле, где стоял курсор; «запятая», «точка», «новая строка» превращаются в знаки. Пост голосом **не публикуется сам**: открывается черновик, человек проверяет и нажимает «Опубликовать».

**Файлы:** [js/voice-intents.js](https://github.com/marufkhm/projectmendflow/blob/main/js/voice-intents.js) (разбор команд, чистые функции), [js/voice.js](https://github.com/marufkhm/projectmendflow/blob/main/js/voice.js) (панель, распознавание, озвучка), [css/voice.css](https://github.com/marufkhm/projectmendflow/blob/main/css/voice.css), кнопка в `index.html`.

**Назначение.** Быстрые действия без клавиатуры: на телефоне, на ходу, для людей, которым трудно печатать.

**Интеграция.** Голос вызывает те же функции, что и клавиатура: поиск, окно публикации, раздел «Помощь». Новых API нет, аудио на сервер не уходит.

### 2.4. S7-M2. Прогон 250 агентов (проверка системы целиком)

**Что реализовано.** Скрипт [scripts/agents/swarm.mjs](https://github.com/marufkhm/projectmendflow/blob/main/scripts/agents/swarm.mjs) запускает 250 агентов-персон. У каждого имя, вуз, город, специальность, интересы и характер (наблюдатель, автор, нетворкер, общительный, ищет помощь). Агент проходит путь человека через настоящий HTTP API: регистрация → код из письма → вход → профиль → цикл действий с паузами (лента и сигналы просмотра, посты, лайки, комментарии, заявки в друзья, сообщения, «Сеть», рекомендации, поиск, опросы, проекты, помощник). Около 10% агентов атакуют: XSS, чужой закрытый проект, удаление чужого поста, запросы без токена, битый JSON, очень длинные тексты, SQL в поиске.

**Назначение.** Требование спринта 7 — проверить взаимодействие компонентов и систему целиком. Ручная проверка не находит ошибок, которые проявляются только при нагрузке и в длинной переписке.

**Интеграция.** Агенты используют все модули сразу, включая лимиты Trust & Safety Абылая и ИИ-проверку Ренаты. Отчёты: [reports/sprint7/](https://github.com/marufkhm/projectmendflow/tree/main/reports/sprint7).

### 2.5. S7-M3. Исправление найденного

Шесть ошибок, найденных агентами, исправлены и закрыты регрессионным тестом [tests/s7_regression_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/s7_regression_test.php) (подробно в разделе 3.4).

---

## 3. Техническая реализация и обоснование решений

### 3.1. Оценка рекомендации: насыщение и приватность

Каждый сигнал даёт вклад `вес · x / (x + k)`. Насыщение не даёт одному каналу (например, сотне лайков) забить все остальные:

```php
// api/friend_recommendations.php
function frRecSignalScore(string $signal, float $value): float
{
    $cfg = FR_REC_SIGNALS[$signal] ?? null;
    if (!$cfg || $value <= 0) return 0.0;
    if ($cfg['k'] <= 0) return (float)$cfg['weight'];
    return $cfg['weight'] * $value / ($value + $cfg['k']);
}
```

Общие друзья считаются по Adamic-Adar: общий друг с сотнями друзей весит меньше, чем друг из узкого круга (`$boost / log(2 + $degree[$mutual])` в `frRecMutualFriends()`). Старые действия затухают экспоненциально (`frRecDecaySql()`).

**Почему так.** Обучать модель не на чем: в сети мало реальных пользователей. Объяснимая формула с экспертными весами проверяется тестом на известных данных, а подход опирается на публикации (Meta «People You May Know», GraFRank WWW 2021, Adamic-Adar 2003 — ссылки в [docs/friend-recommendations.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/friend-recommendations.md)).

**Приватность.** Входящий заход на профиль только усиливает кандидата, у которого уже есть другие сигналы (`frRecBaseScore()`), иначе по рекомендациям можно было бы вычислить, кто заходил к тебе на страницу. Заходы хранятся 90 дней, выключатель S6-M1 исключает активность человека и из его рекомендаций, и из чужих.

**Ограничение.** Веса заданы экспертно, доля принятых заявок на реальных пользователях не измерена.

### 3.2. Голосовое управление: распознаёт браузер, разбирают чистые функции

Речь распознаёт сам браузер (Web Speech API, `SpeechRecognition`). Разбор фразы вынесен в чистую функцию `parse()` без обращений к DOM, поэтому её можно тестировать в Node:

```js
// js/voice-intents.js
// Пост: «создай пост …», «напиши пост: …», «новая публикация …».
if ((m = t.match(/^((создай|создать|напиши|написать|опубликуй|новый|новая|new|write|create)( новый| новую)? (пост|публикацию|публикация|запись|post))( с текстом| текст)?(?=[\s:,]|$)/))) {
  return { type: 'post', text: tailOf(origCmd, m[0]) };
}
```

Перед разбором `normalize()` приводит регистр, «ё» и пунктуацию, `stripPrefix()` убирает обращение «Mendflow, …» и вежливые слова. Граница слова `(?=[\s:,]|$)` не даёт ложных срабатываний вроде «найдиш». Текст после команды `tailOf()` берёт из исходной фразы, а не из нормализованной, чтобы в пост попали заглавные буквы.

**Почему так.**
- Без сервера и ключей: нет затрат и нет хранения аудио. Mendflow аудио не получает. В Chrome и Edge звук обрабатывает облачный сервис производителя браузера — это написано в панели.
- Правила вместо LLM: команд около двадцати, правила работают мгновенно, без сети и предсказуемо. LLM для этого избыточна и медленнее.
- Пост только черновиком: ошибка распознавания не должна публиковать текст от имени человека.

**Ограничения.** Firefox не поддерживает распознавание, поэтому кнопка там неактивна и показано честное сообщение. Казахский язык зависит от браузера. На телефоне голос не проверялся.

### 3.3. Агентный прогон: оракулы

После каждого ответа агент проверяет инварианты («оракулы»): нет 5xx; ответ — JSON; нет текста ошибок PHP или SQL; нет секретных полей (`password_hash`), чужой почты и чужого токена; код ответа ожидаемый; свой пост читается и текст совпадает; повторный лайк снимает первый; своё сообщение есть в истории переписки; в рекомендациях нет себя, друзей и дублей; чужой закрытый проект и чужой пост недоступны. Нарушение записывается функцией `violate()` с образцом ответа:

```js
// scripts/agents/swarm.mjs
if (expect && !expect.includes(code) && code < 500 && code !== 0)
  violate('unexpected-status', a.p.i, `${ep}: ждали ${expect.join('/')}, получили ${code}`, txt.slice(0, 200));
```

**Стенд.** MariaDB 11 в Docker, `php -S` с 16 процессами ([scripts/dev_router.php](https://github.com/marufkhm/projectmendflow/blob/main/scripts/dev_router.php)), seed 7, разгон 30 с, работа 180 с. Каждый агент ходит со своего IP в `X-Forwarded-For`, иначе 250 агентов делили бы лимиты одного адреса. Агенты работали без LLM, тексты из шаблонов: для нагрузки и инвариантов смысл текста не важен.

**Почему так.** Модульные тесты проверяют одну функцию, а ошибки этого спринта жили на стыках: длинная переписка, одновременные запросы, лимиты. Персоны с разным поведением дают реалистичную смесь запросов, а «до/после» на одинаковом стенде показывает эффект исправлений честно.

### 3.4. Найденные ошибки и решения

Агенты нашли шесть ошибок: чат показывал самые старые сообщения (`api/messages.php`); лента рекомендаций отвечала 5 с из-за запросов на каждый пост (пакетная загрузка `frPreloadScoreContext()`, 1268 → 164 мс, 5000 оценок совпадают со старым путём); текст ошибок SQL уходил клиенту в 76 местах (`mfPublicError()` в `api/db.php`); не было лимита длины поста и комментария; `messages.php?with=-5` отвечал 200; проект с русским названием получал адрес `project-N`, а при гонке падал 500 и оставался без владельца (`api/project_slug.php`). Причины, фрагменты кода и примеры ответов — в приложении А.

---

## 4. Подтверждение выполненной работы

Коммиты в текущей истории сделаны с аккаунта `marvinkhm` (мой аккаунт). Работа спринта 7 — коммит `4519b83` «S7-M: голосовое управление, прогон 250 агентов, исправления».

| Компонент / результат | Подтверждение |
|---|---|
| План спринта 6, разграничение задач | [docs/sprint-6-plan.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint-6-plan.md); коммит `c21045e` |
| Ядро рекомендаций на скрытых сигналах | [api/friend_recommendations.php](https://github.com/marufkhm/projectmendflow/blob/main/api/friend_recommendations.php), [docs/friend-recommendations.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/friend-recommendations.md); коммиты `5a08283`, `e1a93a6` |
| S6-M1…M7: приватность, «Не интересно», общие друзья, метрики | [api/rec_settings_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/rec_settings_lib.php), [api/rec_metrics_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/rec_metrics_lib.php), [scripts/rec_metrics.php](https://github.com/marufkhm/projectmendflow/blob/main/scripts/rec_metrics.php); коммит `c21045e` «зона Маруфа» |
| S6-M4: фильтры «Сети» | [api/network_filters_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/network_filters_lib.php), [js/network-filters.js](https://github.com/marufkhm/projectmendflow/blob/main/js/network-filters.js), [tests/network_filters_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/network_filters_test.php); коммит `6e4ce8d` |
| Тест рекомендаций, 44 проверки | [tests/friend_recommendations_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/friend_recommendations_test.php) |
| S7-M1: голосовое управление | [js/voice-intents.js](https://github.com/marufkhm/projectmendflow/blob/main/js/voice-intents.js), [js/voice.js](https://github.com/marufkhm/projectmendflow/blob/main/js/voice.js), [css/voice.css](https://github.com/marufkhm/projectmendflow/blob/main/css/voice.css), [tests/voice_intents_test.mjs](https://github.com/marufkhm/projectmendflow/blob/main/tests/voice_intents_test.mjs); коммит `4519b83` |
| S7-M2: агентный прогон и отчёты | [scripts/agents/swarm.mjs](https://github.com/marufkhm/projectmendflow/blob/main/scripts/agents/swarm.mjs), [reports/sprint7/](https://github.com/marufkhm/projectmendflow/tree/main/reports/sprint7) |
| S7-M3: исправления | [api/db.php](https://github.com/marufkhm/projectmendflow/blob/main/api/db.php), [api/messages.php](https://github.com/marufkhm/projectmendflow/blob/main/api/messages.php), [api/feed_ranking.php](https://github.com/marufkhm/projectmendflow/blob/main/api/feed_ranking.php), [api/project_slug.php](https://github.com/marufkhm/projectmendflow/blob/main/api/project_slug.php), [tests/s7_regression_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/s7_regression_test.php), [tests/feed_ranking_batch_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/feed_ranking_batch_test.php) |
| Отчёт спринта 7 и проверки | [docs/sprint-7-maruf.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/sprint-7-maruf.md), раздел в [TESTING.md](https://github.com/marufkhm/projectmendflow/blob/main/TESTING.md) |
| Слияние веток S7 и выкладка на прод | [docs/status.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/status.md), [deploy-gcp.sh](https://github.com/marufkhm/projectmendflow/blob/main/deploy-gcp.sh); коммиты `17cd91d`, `722bd62`, `2400087` |

---

## 5. Проверка работоспособности и дальнейшая доработка

### 5.1. Автотесты (03.12.2026, код поверх всех веток спринта 7)

| Тест | Результат |
|---|---|
| `tests/voice_intents_test.mjs` — разделы, обращение «Mendflow, …», регистр и «ё», английские команды, пост с пунктуацией, поиск, помощник, тема, диктовка, ложные совпадения | 41 / 41 |
| `tests/s7_regression_test.php` — 65 сообщений в переписке, окно и `before`, `with ≤ 0`, длинный пост без SQL в ответе, граница 10 000, 20 одновременных созданий проекта с русским названием | 21 / 21 (на старом коде падают 9) |
| `tests/feed_ranking_batch_test.php` — пакетный путь против старого | 5000 оценок совпадают точно |
| `tests/security_regression_test.php`, `tests/trust_safety_test.php` (чистая MariaDB 11) | 74 / 74, 68 / 68 |
| Тесты других зон на слитом коде: ИИ-модерация, помощник, голосовые, QR, опросы | 35/35, 57/57, 27/27, 29/29, 18/18 |
| `tests/friend_recommendations_test.php` (спринт 6) | 44 проверки; нагрузка 5000 пользователей и 40 000 лайков — 42–72 мс на запрос |

Тесты других зон я запускал, потому что `mfPublicError()` затронула 37 файлов API.

### 5.2. Прогон агентов «до» и «после»

Оба прогона: 250 агентов, seed 7, чистая база, одинаковый стенд. «До» — `origin/main` (`722bd62`), «после» — мои исправления поверх него.

| Показатель | До | После |
|---|---:|---:|
| Агентов зарегистрировалось | 235 | 248 |
| Запросов в секунду | 74.9 | 150.0 |
| Задержка p50 / p95 / p99, мс | 1516 / 4377 / 7152 | 381 / 1293 / 1924 |
| HTTP 500 | 59 | 0 |
| Обрывы и тайм-ауты | 943 | 70 |
| Нарушений оракулов | 127 | 2 |
| Лента рекомендаций p50, мс | 5226 | 928 |

Отказов лимитов (429) стало больше, 186 → 770: агенты успевают сделать вдвое больше действий и чаще упираются в защиту Абылая. Это ожидаемая работа защиты, а не ошибка. Не подтвердились (агенты пытались, сервер отказал): доступ к чужому закрытому проекту, удаление чужого поста, запросы без токена, SQL в поиске, утечка `password_hash` и чужой почты.

### 5.3. Проверка в браузере

Голос: команды текстом в панели — черновик поста с пунктуацией, переходы по разделам, поиск, тема, вопрос помощнику с ответом в «Помощи», непонятная команда, отказ в доступе к микрофону; ширина 1024 и 375 px, тёмная тема. Живой речью проверено вручную на компьютере 03.12.2026.

### 5.4. Достигнутые результаты

- Система выдерживает вдвое больше запросов на том же стенде, HTTP 500 исчезли, ошибки SQL больше не утекают клиенту.
- Голосовое управление встроено в интерфейс и не передаёт аудио на сервер.
- Все ветки спринта 7 слиты, проверены вместе и выложены на прод; моя — 11.12.2026 (`7ee5cff`).

### 5.5. Ограничения и доработка к экзамену

- Нагрузку мерил на `php -S`, а не на nginx + PHP-FPM: 70 тайм-аутов — очередь стенда. Предел прода не измерен; к экзамену повторить прогон на стенде nginx + PHP-FPM.
- S7-M выложена на прод 11.12.2026. После слияния тесты с базой (`s7_regression`, `security_regression`, `trust_safety`) на слитом коде не перезапускались: Docker на машине не поднялся. Голос на телефоне и в Safari не проверен.
- Прогон агентов после слияния ветки Адели не повторялся (автотесты пройдены).
- Режим агентов `--brain llm` не запускался: нет ключа.
- Следующие узкие места: лента рекомендаций (p50 928 мс), рекомендации друзей, фильтры «Сети» — нужны индексы и кэш.
- Качество рекомендаций друзей на реальных пользователях не измерено: веса экспертные.

---

## Приложение А. Найденные ошибки и решения (S7-M3)

1. **Чат показывал самые старые сообщения.** Запрос был `ORDER BY created_at ASC LIMIT 50`: когда сообщений больше 50, новые не попадали в окно. Теперь берутся последние N по `id` и разворачиваются:
   ```php
   // api/messages.php
   ORDER BY m.id DESC
   LIMIT ?
   …
   $messages = array_reverse($stmt->fetchAll(PDO::FETCH_ASSOC));
   ```
2. **Лента рекомендаций — 5 с.** Для каждого из 200 кандидатов выполнялись `CREATE TABLE IF NOT EXISTS` для 5 таблиц и ещё 4 запроса. Теперь схема проверяется один раз, данные всех постов читаются пакетно в `frPreloadScoreContext()` ([api/feed_ranking.php](https://github.com/marufkhm/projectmendflow/blob/main/api/feed_ranking.php)). Формула не менялась: [tests/feed_ranking_batch_test.php](https://github.com/marufkhm/projectmendflow/blob/main/tests/feed_ranking_batch_test.php) сравнивает старый и новый путь на 5000 оценок — совпадают точно. Один запрос: 1268 → 164 мс.
3. **Текст ошибок SQL уходил клиенту** (имя базы, колонки) — 76 мест в 37 файлах API. Добавлена функция `mfPublicError()` в [api/db.php](https://github.com/marufkhm/projectmendflow/blob/main/api/db.php): ошибки БД пишутся в журнал сервера, клиент получает «Ошибка сервера. Попробуйте ещё раз позже.», а сообщения, которые код бросает для пользователя, остаются.
   ```php
   function mfPublicError(Throwable $e): string {
       $msg = $e->getMessage();
       if ($e instanceof PDOException || preg_match('/SQLSTATE|PDO|mysql|MariaDB|syntax error|Unknown column|Table .* doesn\'t exist/i', $msg)) {
           error_log('[mendflow] ' . get_class($e) . ': ' . $msg . ' @ ' . $e->getFile() . ':' . $e->getLine());
           return 'Ошибка сервера. Попробуйте ещё раз позже.';
       }
       return $msg;
   }
   ```
4. **Нет лимита длины поста и комментария** — длинный пост давал 500. Теперь 10 000 и 2000 символов, ответ 400 с понятным текстом. Проверка стоит раньше лимитов Trust & Safety и ИИ-проверки, поэтому длинный текст не уходит в сервис модерации.
5. **`messages.php?with=-5` отвечал 200.** Теперь 400 для `with ≤ 0`, `limit` не меньше 1.
6. **Проект с русским названием получал адрес `project-N`, а при одновременном создании падал 500 и оставался без владельца.** Кириллица (русская и казахская) теперь транслитерируется (`startap-qazaq`), при дубле адреса (ошибка MariaDB 1062) `projectAssignSlug()` пробует снова со случайным хвостом, а владелец записывается до адреса ([api/project_slug.php](https://github.com/marufkhm/projectmendflow/blob/main/api/project_slug.php)).

Пример ответа после исправления 3 и 4:

```http
POST /api/posts.php            (текст 10 001 символ)
→ 400 {"error":"Пост слишком длинный (максимум 10 000 символов)"}
```

До исправления тот же запрос отвечал 500 с текстом `SQLSTATE…`, именем базы и колонки.

## Приложение Б. Рекомендации друзей (спринт 6)

**Что реализовано.** Ядро рекомендаций на скрытых сигналах ([api/friend_recommendations.php](https://github.com/marufkhm/projectmendflow/blob/main/api/friend_recommendations.php), описание — [docs/friend-recommendations.md](https://github.com/marufkhm/projectmendflow/blob/main/docs/friend-recommendations.md)). Кандидат получает оценку из 15+ сигналов: общие друзья, переписка, заходы на профиль, реакции на посты в обе стороны, время чтения, общие проекты, клубы, события, вуз, город, специальность. В спринте 6 добавил:
- S6-M1 — выключатель «Учитывать мою активность в рекомендациях» ([api/rec_settings_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/rec_settings_lib.php), [sql/42_rec_privacy.sql](https://github.com/marufkhm/projectmendflow/blob/main/sql/42_rec_privacy.sql));
- S6-M2 — «Не интересно»: человек скрывается на 90 дней;
- S6-M3 — общие друзья на чужом профиле (поле использует карточка Адели при наведении);
- S6-M4 — фильтры «Сети» по вузу, городу и специальности ([api/network_filters_lib.php](https://github.com/marufkhm/projectmendflow/blob/main/api/network_filters_lib.php), [js/network-filters.js](https://github.com/marufkhm/projectmendflow/blob/main/js/network-filters.js));
- S6-M5 — источник заявки `recommendation` и скрипт метрик [scripts/rec_metrics.php](https://github.com/marufkhm/projectmendflow/blob/main/scripts/rec_metrics.php).

**Назначение.** Помочь студенту найти людей вне своей группы, не раскрывая при этом, кто к кому заходил.

**Интеграция.** `GET /api/friends.php?type=recommendations` отдаёт только карточки людей: сигналы, веса и оценка наружу не уходят. Блоки рекомендаций в ленте, боковой панели и «Сети» используют этот ответ.

**Исправленные ошибки ядра.** Сигнал «общие друзья» всегда был пустым из-за неверного числа параметров в SQL, ошибку глушил `catch`. При кандидатах меньше 12 список добирался всеми активными людьми, поэтому в небольшой сети рекомендовались все подряд. Теперь есть порог, а холодный старт включается только при отсутствии подходящих кандидатов и показывает не больше 6 человек (коммит `e1a93a6`).
