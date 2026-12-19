# REPORT_V4 — реализация U3VE v4

Дата: 2026-12-11. Статус: продуктовый слой v4 собран поверх ядра v3 без переписывания
математики и рендера.

## 1. Что сделано

### 1.1 Контракты анализа и runtime

* `assets/engine/analysis.js`:
  * `analysis.surfaceParam` — ось Y 3D-поверхности;
  * `analysis.defaultMotion` — набор анимируемых параметров;
  * `analysis.simulationTargets` — editable-параметры с флагом `isSurface`.
  * для `sim` ось и цель по умолчанию гарантированно различны;
  * sensitivity для `sim` считается по выходу голограммы, а не по первому выражению.
* `assets/engine/runtime-sim.js`:
  * поверхность строится по `simState.surfaceParam`, а не по `editable[1]`;
  * baseline ghost: янтарная пунктирная сетка поверхности на значениях по умолчанию;
  * `holoMeta` расширен: `surfaceParam`, `surfaceLabel`, `surfaceUnit`, `motion`,
    `deforms`, `baseline`, `compareBaseline`, `axes[].surface`;
  * `deforms` проверяется в нескольких точках времени, чтобы не пропустить окно,
    где выход временно равен нулю (например, зарядка EV).
* `assets/models/energy.js`: у всех 6 `sim`-моделей добавлен явный
  `sim.holo = { param, motion, output }`.
* `assets/models/presentation.js`: ось накопителя приведена к реальной
  поверхности (`dischargePower`), чтобы подпись не расходилась с геометрией.

### 1.2 Каталог моделей и формул

* Новый `assets/ui/catalog.js` (`U3VE.CatalogUI`):
  * дерево `узел → семейство → модель` для всех узлов;
  * сворачивание с `aria-expanded` и сохранением в `localStorage`;
  * поиск по названию, id, семейству, формуле, выражениям и параметрам;
  * фильтры `all / sim / math / ★`;
  * формула в строке модели и раскрытие полного списка выражений (`ƒ`);
  * избранное и недавние;
  * клавиатура: `/`, `↑/↓`, `Home/End`, `Esc`.
* `assets/app.js`: состояние каталога (`u3ve.catalog.v4`), выбор модели
  переключает узел одним кликом, избранное не меняет выбранную модель.
* `index.html` и `assets/style.css`: поиск, фильтры, дерево, карточка формул,
  компактный режим `?embed=1&catalog=1`.

### 1.3 Единый механизм целей симуляции

* Новый `assets/ui/sim-targets.js` (`U3VE.SimTargets`): чистые функции
  `editable`, `defaults`, `toggle`, `setAll`, `invert`, `active`,
  `surfaceParam`, `explain`.
* `State.sim.motion` используется для всех семейств, а не только для `sim`.
* В карточке `SIMULATION` появилась секция `Simulation targets`:
  checkbox-строки, `all / none / invert`, бейдж `surface`, подсказка.
* В карточке `PARAMETERS` у каждого ползунка появилась кнопка `SIM`,
  синхронная с `motion`.
* `applyMotion()` двигает все выбранные цели с фазовыми сдвигами, округляет
  целочисленные параметры и не выходит за границы.
* `Play / Step / Reset` работают для всех семейств; Reset возвращает
  параметры, курсор, драйверы и motion.
* Явный селектор `Surface Y axis` для `sim`-моделей.
* Baseline ghost включается/выключается в панели симуляции.

### 1.4 Интеграция

* `assets/integration/u3ve-bridge.js` — host-side SDK:
  `createUrl`, `connect`, `mount`, `defineElement`, `seriesToModel`,
  `energyHollandModel`; controller с `setNode/setModel/setParams/setParam/
  setMotion/setSurfaceParam/play/pause/reset/loadModel/setContext/
  setPresentation/setDataStatus/requestState/destroy`.
* `<u3ve-stand>` с Shadow DOM, атрибутами и событиями
  `u3ve-ready / u3ve-state / u3ve-ack / u3ve-error`.
* `assets/integration/energyholland3.js` — адаптер хоста:
  `resolveNode`, `resolveModel`, `fromSiteContext`, `open`, `mount`,
  конфигурация `window.U3VE_EH3_CONFIG`.
* `integration/energyholland3.progs.pro.json` — manifest с селекторами,
  URL-паттернами, mapping узлов и протоколом.
* `integration-demo.html` переведён на `U3VE.Bridge.connect` и показывает
  готовность, узел, модель, targets, surface и индикаторы.

### 1.5 Протокол

Стенд принимает: `u3ve:setNode`, `u3ve:setModel`, `u3ve:setParams`,
`u3ve:setParam`, `u3ve:setMotion`, `u3ve:setSurfaceParam`, `u3ve:setDriver`,
`u3ve:play`, `u3ve:pause`, `u3ve:reset`, `u3ve:loadModel`, `u3ve:setContext`,
`u3ve:setPresentation`, `u3ve:setDataStatus`, `u3ve:requestState`.

Стенд отправляет: `u3ve:ready`, `u3ve:state`, `u3ve:ack`, `u3ve:error`.
`u3ve:ready` содержит `version: "4.0"`, `schemaVersion: "4.0"`,
`nodes: [{ id, title, models, modelIds }]`.
`u3ve:state` содержит `motion`, `surfaceParam` и `plan`, сохраняя прежние поля.
Если задан `origin`, оба направления проверяют его.

## 2. QA

```
node --check assets/...                         ok
node tools/smoke.js                             ok 44, warn 0, fail 0
node tools/sim-check.js                         SIM CHECK PASSED · 6 sim models
python3 tools/e2e.py                            E2E PASSED
```

`tools/sim-check.js` для каждой `sim`-модели проверяет:

1. `defaultMotion` содержит цель, отличную от `surfaceParam`;
2. `holoMeta.deforms === true`;
3. изменение цели меняет z-координаты вершин поверхности;
4. при изменённых параметрах появляется baseline ghost.

`tools/e2e.py` (Playwright + Chromium) проверяет:

* поиск по формуле и дерево каталога;
* загрузку `sim-energy-day`;
* выбор двух целей и движение обеих при Play;
* переключение `Surface Y axis`;
* `holoMeta.deforms === true`;
* избранное без смены модели;
* `?embed=1` скрывает rail, `?embed=1&catalog=1` показывает его;
* demo-хост получает `u3ve:ready` и `u3ve:state` через bridge;
* `<u3ve-stand>` монтируется, принимает `setMotion` и присылает state;
* `U3VE.EH3.fromSiteContext` отображает `/energy/storage` в
  `energy` / `sim-energy-storage`.

## 3. Ограничения

* E2E требует Playwright и Chromium; без них `tools/e2e.py` завершается
  с понятным `SKIP`, а не с ошибкой.
* Изоповерхности, ODE, оптимизация, матрицы и графы сохраняют ограничения v3:
  конечная сетка, фиксированный RK4, локальная оптимизация, матрицы 2×2,
  эвристическая раскладка.
* `data` остаётся import-only семейством: встроенной модели нет, она
  появляется при импорте ENTSO-E/CSV.
* `State.sim.sweep` сохранён для старых экспериментов, но основным механизмом
  больше не является.

## 4. Критерии приёмки

| Критерий | Статус |
|---|---|
| 44 модели проходят smoke | да |
| sim-check: ось ≠ цель, поверхность деформируется | да |
| каталог ищет по формуле, сворачивается, запоминает состояние | да |
| 2+ цели, Play двигает все, 3D деформируется | да |
| `?embed=1` и `?embed=1&catalog=1` | да |
| demo работает через bridge | да |
| `<u3ve-stand>` монтируется и отправляет события | да |
| документация не обещает нереализованное | да |
| нет `eval`/`new Function`, нет секретов | да |
| версия 4.0 согласована | да |
