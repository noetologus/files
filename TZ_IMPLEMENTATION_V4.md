# TZ_IMPLEMENTATION_V4 — детализированное техническое задание
Документ: U3VE v4 — Product layer for a universal mathematical stand
Версия: 4.0
Статус: Implementation specification
Основание: `ТЗ-финал.docx` (U3VE v2.0), `AUDIT_ARCHIVE.md`,
`AUDIT_PRODUCT.md`, `REMARKS_ANALYSIS.md`.
Цель: закрыть продуктовые разрывы v3, не ломая математическое ядро.
## 0. Область работ
Входит:
* каталог моделей и формул (дерево, поиск, фильтры, избранное, недавние);
* единый выбор целей симуляции для всех семейств;
* разделение «ось 3D-поверхности» и «анимируемые параметры»;
* baseline ghost и явная обратная связь о деформации 3D;
* host-side SDK и адаптер `energyholland3.progs.pro`;
* контрактные и браузерные тесты;
* документация, ADR, матрица поддержки, отчёт.
Не входит:
* переписывание на TypeScript/React;
* WebGPU, объёмный рендер, CFD, тензоры;
* серверное хранилище и совместная работа;
* новые математические семейства за пределами 13 существующих;
* изменение id моделей и публичных deep links.
## 1. Термины
| Термин | Значение |
|---|---|
| Цель симуляции (motion target) | параметр, значение которого меняется во время Play |
| Ось поверхности (surface axis) | параметр, откладываемый по Y 3D-поверхности `time × parameter` |
| Baseline | значения параметров по умолчанию; используется для ghost-поверхности |
| Каталог | левое дерево `узел → семейство → модель` |
| Host | внешняя программа, встраивающая стенд (например, energyholland3) |
| Bridge | host-side SDK для iframe/postMessage |

## 2. Функциональные требования
### 2.1 Каталог
**CAT-01. Дерево.**
Каталог отображает все узлы `U3VE.Nodes.list`. Каждый узел раскрывается в
семейства, семейство — в модели. Текущий узел раскрыт по умолчанию; остальные
свёрнуты. У каждого узла и семейства есть счётчик моделей.
**CAT-02. Сворачивание.**
Клик по заголовку узла/семейства переключает `aria-expanded` и видимость
детей. Состояние сохраняется в `localStorage` под `u3ve.catalog.v4` и
восстанавливается после перезагрузки.
**CAT-03. Поиск.**
Поле поиска фильтрует по:
`title`, `id`, `family`, `formulaText`, `description`, значениям `exprs`,
именам параметров. Поиск регистронезависимый, с нормализацией пробелов.
При непустом запросе все совпавшие ветки раскрываются; пустые скрываются.
Показывается счётчик найденного.
**CAT-04. Фильтры.**
Чипы `all`, `sim`, `math`, `★`:
* `all` — все модели;
* `sim` — `family === "sim"`;
* `math` — все, кроме `sim` и `data`;
* `★` — только избранное.
Фильтр и поиск применяются совместно (AND).
**CAT-05. Формула.**
В строке модели отображается `formulaText` (или первое выражение), не более
двух строк, с `title` полного текста. Кнопка `ƒ` раскрывает карточку со
списком `exprs` (id → source), не меняя выбранную модель. В Analysis tab
формулы остаются доступны как раньше.
**CAT-06. Избранное.**
Кнопка `☆/★` на строке модели переключает избранное, не выбирая модель.
Избранное хранится в `localStorage`. Секция `PINNED` показывается первой,
если непуста.
**CAT-07. Недавние.**
Последние 6 выбранных моделей показываются в секции `RECENT`. Дубликаты
удаляются, порядок — от новых к старым.
**CAT-08. Переход между узлами.**
Выбор модели другого узла переключает `State.nodeId`, обновляет node bar,
параметры, stage, sim panel и hash. Это один клик, без промежуточного
переключения узла.
**CAT-09. Клавиатура и доступность.**
* `/` фокусирует поиск, если фокус не в поле ввода.
* `↑/↓` перемещают фокус по видимым `.catalog-item`.
* `Home/End` — к первой/последней.
* `Esc` очищает поиск.
* Заголовки имеют `role="treeitem"`, `aria-expanded`, `aria-selected`.
* Активная модель имеет `aria-current="true"`.
* Контраст текста — не ниже 4.5:1 для основного текста.
**CAT-10. Embed.**
В `?embed=1` каталог скрыт. `?embed=1&catalog=1` показывает каталог в
компактном режиме. `body.embed` не ломает grid.
### 2.2 Выбор целей симуляции
**SIM-01. Единый механизм.**
`State.sim.motion: Record<paramId, boolean>` используется для всех семейств.
`State.sim.sweep` остаётся только fallback и не отображается как основной
выбор.
**SIM-02. Default.**
`analysis.defaultMotion` вычисляется в `analysis.js`:
* для `sim`: параметр, отличный от `analysis.surfaceParam`;
* для остальных: первый editable-параметр;
* если editable-параметров нет — пустой объект.
**SIM-03. Панель симуляции.**
Секция `Simulation targets` содержит:
* кнопки `all`, `none`, `invert`;
* строки параметров: checkbox, имя, текущее значение, единица;
* бейдж `surface` у параметра, который является осью поверхности;
* подсказку, если выбранная цель совпадает с осью поверхности;
* для 3D-моделей — селектор `Surface Y axis` со всеми editable-параметрами.
**SIM-04. Панель параметров.**
Каждый ползунок/select/toggle в card `PARAMETERS` получает кнопку `SIM`
(`aria-pressed`), синхронизированную с `motion`. Клик переключает цель.
Активная цель подсвечивает строку. Состояние читается без открытия другой
card.
**SIM-05. Несколько целей.**
Можно выбрать любое количество целей. `applyMotion()` двигает все выбранные
параметры с фазовыми сдвигами, чтобы они не совпадали:
`mid + amp * sin(phase + i * 2.1)`.
Для целочисленных параметров значение округляется и ограничивается
`[min, max]`.

**SIM-06. Play / Step / Reset.**
* Play запускает `simTick` каждые 90 мс.
* Step делает один тик.
* Reset возвращает значения по умолчанию, курсор, драйверы и motion.
* Для `sim` время всегда движется; для остальных семейств время не
  используется, движутся только цели.
**SIM-07. Обратная совместимость.**
Если `motion` пуст, используется `State.sim.sweep` (первый параметр).
Старые сохранённые эксперименты без `motion` загружаются.
**SIM-08. Host-команды.**
`u3ve:setMotion` `{ motion: {id: bool} }` и
`u3ve:setSurfaceParam` `{ id }` управляют выбором из хоста.
### 2.3 3D и симуляция
**VIZ-01. Разделение ролей.**
`analysis.surfaceParam` и `analysis.defaultMotion` — разные значения для
всех sim-моделей. `runtime-sim` использует `simState.surfaceParam` или
`analysis.surfaceParam`, а не `editable[1]`.

**VIZ-02. Деформация.**
Если анимируемый параметр влияет на выход, изменение его значения меняет
z-координаты вершин поверхности. Это проверяется контрактным тестом для
каждой sim-модели.
**VIZ-03. Baseline ghost.**
При `State.sim.compareBaseline !== false` runtime-sim строит дополнительную
сетку линий поверхности при значениях по умолчанию. Ghost визуально тише
текущей поверхности (янтарный, низкая прозрачность) и не перекрывает
курсорные линии. Если текущие параметры равны default, ghost не строится.
**VIZ-04. Подсказка.**
`holoMeta.deforms` = true, если есть хотя бы одна цель, отличная от
`surfaceParam`, и она влияет на выход. Если false, UI показывает:
«Выбранная цель совпадает с осью поверхности. Выберите другой параметр,
чтобы поверхность деформировалась».
**VIZ-05. 3D-сцена без голограммы.**
Для `explicit`, `parametric`, `implicit3d`, `ode`, `optimization`,
`probability` изменение любого параметра, входящего в выражение, обязано
менять геометрию. `renderStage()` вызывается после каждого `compute()`.
**VIZ-06. Производительность.**
`compute()` для holo-модели — не более 400 мс на ноутбуке среднего класса.
`simTick` — не более 90 мс бюджета; при превышении UI не блокируется
дольше одного кадра. Тяжёлые семейства (`implicit3d`, `ode`, `map`)
используют debounce 140 мс.
### 2.4 Интеграция
**INT-01. Bridge.**
`assets/integration/u3ve-bridge.js` реализует API из
`SOLUTION_STRUCTURE.md §2.3`. Не зависит от внутренних модулей стенда.
**INT-02. Custom element.**
`<u3ve-stand>`:
* атрибуты: `src`, `node`, `model`, `tree-node`, `context`, `embed`,
  `catalog`, `params` (JSON);
* Shadow DOM с iframe;
* события: `u3ve-ready`, `u3ve-state`, `u3ve-error`;
* методы: `setNode`, `setModel`, `setParams`, `setMotion`,
  `setSurfaceParam`, `play`, `pause`, `reset`, `requestState`.
* При изменении атрибутов после подключения отправляет соответствующую
  команду, не перезагружая iframe.
**INT-03. EH3 adapter.**
`assets/integration/energyholland3.js`:
* `resolveNode({path, search, title, data})` — по URL-паттернам, DOM-атрибутам
  и ключевым словам;
* `resolveModel(node, context)` — по manifest;
* `fromSiteContext` — собирает `{node, model, treeNode, context, params}`;
* `open` / `mount` — создают bridge controller;
* конфигурация `window.U3VE_EH3_CONFIG` с `standUrl`, `origin`,
  `nodeMap`, `modelMap`, `buttonSelector`, `contextAttr`.

**INT-04. Manifest.**
`integration/energyholland3.progs.pro.json` содержит:
`host`, `standUrl`, `nodeMap`, `modelMap`, `urlPatterns`, `selectors`,
`events`, `version`. Валидный JSON, без секретов.
**INT-05. Протокол.**
Стенд принимает:
`u3ve:setNode`, `u3ve:setModel`, `u3ve:setParams`, `u3ve:setParam`,
`u3ve:setMotion`, `u3ve:setSurfaceParam`, `u3ve:play`, `u3ve:pause`,
`u3ve:reset`, `u3ve:loadModel`, `u3ve:setContext`, `u3ve:setPresentation`,
`u3ve:setDataStatus`, `u3ve:requestState`.
Стенд отправляет:
`u3ve:ready`, `u3ve:state`, `u3ve:ack`, `u3ve:error`.
`u3ve:ready` содержит `version`, `schemaVersion`, `nodes: [{id,title,
models,modelIds}]`.
`u3ve:state` содержит `node`, `model`, `params`, `cursor`, `active`,
`motion`, `surfaceParam`, `indicators`, `context`, `treeNode`, `dataStatus`,
`presentation`, `holoStyle`, `plan`.
Оба направления проверяют `origin`, если он задан.
**INT-06. Демо.**
`integration-demo.html` использует bridge, а не самодельный postMessage.
Демо показывает: готовность, узел, модель, параметры, индикаторы, Play/Pause,
смену модели, закрытие с паузой.
### 2.5 Документация и качество
**DOC-01.** Создать `AUDIT_ARCHIVE.md`, `AUDIT_PRODUCT.md`,
`REMARKS_ANALYSIS.md`, `SOLUTION_STRUCTURE.md`, `TZ_IMPLEMENTATION_V4.md`,
`REPORT_V4.md`.
**DOC-02.** Обновить `README.md`, `AGENTS.md`, `ARCHITECTURE.md`,
`INTEGRATION.md`, `MODEL_SUPPORT_MATRIX.md`, `ADR_INDEX.md`,
`DEPENDENCY_GRAPH.md`, `TEST_STRATEGY.md`, `QUALITY_GATES.md`,
`VISUAL_DESIGN_SYSTEM.md`.
**DOC-03.** Добавить ADR:
* ADR-011: каталог как дерево, а не плоский список;
* ADR-012: единый motion-контракт;
* ADR-013: surface axis ≠ motion target;
* ADR-014: host-side bridge и custom element;
* ADR-015: baseline ghost как честное сравнение, а не «магия».
**QA-01.** `node --check` для всех активных JS.
**QA-02.** `node tools/smoke.js` — 44 ok, 0 fail.
**QA-03.** `node tools/sim-check.js` — все sim-модели проходят проверку
деформации.
**QA-04.** `python3 tools/e2e.py` — браузерный сценарий (если Playwright
доступен; иначе внятный skip).
**QA-05.** Ручной чек-лист: каталог, поиск, формулы, избранное, недавние,
выбор 2–3 целей, Play, 3D-деформация, baseline ghost, embed, bridge,
custom element.
## 3. Нефункциональные требования
| ID | Требование | Метрика |
|---|---|---|
| NFR-01 | Время первого рендера | < 2 с на локальном сервере |
| NFR-02 | compute holo | < 400 мс |
| NFR-03 | simTick | 90 мс интервал, без долгих блокировок |
| NFR-04 | Доступность | клавиатура, aria, контраст, reduced motion |
| NFR-05 | Безопасность | без `eval`/`new Function`, без секретов в браузере |
| NFR-06 | Совместимость | Chromium/Firefox/Safari последних версий |
| NFR-07 | Офлайн | все ассеты локальны, кроме необязательного Google Fonts |
| NFR-08 | Размер standalone | не более 1.2 МБ |
## 4. Контракты данных
### 4.1 `analysis` (дополнение)
```
surfaceParam: string | null
defaultMotion: Record<string, boolean>
simulationTargets: Array<{
  id, name, unit, min, max, step, dataType, value, defaultValue,
  isSurface: boolean, sensitivity?: number
}>
```

### 4.2 `simState` (вход runtime)

```
{
  cursor: number,
  active: Record<driverId, boolean>,
  motion: Record<paramId, boolean>,
  surfaceParam?: string,
  compareBaseline?: boolean
}
```

### 4.3 `holoMeta` (выход runtime)

См. `SOLUTION_STRUCTURE.md §5`.

### 4.4 `u3ve:ready`

```
{
  type: "u3ve:ready",
  payload: {
    version: "4.0",
    schemaVersion: "4.0",
    context, treeNode, node,
    nodes: [{ id, title, models, modelIds }]
  }
}
```

### 4.5 `u3ve:state`

```
{
  type: "u3ve:state",
  payload: {
    node, model, params, cursor, active, motion, surfaceParam,
    indicators, context, treeNode, dataStatus, presentation,
    holoStyle, plan
  }
}
```
## 5. Пользовательские сценарии
### S1. Быстрый выбор модели из большого узла
1. Открыть `#node=lab`.
2. В каталоге lab раскрыто семейство текущей модели.
3. Ввести в поиск `sin` или `Розенброк`.
4. Каталог показывает совпадения по названию и формуле.
5. Клик — модель выбрана, stage и параметры обновились.
**Приёмка:** не более 3 действий; hash обновился; каталог сохранил
раскрытие.
### S2. Выбор целей симуляции
1. Открыть `sim-energy-day`.
2. В `Simulation targets` отметить `solarCap` и `windCap`.
3. В `PARAMETERS` эти ползунки подсвечены `SIM`.
4. Нажать Play.
5. Оба значения меняются; поверхность деформируется; baseline ghost виден.
6. Снять `windCap` — он замирает, `solarCap` продолжает движение.
**Приёмка:** значения меняются синхронно; 3D-кадры различаются; снятая цель
не меняется.
### S3. Ось поверхности
1. Открыть `sim-energy-day`.
2. В `Surface Y axis` выбрать `windPhase`.
3. Выбрать целью `cloud`.
4. Play — поверхность деформируется, ось подписана `windPhase`.
**Приёмка:** `holoMeta.surfaceParam === "windPhase"`; подпись оси совпадает;
деформация видна.
### S4. Математическая модель с несколькими целями
1. Открыть `explicit-wave`.
2. Отметить `a` и `b`.
3. Play — оба параметра движутся, поверхность меняется.
4. Reset — значения вернулись к default.
**Приёмка:** оба параметра меняются; поверхность обновляется; Reset
восстанавливает.
### S5. Интеграция в energyholland3
1. Подключить `u3ve-bridge.js` и `energyholland3.js`.
2. Вставить `<u3ve-stand node="energy" model="sim-energy-day">`.
3. Дождаться `u3ve-ready`.
4. Вызвать `el.setMotion({solarCap:true})`, `el.play()`.
5. Получать `u3ve-state` и обновлять сводку хоста.
**Приёмка:** события приходят; команды работают; iframe не перезагружается
при смене параметров.
## 6. Обработка ошибок и edge cases
* Модель без параметров: секция targets показывает «нет параметров»,
  Play управляет только временем (если sim).
* Один параметр: он не может быть одновременно осью и целью; UI
  предупреждает, если пользователь выбрал его целью.
* Параметр с `min === max`: не участвует в motion.
* Целочисленный параметр: округление, не выходит за границы.
* `surfaceParam` не существует после смены модели: сбрасывается на
  `analysis.surfaceParam`.
* Битый JSON в `localStorage`: каталог использует значения по умолчанию.
* `postMessage` из неразрешённого origin: игнорируется, если `origin` задан.
* Iframe ещё не готов: команды ставятся в очередь до `u3ve:ready` (bridge).
* Модель не поддерживается: `u3ve:error`, стенд показывает сообщение, не
  падает.
## 7. Карта файлов
| Файл | Действие |
|---|---|
| `assets/ui/catalog.js` | новый модуль каталога |
| `assets/ui/sim-targets.js` | новый модуль выбора целей |
| `assets/integration/u3ve-bridge.js` | новый host SDK |
| `assets/integration/energyholland3.js` | новый адаптер |
| `integration/energyholland3.progs.pro.json` | новый manifest |
| `assets/engine/analysis.js` | `surfaceParam`, `defaultMotion`, targets |
| `assets/engine/runtime-sim.js` | surfaceParam, baseline ghost, holoMeta |
| `assets/models/energy.js` | `sim.holo.param/motion/output` для 6 моделей |
| `assets/app.js` | каталог, motion, surface axis, bridge-команды |
| `assets/style.css` | стили дерева, checkbox, SIM, baseline |
| `index.html` | поиск/фильтры, версия, подключение модулей |
| `integration-demo.html` | переход на bridge |
| `tools/sim-check.js` | контрактный тест |
| `tools/e2e.py` | браузерный E2E |
| `tools/smoke.js` | новые проверки |
| `README.md`, `AGENTS.md`, `ARCHITECTURE.md`, `INTEGRATION.md`, `MODEL_SUPPORT_MATRIX.md`, `ADR_INDEX.md`, `DEPENDENCY_GRAPH.md`, `TEST_STRATEGY.md`, `QUALITY_GATES.md`, `VISUAL_DESIGN_SYSTEM.md` | обновление |
| `AUDIT_*.md`, `REMARKS_ANALYSIS.md`, `SOLUTION_STRUCTURE.md`, `TZ_IMPLEMENTATION_V4.md`, `REPORT_V4.md` | новые документы |

## 8. План выполнения
| Этап | Работа | Выход |
|---|---|---|
| 1 | Аудит и воспроизведение | `AUDIT_*`, `REMARKS_ANALYSIS` |
| 2 | Контракты analysis/runtime | `surfaceParam`, `defaultMotion`, `holoMeta` |
| 3 | UI каталога | `assets/ui/catalog.js`, CSS, index |
| 4 | UI целей симуляции | `assets/ui/sim-targets.js`, app, controls |
| 5 | 3D-деформация и baseline | runtime-sim, holo3d/energy models |
| 6 | Интеграция | bridge, EH3 adapter, demo |
| 7 | Тесты | sim-check, e2e, smoke |
| 8 | Документация и упаковка | README, AGENTS, ADR, package |

## 9. Критерии приёмки v4
1. Все 44 модели проходят `tools/smoke.js`.
2. `tools/sim-check.js` подтверждает: для каждой sim-модели
   `defaultMotion ≠ surfaceParam`, а изменение motion-параметра меняет
   z-вершины поверхности.
3. В браузере: каталог ищет по формуле, сворачивается, запоминает состояние.
4. В браузере: можно выбрать 2+ цели, Play двигает все, 3D деформируется.
5. `?embed=1` работает; `?embed=1&catalog=1` показывает каталог.
6. `integration-demo.html` работает через bridge.
7. `<u3ve-stand>` монтируется и отправляет события.
8. Документация не обещает нереализованное; матрица поддержки отражает
   13 используемых семейств и import-only `data`.
9. Нет `eval`/`new Function`; нет секретов в браузере.
10. Версия 4.0 согласована в UI, `u3ve:ready` и документации.
## 10. Риски и смягчение
| Риск | Вероятность | Смягчение |
|---|---|---|
| Регрессия 3D из-за baseline ghost | средняя | ghost только линиями, тест кадров |
| Производительность при многих целях | средняя | ограничить motion 6 параметрами, debounce |
| Каталог ломает embed layout | низкая | `body.embed.show-catalog` + media queries |
| Bridge и старый postMessage конфликтуют | низкая | bridge использует те же типы, обратная совместимость |
| Документация снова разойдётся | средняя | версия и матрица проверяются в smoke |
