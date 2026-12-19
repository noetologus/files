# Model Support Matrix

A family is marked **implemented** only when analysis, planning, controls, runtime, validation
and a renderer all exist. A beautiful picture without a working runtime is not support.

| Family | Status | Visualizers | Controls | Compute | Limitations | Validation |
|---|---|---|---|---|---|---|
| Explicit function `z=f(x,y)` | implemented | 3D surface, contours, 1D slice | sliders, integers | CPU grid sampling | fixed grid; no adaptive refinement | fixtures + finite sampling |
| Parametric surface / curve | implemented | mesh, space curve, projections | sliders | CPU parameter grid | fixed parameter grid | bbox + area estimate |
| Implicit curve `F(x,y)=0` | implemented | contour, `F` height field | sliders | marching squares | grid resolution limits thin features | `|F|` at contour midpoints |
| Implicit surface `F(x,y,z)=0` | implemented | isosurface, slice | sliders | tetrahedral marching | sampled grid, not an exact CAD kernel | `|F|` at triangle centroids |
| Vector field | implemented | magnitude surface, arrows, streamlines, heatmap | sliders | CPU field sampling + RK4 streamlines | planar fields only | divergence / curl diagnostics |
| Dynamical system (ODE) | implemented | 3D trajectory, phase portrait, time series, field | initial state, parameters, horizon | fixed-step RK4 | no adaptive or stiff solver | `dt` vs `dt/2` comparison |
| Iterative map | implemented | bifurcation, cobweb, sequence | control parameter, `x0`, `n` | iteration + parameter sweep | finite parameter sampling | Lyapunov estimate |
| Optimization | implemented | landscape, contours + path, convergence | start, step scale, iterations | damped Newton + backtracking | local method; numeric Hessian | gradient norm + feasibility |
| Probability / statistics | implemented | density, histogram, sample cloud, joint surface | distribution parameters | closed-form densities + seeded sampling | normal, mixture, bivariate; custom density partial | numerical integral ≈ 1 |
| Linear algebra / matrix | implemented | plane transform, heatmap, eigenvalue spectrum | matrix entries | 2×2 analytic eigen-decomposition | 2×2 only in this prototype | det / eigen consistency |
| Graph / network | implemented | force layout, adjacency heatmap, PageRank | data-driven | force-directed heuristic + PageRank | layout is not a unique embedding | PageRank sum = 1 |
| Regression | implemented | scatter + fit, residuals, SSE landscape | data-driven | linear least squares | linear model only | normal equation residual |
| Generic data series | implemented | line, scatter | none | direct plotting | no mathematical analysis | finite samples |
| Simulation scenario `outputs(t)` | implemented | line, stacked, radar, bar, scatter | sliders, drivers, time cursor, play/pause/speed | expression evaluation over a time grid, dependency-ordered outputs | precomputed scenario; not a state-space solver unless the model says so | fixtures + finite sampling + unit groups |
| Equation-bank synthesis | implemented | surface3d, heatmap, contour, line, parallel | inferred independent axes, parameters, outputs, constraints | explicit topological solve + damped Newton for square implicit systems; linear `interp` | one local branch; no unit algebra; no ODE/PDE; no inequality optimisation | residual, failures, range, plan and finite-sample checks |
| ModelSpec JSON ingestion | implemented | whatever the imported family supports | generated from `params` | same runtime as built-in models | malformed ranges/expressions are rejected | parse + range checks |
| CSV / TSV ingestion | implemented | line, scatter | none | direct plotting | no symbolic analysis | numeric-row checks |
| Arbitrary text / LaTeX / MathML / AsciiMath | implemented | whatever family is inferred | generated from inferred parameters | same runtime as built-in models | notation subset; ambiguous formulas need review | AST compile + diagnostics + analysis |
| Python / MATLAB / Mathematica snippets | implemented | inferred expression family | generated | same runtime | extracts expressions, not full programs | AST compile + diagnostics |
| Modelica / SBML / CellML | implemented, practical subset | inferred ODE/sim family | generated | same runtime | not a certified full-language importer | AST compile + diagnostics |
| Jupyter / DOCX | implemented | inferred family | generated | same runtime | DOCX extracts text and OMML fractions/scripts/brackets; images need OCR | AST compile + diagnostics |
| PDF / scanned formula | adapter required | — | — | external OCR | no built-in OCR | explicit `format.pdf` diagnostic |
| FMU / tensor / CFD / volume | out of scope | — | — | — | needs another runtime | — |
| Node registry | implemented | node bar, model selector, regenerated panels | per-model | node → models → analysis | demo nodes are synthetic | switch smoke test |
| ML / tensors / volume / CFD | out of scope | — | — | — | requires a different compute and rendering backend | — |

## Built-in models

The catalog contains 45 models: 38 mathematical models, 6 domain simulation models and
1 equation-bank synthesis demo (`synth-energy-demo`). The composer and JSON/CSV import can
add more; custom models are persisted under `u3ve.custom.v2`.

* **Functions and surfaces (7):** interference wave, sinc surface, hyperbolic saddle,
  Gaussian bump, product surface, radial ripple, composed surface.
* **Geometry and parametric (5):** sphere, torus, helix, Möbius strip, trefoil knot.
* **Implicit curves (4):** circle, ellipse, lemniscate, heart curve.
* **Implicit surfaces (3):** implicit sphere, implicit torus, gyroid.
* **Vector fields (3):** radial, vortex, saddle.
* **Dynamical systems (4):** harmonic oscillator, damped oscillator, Lorenz attractor,
  damped pendulum.
* **Iterative maps (1):** logistic map.
* **Optimization (3):** paraboloid descent, Rosenbrock valley, constrained quadratic.
* **Probability (3):** normal distribution, Gaussian mixture, bivariate normal.
* **Linear algebra (2):** linear operator on R², shear operator.
* **Graphs (1):** energy system network.
* **Regression (1):** linear regression.
* **Data fallback (1):** generic series.
* **Domain simulation (6):** energy day, energy storage, energy mix, mobility day,
  mobility EV load, heat day.
* **Equation-bank synthesis (1):** Rotterdam energy bank, built from Atlas metrics and
  formulas; the studio can build more at runtime.

## Nodes

| Node | Models | Purpose |
|---|---|---|
| Энергоузел | 3 | daily balance, storage arbitrage, generation mix |
| Мобильность | 2 | daily trips and EV grid load |
| Тепло | 1 | heat pump, boiler, COP |
| Матлаборатория | 39 | all mathematical families plus the synthesis demo |

A node owns several models; switching a model rebuilds controls, ranges, units, views and
validation. The domain models are synthetic demonstrations, not calibrated site data.

## Validation status

The headless sweep computes all 45 models, runs the validation engine and expects
`0 fail / 0 warn`. The smoke test also checks topology for closed implicit surfaces:

| Model | Triangles | Boundary edges | Non-manifold edges |
|---|---:|---:|---:|
| implicit sphere | 5352 | 0 | 0 |
| implicit torus | 4904 | 0 | 0 |
| gyroid | 14652 | 888 | 0 |

The gyroid boundary edges are the open intersections with the finite sampling box, not a
meshing defect. The surface is periodic and is intentionally clipped by the domain.

## What is deliberately not claimed

* exact CAD geometry;
* adaptive or stiff ODE integration;
* global optimization;
* matrices larger than 2×2;
* a unique graph embedding;
* arbitrary probability densities;
* ML, tensors, volumes or CFD.

These are limits of this prototype, not hidden failures.

## v4 clarification

The stand has **14 used families** and 15 catalog families. `data` is an **import-only**
family: it has no built-in model in the catalog and appears when ENTSO-E or CSV data is
imported. `synthesis` is a real built-in family with one shipped demo; the studio can add
more models at runtime. The old phrase "14 families" counted the import family as if it
were a built-in model family; v4/v12 state the distinction explicitly.

| Family | Built-in models | Surface axis | Simulation targets |
|---|---|---|---|
| sim | 6 | `analysis.surfaceParam` (one editable parameter) | `analysis.defaultMotion`, always different from the surface axis |
| synthesis | 1 | selected output over two independent axes | any editable parameter; default motion is the first parameter |
| other 13 used families | 38 | not applicable | first editable parameter by default; any number can be selected |

For `sim` models the surface axis is declared in `model.sim.holo.param`; the default motion is
declared in `model.sim.holo.motion`. `tools/sim-check.js` enforces that the two are different
and that changing a target changes the z-coordinates of the surface vertices.

`data` remains outside this table because it is produced by import, not shipped as a model.
