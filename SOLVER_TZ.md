# U3VE Solver Workbench v24 — technical specification

Status: implementation specification and delivery contract.
Scope: an autonomous, static, offline-first solver block for U3VE equation
banks. No backend, no server-side evaluation, no network dependency.

## 1. Why this block exists

The stand already turns text into an equation bank (`Mathesis`) and a bank into
a solved model (`Synthesis`). The missing product layer is a place where a
model can be interrogated as a mathematical object:

- what exactly is being solved;
- whether a solution exists, is unique, or is one of several;
- how sensitive the answer is;
- what the solver checked and what it did not;
- how the answer behaves under a parameter sweep or over time.

The Solver Workbench is not a general computer algebra system and not a
chat-style problem answerer. Its subject is the **U3VE model**: variables,
equations, constraints, units, data and an objective. That boundary keeps the
block deterministic, auditable and small.

## 2. Ontology

### 2.1 Problem

```text
Problem
  id, title, text, mode
  variables: Variable[]
  equations: Equation[]
  constraints: Constraint[]
  objective?: Objective
  data?: DataSet
  ode?: OdeSystem
  options: SolverOptions
  diagnostics: Diagnostic[]
```

### 2.2 Variable

```text
Variable
  id, label
  role: constant | parameter | independent | unknown | output | data
  value?, given
  domain?: [min, max]
  unit?
  scale?: auto | linear | log
  source: text | bank | data
```

Rules:

- a variable with a finite domain is eligible for a sweep or a decision;
- a variable in the left-hand side of an active equation is an output, not an
  independent sweep axis;
- a data column is evidence, not a free decision;
- units are metadata for display and dimensional checks, never silently
  invented.

### 2.3 Equation

```text
Equation
  id, lhs, rhs, target?
  kind: explicit | implicit | residual
  residual = lhs - rhs
  source, line
```

A system is square when the number of independent implicit equations equals
the number of unknowns. Overdetermined and underdetermined systems are
reported as such; they return an explicit least-squares point with a
`system.shape` warning, never a false claim of a unique solution.

### 2.4 Constraint

```text
Constraint
  id, lhs, op, rhs
  op: <= | >= | == | < | > | !=
  status: satisfied | violated | active | not-evaluable
  violation: non-negative magnitude
```

Constraints are checked on the solved point. Optimisation additionally uses
them as a merit penalty and repairs small residual violations at the end.

### 2.5 Objective

```text
Objective
  sense: min | max
  expression
  value?
  terms?: linear | quadratic | nonlinear
```

The linear path is detected numerically and routed to the two-phase simplex.
A nonlinear objective is minimised by a projected penalty gradient with box
bounds. The UI always states which method ran.

### 2.6 DataSet

```text
DataSet
  x: number[]
  y: number[]
  series?: Record<string, number[]>
  weights?: number[]
  source?
```

`Estimate` requires equal-length `x` and `y`. The fit reports SSE, RMSE, R²,
standard errors and a 95% interval from the local Jacobian. These are local
linearisation diagnostics, not a proof of global identifiability.

### 2.7 OdeSystem

```text
OdeSystem
  states: string[]
  derivatives: Record<state, expression>
  initial: Record<state, number>
  time: {t0, t1}
  dt?: number
```

Only explicit first-order ODEs are in scope. The integrator supports fixed-step
RK4 and adaptive Dormand–Prince 5(4). Stiff implicit DAE integration is a
deliberate non-goal of the static v24 build; it is reported as unavailable
rather than approximated silently.

### 2.8 Solution envelope

```text
Solution
  schema: u3ve.solver.solution/1.0
  mode, status, ok, method
  values: Record<string, number>
  unknowns?: string[]
  residual?
  equationResiduals?
  constraints: ConstraintReport[]
  roots?: Root[]
  trace?: TracePoint[]
  metrics?: AnalysisMetrics
  sensitivity?: SensitivityRow[]
  diagnostics: Diagnostic[]
```

`status` is one of:

```text
solved | solved-multiple | least-squares | constraints | not-converged
optimal-found | infeasible | unbounded
integrated | step-limit
fitted
swept
invalid | unavailable | numerical
```

A point whose residual is above tolerance is never labelled `solved`.

## 3. Modes

### 3.1 Solve

Purpose: find `x` satisfying equations and constraints.

Routing:

1. explicit equations are evaluated in dependency order;
2. square implicit systems use damped Newton with a numerical Jacobian and
   deterministic multi-start;
3. non-square systems use a least-squares step and carry a `system.shape`
   warning in the result;
4. constraints are checked after the numerical solve;
5. multiple distinct roots are collected from the deterministic starts.

Outputs: values, residual, equation residuals, constraints, roots, trace.

### 3.2 Optimize

Purpose: minimise or maximise an objective under bounds and constraints.

Routing:

- linear objective and linear constraints with finite box bounds → two-phase
  simplex (`U.SynthOptimize.linprog`);
- otherwise → projected gradient with a penalty merit and a small constraint
  repair pass;
- `maximize` is implemented by negating the objective for the numerical path.

Outputs: objective, sense, decisions, constraints, iterations, trace.

### 3.3 Simulate

Purpose: integrate `d<state>/dt = expression`.

Outputs: time grid, state series, derivative series, steps, rejected steps.
The page plots trajectories, phase portraits and derivative fields.

### 3.4 Estimate

Purpose: fit free parameters to `@data x` / `@data y`.

Algorithm: Levenberg–Marquardt with numerical Jacobian, box-clamped parameters,
adaptive damping and a local covariance estimate.

Outputs: parameters, standard errors, 95% intervals, residuals, fitted values,
SSE, RMSE, R², trace.

### 3.5 Analyze

Purpose: explain the numerical answer.

Metrics:

- Jacobian rank and condition estimate;
- nullspace directions;
- identifiability flag;
- per-equation residuals;
- distinct roots from deterministic starts;
- finite-difference parameter sensitivity.

The analysis never claims global uniqueness. It reports what the local
Jacobian and the collected starts can support.

### 3.6 Explore

Purpose: re-solve the model across a bounded variable and project an output.

Outputs: samples, solution status per sample, output values, chart.

## 4. Problem language

```text
# equations
x + y = 10
x^2 + y^2 = 25

# bounds / domains
x in [0, 10]

# constraints (`=` and `==` are equality; `≤`/`≥` are normalized)
constraint x + y <= 10
constraint x + y = 4

# objective
maximize 3*x + 2*y
minimize x^2 + y^2

# parameters and data
@param a = 1 [0, 5]
@data x = 0, 1, 2, 3
@data y = 1.1, 2.9, 5.2, 6.8

# ODE
dydt = -0.4*y
y(0) = 10
t in [0, 20]
@dt 0.1

# exploration
@sweep x
@output y
```

Parsing rules:

- `#` and `//` start comments;
- `@param` is a parameter, not an equation;
- `@data` is a data column, not a free variable;
- `d<state>/dt`, `d<state>dt` and `<state>'` are derivative declarations;
- `<state>(0)` is an initial condition;
- a line that is not recognised is kept as an algebraic fragment so the bank
  parser can report it rather than dropping it.

## 5. Numerical contracts

- Tolerance default: `1e-8`.
- Maximum iterations default: `120`; UI cap `20000`.
- Deterministic starts: initial, zero, midpoint, and a 3-level grid for up to
  three unknowns. No random seed exists.
- Jacobian: central finite differences with a relative step of `1e-6`.
- Newton line search: up to 16 halvings; accept only a decrease in residual.
- Linear solve: LU with partial pivoting; least-squares fallback.
- LP: two-phase simplex with explicit `optimal`, `unbounded`, `infeasible` and
  `iteration-limit` statuses.
- ODE: RK4 or Dormand–Prince 5(4), fixed iteration cap and non-finite guard.
- Fit: LM damping in `[1e-12, 1e12]`, parameter box clamping.
- Every numeric result carries a residual or a status; `NaN` is never rendered
  as a value.

## 6. Visualisation contract

The chart is evidence, not decoration. Available projections:

| Projection | Source | Reading |
|---|---|---|
| Convergence | trace residual / merit / SSE | flat floor = converged; rise = divergence |
| Residuals | per-equation signed residual | largest bar is the next fix |
| Root map | distinct roots over two unknowns | multiple dots = non-unique inverse |
| Sensitivity | 1% parameter perturbation | larger bar = stronger dependence |
| Objective landscape | objective/output over two bounded variables | bright/dark optimum |
| Time series | state trajectories | transient, steady state, oscillation |
| Phase portrait | first two states | loops = oscillation; spiral = damping |
| Derivatives | derivative field along trajectory | zero crossings = equilibria |
| Fit | observations + fitted model | systematic residual = wrong model |
| Sweep | output over a bounded variable | gaps = no solution at that value |
| Constraint activity | violation magnitude | zero = satisfied; active rows shape the answer |

All charts are canvas-rendered, DPR-aware and theme-aware. They redraw on
resize and on tab change. No chart mutates the result envelope.

## 7. Interface

Layout:

```text
topbar
  brand, status, theme, links
left column
  mode tabs, model text, examples, options, grammar, diagnostics
centre column
  verdict, stats, solution table, chart tabs, chart, chart note,
  constraints, trace, roots
right column
  machine state, handoff (export/copy), method card
footer
  version, offline statement
```

Interaction:

- `Ctrl/Cmd + Enter` runs the current text;
- mode buttons change the contract, not the text;
- example chips load a matching text and run it;
- variable/output selectors re-run `Explore`;
- import accepts a U3VE bank or a Mathesis report with `phases.model.equations.bank`;
- export writes one JSON envelope; copy uses the clipboard with a textarea
  fallback.

Accessibility:

- skip link;
- labels for every input;
- `aria-live` on the verdict, solution and diagnostics;
- focus-visible outlines;
- no colour-only status: every status has a word.

## 8. Integration with the rest of the stand

The Solver Workbench is a separate page, `solver.html`. It loads only the
modules it needs:

```text
assets/theme.js
assets/scroll-mode.js
assets/expr.js
assets/synth/linalg.js
assets/synth/bank.js
assets/synth/optimize.js
assets/synth/ode.js
assets/solver/solver-core.js
assets/solver/solver-charts.js
assets/solver/solver-ui.js
```

The existing `Synthesis` solver remains the model-construction path. The
Workbench can import its bank, solve it, and export a `u3ve.solver.export/1.0`
envelope. No shared mutable state is introduced.

## 9. Failure behaviour

- missing expression engine → explicit error, no blank page;
- malformed expression → line-level diagnostic from the bank parser;
- square mismatch → `least-squares` or `not-converged`, never a false
  `solved`;
- singular Jacobian → trace note and best point with residual;
- no root in the starts → `not-converged`, roots list empty;
- LP unbounded/infeasible → status from simplex, not a fabricated point;
- ODE step limit → `step-limit` with the last finite state;
- fit with insufficient data → `data` error before any numerical work;
- import without a bank → `import failed` status.

## 10. Test plan

### Node gates

- linear solve has residual below `1e-9` and `x + y = 10`;
- nonlinear circle/line has two distinct roots;
- LP returns the exact corner `(10, 0)` and objective `30`;
- nonlinear objective returns the analytic optimum within `1e-5`;
- ODE decay matches `10*exp(-0.4*t)` within `1e-4`;
- linear fit recovers `a=2`, `b=1` within `1e-3`;
- rank-deficient system reports `identifiable: false`;
- explore returns a monotone line for `y = 2x`;
- parser rejects an empty estimate dataset with a diagnostic;
- all result numbers are finite or explicitly null.

### Browser checks

- all six modes run from the example chips;
- every chart tab renders without an exception;
- `Export result JSON` downloads a non-empty envelope;
- import of a Mathesis report restores a bank and solves it;
- responsive layout at 1280 and 820 px;
- theme switch does not break chart contrast;
- no console errors.

## 11. Acceptance criteria

1. `solver.html` works from `file://` and from a static HTTP server without a
   backend.
2. All six modes produce a verdict, a solution table, a chart and a trace or
   an explicit empty-state message.
3. A residual above tolerance is never shown as `solved`.
4. LP examples match the exact corner and objective.
5. Multiple roots are visible in the root table and root map.
6. The exported JSON round-trips through `JSON.parse`.
7. The page loads no network resource except the existing Google Fonts.
8. `node tools/lint.js`, `node tests/run.js`, `node tools/mathesis-check.js`,
   `node tools/solver-check.js` and `python3 -m pytest server/tests -q` pass.
9. The standalone artifact `u3ve-solver-standalone.html` is reproducible from
   `solver.html` and contains every local script.
10. The release archive contains the solver page, assets, tests and this
    specification.

## 12. Deliberate non-goals for v24

- general symbolic integration or a full CAS;
- stiff DAE integration;
- global optimisation certificates;
- arbitrary user JavaScript or Python execution;
- server-side solving;
- units conversion inside the solver (units remain metadata and are handled by
  the existing Synthesis/Mathesis layers).

These are extension points, not hidden promises. The next version can add a
lazy WASM LP/NLP kernel or an optional backend without changing the page
contract.
