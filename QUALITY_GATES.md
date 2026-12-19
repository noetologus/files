# Quality Gates

A family or model is “done” only when every gate below passes. The support matrix is the
public record of that decision.

## Gate 1 — Mathematical analysis

- variables, state variables and parameters are classified;
- every parameter has a default, a minimum, a maximum and a step;
- the default is inside the range;
- assumptions (dimensionless parameters, fixed-step integration, finite grid) are stated;
- confidence is reduced when ranges are inferred, not proven.

## Gate 2 — Plan

- a primary view exists and the runtime actually produces it;
- secondary views are justified in one sentence each;
- the camera, if 3D, is appropriate for the object;
- the plan is explainable without reading the code.

## Gate 3 — Controls

- every high-priority parameter is visible;
- labels use the model’s symbols;
- integer parameters are typed as integers;
- no control can produce a NaN-only scene without a warning;
- reset and defaults are available.

## Gate 4 — Runtime

- the adapter returns the shared result shape;
- no exception escapes to the render loop;
- non-finite samples are filtered;
- the scene has bounds, axes and, where relevant, auto-rotation;
- indicators and meta are populated.

## Gate 5 — Validation

- parse, symbol, range and plan checks pass;
- finite sampling passes or is marked not applicable;
- declared reference samples pass within tolerance;
- performance is inside the budget or is explicitly warned;
- the validation tab shows the checks and the raw samples.

## Gate 6 — Rendering

- the stage is not empty;
- closed implicit surfaces are solid (no background holes, no missing triangle patches);
- orientation is correct (positive z up, camera from above);
- lighting is consistent; no orange specks from a height colour map on closed surfaces;
- labels and axes are readable;
- the wireframe mode remains usable.

## Gate 7 — UX

- model selection via catalog and URL hash works;
- the primary action buttons work: save experiment, export scene, reset;
- tabs are reachable and scroll into view when clicked;
- the composer creates a model, selects it, and persists it;
- no console errors on a normal walkthrough.

## Gate 8 — Performance

- compute: pass < 400 ms, warn < 900 ms, fail ≥ 900 ms;
- no unbounded allocations per frame;
- the z-buffer is capped at device pixel ratio 2;
- auto-rotation is cancelled when the scene is replaced.

## Gate 9 — Honesty

- the support matrix row matches the implementation;
- limitations are visible in the UI and the docs;
- no “implemented” label for a family without a runtime;
- no fake validation numbers.

## Gate 10 — Documentation and tests

- the model is listed in `MODEL_SUPPORT_MATRIX.md`;
- the adapter is described in `ADAPTER_DEVELOPMENT_GUIDE.md` or follows it;
- `tools/smoke.js` covers the family and passes;
- the changes are included in the packaged archive.

## Release checklist

```bash
# syntax
for f in assets/expr.js assets/engine/*.js assets/render/*.js assets/ingest/*.js assets/app.js assets/composer.js; do node --check "$f" || exit 1; done

# behaviour
node tools/smoke.js
node tools/universal-check.js
node tools/synthesis-check.js

# packaging
./tools/package.sh
```

Then open the browser, walk one model per family, check the Validation tab, compose one model
and reload the page.

## v4 gates

| Gate | Command | Pass condition |
|---|---|---|
| Syntax | `node --check` on all active JS | no errors |
| Math | `node tools/smoke.js
node tools/universal-check.js` | `45 ok, 0 fail` |
| Simulation contract | `node tools/sim-check.js` | all 6 sim models pass |
| Universal data/config | `node tools/universal-check.js` | `UNIVERSAL CHECK PASSED · 12 checks` |
| Browser | `python3 tools/e2e.py` | `E2E PASSED` or explicit `SKIP` |
| Surface/motion | sim-check | `defaultMotion ≠ surfaceParam`, deformation > 0 |
| Catalog | smoke + e2e | search, tree, favorites, recents |
| Integration | e2e | bridge receives `u3ve:ready` |
| Universal host | e2e | custom data/nodes/brand/theme/features apply |
| Security | smoke | no `eval`, no `new Function`, no secrets |
| Documentation | review | 14 used families + import-only `data`; version 12.0 |

## v7 gates

| Gate | Command | Pass condition |
|---|---|---|
| Ingestion contract | `node tools/ingest-check.js` | `14 formats, all families compute` |
| Ingestion browser path | `python3 tools/ingest-e2e.py` | LaTeX/DOCX/CSV + bridge ingest pass |
| Universal config | `node tools/universal-check.js` | 17 checks |
| Version alignment | `node tools/lint.js` | UI, bridge, ready and docs say `7.0` |
| Safety | lint + smoke | no `eval`/`new Function`; no secrets; uploaded code not executed |
| Documentation | review | v7 formats, confidence/diagnostics, `assumptions`/`needsReview` documented |

## v9 UI gates

| Gate | Command | Pass condition |
|---|---|---|
| Theme system | `node tools/lint.js` | 10 themes, theme selector on every page, boot/JS present |
| Theme browser audit | `python3 tools/ui-theme-audit.py` | `0 fail`, 10 themes, persistence, URL selection, Atlas/demo |
| Readability | `python3 tools/ui-theme-audit.py` | no functional text below 10 px; body 15 px |
| Contrast | `python3 tools/ui-theme-audit.py` | no WCAG AA warnings on any theme |
| Browser regression | `python3 tools/e2e.py` | `E2E PASSED` including universal theme sync |
| UI click-through | `python3 tools/ui-audit.py` | 66 controls, 0 page errors |
| Standalone | `python3 tools/build-standalone.py` | themes CSS + theme JS inlined, selector works offline |


## v10 data gates

| Gate | Command | Pass condition |
|---|---|---|
| Data contract | `node tools/data-check.js` | 15 checks: units, time, formats, quality, domains, binding, streams |
| Data browser path | `python3 tools/data-e2e.py` | upload, units, quality, real axis, Atlas upload, live window |
| ENTSO-E | `node tools/smoke.js` | fixture/demo/canonical model pass |
| No secrets | lint + smoke | browser never receives `ENTSOE_API_KEY` |
| Documentation | review | `TZ_DATA_V10.md`, `DATA_INTEGRATION.md`, `REPORT_DATA_V10.md` |


## v11 gates

| Gate | Command | Expected |
|---|---|---|
| Data contracts | `node tools/data-check.js` | `23 checks` |
| UI accessibility | `python3 tools/ui-audit.py` | modal focus, data tabs, mobile catalog |
| CSP | `node tools/lint.js` | all five public pages contain CSP |
| Proxy headers | `curl /health` | `nosniff`, `no-referrer`, `DENY` |

The data contract suite covers thousands/currency/accounting numbers, extra
date formats, expanded units, mixed categorical axes, CSV quoting and formula
neutralization, dataset validation and JSON-LD.


## v12 gates

| Gate | Command | Pass condition |
|---|---|---|
| Syntax | `node tools/lint.js` | `LINT PASSED` |
| Full sweep | `node tools/smoke.js` | `45 ok / 0 warn / 0 fail` |
| Synthesis contract | `node tools/synthesis-check.js` | `21 checks` passed |
| Synthesis browser | `python3 tools/synthesis-e2e.py` | studio, presets, `parallel`, fragment parse, main-stand handoff |
| Existing families | `node tools/sim-check.js`, `node tools/universal-check.js`, `node tools/modular-check.js`, `node tools/ingest-check.js`, `node tools/data-check.js` | all pass |
| UI | `python3 tools/e2e.py`, `python3 tools/ui-audit.py`, `python3 tools/ui-theme-audit.py` | no page errors; controls and themes pass |
| Version | `node tools/lint.js` | `v12.0` in index, bridge, universal, package name |
| Security | lint + review | no `eval`/`new Function`; no `__proto__` symbol pollution; input caps |
| Honesty | review | residual/failures/holes shown; limitations in `AUDIT_V12.md` |

## v13 gates

| Gate | Command | Pass condition |
|---|---|---|
| Syntax | `node tools/lint.js` | `LINT PASSED` |
| Full sweep | `node tools/smoke.js` | `45 ok / 0 warn / 0 fail` |
| Nexus contract | `node tools/nexus-check.js` | `24 checks` passed |
| Nexus browser | `python3 tools/nexus-e2e.py` | graph, DAE, units, structure, provenance, sensitivity, extraction |
| Existing families | `node tools/sim-check.js`, `node tools/universal-check.js`, `node tools/modular-check.js`, `node tools/ingest-check.js`, `node tools/data-check.js`, `node tools/synthesis-check.js` | all pass |
| Version | `node tools/lint.js` | `v13.0` in index, Nexus, bridge, universal, package name |
| Security | lint + review | no `eval`/`new Function`; typed IR caps; DAE step cap |
| Honesty | review | residual, missing datasets, unit mismatches, structural rank and limits shown in UI |

## v24 interface, theme and deployment gates

| Gate | Command | Pass condition |
|---|---|---|
| Interface consistency | `python3 tools/interface-check.py` | anchors, aria refs, label targets and datalist targets resolve; tag stacks balance; every studio links to its three companions and the main stand |
| Theme consistency | `python3 tools/theme-consistency.py` | every shipped page and standalone artifact has all 10 themes, switches to Paper, updates `--bg`, and survives a reload |
| Deploy links | `python3 tools/deploy-site.py --check dist` | no broken relative reference, forbidden host or absolute filesystem path in `dist/` |
| Deploy freshness | `python3 tools/deploy-fresh-check.py` | every file in `dist/` matches a fresh build from tracked source (manifest excluded) |
| Solver Plus | `python3 tools/solver-plus-e2e.py` | embedded HiGHS solves LP, MIP and an equality row without `assets/engines/*` requests |
| Full runner | `bash tools/gates.sh` | static, contract, packaging and all browser gates pass |

The base archive deliberately omits `assets/engines/highs/highs-adapter.mjs` and
the WASM payload. `tools/gates.sh` prints a visible `SKIP` for the `solver-plus`
gate there, and `tests/test_solver_plus.mjs` exits 0 with a SKIP message when run
directly, so a base recipient never sees a red gate for a feature that was not
shipped.
