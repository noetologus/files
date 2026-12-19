# REPORT_V5 — универсальный продукт для встраивания

## 1. Задача

Сделать стенд адаптируемым под любой набор входных данных, моделей и задач,
максимально удобным для интеграции на сторонний сайт. Сохранить математическое
ядро и статическую архитектуру v4.

## 2. Что добавлено

### 2.1 Один конфиг вместо серии команд

Новое сообщение `u3ve:applyConfig` применяет за один шаг:

* `models` / `modelsMode` / `include` — каталог моделей;
* `nodes` / `defaultNode` — произвольные узлы;
* `brand` / `theme` — название, слоган, заголовок, CSS-переменные;
* `features` — какие секции и вкладки показывать;
* `start` — узел, модель, параметры, motion, surface axis, контекст, presentation.

Стенд получил мутабельные реестры:

* `U.Catalog.register()` / `U.Catalog.replace()`;
* `U.Nodes.replace()` / `U.Nodes.add()` / `U.Nodes.remove()`;
* `U.Nodes.modelsFor()` понимает явные списки моделей и `auto`.

### 2.2 Универсальные адаптеры данных

`assets/integration/u3ve-data.js`:

* `fromCSV(text, mapping)` — автоопределение разделителя, кавычки, decimal comma;
* `fromRows(rows, mapping)` — массив объектов или матрица;
* `fromSeries({x, series})` — series-объект или массив;
* `fromJSON(json, mapping)` — `rows[]`, `data[]`, `x+series`, `values`;
* `fromURL(url, mapping)` — CSV/JSON по HTTP(S) с CORS;
* `normalizeModel()` / `validateModel()` — проверка ModelSpec;
* категориальные `x` сохраняются в `data.xLabels` и показываются на оси X;
* числовые `x` дают `domain.x`, пригодный для 3D и chart-осей.

### 2.3 High-level SDK

`assets/integration/u3ve-universal.js`:

* `U3VE.Universal.mount(target, config, opts)` — смонтировать стенд;
* `U3VE.Universal.fromUrl(url, target, opts)` — конфиг по URL;
* `U3VE.Universal.apply(ctrl, config)` — переконфигурировать живой стенд;
* `U3VE.Universal.prepare(config)` — заранее собрать datasets в ModelSpec;
* `U3VE.Universal.auto()` — найти `[data-u3ve-config]` и смонтировать;
* `ctrl.whenReady` — promise готовности;
* controller-методы: `setModels`, `setRegistry`, `setFeatures`, `setTheme`,
  `setBrand`, `applyConfig`, `setStart`.

`assets/integration/u3ve-embed.js` — один файл, в котором собраны
`U3VE.Bridge`, `U3VE.Data` и `U3VE.Universal`. Хосту достаточно одного `<script>`.

### 2.4 Бренд, тема и фиче-флаги

* `brand`: `title`, `version`, `tagline`, `documentTitle`, `accent`, `accent2`.
* `theme`: любые CSS-переменные (`--bg`, `--panel`, `--cyan`, `--sans`, …).
* `features`: `catalog`, `simulation`, `experiments`, `import`, `header`,
  `footer`, `nodebar`, `tabs`, `actions`, `stageControls`, `indicators`, `plan`,
  `catalogSearch`, `tabs[]`, `defaultTab`, `startPlaying`.

Скрытие реализовано классами на `body` и CSS, без переписывания разметки.

### 2.5 Демо и документация

* `universal-demo.html` — хост «Northwind Lab»: два источника данных,
  три узла, смена сцен, светлая/тёмная тема, скрытие каталога, reload конфига.
* `UNIVERSAL.md` — схема конфига, адаптеры, ModelSpec, controller API,
  протокол, безопасность и ограничения.
* `universal.config.json` — пример декларативного конфига.
* `REPORT_V5.md` — этот отчёт.

## 3. Изменения в стенде

| Файл | Изменение |
|---|---|
| `assets/app.js` | `applyConfig`, `applyFeatures`, `applyTheme`, `applyBrand`, `applyStart`; новые сообщения; version 5.0 |
| `assets/models/catalog.js` | `U.Catalog.register/replace` |
| `assets/models/nodes.js` | `U.Nodes.replace/add/remove/normalize` |
| `assets/engine/runtime2.js` | `data` view передаёт `xLabels` |
| `assets/render/charts.js` | ось X использует категориальные подписи |
| `assets/style.css` | классы `hide-*` для фиче-флагов |
| `index.html` | версия 5.0, cache-bust `?v=81` |
| `tools/package.py` | пакет `u3ve-model-stand-v5` |
| `tools/build-embed.py` | сборка `u3ve-embed.js` |

## 4. Тесты

```
node tools/smoke.js          → SUMMARY ok 44 warn 0 fail 0 total 44
node tools/sim-check.js      → SIM CHECK PASSED · 6 sim models
node tools/universal-check.js→ UNIVERSAL CHECK PASSED · 12 checks
python3 tools/e2e.py         → E2E PASSED: catalog, targets, surface axis,
                               baseline, bridge and universal config
```

`universal-check.js` покрывает:

* CSV с числами, категориями и decimal comma;
* rows-объекты, series-объект, JSON-формы;
* `normalizeModel` / `validateModel`;
* `fromURL` с mock fetch;
* `Universal.prepare` с models + datasets + nodes.

E2E дополнительно проверяет `universal-demo.html`:

* кастомные модели `sales-monthly`, `ops-load`;
* кастомные узлы `sales`, `ops`, `math`;
* бренд `NORTHWIND LAB`, accent `#7ef0b0`;
* категориальные подписи `Jan`, `Feb`;
* скрытые Experiments и Compose;
* переключение Sales → Ops → Math;
* светлую тему;
* скрытие каталога;
* reload конфига.

## 5. Обратная совместимость

* `u3ve:ready`, `u3ve:state`, `u3ve:setNode`, `u3ve:setModel`, `u3ve:setParams`,
  `u3ve:setMotion`, `u3ve:setSurfaceParam` сохранены.
* `<u3ve-stand>` и `U3VE.Bridge` работают как раньше.
* Встроенные 44 модели и 4 узла остаются по умолчанию.
* `?embed=1`, `?catalog=1`, hash-routing не изменены.
* `version` и `schemaVersion` подняты до `5.0`; v4-хосты, которые проверяли
  строку версии, должны обновиться.

## 6. Безопасность

* Origin allowlist: `?origin=` + `targetOrigin` в bridge.
* `U3VE.Universal` не исполняет произвольный JS из конфига.
* `source.url` требует CORS; секреты в конфиг не передаются.
* HTML бренда экранируется; тема пишет только CSS-переменные.
* Рекомендуется держать `u3ve-standalone.html` и `u3ve-embed.js` на своём origin.

## 7. Ограничения

* Нет серверного хранения, авторизации, совместной работы и streaming.
* `data`-модель — line view + 3D-surface по series; сложная аналитика
  выполняется соответствующими семействами (regression, ODE, optimization, …).
* Очень большие данные нужно прореживать на хосте.
* Кастомные модели должны быть валидными ModelSpec; произвольный JS в формулах
  не исполняется.

## 8. Следующие шаги

1. Dataset streaming / periodic refresh для живых дашбордов.
2. Схема конфига в JSON Schema и валидатор в CI.
3. Пресеты `dashboard`, `lab`, `report` как готовые наборы feature flags.
4. Web Component с shadow DOM без iframe для deeply branded встраивания.
5. Серверный экспорт PDF/PNG из текущего состояния.
