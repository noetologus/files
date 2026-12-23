# Контракт Mathesis ↔ внешняя LLM (v30)

Документ описывает, что стенд отправляет модели, что принимает обратно, как ответ
проверяется и почему это двигает лестницу L0–L9. Реализация:
`assets/mathesis/llm-client.js` (домен, без DOM), панель — `assets/mathesis/llm-ui.js`.
Гейты: `node tests/test_v30_llm.mjs` (48 проверок), `node tests/test_v297_llm.mjs`
(40 проверок соединений и слияния), `node tests/test_v294_llm.mjs` (43 проверки
транспорта), `python3 tools/llm-panel-e2e.py` (49 проверок в браузере).

## 1. Почему старый формат не помогал

Прежний запрос просил «верни JSON с entities/symbols/equations» без единой связи с
тем, где остановился локальный конвейер. Ответ нельзя было проверить: цитат нет,
единицы необязательны, `homogeneous` не считался, а `fromBank` подставлял
`homogeneous = eqs.length` и `sorts = 3` — то есть L2 и L5 «проходили» на
выдуманных артефактах. Модель могла выдать красивый банк, который не двигал
лестницу честно, и пользователь видел «ни на что не влияет».

## 2. Запрос: `u3ve.mathesis.llm-task/1.1`

Один JSON-объект в user-сообщении; system-сообщение — жёсткие правила компилятора.

```jsonc
{
  "schema": "u3ve.mathesis.llm-task/1.1",
  "task": "bank-draft",
  "text": "…исходный текст целиком…",
  "ladder": {                    // где остановился локальный прогон
    "level": 3, "label": "Semantic graph",
    "missing": ["at least three signed edges"],
    "action": "assign signs: text → expert → data"
  },
  "known": {                     // что локальный конвейер уже нашёл
    "terms": [{ "lemma": "turbine", "pos": "noun", "count": 3 }],
    "quantities": [{ "name": "P_load", "unit": "MW" }],
    "equations": [{ "lhs": "P_total", "rhs": "P_gas" }]
  },
  "rules": {
    "evidence": "every row carries `quote`, an exact substring of `text`",
    "units": "from the text or empty; never converted",
    "numbers": "null when the text does not state them",
    "refusals": "list what the text leaves open instead of deciding it"
  },
  "output": { /* схема ответа, см. §3 */ }
}
```

Зачем каждое поле:

| Поле | Что даёт |
|---|---|
| `ladder` | модель видит конкретный незакрытый гейт, а не «построй модель» |
| `known` | ответ можно сверить построчно; модель не переизобретает имена |
| `rules.evidence` | требует цитату, без которой строка не станет фактом (L0) |
| `output` | схема ответа едет вместе с запросом, поэтому формат не дрейфует |

Ключ API в теле запроса не передаётся никогда (проверяется гейтом
`task.key-not-in-body`); он живёт в заголовке `Authorization`/`x-api-key` или в
query Gemini.

## 3. Ответ: `u3ve.mathesis.llm-payload/1.2`

```jsonc
{
  "schema": "u3ve.mathesis.llm-payload/1.2",
  "entities":    [{ "name": "GT1", "class": "process", "quote": "a gas turbine GT1", "reason": "the unit" }],
  "symbols":     [{ "id": "P_gas", "label": "gas power", "unit": "MW", "role": "independent",
                    "sort": "quantity", "pos": "noun", "domain": [0, 18], "value": null,
                    "discrete": false, "quote": "The gas unit P_gas covers the peak." }],
  "relations":   [{ "from": "P_wind", "to": "P_total", "sign": 1, "kind": "increases",
                    "quote": "Wind adds to the balance P_wind." }],
  "equations":   [{ "id": "e1", "lhs": "P_total", "rhs": "P_wind + P_gas - P_load",
                    "law": "balance", "quote": "Wind adds to the balance P_wind." }],
  "constraints": [{ "id": "c1", "lhs": "P_gas", "op": "<=", "rhs": "18",
                    "quote": "limits the gas unit P_gas to 18 MW" }],
  "objective":   { "sense": "min", "expr": "25 * P_gas", "quote": "…" },
  "series":      [{ "id": "P_load", "unit": "MW", "x": [1, 2], "y": [10.1, 12.4], "quote": "…" }],
  "refusals":    [{ "code": "TEXT-AMBIGUOUS", "construct": "efficiency",
                    "why": "the text gives no curve", "unlock": "what is eta at part load?" }],
  "notes": ["no efficiency curve"]
}
```

Закрытые словари (значение вне словаря понижается, а не падает):

- `role` ∈ `independent | output | parameter | constant`
- `sort` ∈ `quantity | asset | process | entity | place`
- `law` ∈ `balance | closure | constitutive | definition | constraint`
- `sign` ∈ `1 | -1`; отсутствие знака = ребро без полярности (L4 его не считает)
- `class` (entities) — словарь handoff; неизвестный класс переносится как `object`
  с диагностикой `LLM-ENTITY-CLASS`

## 4. Что проверяется локально

| Проверка | Код диагностики | Эффект |
|---|---|---|
| `quote` — точная подстрока текста (пробелы нормализуются) | — | факт с реальным `span` → L0 |
| `quote` найден только без учёта регистра | — | факт, помечен `folded` |
| `quote` не найден (пересказ) | `LLM-EVIDENCE` | строка остаётся, но уровень не даёт |
| синтаксис уравнения (`Expr.tryCompile`) | `LLM-SYNTAX-REJECTED` | строка выброшена |
| размерность (`NexusUnits.checkEquation`) | `LLM-DIM-MISMATCH` / `UNIT-SCALE-MISMATCH` | `homogeneous:false`, строка остаётся |
| единиц нет ни у одного символа уравнения | — | `homogeneous:null` (не «истина») |
| неизвестный `sort` | `LLM-SORT` | `sort` снят → символ считается нетипизированным |
| неизвестный `class` сущности | `LLM-ENTITY-CLASS` | `object` |

`homogeneous` **всегда** считается стендом; флаг из ответа не используется.
Нормализатор банка перезаписывает это поле своим — вердикт восстанавливается после
нормализации (иначе «заявка модели» становилась бы фактом).

## 5. Отображение на лестницу

| Уровень | Что закрывает ответ | Как проверяется |
|---|---|---|
| L0 Evidence | `quote` в каждой строке | подстрока текста → `span` |
| L1 Terms | `symbols[].pos` + глагол из `relations` | ≥5 терминов, есть noun и verb |
| L2 Sorts | `symbols[].sort` | ≥3 сорта и **ноль** нетипизированных |
| L3 Semantic graph | `relations` + `equations` | ≥3 ребра, изолированных <60% |
| L4 Polarities | `relations[].sign` | ≥3 подписанных ребра |
| L5 Dimensions | `symbols[].unit`, уравнения | все количества с единицей, все уравнения гомогенны |
| L6 Laws | `equations[].law` | ≥1 закон |
| L7 System | роли + `equations` | `dof = 0` (считает `SynthesisBank.analyze`) |
| L8 Validation | `series` + уравнение для ряда | реальный holdout-фит (`SolverCore.estimate`) |
| L9 Twin | `holdout().updates` | фит обновил хотя бы один параметр; стенд не ведёт живой цикл оценивания состояния |

Правило слияния: ответ **добавляется** к локальным артефактам. Локальный факт
нельзя стереть, а уровень не может упасть из-за ответа; если падение всё же
случилось, панель пишет `⚠ lost Lk` и показывает причину.

## 6. Что видит пользователь

- `#mg-llm-status`: `LLM CONNECTED · <имя соединения> · <мс> · N quote(s) verified · K unverified · R row(s) refused`
- `#mg-deep-status`: `deep · L3 → L8 Validation · closed L3,L4,L5,L6,L7 · 12 quote(s) verified`
- кнопка `Back to the offline run` возвращает детерминированный отчёт;
- отказ модели (`refusals`) попадает в отчёт и в сертификат как вопрос инженеру.

## 7. Соединения и ключи

- Профиль = имя + провайдер + Base URL + модель. Хранится в
  `u3ve.mathesis.llm.profiles` (localStorage), ключа там нет.
- Ключ принадлежит профилю: слот `u3ve.mathesis.llm.keys.<keyRef>` в
  **sessionStorage** (умрёт с вкладкой) или в localStorage только при
  отмеченном «remember». `Use` читает ключ своего профиля и никогда не
  подставляет ключ другого провайдера.
- `Save connection` пишет профиль, `Use` загружает, `Delete` удаляет,
  `Forget key` стирает оба слота.
- Смена провайдера не затирает введённый вручную endpoint.

### 7.1 Локальные модели и Chrome Private Network Access

Публичная https-страница не может звать `http://localhost:11434` в Chrome:
Private Network Access блокирует запрос до CORS, даже если CSP разрешает
`http://localhost:*`. Клиент возвращает `LLM-PNA` с подсказкой. Рабочие пути:

1. открыть стенд с локального origin: `python3 -m http.server 8080` и
   `http://localhost:8080/mathesis.html`;
2. поставить локальный прокси, который отвечает
   `Access-Control-Allow-Private-Network: true` на preflight;
3. для Ollama всё равно нужен `OLLAMA_ORIGINS=<origin страницы>`.

Проверено: страница с `http://127.0.0.1:8080` подключается к мок-провайдеру на
`http://127.0.0.1:18080/v1`; та же страница с публичного https получает
`LLM-PNA`.

### 7.2 Почему тест соединения не душит thinking-модели

Ping шлёт `maxTokens: 2048`, JSON-проба — `4096`. Малый лимит (16) на Gemini 2.5
и OpenAI reasoning съедался размышлением, ответ приходил пустым, и панель
показывала ошибку при верном ключе. Пустой ответ с `finish_reason=length` /
`MAX_TOKENS` теперь прямо говорит поднять лимит.

## 8. Отказы, которые видит пользователь вместо «ничего не произошло»

| Код | Когда |
|---|---|
| `LLM-NO-FETCH` | окружение без fetch |
| `LLM-HTTP` (+`status`, `hint`) | 401/403/404/429/5xx с подсказкой |
| `LLM-TIMEOUT` | нет ответа за `timeoutMs` (по умолчанию 120 с) |
| `LLM-NETWORK` | CORS/офлайн/недоступный хост |
| `LLM-PNA` | Chrome не пускает публичную https-страницу к localhost |
| `LLM-CSP` / `LLM-MIXED-CONTENT` | CSP или mixed content заблокировали запрос |
| `LLM-SHAPE` | ответ без текста или без JSON |
| `LLM-SCHEMA` | JSON без `symbols` и `equations` |
| `LLM-PROFILE-NOT-FOUND` | профиль удалён/не сохранён |
| `connector not loaded` | модуль не загрузился (403 → режим файла 600) |

Последняя строка — тот самый дефект v29.4: `llm-client.js` и `llm-ui.js` уехали с
правами `0600`, сервер отвечал 403, `init()` молча выходил. Теперь панель пишет
причину, а `tools/audit-static.js` (гейт `deploy.mode`) не даёт отгрузить
нечитаемый файл.

## 8. Qwen / Alibaba Model Studio (v30.1, исправлено)

Qwen разделён на два пресета, потому что это два разных хоста с разным CORS:

| Пресет | Base URL | Браузерный вызов |
|---|---|---|
| `qwen` — DashScope (direct) | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | прямой: хост отвечает на preflight и присылает `Access-Control-Allow-Origin` |
| `qwen` — DashScope China | `https://dashscope.aliyuncs.com/compatible-mode/v1` | прямой |
| `qwen-token-plan` | `https://token-plan.maas.qwencloudapi.com/compatible-mode/v1` | только через релей/прокси: CORS-заголовков нет |

`needsProxy:true` теперь стоит только у `qwen-token-plan`. Прямой пресет
`qwen` **не блокируется до сети**. Старый профиль `provider:"qwen"` с
Token Plan URL при загрузке автоматически мигрирует в `qwen-token-plan`;
обратная замена DashScope URL возвращает прямой пресет.

Для Token Plan клиент до сети возвращает `LLM-CORS-PROXY-REQUIRED` и
подсказывает:

1. переключиться на `qwen` (DashScope direct) — это рабочий путь для браузера;
2. loopback-релей `python3 tools/llm-relay.py` (или `tools/llm-local.sh`),
   Base URL `http://localhost:8787/compatible-mode/v1`;
3. same-origin маршрут хоста `/llm-proxy/qwen/` (пример nginx:
   `deploy/nginx-llm-proxy.conf`).

Поле `Proxy` в панели принимает loopback-мост и отправляет реальный адрес в
`X-LLM-Target`. Релей разрешает только allowlist хостов и никогда не печатает
`Authorization`.

### 8.1 Релей и живой маршрут (v30.4)

Релей отвечает на `GET /__relay`:

```json
{"ok": true, "relay": "u3ve.llm-relay/1.0", "target": "https://…", "port": 8787,
 "allowed": ["dashscope-intl.aliyuncs.com", "…"], "aliases": {"token-plan.maas.qwencodeapi.com": "token-plan.maas.qwencloudapi.com"}}
```

Панель вызывает этот адрес до `Test`, `Verify` и глубокого разбора. Молчащий
loopback-прокси — это `LLM-RELAY-DEAD` с командой запуска, а не `LLM-NETWORK`:
«процесс не запущен» и «провайдер недоступен» требуют разных действий.
Собственные JSON-ошибки релея — `LLM-RELAY-UPSTREAM` (цель ответила ошибкой) и
`LLM-RELAY-HOST` (хост не в allowlist).

Фиксированный `RELAY_TARGET` сильнее заголовка `X-LLM-Target`: панель всегда
шлёт свой Base URL, поэтому оператор должен побеждать. Голый хост Qwen
(`…qwencloudapi.com`, `….aliyuncs.com`) дополняется до
`/compatible-mode/v1`: иначе однострочник из документации отправлял
`/chat/completions` в корень хоста и получал 404.

`token-plan.maas.qwencodeapi.com` не имеет DNS-записи. Канонический хост —
`token-plan.maas.qwencloudapi.com`; алиас принимается и переписывается в
`normalizeConfig`, релее и видимом поле Base (с пояснением в строке маршрута).

Сохранённый профиль хранит `proxy` (`publicProfile`), поэтому `Test → Save → Use`
после перезагрузки сохраняет маршрут. Строка `route · relay
http://localhost:8787` показывает активный маршрут, а успешный статус содержит
`relay http://localhost:8787`.

Гейты: `node tests/test_v304_handoff_llm.js` (35 проверок: реальный процесс
релея + реальный upstream, Test/Save/Use через перезагрузку, мёртвый релей,
точные id из `/models`, ключ только в `Authorization`) и
`python3 tools/llm-relay-e2e.py` (25 проверок в Chromium: алиас, неверный id,
Test → Save → Use, убитый релей).

`jsonMode` по умолчанию `prompt`. `Verify model` и `Test connection` делают
`/models`; если список доступен и запрошенного id в нём нет, тест соединения
возвращает `LLM-MODEL-UNKNOWN` и не сохраняет зелёный профиль. При отсутствии
`/models` возвращается `LLM-MODELS-UNAVAILABLE`, а не выдуманный «успех».

## 9. Что не входит в L9

`holdout()` возвращает число обновлённых параметров, поэтому L9 достижим на
статическом прогоне. Это не цикл оценивания состояния: стенд не хранит
обновлённое состояние между запусками и не выдаёт фильтр Калмана за twin.
