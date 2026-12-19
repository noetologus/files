# U3VE Solver Plus — техническое задание

Статус: проектная спецификация, не реализация.
База: U3VE / Mathesis v24, Solver Workbench (`solver.html`).
Целевой релиз: Solver Plus v1.0 (stand v25, опциональный слой).
Принцип: базовый v24 остаётся лёгким и самодостаточным; мощные движки
подключаются отдельными пакетами, явно и обратимо.

---

## 1. Цель

Добавить к Solver Workbench промышленные движки для задач, которые текущий
встроенный движок сознательно не решает:

- LP, MILP/MIP и выпуклые QP;
- dual values, reduced costs и sensitivity/ranging;
- глобальная и robust-нелинейная оптимизация;
- robust least squares;
- жёсткие ODE и DAE;
- точная символьная математика — только если она укладывается в бюджет.

При этом запрещено превращать базовый статический stand в тяжёлый
Pyodide/CA-монолит. Solver Plus — это **сменные backend-пакеты**, а не замена
ядра.

### 1.1. Что считается успехом

1. Пользователь открывает `solver.html` и по умолчанию получает тот же
   быстрый offline-результат, что и в v24.
2. Пользователь явно выбирает `HiGHS`, `NLopt`, `SUNDIALS` или `SymPy`;
   видит версию, лицензию, размер и статус загрузки.
3. LP/MIP/QP решаются HiGHS, а не самодельным simplex; duals и sensitivity
   берутся из движка, а не из конечных разностей.
4. MIP-решение не выдаётся за `optimal`, пока не закрыт gap.
5. Жёсткая ODE/DAE задача не маскируется под DOPRI5-результат.
6. Любой сбой движка виден как диагностика; тихого fallback нет.
7. Базовый архив не растёт больше чем на 0.5 MiB.
8. Solver Plus-архив с HiGHS + NLopt + SUNDIALS остаётся в пределах
   разумного бюджета (ориентир ≤ 30 MiB) и полностью работает offline.

### 1.2. Non-goals

- Не делать из проекта универсальный CAS.
- Не добавлять Z3/SMT, PyTorch, GPU, облачные solver-сервисы.
- Не выполнять произвольный Python-код пользователя.
- Не поддерживать MIQP: HiGHS его не решает.
- Не поддерживать DAE индекса выше 1 в первой версии.
- Не обещать глобальный оптимум для stochastic/global NLP без сертификата.
- Не менять математический смысл bank ради удобства движка.
- Не подменять единицы и размерности «по умолчанию».

---

## 2. Продуктовые инварианты

### INV-1. Base-first

`assets/solver/solver-core.js` и текущие страницы не должны требовать наличия
WASM. Отсутствие engine-пакета — нормальное состояние, а не ошибка установки.

### INV-2. Explicit engine

В каждом результате обязательно есть:

```text
engine.id
engine.version
engine.wasmSha256
engine.adapterVersion
```

Пользователь всегда видит, кто именно считал задачу.

### INV-3. No silent fallback

Если выбран `require: "highs"`, а HiGHS не загрузился, результат —
`status: "unavailable"`, а не тихий пересчёт встроенным simplex.

Если выбран `auto`, fallback разрешён, но обязан оставить диагностику
`engine.fallback` с причиной и указанием фактически использованного движка.

### INV-4. Evidence over answer

Движок возвращает не только число, но и статус, ограничения, итерации,
diagnostics и provenance. Красивый ответ без статуса не считается решением.

### INV-5. Units are explicit

Движок получает величины в канонических базовых единицах. Пересчёт в
отображаемые единицы выполняется адаптером после решения. Неявное
«наверное, это км» запрещено.

### INV-6. Deterministic by default

Одинаковый bank + одинаковые опции + одинаковая версия движка = одинаковый
результат. Для этого:

- `threads = 1`;
- фиксированный seed;
- фиксированные tolerances;
- в deterministic-режиме запрещены wall-clock лимиты, влияющие на ответ;
- MIP ограничивается node/gap лимитами, а не временем.

### INV-7. Integrity cap

Если `ProblemSpec` содержит dropped atoms, refused rows или
`optimal-under-reading`, движок не может повысить статус до `optimal`.
Максимум — `optimal-under-reading`.

---

## 3. Архитектура

### 3.1. Слои

```text
solver.html
  └── assets/solver/solver-core.js          базовое ядро, без WASM
  └── assets/solver/solver-ui.js            UI, выбор движка
  └── assets/engines/engine-registry.js     реестр и capability negotiation
  └── assets/engines/engine-worker.js       Web Worker host
        ├── highs/     HiGHS WASM
        ├── nlopt/     NLopt WASM
        ├── ceres/     Ceres WASM (опционально)
        ├── sundials/  CVODE/IDA WASM
        └── sympy/     SymPy/Pyodide (условно)
```

Базовое ядро не импортирует engine-адаптеры статически. Адаптеры
загружаются только по запросу через `engine-registry`.

### 3.2. Файловая раскладка

```text
assets/engines/
  registry.json
  engine-registry.js
  engine-worker.js
  engine-contract.js
  highs/
    highs-adapter.mjs
    highs.wasm
    LICENSE
    VERSION
    README.md
  nlopt/
    nlopt-adapter.js
    nlopt.wasm
    LICENSE
    VERSION
  ceres/
    ceres-adapter.js
    ceres.wasm
    LICENSE
    VERSION
  sundials/
    sundials-adapter.js
    cvode.wasm
    ida.wasm
    LICENSE
    VERSION
  sympy/
    sympy-worker.py
    sympy-adapter.js
    pyodide/...
    LICENSE
    VERSION
```

### 3.3. Загрузка

1. Страница загружает base solver.
2. `engine-registry.js` читает `registry.json`.
3. UI показывает доступные пакеты, их размер, версию и лицензию.
4. При выборе движка создаётся Worker.
5. Worker загружает только свой `.wasm` и adapter.
6. Adapter проходит `probe()`: версия, capabilities, hash, self-test.
7. Только после успешного probe движок становится доступен для `run`.
8. При ошибке — `engine.load` / `engine.hash` / `engine.capability`;
   base solver остаётся работоспособным.

### 3.4. Worker

Все тяжёлые вызовы выполняются в Worker. Главный поток не должен блокироваться
дольше 50 ms на инициализацию/рендер. Worker не имеет DOM, не имеет сети и
принимает только JSON-совместимые структуры и typed arrays.

---

## 4. Матрица движков

| Движок | Версия | Лицензия | Вес (ориентир) | Статус | Что даёт |
|---|---|---|---:|---|---|
| HiGHS WASM | 1.16.x, pinned | MIT | 1.5–3 MiB gzip | Обязательный | LP, MILP, convex QP, duals, reduced costs, ranging, IIS |
| NLopt WASM | pinned build | проверить и зафиксировать | 1–2 MiB | Обязательный | локальная/глобальная NLP-оптимизация, derivative-free |
| Ceres WASM | pinned build | BSD-style, проверить | 1–3 MiB | Условный | robust NLLS, covariance, bounds |
| SUNDIALS CVODE/IDA WASM | pinned build | BSD-style, проверить | 2–4 MiB | Обязательный | stiff ODE, DAE index-1, events |
| SymPy через Pyodide | pinned | BSD/MPL-2.0, проверить | ≤ 10 MiB только при измерении | Условный | точные simplify/solve/diff/integrate |

### 4.1. Решения по стеку

- **HiGHS** — первый и главный пакет. Это не «ещё один LP», а замена
  самодельного simplex на промышленный branch-and-cut, dual simplex,
  interior point и QP active-set.
- **NLopt** — предпочтительный NLP-движок. Он покрывает локальные и
  derivative-free глобальные методы; для глобальных методов статус
  `best-found`, а не `optimal`.
- **Ceres** — только если NLopt не даёт нужного качества для robust NLLS
  или если сборка укладывается в бюджет. Не тащить «на всякий случай».
- **SUNDIALS** — единственный правильный путь для stiff ODE/DAE. DOPRI5
  остаётся fallback для нежёстких задач.
- **SymPy** — только PoC с жёстким бюджетом. Если фактический lazy payload
  больше 10 MiB, пакет не входит в v1; вместо него остаётся встроенный
  symbolic-слой и/или отдельный research pack.

---

## 5. Каноническая модель

### 5.1. Problem

```text
Problem
  schema: "u3ve.solver.problem/1.1"
  id, title, mode
  variables: Variable[]
  equations: Equation[]
  constraints: Constraint[]
  objective?: Objective
  data?: DataSet
  ode?: OdeSystem
  dae?: DaeSystem
  options: SolverOptions
  diagnostics: Diagnostic[]
```

### 5.2. Variable

Дополнительно к v24:

```text
Variable
  kind: continuous | integer | binary
  lower?, upper?
  unit?, unitDimension?
  scale?: linear | log
  fixed?: boolean
```

Правила:

- `integer` и `binary` должны быть объявлены явно в bank/ProblemSpec;
- запрещено «округление» непрерывного решения в integer;
- `binary` — это `integer` с `[0, 1]`;
- `fixed` исключает переменную из решения, но оставляет в ограничениях;
- единицы не теряются при передаче в движок.

### 5.3. Objective

```text
Objective
  sense: min | max
  expression
  kind: linear | quadratic | nonlinear
  quadraticTerms?: { i, j, coefficient }[]
```

Правила:

- `kind` определяется компилятором, а не названием класса в Atlas;
- QP допускается только выпуклый: `Q ⪰ 0` для min и `Q ⪯ 0` для max;
- невыпуклый QP — отказ `engine.unsupported`, не локальный ответ;
- MIQP — отказ в v1.

### 5.4. Constraint

```text
Constraint
  id, lhs, op, rhs
  kind: linear | quadratic | nonlinear
  name?
  dualName?
```

- Для HiGHS все ограничения приводятся к `rowLower ≤ A x ≤ rowUpper`.
- Для NLopt — к `g(x) ≤ 0`, `h(x) = 0` и bounds.
- Для QP — к линейным строкам + квадратичной цели.
- Нелинейные ограничения в HiGHS запрещены; они уходят в NLopt.

### 5.5. ODE/DAE

```text
OdeSystem
  states, derivatives, initial, parameters
  time: { t0, t1 }
  events?: Event[]
  stiff?: boolean
  jacobian?: "dense" | "sparse" | "finite-difference"

DaeSystem
  residuals: F(t, y, y') = 0
  algebraic: string[]
  initialConsistent?: boolean
  index?: 1
```

- `stiff: true` или высокий stiffness ratio — обязательный CVODE/BDF.
- `dae` без `initialConsistent` — отказ, а не «догадка».
- События (`rootfinding`) возвращаются отдельным массивом с `t`, `state`,
  `direction`, `terminal`.

### 5.6. Units

- Внутри движка — только base units (SI-подобные).
- На границе адаптера — явный `toBase`/`fromBase`.
- Если размерность неизвестна, величина безразмерная (`1`), не «угаданная».
- Несовпадение размерностей в ограничении — отказ до вызова движка.
- В результате `unit` и `unitDimension` сохраняются для UI.

---

## 6. Engine contract

### 6.1. Registry

`assets/engines/registry.json`:

```json
{
  "schema": "u3ve.solver.engine-registry/1.0",
  "engines": [
    {
      "id": "highs",
      "version": "1.16.1",
      "adapterVersion": "1.0.0",
      "wasm": "highs/highs.wasm",
      "wasmSha256": "<sha256>",
      "license": "MIT",
      "sizeBytes": 0,
      "load": "lazy",
      "capabilities": ["lp", "mip", "qp", "duals", "reduced-costs", "ranging", "iis"],
      "limits": {
        "maxVariables": 20000,
        "maxRows": 40000,
        "threads": 1
      }
    }
  ]
}
```

`sizeBytes` и `wasmSha256` обязательны; registry без них не проходит gate.

### 6.2. Adapter interface

```js
/**
 * @typedef {Object} EngineAdapter
 * @property {string} id
 * @property {string} version
 * @property {string[]} capabilities
 * @property {(options: Object) => Promise<void>} init
 * @property {(problem: Problem, options: Object) => Promise<EngineResult>} solve
 * @property {() => Promise<Object>} probe
 * @property {() => void} dispose
 */
```

Требования:

- `init` идемпотентен;
- `solve` не меняет входной объект;
- `dispose` освобождает WASM-память;
- adapter не имеет права читать DOM, сеть, localStorage;
- все ошибки — типизированные (`EngineError.code`);
- `probe()` возвращает версию, capabilities и результат self-test.

### 6.3. Worker protocol

```text
main -> worker:
  { type: "init", engineId, wasmUrl, adapterUrl, expectedSha256 }
  { type: "probe", requestId }
  { type: "solve", requestId, problem, options }
  { type: "cancel", requestId }
  { type: "dispose" }

worker -> main:
  { type: "ready", engineId, version, capabilities, wasmSha256 }
  { type: "progress", requestId, stage, fraction? }
  { type: "result", requestId, result }
  { type: "error", requestId, code, message, detail? }
```

`requestId` обязателен; поздние ответы после cancel игнорируются.

### 6.4. Ошибки

```text
engine.unavailable
engine.hash
engine.load
engine.capability
engine.invalid-model
engine.unsupported
engine.timeout
engine.memory
engine.cancelled
engine.numerical
engine.disagreement
```

`engine.unsupported` — это нормальный отказ, а не сбой. Он должен быть
показан в UI как «движок не поддерживает эту задачу», с предложением
подходящего движка.

---

## 7. Result schema

Новая версия:

```text
u3ve.solver.solution/1.1
```

Обязательные поля:

```json
{
  "schema": "u3ve.solver.solution/1.1",
  "mode": "solve | optimize | simulate | estimate | analyze | explore",
  "ok": true,
  "status": "optimal",
  "engine": {
    "id": "highs",
    "version": "1.16.1",
    "adapterVersion": "1.0.0",
    "wasmSha256": "<sha256>"
  },
  "capabilities": ["lp", "duals"],
  "values": {},
  "objective": null,
  "sense": "min",
  "duals": null,
  "reducedCosts": null,
  "sensitivity": null,
  "basis": null,
  "integrality": null,
  "mip": null,
  "iterations": 0,
  "nodes": null,
  "trace": [],
  "diagnostics": [],
  "provenance": {
    "license": "MIT",
    "source": "HiGHS 1.16.1 / highs-js",
    "build": "pinned"
  }
}
```

### 7.1. Статусы

```text
optimal
optimal-under-reading
feasible
infeasible
unbounded
not-converged
invalid
unavailable
timeout
memory
unsupported
cancelled
```

Семантика:

- `optimal` — только доказанный оптимум; для MIP — только при `gap = 0`;
- `feasible` — допустимое решение найдено, оптимальность не доказана;
- `optimal-under-reading` — оптимум при условии, что потерянные атомы/строки
  не меняют постановку; обязателен `integrity`-блок;
- `infeasible` / `unbounded` — только если движок это доказал;
- `not-converged` — лимит итераций/узлов;
- `unavailable` — движок не загружен/недоступен;
- `unsupported` — модель вне возможностей движка.

### 7.2. MIP

```json
{
  "mip": {
    "gap": 0.0,
    "bound": 123.45,
    "nodes": 17,
    "integerViolations": 0,
    "declared": ["x1", "x2"]
  }
}
```

Правила:

- `status: "optimal"` требует `gap <= gapTolerance` и
  `integerViolations == 0`;
- если gap не закрыт — `status: "feasible"` + `mip.gap`;
- LP relaxation никогда не возвращается как MIP-решение;
- округление запрещено.

### 7.3. Duals и sensitivity

Для LP:

```json
{
  "duals": { "rowId": 12.5 },
  "reducedCosts": { "x1": 0.0 },
  "sensitivity": {
    "rows": [{ "id": "r1", "lower": 10, "upper": 20, "dual": 12.5 }],
    "columns": [{ "id": "x1", "lower": 0, "upper": 4, "cost": 3 }]
  }
}
```

Правила:

- duals только для `optimal` LP с базисом;
- для MIP duals = `null` (не выдавать LP-тень за MIP-цену);
- для QP sensitivity = `null` в v1;
- KKT residual должен быть посчитан и показан в diagnostics.

### 7.4. Diagnostics

Каждый движок обязан возвращать:

- версию и hash;
- время загрузки/решения;
- использованные tolerances;
- presolve status (если есть);
- warnings движка;
- `engine.disagreement`, если cross-check с base разошёлся.

---

## 8. Интеграция в существующий код

### 8.1. `SolverCore`

`assets/solver/solver-core.js` сохраняет текущий API:

```js
U.SolverCore.run(problem, opts)
U.SolverCore.solve(problem, opts)
U.SolverCore.optimize(problem, opts)
U.SolverCore.simulate(problem, opts)
U.SolverCore.estimate(problem, opts)
U.SolverCore.analyze(problem, opts)
U.SolverCore.explore(problem, opts)
```

Добавляется только маршрутизация:

```js
opts.engine = "auto" | "builtin" | "highs" | "nlopt" | "ceres" | "sundials" | "sympy";
opts.enginePolicy = "prefer" | "require" | "builtin-only";
opts.seed = 0;
opts.timeLimitMs = 0;       // 0 = deterministic, no wall clock
opts.nodeLimit = 0;
opts.gapTolerance = 1e-6;
opts.threads = 1;
```

Правила:

- `optimize` с LP/MIP/QP → HiGHS, если доступен;
- `optimize` с nonlinear → NLopt;
- `simulate` с `stiff`/`dae` → SUNDIALS;
- `estimate` → Ceres (если есть), иначе NLopt, иначе builtin LM;
- `solve` квадратных систем → builtin; NLopt не используется как root finder;
- `analyze` → builtin; SymPy только по явному запросу;
- `explore` → builtin по умолчанию; для тяжёлых точек допускается engine,
  но только с явным `engine` и предупреждением о стоимости.

### 8.2. `U.Problem.solveProblem`

`assets/synth/problem.js` уже компилирует LP/MILP/QP и отказывает MIP из-за
отсутствия branch-and-bound. Интеграция:

1. `solveProblem(spec, opts)` получает `opts.engine`.
2. Если `spec.kind` = `MILP`/`MIP` и HiGHS доступен — снять текущий отказ
   и передать `spec` в HiGHS-adapter.
3. Если `spec.kind` = `QP` и HiGHS доступен — использовать общий QP, а не
   только box-QP; box-QP остаётся fallback.
4. `dualsFor` больше не считает тени конечными разностями, если HiGHS вернул
   `duals`; текущий finite-difference остаётся fallback для builtin.
5. `optimal-under-reading` и `integrity` сохраняются: движок не может
   повысить статус.
6. `spec.decisions[].domain` (`integer`/`binary`) маппится в
   `Variable.kind`; без этого MIP запрещён.

### 8.3. UI

`assets/solver/solver-ui.js`:

- селектор `Engine` в блоке Problem;
- badge рядом с результатом: `HiGHS 1.16.1 · optimal`;
- панель `Engine` в Diagnostics: version, license, wasm hash, load time;
- кнопка `Load engine` с честным размером;
- `Compare` для LP/QP: base vs HiGHS, side-by-side;
- `MIP gap` в Stats;
- `Duals` / `Sensitivity` вкладки для LP;
- `Events` вкладка для ODE/DAE;
- при `unsupported` — подсказка, какой движок подходит;
- при `fallback` — жёлтая плашка с причиной.

### 8.4. Standalone

- `u3ve-solver-standalone.html` — только builtin, без изменений.
- `u3ve-solver-plus-standalone.html` — встраивает **только HiGHS** как
  base64; остальные движки не входят.
  Реализовано: 5.9 MiB, `window.U3VE_ENGINE_EMBED`, проверка SHA-256 модуля и
  WASM до `WebAssembly.instantiate`, LP + MIP проверены браузерным E2E без
  запросов к `assets/engines/*`.
- `u3ve-solver-plus.html` — страница с внешними engine-пакетами; работает
  offline, но не является one-file. Отдельная страница не нужна: `solver.html`
  уже загружает внешний registry, а standalone покрывает one-file сценарий.
- Для SymPy standalone не делать: Pyodide в один HTML не укладывается
  в бюджет.

### 8.5. Deploy

- `tools/deploy-site.py` получает `--engines`:
  - без флага — текущий `dist/` (base, 226 файлов);
  - с флагом — `dist-plus/` с `assets/engines/`.
- `tools/package.py` получает `--with-engines`:
  - base archive не меняется;
  - plus archive добавляет engine packs и `SOLVER_PLUS_TZ.md`.
- `dist-plus/deploy-manifest.json` включает sha256 каждого `.wasm`.
- `dist-plus` не должен содержать `.git`, node_modules, исходники сборки.

---

## 9. Требования по движкам

### 9.1. HiGHS

**Задачи:** LP, MILP/MIP, convex QP.

**Зафиксированный кандидат:** npm `highs@1.16.1` (ERGO-Code/highs-js,
MIT). Измерено на распакованном пакете: `highs.wasm` 4.15 MiB,
`highs.js` 165 KiB, gzip `highs.wasm` ≈ 1.42 MiB. Это укладывается в
бюджет 1–3 MiB и подтверждает выбор первого движка.

**Обязательные возможности:**

- primal/dual simplex, interior point, MIP branch-and-cut;
- `rowLower ≤ Ax ≤ rowUpper`, `colLower ≤ x ≤ colUpper`;
- integrality: integer/binary;
- duals, reduced costs, basis;
- `getRanging` / sensitivity;
- IIS для infeasible LP;
- MIP gap, node count, bound;
- presolve on/off;
- time/node/iteration limits;
- callbacks: interrupt, MIP solution, progress.

**Ограничения:**

- general nonlinear — отказ;
- MIQP — отказ;
- nonconvex QP — отказ;
- arbitrary Python/C — нет.

**Acceptance:**

- LP fixture: objective vs known ≤ `1e-8` relative;
- dual KKT residual ≤ `1e-7`;
- sensitivity vs finite difference ≤ 1% на невырожденной задаче;
- MIP: `gap = 0` для маленьких задач, integer violations = 0;
- infeasible/unbounded статусы совпадают с эталоном;
- 100 повторных запусков дают одинаковый результат при `threads=1`,
  фиксированном seed и без time limit.

### 9.2. NLopt

**Задачи:** nonlinear optimization, derivative-free, global search,
constraints.

**Алгоритмы v1:**

- `LD_LBFGS` — локальный gradient;
- `LD_MMA` — локальный constrained;
- `LN_COBYLA` — derivative-free constrained;
- `GN_CRS2_LM` — global derivative-free;
- `GN_ISRES` — global constrained, если сборка доступна.

**Требования:**

- bounds, inequality, equality;
- finite-difference gradients;
- `ftol_rel`, `ftol_abs`, `xtol_rel`, `maxeval`, `maxtime`;
- seed для global;
- статус `best-found` для global, `local-optimum` для local;
- никакого `optimal` без сертификата.

**Acceptance:**

- Rosenbrock, Himmelblau, constrained quadratic;
- multi-modal fixture: global method находит известный basin;
- deterministic seed: 10 запусков одинаковы;
- constraints violation ≤ tolerance;
- при `maxeval` — `not-converged`, а не «optimal».

### 9.3. Ceres

**Статус:** условный. Включать только если:

- NLopt не покрывает robust NLLS;
- сборка укладывается в 3 MiB gzip;
- лицензия проверена;
- есть реальные fixture-тесты.

**Задачи:** NLLS, robust loss (Huber/Cauchy), bounds, covariance.

**Требования:**

- residuals и Jacobian из `U.Expr`;
- `LossFunction`;
- `covariance`;
- `fixed` parameters;
- `max_num_iterations`, `function_tolerance`, `gradient_tolerance`;
- статус `fitted`/`not-converged`.

### 9.4. SUNDIALS CVODE/IDA

**Задачи:** stiff/nonstiff ODE, DAE index-1, events.

**CVODE:**

- BDF и Adams;
- dense Jacobian;
- `rtol`, `atol`;
- rootfinding/events;
- `maxSteps`, `maxStep`, `tstop`;
- возврат `steps`, `rejected`, `lastOrder`, `events`.

**IDA:**

- residual form `F(t,y,y')=0`;
- consistent initial conditions;
- `id` (algebraic/differential);
- index-1 only;
- отказ при inconsistent initial conditions.

**Acceptance:**

- Robertson chemical kinetics (stiff);
- Van der Pol (stiff);
- harmonic oscillator (nonstiff);
- pendulum DAE index-1;
- events: time and state accuracy ≤ tolerance;
- no extrapolation past `t1`;
- deterministic repeat.

### 9.5. SymPy

**Статус:** PoC, только если lazy payload ≤ 10 MiB compressed.

**Задачи:**

- `simplify`, `expand`, `factor`;
- `solve` (алгебраические уравнения);
- `diff`, `integrate` (ограниченно);
- exact rational arithmetic;
- LaTeX/AST output.

**Запрещено:**

- произвольный Python-код пользователя;
- `eval`, `exec`, `runPython` с пользовательской строкой;
- сеть, файлы, импорт произвольных модулей;
- выдача численного ответа за точный.

**Требования:**

- фиксированный worker-скрипт с whitelist операций;
- JSON-вход/выход;
- timeout и memory limit;
- `status: "exact" | "approx" | "unsupported" | "timeout"`;
- при превышении бюджета — пакет не поставляется.

---

## 10. UI/UX

### 10.1. Engine selector

```text
Engine: [Built-in ▾] [HiGHS 1.16.1 (LP/MIP/QP)] [NLopt] [SUNDIALS] [SymPy]
```

- размер и лицензия видны до загрузки;
- кнопка `Load` не обещает мгновенности;
- после загрузки — `Ready · 1.2 s · 2.1 MiB`;
- при ошибке — `Unavailable`, причина, `Retry`;
- `Built-in` всегда доступен.

### 10.2. Result header

```text
HiGHS 1.16.1 · optimal · 37 ms
```

- если `feasible` — `feasible · gap 1.2%`;
- если `optimal-under-reading` — `optimal under reading`;
- если `fallback` — `built-in (fallback: HiGHS unavailable)`.

### 10.3. Diagnostics

- Engine card;
- presolve;
- tolerances;
- KKT residual;
- MIP gap/bound/nodes;
- dual/sensitivity table;
- events table;
- warnings.

### 10.4. Compare

Для LP/QP:

- base vs HiGHS;
- objective difference;
- value difference;
- status;
- time;
- `engine.disagreement` if > tolerance.

Не выбирать «более красивый» ответ. Показывать оба.

---

## 11. Security и supply chain

### 11.1. CSP

Страницы с WASM должны иметь:

```text
script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'
```

Только `'wasm-unsafe-eval'`, не `'unsafe-eval'`. Для страниц без WASM CSP
не меняется.

`tools/security-check.js` обновляется:

- разрешает `WebAssembly` только при наличии `wasm-unsafe-eval`;
- требует sha256 для каждого `.wasm`;
- запрещает remote fetch/import для engine;
- запрещает `eval`/`new Function` в адаптерах;
- проверяет, что worker не имеет DOM/network.

### 11.2. Supply chain

- Только официальные upstream releases или воспроизводимая сборка.
- Каждый пакет: `VERSION`, `LICENSE`, `NOTICE`, `sha256`.
- `registry.json` — единственный источник истины.
- Никакого `npm install` во время работы.
- Никаких CDN.
- SBOM: список компонентов, версий, лицензий, хешей.
- Лицензии: MIT/BSD/Apache-2.0 — предпочтительно; copyleft — только после
  юридической проверки и явного решения.

### 11.3. Pyodide/SymPy

- отдельный Worker;
- фиксированный Python-скрипт;
- whitelist операций;
- нет доступа к сети/файлам;
- memory/time limit;
- если Pyodide не проходит CSP/размер/лицензию — пакет не поставляется.

---

## 12. Производительность и бюджеты

| Параметр | Бюджет |
|---|---:|
| Base solver first paint | без изменений |
| Base archive | ≤ 20.5 MiB |
| Solver Plus archive (HiGHS + NLopt + SUNDIALS) | ≤ 30 MiB |
| HiGHS lazy load | ≤ 1.5 s на baseline |
| NLopt lazy load | ≤ 1.0 s |
| SUNDIALS lazy load | ≤ 1.0 s |
| Main-thread block | ≤ 50 ms |
| Engine worker memory | ≤ 128 MiB default |
| LP size soft cap | 20k vars / 40k rows |
| MIP node cap default | 100k |
| Engine solve timeout default | 10 s; configurable |
| Deterministic repeat | 10/10 identical |

При превышении лимита — `engine.limit`/`engine.timeout`, не «частичный
ответ без статуса».

---

## 13. Тестирование

### 13.1. Unit

- registry: hash, version, license, capabilities;
- adapter: init/probe/solve/dispose;
- worker: request id, cancel, error mapping;
- result schema: все обязательные поля;
- status semantics.

### 13.2. Fixtures

**LP:**

- product mix;
- transportation;
- degeneracy;
- infeasible;
- unbounded;
- equality rows;
- negative rhs;
- free variables.

**MIP:**

- knapsack;
- assignment;
- facility location;
- infeasible;
- gap limit.

**QP:**

- portfolio;
- constrained least squares;
- nonconvex rejection.

**NLP:**

- Rosenbrock;
- Himmelblau;
- constrained quadratic;
- multi-modal global.

**NLLS:**

- exponential decay;
- robust outlier;
- covariance.

**ODE/DAE:**

- Robertson;
- Van der Pol;
- harmonic oscillator;
- pendulum DAE;
- event detection.

**SymPy:**

- exact identity;
- simplify;
- solve linear system;
- unsupported operation.

### 13.3. Differential

- base vs HiGHS на LP/QP;
- `Problem.solveProblem` vs HiGHS на MILP;
- duals vs KKT;
- sensitivity vs finite difference;
- base DOPRI5 vs CVODE на нежёсткой задаче;
- base LM vs Ceres/NLopt на NLLS.

Расхождение выше tolerance:

```text
engine.disagreement
```

и оба результата в diagnostics. Не выбирать автоматически.

### 13.4. Failure

- отсутствует wasm;
- неверный sha256;
- битый registry;
- timeout;
- memory limit;
- cancel;
- unsupported model;
- inconsistent DAE;
- nonconvex QP;
- MIQP;
- MIP gap not closed.

### 13.5. UI/E2E

- base page без engines;
- load HiGHS;
- solve LP/MIP/QP;
- see engine badge;
- see duals/sensitivity;
- see MIP gap;
- fallback diagnostic;
- compare;
- export JSON;
- reload offline;
- no network requests.

### 13.6. Gates

Добавить:

```bash
node tools/solver-check.js
node tests/test_solver_plus.mjs
python3 tools/deploy-site.py --check dist
python3 tools/package.py --check
```

`tools/gates.sh` должен запускать их в `--fast` или отдельном `--plus`
режиме. Base gates не должны требовать engine-пакетов.

---

## 14. Поставка

### 14.1. Base v24

- `u3ve-model-stand-v24.zip`;
- без engine-бинарников;
- текущие 20.18 MiB / 681 файл — не увеличивать существенно.

### 14.2. Solver Plus

- `u3ve-solver-plus-v24.zip` (текущая реализация: HiGHS);
- base + `assets/engines/highs`; NLopt и SUNDIALS остаются следующими пакетами;
- `dist/` уже содержит engine-клиент и payload; отдельный `dist-plus/` не нужен;
- `SOLVER_PLUS_TZ.md`;
- `ENGINE_LICENSES.md`;
- `ENGINE_SBOM.json`;
- текущий размер 22.97 MiB; target ≤ 30 MiB.

### 14.3. SymPy pack

- отдельный `u3ve-solver-sympy.zip`, только если ≤ 10 MiB lazy payload;
- не входит в base/plus по умолчанию;
- отдельная лицензия/уведомления.

### 14.4. Standalone

- `u3ve-solver-standalone.html` — base;
- `u3ve-solver-plus-standalone.html` — HiGHS embedded, 5.9 MiB, укладывается
  в бюджет 6 MiB; входит в plus-архив и не входит в base;
- SymPy standalone — запрещён.

---

## 15. Обратная совместимость

- `u3ve.solver.solution/1.0` остаётся читаемым.
- Новые поля добавляются, старые не удаляются.
- `solver.html` без `registry.json` работает как v24.
- `SolverCore.run` без `opts.engine` ведёт себя как `builtin`.
- Старые bank-файлы не требуют миграции.
- `Problem.solveProblem` без HiGHS сохраняет текущие отказы MILP.
- `dist/` без engines остаётся валидным deploy.

---

## 16. Этапы

### P0. Foundation — 1–2 дня

- registry + contract + worker host;
- result schema 1.1;
- engine selector;
- no engine;
- tests/gates;
- base unchanged.

### P1. HiGHS — 3–5 дней

- vendor HiGHS 1.16.x;
- LP/MIP/QP adapter;
- duals, reduced costs, ranging;
- MIP gap UI;
- `Problem.solveProblem` integration;
- differential tests.

### P2. NLopt — 3–5 дней

- vendor/build NLopt WASM;
- local/global algorithms;
- bounds/constraints;
- seed/determinism;
- tests.

### P3. Ceres — 2–4 дня, условно

- только если PoC проходит размер/лицензию;
- robust NLLS;
- covariance;
- tests.

### P4. SUNDIALS — 3–5 дней

- CVODE/IDA build;
- stiff/DAE fixtures;
- events;
- tests.

### P5. SymPy — PoC 2–3 дня

- измерить payload;
- если > 10 MiB — stop;
- если проходит — whitelist worker, tests.

### P6. Release — 1–2 дня

- docs;
- SBOM/licenses;
- package variants;
- E2E/offline;
- final sizes.

Каждый этап — отдельный shippable increment. Нельзя мержить P1, если P0
не прошёл base gates.

---

## 17. Риски

| Риск | Вероятность | Митигация |
|---|---|---|
| WASM не проходит CSP | средняя | `'wasm-unsafe-eval'`, feature detect, fallback |
| HiGHS WASM слишком большой | низкая | gzip/brotli, lazy, measure |
| NLopt/Ceres/SUNDIALS сборка сложна | высокая | pinned Docker/Emscripten build, PoC before commitment |
| SymPy > 10 MiB | высокая | не включать; отдельный research pack |
| Движок врёт статусом | низкая | contract tests, cross-check, no silent optimal |
| Дублирование единиц | средняя | единый unit adapter, dimension gate |
| MIP rounding | средняя | запрещён; integer violations check |
| Nonconvex QP | средняя | PSD check + refuse |
| Stiff ODE маскируется | средняя | `stiff` detection + explicit engine badge |
| Потеря `optimal-under-reading` | средняя | integrity cap в adapter |
| Base archive растёт | низкая | separate packs + size gate |

---

## 18. Definition of Done

Solver Plus v1.0 считается готовым, когда:

1. Base v24 gates проходят без engine-пакетов.
2. `engine-registry` и `engine-check` проходят.
3. HiGHS решает LP/MIP/QP, duals и sensitivity совпадают с эталонами.
4. MIP никогда не выдаёт LP relaxation за integer solution.
5. NLopt решает NLP fixtures и детерминирован при seed.
6. SUNDIALS решает stiff ODE/DAE fixtures и события.
7. Любой engine сбой даёт типизированную диагностику.
8. Нет silent fallback.
9. Все engine-файлы имеют версию, лицензию и sha256.
10. `dist-plus` работает offline, без сети.
11. `package.py --with-engines` собирает архив ≤ 30 MiB.
12. SymPy либо измерен и уложился в 10 MiB, либо официально исключён.
13. Документация: `SOLVER_PLUS_TZ.md`, `ENGINE_LICENSES.md`,
    `ENGINE_SBOM.json`, README по установке.
14. Пользователь видит, какой движок считал, и почему.

---

## 19. Открытые решения

1. **NLopt vs Ceres:** начинать с NLopt; Ceres добавлять только при
   доказанной необходимости robust NLLS.
2. **SymPy:** решать после измерения PoC; бюджет 10 MiB — жёсткий.
3. **Standalone:** встраивать только HiGHS; остальные — external packs.
4. **Sparse:** HiGHS принимает CSC/CSR; adapter должен поддерживать sparse
   с первого дня, иначе большие LP упрутся в память.
5. **MIP default:** `gapTolerance = 1e-6`, `nodeLimit = 100000`,
   `timeLimit = 0` в deterministic mode.
6. **Лицензии:** финальный список утвердить до P1; copyleft не тащить без
   отдельного решения.

---

## 20. Короткая версия для реализации

Если сжать всё до одного абзаца:

> Оставить v24 как base. Добавить `assets/engines` с registry, worker и
> единым adapter-контрактом. Первым подключить HiGHS 1.16.x для LP/MIP/QP,
> duals, reduced costs и ranging; затем NLopt для NLP, SUNDIALS для
> stiff ODE/DAE, Ceres — только при необходимости, SymPy — только если
> ≤ 10 MiB. Любой движок загружается лениво, проверяется по sha256, работает
> в Worker, возвращает `engine`/`status`/`diagnostics`, не делает silent
> fallback и не повышает `optimal-under-reading` до `optimal`. Base-архив
> не трогать; Solver Plus собирать отдельно, target ≤ 30 MiB.
