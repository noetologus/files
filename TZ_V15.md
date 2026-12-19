# ТЗ V15 — U3VE Synthesis Foundry

Статус: реализовано в v15.0 (ядро + UI-панель + гейты + поставка).
Базовая версия: v14.0. Аудит: `AUDIT_V14.md`. Исследования: `RESEARCH_V15.md`. Отчёт: `REPORT_V15.md`.

## 1. Зачем

v14 доказал, что стенд умеет читать формулы, строить банк, считать структуру и идентифицируемость. Но он смешивал три разных вопроса:

1. **Что дано?** — символы, единицы, данные, provenance.
2. **Что из этого следует?** — уравнения, структура, свободные переменные, блоки, конфликты.
3. **Что можно утверждать?** — решение, идентифицируемость, точность, границы применимости.

v15 разделяет эти вопросы на независимые слои и собирает их в один детерминированный отчёт. Цель — не «нарисовать больше», а **не выдавать несогласованную модель за решённую**.

## 2. Продукт

`U3VE Synthesis Foundry` — браузерный детерминированный синтезатор моделей:

```
фрагменты / LaTeX / Atlas / данные
        ↓
bank/1.1 + provenance + units
        ↓
структура: incidence → matching → DM → SCC/BLT → свободные переменные
        ↓
единицы: размерности → совместимость → предупреждения о коэффициентах
        ↓
числа: exact rational → LU/QR/SVD → Newton/LM → LP/QP → ODE
        ↓
диагностика: under/over/determined, rank, sensitivity, conflicts
        ↓
план замыкания: что измерить, что добавить, что исправить
        ↓
ModelSpec / 3D / 2D / экспорт
```

Ключевой принцип: **ни один слой не переписывает вердикт другого**. Если структура говорит `determined`, а единицы — `mismatch`, отчёт показывает оба факта и действие, а не «зелёный» статус.

## 3. Границы

### Входит

- Браузерный статический стенд без сборки, Three.js вендорен.
- `bank/1.1` и обратная совместимость с `bank/1.0`.
- LaTeX-канал v14, текстовый парсер, Atlas-адаптер.
- Структурный анализ, единицы, конфликты, численные ядра, discovery, ODE.
- Детерминированные отчёты `u3ve.kernel/1.0`, `u3ve.plan/1.0`, `u3ve.discovery/1.0`.
- Тесты и package-gate.

### Не входит

- Полный Modelica/CAS-компилятор, символьное дифференцирование произвольных выражений.
- Автоматическое «доизобретение» физики: кандидаты только предлагаются, не применяются.
- Серверное облако, база данных, многопользовательская синхронизация.
- Гарантия численной сходимости для любых DAE; v15 честно сообщает `failed`/`iteration-limit`.
- Полный France-корпус в поставке (см. AUDIT_V14, A5).

## 4. Функциональные требования

### R1. Банк и provenance

- R1.1 Каждый символ имеет `id`, `role`, `value`, `min`, `max`, `unit`, `given`, `source`.
- R1.2 `given` — единственный признак измерения; повторная нормализация не превращает default в measurement.
- R1.3 Каждое уравнение/ограничение имеет `id`, `lhs`, `rhs`, `target`, `kind`, `source`, `line`, `tex`, `provenance`.
- R1.4 `target` всегда получает роль `output`, независимо от порядка появления (A6).
- R1.5 `pi/e/tau/phi` — встроенные значения, не символы банка и не неизвестные (A2).

### R2. Структура

- R2.1 Incidence-граф исключает known и built-in constants.
- R2.2 Maximum matching — Hopcroft–Karp, не greedy.
- R2.3 Dulmage–Mendelsohn делит на under/over/determined.
- R2.4 `freeVariables` — точное множество несопоставленных переменных; `reachable` — весь underdetermined-блок. Оба поля обязательны.
- R2.5 Tarjan SCC даёт блоки; отчёт содержит `blocks_total` и `blocks` размером > 1.
- R2.6 Вердикт: `underdetermined`, если есть свободные; `overdetermined`, если есть surplus; иначе `determined`.
- R2.7 `gap.summary` не утверждает «нет уравнения» о переменной, у которой уравнение есть.

### R3. Единицы

- R3.1 Парсер единиц: SI-базис, коэффициенты, смещения, `%`, энергетические единицы.
- R3.2 Проверка уравнений и ограничений; неизвестная размерность — `unknown`, не ошибка.
- R3.3 Если у target нет объявленной единицы, уравнение пропускается (`skipped`), а не красится в ошибку.
- R3.4 Числовой литерал в `+/-` наследует единицу другой стороны (`1 - t/24`), но две явно единичные несовместимые стороны — ошибка.
- R3.5 Предупреждения `units.coefficient` не блокируют `ok`.
- R3.6 `pi/e/tau/phi` известны unit-слою.

### R4. Численные ядра

- R4.1 `SynthLinalg`: LU с частичным выбором, solve, det, inverse, QR, least squares, rref, rank, nullspace, condition.
- R4.2 `SynthExact`: BigInt-рациональные дроби, rref, det, solve, nullspace; отказ на singular/inconsistent.
- R4.3 `SynthOptimize`: двухфазный simplex для `max c·x`, `A x <= b`, `x >= 0`; projected gradient для box-QP.
- R4.4 `SynthODE`: RK4 и Dormand–Prince 5(4); явные `steps`, `rejected`, `status`.
- R4.5 `SynthDiscover`: forward selection по фактической ошибке, multi-start, BIC/AIC, кандидат не применяется автоматически.
- R4.6 `SynthConflicts`: duplicate id/target, пустые интервалы, противоречивые равенства, unit mismatch; provenance в каждом конфликте.
- R4.7 `SynthKernel`: собирает слои, план, solve, discovery; детерминирован; не бросает на битом банке.

### R5. Диагностика и план

- R5.1 `SynthDiagnose` сохраняет v14-контракт, но использует `free`/`reachable`.
- R5.2 План содержит `order`, `free`, `missing`, `measurements`, `candidateEquations`, `actions`.
- R5.3 `candidateEquations` — только шаблоны `target = ?` с причиной, не выдуманные формулы.
- R5.4 `kernel.ok` истинно только при determined + units.ok + conflicts.ok + solve.ok (если solve запускался).
- R5.5 `info`-диагностика не создаёт красный статус.

### R6. UI

- R6.1 `synthesis.html` сохраняет v14-секции 01–04.
- R6.2 Добавлена секция `05 · KERNEL` с кнопками `Run kernel`, `Check units`, `Discover from data`.
- R6.3 Панель показывает chips: kernel, structure, units, conflicts, solve, estimability.
- R6.4 План и действия отображаются текстом; никакой цвет не заменяет сообщение.
- R6.5 Панель работает на дефолтном Atlas, dataset preset и после `Parse bank`.
- R6.6 UI-текст английский; кириллица допускается только как данные модели (Atlas labels).

### R7. Тесты и поставка

- R7.1 `kernel-check.js` ≥ 25 проверок, включая pi/e, units, linalg, exact, LP/QP, ODE, discovery, conflicts, kernel.
- R7.2 `atlas-synth-check.js` 27/27 на fixture из архива.
- R7.3 `graph-check` 32/32, `latex-check` 28/28.
- R7.4 `gates.sh` включает `kernel`.
- R7.5 `package.py` включает `data/`, проверяет fixture, пишет manifest, собирает ZIP/TAR.GZ.
- R7.6 `--check` проверяет свежесть standalone и manifest.
- R7.7 Поставка содержит `AUDIT_V14.md`, `TZ_V15.md`, `RESEARCH_V15.md`, `REPORT_V15.md`.

## 5. Контракты данных

### 5.1 `u3ve.bank/1.1`

```json
{
  "schema": "u3ve.bank/1.1",
  "symbols": {
    "E": {"id":"E","role":"output","unit":"MWh","given":false,"value":null}
  },
  "equations": [
    {"id":"eq1","lhs":"E","rhs":"P*t","target":"E","kind":"assignment","provenance":{"source":"atlas","ref":"N2G01#0"}}
  ],
  "constraints": [],
  "datasets": [],
  "axes": {},
  "options": {"resolution":42,"maxIterations":40,"tolerance":1e-8},
  "provenance": {},
  "meta": {}
}
```

### 5.2 `u3ve.kernel/1.0`

```json
{
  "schema": "u3ve.kernel/1.0",
  "ok": true,
  "bank": {"id":"...","title":"...","symbols":17,"equations":7},
  "layers": {
    "analysis": {},
    "structure": {"gap":{"verdict":"determined","free":0,"reachable":0}},
    "units": {"ok":true,"checked":7,"skipped":0,"warnings":[]},
    "conflicts": {"ok":true,"conflicts":[]},
    "diagnosis": {},
    "solve": {"ok":true},
    "discovery": null
  },
  "plan": {"schema":"u3ve.plan/1.0","order":["solve and validate"],"free":[],"actions":[]},
  "summary": "solve and validate"
}
```

### 5.3 `u3ve.discovery/1.0`

```json
{
  "schema":"u3ve.discovery/1.0",
  "ok":true,
  "terms":["1","x"],
  "model":[{"term":"1","coefficient":2},{"term":"x","coefficient":3}],
  "rmse":0,"r2":1,"bic":-Infinity,
  "trace":[],"note":"candidate only: apply it to the bank explicitly"
}
```

## 6. Алгоритмы

### 6.1 Структура

1. Собрать `vars` из `Expr.varsOf`; выбросить `Expr.CONSTS`, `known`, dataset-fed.
2. Построить incidence `eq × var`.
3. Hopcroft–Karp: максимальное паросочетание.
4. DM: reachability от несопоставленных переменных/уравнений.
5. `free = unmatchedVariables`; `reachable = underdetermined.vars`.
6. Tarjan SCC по зависимостям через matched variables.
7. Surplus = `over.eq - over.vars`, не сумма по блокам.

### 6.2 Единицы

1. `NexusUnits.dimOf` по AST.
2. `+/-`: literal наследует единицу; две единичные стороны должны совпадать.
3. `*`/`/`/`^`: обычная алгебра размерностей.
4. Target без единицы → `skipped`.
5. Ошибки только при двух явно единичных несовместимых сторонах.

### 6.3 Exact

1. `frac(n,d)` с BigInt, нормализация знака и gcd.
2. RREF над Q.
3. `solve`: augmented RREF; inconsistent/singular — явный отказ.
4. `det`: LU над Q.

### 6.4 LP

1. Привести `A x <= b` к равенствам: slack для `<=`, surplus+artificial для `>=`.
2. Phase I: максимизировать `-sum artificial`.
3. Если Phase I < 0 — infeasible.
4. Phase II: исходная цель; `optimal`/`unbounded`/`iteration-limit`.
5. Не входить в столбец с reduced cost ≈ 0 (иначе cycling).

### 6.5 Discovery

1. Словарь: `1, x, x^2, x^3, sin, cos, exp, log, sqrt, 1/x`.
2. Multi-start: intercept + каждый первый терм.
3. Forward selection: выбирать терм, минимизирующий RMSE.
4. Сравнивать модели по BIC; tie — меньше термов.
5. Возвращать кандидат и trace; не менять банк.

## 7. Acceptance criteria

| AC | Критерий | Проверка |
|---|---|---|
| AC1 | Дефолтный Atlas: `determined`, `0 unknowns`, kernel `closed` | browser + kernel-check |
| AC2 | `pi/e/tau/phi` не попадают в unknowns | kernel-check |
| AC3 | `atlas-synth` 27/27 из архива | node |
| AC4 | graph 32/32, latex 28/28 | node |
| AC5 | kernel 28/28 | node |
| AC6 | `package.py --check` PASSED | python |
| AC7 | ZIP/TAR.GZ не 0 байт, `testzip` OK | python |
| AC8 | В архиве есть `data/fixtures/fr-payload-subset.json` | unzip/list |
| AC9 | UI-панель kernel работает без console error | browser |
| AC10 | Нет `eval`/`new Function` в новых модулях | kernel-check |
| AC11 | Нет красного статуса от `info` | UI + diagnosis |
| AC12 | Детерминизм: повторный kernel JSON байт-идентичен | kernel-check |

## 8. План поставки

1. Собрать v15-дерево, проверить lint/smoke.
2. Прогнать все node-гейты.
3. Пересобрать standalone (index, synthesis, nexus).
4. Записать manifest, собрать ZIP/TAR.GZ.
5. Проверить архив: `testzip`, размер, наличие `data`, `AUDIT/TZ/RESEARCH/REPORT`.
6. Поднять HTTP на 12000 и выдать внешние ссылки.
7. Приложить SHA-256.

## 9. Дальше (v16+)

- Полный Pantelides/index reduction и consistent initialization для DAE.
- Профильное правдоподобие и доверительные интервалы вместо только локального rank.
- Symbolic differentiation (forward-mode) для точных Jacobian.
- Полный France-корпус в fixture или отдельном data-pack.
- FMI/Modelica export; единый словарь единиц UCUM/QUDT.
- Browser E2E на Playwright с явным `STRICT=1`.
