# ТЗ · U3VE v30 · Workbench M1 → M2

**Статус:** реализовано в `workbench.html` / `assets/shell.js` / `assets/workbench-m2.js` / `assets/firm-nodes.js`.
**Область:** только Workbench. Атлас, ядро, solver-core и существующие модели не переписываются.
**Принцип:** Atlas Reference — read-only; Firm Node — единственный редактируемый уровень.

---

## 0. Два уровня данных

| Уровень | Источник | Запись | Где |
|---|---|---|---|
| **Atlas Reference** | `assets/atlas/atlas-data.js` (`AtlasData.NODES`, `byId`) и серверный каталог | запрещена | `atlas.html`, `Load from Atlas` |
| **Firm Node** | клон/форк Atlas-узла или пустой `microgrid` | разрешена | IndexedDB `u3ve.project`, журнал операций |

`Load from Atlas` всегда создаёт **новый** Firm Node (`U.ProjectStore.forkFromAtlas`). Исходный Atlas-узел не меняется: `atlasNodeId` хранится только как провенанс. Имена Firm Node уникальны (`uniqueTitle`: `Name`, `Name #2`, …), поэтому два клона одного Atlas-узла не перезаписывают друг друга.

Реестр списка проектов синхронизируется между вкладками через `localStorage`:

- ключ `u3ve.firmNodes`, схема `u3ve.firmNodes/1.0`;
- ключ `u3ve.firmNodes.current` — последний выбранный Firm Node;
- модуль `assets/firm-nodes.js`: `list`, `current`, `select`, `upsert`, `rename`, `remove`, `merge`, `onChange`.

`FirmNodes` подключён на `workbench.html`, `index.html`, `synthesis.html`, `mathesis.html`. Workbench восстанавливает последний выбранный узел при старте; если он удалён — берёт первый доступный или создаёт `Microgrid`.

---

## 1. Жизненный цикл Firm Node

### WB-01 · Текстовый слой → активные уравнения

**Действие:** `+ Add layer` → `kind=text` → несколько строк → `Add`.

**Правила:**
1. Пустой текст не отправляется: кнопка `Add` disabled, `addLayer()` повторно проверяет ввод.
2. Слой получает **следующий реальный** идентификатор (`nextLayerId`), а не `L0`/`L1` по количеству слоёв.
3. Каждая строка `lhs = rhs` компилируется в `fragment` (`U.WorkbenchM2.parseFragments`). Строки без `=` попадают в `errors`, валидные строки всё равно добавляются; в статусе показывается число пропущенных.
4. Слой создаётся со `status:"active"`; `L`-бейдж равен `fidelity` слоя (`L1`, `L2`, …).
5. Фрагменты материализуются в `materialized.ir.fragments` и участвуют в `NexusAssembler.assemble()`, `Gates.run()` и X-RAY.
6. Слой можно подтвердить (`Confirm`), архивировать (`Archive`) и выключить (`toggle`); выключенный слой не попадает в сборку.

**DoD:** после добавления двух строк видны `eq-L1-1`, `eq-L1-2`; `04 GATES` пересчитан; бейдж слоя `L1`; пустой ввод заблокирован.

### WB-02 · X-RAY: колесо, кнопки, drag, fit

`renderXray()` строит SVG в world-группе `translate(x y) scale(scale)`.

- Колесо мыши: масштаб вокруг курсора (`zoomAt`), диапазон `0.25…3`.
- `−` / `+`: масштаб вокруг центра.
- `Reset`: `scale=1`, содержимое центрируется.
- `Fit`: `fitView()` вписывает все узлы в видимую область.
- Drag: `pointerdown/move/up`; панорамирование меняет только `translate`.
- Индикатор `NN%` всегда показывает текущий масштаб.

**DoD:** wheel меняет `NN%` и `transform`; drag меняет `translate`; fit возвращает все узлы в кадр.

### WB-03 · Компоненты и «объявить недостающий вход»

`+ Component` (`Battery`, `Gas`, `Solar`, `Wind`, `Load`, `HeatPump`, `Bus`, `HeatBus`, `FuelBus`, `Interconnector`, `Line`) вызывает `U.WorkbenchM2.componentTemplate(type, ir, id)`.

Шаблон создаёт полный набор операций:

| Тип | Что добавляется |
|---|---|
| `Battery` | компонент + соединение `Battery.p ↔ bus.p`; policy `balance` замыкает `soc` |
| `Gas` | `Gas.p ↔ bus.p`; policy `balance` |
| `Solar`, `Wind`, `Load` | соединение + constitutive-закон (`p = …`) |
| `HeatPump` | `HeatPump.p ↔ bus.p`; при наличии `HeatBus` — `HeatPump.q ↔ heatbus.q` |
| `Bus`, `HeatBus`, `FuelBus` | узел-шина |
| `Interconnector` | два электрических порта; при наличии двух шин соединяет обе |
| `Line` | два порта; при наличии двух шин соединяет обе |

Если шаблону не хватает узла/шины, `STRUCT-UNDER` остаётся **честным** отказом, но в `04 GATES` появляется кнопка `→ declare <symbol>`. Она принимает число и добавляет в активный слой типизированный параметр `decl_<symbol>` (`kind:"parameter"`, единица из символа) плюс уравнение `symbol = decl_<symbol>`. Единица сохраняется, поэтому `UNIT-CONFLICT` не возникает; после этого андердетерминация исчезает без ручного редактирования JSON.

**DoD:** `Battery` на microgrid даёт `SOLVE READY`, `refusals=0`; `STRUCT-UNDER` можно закрыть из карточки гейта.

### WB-04 · VPP: динамическое число дочерних узлов и реальная цель

`Aggregate` больше не ограничен двумя проектами и не подставляет `obj = 0`.

- `seedAggregateRows()` заполняет строки из доступных Firm Node.
- `+ Add child node` добавляет строку; `×` удаляет.
- Каждая строка: checkbox, `select` проекта, alias `p1…`.
- `MAX_CHILDREN = 24`; алиасы уникальны.
- Цель выбирается из пресетов (`min_total_cost`, `min_total_fuel`, `min_total_emissions`) или вводится вручную.
- `aggregateObjective(ir, preset, custom)` строит реальное выражение из параметров дочерних компонентов; если подходящих параметров нет — fallback `Σ dispatch_i` с явной меткой.
- `Aggregate.compile()` создаёт objective-фрагмент только при непустом выражении; `0` не принимается.
- Компиляция возвращает `problem.objective` и `pins`; `04 GATES` и Solver handoff используют именно её.

**DoD:** 2, 4 и 20+ дочерних узлов компилируются; objective не `"0"`; `problem.objective` указывает на `aggregate_objective`.

### WB-05 · Модальные действия и защита от перекрытия

`openModal(panel)` / `closeModal()`:

- панель `fixed inset:0`, backdrop, `overflow:auto`;
- фокус переносится на первое поле ввода (не на кнопку `Close`);
- `Escape` закрывает;
- `Add` disabled до непустого ввода; ошибки показываются в `.wb-status`;
- после успешного действия модалка закрывается, статус обновляется.

Действия, которые раньше были встроенными формами внизу, теперь открываются в модалке: `Atlas`, `Aggregate`, `Fork`, `Interface`, `Diff`, `Add layer`.

### WB-06 · Open in Solver / Open in Stand

- `Open in Solver`:
  - берёт `S.gate` (скомпилированная система активных слоёв);
  - `U.WorkbenchM2.bankFromGate()` создаёт `u3ve.bank/1.2` с `symbols`, `equations`, `constraints`, `objective`, `interface`, `meta.ports`;
  - `U.SolverHandoff.fromBank()` нормализует единицы (`kW→MW`, `%→1`) и формирует текст `minimize/maximize`, `constraint ... <= 0`, domains;
  - `U.SolverHandoff.offer()` запечатывает `u3ve.handoff/2.2` (`origin.page = "workbench"`, `action = "send-bank-node"`);
  - открывается `solver.html`; Solver показывает задачу для подтверждения.
- `Open in Stand`:
  - выбирает модель стенда по типам компонентов (`Battery → sim-energy-storage`, `HeatPump → sim-heat-day`, иначе `sim-energy-day`);
  - передаёт `model`, `context` (имя Firm Node), `v` (cache-buster).

**DoD:** Solver получает непустой bank и показывает задачу; Stand открывается с выбранной моделью и контекстом.

---

## 2. Контракты и инварианты

### 2.1 Atlas read-only

- `atlas-data.js` не содержит операций записи.
- `forkFromAtlas` копирует snapshot; `atlasNodeId` — только метаданные.
- Повторный `Load from Atlas` создаёт новый id; исходный узел не меняется.

### 2.2 Journal / Gate

- Любое изменение Firm Node — операция журнала (`appendOp`), затем `materialize`.
- `Gates.run()` — единственный источник вердикта; UI не подменяет `ok`.
- `STRUCT-UNDER` — `INFO`, но маршрут `refused`; кнопка `declare` не скрывает отказ, а предлагает действие.
- `stateHash` пересчитывается после каждой операции; экспорт/импорт сохраняет его.

### 2.3 Solver handoff

- `handoff` — `u3ve.handoff/2.2`, `kind:"solver-task"`.
- Origin page: `workbench` (добавлен в закрытый `PAGES` JS и Python).
- Ключи, секреты и Atlas-данные в handoff не попадают.
- `MAX_BYTES` handoff — 32 KiB; большие bank-объекты отклоняются с `H-11`, UI показывает причину.

### 2.4 Firm Node registry

- Схема `u3ve.firmNodes/1.0`.
- `upsert` обновляет `title`, `atlasNodeId`, `updatedAt`, `layers`, `head`.
- `remove` удаляет узел и чистит `current`.
- `onChange` — подписка на `storage` для кросс-вкладочной синхронизации.

---

## 3. API (фактические сигнатуры)

```js
U.WorkbenchM2.nextLayerId(project) -> "L3"
U.WorkbenchM2.parseFragments(text, layerId, start) -> { fragments, errors }
U.WorkbenchM2.uniqueTitle(list, wanted) -> "Name #2"
U.WorkbenchM2.atlasNodes() -> [{ id, label, country, carriers, defaultModelId, snapshot }]
U.WorkbenchM2.atlasSnapshot(node) -> NexusIR
U.WorkbenchM2.componentTemplate(type, ir, id) -> { ops, notes }
U.WorkbenchM2.aggregateObjective(ir, preset, custom) -> { expression, label }
U.WorkbenchM2.bankFromGate(gate) -> u3ve.bank/1.2

U.FirmNodes.list() -> nodes
U.FirmNodes.current() -> id | null
U.FirmNodes.select(id) -> void
U.FirmNodes.upsert(project) -> node
U.FirmNodes.rename(id, title) -> node
U.FirmNodes.remove(id) -> void
U.FirmNodes.merge(projects) -> nodes
U.FirmNodes.onChange(fn) -> unsubscribe
```

---

## 4. Приёмка

| Проверка | Команда | Ожидание |
|---|---|---|
| M2-контракт | `node tools/m2-check.js` | 18/18 |
| S1-контракт | `node tools/s1-check.js` | 12/12 |
| Gates | `node tools/gates-check.js` | 12/12 |
| Сборка/хэши | `node tools/deploy-check.js` | PASSED |
| Линт | `node tools/lint.js` | PASSED |
| Статический аудит | `node tools/audit-static.js` | PASSED (warnings allowed) |
| Безопасность | `node tools/security-check.js` | PASSED |
| Интерфейс | `python3 tools/interface-check.py` | PASSED |
| Полный быстрый гейт | `bash tools/gates.sh --fast` | PASS/SKIP без падений |

E2E (Playwright, Chromium): открыть `workbench.html` и проверить WB-01…WB-06. В окружении без Playwright шаг печатает `SKIP`.

### Результаты текущего прогона

- `m2-check.js` — 18/18.
- `s1-check.js` — 12/12.
- `gates-check.js` — 12/12.
- `deploy-check.js` — 416 ссылок, 17 страниц, PASSED.
- `lint.js` — PASSED.
- `audit-static.js` — PASSED, 75 предупреждений (исторические).
- `security-check.js` — PASSED, 0 предупреждений.
- `interface-check.py` — PASSED, 15 страниц.
- Chromium E2E: WB-01, WB-02, WB-03, WB-04, WB-05, rename/delete, Atlas fork, Solver handoff — без `pageerror`.

---

## 5. Границы

- `solver-core` и `atlas` не менялись по существу; добавлен только `workbench` в закрытый набор origin.
- `Open in Stand` передаёт контекст и модель, но не перестраивает сцену стенда из слоёв; это следующий шаг, если потребуется.
- `Aggregate` ограничен 24 дочерними узлами (`MAX_CHILDREN`); это защита от неограниченного роста JSON.
- В окружении без Playwright браузерные E2E печатают `SKIP`; это не является PASS.
