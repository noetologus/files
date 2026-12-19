# SOLUTION_STRUCTURE — структура решения U3VE v4

## 1. Принцип
v4 не переписывает математическое ядро. Он надстраивает продуктовый слой
вокруг уже проверенных модулей и фиксирует контракты, которые нужны для
роста каталога, симуляции и интеграции.
```
┌────────────────────────────────────────────────────────────────────┐
│ HOST (energyholland3.progs.pro, Atlas, любой сайт)                 │
│  u3ve-bridge.js  ·  energyholland3.js  ·  <u3ve-stand>            │
└───────────────▲────────────────────────────────────────────────────┘
                │ postMessage: ready / state / setNode / setModel /
                │ setParams / setMotion / setSurfaceParam / loadModel
┌───────────────┴────────────────────────────────────────────────────┐
│ STAND (index.html, u3ve-standalone.html)                           │
│                                                                    │
│  UI layer                                                          │
│   assets/ui/catalog.js        дерево узел→семейство→модель          │
│   assets/ui/sim-targets.js    выбор целей симуляции и surface axis  │
│   assets/app.js               состояние, события, stage, tabs       │
│                                                                    │
│  Analysis layer                                                    │
│   analysis.js   переменные, параметры, defaultMotion, surfaceParam  │
│   planner.js    семейство → композиция визуализаций                 │
│   validation.js независимая проверка                               │
│                                                                    │
│  Runtime layer                                                     │
│   runtime.js / runtime2.js / runtime-sim.js                        │
│   scene / views / indicators / samples / holoMeta                  │
│                                                                    │
│  Render layer                                                      │
│   scene3d.js  holo3d.js  canvas2d.js  charts.js  chart-basis.js     │
└────────────────────────────────────────────────────────────────────┘
```

## 2. Новые модули

### 2.1 `assets/ui/catalog.js`

Чистый рендер-модуль без доступа к глобальному состоянию:
```
U3VE.CatalogUI.render(opts) -> string (HTML)
U3VE.CatalogUI.matches(model, query) -> boolean
U3VE.CatalogUI.modelFormula(model) -> string
```

`opts`:

```
nodes, families, modelsFor(nodeId),
currentNode, currentModel, query, filter,
openNodes, openFamilies, favorites, recents
```

Ключи раскрытия: `node:<id>`, `node:<id>:family:<familyId>`.
Компонент не хранит состояние; состояние живёт в `app.js` и
`localStorage` (`u3ve.catalog.v4`).

### 2.2 `assets/ui/sim-targets.js`

Чистые функции выбора целей симуляции:
```
U3VE.SimTargets.editable(analysis)
U3VE.SimTargets.defaults(analysis)
U3VE.SimTargets.toggle(motion, id)
U3VE.SimTargets.setAll(motion, ids, on)
U3VE.SimTargets.invert(motion, ids)
U3VE.SimTargets.active(analysis, motion)
U3VE.SimTargets.surfaceParam(analysis, simState)
U3VE.SimTargets.explain(analysis, motion, surfaceParam)
```
Это позволяет тестировать логику выбора без DOM.
### 2.3 `assets/integration/u3ve-bridge.js`

Host-side SDK, не входит в стенд:
```
U3VE.Bridge.version
U3VE.Bridge.createUrl(base, opts)
U3VE.Bridge.connect(target, opts) -> controller
U3VE.Bridge.mount(element, opts) -> controller
U3VE.Bridge.defineElement()  // <u3ve-stand>
U3VE.Bridge.seriesToModel(opts)
U3VE.Bridge.energyHollandModel(opts)
```

Controller:

```
send(type, payload)
setNode(node)
setModel(model)
setParams(params)
setParam(id, value)
setMotion(motion)
setSurfaceParam(id)
play() / pause() / reset()
loadModel(model, node)
setContext(context, treeNode)
setPresentation(presentation)
setDataStatus(status)
requestState()
destroy()
```

### 2.4 `assets/integration/energyholland3.js`

Адаптер конкретного хоста. Не содержит математики и не знает внутренностей
стенда.

```
U3VE.EH3.resolveNode(context) -> "energy" | "mobility" | "heat" | "lab"
U3VE.EH3.resolveModel(node, context) -> modelId
U3VE.EH3.fromSiteContext({path, search, title, data}) -> context
U3VE.EH3.open(context) -> controller
U3VE.EH3.mount(element, context) -> controller
```

Конфигурация: `window.U3VE_EH3_CONFIG`. Manifest:
`integration/energyholland3.progs.pro.json`.

## 3. Состояние приложения (v4)
Добавляется к существующему `State`:
```
catalog: {
  query: "",
  filter: "all" | "sim" | "math" | "fav",
  openNodes: { energy: true },
  openFamilies: { "node:energy:family:sim": true },
  favorites: [],
  recents: []
}
sim: {
  ...,
  motion: Record<paramId, boolean>,   // единый механизм для всех семейств
  surfaceParam: string | null,        // ось Y 3D-поверхности
  compareBaseline: boolean            // ghost поверхности по умолчанию
}
```
`State.sim.sweep` сохраняется только для обратной совместимости и
используется как fallback, если `motion` пуст.
## 4. Поток данных симуляции
```
analysis.defaultMotion ──► initSim() ──► State.sim.motion
analysis.surfaceParam  ──► initSim() ──► State.sim.surfaceParam
                                      │
UI (checkbox / chip / SIM-кнопка) ────┤
                                      ▼
                              simTick() каждые 90 мс
                                      │
                     applyMotion() меняет State.params
                                      │
                              compute() ──► runtime.compute(model, analysis, params, simState)
                                      │
                    simState = { cursor, active, motion, surfaceParam }
                                      │
                    runtime-sim строит поверхность time × surfaceParam
                    и baseline ghost по default-параметрам
                                      │
                              renderStage() → holo3d.setScene()
```

## 5. Контракт `holoMeta` (v4)

```
{
  cursor, timeValue,
  surfaceParam, surfaceLabel, surfaceUnit,
  output, outputLabel, outputUnit,
  motion: { paramId: boolean },
  deforms: boolean,
  baseline: boolean,
  axes: [{ id, label, unit, value, min, max, active, surface }]
}
```
`deforms` = true, если хотя бы один анимируемый параметр не совпадает с
`surfaceParam` и влияет на выход. UI использует это для подсказки.
## 6. UI-композиция
```
┌──────────────┬──────────────────────────────────────┬───────────────┐
│ CATALOG      │ STAGE                                │ SIMULATION    │
│ search       │ 3D / 2D                              │ targets       │
│ filters      │ caption / axes / readout             │ surface axis  │
│ ▾ node       │                                      │ play / cursor │
│   ▾ family   │                                      │ drivers       │
│     model ƒ  ├──────────────────────────────────────┤ PARAMETERS    │
│     model ƒ  │ analytical views                     │ slider + SIM  │
│ ▸ node       │                                      │ INDICATORS    │
└──────────────┴──────────────────────────────────────┴───────────────┘
```

Каталог — навигация. Stage — главный визуальный центр. Inspector — управление.
Никаких десятков равноправных панелей.
## 7. Обратная совместимость
* Старые deep links `#node=...&model=...` работают.
* `?embed=1` работает; `?catalog=1` добавляет каталог в embed.
* `u3ve:setParams` работает; `u3ve:setParam` добавлен.
* `u3ve:state` сохраняет прежние поля; новые поля добавляются, старые не
  удаляются.
* Модели и их id не переименовываются.
* `tools/smoke.js` продолжает проверять 44 модели.
## 8. Тестовая пирамида
1. **Unit / headless**: `tools/smoke.js` — математика, валидация, топология.
2. **Contract**: `tools/sim-check.js` — defaultMotion ≠ surfaceParam,
   изменение motion-параметра меняет z-вершины holo-поверхности.
3. **UI logic**: `assets/ui/sim-targets.js` — чистые функции, проверяются
   в Node.
4. **Browser E2E**: `tools/e2e.py` — каталог, поиск, выбор цели, Play,
   изменение 3D, bridge.
5. **Integration**: `integration-demo.html` + `tools/e2e.py` проверяют
   `u3ve:ready/state`, команды и custom element.

## 9. Что сознательно не делается в v4
* Переписывание на TypeScript/React/Vite. Текущий стек статический и
  проверенный; переписывание не требуется для закрытия замечаний.
* WebGPU, объёмный рендер, тензоры, CFD.
* Полная символьная алгебра и dimensional analysis.
* Серверное хранилище экспериментов.
* Автоматическая генерация адаптеров через AI.
Эти пункты остаются в матрице поддержки как ограничения, а не как обещания.
