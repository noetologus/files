# Test Strategy

U3VE has no third-party test runner. The test strategy is built around deterministic Node
harnesses and browser smoke checks, because the product is a static client-side application.

## 1. Static checks

```bash
node --check assets/expr.js
node --check assets/engine/planner.js
node --check assets/engine/analysis.js
node --check assets/engine/runtime.js
node --check assets/engine/runtime2.js
node --check assets/engine/runtime-sim.js
node --check assets/engine/validation.js
node --check assets/models/catalog.js
node --check assets/models/energy.js
node --check assets/models/nodes.js
node --check assets/render/scene3d.js
node --check assets/render/canvas2d.js
node --check assets/render/charts.js
node --check assets/app.js
node --check assets/composer.js
node --check assets/ingest/ingest-syntax.js
node --check assets/ingest/ingest-xml.js
node --check assets/ingest/ingest-parse.js
node --check assets/ingest/ingest-infer.js
node --check assets/ingest/ingest-docx.js
node --check assets/ingest/ingest.js
```

These catch syntax errors before a browser reload.

## 2. Ingestion contract

`tools/ingest-check.js` exercises 14 input formats and asserts that every imported family
computes. It covers aligned LaTeX, decimal commas, `a..b` and `a:b:c` ranges, JSON
records/nested tables, MathML, SBML, CellML, Modelica `start`, Jupyter, DOCX OMML
fractions/scripts, matrix parsing and the adapter hook. `tools/ingest-e2e.py` adds a
browser path: LaTeX, DOCX and CSV upload through the composer, then a host bridge ingest.

## 3. Headless model sweep

`tools/smoke.js` creates a minimal `window` shim, loads the same engine files the browser
loads, and for every catalog model:

1. analyzes the model;
2. computes it with default parameters;
3. runs the validation engine;
4. asserts no `fail` and no `warn` checks;
5. records triangle count, boundary edges and non-manifold edges for closed implicit meshes;
6. checks that the optimizer converges on the three optimization models;
7. checks parser rejection of invalid input and acceptance of a composed model;
8. checks 4 nodes and 45 models, simulation views (line/stacked/radar/bar), finite series,
   dependency-ordered outputs, parameter sensitivity and driver toggling.

Expected output ends with:

```
SUMMARY ok 44 warn 0 fail 0 total 44
```

Topology expectations for closed implicit surfaces:

| Model | Boundary edges | Non-manifold edges |
|---|---:|---:|
| implicit sphere | 0 | 0 |
| implicit torus | 0 | 0 |
| gyroid | open at the sampling box | 0 |

## 4. Golden / reference samples

Each adapter may declare `samples` with `expected`, `actual`, `tolerance` and `mode`
(`abs`, `max`, `min`). Examples:

* explicit: `f(x=0,y=0)` equals the declared value;
* implicit curve: `|F|` at contour midpoints is near zero;
* implicit surface: `|F|` at triangle centroids is near zero;
* vector field: divergence and curl at the centre;
* ODE: RK4 with `dt` and `dt/2` agree within tolerance;
* optimization: objective does not increase; constraint is satisfied;
* probability: numerical integral ≈ 1;
* matrix: determinant and eigenvalues agree with the analytic 2×2 result;
* graph: PageRank sums to 1;
* regression: normal-equation residual is small.

The Validation tab exposes the same table, so a human can inspect what was checked.

## 5. Browser smoke checks

For each family, open a representative hash and verify:

* the stage is not empty and the title/family badge are correct;
* the primary view is the one named in the plan;
* one parameter slider changes the scene;
* Surface / Wire / Auto and reset controls work;
* the Validation tab shows a score and checks, and the tab panel scrolls into view;
* the Scene specification tab contains JSON and the copy/download buttons exist;
* the Dependencies tab draws a graph;
* Export scene downloads a JSON file;
* Save experiment writes a scenario and the Experiments tab can compare A/B.

Representative hashes:

```
#node=energy&model=sim-energy-day  #node=mobility&model=sim-mobility-day
#node=heat&model=sim-heat-day      #node=lab&model=explicit-wave
#node=lab&model=imp3-torus         #node=lab&model=imp3-gyroid
#model=param-torus             #model=vec-vortex      #model=ode-lorenz
#model=map-logistic            #model=opt-rosenbrock  #model=prob-bivariate
#model=matrix-transform        #model=graph-energy    #model=reg-linear
```

Standalone smoke: open `u3ve-standalone.html` directly from disk and confirm the catalog,
one 3D model and one 2D chart render without a web server.

Composer smoke: open “Compose model”, keep the prefilled
`a*sin(x)*cos(y)+b*x`, press “Create stand”, confirm a new catalog entry appears, the surface
renders, sliders work, and the model survives a reload (`u3ve.custom.v2`).

## 6. Visual acceptance criteria

* implicit surfaces are solid: no black background holes and no missing triangle patches;
* closed surfaces have consistent lighting; the torus hole and the gyroid tunnels are visible;
* 3D pitch shows the surface from above, not upside down;
* 2D charts have axes, labels and a readable colour scale;
* no placeholder text when a z-buffer mesh exists;
* the UI remains within the viewport; the workspace scrolls, tabs scroll into view.

## 7. Performance

* compute budget: pass < 400 ms, warn < 900 ms, fail ≥ 900 ms;
* implicit sphere ≈ 70 ms, torus ≈ 100 ms, gyroid ≈ 220–300 ms on the reference machine;
* no animation leaks: auto-rotation stops when the scene is replaced.

## 8. What is not covered

* numerical convergence proofs for every ODE and map;
* cross-browser pixel comparison;
* accessibility audit with a screen reader;
* fuzzing of the parser beyond the smoke cases;
* WebGL or offscreen rendering.

These are explicit gaps, not implied guarantees.

## v5 test pyramid

1. **Unit / headless** — `tools/smoke.js`: 45 models, validation, topology, catalog and
   simulation-target contracts, no `eval` / `new Function`.
2. **Contract** — `tools/sim-check.js`: for every `sim` model,
   `defaultMotion ≠ surfaceParam`; changing a target changes the z-coordinates of the holo
   surface; the baseline ghost appears when parameters differ.
3. **Universal contract** — `tools/universal-check.js`: CSV/JSON/rows/series/URL adapters,
   decimal comma, categorical labels, ModelSpec validation and `Universal.prepare()`.
4. **UI logic** — `assets/ui/sim-targets.js` and `assets/ui/catalog.js` are pure modules and
   are exercised in Node.
5. **Browser E2E** — `tools/e2e.py`: catalog search and tree, two targets, Play, surface axis,
   baseline, favorites, the bridge demo and `universal-demo.html`. Playwright is optional;
   without it the script prints `SKIP`.
6. **Integration** — `integration-demo.html` uses `U3VE.Bridge.connect` and receives
   `u3ve:ready` and `u3ve:state`; `universal-demo.html` uses `U3VE.Universal.mount`.

Run:

```bash
node tools/smoke.js
node tools/sim-check.js
node tools/universal-check.js
python3 tools/e2e.py
```
