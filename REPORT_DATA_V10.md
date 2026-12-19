# REPORT DATA v10

Дата: 2026-12-12  
Версия: `10.0`  
Статус: реализовано и проверено.

---

## 1. Итог

Добавлен слой данных, который превращает стенд из «сценарий + demo» в
**data fabric**: канонический датасет, онтология единиц/времени, загрузка
CSV/TSV/JSON/NDJSON/Data Package/CSVW/ENTSO-E, URL, SSE/WebSocket/polling,
host-адаптер MQTT, quality score, привязка наблюдений к модели, реальные оси,
UI Data Fabric и live-демо `data-demo.html`.

Ключевой результат: **оси строятся по фактическим значениям**, а не по
синтетическому диапазону; `MW` и `EUR/MWh` не смешиваются; demo и live
различаются в provenance; ENTSO-E API-ключ не попадает в браузер.

---

## 2. Что добавлено

### 2.1 Новые модули

| Файл | Роль |
|---|---|
| `assets/data/ontology.js` | единицы, размерности, конверсии, время, заголовки |
| `assets/data/core.js` | canonical `u3ve.dataset/1.0`, парсеры, quality, domain, export |
| `assets/data/streams.js` | SSE/WebSocket/polling/MQTT-adapter, ring buffer, reconnect |
| `assets/data/binding.js` | observed overlay, unit conversion, calibration |
| `assets/ui/data-panel.js` | UI загрузки/URL/stream, summary, export |
| `data-demo.html` | host-side live stream demo |
| `tools/data-check.js` | 15 контрактных проверок |
| `tools/data-e2e.py` | браузерный E2E загрузки/Atlas/live |
| `TZ_DATA_V10.md` | онтология, стандарты, архитектура, приёмка |
| `DATA_INTEGRATION.md` | практический API для хоста |
| `REPORT_DATA_V10.md` | этот отчёт |

### 2.2 Изменённые модули

* `assets/data/entsoe.js` — canonical dataset, несколько рядов, quality,
  новые зоны/датасеты, guard для canonical.
* `assets/engine/runtime2.js` — generic data family, реальные домены, views по
  единицам, zero-domain clamp.
* `assets/render/charts.js` — time ticks, axis labels, `xMidYMid meet`.
* `assets/app.js` — `loadDataset`, `bindDataset`, `updateDatasetModel`,
  `connectStream`, `setDataWindow`, `setAxisDomain`, message handlers, state.
* `assets/atlas/atlas.js` — canonical upload, snapshot label, open with data.
* `assets/integration/u3ve-bridge.js` — data methods.
* `assets/integration/u3ve-universal.js` — `datasetToModel` for canonical.
* `assets/integration/u3ve-embed.js` — data modules in one-script bundle.
* `assets/i18n.js` — `add()` and data/atlas keys.
* `assets/style.css` — chart tick/axis, data panel/modal.
* `index.html` — DATA button, v10 cache bust.
* `server/entsoe-proxy.py` — больше зон/датасетов.
* tests/docs/package — v10.

---

## 3. Онтология (кратко)

Канонический конверт:

```json
{
  "schema": "u3ve.dataset/1.0",
  "id": "…",
  "title": "…",
  "source": { "provider": "…", "mode": "live|snapshot|demo|stream" },
  "temporal": { "kind": "time|number|index", "start": 0, "end": 0, "resolution": "…" },
  "fields": [{ "name": "…", "role": "time|measure", "unit": "…" }],
  "series": [{ "id": "…", "unit": "MW", "points": [{ "x": 0, "v": 0 }], "data": [0] }],
  "provenance": { "provider": "…", "mode": "…", "points": 0 },
  "quality": { "score": 100, "missing": 0, "gaps": 0, "issues": [] },
  "stream": null
}
```

Соответствие: SOSA/SSN, schema.org/Dataset, DCAT 3, CSVW, Frictionless,
QUDT/UCUM, PROV-O, OPC UA, MQTT/Sparkplug, OGC SensorThings, ENTSO-E.
Полная таблица — `TZ_DATA_V10.md §2.4`.

---

## 4. Реальные оси

| Режим | Поведение |
|---|---|
| `auto` | min/max + 4%, clamp 0 для неотрицательных |
| `robust` | 2/98 quantile + 3×IQR |
| `zero` | включает 0 |
| `fixed` | явный домен |
| `stream` | окно последних N точек |
| per-unit | отдельный view/ось на каждую размерность |

Проверено:

* CSV 1 000…1 300 MW → y 980…1 320 (не 0…1).
* Выброс 1 000 000 → `robust` не растягивает ось.
* Live 288 точек → окно не растёт.
* `MW` + `EUR/MWh` → два line view.
* ENTSO-E demo → `mode:"demo"`; live → `mode:"live"`.

---

## 5. Проверки

### 5.1 Fast gates

```text
LINT PASSED · syntax, JSON, HTML refs, CSS, i18n, versions, code execution
SUMMARY ok 44 warn 0 fail 0 total 44
ALL CHECKS PASSED
SIM CHECK PASSED · 6 sim models
UNIVERSAL CHECK PASSED · 15 checks
MODULAR CHECK PASSED · partial specs + atlas adapter
INGEST CHECK PASSED · 14 formats, all families compute
DATA CHECK PASSED · 15 checks
ALL GATES PASSED
```

### 5.2 Full gates

```text
E2E PASSED: v10 themes, focus, basis, grid, 29 locales, persistence, Atlas, bridge and universal config
INGEST E2E PASSED · LaTeX/DOCX/CSV + bridge (44 -> 47 models)
UI AUDIT PASSED · 66 controls exercised, 0 page errors
UI THEME AUDIT PASSED · 10 themes, persistence, URL selection, Atlas, type floor
DATA E2E PASSED: upload, units, quality, real axis, Atlas and live window
ALL GATES PASSED
```

### 5.3 Browser QA

* `index.html`: Data → upload CSV → quality/units/points → Load as model →
  title, `LOCAL FILE · SNAPSHOT · Q100`, real time ticks, chart.
* `atlas.html`: upload → `SNAPSHOT` → Open with data → stand title includes
  uploaded file; `Q100` (not `Q[object Object]`).
* `data-demo.html`: 288-point live window, `k-points` stays 288, KPIs update,
  no `pageerror`.

---

## 6. Исправленные дефекты по ходу

* `selectModel(id)` падал на `opts.keepData`, если `opts` не передан — исправлено.
* `Q[OBJECT OBJECT]` в provenance chip — quality object нормализован в score.
* Atlas показывал `UTC · DEMO` после upload — теперь `SNAPSHOT`.
* `t` не распознавался как time header — добавлен в ontology/core.
* `m3/h` не канонизировался в `m³/h` — alias убран из `UNITS`.
* `Data Package` падал на пустых `licenses` — guard.
* gaps не считались на нерегулярном ряде — lower median step.
* robust domain не применялся к 5–7 точкам — порог 5.
* binding domain мог обрезать модельный ряд — merged model + observed.
* версия v9 → v10 во всех публичных точках.

---

## 7. Безопасность

* `ENTSOE_API_KEY` — только в `server/entsoe-proxy.py`; браузер его не видит.
* Нет `eval`/`new Function` в данных; lint проверяет.
* Нет произвольного URL-proxy; host сам ограничивает источники.
* CORS/Origin — на стороне host/bridge.
* ENTSO-E attribution/license сохраняются в `provenance`.
* PII не предназначен для этого конверта.

---

## 8. Ограничения

* MQTT/OPC UA/SensorThings — только через host-адаптер (осознанно).
* Arrow/Parquet — server-side.
* Нет RDF/SPARQL; JSON-LD — roadmap.
* Нет LTTB; min/max bucket.
* Нет записи в БД; стенд stateless.
* ENTSO-E proxy требует ключ и доступ к API.

---

## 9. Артефакты

* `u3ve-standalone.html` — офлайн-сборка v10.
* `data-demo.html` — live data fabric demo.
* `u3ve-model-stand-v10.zip` / `.tar.gz` — пакет.
* `TZ_DATA_V10.md`, `DATA_INTEGRATION.md`, `REPORT_DATA_V10.md`.
