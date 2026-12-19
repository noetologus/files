# ТЗ DATA v10 — онтология данных, загрузка, ENTSO-E и реальные оси

Версия: **10.0**  
Статус: реализовано в `u3ve-model-stand-v10`  
Область: стенд U3VE, Atlas, host SDK, ENTSO-E, потоки наблюдений.

---

## 0. Задача

Стенд должен быть **всеядным по данным**: принимать таблицы, JSON, NDJSON,
Data Package, ENTSO-E XML, URL, SSE, WebSocket, polling и host-адаптеры
(MQTT/OPC UA/SensorThings), приводить их к одному каноническому виду, честно
показывать происхождение и качество, строить оси по **реальным** значениям, а не
по синтетическому сценарию.

Требования пользователя:

1. Загрузка датасетов через UI.
2. Подключение ENTSO-E на Atlas к ключевым данным.
3. Масштабирование осей по реальным потокам.
4. Максимальная универсальность/«всеядность» данных.
5. Глубокая онтология предметной области.

---

## 1. Что было и что изменено

| Слой | До v10 | В v10 |
|---|---|---|
| Данные | `U3VE.Data` — CSV/JSON/rows/series → `ModelSpec` | `U3VE.Ontology` + `U3VE.DataCore` + `U3VE.Data` facade |
| Форматы | CSV, JSON, rows, series, URL | + TSV, NDJSON, Data Package, CSVW, canonical dataset, ENTSO-E XML |
| Единицы | почти не было | размерности, QUDT/UCUM-подобные конверсии, unit inference из заголовков |
| Время | индекс/число | time axis с ISO/epoch/локальными форматами, resolution, UTC |
| Качество | нет | missing, gaps, duplicates, outliers, monotonic, mixed units, score 0–100 |
| Потоки | нет | SSE, WebSocket, polling, MQTT через адаптер, ring buffer, stale/reconnect |
| Оси | `{min:0,max:24}` и авто по данным | auto/robust/zero/fixed/stream, per-unit views, time ticks, merge observed |
| ENTSO-E | demo + один ряд | canonical dataset, несколько рядов, quality, больше зон и датасетов |
| Atlas | demo/live без upload | upload CSV/JSON/NDJSON, canonical quality, snapshot label |
| Интеграция | bridge без данных | `loadDataset`, `bindDataset`, `updateDataset`, `connectStream`, `setAxisDomain` |
| Демо | нет | `data-demo.html` — host-side live stream и реальные оси |

---

## 2. Онтология

### 2.1 Принцип

Онтология не должна требовать RDF-хранилища и reasoner в браузере. Принят
практичный **JSON-first** канонический конверт, совместимый по смыслу с
SOSA/SSN, schema.org/Dataset, DCAT, CSVW, Frictionless, QUDT/UCUM и PROV-O.
Экспорт в Data Package/CSV/JSON есть; JSON-LD-контекст зарезервирован.

Ключевая идея: **не файл и не API являются единицей интеграции, а наблюдение
(observation) в контексте ряда, единицы, времени и происхождения.**

### 2.2 Сущности

| Сущность | Смысл | Обязательные поля |
|---|---|---|
| `Dataset` | именованный набор рядов и метаданных | `schema`, `id`, `title`, `series` |
| `Series` | именованный временной/числовой ряд | `id`, `label`, `unit`, `points` |
| `Observation` | точка `(x, value)` с качеством | `x`, `v` |
| `Variable` | измеряемая величина | `name`, `quantityKind`, `unit` |
| `Unit` | единица с размерностью и коэффициентом | `id`, `dimension`, `factor`, `base` |
| `TimeAxis` | ось времени/чисел/индекса | `kind`, `field`, `start`, `end` |
| `Provenance` | откуда и как получены данные | `provider`, `mode`, `fetchedAt` |
| `Quality` | доверие к данным | `score`, `missing`, `gaps`, `issues` |
| `Stream` | живой источник и его состояние | `transport`, `state`, `lastAt` |
| `Binding` | как датасет ложится на модель | `series`, `target`, `timeMode` |
| `Connector` | адаптер источника | `type`, `open`, `normalize` |

### 2.3 Канонический конверт `u3ve.dataset/1.0`

```json
{
  "schema": "u3ve.dataset/1.0",
  "id": "entsoe-nl-actual-load",
  "title": "ENTSO-E · Actual load",
  "description": "ENTSO-E Transparency Platform, NL, actual-load.",
  "source": {
    "kind": "api",
    "provider": "ENTSO-E",
    "url": "https://transparency.entsoe.eu/",
    "license": "ENTSO-E Transparency Platform terms",
    "attribution": "ENTSO-E Transparency Platform",
    "mode": "live"
  },
  "temporal": {
    "field": "timestamp",
    "kind": "time",
    "start": 1796860800000,
    "end": 1796946300000,
    "timezone": "UTC",
    "resolution": "PT15M"
  },
  "fields": [
    { "name": "timestamp", "role": "time", "type": "time", "unit": "" },
    { "name": "load", "role": "measure", "type": "number", "unit": "MW", "quantityKind": "power" }
  ],
  "series": [
    {
      "id": "load",
      "label": "Actual load",
      "unit": "MW",
      "quantityKind": "power",
      "points": [{ "x": 1796860800000, "v": 9120 }],
      "data": [9120]
    }
  ],
  "provenance": {
    "provider": "ENTSO-E",
    "mode": "live",
    "area": "NL",
    "dataset": "actual-load",
    "fetchedAt": "2026-12-11T18:00:00Z",
    "attribution": "ENTSO-E Transparency Platform",
    "points": 96
  },
  "quality": {
    "points": 96,
    "values": 96,
    "missing": 0,
    "gaps": 0,
    "duplicates": 0,
    "outliers": 0,
    "score": 100,
    "units": ["MW"],
    "issues": []
  },
  "stream": null
}
```

Правила:

* `x` — время (epoch ms) для `kind:"time"`, число для `kind:"number"`,
  индекс для `kind:"index"`.
* `points` — источник истины; `data` — совместимость с chart/runtime.
* `fields` описывает таблицу до нормализации; `series` — уже нормализованные
  измерения.
* `provenance.mode`: `live`, `snapshot`, `demo`, `stream`.
* `quality` вычисляется, но может быть передана источником.
* `source` — краткая карточка; `provenance` — полная история.

### 2.4 Соответствие стандартам

| Стандарт | Что берём | Ссылка |
|---|---|---|
| W3C SOSA/SSN | `Observation`, `Sensor`, `FeatureOfInterest`, `observedProperty`, `resultTime` | https://www.w3.org/TR/vocab-ssn/ |
| schema.org/Dataset | `Dataset`, `variableMeasured`, `temporalCoverage`, `license`, `creator` | https://schema.org/Dataset |
| W3C DCAT 3 | `Dataset` → `Distribution`, лицензии, источники | https://www.w3.org/TR/vocab-dcat-3/ |
| W3C CSVW | `tableSchema`, `columns`, `datatype`, `unit` | https://www.w3.org/TR/tabular-data-primer/ |
| Frictionless Data | `Data Package`, `Tabular Data Resource`, `schema.fields` | https://specs.frictionlessdata.io/ |
| QUDT | размерности и единицы | https://qudt.org/ |
| UCUM | канонические коды единиц | https://ucum.org/ |
| W3C PROV-O | `wasGeneratedBy`, `used`, `generatedAtTime` | https://www.w3.org/TR/prov-o/ |
| OPC UA | `NodeId`, `ValueRank`, `SourceTimestamp`, `StatusCode` | https://opcfoundation.org/about/opc-technologies/opc-ua/ |
| MQTT / Sparkplug | topic, metric, timestamp, quality | https://mqtt.org/ , https://sparkplug.eclipse.org/ |
| OGC SensorThings | `Thing` → `Datastream` → `Observation` | https://www.ogc.org/standards/sensorthings |
| ENTSO-E Transparency | `TimeSeries`, `Period`, `Point`, `resolution` | https://transparency.entsoe.eu/ |
| Apache Arrow / Parquet | колоночный обмен для больших рядов | https://arrow.apache.org/ , https://parquet.apache.org/ |
| Data Contract | контракт «доступность/качество/семантика» | https://datacontract.com/ |
| JSON-LD / SHACL | экспорт и валидация формы | https://www.w3.org/TR/json-ld11/ , https://www.w3.org/TR/shacl/ |

### 2.5 Почему не RDF-first

* Браузерный стенд не должен тянуть reasoner и тройки ради графика.
* Большинство источников (CSV, ENTSO-E, OPC UA, MQTT) не RDF.
* JSON-конверт проще валидировать, кэшировать и передавать через `postMessage`.
* JSON-LD-контекст и экспорт оставляют путь в RDF без потери смысла.

### 2.6 Единицы и размерности

В `assets/data/ontology.js`:

* `dimension`: `power`, `energy`, `price`, `ratio`, `temperature`, `time`,
  `speed`, `mass`, `co2-intensity`, `volume`, `flow`, `frequency`, `voltage`,
  `current`, `apparent-power`, `count`, `unknown`.
* `factor` — множитель к базовой единице; `offset` — для температур.
* `convert(value, from, to)` возвращает `NaN`, если размерности не совпадают.
* `unitFromHeader` понимает `load_mw`, `price_eur_mwh`, `price (EUR/MWh)`,
  `flow_m3_h`, `temp_degc`.
* `sameDimension` защищает от наложения `MW` и `MWh` на одну ось.

### 2.7 Время

`TimeAxis`:

* `kind:"time"` — epoch ms, UTC.
* `kind:"number"` — числовая ось (например, `t` в сценарии).
* `kind:"index"` — категориальная ось (`Jan`, `Feb`), `labels`.
* `resolution` — медианный/нижний медианный шаг; для ENTSO-E — `PT15M`.
* Поддержаны ISO 8601, `YYYY-MM-DD HH:mm`, `DD.MM.YYYY`, epoch s/ms.

### 2.8 Качество

`quality(dataset)` считает:

* `points`, `values`, `missing`;
* `gaps` — разрыв больше `1.5 × step`;
* `duplicates` — повтор `x`;
* `outliers` — IQR 1.5;
* `nonMonotonic` — немонотонное время;
* `mixed-units`;
* `score` 0–100 с штрафами;
* `issues[]` с `code`, `severity`, `count`, `message`.

Качество не удаляет данные: выбросы и пропуски **видны**, а не «исправлены»
молча. Это важно для доверия к инженерным данным.

---

## 3. Архитектура

```
Источник
  │  upload / URL / SSE / WS / polling / MQTT / ENTSO-E / host adapter
  ▼
Connector registry (U3VE.Data / U3VE.Streams)
  │  sniff format → parse → normalize
  ▼
Canonical Dataset (u3ve.dataset/1.0)
  │  quality + provenance + temporal + fields
  ▼
Dataset registry / model binding
  │  toModel() или bindDataset()
  ▼
Runtime (data / sim)
  │  real x/y domains, per-unit views, observed overlay
  ▼
Charts / 3D / indicators
```

### 3.1 Слои

1. **Connector** — знает транспорт и формат.
2. **Normalizer** — приводит к `Dataset`.
3. **Quality** — считает доверие и проблемы.
4. **Registry** — хранит датасеты и активные потоки.
5. **Binding** — связывает ряд с моделью/выходом.
6. **Axis** — строит домены и тики.
7. **Render** — не знает, откуда данные.

### 3.2 Реестр коннекторов

`U3VE.Data` — facade; `U3VE.DataCore` — парсеры; `U3VE.Streams` — транспорт.
Host может добавить свой коннектор:

```js
U3VE.Streams.create({
  transport: "custom",
  connect(stream) {
    const ws = new WebSocket("wss://plant/telemetry");
    ws.onmessage = (e) => stream.ingest(e.data);
    stream._source = ws;
  }
});
```

Для MQTT:

```js
window.U3VE_CONFIG = {
  mqttAdapter: {
    connect({ url, topic, onMessage, onStatus }) {
      // host-provided mqtt.js / bridge; the stand does not bundle a broker client
      return client;
    }
  }
};
```

---

## 4. «Всеядность»: матрица форматов

| Семейство | Пример | Определение | Нормализация | Ограничение |
|---|---|---|---|---|
| CSV/TSV | `timestamp,load_mw` | delimiter sniff, header | time + wide/long | нет вложенных структур |
| JSON rows | `[{t,a,b}]` | массив объектов | keys → fields | вложенность не разворачивается |
| JSON series | `{x,series}` | x + series | series | — |
| JSON `{timestamps,values}` | метео/API | ключи | series | — |
| NDJSON | лог телеметрии | построчный JSON | rows | каждая строка — объект |
| Data Package | Frictionless | `resources[0].data` | CSV/rows | внешний `path` не скачивается автоматически |
| CSVW | `tableSchema.columns` | metadata | columns + data | только inline data |
| ENTSO-E XML | `TimeSeries` | namespace-safe | series + resolution | ключ только через proxy |
| Canonical | `u3ve.dataset/1.0` | schema | passthrough + quality | — |
| SSE | `text/event-stream` | EventSource | JSON point/dataset | нет HTTP-заголовков авторизации |
| WebSocket | `ws://` | native WS | JSON point/dataset | нет бинарного протокола |
| Polling | HTTP GET | fetch | CSV/JSON/NDJSON | интервал и кэш |
| MQTT | topic/payload | host adapter | JSON point | клиент не входит в поставку |
| OPC UA | NodeId | host adapter | JSON point | браузер напрямую не говорит OPC UA |
| SensorThings | OData JSON | host adapter | Observation | нужен proxy/CORS |
| Arrow/Parquet | колонки | server-side | rows | браузерный парсер не включён |

Принцип: **то, что браузер не умеет безопасно, делает host/proxy, а стенд
принимает уже нормализованный поток.** Это честнее, чем обещать «любой API
из коробки».

### 4.1 Long и wide

* Wide: `time, wind, solar, load` → три ряда.
* Long: `time, series, value` → pivot в wide.
* Смешанные единицы → отдельные views/оси, не одна шкала.

### 4.2 Пропуски

Пропуск — `NaN`, не `0`. В графике линия рвётся; в качестве — `missing`.
Это предотвращает ложные «нули» в энергетике.

---

## 5. Масштабирование осей по реальным данным

### 5.1 Режимы

| Режим | Формула | Когда |
|---|---|---|
| `auto` | `[min,max]` + 4% padding, clamp к 0 для неотрицательных | обычный ряд |
| `robust` | `q02..q98`, затем `q1−3IQR .. q3+3IQR` | выбросы/аномалии |
| `zero` | включает 0 | мощность, выработка, нагрузка |
| `fixed` | явный домен | сравнение сценариев |
| `stream` | окно последних N точек/секунд | live |
| `exact` | без padding | плотные диаграммы |

### 5.2 Правила

* Для `MW`/`MWh`/`%` неотрицательный ряд не уходит ниже нуля.
* Смешанные размерности не объединяются в один y-домен.
* Наблюдаемый ряд (`observed`) накладывается на модельный с конверсией
  единиц, если `sameDimension`.
* Домен `x` для времени — реальные `min/max` epoch, а не `0..N`.
* Тики времени: `HH:mm` для <2 ч, `MM-DD HH:mm` для <3 дней, `MM-DD` дальше.
* Для >2 000 точек — min/max bucket decimation, чтобы сохранить экстремумы.
* `axisDomain` из host API имеет приоритет над авто.

### 5.3 Приёмка

1. CSV с `load_mw` 1 000…1 300 → y-ось 980…1 320, не 0…1.
2. Ряд с выбросом 1 000 000 → `robust` не растягивает ось до миллиона.
3. Live-поток 288 точек → окно не растёт бесконечно, x-ось едет.
4. `MW` и `EUR/MWh` → два line view, не одна шкала.
5. ENTSO-E demo → `mode:"demo"`, live → `mode:"live"`, оба видны в provenance.

---

## 6. ENTSO-E

### 6.1 Модель безопасности

* Браузер **никогда** не видит `ENTSOE_API_KEY`.
* `server/entsoe-proxy.py` валидирует `area`, `dataset`, `start`, `end`,
  ограничивает диапазон 7 днями, кэширует ответы.
* `U3VE_CONFIG.entsoeProxy` задаёт same-origin/разрешённый proxy.
* Без proxy доступен только `demo` с явной маркировкой.

### 6.2 Наборы

`actual-load`, `generation`, `price`, `flows`, `generation-forecast`,
`load-forecast`, `reserves`.

Зоны: NL, BE, DE, FR, DK1, GB, NO2, SE3, ES, IT, PL, AT, CH.

### 6.3 Нормализация

`ENTSOE.parseXml` → `{series, area, dataset, mode}`  
`ENTSOE.toDataset` → canonical `u3ve.dataset/1.0`  
`ENTSOE.toModel` → `DataCore.toModel` с time axis.

Для `generation` каждый `psrType` — отдельный ряд; единицы `MW`.
Для `price` — `EUR/MWh`, отдельная ось.
`provenance.mode` различает `demo` и `live`.

### 6.4 Atlas

Карточка данных:

* выбор датасета;
* `Demo dataset`;
* `Load ENTSO-E` (только при настроенном proxy);
* `Upload data` (CSV/JSON/NDJSON);
* quality, units, points, gaps, snapshot/live;
* `Open with data →` — передаёт canonical dataset в стенд.

---

## 7. API интеграции

### 7.1 Bridge

```js
const ctrl = U3VE.Bridge.mount("#stand", { src: "u3ve-standalone.html" });

ctrl.loadDataset(dataset, { modelId: "live-load", title: "Live load" });
ctrl.updateDataset(dataset, { modelId: "live-load" });
ctrl.bindDataset(dataset, { series: "load", target: "demand", timeMode: "hours" });
ctrl.connectStream({ transport: "sse", url: "/events", title: "Telemetry" });
ctrl.disconnectStream();
ctrl.setDataWindow({ points: 288 });
ctrl.setAxisDomain({ x: [start, end], y: [0, 12000] });
```

### 7.2 Сообщения

| Сообщение | Payload |
|---|---|
| `u3ve:loadDataset` | `{dataset, modelId?, mapping?, mode?}` |
| `u3ve:updateDataset` | `{dataset, modelId?}` |
| `u3ve:bindDataset` | `{dataset, mapping}` |
| `u3ve:connectStream` | `{transport, url, interval?, topic?, window?}` |
| `u3ve:disconnectStream` | `{}` |
| `u3ve:setDataWindow` | `{window:{points|seconds}}` |
| `u3ve:setAxisDomain` | `{domain:{x?,y?}}` |

`u3ve:state.data` содержит `{id, provider, mode, points, quality, units,
stream, binding}`.

### 7.3 Universal config

```json
{
  "datasets": [
    {
      "id": "load",
      "title": "Live load",
      "source": { "type": "csv", "text": "timestamp,load_mw\n..." },
      "mapping": { "x": "timestamp" }
    }
  ],
  "streams": [
    { "transport": "sse", "url": "/events", "title": "Telemetry", "window": { "points": 288 } }
  ]
}
```

---

## 8. UI

### 8.1 Стенд

Кнопка `Data` в topbar открывает Data Fabric:

* Upload: drag&drop, несколько файлов, выбор датасета;
* URL: авто/CSV/JSON/NDJSON;
* Stream: SSE/WebSocket/Polling/MQTT-adapter, interval, topic;
* summary: quality, points, series, fields, units, issues, time range;
* `Load as model`, `Bind to current model`, `Export CSV`, `Export dataset`,
  `Data Package`.

### 8.2 Atlas

Upload в карточке узла, quality/units/points, snapshot/live, open with data.

### 8.3 `data-demo.html`

Host-side live stream:

* генерирует 288 точек;
* отправляет canonical dataset в iframe;
* каждые 900 мс делает `updateDataset`;
* окно ограничено 288 точками;
* x/y оси пересчитываются из реальных значений;
* загрузка файла заменяет поток.

---

## 9. Безопасность и лицензии

* Нет `eval`/`new Function` в данных.
* Нет API-ключей в браузере; ENTSO-E — только proxy.
* Нет произвольного URL-proxy: host сам решает, какие источники разрешены.
* CORS/Origin проверяются bridge-контрактом.
* ENTSO-E attribution и license сохраняются в provenance.
* Для персональных данных: не загружать PII; конверт не предназначен для
  персональных записей.
* Ограничение размера: UI не предназначен для гигабайтных файлов; большие
  ряды — через Arrow/Parquet и серверную агрегацию.

---

## 10. Тесты и приёмка

| Проверка | Инструмент |
|---|---|
| Единицы, время, CSV/JSON/NDJSON, quality, domain | `tools/data-check.js` |
| ENTSO-E canonical + demo | `tools/data-check.js`, `tools/smoke.js` |
| SSE/polling stream | `tools/data-check.js` |
| Upload → model → chart | `tools/data-e2e.py` |
| Atlas upload → open with data | `tools/data-e2e.py` |
| Host live window | `tools/data-e2e.py` |
| Lint/версии/ссылки | `tools/lint.js` |

Критерии:

1. `node tools/data-check.js` — PASSED.
2. `python3 tools/data-e2e.py` — PASSED.
3. `node tools/smoke.js` — 44/44.
4. `bash tools/gates.sh --fast` — PASSED.
5. В браузере нет `pageerror` на `index.html`, `atlas.html`, `data-demo.html`.

---

## 11. Ограничения и roadmap

* Нет встроенного MQTT/OPC UA клиента — только адаптер (осознанно).
* Нет Arrow/Parquet парсера в браузере — server-side.
* Нет произвольного JSONPath/GraphQL mapping — host нормализует.
* Нет полноценного RDF/SPARQL — JSON-LD экспорт в roadmap.
* Нет LTTB — используется min/max bucket; для 2 000+ точек достаточно.
* Нет записи в БД — стенд stateless.

Следующие шаги:

1. JSON-LD export + SHACL-lite validation.
2. Connector plugins для OPC UA/SensorThings через host.
3. Arrow/Parquet ingestion в server-side adapter.
4. Data Contract UI (freshness, owner, SLA).
5. Полноценный LTTB + downsampling по единицам.
6. WebSocket binary frames и MQTT 5 properties.

---

## 12. Источники

* SOSA/SSN — https://www.w3.org/TR/vocab-ssn/
* schema.org/Dataset — https://schema.org/Dataset
* DCAT 3 — https://www.w3.org/TR/vocab-dcat-3/
* CSVW — https://www.w3.org/TR/tabular-data-primer/
* Frictionless — https://specs.frictionlessdata.io/
* QUDT — https://qudt.org/
* UCUM — https://ucum.org/
* PROV-O — https://www.w3.org/TR/prov-o/
* OPC UA — https://opcfoundation.org/about/opc-technologies/opc-ua/
* MQTT — https://mqtt.org/
* Sparkplug — https://sparkplug.eclipse.org/
* OGC SensorThings — https://www.ogc.org/standards/sensorthings
* ENTSO-E Transparency — https://transparency.entsoe.eu/
* Apache Arrow — https://arrow.apache.org/
* Apache Parquet — https://parquet.apache.org/
* Data Contract — https://datacontract.com/
* JSON-LD — https://www.w3.org/TR/json-ld11/
* SHACL — https://www.w3.org/TR/shacl/
