# ТЗ: масштабирование 3D-стенда и интеграция с Атласом

Статус: реализовано в U3VE v2.3 / Atlas v3.1. Документ фиксирует проблематику,
принятые решения, контракты данных и критерии приёмки.

## 1. Проблематика

Стенд уже умеет считать 44 модели, строить 3D-сцену и проигрывать сценарий, но
между математикой, Атласом и визуальным слоем оставались четыре разрыва.

### 1.1. Симуляция двигала слишком много

Старый `initSim` включал первые три редактируемых параметра. Пользователь не мог
сказать: «двигай только облачность, остальные ползунки держи». Из-за этого
невозможно было поставить контролируемый эксперимент: изменение поверхности
нельзя было приписать одному фактору.

Нужен явный выбор осей движения:
- выбранные оси меняются;
- невыбранные остаются на текущем значении;
- время `t` всегда идёт, потому что это независимая переменная сценария;
- выбор сохраняется в эксперименте.

### 1.2. У 3D-графика не было семантики

Сцена показывала поверхность, но не отвечала на вопросы:
- что это за график;
- какой выход на оси Z;
- что отложено по X и Y;
- что именно анализируется;
- откуда взялись данные и узел.

Подпись нельзя было «вытащить» из Атласа: она была либо зашита в шаблон, либо
отсутствовала.

### 1.3. Модель 3D-графика нельзя было выбрать

У узла Атласа несколько моделей. Стенд открывал одну модель по умолчанию, и
переключение шло только через общий каталог. Для конечного Атласа это плохо:
пользователь работает с узлом, а не с глобальным списком.

### 1.4. Эстетика и базис графиков

3D-сцена выглядела как заливка, а не как голограмма:
- не было управления частотой и прозрачностью сетки;
- сканлайны были слишком грубыми;
- под 3D стояло только 5 графиков, и набор не был описан как единый базис;
- данные модели не имели явного контракта «какие типы графиков допустимы».

## 2. Цели

1. Управляемая симуляция: двигаются только выбранные параметры.
2. Универсальная подпись 3D-графика: заголовок, назначение, анализ, оси, источник.
3. Импорт подписи из узла Атласа без переписывания стенда.
4. Выбор 3D-модели/формулы из списка моделей узла.
5. Настраиваемая голограмма: частота сетки, прозрачность сетки, прозрачность тела.
6. Единый базис графиков под 3D: line, stacked, radar, bar, scatter, heatmap, histogram, area.
7. Модульность: Атлас, презентация, модели, runtime и рендереры не знают лишнего друг о друге.

## 3. Принципы

- **Узел ≠ модель.** Узел Атласа — объект; модель — исполняемая математика.
- **Математика до геометрии.** Renderer получает примитивы, а не формулы.
- **Один контракт презентации.** И Atlas iframe, и standalone, и будущий API используют один `Presentation`.
- **Никакого `eval`.** Только `Expr.compile`.
- **Данные явно помечены.** DEMO, LIVE, synthetic, source.
- **Управление не прячется.** Частота/прозрачность сетки и выбор осей — видимые контролы.

## 4. Функциональные требования

### FR-1. Выбор осей движения

- Каждый редактируемый параметр имеет состояние `motion[id] ∈ {true,false}`.
- По умолчанию выбран один параметр — тот, который является Y-осью 3D-сцены
  (`model.presentation.param`).
- Клик по оси переключает её.
- Кнопки `none` / `all` сбрасывают/включают все параметры.
- `Play` двигает время и только `motion[id] === true`.
- `Reset` возвращает значения по умолчанию и выбор по умолчанию.
- В эксперименте сохраняются `params`, `cursor`, `active`, `motion`.

### FR-2. Подпись 3D-графика

В сцене отображаются:
- тип сцены (`3D HOLOGRAM` / `3D SCENE`);
- контекст узла (например, `Rotterdam Grid · 110 kV hub`);
- название графика;
- что показывает поверхность;
- что анализируется;
- оси X/Y/Z с единицами;
- источник/провенанс.

Подпись не должна перекрывать центральную часть поверхности. На узких экранах
анализ сворачивается до трёх строк.

### FR-3. Импорт из Атласа

Узел Атласа может содержать:

```json
{
  "id": "nl-rotterdam-grid",
  "label": "Rotterdam Grid",
  "modelNode": "energy",
  "defaultModelId": "sim-energy-day",
  "modelIds": ["sim-energy-day", "sim-energy-storage", "sim-energy-mix"],
  "presentation": {
    "context": "Rotterdam Grid · 110 kV hub",
    "caption": "Сценарий узла ...",
    "analysis": "Узел анализируется ...",
    "source": "Atlas EH3 · Rotterdam Grid · ENTSO-E NL"
  }
}
```

Стенд получает это двумя путями:
1. `assets/atlas/atlas-data.js` уже загружен в стенд — прямое чтение по `treeNode`;
2. iframe-хост отправляет `u3ve:setPresentation` — для будущего Atlas API.

Приоритет:
1. `presentationOverride` из postMessage;
2. `node.presentation` из AtlasData;
3. `model.presentation`;
4. автоматическая подпись из `holoMeta`.

### FR-4. Выбор 3D-модели

- В шапке 3D-сцены есть select.
- Список: `node.modelIds`, иначе `U.Nodes.modelsFor(node.modelNode)`, иначе каталог.
- Переключение вызывает `selectModel(id, {keepNode:true})` и сохраняет `treeNode`.
- Если текущая модель не входит в список (например, импортированная data-модель),
  она добавляется в конец.

### FR-5. Настройка голограммы

Контролы:
- `grid frequency` — 8…96, влияет на `uScanDensity`;
- `grid opacity` — 0…1, влияет на `uGridOpacity`;
- `surface alpha` — 0.15…1, влияет на `uOpacity` и заливку.

`Holo3D.setStyle({gridDensity, gridOpacity, surfaceOpacity})` применяет значения
без пересборки геометрии.

### FR-6. Базис графиков

Единый реестр `U.ChartBasis`:

| type | назначение |
|---|---|
| line | временной ряд |
| stacked | композиция |
| radar | снимок по критериям |
| bar | текущие значения |
| scatter | связь двух выходов |
| heatmap | интенсивность выходов по времени |
| histogram | распределение выхода |
| area | заполненный временной ряд |

Модель объявляет `presentation.chartBasis`. Runtime-sim генерирует views из этого
набора. Renderer диспетчеризует по `type`; app не содержит списка «магических» типов.

### FR-7. Масштабируемость

- Новый тип графика добавляется в `chart-basis.js` и `charts.js`.
- Новая модель добавляется в каталог и получает `presentation`.
- Новый узел Атласа добавляет `modelIds` и `presentation`, не меняя код стенда.
- `u3ve-standalone.html` собирается из тех же исходников.

## 5. Контракты данных

### 5.1. ModelPresentation

```ts
type ModelPresentation = {
  title: string;
  caption: string;
  analysis: string;
  metric: string;          // id выходной переменной для Z
  param: string;           // id параметра для Y
  axes: {
    x: { label: string; unit: string; field: string };
    y: { label: string; unit: string; field: string };
    z: { label: string; unit: string; field: string };
  };
  chartBasis: string[];
  source?: string;
};
```

### 5.2. ResolvedPresentation

`U.Presentation.resolve({treeNode, nodeId, modelId, model, result, presentationOverride})`
возвращает:

```ts
{
  modelId, modelTitle, formulaText,
  context, title, caption, analysis, source, metric,
  axes: { x, y, z },
  basis: string[],
  models: Model[]
}
```

### 5.3. PostMessage

Хост → стенд:

```json
{ "type": "u3ve:setPresentation",
  "payload": { "treeNode": "...", "presentation": { ... }, "modelIds": ["..."] } }
```

Стенд → хост: `u3ve:state` содержит `presentation` и `holoStyle`.

### 5.4. HoloStyle

```ts
{ gridDensity: number; gridOpacity: number; surfaceOpacity: number }
```

## 6. Архитектура

```text
AtlasData (node, modelIds, presentation)
        │
        ▼
Presentation.resolve ──────────────┐
        │                          │
        ▼                          ▼
App state (motion, holoStyle)   Model selector
        │                          │
        ▼                          ▼
Runtime-sim (views, holoMeta)   ChartBasis
        │                          │
        ▼                          ▼
Holo3D (shader + geometry)      Charts / Canvas2D
```

Модули:

| файл | ответственность |
|---|---|
| `assets/atlas/atlas-data.js` | узлы, `modelIds`, `presentation` |
| `assets/presentation.js` | разрешение подписи и списка моделей |
| `assets/models/presentation.js` | презентационные метаданные моделей |
| `assets/engine/runtime-sim.js` | views, holoMeta, выбор output/param |
| `assets/render/holo3d.js` | WebGL-голограмма, `setStyle` |
| `assets/render/chart-basis.js` | реестр базиса графиков |
| `assets/render/charts.js` | SVG: line, bar, stacked, radar, heatmap, histogram, area |
| `assets/app.js` | состояние, UI, интеграция |

## 7. UX-макет

```text
┌ 3D HOLOGRAM · model selector ─────────────────────────────┐
│ ┌ caption ──────────────┐                ┌ readout ──────┐ │
│ │ 3D HOLOGRAM · node    │                │ t · values    │ │
│ │ Title                 │                └───────────────┘ │
│ │ caption + analysis    │                                  │
│ │ X · ... Y · ... Z ·.. │                                  │
│ │ source                │                                  │
│ └───────────────────────┘                                  │
│                    [3D surface]                             │
│ X · ...            Y · ...            Z · ...              │
└────────────────────────────────────────────────────────────┘
Analytical views · 8   [line][stacked][radar][bar][scatter][heatmap][histogram]
┌ line ────────────────┐ ┌ stacked ─────────────┐
│                      │ │                      │
└──────────────────────┘ └──────────────────────┘
```

## 8. Критерии приёмки

- [x] `Play` меняет только выбранные параметры; невыбранные значения не меняются.
- [x] `none`/`all` работают; выбор виден по подсветке осей.
- [x] Подпись показывает заголовок, caption, анализ, X/Y/Z, источник.
- [x] Подпись приходит из `treeNode` Атласа.
- [x] В селекторе 3D-модели видны модели узла; переключение меняет сцену.
- [x] `grid frequency`, `grid opacity`, `surface alpha` меняют голограмму без reload.
- [x] Под 3D не менее 7 графиков; heatmap и histogram рендерятся.
- [x] `node --check` и `node tools/smoke.js` проходят.
- [x] `u3ve-standalone.html` собирается и работает.
- [x] Нет `holo-debug`, `stage-diag`, `debugRed`, `flicker`, `glitch`.

## 9. Тест-план

### Unit / headless

```bash
node --check assets/app.js
node --check assets/presentation.js
node --check assets/render/holo3d.js
node tools/smoke.js
```

### Browser

1. Открыть `index.html#node=energy&model=sim-energy-day&treeNode=nl-rotterdam-grid`.
2. Убедиться: подпись `Rotterdam Grid · ...`, 3 оси, select из 3 моделей.
3. Нажать `none`, затем `Play` — параметры не меняются, время идёт.
4. Выбрать только `Облачность`, `Play` — меняется только облачность.
5. Переключить модель на `Накопитель и арбитраж` — меняются Z, Y, подпись.
6. Подвигать `grid frequency`, `grid opacity`, `surface alpha`.
7. Проверить heatmap и histogram в «Analytical views».
8. Открыть Atlas, «Мат. модели», убедиться, что iframe получает подпись узла.

## 10. Риски и ограничения

- **Данные:** доменные модели синтетические; ENTSO-E demo явно помечен DEMO.
- **Live ENTSO-E:** требует `ENTSOE_API_KEY` и proxy; без ключа только demo.
- **Производительность:** 3D-сцена пересобирается на каждом тике; при 121 шаге
  это допустимо, но для больших сеток нужен Web Worker.
- **Совместимость:** WebGL2/Three r160; при отсутствии WebGL приложение
  откатывается на 2D/3D canvas.
- **Atlas API:** текущий мост — `atlas-data.js` + postMessage; будущий API должен
  отдавать тот же `presentation` контракт.

## 11. Дальнейшее развитие

1. Вынести `Presentation` в npm-пакет / shared schema с JSON Schema.
2. Добавить `chartBasis` в экспорт сцены и в Atlas node dossier.
3. Добавить пользовательские композиции графиков (gallery builder).
4. Добавить worker-пересчёт поверхности и GPU-обновление вершин.
5. Добавить сравнение двух узлов Атласа на одном стенде.
