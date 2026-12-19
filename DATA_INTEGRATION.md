# DATA INTEGRATION — U3VE v11

This is the practical contract for sending real data into the stand. The
normative model is in `TZ_DATA_V10.md`; this page is the short integration guide.

## 1. One envelope, many sources

All sources become `u3ve.dataset/1.0`:

```js
const ds = await U3VE.Data.fromURL("/api/load.csv");
// ds is already a canonical Dataset
```

or:

```js
const ds = U3VE.DataCore.fromAny(text, {
  title: "Rotterdam load",
  source: { kind: "upload", provider: "Local file", mode: "snapshot" }
});
```

The same envelope can be produced by `fromCSV`, `fromRows`, `fromSeries`,
`fromJSON`, `fromNDJSON`, `fromDataPackage`, `fromAny`, and ENTSO-E.

## 2. Send it to the stand

```html
<script src="assets/integration/u3ve-embed.js"></script>
<div id="stand"></div>
<script>
  const ctrl = U3VE.Bridge.mount("#stand", {
    src: "u3ve-standalone.html",
    embed: true,
    catalog: true
  });

  ctrl.loadDataset(ds, { modelId: "live-load", title: "Live load" });
</script>
```

`loadDataset` creates a `data` model. `updateDataset` replaces its points without
reloading the iframe. `bindDataset` overlays an observed series on the current
model.

### Bind observed data to a scenario

```js
ctrl.bindDataset(ds, {
  series: "load",
  target: "demand",       // output id or label; "out:demand" also works
  mode: "overlay",
  timeMode: "hours",      // sim models: epoch -> hours from dataset start
  axis: { mode: "robust" },
  params: {               // optional calibration
    gasCap: { series: "load", stat: "max", scale: 0.2 }
  }
});
```

The observed line is dashed, converted to the target unit when dimensions
match, and the view domain is merged from model and observations.

## 3. Live streams

### SSE

```js
ctrl.connectStream({
  transport: "sse",
  url: "/api/telemetry/events",
  title: "Telemetry",
  window: { points: 288 }
});
```

Server events may be:

```text
data: {"timestamp":"2026-12-11T18:00:00Z","series":"load","value":9120,"unit":"MW"}
data: {"timestamp":"2026-12-11T18:00:05Z","values":{"load":9150,"price":72.5}}
data: {"schema":"u3ve.dataset/1.0","series":[...]}
```

### WebSocket

```js
ctrl.connectStream({
  transport: "websocket",
  url: "wss://host/telemetry",
  subscribe: { action: "subscribe", topic: "plant/rotterdam/load" }
});
```

### Polling

```js
ctrl.connectStream({
  transport: "polling",
  url: "/api/load.csv",
  interval: 5000,
  format: "csv"
});
```

### MQTT / OPC UA / SensorThings

These need a host adapter because browsers cannot speak the native protocols
safely:

```js
window.U3VE_CONFIG = {
  mqttAdapter: {
    connect({ url, topic, onMessage, onStatus }) {
      const client = mqtt.connect(url);
      client.on("connect", () => { client.subscribe(topic); onStatus({ state: "live" }); });
      client.on("message", (_topic, payload) => onMessage(_topic, payload.toString()));
      return client;
    }
  }
};

ctrl.connectStream({
  transport: "mqtt",
  url: "wss://broker/mqtt",
  topic: "plant/rotterdam/load",
  window: { points: 5000 }
});
```

## 4. Axis control

```js
ctrl.setAxisDomain({ x: [start, end], y: [0, 12000] });
ctrl.setDataWindow({ points: 288 });
```

Without an explicit domain, `data` views use:

* `auto` — real min/max + 4% padding, zero-clamped for nonnegative series;
* `robust` — 2/98 quantiles + 3×IQR for noisy data;
* per-unit groups — `MW` and `EUR/MWh` never share a y axis;
* time ticks — `HH:mm`, `MM-DD HH:mm`, `MM-DD` depending on span.

Set the mode on a dataset model:

```js
U3VE.App.loadDataset(ds, {});
U3VE.Catalog.byId["data-live-load"].data.domainMode = "robust";
U3VE.App.compute();
```

## 5. ENTSO-E

```js
const raw = await U3VE.ENTSOE.fetch({
  area: "NL",
  dataset: "generation",
  start: "2026-12-10T00:00:00Z",
  end: "2026-12-11T00:00:00Z"
});
const ds = U3VE.ENTSOE.toDataset(raw);
ctrl.loadDataset(ds, { modelId: "entsoe-nl" });
```

Without `U3VE_CONFIG.entsoeProxy` or `?entsoeProxy=...`, use:

```js
const demo = U3VE.ENTSOE.demo({ area: "NL", dataset: "generation" });
```

`demo` is always marked `mode:"demo"`; it is never silently presented as live.

## 6. Export

```js
U3VE.DataCore.toCSV(ds);
U3VE.DataCore.toDataPackage(ds);
JSON.stringify(ds, null, 2);
```

## 7. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `No numeric measure columns found` | no numeric column / wrong delimiter | pass `{delimiter:";"}` or `{x:"time"}` |
| Time axis is index | date column not recognized | rename to `timestamp`/`time`/`date` or pass `{time:true}` |
| `NaN` everywhere | decimal comma and dot mixed | `{decimalComma:true}` |
| Units mixed | `MW` and `MWh` in one file | split views by unit; do not force one axis |
| ENTSO-E 503 | proxy key missing | set `ENTSOE_API_KEY`, run `server/entsoe-proxy.py` |
| Stream stays `connecting` | CORS/auth on SSE/WS | host proxy or same-origin endpoint |
| MQTT error | no adapter | configure `U3VE_CONFIG.mqttAdapter` |

## 8. Security

* No API keys in browser code.
* ENTSO-E key lives only in the proxy.
* Do not proxy arbitrary URLs from the browser; use an allowlist in the host.
* Keep attribution/license in `provenance`.
* Do not load personal data into this envelope.


## v11 validation and JSON-LD

`U.DataCore.validate(dataset)` returns `{ok, errors, warnings, quality}`.
Structural errors (no series, empty series, non-finite x, reversed time bounds)
block ingestion; warnings (duplicates, unsorted points, missing values, low
quality) are shown in the data panel and do not discard the dataset.

`U.DataCore.toJSONLD(dataset)` emits a schema.org `Dataset` with
`variableMeasured`, `temporalCoverage`, `u3ve:schema`, `u3ve:quality` and
`u3ve:points`. The data panel exposes it as a `JSON-LD` download.

CSV export quotes RFC4180 fields and prefixes string cells beginning with
`= + - @` with an apostrophe to neutralize spreadsheet formulas.
