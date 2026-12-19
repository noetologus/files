# ENTSO-E data integration

This document is the contract between the Atlas tree, the U3VE model stand and the
ENTSO-E Transparency Platform. It is intentionally strict about provenance: a chart
without a source, area, dataset and timestamp is not a data product.

## 1. Why a proxy

ENTSO-E requires a `securityToken` query parameter. Putting that token in the browser,
a URL, localStorage, a screenshot or the archive would leak it. The browser therefore
talks only to a same-origin endpoint:

```
GET /api/entsoe?area=NL&dataset=actual-load&start=2026-12-10T00:00:00Z&end=2026-12-11T00:00:00Z
```

The proxy injects `ENTSOE_API_KEY`, validates the request, caches XML and returns it.
The browser adapter (`assets/data/entsoe.js`) never reads the key.

## 2. Datasets

| `dataset` | ENTSO-E `documentType` | Meaning | Unit | Domain parameter |
|---|---|---|---|---|
| `actual-load` | `A65` | actual consumption of a bidding zone | MW | `outBiddingZone_Domain` |
| `generation` | `A75` | actual generation per production type | MW | `in_Domain` |
| `price` | `A44` | day-ahead price | EUR/MWh | `in_Domain` + `outBiddingZone_Domain` |
| `flows` | `A11` | cross-border physical flows | MW | `in_Domain` + `outBiddingZone_Domain` |

These are not interchangeable. A load series and a price series must not share a y-axis
without explicit normalisation and a second axis.

## 3. Areas

| Code | ENTSO-E EIC |
|---|---|
| `NL` | `10YNL----------L` |
| `BE` | `10YBE----------2` |
| `DE` | `10Y1001A1001A83F` |
| `FR` | `10YFR-RTE------C` |
| `DK1` | `10YDK-1--------W` |
| `GB` | `10YGB----------A` |

## 4. Proxy

`server/entsoe-proxy.py` uses only the Python standard library.

```bash
ENTSOE_API_KEY=... HOST=host.example PORT=8787 ALLOW_ORIGIN=https://host.example:8000 \
  python3 server/entsoe-proxy.py
```

| Variable | Default | Meaning |
|---|---|---|
| `ENTSOE_API_KEY` | required | server-side token; never logged |
| `HOST` | `host.example` | bind address; use `0.0.0.0` only behind a trusted reverse proxy |
| `PORT` | `8787` | listen port |
| `ALLOW_ORIGIN` | *(unset)* | exact Atlas origin, or `*` for local development. Unset means no cross-origin browser access. |
| `MAX_BYTES` | `8388608` | upstream response cap (8 MiB) |
| `CACHE_MAX` | `128` | maximum cached responses |
| `CACHE_SECONDS` | `600` | in-memory cache TTL |

Endpoints:

- `GET /health` → `{ ok, configured }`; does not expose the key.
- `GET /api/entsoe?...` → ENTSO-E XML or a JSON error.

Security rules:

- fixed upstream host `web-api.tp.entsoe.eu`;
- whitelist of areas and datasets;
- range limited to 7 days;
- no arbitrary URL, no redirect following, no token in logs;
- cache key excludes the token;
- rate limiting belongs in the deployment layer (reverse proxy/API gateway).

## 5. Browser adapter

```js
window.U3VE_CONFIG = { entsoeProxy: "/api/entsoe" };
```

Without `entsoeProxy`, the adapter returns a deterministic demo:

```js
U3VE.ENTSOE.demo({ area: "NL", dataset: "generation" });
```

The demo is labelled `ENTSO-E · DEMO` and is never presented as measured data.

API:

| Function | Result |
|---|---|
| `configured()` | whether a proxy URL exists |
| `fetch({area, dataset, start, end})` | Promise of parsed dataset |
| `demo({area, dataset})` | deterministic demo dataset |
| `parseXml(xml)` | parser used by the proxy response and tests |
| `summarize(dataset)` | points, unit, min/max, start/end, gaps |
| `toModel(dataset, {context})` | a valid `data` family `ModelSpec` |

The parser reads `TimeSeries`, `Period`, `timeInterval/start`, `resolution` and
`Point/position|quantity`. It normalises `MAW → MW` and `MWH → MWh`. Missing quantities
stay missing; the adapter does not fill them with zero.

## 6. Data nuances

- **UTC first.** ENTSO-E timestamps are UTC. The UI can show local time, but the model
  and the dataset keep UTC.
- **Resolution.** `PT15M`, `PT30M`, `PT60M`, `P1D`. The time cursor must use the actual
  grid, not the array index.
- **DST.** A local day can have 23 or 25 hours. Never assume 24.
- **Gaps.** A missing point is a gap, not zero. The line breaks; the status becomes
  `partial` when gaps are present.
- **Units.** MW, MWh and EUR/MWh are different quantities. Group by unit before plotting.
- **Versions.** Every fetch creates a new dataset version; do not overwrite history.
- **Attribution.** Keep `ENTSO-E Transparency Platform` visible in the UI and exports.
- **Licence.** Follow the ENTSO-E Transparency Platform terms of use.

## 7. Mapping to the Atlas tree

A tree node owns `dataBindings`. The binding is not global:

```json
{
  "provider": "ENTSO-E",
  "area": "NL",
  "datasets": ["actual-load", "generation", "price"]
}
```

The `mobility` and `heat` model classes may have no direct ENTSO-E feed. In that case
the node shows “нет прямого фида” and the button is disabled; it does not invent data.

When the user presses «Открыть с этими данными», the Atlas sends a generated `data`
model to the stand with `u3ve:loadModel`. The stand validates it through the same
`ModelSpec` rules as JSON import.

For a shareable demo, open:

```
atlas.html?node=nl-rotterdam-grid&demo=1&dataset=generation&openData=1
```

`demo=1` loads the labelled demo; `dataset` chooses the binding; `openData=1` sends it to
the stand automatically. `live=1` is intentionally not a query switch: live data requires
a configured proxy and an explicit user action.

## 8. Tests

- `node tools/smoke.js` parses `assets/data/entsoe-fixture.xml`, checks unit/resolution,
  demo generation and `toModel` shape.
- `curl host.example:8787/health` checks proxy configuration.
- Never use a real token in a test fixture.

## 9. Production checklist

1. Deploy the proxy behind HTTPS and a rate limiter.
2. Set `ALLOW_ORIGIN` to the Atlas origin when the Atlas is served from a different origin.
3. Keep the default loopback bind (`HOST=host.example`). Put the proxy behind a reverse proxy if it must be reachable from another machine.
3. Store `ENTSOE_API_KEY` in the platform secret manager.
4. Add monitoring for `502/504`, cache hit ratio and response size.
5. Record dataset versions and attribution in every scenario.
6. Run a model-vs-actual comparison before claiming calibration.
