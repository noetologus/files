# Сравнительный аудит: наша U3VE v21 «Атлас-Интеграл» против версии другой нейросети

**Сравниваемые объекты:**

- **OURS** — `/workspace/project/u3ve-model-stand-v21`, наша v21, релизный архив `u3ve-model-stand-v21-final.zip`.
- **OTHER** — `u3ve-model-stand-v20` из Google Drive, по факту гибрид `v20.1` + `TZ_V21` + `Deriver 1.1`.

**Дата:** 2026-12-11.
**Метод:** diff инвентаря, diff общих модулей, чтение документов, запуск гейтов, проверка артефактов, ручной запуск Deriver на `value-bank`.

---

## 1. Главный вывод

Это **не «старая и новая версия» одного продукта**, а две разошедшиеся ветки.

| Ветка | Что она развивает | Что у неё сильнее |
|---|---|---|
| **OURS v21** | Mathesis → Synthesis, финальный патч идентификаторов, handoff, большие файлы, bounds, тесты | Надёжность Mathesis-перехода, релизная дисциплина, UI-переходы |
| **OTHER v21.2** | France/RTE-слой: архетипы, value-bank, Deriver, param-map, series-binding, units | Онтология данных, вывод соотношений, привязка рядов, научная честность |

**Практический вывод:** не «заменить» одну версию другой, а **портировать data-layer OTHER в OURS**, сохранив наши финальные исправления. Если взять OTHER целиком, мы потеряем финальный патч Mathesis и получим красный релизный контур. Если оставить только OURS, мы не получим главных новых функций: Deriver, archetypes, series-time, unit provenance.

---

## 2. Количественная картина

| Показатель | OURS v21 | OTHER v21.2 | Комментарий |
|---|---:|---:|---|
| Файлов | 378 (с архивами) | 377 | почти равный объём |
| JS-файлов | 173 | 160 | у нас больше модулей |
| JS-строк | 56 352 | 56 538 | почти равный код |
| Markdown в корне | 73 | 76 | у OTHER больше документов |
| Node-гейтов | 31 | 31 | разные наборы |
| Python-гейтов | 4 | 4 | равный контур |
| E2E-скриптов | 7 | 7 | оба не запускались |
| `*-check.js` | 26 | 27 | у OTHER на один больше |
| Размер архива | 12,17 MB | 14,05 MB | OTHER тяжелее на 1,9 MB |
| `index.html` скриптов | 3,02 MB | 4,10 MB | OTHER тяжелее на 36% |
| `synthesis.html` скриптов | 1,94 MB | 2,87 MB | OTHER тяжелее на 48% |
| `mathesis.html` скриптов | 0,87 MB | 1,73 MB | OTHER тяжелее на 98% |
| `tests/run.js` | 72 проверки | нет | у OURS есть unit-runner |
| `problem.js` | 3 902 строки | 4 155 строк | OTHER больше на 253 строки |
| `unify.js` | 1 317 строк | 1 352 строки | OTHER +35 |
| `graph.js` | 1 102 строки | 1 082 строки | OURS +20 (bounds) |
| `mathesis.js` | 489 строк | 289 строк | OURS +200 (финальный патч) |
| `mathesis/equations.js` | 442 строки | 237 строк | OURS +205 |
| `synth/ui.js` | 644 строки | 392 строки | OURS +252 (handoff/import) |
| `deriver.js` | нет | 631 строка | OTHER-only |
| `deriver-ui.js` | нет | 774 строки | OTHER-only |
| `deriver-bank.js` | нет | 865 KiB / 26 строк | OTHER-only, тяжёлый generated |
| `value-bank.json` | нет | 886 KiB | OTHER-only |
| `corpus-nl.json` | нет | 3,0 MiB | OTHER-only, не грузится страницами |

---

## 3. Матрица функций

Обозначения: ✅ есть и работает; ⚠️ есть частично/с оговоркой; ❌ нет.

### 3.1. Mathesis: текст → банк

| Функция | OURS | OTHER | Комментарий |
|---|---|---|---|
| Разбор `@param` | ✅ | ✅ | базовая поддержка у обоих |
| `@param` с `*`/экспонентой | ✅ | ⚠️ | у OTHER уже, без наших допусков |
| `@data` с `,`/`;`/знаком/экспонентой | ✅ | ⚠️ | у OTHER уже |
| `@data obs_<symbol>` → `symbol/base/target` | ✅ | ❌ | у OTHER нет; это причина `data.detached` |
| Русская лемматизация `ident()` | ✅ | ❌ | у OTHER «газа/газ» могут разойтись |
| Санитизация идентификаторов с пробелами | ✅ | ❌ | у OTHER `grid demand` может стать `q0` |
| Слияние C1–C5 balance + influences | ✅ | ❌ | у OTHER один банк перезаписывает другой |
| Multi-influence → одна additive balance | ✅ | ❌ | у OTHER влияния могут стать alternatives |
| `gain_*` = ratio размерностей (MW/MW = 1) | ✅ | ❌ | у OTHER `gain` может быть `MW` |
| `@param` значения → `constant` | ✅ | ❌ | у OTHER `demand` остаётся output и даёт conflict |
| Constraint: объект, а не агент | ✅ | ❌ | у OTHER `Operator limits demand` может сделать оператора переменной |
| `fromBank` (reverse handoff) | ✅ | ❌ | у OTHER нет |
| Sealed bank envelope | ✅ | ❌ | у OTHER прямой localStorage |
| Export model file / bank envelope | ✅ | ❌ | у OTHER только report JSON |
| Import transfer / upload model | ✅ | ❌ | у OTHER нет |
| `Send bank back` | ✅ | ❌ | у OTHER нет |
| Handoff journal / registry | ✅ | ❌ | у OTHER нет |
| Large import 512 MB streaming | ✅ | ❌ | у OTHER нет |

**Вывод:** Mathesis-часть у OURS заметно более зрелая. OTHER здесь — более ранняя ветка, несмотря на France-слой.

### 3.2. Synthesis: банк → система

| Функция | OURS | OTHER | Комментарий |
|---|---|---|---|
| Bank parser / explicit / implicit | ✅ | ✅ | база общая |
| Kernel / units / conflicts | ✅ | ✅ | база общая |
| Discover from data | ✅ | ✅ | база общая |
| Apply discovered equation | ✅ | ❌ | у OTHER кнопки нет |
| Diagnose operating point | ✅ | ❌ | у OTHER acyclic chain может ложно получить `needs-inversion` |
| Fallback to solver on `needs-inversion` | ✅ | ❌ | у OTHER нет |
| Bounds не считаются structural rows | ✅ | ❌ | регрессия OTHER, см. §5 |
| `series-time` binding | ❌ | ✅ | ключевая новая функция OTHER |
| `series-index` binding | ❌ | ✅ | ключевая новая функция OTHER |
| Raw payload `years[] + values[]` | ❌ | ✅ | OTHER читает голые кривые |
| Time label normalization | ❌ | ✅ | OTHER: epoch ms/s, ISO, offset |
| `series-ambiguous/gap/length` refusals | ❌ | ✅ | OTHER не усекает и не повторяет |
| `bound[].unit` | ❌ | ✅ | OTHER несёт единицу источника |
| `units_unknown` | ❌ | ✅ | OTHER считает слепое пятно |
| `declared_elsewhere` | ❌ | ✅ | OTHER называет имена, которые надо объявить |
| Set names are not values | ❌ | ✅ | OTHER не требует `\mathcal S` как число |
| Nested sum fix | ❌ | ✅ | OTHER исправил `ΣΣ` по одной оси |

**Вывод:** Synthesis-ядро у OTHER глубже по данным и размерностям. OURS сильнее по UI-переходам, диагностике и bounds.

### 3.3. France data layer

| Функция | OURS | OTHER | Комментарий |
|---|---|---|---|
| Archetype registry | ❌ | ✅ | 85 архетипов / 1010 узлов / 2943 формулы |
| Archetype bindings | ❌ | ✅ | 3 записи, 2 архетипа, 1 decidable |
| Archetype coverage/decidable metric | ❌ | ✅ | 78 nodes за A60 |
| Archetype decision engine | ❌ | ✅ | A60 CV 12/15, 0 solved |
| Value bank snapshot | ❌ | ✅ | 23 datasets / 272 series / 27 507 points |
| Deriver (data-derived relations) | ❌ | ✅ | 1 identity, 19 bridges, 2 duplicates, 0 fitted |
| Horizon matrix | ❌ | ✅ | 23 horizons, 133 pairs, 44 960 untestable pairs |
| Param map | ❌ | ✅ | 86 missing names, 12 candidates, proposals-only |
| Math defects census | ❌ | ✅ | 311 forms, 44 decision-unbound, 267 missing |
| FR corpus | ❌ | ✅ | 2 943 records / 78 distinct |
| NL corpus | ❌ | ✅ | 3 MiB, 94 194 records |
| `From data` UI | ❌ | ✅ | кнопка на 3 страницах |
| Archetypes doc link | ❌ | ✅ | `ARCHETYPES-FR.md` |
| `TZ_V21` / France docs | ❌ | ✅ | `TZ_V21`, `MATHESIS-FRANCE-V21`, `DECISIONS-FR` |

**Вывод:** это главный дефицит OURS. Здесь OTHER даёт не «ещё одну кнопку», а другой класс продукта: модель как архетип + данные как наблюдения + Deriver как доказательство.

### 3.4. Тесты и гейты

| Гейт | OURS | OTHER | Комментарий |
|---|---|---|---|
| `lint` | ✅ | ✅ | оба |
| `v21-tests` | ✅ 72 | ❌ | наш unit-runner |
| `large-import` | ✅ 26,3 MB | ❌ | наш streaming |
| `audit-static` | ✅ 30 warnings | ❌ 1 fail + 30 warnings | AGENTS |
| `security` | ✅ 27 warnings | ✅ 27 warnings | оба |
| `smoke` | ✅ | ✅ | |
| `sim` | ✅ 6 | ✅ 6 | |
| `universal` | ✅ 15 | ✅ 15 | |
| `modular` | ✅ | ✅ | |
| `ingest` | ✅ 14 | ✅ 14 | |
| `data` | ✅ 23 | ✅ 23 | |
| `synthesis` | ✅ 18 | ✅ 18 | |
| `nexus` | ✅ 27 | ✅ 27 | |
| `atlas-synth` | ✅ 33 | ✅ 33 | |
| `atlas-system` | ✅ 42 | ✅ 42 | |
| `latex` | ✅ 33 | ✅ 33 | |
| `symbolic` | ✅ 57 | ✅ 57 | |
| `propagate` | ✅ 18 | ✅ 18 | |
| `problem-lift` | ✅ 20 | ✅ 20 | |
| `ident` | ✅ 29 | ✅ 29 | |
| `deriver` | ❌ | ✅ 20 | OTHER-only |
| `archetype` | ❌ | ✅ 16 (freshness skip) | OTHER-only |
| `graph` | ✅ 47 | ✅ 48 | OTHER passes, но bounds-регрессия |
| `kernel` | ✅ 31 | ✅ 31 | |
| `mathesis` | ✅ 57 | ✅ 57 | |
| `ui-binding` | ✅ 15 | ❌ 1 fail | bounds regression |
| `scroll-tex` | ✅ 15 | ✅ 15 | |
| `gaps` | ✅ 22 | ✅ 22 | |
| `coupling` | ✅ 22 | ✅ 22 | |
| `index-sets` | ✅ 9 | ✅ 9 | |
| `index-sets-measure` | ✅ 6 forms | ✅ 6 forms | |
| `problem` | ✅ 48 (3 skipped) | ❌ 58 passed / 3 failed | OTHER зависит от FR |
| `unify` | ✅ 12 | ✅ 13 | OTHER +times/units |
| packaging | ✅ PASS | ❌ 8 problems | manifest stale |
| browser E2E | SKIP (нет Playwright) | SKIP | у обоих |

**Вывод:** OURS проходит свой контур; OTHER имеет более широкий набор проверок, но не проходит релиз. При этом `graph-check` OTHER не ловит регрессию, которую ловит `ui-binding` — это важный пробел в тестах.

### 3.5. Документация и версии

| Показатель | OURS | OTHER |
|---|---|---|
| Версия UI | v21.0 | v20.1 |
| `TZ_V21.md` | ❌ | ✅ |
| `TZ_V20.md` | ✅ | ✅ |
| `MATHESIS-FRANCE-V21.md` | ❌ | ✅ |
| `ARCHETYPES-FR.md` | ❌ | ✅ |
| `DECISIONS-FR.md` | ❌ | ✅ |
| `README` packaging version | v21 | v14 |
| Cache query | v222 | v162 |
| Единая версия | почти | нет |

---

## 4. Что именно есть у OTHER, чего нет у OURS

Ниже — не «файлы», а функции, которые надо оценить к портированию.

### 4.1. Deriver — вывод соотношений из данных

**Что делает:** читает `value-bank`, находит соотношения между рядами, сертифицирует только `dof=0` identities, отдельно показывает fitted (внутри одного датасета и с запасом наблюдений), duplicates, near misses и untestable.

**Доказательство:** `node` на `value-bank`:

```text
identities = 1
bridges = 19 (17 direct + 2 rollup)
duplicates = 2
fitted = 0
near_misses = 14
untestable_pairs = 44 960
horizons = 23
```

**Почему это важно:** это единственный слой, который отвечает на вопрос «что данные говорят сами», не подставляя числа по имени. Он не заменяет Mathesis; он дополняет его.

**Что портировать:** `assets/synth/deriver.js`, `deriver-ui.js`, `deriver-bank.js`, `data/atlas/value-bank.json`, `tools/deriver-check.js`, `From data` кнопку. Но `deriver-bank` 865 KiB — лучше грузить JSON/чанками, а не на каждую страницу.

### 4.2. Archetype registry — модель как объект

**Что делает:** сворачивает 1010 узлов с 2943 формулами в 85 уникальных наборов; привязка данных принадлежит архетипу; `decidable` считается по открытым именам, а не по узлам.

**Доказательство:**

```text
85 archetypes
1010 nodes covered
2943 formulas
max reuse ×78
32 groups with divergent summary
3 bindings
1 decidable archetype (A60, 78 nodes)
0 solved in decisions.json
```

**Почему это важно:** это правильная онтология для атласа. Без неё привязка 1810 узлов не масштабируется.

**Что портировать:** `data/atlas/archetypes.json`, `archetype-bindings.json`, `tools/build-archetypes.js`, `tools/archetype-check.js`, `ARCHETYPES-FR.md`. Но **не** переносить текущие 3 привязки как «готовое»: это scaffolding.

### 4.3. Series-time / series-index binding

**Что делает:** `problem.js` OTHER умеет связывать индексированный параметр `lambda_t` с рядом:
- по времени, если ось объявлена и длины совпадают;
- по позиции, если ряд ровно длины семейства;
- с отказами `series-ambiguous`, `series-gap`, `series-hole`, `series-length`.

**Доказательство:** `problem-check` §6.6a–j проходят; `series-time`/`series-index` в коде; `times`/`units` в `unify`.

**Почему это важно:** наш `problem.js` знает `declared` и снимок, но не умеет превращать временной ряд в `lambda_1…lambda_21`. Без этого Франция стоит на `read=0` при наличии рядов.

**Что портировать:** блок `flattenBank`/`seriesPoints`/`seriesByTime`/`bindValues` из OTHER, плюс `times`/`units` в `unify`, плюс `expr.js` nested-sum fix.

### 4.4. Unit provenance

**Что делает:** каждое связывание несёт `unit` источника; `units_unknown` считает, сколько чисел связано без единицы. Это не «проверка размерности» (её нельзя сделать без единиц в TeX), а **видимость слепого пятна**.

**Доказательство:** `problem-check` §6.6j; `unify` `units`; `bound[].unit`.

**Почему это важно:** иначе `21802.905` приходит туда, где λ — цена, и никто не видит, что это MW. Наш `Synthesis` проверяет units банка, но не провенанс связывания.

### 4.5. `declared_elsewhere`

**Что делает:** если binder объявил `u_t`, а строки говорят `u_ch/u_dis`, отказ `decision-unbound` перечисляет имена, которые надо объявить, вместо «не хватает чисел».

**Почему это важно:** это переводит дефект постановки в конкретную правку.

### 4.6. `math-defects` / `param-map` / `decisions`

Это не готовые функции, а **измерительные инструменты**:

- `math-defects`: 311 форм, 44 binder-fixable, 267 missing, 2 names;
- `param-map`: 86 missing names, 12 candidates, proposals-only;
- `decisions`: A60 CV 12/15, 0 solved.

Их ценность — в честной постановке «что чинить», а не в решённых числах. Портировать стоит формат и гейты, но не выдавать 0 solved за результат.

### 4.7. `From data` UI

**Что делает:** кнопка на трёх страницах, модальная панель, scope, findings, bridges, near misses, duplicates, horizons, copy JSON.

**Почему это важно:** слой без UI не используется. У нас нет этой панели.

---

## 5. Что есть у OURS, чего нет у OTHER

Это не просто «наши фичи»; часть из них — исправления регрессий, которые в OTHER отсутствуют.

### 5.1. Финальный патч Mathesis

- `sanitizeBank`: пробелы/дефисы/кириллица → безопасные идентификаторы.
- `mergeBanks`: C1–C5 law + legacy influences, а не overwrite.
- `mergeInfluences`: несколько влияний → одна additive balance.
- `gainUnit`: MW/MW = 1.
- `@param` → constant.
- `@data` → `symbol/base/target`.
- constraint target = регулируемая величина, агент — provenance.
- `ident` lemma для кириллицы.

**Последствие для OTHER:** его Mathesis-ветка не проходит наши acceptance-сценарии из финального ТЗ. Это не «у нас просто больше кода», а другой уровень корректности.

### 5.2. Handoff / transfer

- `assets/domain/handoff.js`, `canonical-json.js`, `fnv1a.js`, `dm.js`, `ladder.js`, `qualia.js`, `planner.js`;
- `assets/adapters/transfer-local.js`, `transfer-file.js`, `transfer-url.js`, `storage-local.js`, `clock-browser.js`;
- `assets/application/import-bank.js`, `assets/ui/handoff-panel.js`;
- `handoff-registry.json`;
- sealed envelope, TTL, checksum, import/export, journal.

**Последствие:** OTHER теряет вопрос при reverse handoff и не имеет проверяемого канала передачи.

### 5.3. Large import

- `assets/synth/large-import.js` 432 строки;
- потоковое чтение до 512 MB;
- `large-import-check` на 26,3 MB.

**Последствие:** OTHER не принимает большие Mathesis-отчёты без загрузки в память.

### 5.4. Bounds handling в graph

- OURS исключает `constraint/inequality` из structural rows и добавляет bounds symbols в `unknowns`.
- OTHER считает constraints уравнениями.

**Последствие:** OTHER `ui-binding` падает `[34,7,30] !== [30,5,28]`; модель с bounds выглядит иначе, чем должна.

### 5.5. Diagnose operating point / solver fallback

- OURS диагностирует банк в operating point и при `needs-inversion` пробует solver.
- OTHER этого не делает.

**Последствие:** ациклическая цепь может быть помечена `needs-inversion` без необходимости.

### 5.6. Apply discovered equation

- OURS: кнопка, `applyToBank`, пересчёт поверхности.
- OTHER: только показать candidate.

**Последствие:** OTHER не доводит discovery до банка.

### 5.7. Тесты

- OURS: `tests/run.js` 722 строки, 72 проверки, включая acceptance-сценарии финального ТЗ.
- OTHER: 31 gate, но нет unit-runner.

**Последствие:** у OTHER регрессии ловятся гейтами, но не точечными тестами; `graph-check` не поймал bounds-регрессию.

---

## 6. Общие/паритетные функции

Обе версии имеют:

- 31 node gate, 4 Python gate, 7 E2E scripts;
- `Mathesis` (но разной зрелости);
- `Synthesis`, `Nexus`, `Atlas`, `Ingest`, `Data`, `Gaps`, `Coupling`, `Problem`, `Unify`, `Kernel`;
- `security-check` 27 warnings;
- `lint`, `smoke`, `sim`, `universal`, `modular`, `latex`, `symbolic`, `propagate`, `ident`, `scroll-tex`, `index-sets`;
- браузерные E2E (не запускались из-за отсутствия Playwright).

Различия в общих модулях:

| Модуль | OURS | OTHER | Что это значит |
|---|---|---|---|
| `mathesis.js` | 489 | 289 | OUR финальный патч |
| `mathesis/equations.js` | 442 | 237 | OUR merge/sanitize/gain |
| `problem.js` | 3902 | 4155 | OTHER series/units |
| `unify.js` | 1317 | 1352 | OTHER times/units/accounting |
| `expr.js` | 319 | 349 | OTHER nested-sum fix |
| `graph.js` | 1102 | 1082 | OUR bounds fix |
| `diagnose.js` | 354 | 313 | OUR operating point/fallback |
| `kernel-ui.js` | 88 | 72 | OUR apply discovery |
| `synth/ui.js` | 644 | 392 | OUR import/transfer/handoff |
| `mathesis/ui.js` | 450 | 328 | OUR handoff/envelope |

---

## 7. Регрессии и риски при объединении

### 7.1. Нельзя просто заменить `graph.js` на OTHER

OTHER `graph.js` теряет bounds-логику. Если взять его, наш `ui-binding` снова упадёт. Нужно взять **наш** `graph.js` и добавить в него только то, что нужно для series/units, если там есть пересечения.

### 7.2. Нельзя просто заменить `problem.js` на OTHER

OTHER `problem.js` лучше по series/units, но он больше и зависит от `times`/`units` в `unify` и от `expr.js` nested-sum. Портировать нужно **связкой**:

```text
expr.js nested-sum
  + problem.js seriesPoints/timeLabel/seriesByTime/bindValues
  + unify.js times/units/overflow
  + problem-check §6.6a–j
```

Иначе получим либо неработающий series-time, либо дубли правил.

### 7.3. Нельзя брать `mathesis.js` OTHER

OTHER Mathesis — более ранняя ветка. Наши acceptance-сценарии (санитизация, merge, gain, @data, @param constant) в ней не проходят. Нужно оставить OURS и, если нужно, добавить в него France-слой отдельно.

### 7.4. Нельзя брать `deriver-bank.js` как есть на все страницы

865 KiB на `index`, `synthesis`, `mathesis` — это +0,87…1,7 MB к payload. Лучше:

- `value-bank.json` грузить только на страницах, где есть Deriver;
- или разбить на чанки по датасетам;
- или подключать по кнопке `From data`.

### 7.5. Нельзя считать `archetype` готовым слоем

3 привязки, 1 decidable, 0 solved — это не «85 моделей работают». Это scaffolding с измеренным долгом. При портировании нужно сохранить честные статусы и не превращать `decidable` в «solved».

### 7.6. Нельзя оставлять `AGENTS.md` как в OTHER

34 байта с абсолютным путём — это не память репозитория. При мерже нужен наш `AGENTS.md` (1832 байта) или эквивалент.

---

## 8. Рекомендуемая стратегия объединения

### Этап 0. Зафиксировать базу

- Оставить OURS как основную ветку.
- Зафиксировать `tests/run.js` 72 и все зелёные гейты.
- Не переносить `graph.js` OTHER.

### Этап 1. Портировать data-layer

1. `assets/synth/deriver.js`
2. `assets/synth/deriver-ui.js`
3. `assets/atlas/deriver-bank.js` (или JSON-загрузчик)
4. `data/atlas/value-bank.json`
5. `tools/deriver-check.js`
6. `From data` кнопку на 3 страницы

Критерий: `deriver` 20 проверок, UI показывает findings, `data.detached` не появляется.

### Этап 2. Портировать archetype layer

1. `archetypes.json`, `archetype-bindings.json`
2. `build-archetypes.js`, `archetype-check.js`
3. `ARCHETYPES-FR.md`
4. UI-панель архетипов (не только ссылка)

Критерий: 85 архетипов, 0 name-overlap, 3+ bindings, `decidable` честно.

### Этап 3. Портировать series/units

1. `expr.js` nested-sum fix.
2. `problem.js` seriesPoints/timeLabel/seriesByTime/bindValues.
3. `unify.js` times/units/overflow.
4. `problem-check` §6.6a–j.

Критерий: `series-time` связывает 1911 значений на внешнем банке (как в OTHER), `units_unknown` виден, `declared_elsewhere` называет имена.

### Этап 4. Сохранить наши финальные фиксы

- `mathesis.js` / `mathesis/equations.js` — OURS.
- `graph.js` — OURS.
- `diagnose.js` — OURS.
- `kernel-ui.js` — OURS.
- `synth/ui.js` — OURS + `From data` вкладка.
- `tests/run.js` — OURS + новые тесты.

### Этап 5. Релизная гигиена

- `AGENTS.md` — OURS.
- manifest — пересобрать.
- версия — одна.
- docs — синхронизировать 5/19 bridges, 270/311 forms.
- `work/harness.js` — добавить или убрать зависимость.
- FR-фикстура — в поставку или явный skip.

---

## 9. Матрица приоритетов

| Приоритет | Что | Почему |
|---|---|---|
| P0 | Не брать `graph.js` OTHER | bounds-регрессия |
| P0 | Не брать `mathesis.js` OTHER | потеря финального патча |
| P0 | Починить `AGENTS.md`/manifest, если берём OTHER | релизные гейты |
| P1 | Deriver + value-bank | главная новая функция |
| P1 | Archetype registry + bindings | главная онтология |
| P1 | series-time/index + units | главная функция компилятора |
| P2 | `math-defects` full list | измеримость |
| P2 | `param-map` forms_total | измеримость |
| P2 | UI архетипов | слой без UI не используется |
| P3 | Разбить `problem.js`/`deriver-bank` | производительность/ревью |

---

## 10. Итоговая оценка

| Критерий | OURS v21 | OTHER v21.2 |
|---|---:|---:|
| Mathesis-корректность | 9/10 | 5/10 |
| Synthesis UI/handoff | 9/10 | 5/10 |
| France data layer | 1/10 | 9/10 |
| Series/units binding | 3/10 | 9/10 |
| Archetype/ontology | 1/10 | 9/10 |
| Тесты | 8/10 | 6/10 |
| Релизная готовность | 9/10 | 3/10 |
| Воспроизводимость | 8/10 | 3/10 |
| Документация | 7/10 | 6/10 |
| **Суммарно** | **7,0/10** | **6,0/10** |

**Формула:** OURS — более надёжный продукт; OTHER — более глубокий исследовательский слой. Лучший результат — **OURS + data-layer OTHER**, а не выбор одной из версий.

---

## Приложение A. Уникальные файлы OTHER

```text
ARCHETYPES-FR.md
DECISIONS-FR.md
MATHESIS-FRANCE-V21.md
TZ_V21.md
assets/atlas/deriver-bank.js
assets/synth/deriver-ui.js
assets/synth/deriver.js
data/atlas/archetype-bindings.json
data/atlas/archetypes.json
data/atlas/corpus-fr.js
data/atlas/corpus-fr.json
data/atlas/corpus-nl.js
data/atlas/corpus-nl.json
data/atlas/decisions.json
data/atlas/math-defects.json
data/atlas/param-map.json
data/atlas/value-bank.json
data/fixtures/README-snap.md
data/fixtures/fr-index-sets.snap.json
data/fixtures/fr-value-bank.snap.json
tools/archetype-check.js
tools/axis-probes.js
tools/build-archetypes.js
tools/build-atlas-corpus.py
tools/build-deriver-bank.py
tools/build-math-defects.js
tools/build-param-map.js
tools/decide-archetypes.js
tools/deriver-check.js
tools/rank-archetypes.js
tools/watch_children.sh
tools/watch_unifier.sh
```

## Приложение B. Уникальные файлы OURS

```text
.gitignore
ADR_017_THREE_VENDORING.md
assets/adapters/clock-browser.js
assets/adapters/storage-local.js
assets/adapters/telemetry-console.js
assets/adapters/transfer-file.js
assets/adapters/transfer-local.js
assets/adapters/transfer-url.js
assets/application/import-bank.js
assets/domain/archetypes.js
assets/domain/canonical-json.js
assets/domain/dim-algebra.js
assets/domain/dm.js
assets/domain/fnv1a.js
assets/domain/handoff.js
assets/domain/ladder.js
assets/domain/planner.js
assets/domain/qualia.js
assets/synth/large-import.js
assets/ui/handoff-panel.js
assets/understanding/c1_lexicon.js
assets/understanding/c2_semgraph.js
assets/understanding/c4_quant.js
assets/understanding/c5_laws.js
assets/understanding/pipeline.js
assets/vendor/three-warning-filter.js
handoff-registry.json
tests/run.js
tools/large-import-check.js
u3ve-model-stand-v21-final.tar.gz
u3ve-model-stand-v21-final.zip
u3ve-model-stand-v21.tar.gz
u3ve-model-stand-v21.zip
```

## Приложение C. Проверочные команды

```bash
# OURS
cd u3ve-model-stand-v21
node tests/run.js
bash tools/gates.sh --fast

# OTHER
cd audit_other/u3ve-model-stand-v20
bash tools/gates.sh --fast
node tools/deriver-check.js
node tools/archetype-check.js
node tools/problem-check.js
python3 tools/package.py --check

# ключевые проверки OTHER
node -e "..." # Deriver on value-bank: identities=1, bridges=19, duplicates=2, fitted=0
node tools/build-math-defects.js   # MODULE_NOT_FOUND work/harness.js
node tools/build-param-map.js      # MODULE_NOT_FOUND work/harness.js
node tools/decide-archetypes.js    # EACCES /root/projects/france/...
```
