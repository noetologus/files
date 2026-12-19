# U3VE Universal v6 — адаптация под любой набор данных и моделей

`U3VE.Universal` — верхний слой над стендом. Он позволяет одной конфигурацией:

* заменить или дополнить каталог моделей;
* создать произвольные узлы (`sales`, `ops`, `risk`, `equipment`, …);
* загрузить данные из CSV, JSON, массива строк, series-объекта или URL;
* задать бренд, тему, заголовок вкладки и стартовый экран;
* скрыть ненужные секции: каталог, симуляцию, эксперименты, импорт, футер, табы;
* управлять стендом из хоста через controller API.

Стенд остаётся статическим: никакого бэкенда, сборки и обязательных зависимостей.
Конфигурация передаётся в iframe сообщением `u3ve:applyConfig`.

## 1. Быстрый старт

Подключите один файл:

```html
<script src="assets/integration/u3ve-embed.js"></script>
<div id="u3ve" style="height:820px"></div>
```

И смонтируйте стенд:

```html
<script>
U3VE.Universal.mount("#u3ve", {
  stand: "u3ve-standalone.html",
  brand: { title: "ACME", version: "LAB", tagline: "Any data, any model" },
  features: { experiments: false, import: false, footer: false },
  datasets: [{
    id: "sales", title: "Sales", node: "sales",
    source: { type: "csv", text: "month,revenue\nJan,42\nFeb,48\nMar,55" },
    mapping: { x: "month", series: ["revenue"] }
  }],
  nodes: [{
    id: "sales", title: "Sales", short: "Sales",
    models: ["sales"], defaultModel: "sales"
  }],
  start: { node: "sales", model: "sales" }
});
</script>
```

`mount()` возвращает controller сразу. Готовность стенда:

```js
const ctrl = await U3VE.Universal.mount("#u3ve", config);
await ctrl.whenReady;
```

Рабочий пример: `universal-demo.html`. Он показывает два источника данных,
три узла, смену сцен, светлую/тёмную тему, скрытие каталога и перезагрузку конфига.

## 2. Схема конфигурации

| Поле | Тип | Назначение |
|---|---|---|
| `stand` | string | путь к `u3ve-standalone.html` или `index.html` |
| `origin` | string | origin хоста для allowlist; обычно `location.origin` |
| `brand` | object | `title`, `version`, `tagline`, `documentTitle`, `accent`, `accent2` |
| `theme` | object | CSS-переменные: `bg`, `panel`, `ink`, `muted`, `cyan`, `amber`, … |
| `locale` | `"en"` \| `"ru"` \| `"nl"` | язык интерфейса; можно переопределить через `?locale=` |
| `features` | object | какие секции показывать; список табов и стартовый таб |
| `models` | ModelSpec[] | дополнительные или заменяющие модели |
| `modelsMode` | `"merge"` \| `"replace"` | дополнить каталог или заменить его |
| `include` | string[] | при `replace` — какие встроенные модели оставить |
| `datasets` | Dataset[] | данные, которые SDK превращает в `data`-модели |
| `nodes` | Node[] | произвольные узлы каталога |
| `defaultNode` | string | узел по умолчанию, если нет `start` |
| `start` | object | стартовый узел, модель, параметры, motion, `basis`, `grid`, контекст |
| `start.basis` | `{x,y,z}` | базис 3D; для sim — `time`/`param:id`/`out:id` |
| `start.grid` | `{nx,ny,chart}` | разрешение поверхности и графиков |

### `features`

| Флаг | По умолчанию | Что делает |
|---|---|---|
| `catalog` | `true` | левый каталог и rail |
| `simulation` | `true` | карточка SIMULATION |
| `experiments` | `true` | вкладка Experiments и Save experiment |
| `import` | `true` | кнопка Compose model |
| `header` | `true` | верхняя панель |
| `footer` | `true` | нижний футер |
| `nodebar` | `true` | переключатель узлов |
| `tabs` | `true` | весь блок вкладок |
| `actions` | `true` | Save / Export / Reset |
| `stageControls` | `true` | surface / wire / auto / reset |
| `indicators` | `true` | карточка INDICATORS |
| `plan` | `true` | карточка PLAN |
| `catalogSearch` | `true` | поиск и фильтры каталога |
| `tabs` (array) | — | какие вкладки оставить; поддерживается `atlas` |
| `defaultTab` | `analysis` | стартовая вкладка |
| `startPlaying` | `false` | запускать симуляцию сразу |

`features: { experiments: false, import: false }` — обычный режим для встраивания
в чужой сайт: остаётся только то, что нужно задаче.

## 3. Данные

`U3VE.Data` доступен отдельно, если данные нужно подготовить заранее:

```js
const model = U3VE.Data.fromCSV(csvText, {
  id: "sales", title: "Sales",
  x: "month", series: ["revenue", "cost"],
  labels: { revenue: "Revenue", cost: "Cost" },
  xLabel: "month", yLabel: "k€",
  node: "sales"
});
```

### Источники `datasets`

```js
{
  id: "sales",
  title: "Sales",
  node: "sales",
  description: "Host-supplied data",
  source: { type: "csv", text: "month,revenue\nJan,42\nFeb,48" },
  mapping: {
    x: "month",
    series: ["revenue"],
    labels: { revenue: "Revenue" },
    xLabel: "month",
    yLabel: "k€"
  }
}
```

Поддерживаются:

| `source.type` | Поле | Пример |
|---|---|---|
| `csv` | `text` / `csv` | строка CSV с заголовком |
| `rows` | `rows` | `[{ month: "Jan", revenue: 42 }, …]` |
| `json` | `json` | `{ x: [...], series: [...] }` или `rows[]` |
| `url` | `url` | CSV или JSON по HTTP(S) |
| `series` | `series` / `values` / `x` | `{ x: [...], series: [...] }` |

### Правила

* Первая колонка — `x` по умолчанию; `mapping.x` задаёт другую.
* `mapping.series` — список колонок; по умолчанию все колонки кроме `x`.
* Числовые `x` сохраняются как числа.
* Категориальные `x` (`Jan`, `Feb`, …) отображаются по индексу, а исходные
  подписи сохраняются в `data.xLabels` и показываются на оси X.
* Разделитель CSV определяется автоматически (`, ; \t |`); для `;` поддержана
  десятичная запятая (`1,5`).
* Пропуски становятся `NaN` и не рисуются.
* `U3VE.Data.fromURL()` использует `fetch`; нужен CORS на стороне источника.

### JSON-формы

```json
[{"x": 1, "y": 2}, {"x": 2, "y": 4}]
```

```json
{"x": [1, 2, 3], "series": [{"label": "y", "data": [1, 4, 9]}]}
```

```json
{"columns": ["x", "y"], "rows": [[1, 2], [2, 4]]}
```

## 4. Модели

Любая модель — это обычный ModelSpec стенда. Для данных SDK создаёт его сам.
Для формул, ODE, матриц, графов и других семейств можно передать ModelSpec напрямую:

```js
models: [{
  id: "profit",
  family: "explicit",
  title: "Profit surface",
  formulaText: "z = price*qty - fixed - unit*qty",
  exprs: { z: "price*qty - fixed - unit*qty" },
  domain: { x: [-1, 1], y: [-1, 1] },
  params: {
    price: { value: 10, min: 1, max: 30, step: 0.5, label: "Price" },
    qty:   { value: 5,  min: 0, max: 20, step: 0.5, label: "Quantity" },
    fixed: { value: 20, min: 0, max: 100, step: 1, label: "Fixed cost" },
    unit:  { value: 2,  min: 0, max: 10, step: 0.1, label: "Unit cost" }
  },
  nodes: ["finance"]
}]
```

Встроенные модели можно оставить при замене каталога:

```js
modelsMode: "replace",
include: ["explicit-wave", "ode-lorenz"]
```

`U3VE.Data.normalizeModel()` и `U3VE.Data.validateModel()` проверяют структуру
до отправки в стенд.

### Частичные ModelSpec

С v6 стенд сам нормализует неполные описания. Обязателен только `id`:

```js
models: [
  { id: "wave", formula: "sin(x)*cos(y)" },
  { id: "line", data: [{x: 1, y: 2}, {x: 2, y: 4}] },
  { id: "sim", sim: true, exprs: { y: "sin(t)", z: "cos(t)" } },
  { id: "fit", params: [{ id: "a", min: 0, max: 2, value: 1 }], exprs: { z: "a*x+y" } }
]
```

Правила: `formula` → `exprs.z` (или `f`/`F` для optimization/implicit);
массив `params` → объект; массив `data` → `{x, series}`; `sim: true` →
`{steps, series}` и базовые `stacked`/`radar`. Полный список — в `TZ_V6.md`.

## 5. Узлы

Узел — произвольная категория каталога:

```js
nodes: [
  { id: "sales", title: "Sales", short: "Sales", accent: "#7ef0b0",
    subtitle: "Revenue and cost", models: ["sales"], defaultModel: "sales" },
  { id: "ops", title: "Operations", short: "Ops", accent: "#ffcf6b",
    subtitle: "Load and capacity", models: ["ops"], defaultModel: "ops" }
]
```

`models: null` или `models: "auto"` — узел показывает все модели без явной привязки.
Модель можно привязать и со своей стороны: `node: "sales"` или `nodes: ["sales"]`.

## 6. Бренд и тема

```js
brand: {
  title: "ACME", version: "LAB",
  tagline: "Operations intelligence",
  documentTitle: "ACME Lab",
  accent: "#7ef0b0", accent2: "#ffcf6b"
},
theme: {
  bg: "#050b10", panel: "rgba(9,18,26,.82)",
  ink: "#e8f7ef", muted: "#87a99a",
  cyan: "#7ef0b0", amber: "#ffcf6b",
  sans: "Inter, system-ui, sans-serif",
  mono: "'JetBrains Mono', monospace"
}
```

`theme` пишет CSS-переменные в `:root` iframe. Можно передать любое имя:
`{ "--brand-glow": "0 0 24px #7ef0b0" }`.

## 7. Стартовое состояние

```js
start: {
  node: "sales",
  model: "sales",
  params: { price: 12 },
  motion: { qty: true, price: false },
  surfaceParam: "qty",
  context: "ACME · sales",
  presentation: { caption: "Revenue by month", source: "ACME" },
  playing: false
}
```

`motion` — какие параметры двигаются во время Play. `surfaceParam` — ось Y
3D-поверхности. Это разные вещи; для `data`-моделей 3D-поверхность строится
по series, а motion обычно не нужен.

## 8. Controller API

```js
const ctrl = await U3VE.Universal.mount("#u3ve", config);
await ctrl.whenReady;

ctrl.setNode("ops");
ctrl.setModel("ops-load");
ctrl.setStart({ node: "sales", model: "sales" });
ctrl.setParams({ price: 12 });
ctrl.setParam("price", 14);
ctrl.setMotion({ qty: true });
ctrl.setSurfaceParam("qty");
ctrl.setFeatures({ catalog: false, experiments: false });
ctrl.setTheme({ cyan: "#ff6b9d" });
ctrl.setBrand({ title: "NEW", tagline: "Rebranded live" });
ctrl.applyConfig(nextConfig);
ctrl.play();
ctrl.pause();
ctrl.reset();
ctrl.requestState();
ctrl.destroy();
```

События:

```js
ctrl.on("u3ve:state", state => { … });
ctrl.on("u3ve:ack", ack => { … });
ctrl.on("u3ve:ingested", result => { … });
ctrl.on("u3ve:error", err => { … });
```

## 9. `<u3ve-stand>`

```html
<u3ve-stand
  src="u3ve-standalone.html"
  node="sales"
  model="sales"
  height="700px"
  catalog="1">
</u3ve-stand>
```

Элемент поднимает iframe, ждёт `u3ve:ready`, отправляет `node`/`model`/`params`
и пробрасывает события `u3ve-ready`, `u3ve-state`, `u3ve-ack`,
`u3ve-ingested`, `u3ve-error`. Атрибут
`locale` задаёт язык. Методы v6: `setLocale`, `setBasis`, `setGrid`,
`setFocus`, `setUi`, `setAtlasNode`. Метод v7 `ingest(text, opts)` передаёт
произвольный текст/файл в `U3VE.Ingest`; ответ — событие `u3ve:ingested`.

## 10. Протокол postMessage

| Сообщение | Payload |
|---|---|
| `u3ve:applyConfig` | весь конфиг |
| `u3ve:setModels` | `{ models, mode, include }` |
| `u3ve:setRegistry` | `{ nodes, defaultNode }` |
| `u3ve:setFeatures` | объект features |
| `u3ve:setTheme` | объект theme |
| `u3ve:setBrand` | объект brand |
| `u3ve:setStart` | объект start |
| `u3ve:setNode` | `{ node }` |
| `u3ve:setModel` | `{ model }` |
| `u3ve:ingest` | `{ text, name, title, create }` |
| `u3ve:setParams` | `{ params }` |
| `u3ve:setParam` | `{ id, value }` |
| `u3ve:setMotion` | `{ motion }` |
| `u3ve:setSurfaceParam` | `{ id }` |
| `u3ve:setBasis` | `{ basis: {x,y,z} }` |
| `u3ve:setGrid` | `{ grid: {nx,ny,chart} }` |
| `u3ve:setLocale` | `{ locale }` |
| `u3ve:setFocus` | `{ on }` |
| `u3ve:setUi` | `{ ui }` |
| `u3ve:setAtlasNode` | `{ id }` |
| `u3ve:setContext` | `{ context, treeNode }` |
| `u3ve:setPresentation` | `{ presentation }` |
| `u3ve:play` / `u3ve:pause` / `u3ve:reset` | `{}` |
| `u3ve:requestState` | `{}` |

Стенд отвечает `u3ve:ready`, `u3ve:state`, `u3ve:ack`, `u3ve:error`,
`u3ve:ingested`.

## 11. Безопасность и CORS

* Передавайте `origin: location.origin` — стенд принимает команды только с этого origin.
* `targetOrigin` в bridge ограничивает ответы.
* Для `source.url` нужен CORS; если его нет, загрузите данные на хосте и передайте
  `source.type: "csv"` / `"json"` / `"rows"`.
* Не передавайте в конфиг секреты: он живёт в браузере и в postMessage.
* Для продакшена держите `u3ve-standalone.html` и `u3ve-embed.js` на своём origin.

## 12. Ограничения

* Это визуализатор и эксперимент-стенд, не BI-платформа: нет серверного хранения,
  авторизации, совместной работы и streaming-обновлений.
* `data`-модель строит line view и 3D-surface по series; для сложной аналитики
  (регрессия, ODE, оптимизация) используйте соответствующее семейство.
* Произвольные модели должны быть валидными ModelSpec; произвольный JS-код в
  формулах не исполняется. Для «грязного» текста используйте `U3VE.Ingest`
  (LaTeX, MathML, CSV, Modelica, SBML, DOCX, …); он возвращает кандидатов,
  confidence и диагностику, а не гарантирует единственно верную модель.
* Для очень больших данных (сотни тысяч точек) нужен прореживание на хосте.

## 13. Проверки

```bash
node tools/lint.js
node tools/universal-check.js
node tools/modular-check.js
node tools/ingest-check.js
python3 tools/e2e.py
python3 tools/ui-audit.py
# всё сразу:
bash tools/gates.sh
```

`universal-check.js` проверяет CSV/JSON/rows/series/URL, decimal comma,
категориальные подписи, нормализацию и `prepare()`. `e2e.py` проверяет
`universal-demo.html`: кастомные данные, узлы, бренд, тему, скрытые фичи,
переключение сцен и перезагрузку конфига.
