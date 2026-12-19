# Integration contract — «Мат. модели» on Energy Holland 3

The stand is a static browser application. It can be opened as a full page or embedded in the
host site with an iframe. The host keeps its own navigation, branding and page context; the
stand receives a node and a model and returns a live state.

The demo host is `integration-demo.html`. It is a mock of `energyholland3.progs.pro`: the real
site was not reachable from the demo environment, so the integration is validated against the
same contract on a local page. Nothing in the contract depends on the mock. v4 moves the demo
to `U3VE.Bridge`; v5 adds `U3VE.Universal`, which applies a whole integration config
(models, nodes, datasets, brand, theme, feature flags, start state) through one message.
The v4 message protocol is unchanged and extended, not replaced. See `UNIVERSAL.md`.

## 1. Embed

```html
<iframe
  src="/atlas/u3ve-standalone.html?embed=1&node=energy&model=sim-energy-day"
  title="Математические модели узла"
  style="width:100%;height:820px;border:0"
  allow="clipboard-write"
></iframe>
```

`embed=1` hides the global header and the model rail. The node bar, the model selector, the
stage, the simulation panel, the parameters and the output views remain.
`embed=1&catalog=1` also shows the catalog tree in a compact rail.

Recommended production placement: serve `u3ve-standalone.html` and `assets/` from the same
origin as the host, under a stable path such as `/atlas/`. A same-origin iframe avoids
cross-origin surprises and lets the host read the state directly if it prefers.

## 1.1 Universal config (v5)

For a host that does not want to assemble individual messages:

```html
<script src="/atlas/assets/integration/u3ve-embed.js"></script>
<div id="u3ve"></div>
<script>
U3VE.Universal.mount("#u3ve", {
  stand: "/atlas/u3ve-standalone.html",
  origin: location.origin,
  brand: { title: "ACME", version: "LAB" },
  features: { experiments: false, import: false },
  datasets: [{
    id: "sales", title: "Sales", node: "sales",
    source: { type: "csv", text: "month,revenue\nJan,42\nFeb,48" },
    mapping: { x: "month", series: ["revenue"] }
  }],
  nodes: [{ id: "sales", title: "Sales", models: ["sales"], defaultModel: "sales" }],
  start: { node: "sales", model: "sales" }
});
</script>
```

One script, one config, no custom host code. `universal-demo.html` is a working example.
The full schema, adapters and limits are in `UNIVERSAL.md`.

## 2. URL parameters

| Parameter | Values | Meaning |
|---|---|---|
| `embed` | `1` | hide the global shell |
| `node` | `energy`, `mobility`, `heat`, `lab` | node to open |
| `model` | model id, e.g. `sim-energy-day` | model inside the node |
| `v` | integer | cache-busting build version |
| `catalog` | `1` | show the catalog in embed mode |
| `origin` | URL origin | accept `postMessage` only from this origin |

Deep links without `embed` work too:

```
https://host/atlas/u3ve-standalone.html#node=energy&model=sim-energy-storage
```

## 3. postMessage

All messages are plain objects with a `type`. The stand sends:

| Type | When | Payload |
|---|---|---|
| `u3ve:ready` | after the stand loaded | `{ version, schemaVersion, context, treeNode, node, nodes: [{id,title,models,modelIds}] }` |
| `u3ve:state` | after every compute / parameter / cursor change | `{ node, model, params, cursor, active, motion, surfaceParam, indicators, context, treeNode, dataStatus, presentation, holoStyle, plan }` |

Example state:

```json
{
  "type": "u3ve:state",
  "payload": {
    "node": "energy",
    "model": "sim-energy-day",
    "params": { "solarCap": 0.55, "windCap": 0.4 },
    "cursor": 16.2,
    "indicators": [
      { "label": "Demand", "value": 0.91, "unit": "GW" },
      { "label": "Solar", "value": 0.187, "unit": "GW" }
    ],
    "plan": { "primary": "Scenario over time" }
  }
}
```

The host can send:

| Type | Payload | Effect |
|---|---|---|
| `u3ve:setNode` | `{ node: "mobility" }` | switch node |
| `u3ve:setModel` | `{ model: "sim-mobility-day" }` | switch model |
| `u3ve:play` | `{}` | start the time cursor |
| `u3ve:pause` | `{}` | pause the time cursor |
| `u3ve:setParam` | `{ id: "solarCap", value: 0.8 }` | set one parameter |
| `u3ve:setParams` | `{ params: { solarCap: 0.8 } }` | set several parameters |
| `u3ve:setMotion` | `{ motion: { solarCap: true, windCap: true } }` | select simulation targets |
| `u3ve:setSurfaceParam` | `{ id: "windPhase" }` | change the surface Y axis |
| `u3ve:ingest` | `{ text, name, title, create }` | parse arbitrary text/file with `U3VE.Ingest` |
| `u3ve:requestState` | `{}` | ask for a fresh `u3ve:state` |

Host listener:

```js
window.addEventListener("message", function (e) {
  if (e.origin !== location.origin) return;
  var d = e.data || {};
  if (d.type === "u3ve:ready") console.log("stand ready", d.payload.nodes);
  if (d.type === "u3ve:state") {
    document.querySelector("#node-summary").textContent =
      d.payload.model + " · " + d.payload.indicators.map(function (i) {
        return i.label + " " + i.value + " " + i.unit;
      }).join(" · ");
  }
});
```

The iframe listens for host messages in `assets/app.js` (`bindHostMessages`). It validates the
message shape and ignores unknown types. In production, add an `event.origin` allowlist on
both sides.

## 4. Node mapping on the real site

The demo uses a hypothesis that follows the concept document: a site page for a firm or a
district has several nodes, and each node has several models. The host button «Мат. модели»
should open the node that is already in context. A practical mapping:

| Host context | Stand node | First model |
|---|---|---|
| energy balance / grid page | `energy` | `sim-energy-day` |
| storage / flexibility page | `energy` | `sim-energy-storage` |
| generation mix page | `energy` | `sim-energy-mix` |
| mobility / EV page | `mobility` | `sim-mobility-day` |
| heat / heat pump page | `heat` | `sim-heat-day` |
| generic "models" page | `lab` | `explicit-wave` |

A node is not a folder of unrelated charts. It is a small registry: the node owns models, the
model owns parameters, and the runtime owns the views. Switching the model changes the whole
control and output panel.

## 5. ModelSpec JSON

The host can generate a model on the fly (for example from a firm profile) and send it to the
stand. The minimum shape is:

```json
{
  "id": "firm-energy-day",
  "family": "sim",
  "title": "Firm energy day",
  "exprs": {
    "demand": "base + peak*sin(pi*t/12)",
    "solar": "solarCap*max(0, sin(pi*(t-6)/12))",
    "gas": "max(0, demand-solar)"
  },
  "domain": { "t": [0, 24] },
  "params": {
    "solarCap": { "label": "Solar capacity", "min": 0, "max": 1, "step": 0.01, "value": 0.5, "unit": "p.u." }
  },
  "sim": {
    "duration": 24, "steps": 121, "cursor": 12,
    "series": [
      { "id": "demand", "label": "Demand", "unit": "GW", "color": "#ffb15c" },
      { "id": "solar", "label": "Solar", "unit": "GW", "color": "#3ddc97" },
      { "id": "gas", "label": "Gas", "unit": "GW", "color": "#ff6b9d" }
    ],
    "stacked": ["solar", "gas"],
    "radar": ["demand", "solar", "gas"]
  }
}
```

The stand validates the family, expressions and parameter ranges before it accepts the model.
Malformed input is rejected with a message; it is never executed.

## 6. Security and operations

* no backend, no database, no secrets in the browser;
* no `eval` / `new Function`; expressions are parsed and compiled by `assets/expr.js`;
* JSON import is validated; unknown families and broken ranges are rejected;
* the iframe should be served from the same origin, or an explicit `event.origin` allowlist
  should be used;
* the host should pause the iframe before hiding it (`u3ve:pause`), which the demo does;
* the archive is static; deploy by copying the files, no build step.

## 7. QA checklist for the host integration

1. Open the host page and click «Мат. модели» on each node card.
2. Confirm the iframe opens the correct node and model.
3. Move a slider; confirm the stage and the indicators change.
4. Press Play; confirm the time cursor moves and the host summary updates.
5. Toggle a driver; confirm the view disappears and the radar/stacked view updates.
6. Switch the node inside the iframe; confirm the model selector and parameters rebuild.
7. Close the modal; confirm the simulation pauses.
8. Repeat with `?embed=1&node=heat` directly to check deep links.

The mock host passes this checklist on `integration-demo.html` using `U3VE.Bridge`.

## 8. Atlas tree host (v3)

`atlas.html` is the reference tree host. It is the primary Atlas surface; the stand is a
port of a tree node, not a separate catalog.

```
TreeNode (stable object)
  ├─ treeNodeId        nl-rotterdam-grid
  ├─ modelNode         energy
  ├─ defaultModelId    sim-energy-day
  └─ dataBindings      ENTSO-E NL actual-load/generation/price
```

The host opens:

```
u3ve-standalone.html?embed=1&treeNode=nl-rotterdam-grid&node=energy
  &model=sim-energy-day&context=Rotterdam%20Grid&v=43
```

The stand shows `context` and returns it in `u3ve:state`. A reload of the host keeps the
selected node in `#node=...`; the iframe keeps the tree identity in its URL.

### 8.1 Additional messages

Host → stand:

* `u3ve:loadModel` `{ model, node? }` — a generated `ModelSpec` (for example an ENTSO-E
  `data` model). The stand validates it like JSON import and selects it.
* `u3ve:setContext` `{ context, treeNode }` — update the header identity without reloading.
* `u3ve:setDataStatus` `{ provider, area, dataset, mode, fetchedAt }` — show provenance.

Stand → host:

* `u3ve:ack` `{ model, title }` — the generated model was accepted.
* `u3ve:ingested` `{ ok, format, confidence, assumptions, needsReview, diagnostics, candidates }` — the
  result of an `ingest` request, including alternative candidates.
* `u3ve:error` `{ message }` — the model was rejected.
* `u3ve:state` now also contains `context`, `treeNode` and `dataStatus`.

The host must accept messages only from the iframe (`event.source === frame.contentWindow`)
and the iframe accepts only its parent. Both sides require a concrete `event.origin`; `*`,
`null` and an empty origin fail closed. Same-origin embeds derive the origin automatically.
A cross-origin host must pass `origin=https://host.example` explicitly.

### 8.2 ENTSO-E in the host

`assets/data/entsoe.js` never reads the API key. The host loads either:

* `U3VE.ENTSOE.demo(...)` — labelled `DEMO`; or
* `U3VE.ENTSOE.fetch(...)` — requires `window.U3VE_CONFIG.entsoeProxy`, normally `/api/entsoe`.

The proxy is `server/entsoe-proxy.py`; see `ENTSOE.md`. The host generates a `data` model and
sends it with `u3ve:loadModel`. The stand shows a provenance chip (`ENTSO-E · demo/live`) and
does not pretend that a demo is measured data.

### 8.3 Holographic 3D

`sim` models build a scenario surface `time × parameter × output` in
`assets/engine/runtime-sim.js`. `data` models with two or more same-length series build a
`time × series × value` ribbon in `assets/engine/runtime2.js`. Both use the existing
`assets/render/scene3d.js` renderer with `holo: true`; the DOM overlay carries axes and the
live cursor readout. Line, stacked, radar, bar and scatter views remain below the stage.

## 9. QA checklist for Atlas (v3)

1. Open `atlas.html`; the tree shows firm → portfolio → site → node/asset.
2. Click a node; the dossier shows `treeNodeId`, `modelNode`, metrics and data binding.
3. Press «Мат. модели»; the stand opens with the node context and the correct model.
4. In the stand, verify the 3D hologram for `sim` models; play the cursor and watch the
   surface and readout change.
5. Load «Демо-набор»; verify `DEMO`, points, unit, gaps and sparkline.
6. Press «Открыть с данными»; verify a `data` model appears with provenance and, for
   multi-series data, a 3D ribbon.
7. With a proxy configured, press «Загрузить ENTSO-E»; verify `LIVE`, source and timestamp.
8. Confirm no API key appears in the page source, network query to the browser, or logs.
9. Confirm a node without a binding shows “нет прямого фида”, not a fake chart.

## 10. Deployment

The archive is static except for the optional ENTSO-E proxy. Serve the archive root with any
static server; run the proxy separately behind HTTPS. Set `window.U3VE_CONFIG.entsoeProxy`
to the proxy URL before loading `assets/data/entsoe.js` (the reference host reads `?proxy=`).

## 11. v4 bridge SDK

Load one script in the host page:

```html
<script src="/atlas/assets/integration/u3ve-bridge.js"></script>
```

Mount a stand into a container:

```js
var ctrl = U3VE.Bridge.mount("#stand-host", {
  src: "/atlas/u3ve-standalone.html",
  node: "energy",
  model: "sim-energy-day",
  context: "Rotterdam Grid",
  catalog: true,
  onReady: function (payload) { console.log(payload.version, payload.nodes); },
  onState: function (payload) { console.log(payload.model, payload.motion, payload.surfaceParam); }
});
ctrl.setParam("solarCap", 0.8);
ctrl.setMotion({ solarCap: true, windCap: true });
ctrl.setSurfaceParam("windPhase");
ctrl.ingest("z = a*sin(x)*cos(y)\na=1.5\nx in [0,10]", { name: "surface.txt", create: true });
ctrl.play();
ctrl.requestState();
```

Or use the custom element:

```html
<u3ve-stand src="/atlas/u3ve-standalone.html"
            node="energy" model="sim-energy-day"
            context="Rotterdam Grid" catalog="1" height="820px"></u3ve-stand>
<script>
  U3VE.Bridge.defineElement();
  var el = document.querySelector("u3ve-stand");
  el.addEventListener("u3ve-ready", function (e) { console.log(e.detail.nodes); });
  el.addEventListener("u3ve-state", function (e) { console.log(e.detail.motion); });
  el.setMotion({ solarCap: true });
  el.play();
</script>
```

The bridge queues commands until `u3ve:ready`, so the host does not need to poll.
`destroy()` removes the message listener; `removeOnDestroy: true` also removes the iframe.

### 11.1 EH3 adapter

```html
<script src="/atlas/assets/integration/u3ve-bridge.js"></script>
<script src="/atlas/assets/integration/energyholland3.js"></script>
<script>
  var context = U3VE.EH3.fromSiteContext({
    path: location.pathname, search: location.search, title: document.title
  });
  var ctrl = U3VE.EH3.open(context);   // overlay, or mountSelector from config
</script>
```

Configuration:

```js
window.U3VE_EH3_CONFIG = {
  standUrl: "/atlas/u3ve-standalone.html",
  origin: "https://energyholland3.progs.pro",
  mountSelector: "#u3ve-modal-body",  // optional
  nodeMap: { energy: ["/energy", "balans"], mobility: ["/mobility", "ev"], heat: ["/heat"] },
  modelMap: { energy: { storage: "sim-energy-storage", default: "sim-energy-day" } }
};
```

The default manifest is `integration/energyholland3.progs.pro.json`. It contains no secrets.

### 11.2 v4 state example

```json
{
  "type": "u3ve:state",
  "payload": {
    "node": "energy",
    "model": "sim-energy-day",
    "params": { "solarCap": 0.8, "windCap": 0.4, "cloud": 0.25 },
    "cursor": 12.4,
    "active": { "demand": true, "solar": true },
    "motion": { "solarCap": true, "windCap": true, "cloud": false },
    "surfaceParam": "cloud",
    "indicators": [{ "label": "Time", "value": 12.4, "unit": "h" }],
    "context": "Rotterdam Grid",
    "treeNode": "nl-rotterdam-grid",
    "dataStatus": null,
    "presentation": { "title": "Суточный энергобаланс" },
    "holoStyle": { "gridDensity": 72 },
    "plan": { "primary": { "type": "line" } }
  }
}
```

## 12. Data fabric (v10)

`assets/integration/u3ve-embed.js` now bundles the data ontology, parsers, streams
and binding. The host can send a canonical dataset without knowing the parser:

```js
const ds = await U3VE.Data.fromURL("/api/load.csv");
ctrl.loadDataset(ds, { modelId: "live-load", title: "Live load" });
ctrl.updateDataset(ds, { modelId: "live-load" });
ctrl.connectStream({ transport: "sse", url: "/events", window: { points: 288 } });
ctrl.bindDataset(ds, { series: "load", target: "demand", timeMode: "hours" });
ctrl.setAxisDomain({ y: [0, 12000] });
```

Full contract: `DATA_INTEGRATION.md`. Ontology and acceptance criteria:
`TZ_DATA_V10.md`. Live host example: `data-demo.html`.
