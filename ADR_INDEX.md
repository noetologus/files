# Architecture Decision Records

Status: accepted for the U3VE v2.0 prototype unless stated otherwise.

## ADR-001 — AI is not the source of mathematical truth

**Context.** A generative model can invent a plausible formula, a wrong domain or a fake
validation result.
**Decision.** The runtime computes from a parsed model description. The planner may suggest a
view, but the mathematics comes from the AST and the deterministic adapter.
**Consequences.** Reproducible results; no hidden hallucinated equations; the composer can
still accept user input because it is parsed and validated.

## ADR-002 — Parse, never eval

**Context.** Evaluating a user-supplied formula with `eval` or `new Function` is a code
execution hole and makes provenance impossible.
**Decision.** `expr.js` implements a tokenizer, a Pratt parser and a closure-based evaluator
over an explicit AST.
**Consequences.** No `eval`/`Function` in the codebase; every symbol is known; errors are
reported as parse warnings; the supported grammar is deliberately small.

## ADR-003 — Compute before geometry

**Context.** Mixing numerical work into render loops makes results untestable and couples the
renderer to each mathematical family.
**Decision.** Adapters produce scene primitives, chart views, indicators, samples and metadata.
The renderer consumes only those primitives.
**Consequences.** A WebGL or SVG renderer can be added without touching the mathematics; the
scene specification is exportable and testable.

## ADR-004 — One adapter per family

**Context.** A single generic renderer cannot serve height fields, phase portraits, graphs and
bifurcation diagrams well.
**Decision.** Each family has a planner rule and a runtime adapter with a shared result shape.
**Consequences.** Adding a family is a bounded change; the support matrix can state exactly
what is implemented.

## ADR-005 — Z-buffer for closed meshes, painter for open surfaces

**Context.** Depth-sorting quads is adequate for height fields but produces artefacts for
closed isosurfaces and interpenetrating geometry.
**Decision.** Meshes with `zbuffer: true` go through a triangle rasterizer with an inverse-depth
buffer. Open surfaces keep the painter path.
**Consequences.** Closed implicit surfaces are solid and correctly occluded; the z-buffer path
costs an `ImageData` allocation and a dilation pass; backface culling is disabled there because
the z-buffer already resolves visibility and culling an inconsistently wound triangle creates
holes.

## ADR-006 — Tetrahedral marching with ordered quads

**Context.** A naive 2–2 tetra split triangulates the four intersection points in discovery
order, producing overlapping or missing triangles.
**Decision.** For a four-point split, order the points around their centroid in the tetra plane,
then triangulate the quad. The closed-surface mesher is checked for boundary and non-manifold
edges.
**Consequences.** The sphere and torus meshes are watertight (zero boundary edges); the gyroid
is watertight internally and open only where it meets the sampling box.

## ADR-007 — Data-driven families are first-class

**Context.** Graphs, regression, matrices and probability models do not always have a scalar
expression.
**Decision.** The analysis and validation engines treat “no scalar expression” as a valid
data-driven state, not a failure. The validation check is marked not applicable instead of
warning.
**Consequences.** The UI does not cry wolf on 13 models; the support matrix still states the
actual limitations.

## ADR-008 — Client-only, no backend

**Context.** The deliverable is a portable demonstration.
**Decision.** Vanilla JavaScript, canvas 2D, `localStorage`, no network calls, no build step.
**Consequences.** Open `index.html` or serve statically; no data leaves the machine; no
server-side validation or persistence.

## ADR-009 — Honest support matrix and visible validation

**Context.** A demo that hides its limits is not a trustworthy engineering artefact.
**Decision.** Every family row states status, visualizers, controls, compute, limitations and
validation. The validation tab exposes raw reference samples and performance.
**Consequences.** Some limitations are visible in the UI (finite grid, fixed-step RK4, 2×2
matrices); this is intentional.

## ADR-010 — Cache-busted static assets

**Context.** Editing `assets/*` while the browser holds an old module produces confusing
results during development.
**Decision.** `index.html` appends `?v=N` to every local script and stylesheet; bump `N` after
a change.
**Consequences.** Reliable reloads; a manual version bump is part of the workflow.

## v4 ADRs

### ADR-011 — Catalog is a tree, not a flat list

**Context.** A lab node has 38 models; a flat list does not scale and hides formulas.
**Decision.** Render `node → family → model` as a collapsible tree with search, filters,
favorites, recents and inline formulas. The renderer is pure; state lives in `app.js`.
**Consequences.** More DOM and CSS, but navigation is predictable and testable. Empty
branches disappear, and search temporarily expands every matching branch.

### ADR-012 — One motion contract for every family

**Context.** v3 had `State.sim.motion` for `sim` and `State.sim.sweep` for other families.
**Decision.** `State.sim.motion: Record<paramId, boolean>` is the only target selection.
`State.sim.sweep` remains a legacy fallback for old experiments.
**Consequences.** Any model can animate several parameters. The UI has one mental model.

### ADR-013 — Surface axis is not a motion target

**Context.** v3 chose `editable[1]` for both the holo surface axis and the default motion.
The surface therefore did not deform; only the cursor line moved.
**Decision.** `analysis.surfaceParam` and `analysis.defaultMotion` are separate. For `sim`
they are different by construction. `runtime-sim` samples the surface along `surfaceParam`
and reports `holoMeta.deforms`.
**Consequences.** The user sees real deformation. The UI must explain when a selected target
is the surface axis; `U3VE.SimTargets.explain` returns that hint.

### ADR-014 — Host-side bridge and custom element

**Context.** The host had to copy `postMessage` code and guess when the stand was ready.
**Decision.** Ship `assets/integration/u3ve-bridge.js` with `createUrl`, `connect`, `mount`,
`defineElement`, a controller and `<u3ve-stand>`. The bridge depends only on the protocol.
**Consequences.** One script and one element are enough for integration. Commands are queued
until `u3ve:ready`, so the host does not race the iframe.

### ADR-015 — Baseline ghost instead of “magic” deformation

**Context.** A moving 3D surface without a reference is hard to judge.
**Decision.** When parameters differ from their defaults, `runtime-sim` adds an amber dashed
surface at default values. `holoMeta.baseline` reports it.
**Consequences.** The user can compare current and default shapes. The ghost is lines only, so
it does not hide the main surface or the cursor lines.

### ADR-016 — One declarative config for host integration

**Context.** v4 exposed many small messages (`setNode`, `setModel`, `setParams`, …). A host
with custom models and data had to sequence them and know internal ids.
**Decision.** Add `u3ve:applyConfig`, which applies models, nodes, brand, theme, feature flags
and start state in one message. `U3VE.Universal.mount()` builds that config and sends it.
**Consequences.** A host can integrate with one script and one object. Individual messages
remain for live updates; `applyConfig` is additive, not a replacement.

### ADR-017 — Data adapters produce ordinary ModelSpecs

**Context.** “Any data” must not create a second runtime or a parallel chart path.
**Decision.** `U3VE.Data` converts CSV/JSON/rows/series/URLs into the existing `data` family
ModelSpec. Categorical `x` is indexed and preserved in `data.xLabels`.
**Consequences.** The same analysis, chart, 3D-surface, validation and state pipeline works
for host data. No new runtime family and no server dependency.

### ADR-018 — Mutable registries behind explicit methods

**Context.** Universal integration needs to replace the built-in catalog and nodes at runtime.
**Decision.** Add `U.Catalog.register/replace` and `U.Nodes.replace/add/remove`. They mutate
the existing arrays in place so existing references stay valid.
**Consequences.** Hosts can start from only their own models or mix built-ins through
`include[]`. `addModel` and deep links keep working because `U.Catalog.byId` is updated.

## ADR-013 — Nexus: typed ontology instead of free formulas

**Context.** v12 could solve an equation bank but did not know what a bus, a port or a
component unit was.
**Decision.** Add `assets/nexus/ontology.js` with typed components, ports, parameters,
states and local equations; the assembler derives balances from topology.
**Consequences.** Fewer hand-written equations and earlier domain/unit errors; the
ontology is deliberately limited to energy nodes.

## ADR-014 — Typed ports: domain + role + unit

**Context.** A generator output and a load input are not the same mathematical object.
**Decision.** Every port carries `domain`, `role` (`flow`/`potential`), `unit` and
`quantity`; balances sum flows and equalise potentials.
**Consequences.** Domain mismatches are rejected; flow-to-flow without a bus is diagnosed;
`Line` uses `p_b = -p_a`.

## ADR-015 — Bond-graph semantics without a bond-graph editor

**Context.** A full bond-graph editor is a separate product; an energy node still needs
explainable signs and efficiencies.
**Decision.** Use `potential`/`flow` pairs (theta/p, T/q, price/f) as the minimal
bond-graph semantics.
**Consequences.** Transparent balances; no full port-Hamiltonian state-space; the limit is
documented in TZ and AUDIT.

## ADR-016 — A fit is a plan over data rows, not over equations

**Context.** `leastSquares` built one residual per bank equation. For a bank coming from the
Atlas, a series symbol (`P_t`, 24 points) collapses to a non-number when evaluated once, so the
Jacobian against the parameters was identically zero: every data-driven fit was structurally
incapable of converging, no matter how much data existed. Worse, the resulting zero cost read as
a perfect fit.
**Decision.** Introduce `ModelGraph.residualPlan(bank, scope)`, which separates the two
ontologically different kinds of equation: a **law** (`y = a*x + b`, asserted at every
observation) unrolls into one residual per data row, with the row's abscissa bound as data and
not as a free variable; an **aggregate** (`E = sum(t,0,23, P_t*dt)`) already collapsed the series
into a number and stays a single residual. Unevaluable rows are masked and counted
(`rows_dropped`), never allowed to poison the whole Jacobian. `trusted` now requires evaluated
rows, `rank > 0`, **and** full coverage.
**Consequences.** Fitting against Atlas data is possible and reproducible; a partial fit is
reported with `coverage` and `why = partial-data` instead of being displayed as a solution. The
kernel gained a concept ("residual plan") that must be kept consistent with any new ingestion
channel: a channel that cannot say whether its equation is a law or an aggregate cannot be
fitted, only solved.

## ADR-017 — schemaVersion stays 13.0 while version moves to 14.0

**Context.** v14 added an ingest channel, a residual plan and a fit layer. The open question was
whether saved v13 workspaces must be migrated.
**Decision.** Keep `schemaVersion: "13.0"`. Nothing in the codebase reads it as a migration
condition, and every v14 addition is derived at run time from the bank (diagnosis, fit, coverage)
rather than persisted state; a v13 file loads and gains the new layers without loss or rewrite.
**Consequences.** Older exports remain valid. Bumping the schema without a reader would be noise;
the schema version moves only when a field is renamed, removed, or changes meaning — at which
point a loader branch becomes mandatory.

### ADR-016 — A decision problem is compiled, not parsed as an equation

See `ADR_016_PROBLEM_COMPILATION.md`. Status: proposed (v17). Two thirds of the French atlas
(655 of 1010 math nodes) are optimization statements, not equations; the bank treats them as
rows, so identifiability reports a parser gap as a modelling gap.

## ADR-017 — three.js r160 stays vendored

See `ADR_017_THREE_VENDORING.md`: the UMD build is pinned for offline use; only its own deprecation notice is filtered.
