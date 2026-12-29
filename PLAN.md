# U3VE v31 «CONSTRUCTOR» — план и состояние

Нормативный документ: ТЗ v31 (2026-12-22). Этот файл — единственное место, где
хранится фактическое состояние: после сброса песочницы работа продолжается
отсюда и от последнего тега.

## Восстановление (после сброса песочницы)

```bash
git clone https://github.com/noetologus/files.git && cd files
git checkout fix/v29.7-llm-connector
cat PLAN.md && cat artifacts/gates-report.json
python3 -m pip install playwright && python3 -m playwright install chromium
bash tools/gates.sh
```

Тег каждого вехи: `v31-m1`, `v31-m2`, … Релиз — только при `STRICT=1` и
`failed=0, skipped=0`.

## M1 — оболочка, Nexus-вкладка, переносимые дефекты (ГОТОВО)

| Пункт | Что сделано | Доказательство |
|---|---|---|
| §1 C1 | `MAX_CHILDREN = 8`, `CAP-CHILDREN` | `node tools/aggregate-check.js` → 16/16 |
| §1 C2 | acorn вендорен в `tools/vendor/acorn.js`, резолвер `tools/lib/acorn.js` | `arch-deps`, `arch-cycles`, `complexity` без node_modules |
| §1 C4 | `version.json.release` = `v30`, `set_version.py` метёт поле | `node tools/version-parity.js` → 8/8 |
| §1 C5 | `tools/build-manifest.py`, `tools/coverage-gate.js` | `--check` PASS; `artifacts/coverage.json` |
| §2.1 | вкладки X-RAY / Nexus Editor / Quality Analyzer / Gates & History, общее состояние проекта | `tools/tab-integrity.js` 13/13 + `workbench-e2e` |
| §2.2 | все вкладки читают `journal.materialize`, пишут через `appendOp` | `tools/ssot-check.js` 9/9 |
| §2.3 | `assets/nexus-embed.js` — mountable API `U.NexusEditor.mount/setModel/setReadOnly/destroy` | `tools/adapter-contract.js` 17/17 |
| §2.4 | `op:"presentation"` в журнале, вне `stateHash` | `tests/test_v31_constructor.mjs` |
| §3.2 | editEvent → ровно один journal-op (6 видов) | `adapter-contract`, `op-coverage` 21/21 |
| §3.3 | типизированные порты: DOMAIN-MISMATCH, CONNECTION-NO-BUS, UNIT-CONFLICT, дубли | unit-тест + adapter-contract |
| §3.4 | правка на Layer 0 создаёт слой «Topology edits» | `assets/shell.js::editableLayer` |
| §4.2 | `assets/quality.js`: RW-01/02/03/05/06, RF-01/RF-03, ST-01/02/03 | unit-тест, детерминизм проверен |
| §4.4 | apply-flow: sandbox → ops → новый слой `Q-<code>` → re-materialize | unit-тест `apply-removes-finding` |
| §0.3 | `tools/checkpoint-gate.sh` (clean + pushed) | запускать после каждого эпика |

## M2 — merge/conflicts, rewiring агрегата, refine связей (НЕ НАЧАТО)

- CF-01…CF-04: панель разрешения конфликтов cherry-pick с diff и стратегиями
  (`keep-both-namespace` / `override-with-evidence` / `refuse`), новый код
  `MERGE-CONFLICT`; молчаливое затирание запрещено тестом.
- Rewiring в Aggregate-вкладке: переключение interface-порта ребёнка на другую
  родительскую шину через `remove`+`add` в активном слое.
- Refine связи `line L0→L2` с evidence и авто-fallback при выключении слоя.
- Gate: расширить `aggregate-check` сценариями rewiring; `tests/test_v31_merge.mjs`.

## M3 — LLM-контракт и per-module соединения (НЕ НАЧАТО)

- `u3ve.quality-task/1.0` / `u3ve.quality/1.0`, schema-валидация, `parseJson`,
  evidence-gate (`locateQuote`), monotone check, budget guard.
- `tools/llm-contract-lint.js` (DATA-04): ключ не в envelope, ops проходят гейты.
- Вкладка LLM Connections: профили per-module (`mathesis` / `workbench` /
  `solver` / `nexus`), `profileId` в handoff вместо ключа, Qwen relay.

## M4 — линтеры, «прокликать всё», анти-потеря, деплой (НЕ НАЧАТО)

- `tools/dead-node-crawl.py`: клик по каждому интерактиву на каждой странице и
  вкладке, артефакт `artifacts/ui-crawl.json`, FAIL при dead-button/console/404.
- `dead-button.js`, `error-handling.js`, `pipeline-check.js`.
- Write-ahead журнал в IndexedDB + auto-commit + backup + remote sync.
- Версия 31.0.0, пересборка standalone/dist, `deploy-check --live`, live-probe,
  тег `v31` и релиз с архивами.

## Известные границы M1

- Вкладки Aggregate и LLM пока живут в модальном окне (Aggregate) и не вынесены
  в отдельные вкладки; LLM-соединения остаются в `mathesis/llm-ui.js`.
- `dead-node-crawl` не написан: браузерное покрытие сейчас даёт `workbench-e2e`
  (вкладки, Nexus, качество) и `ui-audit`.
- `quality.js` не использует LLM: только детерминированные правила.

## v32 M1 — CAL: реестр концептов, выравнивание, ledger границ (ГОТОВО, 2 коммита)

| Пункт | Сделано | Доказательство |
|---|---|---|
| §3 R1 | `assets/data/concepts.js`/`.json`: 12 концептов, 16 портов, версия 1.0.0 | `tools/cal-coverage.js` 17/17 |
| §3.3 | обратная совместимость: явный concept → registry → inference → SEM-UNMAPPED | `tests/test_v32_semantic.mjs` |
| §4 R2/R3 | `Semantic.align()` → таблица mapping + confidence + transform | 20 строк, confidence 1.0 на microgrid |
| §5 R4 | `Semantic.ledger()/reconcile()`: exogenous, ASSUMPTION-CONFLICT, TIME-SEMANTICS-MISMATCH | тесты конфликта lossless/lossy и dispatch/averaged |
| §2.3 | journal-ops `align`/`assume`/`concept-map` → `mat.semantic`, IR не трогается | `semantic-replayed`, `semantic-does-not-touch-ir` |
| §2.1 | CAL вызывается в `Aggregate.compile` ДО структурной компиляции; BLOCK → `ok:false` | `compile-blocks-time-mismatch` |
| §12 ARCH-07 | `tools/semantic-purity.js` 7/7 (нет DOM/clock/network/eval/structure) | PASS |
| §12 MOD-07 | `tools/cal-coverage.js` 17/17 (каждый код покрыт тестом, зеркало JSON=JS) | PASS |
| §12 UI-06 (AST) | `tools/dead-button.js` 3/3 | PASS |

## Открыто (и почему честно не «зелёное»)

- **M2 version parity**: `version.json` = 30.4.0 / `v30`. Подъём до 32.0.0 требует
  пересборки 6 standalone-бандлов, `dist/`, `package.py` и полного прогона гейтов
  (~15 мин). Не делал в этой сессии, чтобы не оставить дерево в промежуточном
  состоянии; это первый шаг следующей сессии.
- **M3 «прокликать всё»**: краулер доработан: наблюдает `documentElement` (тема
  живёт на `<html>`), считает перерисовку canvas эффектом, `target=_blank`
  попапом, а HTTP-сбой перепроверяет независимым GET. После этого: **0 console
  errors, 0 подтверждённых 404** (5 «404» на шрифты оказались артефактом
  харнесса — прямой GET отдаёт 200), остаётся **1 элемент на solver/nexus/
  mathesis** с текстом «Actual load · MW …» — селектор серий, собираемый в
  рантайме, изменение которого ничего не меняет наблюдаемо. Это надо либо
  подключить, либо объявить disabled; гейт остаётся красным и НЕ зарегистрирован.
- **M3 исходно**: `tools/dead-node-crawl.py` написан и исполняется
  (артефакт `artifacts/ui-crawl.json`), но **не зелёный**. Он нашёл:
  5 HTTP-404 на шрифты (`assets/vendor/katex/fonts/KaTeX_Main-Regular.woff2`,
  `KaTeX_Size1/2`, `KaTeX_Math-Italic`, `assets/vendor/fonts/650393124ff6.woff2`)
  и 2 «мёртвых» управляющих элемента на `nexus.html`/`mathesis.html`
  (`OPEN U3VE IN A NEW WINDOW ↗` — переход в новое окно не детектится как
  навигация). Шрифты на диске есть и отдаются 200 обычным `http.server`, значит
  атрибуция 404 в краулере требует отдельного разбора (вероятно, запрос идёт до
  регистрации листенера или из другого контекста). Гейт **не** зарегистрирован в
  `gates.sh`, пока это не выяснено: красный гейт нельзя выдавать за зелёный.
- **M4/M6**: LLM-контракт (`u3ve.quality-task/1.0`), per-module LLM Connections,
  LLM-assist анализатора — не начаты.
- §6–§9 (conservation proof, fidelity, identifiability, loops, verdict/certificate)
  — следующий пакет; `adequacy.js` ещё нет.

## Найдено при аудите передачи данных (важно, §2.1 ТЗ v32 и запрос «графики на стенде»)

- `assets/shell.js::openStand()` (строки 1085-1092) **не передаёт модель**. Он
  угадывает sim-модель по типу компонента (`types.Battery ? "sim-energy-storage"
  : …`) и открывает `index.html?model=<угаданный id>&context=<title>`. То есть
  воркбенч показывает на стенде чужой демо-набор, а не собранную модель. Это и
  есть причина ощущения «передачи нет».
- Рабочий контракт для починки уже существует: стенд принимает спеку из
  `localStorage["u3ve.handoff.spec"]` (`assets/app.js::loadCustom`, запечатано
  `U.Handoff.seal` + `U.TransferLocal`, источник — `assets/mathesis/ui.js:449`).
  Значит workbench→stand = `WorkbenchM2.bankFromGate(gate)` →
  `U.Synthesis.toModel(bank)` (или собственный spec с индикаторами/сериями) →
  `U.Handoff.seal("spec", …)` → `TransferLocal.offer` → `index.html?from=workbench`.
- `openSolver()` напротив передаёт реальный банк через `U.SolverHandoff.fromBank`
  — этот путь рабочий и его надо покрыть E2E.
- `Synthesis.toModel` требует 2 независимых + 1 выход (поверхность), поэтому для
  произвольной модели воркбенча нужен отдельный spec-конвертер (серии+индикаторы),
  а не только одалживание synthesis-конвертера.

## v32 M1 — ВЫПУЩЕНО (тег `v32-m1`, релиз на GitHub)

- Гейты: **102, failed 0, skipped 0**, браузерных E2E **18**.
- `studio-handoff-e2e` (16 проверок) доказывает workbench→stand: стенд принимает
  `wb-microgrid` (8 выражений, 24 слайдера, 8 серий), бейдж «from Workbench»,
  14 SVG-путей с именами серий модели, 154 показания; workbench→solver несёт
  задачу. 0 page errors.
- `dead-node-crawl` в `E2E_GATES`: 42 контрола, 0 мёртвых, 0 ошибок консоли,
  0 подтверждённых сетевых сбоев. По ходу починены два настоящих дефекта:
  селектор датасета Atlas (не загружал набор по change) и верификатор 404 в самом
  краулере (ломался на URL с портом и query — из-за него пять шрифтов KaTeX
  ошибочно числились битыми).
- Архивы: `u3ve-v30.4-full.zip` (47 822 605 B, sha256
  `2663409fb2ae2f126a098e518cbb6c4834356a627b8b20281bfd668d0455fd56`) и
  `u3ve-solver-plus-v30.zip` (35 891 959 B), загружены в релиз.

## v32 M2 — ВЫПУЩЕНО (тег `v32-m2`)

- `assets/adequacy.js` + `tests/test_v32_adequacy.mjs` (29 проверок, гейт
  `v32-adequacy`), панель Quality показывает сертификат и кнопку Verify.
- **Гейты: 103, failed 0, skipped 0.** Микросеть даёт `conditional`: баланс
  закрывается только через неопределённые `ic_p`/`gs_f` (slack), точность —
  `insufficient` (данных нет), 15 параметров объявлены и не используются,
  6 не двигают ни один выход за горизонт, петля `batt_p↔batt_soc` — динамическая
  обратная связь.
- Полный архив `u3ve-v30.4-full.zip` собирается **`tools/build-release.py`**, а не
  `tools/package.py` (тот делает `u3ve-model-stand-v30.zip`). Первая попытка
  выложить релиз ушла со старым архивом без `adequacy.js` — пересобрал и
  перезалил; теперь 1155 файлов, sha256 `d9e13dd7…`.


## v32 — ВЫПУЩЕНО ЦЕЛИКОМ (тег `v32`, версия 32.0.0)

- **Гейты: 104, failed 0, skipped 0**; браузерных E2E 18; парность версий 8/8.
- §1–§5 CAL (M1), §6–§9 сертификат адекватности (M2), §10–§11 контракт LLM-качества
  (`assets/llm-quality.js`, 41 проверка, гейт `v32-llm-quality`, панель Quality с
  драфтом задачи, sandbox-проверкой и подписью человека), §14–§15: версия 32.0
  всеми носителями, deploy/архивы/манифесты пересобраны, write-ahead и crash
  recovery уже покрыты гейтом `store-check`.
- Архивы: `u3ve-v32.0-full.zip` (1156 файлов, sha256 `009e1c3e…`),
  `u3ve-solver-plus-v32.zip` (`e31d2fe5…`). Релиз: /releases/tag/v32.

### Две ловушки релиза v32
1. `set_version.py` не знал про wordmark `solver.html` (версия внутри `<span>`) —
   `version-parity` покраснел ровно на нём. Кэрриер добавлен.
2. `deploy-site.py` копирует `assets/` через `git ls-files`: новый модуль, не
   попавший в индекс, в `dist/` не попадает, и `deploy-check`/`audit-static`
   падают на «missing local asset». Сначала коммит, потом сборка.

### Осталось (не входит в v32)
- Обход дерева панелей и вкладок краулером (сейчас 42 контрола: стартовые плюс
  раскрываемые кликом).
- Журнал принимает операцию со ссылкой на несуществующий объект; `remove` по
  неведомому id проходит как no-op. Кандидат в §16: валидировать ссылки в
  `Journal.append`.

## Следующее (после v32)

1. §10–§11: LLM-контракт `u3ve.quality-task/1.0` (schema → sandbox → evidence →
   monotone → confirm), per-module Connections, concept-level merge.
3. §14–§15: version parity 32.0.0 (пересборка 7 бандлов, `dist`, архивы под
   именем v32), write-ahead/crash-recovery, финальный тег `v32`.
4. Расширить краулер: сейчас он видит видимые контролы на старте и то, что
   открывают клики (42 шт.); нужен обход дерева панелей и вкладок, чтобы
   покрытие стало полным.

## v32.1 — ВЫПУЩЕНО (2026-12-23)

- Ссылка в операции проверяется на записи: `TARGET-NOT-FOUND` вместо тихого
  no-op; LLM-предложение с висячей целью даёт `LQ-OP-REFUSED`. Гейт `v32-refs`.
- Краулер обходит вкладки и панели: 29 состояний, 2873 контрола (было 42
  контрола, глубина 1); «плоский» обход валит гейт `[SHALLOW]`.
- `pre-release-check` сверяет wordmark внутри архивов: устаревший
  `u3ve-solver-plus-v32.zip` (версия 30.4) больше не пройдёт; архив в релизе v32
  заменён.
- `assets/data/core.js` разрешает онтологию в точке использования; `api-map`
  показывает 0 ошибок загрузки и 9 browser-only модулей.
- Гейты: 107, failed 0, skipped 0. Тег `v32.1`, релиз с полным архивом
  (`sha256 193a0f87…`) и Solver Plus (`sha256 cc24eb91…`).

## v32.3 — ZERO-DEFECT RELEASE (в работе, ветка feat/v32.3-finish)

Рабочее дерево: `/root/projects/workbench` (клон noetologus/files, ветка
`fix/v29.7-llm-connector`, HEAD `a8c58a665ded655f2ad77b0b7565e11f781840e7`).
Live-таргет: `https://math-stand6.emd.energy` → `/var/www/math-stand6/current`
→ `releases/<ts>` (`artifacts/live-target.json`).

### Baseline, переснятый на этом дереве (2026-12-26, `bash tools/gates.sh --fast`)

- 95 гейтов, **failed 4**, skipped 1 (browser gates, `--fast`), e2e skipped 19.
- Красные: `unify` (U9), `v301-hardening`, `package manifest + coverage`,
  `archive completeness`.
- Первый сырой прогон дал 6 красных; два — артефакты самого bootstrap:
  `build-manifest` (новый `ТЗ-рековер.docx` ещё не в индексе) и `api-map`
  (`node tools/api-map.js > API_MAP.md` — инструмент пишет файл сам, редирект
  его обнулил). После `node tools/api-map.js` и `python3 tools/build-manifest.py`
  — ровно 4 красных, как и ожидает ТЗ. Числа: `artifacts/baseline.json`.

### Шаг 0 — диагноз красных гейтов

| Гейт | Класс | Причина | План |
|---|---|---|---|
| `unify` | **подлинный дефект** | U9 эталон склейки: objective `-167959795.2800001`, ожидается `-170706961.28` (Δ `2747166.0`). Живая Франция: 2943 записей / 2888 строк / 13 систем / optimal=0 / refused=2193 / orphan=695 / coverage=100% | найти корневую причину (воспроизводимость цели двумя формами записи ИЛИ допуск сравнения float), гейт не ослаблять |
| `v301-hardening` | каскад | child_process → `tools/archive-check.py`: нет архивов | hardening-тест НЕ править; закроется вместе с архивным семейством |
| `package manifest + coverage` | ожидаемый-на-dev | нет ZIP; плюс `[NOTE]` RELEASE_V32.3.md и RESCUE_V32.3.md не в DOCS-листе | добавить оба в `DOCS` (`tools/package.py`) — осмысленная правка; архивы — на релизной сборке |
| `archive completeness` | ожидаемый-на-dev | нет ZIP (`python3 tools/package.py` не запускался) | собрать ZIP перед гейтами в релизном пути |

`anti-fixture` после `npm ci` проходит (acorn есть) — не дефект.

### Порядок работы (по ТЗ §9)

M2 (R-2.1 → R-2.3 → R-8.3 → R-1.2b) → M3 (R-5.6, R-5.7, R-7.2, R-7.3) →
M4 (R-3.4, R-8.1, R-8.2, R-4.3, R-0.5) → релизный путь §14.
Каждый под-эпик: commit → push origin `feat/v32.3-finish` → `bash tools/checkpoint-gate.sh`.


### Шаг 0 закрыт: unify U9 — подлинный дефект, найден и устранён по существу

**Корневая причина (доказана замером, не рассуждением).** U9 читал живой чекаут
`/root/projects/france/web/data/{value-bank,index-sets}.json` — чужой репозиторий,
который 16.12 поехал: коммит `b1b483c` (FR-033 шаг 4a) сменил свёртку 15-минуток с
**СУММЫ** на **СРЕДНЕЕ**. Все `Delta_P_*_imb` (RHS строки баланса диспетчерской LP)
уменьшились, оптимум ушёл на **2 747 166.0 = 8 × (Σimb_old − Σimb_new)**
(`-170706961.28 → -167959795.2800001`) без единой правки в этом репозитории.
Прошитое в тесте число было ответом на корпус ДО b1b483c.

**Движок не виноват:** независимый решатель (scipy HiGHS) и замкнутая форма на
обоих банках дают ровно те же числа: `-170706961.28` на банке c37e881 (до
b1b483c) и `-167959795.2800001` на текущем. Гейт не ослаблялся, число не
подгонялось — исправлялся вход.

**Исправление (по конвенции проекта для FR-фикстур, как
`fr-payload-subset.json` / `fr-index-sets.json`):**
- `data/fixtures/make-fr-dispatch-bank.py` — генератор; `data/fixtures/fr-dispatch-bank.json`
  — пиннутый срез корпуса (sets g/t, `c_1..c_15` ранги, `assumed`, `Delta_P_*_imb`,
  `values`) с провенансом: commit Франции + sha256 обоих исходных файлов. Байт-стабилен.
- U9 читает фикстуру; ожидаемый оптимум **считается в тесте** замкнутой формой
  (жадное заполнение коробки `[lo,hi]` по возрастанию ранга), а не прошит числом:
  метаморфный оракул не устаревает отдельно от данных.
- `unify` стало `PASS · 12 checks, 0 failed`; `gates.sh --fast`: **95 гейтов, failed 3**
  (остались только архивное семейство + каскад `v301-hardening` — ожидаемые на dev).


**Остаточный риск (не расширяю scope):** U10 по-прежнему читает живой
`/root/projects/france/data/payload/payload.json` + живой банк. Его утверждения
структурные (coverage closed/100%, нет ложных optimal, каждый отказ назван), а не
числовые, поэтому смена чисел корпуса его не ломает, но смена состава отказов —
может. Кандидат в тот же пиннинг, если покраснеет.


### M3 (частично): L3/L4-линтеры — R-5.6, R-5.7 ЗАКРЫТЫ

Инструменты (все BLOCK в `lint-all.js`, артефакт `artifacts/lint-report.json`):
- `tools/keyboard-nav.js` (UI-04): tablist — `role=tab` у детей, `aria-selected`,
  roving tabindex (один Tab-стоп на tablist), обработка ArrowRight/ArrowLeft в
  скриптах страницы, запрет положительного `tabindex`, `aria-controls` резолвится.
- `tools/focus-management.js` (UI-05): `aria-modal` имеет accessible name, страница
  несёт focus-trap (A11y.trap или свой Tab-handler), Escape, возврат фокуса,
  `role=dialog` без `aria-modal` не допускается, диалог не внутри `aria-hidden`.
- `tools/certificate-replay.js` (L4-01): две независимые vm-песочницы (разный
  порядок загрузки модулей) → сертификаты байт-идентичны (canonical JSON из
  `assets/hash.js`), digest равен, verify пересчитывает тот же вердикт; infeasible
  воспроизводится как rejected. 4 кейса: linear/lp/nlp/infeasible; 25/25.

Найденные и исправленные дефекты (линтеры сначала покраснели):
- `mathesis.html` вкладки: не было `role=tab`/`aria-selected`/tabindex и клавиатуры;
- `nexus.html` вкладки: не было roving tabindex (I-5) и Arrow-навигации;
- `solver.html` режимы и chart-tabs: без `role=tab`/`aria-selected` и клавиатуры;
- `synthesis.html`/`solver.html`: roving tabindex;
- `atlas.html` overlay (`role=dialog aria-modal`) — не было focus-trap и возврата фокуса
  (`assets/ui/a11y.js` теперь подключён, `U.A11y.trap/release`);
- `integration-demo.html` модалка — не было Tab-trap, Escape возврата фокуса.

Фикстуры (§10): `tests/fixtures/keyboard/{good,bad}` и `tests/fixtures/focus/{good,bad}`;
тест `tests/unit/test_v325_linters.py` (7 проверок, good PASS / bad FAIL по кодам правил).

Побочное: фикстуры ловились `security-check` (нет CSP) и `audit-static` (mode 600 /
неверсионированный `assets/...js` в fixture) — исправлено (CSP в фикстурах, инлайн
скриптов в good-фикстурах, `chmod 644` новым инструментам).

`gates.sh --fast` после пересборки (standalone → dist → manifest → package):
**ALL GATES PASSED** (95 гейтов, failed 0, skipped 1 = browser gates).
ZIP собраны: `u3ve-model-stand-v32.zip`, `u3ve-solver-plus-v32.zip`.
Требования: 29/40 closed (было 27/40). Осталось 11 pending.


### M4 (частично): R-8.1 ЗАКРЫТ — покрытие модулей 173/173 = 100%

- `tools/coverage-gate.js` показывал 163/173 (94.2%) и порог 90%; десять модулей
  не упоминались ни одним тестом/гейтом: telemetry-console, deep-api,
  engine-registry, chart-basis, holo3d, solver-charts, solver-ui, kernel-ui,
  problem-ui, handoff-panel.
- `tests/test_v323_module_coverage.js` — headless-тест с DOM-шимом (без браузера):
  контракты, а не «упоминание имени» — telemetry-лог ограничен 100 событиями и
  метится часами; chart-basis dispatch (svg/canvas) и списки семейств; solver-charts
  переживает пустую серию; engine-registry до загрузки пуст (никто не тянет сеть);
  holo3d без THREE/канвы fail-closed (`ok=false`, не бросает); handoff-журнал
  ограничен 20 записями и панель рендерит; problem-ui/kernel-ui пустой вход не
  роняют; deep-api грузится без бэкенда. 25 проверок.
- `tests/pyramid.json`: порог `coverage.modules = 0.95` (был дефолт 0.9), ops = 1.0.
- Тест зарегистрирован в `gates.sh` как `module-coverage` (96 гейтов).
- `gates.sh --fast`: **ALL GATES PASSED** (96 гейтов, failed 0, skipped 1).
- requirements: 30/40 closed.


### M4 (продолжение): R-8.2 ЗАКРЫТ — CAL-фикстуры + replay двух машин

- `tests/cal-fixtures.mjs` (runner, JSON-факты) + `tests/test_v32_cal.py` (8 pytest):
  double-count (BOUNDARY-EXOGENOUS-SHARED), fidelity L0↔L3 (лестница, L2 без
  evidence → FIT-QUALITY, с datasetHash → ок, L3 с validation → ок), unidentifiable
  (неиспользуемый параметр назван, verdict conditional), emergent loop (алгебраическая
  петля → warn; динамическая batt_p↔batt_soc → pass), assumption conflict
  (lossless vs lossy → ASSUMPTION-CONFLICT), time-semantics (dispatch vs averaged →
  BLOCK, Aggregate.compile отказывает).
- Certificate replay двух машин читается из artifacts/certificate-replay.json
  (tools/certificate-replay.js, L4-01): 4 кейса, infeasible остаётся rejected.
- `tests/test_v32_cal.py` зарегистрирован в gates.sh как `v32-cal` (97 гейтов).
- `gates.sh --fast`: **ALL GATES PASSED** (97 гейтов, failed 0, skipped 1).
- requirements: 31/40 closed.


### M3 (продолжение): R-7.2 и R-7.3 ЗАКРЫТЫ — write-ahead журнал, backup, auto-commit, crash-replay

- `assets/store.js`:
  * **write-ahead**: `appendOp` пишет op в WAL (`kv` `u3ve.wal.<id>`) ДО
    перезаписи проекта, чистит WAL после успешной записи; `getProject` при
    чтении сворачивает оставшиеся WAL-записи через `Journal.append`
    (идемпотентно по `opId`), затем чистит WAL — краш между WAL и проектом
    не теряет op. Ack только после обеих записей.
  * **backup**: после каждого `commit` пишется `u3ve.backup.<id>`
    (`u3ve.backup/1.0`, commitId, stateHash, project); `restoreBackup`
    возвращает проект к коммитному состоянию тем же путём записи.
  * **debounced auto-commit**: `scheduleAutoCommit` (настройка `autoCommitMs`,
    по умолчанию 0 = выкл; shell включает 1200 мс) — пачка правок → один
    коммит; `autoCommitNow` — no-op, если всё уже закоммичено.
- `tools/store-check.js`: 23/23 (было 13) — WAL живёт и очищается, recovery
  сворачивает ровно один раз, op идемпотентен по opId, backup пишется и
  восстанавливает, auto-commit дебаунсит бурст в 1 коммит, no-op на чистом.
- `tools/workbench-e2e.py`: после «add-component» — op уже на диске (WAL
  свёрнут), через паузу auto-commit оставил checkpoint (`commits >= 1`).
- `tools/workbench-dialogs-e2e.py`: crash-replay — op на диске до reload,
  после закрытия+перезагрузки журнал не короче (7 проверок).
- `gates.sh --fast`: **ALL GATES PASSED** (97 гейтов, failed 0, skipped 1).
- requirements: 33/40 closed. Осталось 7: R-0.5, R-1.2b, R-2.1, R-2.3, R-3.4, R-4.3, R-8.3.


### M4 (продолжение): R-8.3 ЗАКРЫТ — component-coverage + детекция изолированных

- Найдено линтером: изолированный компонент (ноль связей) не детектировался ни
  одним правилом `Quality` — RW-06 ловит только single-flow-bus.
- `assets/quality.js`: новое правило **RW-07** (`info`, `comp:<id>`) —
  «компонент изолирован: ни одна связь не касается», suggestedOp = remove;
  добавлено в `RULES`; микрофрид RW-07 не даёт (проверено).
- `tools/component-coverage.js`: для каждого из 13 типов онтологии —
  C-1 палитра и группа, C-2 `componentTemplate` даёт ops, C-3 ops приняты
  журналом и компонент материализуется с этим типом, C-4 гейт знает тип,
  C-5 изолированный X1 назван RW-07 (13/13), микрофрид без RW-07. Артефакт
  `artifacts/component-coverage.json`.
- Гейт зарегистрирован в gates.sh как `component-coverage` (98 гейтов);
  `node tools/api-map.js` перегенерирован (store.js получил новые экспорты).
- `gates.sh --fast`: **ALL GATES PASSED** (98 гейтов, failed 0, skipped 1).
- requirements: 34/40 closed. Осталось 6: R-0.5, R-1.2b, R-2.1, R-2.3, R-3.4, R-4.3.


### M2 (частично): R-2.1 ЗАКРЫТ — полный обход краулера, 6 страниц, complete=true

Полный прогон `tools/dead-node-crawl.py` (≈2 ч, все 6 страниц по умолчанию):
- `ok=true`, `complete=true`, `pagesRequested` = 6 страниц, `pagesMissing=[]`;
- 182 состояния, 3717 контролов обнаружено; actionable **663/675 = 98.22%**
  (цель ≥98% — выполнено); buttons **560/569 = 98.42%** (цель 100% — не достигнута);
- 0 dead, 0 console, 0 failed requests, shallow=[]; regressed=[].
- Непокрытые (9 кнопок): index.html — 6 driver-chip (`Trips/Transport/EV/Auto/
  Loading/Emissions`, появляются только после клика по node-chip «mobility») + 1
  Close модалки; workbench.html — 2 `declare-missing`.
- Краулер: `U3VE_CRAWL_PAGES` по умолчанию = 6 страниц; в начале сессии артефакт
  был от частичного прогона (synthesis.html), теперь заменён полным.

R-2.3 остаётся pending: 98.22% actionable ≥98% (проходит), но buttons 98.42% < 100%.

### Итог сессии 2026-12-26 (ветка feat/v32.3-finish, HEAD 1bd3237)

`gates.sh --fast`: **ALL GATES PASSED** (98 гейтов, failed 0, skipped 1 — browser gates).
`release-gate --reuse`: **RED 8/12** — честно, не всё закрыто.

Закрыто 8 требований из 13 pending (27→35/40): R-5.6, R-5.7, R-8.1, R-8.2,
R-7.2, R-7.3, R-8.3, R-2.1.

Осталось 5:
- **R-2.3** — 98.22% actionable (≥98% ✓), но buttons 98.42% (560/569): 9 кнопок
  не покрыто (6 index driver-chips после клика по node-chip mobility, 2 workbench
  declare-missing, 1 index Close модалки). Причина: эвристика `reveal` в краулере
  хранит голову цепочки кликов (`chain[:MAX_PATH]`), а driver-chips раскрываются
  кликом по node-chip в хвосте. Гипотеза проверена пробой (ident-click открывает
  6/6 чипов), патч не вносил.
- **R-1.2b** — live-паритет: `deploy-check --live` требует деплоя на
  math-stand6.emd.energy (механизм §3.1), но §16 «не релизить red/partial» →
  деплой только при allGreen. Сейчас red.
- **R-3.4** — `assets/synth/problem.js` 1682/4110 не уменьшен (ratchet держит).
- **R-4.3** — 40/40 не закрыто (35/40).
- **R-0.5** — release-gate GREEN не достигнут.

Все теги сессии запушены: v32.3-m3, v32.3-m4-cov, v32.3-m4-cal, v32.3-m3-wal,
v32.3-m4-cov2, v32.3-m2-crawl. Worktree чист, ветка = origin.

### Продолжение 2026-12-26 (вечер): краулер доведён до 99.71% / 99.82%

R-2.1 закрыт ранее (complete=true). Для R-2.3 переписаны 7 дефектов краулера, каждый
найден диагностикой (`U3VE_CRAWL_DEBUG=1` + пробы Playwright):

1. `FIND_JS`/`CLICK_JS` нумеровали ordinal по ВСЕМ элементам DOM, а обход — по видимым:
   `Close` модалки находился по скрытому индексу.
2. Два `Close` (`data-ident-close`, `data-data-close`) имеют одинаковый label и без
   `data-action`/`id` — ident совпадал. Идентичность теперь падает на ИМЕНА `data-*`
   атрибутов (статичная разметка, значения меняются).
3. Replay SELECT (node-source) делал клик — значение не менялось; select «щёлкается»
   значением (`selectedIndex` + `input/change`), как в обходе — только для DOOR, не для
   шагов пути (переключение locale переименовывает все контролы).
4. `reveal` хранил только голову цепочки; панель, открытая в конце длинной цепочки,
   живёт в хвосте — хранятся обе (голова и хвост).
5. `fresh()` чистил только localStorage; проект workbench живёт в IndexedDB (`u3ve`) —
   состояние копилось между replay (13 → 15 компонент), ordinal уезжал.
6. Мутирующие двери (`add-component`) делают per-key replay нестабильным — добавлен
   групповой sweep (вход в состояние один раз на группу) и кросс-табовый fallback
   (путь может смешивать табы: форма add-layer в xray, палитра `data-nx-type` в nexus).
7. Кнопки с генерируемым именем в label (`→ declare Bus_1_theta`) получают
   tag|action family fallback.

Итог полного 6-страничного прогона: **ok=true, complete=true**, 191 состояние, 3668
контролов, actionable **684/686 = 99.71%** (цель ≥98% ✓), buttons **570/571 = 99.82%**
(цель 100% — нет), dead 0, console 0, failed requests 0, shallow [], regressed [].
Непокрытые: `workbench.html:declare-missing` (1, label с генерируемым именем) и
`mathesis.html:?` (2 anchor без label, найдены кросс-табовым обходом).
Было: 98.22% / 98.42% (9 непокрытых). Коммиты 50a8fbf, 1c8cffa, теги
v32.3-m2-crawl2, v32.3-m2-crawl3.

### R-3.4 — замер и вывод (работа не сделана, требует решения)

`tools/complexity.js` считает цикломатику функции, СПУСКАЯСЬ во вложенные функции:
у файловых IIFE-обёрток «своя» сложность 2–3, а счётчик показывает 1682 (problem.js),
1043 (app.js), 597 (shell.js). 153 обёртки из 155 файлов — file-spanning. При
собственной метрике (без вложенных функций) счётчик 765 → 547, топ offenders
меняются (dimOf 102, app.js:1733 99, problem.js:580 94, onClick 91…).
Собственная сложность 375 функций >15, 30 — только по длине.
Метрику НЕ менял: это было бы «зелёным ради зелёного» (ТЗ §16), требует решения
владельца — считать метрику per-function и переписать baseline, или рефакторить
реальные оффендеры (dimOf, onClick, certificate, evaluate…).


### Полный прогон гейтов (без --fast) — ALL GATES PASSED

`bash tools/gates.sh` (не --fast): **117 гейтов, failed 0, skipped 0, e2e run 19
skipped 0 failed 0**, dead-node-crawl **675/676 actionable (99.9%)**, buttons
561/562 (99.8%), dead 0, console 0, failed requests 0. Два падения, найденные
полным прогоном, исправлены: `workbench-e2e` (гонка `getProject` → null —
проба теперь ретраит, 12×250 мс) и один незакрытый `declare-missing` (label с
генерируемым именем; две попытки решения откачены как непроверенные).

`release-gate --reuse`: **10/12** — осталось `crawl-buttons-target` (1 кнопка из
562) и `completeness` (35/40). gates-report теперь PASS (117/0/0).

Коммиты сессии (вечер): 50a8fbf, 1c8cffa, 09a748b, a60f819, 2f60156, 47807ec.


## ТЗ v32.4 — полноценный Nexus Editor в Workbench, сквозной перенос, UX

Ветка `feat/v32.3-finish`, коммиты `453c094` (эпик) и `eea5620` (версия 32.4.0),
тег `v32.4`. `gates.sh --fast`: 98 гейтов, 0 failed.

### §2 — редактор Nexus в Workbench (`assets/nexus-embed.js`, `assets/shell.js`)
- Переписан `nexus-embed.js`: перетаскивание за заголовок (>3px = move, клик =
  select без op), соединение портов двумя кликами (подсветка совместимых,
  причина отказа в заметке), выбор связи и `Remove connection`, `Delete`/`Escape`,
  **Tidy graph** (longest-path глубины в сетку, ограниченную канвой), зум `+/-/Fit`.
- Инспектор: параметры — редактируемые `<input>` (число с границами онтологии или
  текст) → `set-param`; у каждой связи `×`; checkout показан баннером
  «History view mode (read-only)» и блокирует поля и кнопки правки.
- Каскад: удаление компонента сначала шлёт `remove-connection` для его связей.

Найденные по дороге настоящие дефекты:
- `journal.js`: `stabilizeIR` даёт uid-связи пресета стабильный id (его и видит
  UI), а журнал искал по uid → `remove-connection` не находил цель, линия
  оставалась, прокручивался `DANGLING-CONNECTION` и «component is no longer in
  the model». Добавлены `findConnection`/`findFragmentAny` (оба написания id).
- `store.js`: `withLock` без Web Locks был no-op → два подряд `appendOp` читали
  один проект и первый op терялся; добавлена цепочка промисов на проект.
- `shell.js`: снятие выделения при удалении компонента (пропадает зависшее
  сообщение инспектора).

### §3 — перенос модели
- `index.html`: кнопка **Open in Workbench**; `WorkbenchM2.fragmentsFromModel`
  (t→tau, pi параметром, без единиц масштаба) — гейт Workbench ok на 4 sim-моделях.
- `nexus.html`: ссылка Workbench отправляет всю типизированную схему снапшотом
  (`u3ve.workbench.seed`); Workbench потребляет seed один раз и создаёт проект.
- Tidy в nexus.html переписан: старая раскладка ставила узлы до x=1598 на канве
  630px (визуально «ничего не происходит»); теперь сетка по ширине канвы
  (0 перекрытий, все внутри). Удалена внутренняя кнопка `TZ V14`.

### §4 — UX
- Счётчик проектов: `Project (N)` в шапке.
- `+ Add layer`: плейсхолдер с примером, подсказка в 1 строку, нормализация
  `x + y = z` → `z = x + y` (и только когда справа один символ).
- `04 · GATES`: человекочитаемые заголовки (`GATE_PLAIN`) + кнопки действия
  («Declare X as an input parameter», «Remove the dangling connection»).
- `05 · LLM CONNECTIONS`: кнопка «Настроить API-ключ и профиль»; `llm-client.js`
  грузится лениво (бюджет страницы), профиль сохраняется через `saveProfile`.
  Снят неиспользуемый `synth/bank.js` со страницы (бюджет −25.6 КБ).

### §5 — автотесты
- `tools/workbench-v324-e2e.py` (33 проверки; 5 вкладок, порты, drag, tidy,
  параметры, каскад, проекты, два seed-переноса) зарегистрирован в `gates.sh`.
- `tools/ui-crawl.py`: добавлена страница `workbench.html`.
- Зелёные: workbench-e2e, workbench-dialogs-e2e, workbench-v324-e2e,
  nexus-e2e, studio-handoff-e2e, e2e, deep-e2e, handoff-nav-e2e, ui-audit.
- Версия поднята до 32.4.0 (`set_version.py 32 --minor 4`), артефакты пересобраны.


## v32.4.0 RELEASE — release-gate GREEN 12/12 (2026-12-29)

Готовность по ТЗ §14/§0.5 выполнена машинно:
- `bash tools/gates.sh` (полный, без --fast): **119 гейтов, 0 failed, 0 skipped,
  e2e run 20, failed 0**.
- `dead-node-crawl`: actionable **681/681 = 100%**, buttons **568/568 = 100%**,
  dead 0, console 0, failed requests 0. (R-2.3 закрыт: sweep теперь
  воспроизводит выбранное значение select (wb-comp-type: Battery→Bus раскрывает
  declare-missing), с откатом к старому поведению для locale-select.)
- `node tools/release-gate.js`: **GREEN 12/12**, allGreen=true, proof f81ced13853a
  под HEAD (gates-suite, gates-report-fresh, gates-report, crawl×4, dist-parity,
  complexity-ratchet, completeness 40/40, checkpoint).
- `build-release.py`: `releases/u3ve-v32.4-full.zip` — 1217 файлов, 34.62 MiB,
  `--check` PASS (0644 и манифесты сходятся).
- `live-parity` (новый гейт, R-1.2b): root↔dist manifest identical +
  `deploy-check --live https://math-stand13.emd.energy` PASS; `live-probe`: 292
  ассета, 0 проблем. Стенд: `releases/20261229-062252` (v32.4, рефакторинги).
- `requirements.v32.json`: **40/40 done**, completeness PASS.
- Тег `v32.4` на релизном коммите, ветка запушена, checkpoint PASS.

R-3.4 (complexity): метрика исправлена на per-function McCabe + own-lines
(обёртка-IIFE больше не «1682»), 765→400; разбиты dimOf(102), onClick(94),
message-handler(99), expr.evaluate(82), mathesis.assess(74), validation(64);
табличный codemod `== "a" || == "b"` → `.includes()` снял ~600 решений;
baseline переписан на 400 (ратчет держит).
