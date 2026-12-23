# U3VE v30.3 — Workbench M3: X-RAY, units and Solver handoff

The M3 control-test defects in `workbench.html` and its Solver handoff are
closed. The release keeps the M2 surface and adds no server dependency.

## Fixed

1. **X-RAY labels at zoom.** Labels no longer collide in a column. The layout
   keeps a deterministic 18 px row pitch and rebuilds the SVG node group on every
   render, so selecting or zooming cannot stack duplicate `<text>` nodes. Positions
   are a pure `U3VE.Xray.positions()` result, covered by `wb-m3`.
2. **Inspector selection.** Every X-RAY equation and symbol node carries the
   address the Journal understands (`eq:…`, `sym:…`, or
   `comp:<id>.param:<key>`). Clicking a node fills `03 · INSPECTOR` with the
   formula, role, value, unit, source layer and override history. `Edit in layer`
   writes the selected fragment/parameter through `Journal op:"set"`; generated
   component equations explain that they must be edited through their parameters.
3. **`[unit]` in `＋ ADD LAYER`.** `P [kW] = 5000` now parses as a typed value,
   stores `unit:"kW"` and reaches `04 · GATES`. A literal right-hand side carries
   the left-side scale; a compound mismatch such as `P_link [kW] = P_test2` with
   `[MW]` is refused as `UNIT-SCALE-MISMATCH`.
4. **Solver export.** `Open in Solver` now resolves `interp(...)` profile terms
   to capacity factors or dataset means, closes battery states, emits ODE time and
   initial lines, and opens Solver in `simulate` (or `optimize` when the aggregate
   has an objective). The exported microgrid runs to a verified certificate in
   both Solve and Simulate.
5. **Layer badges and mode.** Layer rows show the actual layer id (`L0`, `L1`, …)
   instead of a hard-coded fidelity badge, and the handoff selects the mode from
   the compiled model rather than always asking for Solve.

## Supporting fixes

- `SolverCore` accepts both `@dt 1` and `@dt = 1`, and does not treat a comparison
  inside `if(...)` as a bare constraint.
- `NexusUnits.checkEquation` compares the scale of two simple symbols, so kW vs
  MW across an equation is a conflict even when the dimensions match.
- The Workbench brand and package version are `30.3`.

## Evidence

- `node tests/test_v302_m3.js` — 23 checks, including Solve/Simulate
  certificates, `[unit]` parsing, X-RAY targets/spacing and unit clashes.
- `bash tools/gates.sh --fast` — full node and packaging gate set.
- Browser probes: node click fills the inspector; zoom keeps 52 nodes; a `[kW]`
  layer passes units; `Open in Solver` opens Simulate and returns
  `verdict: verified` after Run.

## Archives

- `u3ve-model-stand-v30.zip` (base)
- `u3ve-solver-plus-v30.zip` (HiGHS embedded)
