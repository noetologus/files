# Adapter Development Guide

This guide adds a new mathematical family to U3VE. The contract is small: a planner rule,
an analysis shape, a runtime adapter and a validation sample.

## 1. Describe the model

Add a model to `assets/models/catalog.js`:

```js
{
  id: "example-family",
  family: "example",
  title: "Example model",
  description: "One sentence that explains the object.",
  expressions: [{ id: "f", text: "a*sin(x)", label: "f" }],
  independent: ["x"],
  parameters: {
    a: P("Amplitude", 0.1, 2, 0.01, 1, "", "Geometry", 0.9)
  },
  sources: ["Where the model comes from"]
}
```

`P(label, min, max, step, value, unit, group, priority)` is the parameter helper. The default
must be inside the range.

## 2. Add the plan rule

In `assets/engine/planner.js`, classify the family and declare the primary view:

```js
if (family === "example") {
  primary = { type: "line", title: "Example series" };
  secondary = [{ type: "scatter", title: "Samples", why: "..." }];
  camera = null;
  confidence = 0.9;
}
```

The plan must be explainable in one sentence per view. `validation.js` will check that the
primary type appears in the result.

## 3. Analysis

`assets/engine/analysis.js` usually needs no change if the model declares `independent`,
`state` and `parameters`. If the family has special roles (a control parameter for a map, a
time variable for an ODE), add them there. Ranges inferred from the model must be marked
`inferred` and reported as an assumption.

## 4. Runtime adapter

Add a function in `runtime.js` or `runtime2.js`:

```js
families.example = function (model, analysis, params) {
  var fn = utils.compiled(model, "f");
  if (!fn) return utils.empty("example", ["No expression f found."]);
  var sc = utils.baseScope(analysis, params);
  var x = utils.linspace(-5, 5, 200);
  var y = x.map(function (xv) { return fn(utils.merge(sc, { x: xv })); });

  var view = {
    id: "main", type: "line", title: "f(x)",
    x: x, series: [{ label: "f", data: y, color: "#5ef2ff", fill: true }],
    xLabel: "x", yLabel: "f"
  };

  return {
    family: "example",
    scene: null,
    views: [view],
    indicators: [{ label: "max", value: Math.max.apply(null, y), dec: 3, tone: "accent" }],
    samples: [{ label: "f(0)", expected: 0, actual: fn(utils.merge(sc, { x: 0 })), tolerance: 1e-9 }],
    warnings: [],
    meta: { computeMs: 0 }
  };
};
```

The result shape is mandatory: `{ scene, views, indicators, samples, warnings, meta }`.
`app.js` sets `meta.computeMs`; adapters should leave it at 0 or measure their own work.

## 5. Scene primitives

If the family is 3D, return a `scene`:

```js
scene = {
  meshes: [{ vertices: [[x,y,z], ...], faces: [[i,j,k], ...], colorMode: "lit", opacity: 1, zbuffer: true }],
  lines: [{ points: [[x,y,z], ...], color: "#ffb15c", width: 2 }],
  points: [{ points: [[x,y,z]], color: "#3ddc97", size: 4 }],
  bounds: utils.bbox(vertices),
  axes: { x: "x", y: "y", z: "z" },
  autoRotate: true
};
```

Use `zbuffer: true` only for closed meshes. The painter path is better for height fields.
For closed meshes, provide `normals` per face or per vertex; otherwise the renderer computes
geometric normals.

## 6. Views

A 2D view must declare `type` and the data the renderer expects. See `charts.js` for the
supported shapes: `line`, `scatter`, `bar`, `heatmap`, `contour`, `bifurcation`, `phase`,
`cobweb`, `graph`, `transform`. Add a new type there if needed; keep the renderer free of
mathematics.

## 7. Validation

Declare at least one reference sample. Prefer a value that can be computed independently:
an analytic value, a symmetry, a conservation law, a normalization, or a convergence check.
`mode` is `abs` by default; use `max` / `min` for inequalities.

## 8. Indicators and meta

Indicators are user-facing numbers with a label, value, decimals and an optional tone
(`accent`, `green`, `warm`, `pink`). Meta carries grid size, step count, iterations, etc.
Do not put a number in an indicator that the runtime did not compute.

## 9. Register the family

* add a row to the composer support matrix (`assets/composer.js`);
* add the family and model to `MODEL_SUPPORT_MATRIX.md`;
* add a representative hash to `TEST_STRATEGY.md`;
* add a smoke case to `tools/smoke.js`.

## 10. Test

```bash
node --check assets/engine/runtime2.js
node tools/smoke.js
```

The sweep must end with `warn 0 fail 0`. Then open the model in the browser, move a slider,
switch surface/wire, and check the Validation tab.

## Common pitfalls

* **NaN leaks** — filter non-finite samples; return `empty` when nothing is finite.
* **Wrong up axis** — U3VE uses `z` up; the camera pitch sign is chosen for that.
* **Holes in closed meshes** — never triangulate a four-point tetra split in discovery order;
  order the quad around its centroid (see `isosurfaceTetra`).
* **Culling holes** — the z-buffer path must not cull inconsistently wound triangles; it relies
  on depth, not winding.
* **`eval`** — never add it. Use `utils.compiled`.
* **Cache** — bump `?v=N` in `index.html` after editing any asset.

## v4: host adapters

A host adapter is now a small mapping layer on top of `U3VE.Bridge`:

```js
var ctrl = U3VE.Bridge.mount("#stand", {
  src: "/atlas/u3ve-standalone.html",
  node: "energy",
  model: "sim-energy-day",
  context: "Rotterdam Grid"
});
```

The adapter should only:

1. read the host context (path, search, title, data attributes);
2. map it to `{ node, model, treeNode, context, params }`;
3. call `U3VE.Bridge.mount`, `U3VE.Bridge.connect` or `U3VE.EH3.open`;
4. listen to `u3ve-ready`, `u3ve-state`, `u3ve-ack`, `u3ve-error`.

It must not import stand internals or parse model formulas. `assets/integration/energyholland3.js`
and `integration/energyholland3.progs.pro.json` are the reference implementation.
