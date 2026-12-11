# Прогон агентов mx788wtk

Сгенерировано `scripts/agents/swarm.mjs`. Данные синтетические: агенты созданы этим прогоном на локальной базе.

| Показатель | Значение |
|---|---|
| run | mx788wtk |
| base | http://localhost:8148 |
| agents | 250 |
| signed_up | 235 |
| signup_failed | 15 |
| tempers | `{"adversarial":24,"poster":52,"helpseeker":47,"networker":43,"chatty":39,"lurker":45}` |
| brain | rule |
| llm_calls | 0 |
| llm_fails | 0 |
| seed | 7 |
| duration_s | 191.7 |
| requests | 14348 |
| rps | 74.9 |
| max_in_flight | 184 |
| latency_ms | `{"p50":1516.2,"p95":4377,"p99":7151.7}` |
| errors_5xx | 1002 |
| error_rate | 6.984 |
| violations | 127 |
| rate_limited_429 | 186 |

## Эндпоинты

| Эндпоинт | Запросов | p50, мс | p95, мс | p99, мс | max, мс | 5xx | Коды |
|---|---:|---:|---:|---:|---:|---:|---|
| POST post_signals.php | 1199 | 1551 | 3315.8 | 6656.2 | 10170.5 | 14 | 0×14 200×1185 |
| POST like.php | 1054 | 1489.7 | 3078.6 | 6360.2 | 10548.4 | 77 | 0×77 200×977 |
| GET search.php | 638 | 1508.2 | 3581.4 | 6228.7 | 7482.7 | 60 | 0×60 200×578 |
| GET notifications.php | 632 | 1449.2 | 2841.6 | 5099.5 | 6791.7 | 68 | 0×68 200×564 |
| GET messages.php?conversations | 609 | 1420.6 | 2982.6 | 6121.9 | 7741.7 | 55 | 0×55 200×554 |
| GET friends.php?type=incoming | 585 | 1433.2 | 3212.4 | 6833.3 | 8064.8 | 50 | 0×50 200×535 |
| POST friends.php?send | 585 | 1534.3 | 3618.7 | 5929 | 8097.7 | 34 | 0×34 200×543 400×7 429×1 |
| GET friends.php?type=recommendations | 537 | 1650.1 | 3138.6 | 5795.7 | 10401.6 | 63 | 0×63 200×474 |
| GET friends.php?type=friends | 535 | 1512 | 3073.7 | 5935.1 | 7601 | 47 | 0×47 200×488 |
| POST messages.php | 534 | 1496.3 | 3032.5 | 6306 | 7842.6 | 22 | 0×22 200×200 403×310 429×2 |
| GET posts.php?mode=mixed | 531 | 1531.1 | 3217.4 | 6789.6 | 7511.4 | 49 | 0×49 200×482 |
| GET network.php?filtered | 529 | 1587 | 3475.4 | 6793.1 | 8189.1 | 54 | 0×54 200×475 |
| GET posts.php?mode=recommendations | 519 | 5225.7 | 7923.7 | 10444.8 | 12744.7 | 47 | 0×47 200×472 |
| GET posts.php?mode=friends | 508 | 1524.7 | 3192.4 | 6359.5 | 7817.5 | 42 | 0×42 200×466 |
| POST posts.php | 493 | 1502.4 | 3159.8 | 5964.7 | 9678.1 | 53 | 0×53 200×276 429×164 |
| POST comments.php | 456 | 1561.4 | 3085.1 | 6290.3 | 8347.6 | 40 | 0×40 200×416 |
| GET comments.php | 416 | 1496.3 | 3403.9 | 6609.9 | 8371.4 | 4 | 0×4 200×412 |
| POST support.php?ask | 352 | 1474.4 | 3486.6 | 7185.6 | 8275.2 | 43 | 0×43 200×309 |
| POST friends.php?accept | 279 | 1489.7 | 3082.2 | 6747.2 | 7277.6 | 1 | 0×1 200×278 |
| GET posts.php?single | 276 | 1528 | 2876.7 | 6952.1 | 7272.8 | 3 | 0×3 200×273 |
| GET trust.php?signup_token | 250 | 376.5 | 1780.2 | 2256.4 | 2346.7 | 0 | 200×250 |
| POST register.php | 250 | 1621.5 | 3053.8 | 4207.5 | 4650.5 | 14 | 0×14 200×236 |
| POST verify-email.php | 236 | 995.8 | 2203.9 | 2766.2 | 2922.3 | 1 | 0×1 200×235 |
| POST login.php | 236 | 1831.7 | 3219.3 | 4042.8 | 4185 | 1 | 0×1 200×235 |
| PUT profile.php | 235 | 1151.3 | 2140.1 | 3059.6 | 3422.1 | 6 | 0×6 200×229 |
| GET messages.php?with | 200 | 1567.6 | 3634 | 7581.3 | 7966.8 | 2 | 0×2 200×198 |
| GET network.php | 131 | 1789.6 | 3096.7 | 7285 | 7653.2 | 8 | 0×8 200×123 |
| GET polls.php | 129 | 1408.2 | 4480.9 | 6244.4 | 6302.5 | 13 | 0×13 200×116 |
| POST polls.php?vote | 86 | 1406.2 | 2958.6 | 6962.1 | 6962.1 | 0 | 200×82 409×4 |
| POST projects.php?create | 83 | 1509.3 | 4414.7 | 7597.6 | 7597.6 | 11 | 0×11 200×72 |
| GET projects.php?action=recommended | 74 | 1597.3 | 2950 | 6749.4 | 6749.4 | 3 | 0×3 200×71 |
| GET projects.php?action=explore | 73 | 1682.1 | 3426.5 | 5044.1 | 5044.1 | 4 | 0×4 200×69 |
| GET projects.php?action=my | 67 | 1461.2 | 4033.2 | 5078.1 | 5078.1 | 3 | 0×3 200×64 |
| ATTACK like -1 | 46 | 1298.9 | 2309.8 | 2882.7 | 2882.7 | 2 | 0×2 404×44 |
| ATTACK messages with -5 | 46 | 1468.2 | 3273.4 | 6483.6 | 6483.6 | 2 | 0×2 200×44 |
| ATTACK comment missing post | 46 | 1741.9 | 4206.5 | 7378.9 | 7378.9 | 0 | 404×46 |
| POST polls.php?create | 45 | 1411.1 | 2977.8 | 4232.8 | 4232.8 | 1 | 0×1 200×44 |
| ATTACK bad-json posts.php | 43 | 1344.7 | 2869.8 | 6696.7 | 6696.7 | 4 | 0×4 400×39 |
| ATTACK bad-json comments.php | 43 | 1399 | 3339.1 | 4761.9 | 4761.9 | 4 | 0×4 400×39 |
| ATTACK bad-json friends.php | 43 | 1314.8 | 2880.1 | 6634.4 | 6634.4 | 1 | 0×1 400×42 |
| ATTACK bad-json messages.php | 43 | 1447.2 | 2205 | 3270.7 | 3270.7 | 2 | 0×2 400×41 |
| ATTACK bad-json like.php | 43 | 1532.1 | 3260 | 4292.6 | 4292.6 | 1 | 0×1 400×42 |
| ATTACK bad-json polls.php | 43 | 1474.9 | 2953.9 | 5925.3 | 5925.3 | 0 | 400×43 |
| ATTACK xss post | 43 | 1532.1 | 2791.6 | 4838.5 | 4838.5 | 2 | 0×2 200×29 429×12 |
| ATTACK private project detail | 43 | 1567.4 | 2889.8 | 5610.3 | 5610.3 | 3 | 0×3 403×40 |
| ATTACK private project members | 43 | 1801.9 | 2705.4 | 3102.4 | 3102.4 | 1 | 0×1 403×42 |
| ATTACK self friend | 41 | 1475.3 | 2872.9 | 7213.6 | 7213.6 | 3 | 0×3 400×38 |
| ATTACK sql search | 40 | 1385 | 2858 | 3043.9 | 3043.9 | 2 | 0×2 200×38 |
| ATTACK sql network | 40 | 1298.8 | 4889.1 | 5081.4 | 5081.4 | 2 | 0×2 200×38 |
| ATTACK delete foreign post | 40 | 1539.3 | 3654.3 | 8337.8 | 8337.8 | 7 | 0×7 403×33 |
| ATTACK no-token POST posts.php | 38 | 1534.2 | 2563.3 | 2882.2 | 2882.2 | 3 | 0×3 401×35 |
| ATTACK no-token GET messages.php | 38 | 1359.8 | 4202.7 | 4428.1 | 4428.1 | 1 | 0×1 401×37 |
| ATTACK no-token GET friends.php | 38 | 1420.2 | 3019 | 6664.1 | 6664.1 | 0 | 401×38 |
| ATTACK no-token GET notifications.php | 38 | 1543.9 | 5496.9 | 6227.4 | 6227.4 | 0 | 401×38 |
| ATTACK no-token GET network.php | 38 | 1438.2 | 4221.7 | 4856.3 | 4856.3 | 0 | 401×38 |
| ATTACK huge post | 37 | 7573.6 | 14052.3 | 26140.3 | 26140.3 | 31 | 0×4 429×6 500×27 |
| ATTACK huge comment | 37 | 1821 | 6656 | 8344.9 | 8344.9 | 36 | 0×4 429×1 500×32 |
| ATTACK huge message | 36 | 1357 | 4204.1 | 5020.4 | 5020.4 | 2 | 0×2 400×34 |

## Нарушения инвариантов

- **unexpected-status** — 51 раз, агентов 21. Пример: ATTACK messages with -5: ждали 400/403/404, получили 200 — `{"messages":[]}`
- **php-error-leak** — 59 раз, агентов 21. Пример: ATTACK huge post → 500 — `{"error":"\u041e\u0448\u0438\u0431\u043a\u0430 \u0411\u0414: SQLSTATE[22007]: Invalid datetime format: 1366 Incorrect string value: '\\xD0\\x90\\xD0\\x90\\xD0\\x90...' for column 'mendflow_`
- **signup:no-code** — 14 раз, агентов 14. Пример: Код подтверждения не вернулся (MAIL_SHOW_CODE=1?) — `ETIMEDOUT`
- **signup:no-token** — 1 раз, агентов 1. Пример: Не удалось получить токен — `ETIMEDOUT`
- **message:not-in-history** — 2 раз, агентов 2. Пример: to 1

## Ошибки 5xx и сетевые

- **ATTACK huge post** — 31. Пример: 500 `{"error":"\u041e\u0448\u0438\u0431\u043a\u0430 \u0411\u0414: SQLSTATE[22007]: Invalid datetime format: 1366 Incorrect string value: '\\xD0\\x90\\xD0\\x90\\xD0\\x90...' for column 'mendflow_qa'.'posts'`
- **ATTACK huge comment** — 36. Пример: 500 `{"error":"\u041e\u0448\u0438\u0431\u043a\u0430 \u0411\u0414: SQLSTATE[22007]: Invalid datetime format: 1366 Incorrect string value: '\\xD0\\x92\\xD0\\x92\\xD0\\x92...' for column 'mendflow_qa'.'commen`
- **GET notifications.php** — 68. Пример: 0 `ETIMEDOUT`
- **GET friends.php?type=recommendations** — 63. Пример: 0 `ETIMEDOUT`
- **ATTACK self friend** — 3. Пример: 0 `ETIMEDOUT`
- **GET posts.php?mode=recommendations** — 47. Пример: 0 `ECONNRESET`
- **POST comments.php** — 40. Пример: 0 `ETIMEDOUT`
- **POST friends.php?send** — 34. Пример: 0 `ETIMEDOUT`
- **GET posts.php?mode=friends** — 42. Пример: 0 `ETIMEDOUT`
- **GET posts.php?mode=mixed** — 49. Пример: 0 `ETIMEDOUT`
- **POST register.php** — 14. Пример: 0 `ETIMEDOUT`
- **GET friends.php?type=friends** — 47. Пример: 0 `ETIMEDOUT`
- **PUT profile.php** — 6. Пример: 0 `EPIPE`
- **GET messages.php?conversations** — 55. Пример: 0 `ECONNRESET`
- **GET search.php** — 60. Пример: 0 `ECONNRESET`
- **POST post_signals.php** — 14. Пример: 0 `ETIMEDOUT`
- **POST friends.php?accept** — 1. Пример: 0 `ETIMEDOUT`
- **POST messages.php** — 22. Пример: 0 `ETIMEDOUT`
- **GET posts.php?single** — 3. Пример: 0 `ETIMEDOUT`
- **POST like.php** — 77. Пример: 0 `ETIMEDOUT`
- **GET network.php?filtered** — 54. Пример: 0 `ETIMEDOUT`
- **POST projects.php?create** — 11. Пример: 0 `ETIMEDOUT`
- **POST support.php?ask** — 43. Пример: 0 `ETIMEDOUT`
- **GET friends.php?type=incoming** — 50. Пример: 0 `ETIMEDOUT`
- **GET polls.php** — 13. Пример: 0 `ETIMEDOUT`
- **ATTACK no-token POST posts.php** — 3. Пример: 0 `ETIMEDOUT`
- **POST posts.php** — 53. Пример: 0 `ETIMEDOUT`
- **POST verify-email.php** — 1. Пример: 0 `ETIMEDOUT`
- **POST login.php** — 1. Пример: 0 `ETIMEDOUT`
- **ATTACK bad-json posts.php** — 4. Пример: 0 `ETIMEDOUT`
- **ATTACK bad-json comments.php** — 4. Пример: 0 `EPIPE`
- **GET projects.php?action=explore** — 4. Пример: 0 `ETIMEDOUT`
- **ATTACK delete foreign post** — 7. Пример: 0 `ETIMEDOUT`
- **GET network.php** — 8. Пример: 0 `EPIPE`
- **GET projects.php?action=recommended** — 3. Пример: 0 `EPIPE`
- **GET comments.php** — 4. Пример: 0 `ETIMEDOUT`
- **ATTACK xss post** — 2. Пример: 0 `ETIMEDOUT`
- **POST polls.php?create** — 1. Пример: 0 `ETIMEDOUT`
- **GET projects.php?action=my** — 3. Пример: 0 `ETIMEDOUT`
- **ATTACK no-token GET messages.php** — 1. Пример: 0 `ETIMEDOUT`
- **GET messages.php?with** — 2. Пример: 0 `ETIMEDOUT`
- **ATTACK bad-json messages.php** — 2. Пример: 0 `ETIMEDOUT`
- **ATTACK sql search** — 2. Пример: 0 `ETIMEDOUT`
- **ATTACK sql network** — 2. Пример: 0 `ETIMEDOUT`
- **ATTACK huge message** — 2. Пример: 0 `ETIMEDOUT`
- **ATTACK private project detail** — 3. Пример: 0 `ETIMEDOUT`
- **ATTACK like -1** — 2. Пример: 0 `ETIMEDOUT`
- **ATTACK messages with -5** — 2. Пример: 0 `ETIMEDOUT`
- **ATTACK private project members** — 1. Пример: 0 `ETIMEDOUT`
- **ATTACK bad-json friends.php** — 1. Пример: 0 `ETIMEDOUT`
- **ATTACK bad-json like.php** — 1. Пример: 0 `ETIMEDOUT`
