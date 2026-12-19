# Architecture

## 1. Purpose

U3VE must answer a single question for any mathematical model: *what is the most honest
visualization of this object, and what can the user safely change?* The architecture is built
around one rule: **mathematics is computed before geometry, and geometry is computed before
pixels**. The renderer receives scene primitives and has no knowledge of calculus, statistics
or physics.

## 2. Pipeline

```
INPUT MODEL
  -> NORMALIZE          model description, defaults, provenance
  -> PARSE AST          tokenizer + Pratt parser; no eval, no Function
  -> ANALYZE            variables, parameters, ranges, assumptions, confidence
  -> CLASSIFY           choose a family adapter
  -> SYNTHESISE         (synthesis) bank -> equations -> explicit/implicit solve
  -> PLAN               primary + secondary views, controls, camera, explanation
  -> SYNTHESISE CONTROLS ordered, typed, ranged controls
  -> SCENE SPEC         exportable JSON contract
  -> COMPILE            bind AST closures and parameters
  -> EXECUTE            family adapter -> scene primitives, views, indicators, samples
  -> VALIDATE           pass / warn / fail checks independent of appearance
  -> RENDER             2D chart canvas + 3D scene canvas
  -> EXPERIMENT         save / compare / export parameter scenarios
```

Every stage is pure data in, pure data out. No stage reaches back into the DOM, except the
final renderers.

## 3. Mandatory contracts

| Contract | Contents | Produced by | Consumed by |
|---|---|---|---|
| `ModelDescription` | family, expressions, variables, parameters, data, provenance | catalog / composer | analysis, planner |
| `Expression AST` | typed nodes, variables, functions, dependencies | `expr.js` | analysis, runtime |
| `VisualizationPlan` | primary, secondary, controls, camera, confidence, explanation | `planner.js` | app, validation |
| `ControlDefinition` | id, label, type, range, step, unit, priority, visibility | `analysis.js` | controls, runtime |
| `SceneSpecification` | meshes, lines, points, panels, bounds, axes, validation, provenance | app / runtime | renderer, export |
| `ComputeAdapter` | `family -> { scene, views, indicators, samples, warnings, meta }` | `runtime*.js` | app, validation |
| `SimulationSpec` | `duration, steps, cursor, series, stacked, radar, drivers` | model | runtime-sim, app |
| `NodeRegistry` | `node -> { label, accent, models }` | nodes.js | app, embed host |

The scene specification is the boundary between mathematics and graphics. It is exportable
from the UI and is the object a different renderer (WebGL, SVG, a report) would consume.

## 4. Module map

| File | Responsibility |
|---|---|
| `index.html` | shell, header, rails, stage, charts, tabs, modals |
| `assets/app.js` | application state, catalog rendering, live stand, tabs, experiments, URL hash |
| `assets/composer.js` | model ingestion form, preview, custom model creation, support matrix, architecture modal |
| `assets/ingest/*.js` | v7 arbitrary-input ingestion: detection, notation conversion, MathML/SBML/CellML, DOCX/OMML, inference, confidence and diagnostics |
| `assets/expr.js` | tokenizer, Pratt parser, AST evaluator, constants, functions |
| `assets/models/catalog.js` | 38 built-in mathematical model descriptions plus 1 equation-bank demo and family metadata |
| `assets/models/energy.js` | 6 domain simulation models for energy, mobility and heat nodes |
| `assets/models/nodes.js` | node registry: node -> model ids, labels, counts |
| `assets/engine/planner.js` | family classification, primary/secondary views, camera, confidence |
| `assets/engine/analysis.js` | independent variables, state variables, parameters, domains, assumptions, warnings |
| `assets/engine/runtime.js` | explicit, parametric, implicit 2D, implicit 3D, vector field adapters |
| `assets/engine/runtime2.js` | ODE, iterative map, optimization, probability, matrix, graph, regression, data |
| `assets/engine/runtime-sim.js` | simulation scenario adapter: named outputs over a time cursor, dependency order, line/stacked/radar/bar/scatter |
| `assets/synth/bank.js` | equation-bank grammar, symbol roles, ranges, constraints, datasets, projection matrix |
| `assets/synth/solver.js` | explicit topological solve + damped Newton for square implicit systems |
| `assets/synth/synth.js` | bank runtime: grid sampling, scene/views, `interp`, ModelSpec handoff |
| `assets/synth/presets.js` | algebra, nonlinear, five-variable, fragment and Atlas energy banks; demo install |
| `assets/synth/ui.js` | Synthesis Studio wiring (bank, projections, scene, SVG, tables, diagnostics) |
| `assets/engine/validation.js` | parse/symbol/range/finite/reference/plan/performance checks |
| `assets/render/scene3d.js` | camera, projection, painter path, z-buffer rasterizer, lighting, grid |
| `assets/render/canvas2d.js` | 2D view dispatcher and axes |
| `assets/render/charts.js` | line, scatter, bar, heatmap, contour, bifurcation, phase, cobweb, graph, transform |
| `assets/style.css` | design tokens and layout |

Load order in `index.html`: `expr.js`, `planner.js`, `analysis.js`, `runtime.js`,
`runtime2.js`, `runtime-sim.js`, `validation.js`, `catalog.js`, `energy.js`, `nodes.js`,
`charts.js`, `canvas2d.js`, `scene3d.js`, `ingest-syntax.js`, `ingest-xml.js`,
`ingest-parse.js`, `ingest-infer.js`, `ingest-docx.js`, `ingest.js`,
`synth/bank.js`, `synth/solver.js`, `synth/synth.js`, `synth/presets.js`,
`app.js`, `composer.js`. `synthesis.html` loads the same math/runtime modules plus
`synth/ui.js` and `synth/synth.css`; it does not load the full app shell.

## 5. Mathematical core

* **Parser** — a tokenizer and a Pratt parser produce a typed AST. Supported operators include
  `+ - * / ^`, unary minus, comparisons and parentheses. Functions include `sin cos tan asin
  acos atan sinh cosh tanh exp log sqrt abs min max pow floor ceil round sign` and constants
  `pi e`.
* **Evaluator** — the AST is compiled to a closure over a scope object. There is no `eval`
  and no `new Function`.
* **Explicit surfaces** — CPU grid sampling, quad mesh, height colour map, marching squares
  contours, a 1D slice.
* **Parametric surfaces** — CPU parameter grid, mesh, projections, area estimate.
* **Implicit curves** — marching squares on a sampled `F` field.
* **Implicit surfaces** — tetrahedral marching on a sampled `F(x,y,z)` grid. The cube is split
  into six tetrahedra; a tetra with a 2–2 sign split produces a planar quad. The quad is
  ordered around its centroid before triangulation, which makes the mesh watertight
  (verified: sphere and torus have zero boundary edges).
* **Vector fields** — field sampling, magnitude surface, arrows, RK4 streamlines,
  divergence/curl at the centre.
* **ODE** — fixed-step RK4, 3D trajectory, phase portrait, time series, direction field.
* **Iterative maps** — iteration, cobweb, bifurcation sweep, Lyapunov estimate.
* **Optimization** — damped Newton with a numerical Hessian and backtracking line search;
  projection restores feasibility for `g(x,y) <= 0`. The UI parameter is the step scale.
* **Probability** — closed-form normal, mixture and bivariate normal; seeded sampling;
  numerical integral check.
* **Matrix** — 2×2 analytic eigen-decomposition, transform plane, heatmap, spectrum.
* **Graph** — deterministic force-directed layout, adjacency heatmap, PageRank.
* **Regression** — linear least squares, residuals, SSE landscape.
* **Simulation scenarios** — expressions with named outputs are evaluated over a time-like
  cursor. Outputs may depend on other outputs; the adapter topologically sorts them before
  evaluation. Views: multi-series line, stacked area, radar (normalised current vs baseline),
  unit-grouped bar snapshot and scatter. Drivers toggle series; the time cursor is shared.
* **Equation-bank synthesis** — fragments are parsed into symbols and equations. Explicit
  equations are topologically ordered; a square implicit block is solved by a damped Newton
  method with a numerical Jacobian. Constraints filter grid points; failures become holes,
  never zeroes. Datasets are interpolated with `interp(name, x)`. The result is projected
  into `surface3d`, `heatmap`, `contour`, `line` and `parallel`, then converted to a normal
  `synthesis` ModelSpec for the main stand.
* **Node registry** — a node owns several models. Switching a model rebuilds analysis,
  controls, ranges, units, views, validation and simulation state.
* **Ingestion** — the composer accepts arbitrary text and files through `U3VE.Ingest`:
  LaTeX, AsciiMath, MathML, SBML, CellML, Modelica, Python, MATLAB, Mathematica, JSON,
  CSV/TSV, Jupyter, DOCX and plain text. The deterministic contour converts notation,
  extracts declarations/data, infers family/parameters/domains, compiles every expression
  with `Expr.tryCompile`, normalizes through `U3VE.Catalog.normalize` and reports
  confidence/diagnostics. Uploaded code is never executed; OCR/PDF/LLM is an adapter hook.

## 6. Rendering

`scene3d.js` has two paths:

1. **Painter path** for open meshes (explicit surfaces, parametric surfaces). Faces are
   projected, depth-sorted and drawn back to front. It is fast and adequate for height fields.
2. **Z-buffer path** for closed meshes (`zbuffer: true`, implicit surfaces). Triangles are
   rasterized into an `ImageData` buffer with an interpolated inverse depth. The buffer is
   dilated twice to close sub-pixel seams, then composited onto the canvas. Backface culling
   is deliberately disabled for this path: the z-buffer resolves occlusion, and culling an
   inconsistently wound triangle would punch a visible hole.

Lighting uses a fixed key direction; closed meshes carry per-vertex gradient normals from
the isosurface extractor. The camera applies yaw, pitch, zoom and translation; the pitch sign
is chosen so positive `z` is up on screen.

2D charts are drawn by `charts.js` on a normal canvas. Each view declares its own axes,
labels, colour scale and optional path/overlay. The chart layer has no mathematical logic.

## 7. State and persistence

* `u3ve.custom.v2` — custom models created in the composer (plain JSON, no functions).
* `u3ve.experiments.v2` — saved experiments (model id + parameter values).
* URL hash `#node=<node>&model=<id>` selects a node and model; `?v=N` is a cache-busting
  version; `?embed=1` hides the global shell for iframe embedding.
* No server, no accounts, no network requests.

## 8. Error handling

Adapters never throw into the render loop. They return an empty result with a warning when an
expression is missing or produces no finite values. The stage shows a placeholder only when
there is no scene and no z-buffer mesh. Validation reports warnings; it never silently
upgrades a failure to a pass.

## 9. Performance

* Grid sizes are model-controlled (48–56 for explicit, 22–24 for implicit, 48 for ODE).
* Compute budget: pass below 400 ms, warn below 900 ms, fail above. The gyroid is the heaviest
  implicit model at roughly 220–300 ms on the reference machine.
* The z-buffer is allocated at device pixel ratio, capped at 2.
* No animation loop runs when the page is hidden; auto-rotation is a single `requestAnimationFrame`
  chain owned by the scene renderer.

## 10. Security

No `eval`, no `Function`, no remote scripts, no analytics. The only optional external request
is a Google Fonts stylesheet; the UI falls back to local font stacks when it is blocked. User
input is parsed, not executed. The model composer can only build the data shapes the adapters
expect.

## 11. Extension points

* new model: add a description to `catalog.js`;
* new family: add a planner rule, an adapter in `runtime*.js`, a validation sample and a
  support-matrix row; see `ADAPTER_DEVELOPMENT_GUIDE.md`;
* new view type: add a renderer in `charts.js` (2D) or a primitive kind in `scene3d.js` (3D);
* new persistence: extend `app.js` with a versioned key and a migration.

## 12. Known limits

Finite grids miss features thinner than a cell; RK4 is fixed-step; optimization is local;
matrix support is 2×2; graph layout is heuristic; probability support is a curated set.
These are stated in the support matrix and the validation panel rather than hidden.

## v4 product layer

v4 does not rewrite the mathematical core. It adds a product layer and fixes the contracts
that the v3 audit found ambiguous.

```
HOST (energyholland3.progs.pro, Atlas, any site)
  assets/integration/u3ve-bridge.js   host SDK, <u3ve-stand>
  assets/integration/energyholland3.js host context -> node/model
        │  u3ve:* messages
STAND (index.html, u3ve-standalone.html)
  UI layer
    assets/ui/catalog.js       pure node -> family -> model tree renderer
    assets/ui/sim-targets.js   pure target selection logic
    assets/app.js              state, events, stage, tabs, persistence
  Analysis layer
    analysis.js   variables, parameters, surfaceParam, defaultMotion, targets
    planner.js    family -> visualization composition
    validation.js independent checks
  Runtime layer
    runtime.js / runtime2.js / runtime-sim.js
    runtime-sim builds the surface along surfaceParam, the baseline ghost and holoMeta
  Render layer
    scene3d.js / holo3d.js / canvas2d.js / charts.js
```

Two roles are now explicit:

* `analysis.surfaceParam` — the parameter on the Y axis of the holo surface;
* `analysis.defaultMotion` — the parameters that move during Play.

For every `sim` model they are different by construction. The runtime receives
`simState = { cursor, active, motion, surfaceParam, compareBaseline }` and returns
`holoMeta = { cursor, surfaceParam, surfaceLabel, motion, deforms, baseline, axes, ... }`.

Catalog state is not kept in the renderer. `assets/ui/catalog.js` is a pure function of
`{ nodes, families, modelsFor, query, filter, openNodes, openFamilies, favorites, recents }`.
`app.js` owns that state and persists it in `localStorage` under `u3ve.catalog.v4`.

The bridge is deliberately host-side. It knows only the message protocol; it does not import
`app.js`, `analysis.js` or any runtime module.


## v10 data layer

```
assets/data/ontology.js   units, dimensions, time, canonical envelope
assets/data/core.js       CSV/TSV/JSON/NDJSON/Data Package/CSVW -> Dataset
assets/data/streams.js    SSE / WebSocket / polling / MQTT adapter, ring buffer
assets/data/binding.js    observed overlay, unit conversion, calibration
assets/data/entsoe.js     ENTSO-E XML -> canonical Dataset -> ModelSpec
assets/ui/data-panel.js   upload / URL / stream UI
```

The canonical `u3ve.dataset/1.0` envelope is the boundary: parsers and transports
produce it, `DataCore.toModel` consumes it, and the renderer never sees a source
URL, an API key or a raw XML document. `DataCore.domain` and per-unit views make
axes a function of observed values. The host SDK adds `loadDataset`,
`updateDataset`, `bindDataset`, `connectStream`, `disconnectStream`,
`setDataWindow` and `setAxisDomain`.


## v11 accessibility, data safety and security

- `assets/ui/a11y.js` provides a dependency-free focus trap. Both the main modal
  and the data modal use it; Escape restores focus to the opener.
- Tabs expose `role=tab`, `aria-selected` and arrow/Home/End navigation.
- Charts carry `role=img`, `aria-label` and `<title>`; canvas has an accessible
  label; toast is a polite live region.
- Mobile ≤900 px switches the catalog from a clipped horizontal strip to a
  vertically scrollable list.
- `DataCore` now parses thousands/currency/accounting numbers, supports more
  date formats and units, validates canonical datasets, exports schema.org
  JSON-LD and quotes CSV cells (including formula injection neutralization).
- Public pages carry a restrictive CSP. The ENTSO-E proxy binds to loopback by
  default, sends security headers, caps responses/cache and emits CORS only when
  `ALLOW_ORIGIN` is configured.


## v13 Nexus typed model assembly

```
nexus.html
  assets/nexus/ui.js          graph editor, inspector, results, analysis
  assets/nexus/charts.js      SVG charts
  assets/nexus/presets.js     NL 2030 / microgrid / heat / blank
  assets/nexus/units.js       SI dimensions, units, equation checks
  assets/nexus/ontology.js    typed components, ports, params, states, equations
  assets/nexus/typed.js       u3ve.nexus/1.0 IR and normalization
  assets/nexus/assembler.js   graph -> equations/symbols/constraints/datasets
  assets/nexus/structure.js   matching, DM, Pantelides, Tarjan/BLT
  assets/nexus/dae.js         backward Euler + damped Newton
  assets/nexus/analysis.js    sensitivity, identifiability, Monte Carlo
  assets/nexus/conflicts.js   provenance and minimal conflict sets
  assets/nexus/extract.js     deterministic text candidates
  tools/build-nexus-standalone.py  portable single-file build
```

The dependency direction is one-way: UI → presets → typed IR → assembler → structure →
DAE/analysis/conflicts. The renderer never computes physics; the solver never reads the DOM.
`NexusAssembler.assemble(model)` is the only bridge from the graph to equations.

A typed model is a bipartite object: components own ports; connections join ports. The
assembler adds:

* one balance per bus, summing `flow` ports;
* one constitutive equation per component output;
* connection equations for potential equalities;
* line equations (`p_a = b*(theta_a-theta_b)`, `p_b = -p_a`);
* storage derivative and SOC-aware policy; aggregate policies include only flows
  connected to a bus;
* constraints for capacities, SOC and CO2.

The structural layer treats states as known and derivatives as unknowns, which is the
standard index-1 convention. It refuses high-index systems instead of guessing. The DAE
layer is backward Euler with a numerical Jacobian and a Levenberg–Marquardt fallback.

`NexusConflicts.detect` groups equations by definition target, excluding balance,
connection and reference equations; this avoids false duplicate conflicts on shared
potentials. It returns a minimal-ish conflict set by deletion.

`NexusExtract` is deliberately not an LLM-first path. It extracts candidates, and the same
typed checks run after the user applies them. An optional `U.NexusExtract.llm` adapter may
only add candidates with `source: "llm"`.
