# U3VE — Universal Mathematical Visualization & Experiment Engine

U3VE is a browser-native laboratory for mathematical models. It takes a model description,
parses it into an AST, analyses its variables and parameters, plans the right visual language,
computes the mathematics, validates the result, and only then renders a scene.

The renderer knows nothing about mathematics. Models feed it scene primitives: meshes, lines,
points, heatmaps, charts and panels. That separation is the core idea of the project.

* 15 model families including the `data` fabric (`data` models are created from datasets, not a fixed catalog model) and `synthesis` (equation-bank models)
* 45 built-in models: 38 mathematical models + 6 domain simulation models + 1 equation-bank synthesis demo
* 4 nodes: Энергоузел, Мобильность, Тепло, Матлаборатория
* v4 product layer: tree catalog with search, formulas, favorites and recents
* one `motion` contract for all families; surface axis and animated targets are separate
* baseline ghost on 3D scenario surfaces, so deformation is visible against the default
* host-side bridge SDK, `<u3ve-stand>` custom element and `energyholland3` adapter
* v6 universal embed kit: one config can replace the catalog, register arbitrary
  models and datasets, brand/theme the stand, hide UI sections and set the start state;
  partial ModelSpecs are normalized automatically (formula, params array, data rows,
  sim expressions)
* v6 focus mode (`F` / `⛶`): the 3D stage fills the viewport while the simulation
  column stays usable; `Escape` exits
* selectable 3D basis (`time × parameter × output`, `parameter × parameter`,
  `x × series × value`, or any permutation of x/y/z)
* EN / RU / NL interface with `?locale=`, host config, topbar selector and
  `u3ve:setLocale`; translations are prepared in `assets/i18n.js`
* 47 Atlas portfolio nodes; the stand consumes them without owning the Atlas schema
* `U3VE.Data` facade + `U3VE.DataCore` + `U3VE.Ontology`: CSV/TSV/JSON/NDJSON/
  Data Package/CSVW/ENTSO-E, units, time, quality, domain and Data Package export;
  `U3VE.Streams` for SSE/WebSocket/polling/MQTT-adapter; `U3VE.Universal` for
  one-call mounting and live reconfiguration
* one-script host bundle `assets/integration/u3ve-embed.js`
* interactive Atlas tree (`atlas.html`): firm → portfolio → site → node/asset, node dossier,
  «Мат. модели» and a data card on every node; the v6 fixture has 47 nodes across
  18 sites, including partial nodes that fall back to a base model;
* holographic 3D scenario surfaces (`time × parameter × output`) and multi-series data
  ribbons (`time × series × value`), with a live cursor readout, explicit simulation
  targets, a separate surface axis, baseline ghost, Atlas-imported caption and per-node
  model picker;
* hologram tuning (`grid frequency`, `grid opacity`, `surface alpha`) and a 9-type chart
  basis (`line`, `stacked`, `radar`, `bar`, `scatter`, `heatmap`, `histogram`, `area`, `parallel`);
* ENTSO-E adapter with a server-side proxy; demo data is always labelled `DEMO`;
* 2D charts, 3D scenes, slices, stacked area, radar, live controls, simulation,
  indicators, validation, experiments and JSON/CSV ingestion;
* no build step; Three.js is vendored locally; the only optional backend is the ENTSO-E proxy
* v9 UI: 10 themes (6 dark, 5 of them neon, plus 4 light), readable type scale with a
  10 px functional floor, WCAG-checked contrast, pre-paint theme boot and URL/localStorage
  persistence; light themes keep a dark instrument viewport for plot legibility
* v7 intelligent ingestion: paste or upload arbitrary text, LaTeX, MathML, AsciiMath,
  JSON, CSV/TSV, Python, MATLAB, Mathematica, Modelica, SBML, CellML, Jupyter or DOCX;
  the parser infers the family, variables, parameters, domains and units, reports
  confidence/diagnostics, and never executes uploaded code
* v11 data fabric: canonical `u3ve.dataset/1.0` envelope, unit/dimension conversion,
  time-axis detection, quality score, CSV/TSV/JSON/NDJSON/Data Package/CSVW/ENTSO-E
  upload, URL and SSE/WebSocket/polling streams, host-side `loadDataset`/`bindDataset`/
  `connectStream`; axes are computed from real values with `auto`/`robust`/`zero`/
  `fixed`/`stream` modes and per-unit views
* v11 accessibility and mobile: focus-trapped dialogs, ARIA tabs/canvas/toast,
  readable vertical catalog on phones, reduced-motion CSS
* v11 data safety: RFC4180 CSV quoting + formula neutralization, thousands/currency
  parsing, dataset validation and schema.org JSON-LD export
* v11 security: CSP on public pages, loopback-only ENTSO-E proxy by default,
  no CORS unless explicitly configured
* `data-demo.html`: a host-side live stream that sends a bounded 288-point window
  into the stand and proves the real-axis contract
* v12 equation-bank synthesis: paste fragments (`x in [-5,5]`, `a = 2`, `z = a*sin(x)+b`,
  `constraint z >= 0`, `interp("load", t)`), infer symbol roles, solve explicit and
  square implicit systems with a damped Newton solver, enumerate axis/output/view
  projections, and open the result as a normal model in the main stand;
  `synthesis.html` is the studio, `synth-energy-demo` is the shipped Atlas preset
* v13 Nexus: a typed model-assembly product (`nexus.html`). Components have typed
  flow/potential ports; the assembler derives bus balances and constitutive equations;
  SI units and dimensions are checked; bipartite matching, Dulmage–Mendelsohn, structural
  Pantelides and Tarjan/BLT are reported; an index-1 DAE solver runs backward Euler with
  damped Newton; provenance, minimal conflict sets, local sensitivity and deterministic
  Monte Carlo are visible in the inspector. The NL 2030 scenario is synthetic and
  explicitly labelled as such
* v14 synthesis kernel: LaTeX is a first-class input channel, not a display one — a real
  parser (1124 lines) turns TeX into bank fragments and reports coverage instead of silently
  dropping formulas (France corpus: 7% -> 89.7%). A bank now records whether a value was
  *given* or defaulted, so structural analysis can tell an unknown from a measurement.
  `assets/synth/graph.js` computes incidence, maximum bipartite matching and a
  Dulmage-Mendelsohn verdict over the whole bank; `assets/synth/bindings.js` joins indexed
  formulas (`sum(t,0,23,P_t*dt)`) to atlas series; `ModelGraph.identifiability` ranks the
  residual Jacobian so a square-but-unidentifiable fit is reported as such; `leastSquares`
  returns parameters together with `trusted = converged and identifiable`.
  `assets/synth/diagnose.js` composes those layers into actionable fixes. See `TZ_V14.md`

## Quick start

Open `index.html` directly, or serve the folder:

```bash
python3 -m http.server 8000
# http://localhost:8000/
# http://localhost:8000/atlas.html   interactive Atlas tree
# http://localhost:8000/index.html?locale=nl#node=energy&model=sim-energy-day
# http://localhost:8000/data-demo.html   live data fabric demo
# http://localhost:8000/synthesis.html  equation bank → model studio
# http://localhost:8000/nexus.html      typed model assembly → DAE
# http://localhost:8000/index.html#node=lab&model=synth-energy-demo
```

Theme switcher: topbar `Theme` selector, `?theme=paper`, or `#theme=neon-cyan`.
Themes: midnight, neon-cyan, neon-magenta, neon-emerald, neon-solar, graphite, paper,
arctic, sand, lilac.

For a single-file build that needs no relative assets, open `u3ve-standalone.html` (the CSS
and all local scripts are inlined). It is also the most portable way to share the demo.
The Synthesis Studio has its own single-file build, `u3ve-synthesis-standalone.html`;
the Nexus studio has `u3ve-nexus-standalone.html`.

The app is hash-routed and node-aware. Examples:

```
#node=energy&model=sim-energy-day
#node=energy&model=sim-energy-storage
#node=mobility&model=sim-mobility-day
#node=heat&model=sim-heat-day
#node=lab&model=explicit-wave
#node=lab&model=imp3-torus
#node=lab&model=ode-lorenz
#node=lab&model=opt-rosenbrock
#node=lab&model=synth-energy-demo
```

Embed mode for the host site:

```
?embed=1&node=energy&model=sim-energy-day
```

`integration-demo.html` is a working mock host with the «Мат. модели» button,
an iframe, and the `U3VE.Bridge` SDK. `?embed=1&catalog=1` shows the catalog inside
an embedded stand.

`universal-demo.html` is the v6 universal host. It loads one script and one config:

```html
<script src="assets/integration/u3ve-embed.js"></script>
<script>
  U3VE.Universal.mount("#u3ve", {
    brand: { title: "ACME", version: "LAB", tagline: "Any data, any model" },
    features: { experiments: false, import: false, tabs: ["analysis", "validation"] },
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

See `UNIVERSAL.md` for the full config schema, adapters, protocol and limits.

Use `?v=N` to bypass a stale browser cache after editing assets.

## What is implemented

| Area | What the demo shows |
|---|---|
| Functions and surfaces | explicit `z=f(x,y)`, contours, slices, height field |
| Geometry and parametric | sphere, torus, helix, Möbius strip, trefoil; projections |
| Implicit curves | marching squares, level sets, `F` height field |
| Implicit surfaces | tetrahedral isosurface extraction, z-buffer rendering, slices |
| Vector fields | magnitude surface, arrows, RK4 streamlines, divergence/curl |
| Dynamical systems | fixed-step RK4, 3D trajectory, phase portrait, time series, field |
| Iterative maps | bifurcation diagram, cobweb plot, Lyapunov estimate |
| Optimization | landscape, descent path, convergence; damped Newton + backtracking |
| Probability | density, CDF, histogram, sample cloud, joint density surface |
| Linear algebra | 2×2 transform, heatmap, eigenvalue spectrum |
| Graphs | force layout, adjacency heatmap, PageRank |
| Regression | least-squares fit, residuals, SSE landscape |
| Generic data | line and scatter, CSV import |
| Simulation scenarios | time cursor, play/pause/speed, multiple drivers, line, stacked, radar, bar, scatter |
| Equation-bank synthesis | fragments → symbol roles → explicit/implicit system → projections (surface3d, heatmap, contour, line, parallel) → model in the main stand |
| Node registry | several models per node; switching rebuilds parameters, ranges, views and validation |
| Universal simulation | one `motion` contract for every family; select any number of targets; sim models also advance a time cursor |
| Ingestion | formula composer, ModelSpec JSON, CSV/TSV, LaTeX, MathML, Python, MATLAB, Mathematica, Modelica, SBML, CellML, Jupyter, DOCX; arbitrary pasted text; confidence and diagnostics |
| Integration | `?embed=1`, deep links, `U3VE.Bridge`, `<u3ve-stand>`, typed commands, state with `motion`/`surfaceParam`/`plan` |

## How it works

```
input model -> normalize -> parse AST -> analyze -> classify -> plan
            -> synthesise controls -> scene spec -> compile -> execute
            -> validate -> render -> experiment
```

The mathematics is computed before geometry. The planner is rule-based and explainable.
AI is not the source of mathematical truth. Expressions are parsed into an AST and evaluated
by a closure, not by `eval` or `Function`.

For arbitrary uploaded models see [INGEST_V7.md](INGEST_V7.md): supported formats,
heuristics, API, host bridge, security limits and the research rationale.

See [ARCHITECTURE.md](ARCHITECTURE.md), [MODEL_SUPPORT_MATRIX.md](MODEL_SUPPORT_MATRIX.md)
and [ADR_INDEX.md](ADR_INDEX.md).

## Validation

Every model is checked independently of its appearance:

* expressions parse;
* every symbol resolves;
* control ranges are ordered and contain their defaults;
* random domain samples are finite (where scalar sampling is applicable);
* declared reference samples agree;
* the planned primary view actually exists;
* the compute budget and diagnostics are reported.

The Validation tab shows the checks, the score and the raw reference samples. Warnings are
kept visible rather than hidden; the support matrix states the limitations of each family.

## Experiments

A saved experiment stores the model id and parameter values, not a copy of the scene. This
keeps experiments small and reproducible. The Experiments tab can compare two scenarios and
export all experiments as JSON. Custom models created in the composer are persisted in
`localStorage` under `u3ve.custom.v2`.

## Tests

The repository has no test runner dependency. The arithmetic and family runtime can be
exercised with Node:

```bash
node --check assets/expr.js
node --check assets/engine/analysis.js
node --check assets/engine/runtime.js
node --check assets/engine/runtime2.js
node --check assets/engine/runtime-sim.js
node --check assets/models/energy.js
node --check assets/models/nodes.js
node --check assets/render/scene3d.js

node tools/lint.js
node tools/smoke.js
node tools/sim-check.js
node tools/universal-check.js
node tools/modular-check.js
python3 tools/e2e.py
python3 tools/ui-audit.py
# or all gates at once:
bash tools/gates.sh
```

`tools/smoke.js` loads the same scripts in a small `window` shim, computes every model,
runs the validation engine and prints a summary. It also checks the topology of implicit
meshes (boundary and non-manifold edges) where the surface should be closed, the v4 catalog
and simulation-target contracts, and the absence of `eval` / `new Function`.

`tools/sim-check.js` verifies that every `sim` model has a default motion target different
from its surface axis, that changing the target deforms the holo surface, and that the
basis/grid contracts hold. `tools/universal-check.js` covers the data adapters and config.
`tools/modular-check.js` feeds partial models (formula-only, params array, data rows,
sim expressions) and the Atlas fallback. `tools/lint.js` checks syntax, local references,
CSS braces, i18n parity and version consistency. `tools/e2e.py` and
`tools/ui-audit.py` run Playwright/Chromium scenarios; without Playwright they print `SKIP`.

Browser smoke checks: open each family hash, confirm the stage is not empty, move one slider,
switch Surface / Wire / Auto, open the Validation and Scene specification tabs.

## Repository layout

```
index.html                 app shell
assets/app.js              state, catalog, live stand, tabs, experiments
assets/ui/catalog.js       pure catalog tree renderer (search, filters, formulas, recents)
assets/ui/sim-targets.js   pure simulation-target selection logic
assets/integration/u3ve-bridge.js  host-side SDK and <u3ve-stand> element
assets/integration/energyholland3.js host adapter for energyholland3.progs.pro
assets/composer.js         model ingestion form, support matrix, architecture modal
assets/ingest/*.js         v7 arbitrary-input detection, notation conversion, DOCX/OMML,
                           MathML/SBML/CellML parsing, inference and confidence
assets/expr.js             tokenizer, Pratt parser, AST evaluator (no eval)
assets/models/catalog.js   built-in mathematical model descriptions
assets/models/energy.js    domain simulation models for the energy, mobility and heat nodes
assets/models/nodes.js     node registry: node -> models
assets/engine/planner.js   family classification and visualization plan
assets/engine/analysis.js  variables, parameters, ranges, drivers, assumptions, confidence
assets/engine/runtime.js   explicit, parametric, implicit 2D/3D, vector adapters
assets/engine/runtime2.js  ODE, map, optimization, probability, matrix, graph, regression
assets/engine/runtime-sim.js time-cursor scenario adapter: line, stacked, radar, bar, scatter
assets/engine/validation.js pass/warn/fail checks, finite sampling, reference samples
assets/render/scene3d.js   camera, painter path, z-buffer rasterizer, lighting, culling
assets/render/canvas2d.js  2D views
assets/render/charts.js    line/scatter/bar/heatmap/contour/bifurcation/phase/graph
assets/style.css           design system, node bar, simulation panel, embed/focus modes, holo overlay
assets/i18n.js             29 UI dictionaries and data-i18n applier
assets/i18n-data.js        translated node/model metadata
assets/render/axis-basis.js 3D basis contract for sim/data/generic scenes
assets/atlas/              tree fixture, Atlas host logic, portfolio importer
assets/atlas.css           Atlas tree and node dossier design
assets/data/entsoe.js      ENTSO-E adapter, XML parser, demo and data-model builder
server/entsoe-proxy.py     optional stdlib proxy; reads ENTSOE_API_KEY server-side
atlas.html                 interactive Atlas tree and node dossier
integration-demo.html      mock Energy Holland host with «Мат. модели» + postMessage
TZ_U3VE.md                 technical specification and ontology (Russian)
TZ_ATLAS_V3.md             Atlas v3 ontology, tree contract, ENTSO-E and 3D specification
TZ_ATLAS_3D_UPGRADE.md     Atlas 3D presentation, motion, chart basis and hologram tuning
ENTSOE.md                  ENTSO-E proxy and data-provenance contract
INTEGRATION.md             embedding, bridge SDK, protocol and Atlas-host contract
integration/energyholland3.progs.pro.json  host selectors and node/model mapping
AUDIT_ARCHIVE.md           v3 archive audit
AUDIT_PRODUCT.md           v3 product audit
REMARKS_ANALYSIS.md        user remarks, root causes and acceptance criteria
SOLUTION_STRUCTURE.md      v4 module and data-flow structure
TZ_IMPLEMENTATION_V4.md    detailed v4 implementation specification
REPORT_V4.md               v4 implementation and QA report
TZ_V6.md                   v6 requirements, acceptance criteria and risks
ANALYSIS_V6.md             file-by-file v6 analysis
REPORT_V6.md               v6 implementation and QA report
INGEST_V7.md               v7 ingestion architecture, formats and inference contract
INTEGRATION_EH3.md         deployment and embedding on energyholland3.progs.store
UI_AUDIT_V6.md             click-through control audit
LINT_GATES_V6.md           lint, test and gate reference
```

## Honest limits

* implicit surfaces are sampled on a finite tetrahedral grid, not an exact CAD kernel;
* thin features can be missed below the grid resolution;
* ODE integration is fixed-step RK4, not adaptive or stiff;
* optimization is local, not global;
* matrix support is 2×2 in this prototype;
* graph layout is a force-directed heuristic, not a unique embedding;
* probability support is normal, mixture and bivariate; arbitrary densities are partial;
* ML, tensors, volumes and CFD are out of scope and are marked as such.

## Packaging

The deliverable archive contains `index.html`, `nexus.html`, `atlas.html`,
`u3ve-standalone.html`, `u3ve-synthesis-standalone.html`, `u3ve-nexus-standalone.html`,
`assets/`, `server/`, `integration/`, this documentation, the source concept documents and
the earlier Atlas prototype under `legacy/`. The archive is
`u3ve-model-stand-v14.zip` / `.tar.gz`.
No install is required. The only optional external request is a Google Fonts stylesheet; the
UI falls back to local font stacks when it is unavailable.

---

## Кратко по-русски

U3VE — это работающий браузерный стенд математических моделей. Он разбирает формулу,
находит переменные и параметры, строит план визуализации, считает математику, проверяет
результат и рисует сцену. Рендерер не знает математики: модели передают ему примитивы.
В стенде 13 используемых семейств и 44 модели (`data` — import-only), четыре узла
(энергия, мобильность, тепло, матлаборатория), живое управление параметрами, симуляция
с прокруткой времени и несколькими драйверами, 2D/3D визуализация, срезы, stacked,
лепестковые диаграммы, валидация, эксперименты, JSON/CSV-импорт и embed-режим для сайта.
В v4 добавлены дерево каталога с поиском по формулам, избранным и недавними моделями,
единый контракт целей симуляции, отдельная ось 3D-поверхности, baseline ghost,
host-side bridge SDK, `<u3ve-stand>` и адаптер `energyholland3`. В v6 добавлены
полноэкранный 3D-режим, прокручиваемые параметры и сжимаемая симуляция, выбор базиса
3D, разрешение поверхности, частичные модели, 47 Atlas-узлов, переводы на 29 европейских языков,
линтер и браузерные гейты. В v7 добавлен интеллектуальный импорт произвольных
математических моделей: LaTeX, MathML, AsciiMath, JSON, CSV/TSV, Python, MATLAB,
Mathematica, Modelica, SBML, CellML, Jupyter и DOCX; парсер сам определяет семейство,
переменные, параметры, диапазоны и единицы, показывает уверенность и диагностику и
никогда не исполняет загруженный код. Достаточно открыть `index.html` или `atlas.html`;
для живых данных запустите `server/entsoe-proxy.py` с `ENTSOE_API_KEY`.
