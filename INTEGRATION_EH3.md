# ТЗ на внедрение U3VE v6 на `energyholland3.progs.store`

Документ описывает, как разместить стенд на хосте Energy Holland 3, как
встроить его в страницы, как передать данные, узлы Atlas, язык, базис и
управление симуляцией. Все примеры рассчитаны на статический хостинг без
бэкенда; единственный необязательный серверный компонент — прокси ENTSO-E.

## 1. Целевая схема

Рекомендуемый вариант:

```
https://energyholland3.progs.store/u3ve/
  index.html
  u3ve-standalone.html
  assets/...
  universal.config.json
```

Встраивание на страницы хоста:

```
https://energyholland3.progs.store/energy/        → iframe / <u3ve-stand>
https://energyholland3.progs.store/energy/storage → deep link на sim-energy-storage
https://energyholland3.progs.store/atlas/         → atlas.html или Atlas-вкладка стенда
```

Альтернатива: отдельный поддомен `stand.energyholland3.progs.store`. Тогда
`origin` в bridge и CSP `frame-ancestors` должны указывать на основной домен.

## 2. Состав поставки

| Файл/папка | Обязателен | Назначение |
|---|---|---|
| `index.html` | да | полноценный стенд |
| `u3ve-standalone.html` | рекомендуется | однофайловая сборка для iframe |
| `assets/` | да | JS/CSS/шрифты/Three.js |
| `assets/integration/u3ve-embed.js` | для SDK | bridge + data + universal одним файлом |
| `universal.config.json` | для universal | пример конфигурации |
| `atlas.html` | опционально | отдельное Atlas-дерево |
| `server/entsoe-proxy.py` | опционально | прокси ENTSO-E |
| `integration-demo.html` | демо | mock-хост |
| `universal-demo.html` | демо | universal host |

Не публикуйте `source-docs/`, `legacy/`, `tools/`, `*.zip` в web-root, если
они не нужны публично.

## 3. Вариант A — iframe без SDK

Самый простой и самый изолированный:

```html
<iframe
  src="https://energyholland3.progs.store/u3ve/u3ve-standalone.html?embed=1&node=energy&model=sim-energy-day&locale=nl"
  title="U3VE — Energy Holland 3"
  style="width:100%;height:820px;border:0"
  loading="lazy"
  allow="fullscreen"
></iframe>
```

Параметры:

| Параметр | Значение |
|---|---|
| `embed=1` | скрыть левый каталог |
| `catalog=1` | показать каталог даже в embed |
| `node` | `energy`, `mobility`, `heat`, `lab` |
| `model` | id модели, например `sim-energy-day` |
| `treeNode` | id Atlas-узла |
| `context` | подпись контекста |
| `locale` | `en`, `ru`, `nl` |
| `params` | JSON с параметрами |

`allow="fullscreen"` нужен, если хост хочет разворачивать iframe средствами
браузера. Внутренний фокус стенда работает и без этого разрешения.

## 4. Вариант B — SDK и universal config

```html
<script src="https://energyholland3.progs.store/u3ve/assets/integration/u3ve-embed.js"></script>
<div id="u3ve" style="height:820px"></div>
<script>
U3VE.Universal.mount("#u3ve", {
  stand: "https://energyholland3.progs.store/u3ve/u3ve-standalone.html",
  origin: location.origin,
  locale: "nl",
  brand: {
    title: "ENERGY HOLLAND 3",
    version: "MODEL",
    tagline: "Energy system explorer",
    documentTitle: "Energy Holland 3 — model"
  },
  theme: { cyan: "#5ef2ff", amber: "#ffb15c" },
  features: {
    catalog: true,
    simulation: true,
    experiments: false,
    import: false,
    tabs: ["analysis", "plan", "validation", "atlas"]
  },
  start: {
    node: "energy",
    model: "sim-energy-day",
    context: "Energy Holland 3 · day-ahead",
    basis: { x: "time", y: "param:cloud", z: "out:gas" },
    grid: { nx: 33, ny: 11, chart: 121 }
  },
  datasets: [/* см. раздел 6 */],
  nodes: [/* см. раздел 6 */]
});
</script>
```

`mount()` сразу возвращает controller; готовность:

```js
const ctrl = await U3VE.Universal.mount("#u3ve", config);
await ctrl.whenReady;
```

Если конфигурация лежит отдельным файлом:

```js
U3VE.Universal.fromUrl("/u3ve/universal.config.json", "#u3ve", { origin: location.origin });
```

## 5. Вариант C — custom element

```html
<script src="/u3ve/assets/integration/u3ve-embed.js"></script>
<u3ve-stand
  src="/u3ve/u3ve-standalone.html"
  node="energy"
  model="sim-energy-day"
  locale="nl"
  height="760px"
  catalog="1"
></u3ve-stand>
```

Элемент поднимает `u3ve-ready`, `u3ve-state`, `u3ve-ack`, `u3ve-error`.
Методы: `setNode`, `setModel`, `setParams`, `setParam`, `setMotion`,
`setSurfaceParam`, `setLocale`, `setBasis`, `setGrid`, `setFocus`, `setUi`,
`setAtlasNode`, `ingest`, `play`, `pause`, `reset`, `requestState`.

`ingest(text, { name, title, create })` отправляет произвольный текст/файл в
`U3VE.Ingest`. Если `create !== false`, стенд добавляет найденные модели в
каталог и выбирает первую; ответ приходит событием `u3ve:ingested` с
`candidates`, `confidence` и `diagnostics`. Это позволяет хосту дать
пользователю загрузку LaTeX/MathML/CSV/Modelica/SBML/DOCX без собственного
парсера.

## 6. Данные и узлы

### 6.1. CSV/JSON по URL

```json
{
  "datasets": [{
    "id": "eh3-day-ahead",
    "title": "Day-ahead load",
    "node": "energy",
    "source": { "type": "url", "url": "https://energyholland3.progs.store/api/day-ahead.csv" },
    "mapping": {
      "x": "hour",
      "series": ["load", "wind", "solar"],
      "labels": { "load": "Load", "wind": "Wind", "solar": "Solar" },
      "xLabel": "hour",
      "yLabel": "MW"
    }
  }]
}
```

Требования к endpoint:

* `Access-Control-Allow-Origin: https://energyholland3.progs.store`;
* `Content-Type: text/csv` или `application/json`;
* без авторизации в URL; токены не передавайте в query string;
* для больших рядов — `Cache-Control: public, max-age=300`.

### 6.2. Atlas-узел

```json
{
  "nodes": [{
    "id": "eh3-zeeland",
    "title": "Zeeland Hydrogen",
    "short": "Zeeland H₂",
    "accent": "#5ef2ff",
    "subtitle": "Hydrogen hub",
    "models": ["sim-energy-day"],
    "defaultModel": "sim-energy-day"
  }],
  "start": { "node": "eh3-zeeland", "treeNode": "nl-zeeland-hydrogen" }
}
```

Если у узла нет собственной модели, стенд использует fallback базовой модели
(`energy`) и показывает статус `partial` в Atlas-вкладке. Это лучше, чем
пустой экран, но для продакшена задайте `defaultModel`.

### 6.3. ENTSO-E

1. Разверните `server/entsoe-proxy.py` рядом с сайтом или на отдельном
   внутреннем хосте.
2. Задайте `ENTSOE_API_KEY` в окружении прокси.
3. Укажите в конфигурации `source.url` на прокси, а не на ENTSO-E напрямую.
4. Демо-данные всегда помечайте `DEMO`; не выдавайте фикстуру за факт.

## 7. Язык

Приоритет:

1. `?locale=` / `#locale=`;
2. `U3VE_CONFIG.locale`;
3. `config.locale`;
4. `localStorage["u3ve.locale"]`;
5. `en`.

Переключение на лету:

```js
ctrl.setLocale("nl");
```

Событие:

```js
ctrl.on("u3ve:state", (s) => console.log(s.locale));
```

Переводы покрывают интерфейс. Названия моделей, узлов и сгенерированные
тексты анализа остаются на языке данных (обычно EN). Если нужен полный
перевод контента, передавайте локализованные `title`/`description` в
`models`/`nodes` или добавьте ключи в `assets/i18n.js`.

## 8. Полноэкранный режим

Внутри стенда:

* кнопка `⛶` в заголовке сцены;
* клавиша `F`;
* `Escape` — выход;
* `ctrl.setFocus(true)` / `u3ve:setFocus { on: true }`.

Хост может дополнительно развернуть iframe:

```js
document.querySelector("#u3ve iframe").requestFullscreen();
```

Не пытайтесь одновременно использовать `requestFullscreen()` и
`body.stage-focus` без необходимости: это два независимых механизма.

## 9. Протокол postMessage

Стенд принимает сообщения вида `{ type, payload }`:

| Тип | Payload | Действие |
|---|---|---|
| `u3ve:setNode` | `{ node }` | выбрать базовый узел |
| `u3ve:setAtlasNode` | `{ id }` | выбрать Atlas-узел |
| `u3ve:setModel` | `{ model }` | загрузить модель |
| `u3ve:setParams` | `{ params }` | заменить параметры |
| `u3ve:setParam` | `{ id, value }` | изменить один параметр |
| `u3ve:setMotion` | `{ motion }` | цели симуляции |
| `u3ve:setSurfaceParam` | `{ id }` | alias для оси Y |
| `u3ve:setBasis` | `{ basis: {x,y,z} }` | базис 3D |
| `u3ve:setGrid` | `{ grid: {nx,ny,chart} }` | разрешение |
| `u3ve:setLocale` | `{ locale }` | язык |
| `u3ve:setFocus` | `{ on }` | фокус |
| `u3ve:setUi` | `{ ui }` | свернуть/поднять карточки |
| `u3ve:setStart` | `{ node, model, ... }` | стартовое состояние |
| `u3ve:ingest` | `{ text, name, title, create }` | разобрать произвольный текст/файл через `U3VE.Ingest` |
| `u3ve:applyConfig` | config | применить universal config |
| `u3ve:play` / `pause` / `reset` | `{}` | симуляция |
| `u3ve:requestState` | `{}` | запросить состояние |

Стенд отправляет `u3ve:ready`, `u3ve:state`, `u3ve:ack`, `u3ve:error`,
`u3ve:ingested`.
Проверяйте `event.origin` на стороне хоста и `targetOrigin` на стороне
стенда; не используйте `*` в продакшене.

## 10. CSP и заголовки

Для `index.html` с внешними скриптами:

```http
Content-Security-Policy:
  default-src 'self';
  script-src 'self';
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:;
  connect-src 'self' https://energyholland3.progs.store;
  frame-ancestors https://energyholland3.progs.store;
  base-uri 'none';
  form-action 'self';
```

Для `u3ve-standalone.html` скрипты и стили встроены, поэтому:

```http
Content-Security-Policy:
  default-src 'self';
  script-src 'unsafe-inline';
  style-src 'unsafe-inline';
  img-src 'self' data: blob:;
  connect-src 'self';
  frame-ancestors https://energyholland3.progs.store;
```

`unsafe-inline` для standalone — вынужденная мера из-за однофайловой сборки.
Если политика запрещает inline, используйте `index.html` + внешние `assets/`
и строгий `script-src 'self'`.

Кэширование:

```http
# HTML
Cache-Control: no-cache
# assets с версией
Cache-Control: public, max-age=31536000, immutable
```

После обновления меняйте `?v=` у скриптов или имя файла. В v6 используется
`?v=82`; для продакшена лучше content hash.

## 11. Домены и безопасность

* `frame-ancestors` — только `https://energyholland3.progs.store`.
* `connect-src` — только собственный API и прокси ENTSO-E.
* Не публикуйте `.env`, `ENTSOE_API_KEY`, `source-docs/`.
* Не принимайте `postMessage` с `event.origin === "*"`.
* Для custom element и SDK передавайте `origin: location.origin` и
  `targetOrigin`.
* Все данные, приходящие из URL, считаются недоверенными; стенд не выполняет
  `eval`, но проверяйте размер и типы на стороне API.

## 12. План внедрения

### Этап 1. Staging

1. Создайте `/u3ve/` на staging.
2. Загрузите `u3ve-standalone.html`, `index.html`, `assets/`.
3. Проверьте `?embed=1&node=energy&model=sim-energy-day&locale=nl`.
4. Проверьте фокус, базис, Atlas-селектор, RU/NL.
5. Прогоните `bash tools/gates.sh --fast` на копии.

### Этап 2. Данные

1. Подключите CSV/JSON endpoint с CORS.
2. Проверьте `U3VE.Universal.fromUrl()`.
3. Для ENTSO-E разверните прокси и проверьте provenance.
4. Убедитесь, что demo-данные помечены `DEMO`.

### Этап 3. Встраивание

1. Выберите iframe или SDK.
2. Передайте `origin`, `locale`, `start`, `nodes`.
3. Проверьте `u3ve:ready` и `u3ve:state`.
4. Настройте CSP и кэш.
5. Проверьте на мобильном 390×844 и десктопе 1440×960.

### Этап 4. Продакшен

1. Переключите DNS/путь.
2. Прогрейте кэш.
3. Включите мониторинг ошибок JS.
4. Оставьте предыдущую версию для отката.

## 13. Приёмка на хосте

- [ ] `u3ve-standalone.html` открывается без 404.
- [ ] `?embed=1` скрывает каталог; `catalog=1` возвращает.
- [ ] `locale=nl` переводит topbar и табы.
- [ ] Фокус разворачивает 3D, панель симуляции видна.
- [ ] Базис X/Y/Z меняет оси и подписи.
- [ ] Atlas-селектор содержит ≥ 45 узлов.
- [ ] Узел без модели показывает fallback, а не пустой экран.
- [ ] `u3ve:state` содержит `basis`, `grid`, `locale`, `atlasNode`.
- [ ] Нет ошибок JS в консоли.
- [ ] CSP не блокирует скрипты/стили/данные.
- [ ] Мобильная ширина 390 px не ломает сетку.

## 14. Откат

1. Верните предыдущий `u3ve-standalone.html` и `assets/`.
2. Сбросьте `?v=` или CDN-кэш.
3. Если проблема в конфиге, откатите `universal.config.json`; сам стенд
   останется работоспособным с deep link.
4. Сохраните `u3ve-model-stand-v6.zip` и предыдущий архив рядом.

## 15. Контакты и артефакты

* `REPORT_V6.md` — что изменено и результаты тестов.
* `TZ_V6.md` — требования и приёмка.
* `ANALYSIS_V6.md` — анализ файлов.
* `UI_AUDIT_V6.md` — клики по контролам.
* `LINT_GATES_V6.md` — линтер и гейты.
