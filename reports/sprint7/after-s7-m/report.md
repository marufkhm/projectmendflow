# Прогон агентов mx78d852

Сгенерировано `scripts/agents/swarm.mjs`. Данные синтетические: агенты созданы этим прогоном на локальной базе.

| Показатель | Значение |
|---|---|
| run | mx78d852 |
| base | http://localhost:8137 |
| agents | 250 |
| signed_up | 248 |
| signup_failed | 2 |
| tempers | `{"adversarial":24,"poster":52,"helpseeker":47,"networker":43,"chatty":39,"lurker":45}` |
| brain | rule |
| llm_calls | 0 |
| llm_fails | 0 |
| seed | 7 |
| duration_s | 191 |
| requests | 28665 |
| rps | 150 |
| max_in_flight | 180 |
| latency_ms | `{"p50":380.5,"p95":1292.9,"p99":1924.3}` |
| errors_5xx | 70 |
| error_rate | 0.244 |
| violations | 2 |
| rate_limited_429 | 770 |

## Эндпоинты

| Эндпоинт | Запросов | p50, мс | p95, мс | p99, мс | max, мс | 5xx | Коды |
|---|---:|---:|---:|---:|---:|---:|---|
| POST post_signals.php | 2921 | 382.6 | 1003.2 | 1815.5 | 2710.1 | 3 | 0×3 200×2918 |
| POST like.php | 2222 | 362 | 1113.8 | 1855.6 | 2556.9 | 4 | 0×4 200×2218 |
| GET search.php | 1314 | 356 | 1166.1 | 1732 | 2785.1 | 1 | 0×1 200×1313 |
| GET messages.php?conversations | 1258 | 325.7 | 1088.1 | 1611 | 1997 | 3 | 0×3 200×1255 |
| GET notifications.php | 1190 | 356.2 | 1225.1 | 1842.2 | 2152.8 | 7 | 0×7 200×1183 |
| GET posts.php?mode=recommendations | 1098 | 927.9 | 1558.7 | 2079 | 2779.2 | 5 | 0×5 200×1093 |
| GET friends.php?type=incoming | 1094 | 331.5 | 1007.1 | 1710.3 | 2214.8 | 7 | 0×7 200×1087 |
| POST friends.php?send | 1094 | 428.4 | 1230.3 | 1928.3 | 2434.8 | 1 | 0×1 200×1024 400×15 429×54 |
| GET posts.php?mode=mixed | 1091 | 368 | 1075.8 | 1693.5 | 2699.6 | 2 | 0×2 200×1089 |
| GET network.php?filtered | 1076 | 410 | 1081.7 | 1808 | 2647.4 | 5 | 0×5 200×1071 |
| GET friends.php?type=friends | 1066 | 329.7 | 1078.9 | 1543.7 | 1998 | 4 | 0×4 200×1062 |
| POST messages.php | 1064 | 379 | 1061.2 | 1739.4 | 2099.3 | 0 | 200×646 403×362 429×56 |
| GET friends.php?type=recommendations | 1057 | 562.1 | 1484.7 | 2211.4 | 2417 | 2 | 0×2 200×1055 |
| POST posts.php | 1024 | 362.2 | 1017.9 | 1794 | 2390.7 | 5 | 0×5 200×440 429×579 |
| GET posts.php?mode=friends | 1022 | 329.6 | 1127.1 | 1779.6 | 2123 | 8 | 0×8 200×1014 |
| POST comments.php | 902 | 421.3 | 1117.9 | 1784.3 | 2069.5 | 2 | 0×2 200×850 429×50 |
| GET comments.php | 850 | 321.5 | 998.1 | 1501.9 | 1853.2 | 0 | 200×850 |
| POST support.php?ask | 743 | 323.8 | 974.8 | 1708.3 | 2025.6 | 0 | 200×741 429×2 |
| POST friends.php?accept | 720 | 330.9 | 788.4 | 1287.3 | 2729.2 | 0 | 200×720 |
| GET messages.php?with | 646 | 326.4 | 874.6 | 1310.9 | 2026.3 | 0 | 200×646 |
| GET posts.php?single | 440 | 305.1 | 1193.8 | 1665.1 | 1996.4 | 0 | 200×440 |
| GET network.php | 280 | 410.7 | 1370.9 | 2098.8 | 2241.1 | 0 | 200×280 |
| GET polls.php | 271 | 288.8 | 941.6 | 1719.2 | 1942.4 | 0 | 200×271 |
| GET trust.php?signup_token | 250 | 337.7 | 1253.8 | 1876.5 | 2044 | 0 | 200×250 |
| POST register.php | 250 | 1032.9 | 2154.7 | 2300 | 2557 | 2 | 0×2 200×248 |
| POST verify-email.php | 248 | 802 | 1795.9 | 1998.4 | 2126 | 0 | 200×248 |
| POST login.php | 248 | 1175.4 | 2048.3 | 2269 | 2288.6 | 1 | 0×1 200×247 |
| PUT profile.php | 248 | 782.4 | 1788.2 | 1968.5 | 2097.7 | 1 | 0×1 200×247 |
| POST polls.php?vote | 218 | 292.9 | 876 | 1641.8 | 1700.5 | 0 | 200×202 409×16 |
| POST projects.php?create | 182 | 383.9 | 1049.2 | 1725.1 | 1980.1 | 0 | 200×182 |
| GET projects.php?action=explore | 144 | 356.2 | 981.8 | 1441.3 | 1853.2 | 1 | 0×1 200×143 |
| GET projects.php?action=recommended | 134 | 411.5 | 1339.9 | 1930.2 | 1931 | 0 | 200×134 |
| GET projects.php?action=my | 122 | 357.9 | 899 | 1379 | 1603.5 | 1 | 0×1 200×121 |
| ATTACK private project detail | 99 | 386.5 | 915.9 | 1316.7 | 1316.7 | 0 | 403×99 |
| ATTACK private project members | 99 | 333.2 | 702.5 | 1107.2 | 1107.2 | 0 | 403×99 |
| ATTACK no-token POST posts.php | 98 | 293.7 | 1133.1 | 1731.2 | 1731.2 | 0 | 401×98 |
| ATTACK no-token GET messages.php | 98 | 306.9 | 1043.1 | 1999.1 | 1999.1 | 0 | 401×98 |
| ATTACK no-token GET friends.php | 98 | 301.9 | 960 | 1817.2 | 1817.2 | 1 | 0×1 401×97 |
| ATTACK no-token GET notifications.php | 98 | 304.6 | 1005.3 | 2094.2 | 2094.2 | 0 | 401×98 |
| ATTACK no-token GET network.php | 98 | 289.9 | 1003.6 | 1551.3 | 1551.3 | 0 | 401×98 |
| ATTACK bad-json posts.php | 90 | 324.6 | 1356.6 | 1643.4 | 1643.4 | 0 | 400×90 |
| ATTACK bad-json comments.php | 90 | 320.5 | 1271.2 | 1702.7 | 1702.7 | 0 | 400×90 |
| ATTACK bad-json friends.php | 90 | 317.6 | 1255.7 | 1729.6 | 1729.6 | 0 | 400×90 |
| ATTACK bad-json messages.php | 90 | 313.8 | 972.8 | 1908.9 | 1908.9 | 0 | 400×90 |
| ATTACK bad-json like.php | 90 | 298.3 | 987.4 | 1894 | 1894 | 0 | 400×90 |
| ATTACK bad-json polls.php | 90 | 327.8 | 1012 | 1935.9 | 1935.9 | 0 | 400×90 |
| ATTACK like -1 | 89 | 315.1 | 996.2 | 1478.7 | 1478.7 | 0 | 404×89 |
| ATTACK messages with -5 | 89 | 314.4 | 910.9 | 1976.5 | 1976.5 | 0 | 400×89 |
| ATTACK comment missing post | 89 | 308.8 | 994 | 1459.6 | 1459.6 | 0 | 404×89 |
| ATTACK self friend | 81 | 333.8 | 1081.3 | 1863.7 | 1863.7 | 0 | 400×81 |
| ATTACK sql search | 81 | 351.5 | 1765.9 | 2289.5 | 2289.5 | 1 | 0×1 200×80 |
| ATTACK sql network | 81 | 367.8 | 1258.1 | 1895.7 | 1895.7 | 0 | 200×81 |
| ATTACK xss post | 81 | 407.3 | 919 | 1571.9 | 1571.9 | 0 | 200×52 429×29 |
| ATTACK delete foreign post | 80 | 265 | 1225.1 | 1861.5 | 1861.5 | 0 | 403×80 |
| ATTACK huge post | 74 | 2214.9 | 4579.8 | 5919.3 | 5919.3 | 1 | 0×1 400×73 |
| ATTACK huge comment | 74 | 678.8 | 1623.8 | 2473.7 | 2473.7 | 1 | 0×1 400×73 |
| ATTACK huge message | 74 | 294 | 994.2 | 1763.3 | 1763.3 | 1 | 0×1 400×73 |
| POST polls.php?create | 57 | 318.2 | 1195.2 | 1407.3 | 1407.3 | 0 | 200×57 |

## Нарушения инвариантов

- **signup:no-code** — 2 раз, агентов 2. Пример: Код подтверждения не вернулся (MAIL_SHOW_CODE=1?) — `ETIMEDOUT`

## Ошибки 5xx и сетевые

- **GET posts.php?mode=friends** — 8. Пример: 0 `ECONNRESET`
- **GET friends.php?type=friends** — 4. Пример: 0 `ETIMEDOUT`
- **POST posts.php** — 5. Пример: 0 `ETIMEDOUT`
- **GET notifications.php** — 7. Пример: 0 `ETIMEDOUT`
- **GET posts.php?mode=recommendations** — 5. Пример: 0 `ETIMEDOUT`
- **POST like.php** — 4. Пример: 0 `ECONNRESET`
- **GET friends.php?type=incoming** — 7. Пример: 0 `ETIMEDOUT`
- **GET search.php** — 1. Пример: 0 `ETIMEDOUT`
- **POST register.php** — 2. Пример: 0 `ETIMEDOUT`
- **GET network.php?filtered** — 5. Пример: 0 `ETIMEDOUT`
- **GET friends.php?type=recommendations** — 2. Пример: 0 `ETIMEDOUT`
- **GET posts.php?mode=mixed** — 2. Пример: 0 `ETIMEDOUT`
- **POST comments.php** — 2. Пример: 0 `ETIMEDOUT`
- **ATTACK no-token GET friends.php** — 1. Пример: 0 `ETIMEDOUT`
- **POST login.php** — 1. Пример: 0 `ETIMEDOUT`
- **GET projects.php?action=my** — 1. Пример: 0 `ETIMEDOUT`
- **POST post_signals.php** — 3. Пример: 0 `ETIMEDOUT`
- **ATTACK huge post** — 1. Пример: 0 `ETIMEDOUT`
- **POST friends.php?send** — 1. Пример: 0 `ETIMEDOUT`
- **ATTACK huge comment** — 1. Пример: 0 `ECONNRESET`
- **ATTACK huge message** — 1. Пример: 0 `ECONNRESET`
- **PUT profile.php** — 1. Пример: 0 `ETIMEDOUT`
- **ATTACK sql search** — 1. Пример: 0 `ETIMEDOUT`
- **GET messages.php?conversations** — 3. Пример: 0 `ETIMEDOUT`
- **GET projects.php?action=explore** — 1. Пример: 0 `ETIMEDOUT`
