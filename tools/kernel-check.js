#!/usr/bin/env node
/* U3VE v15 kernel contract tests.
   Covers the new deterministic engines and the regression that made v14's
   default atlas preset look underdetermined: built-in constants are values,
   not unknowns. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const sandbox = { console, Math, JSON, Date, Number, Object, Array, String, RegExp, isFinite, parseFloat, parseInt, Map, Set, Error, TypeError, BigInt, Infinity };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
[
  "assets/expr.js", "assets/synth/bank.js", "assets/ingest/ingest-latex.js",
  "assets/synth/bindings.js", "assets/synth/graph.js", "assets/synth/diagnose.js",
  "assets/synth/solver.js", "assets/nexus/units.js", "assets/synth/units.js",
  "assets/synth/linalg.js", "assets/synth/exact.js", "assets/synth/optimize.js",
  "assets/synth/ode.js", "assets/synth/discover.js", "assets/synth/conflicts.js",
  "assets/synth/kernel.js"
].forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f }));
const U = sandbox.U3VE;
let pass = 0, fail = 0;
function check(name, fn) { try { fn(); console.log("  ok  " + name); pass++; } catch (e) { console.log("FAIL  " + name + "\n      " + e.message); fail++; } }
function eq(a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); }
function near(a, b, eps, m) { if (!Number.isFinite(a) || Math.abs(a - b) > (eps || 1e-9)) throw new Error((m || "not near") + ": " + a + " vs " + b); }
function bank(text) { return U.SynthesisBank.fromText(text); }

check("kernel modules exported", () => {
  ["SynthLinalg", "SynthExact", "SynthOptimize", "SynthODE", "SynthDiscover", "SynthConflicts", "SynthUnits", "SynthKernel"].forEach((k) => { if (!U[k]) throw new Error(k + " missing"); });
});

check("built-in pi is not an unknown", () => {
  const b = bank("t in [0, 24]\ny = sin(pi*t/12)");
  const g = U.ModelGraph.analyzeBank(b);
  eq(g.gap.verdict, "determined");
  eq(g.gap.freeVariables.map((x) => x.symbol), []);
});

check("built-in e is not an unknown", () => {
  const b = bank("t in [0, 1]\ny = exp(-t) + e");
  eq(U.ModelGraph.analyzeBank(b).gap.verdict, "determined");
});

check("default atlas-style formula is structurally closed", () => {
  const b = bank("t in [0,24]\ndemand = 1+0.2*sin((t-8)/24*2*pi)\ngas = max(0, demand-0.5)");
  const g = U.ModelGraph.analyzeBank(b);
  eq(g.gap.verdict, "determined");
  eq(g.gap.free, 0);
});

check("units accept MW * h = MWh", () => {
  const b = U.SynthesisBank.normalize({ symbols: { P: { role: "parameter", unit: "MW", value: 1, min: 0, max: 2 }, t: { role: "independent", unit: "h", value: 1, min: 0, max: 2 }, E: { role: "output", unit: "MWh" } }, equations: [{ id: "e", lhs: "E", rhs: "P*t" }] });
  const r = U.SynthUnits.checkBank(b);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  eq(r.coverage, 1);
});

check("units reject MW + MWh", () => {
  const b = U.SynthesisBank.normalize({ symbols: { P: { role: "parameter", unit: "MW", value: 1, min: 0, max: 2 }, Q: { role: "parameter", unit: "MWh", value: 1, min: 0, max: 2 }, E: { role: "output", unit: "MWh" } }, equations: [{ id: "e", lhs: "E", rhs: "P+Q" }] });
  const r = U.SynthUnits.checkBank(b);
  eq(r.ok, false);
  if (!/dimension mismatch/.test(r.errors[0].message)) throw new Error(r.errors[0].message);
});

check("units know built-in constants", () => {
  const b = bank("t in [0,1]\ny = sin(pi*t)");
  eq(U.SynthUnits.checkBank(b).ok, true);
});

check("linear algebra solves and detects singular systems", () => {
  near(U.SynthLinalg.solve([[2, 1], [1, 3]], [1, 2])[0], 0.2);
  eq(U.SynthLinalg.solve([[1, 2], [2, 4]], [1, 2]), null);
  near(U.SynthLinalg.det([[2, 1], [1, 3]]), 5);
  eq(U.SynthLinalg.rank([[1, 2], [2, 4]]), 1);
});

check("least squares recovers a line", () => {
  const r = U.SynthLinalg.leastSquares([[1, 0], [1, 1], [1, 2], [1, 3]], [1, 3, 5, 7]);
  near(r.x[0], 1); near(r.x[1], 2); eq(r.rank, 2);
});

check("nullspace of a rank-one matrix is one vector", () => {
  const n = U.SynthLinalg.nullspace([[1, 2]]);
  eq(n.length, 1); eq(n[0].map((v) => Math.round(v)), [-2, 1]);
});

check("exact rational arithmetic", () => {
  const E = U.SynthExact;
  eq(E.toString(E.add("1/3", "1/6")), "1/2");
  eq(E.toString(E.mul("2/3", "3/4")), "1/2");
  eq(E.toString(E.det([["2", "1"], ["1", "3"]])), "5");
});

check("exact solver returns rational roots", () => {
  const r = U.SynthExact.solve([["2", "1"], ["1", "3"]], ["1", "2"]);
  if (!r.ok) throw new Error(r.error);
  eq(r.x.map(U.SynthExact.toString), ["1/5", "3/5"]);
  eq(U.SynthExact.solve([["1", "2"], ["2", "4"]], ["1", "2"]).ok, false);
});

check("linear program solves a bounded maximum", () => {
  const r = U.SynthOptimize.linprog({ c: [3, 2], A: [[1, 1], [1, 0], [0, 1]], b: [4, 2, 3] });
  if (!r.ok) throw new Error(r.status);
  near(r.objective, 10, 1e-8); near(r.x[0], 2); near(r.x[1], 2);
});

/* Three defects measured on 2026-12-14, all of which made the solver CONFIDENT and WRONG rather than
   silent: an "optimal" answer that violates the rows handed to it. They are pinned here because a
   downstream layer (assets/synth/problem-lift.js run()) trusts the status field.
   1. phase-I objective row was one column short and got a zero concatenated after the rhs slot, so
      phase1 came back NaN and `NaN < -1e-7` is never true — an empty feasible set passed phase I.
   2. The infeasibility test had the wrong sign: phase1 is minus the leftover artificial mass.
   3. Phase II let artificial columns re-enter the basis, "improving" the objective by becoming
      infeasible again. */
check("linprog refuses an empty feasible set instead of calling it optimal", () => {
  const r = U.SynthOptimize.linprog({ c: [-1], A: [[-1], [1]], b: [-10, 1] });   // x >= 10 and x <= 1
  if (r.ok || r.status !== "infeasible") throw new Error("accepted an empty feasible set: " + JSON.stringify(r));
  near(r.phase1, 9, 1e-6);
});

check("linprog returns a feasible optimum when phase I found one", () => {
  const r = U.SynthOptimize.linprog({ c: [-3, -2], A: [[-1, -1], [1, 0], [0, 1]], b: [-10, 4, 9] });
  if (!r.ok) throw new Error(r.status);
  /* min 3x1+2x2 s.t. x1+x2>=10, x1<=4, x2<=9: cheapest is x2 as large as possible → x=(1,9), value 21 */
  const x1 = r.x[0], x2 = r.x[1];
  if (!(x1 + x2 >= 10 - 1e-9)) throw new Error("answer violates x1+x2>=10: " + JSON.stringify(r.x));
  if (!(x1 <= 4 + 1e-9 && x2 <= 9 + 1e-9)) throw new Error("answer violates an upper bound: " + JSON.stringify(r.x));
  near(r.objective, -(3 * x1 + 2 * x2), 1e-8);
  near(r.objective, -21, 1e-8);
});

check("linprog still reports an unbounded objective", () => {
  const r = U.SynthOptimize.linprog({ c: [1, 1], A: [[-1, 0], [0, -1]], b: [5, 5] });
  if (r.ok || !/unbounded/.test(r.status)) throw new Error(JSON.stringify(r));
});

check("box QP reaches the constrained minimum", () => {
  const r = U.SynthOptimize.qpBox({ H: [[2, 0], [0, 2]], g: [-2, -4], lo: [0, 0], hi: [1, 1] });
  if (!r.ok) throw new Error(r.status);
  near(r.x[0], 1); near(r.x[1], 1); near(r.objective, -4);
});

check("RK4 integrates a harmonic oscillator", () => {
  const r = U.SynthODE.rk4({ f: (t, y) => [y[1], -y[0]], y0: [1, 0], t0: 0, t1: 2 * Math.PI, dt: 0.002 });
  if (!r.ok) throw new Error(r.error);
  near(r.y[r.y.length - 1][0], 1, 1e-5);
  near(r.y[r.y.length - 1][1], 0, 1e-4);
});

check("Dormand–Prince adapts and stays finite", () => {
  const r = U.SynthODE.dopri5({ f: (t, y) => [y[1], -y[0]], y0: [1, 0], t0: 0, t1: 2 * Math.PI, dt: 0.01, tolerance: 1e-8 });
  if (!r.ok) throw new Error(r.error);
  near(r.y[r.y.length - 1][0], 1, 1e-6);
  if (r.steps >= 1000) throw new Error("adaptive solver did not adapt: " + r.steps);
});

check("discovery recovers an affine law with an intercept", () => {
  const x = [0, 1, 2, 3, 4], y = x.map((v) => 2 + 3 * v);
  const r = U.SynthDiscover.discover({ x, y, maxTerms: 4 });
  if (!r.ok) throw new Error(r.error);
  eq(r.terms, ["1", "x"]);
  near(r.model[0].coefficient, 2); near(r.model[1].coefficient, 3);
});

check("discovery recovers sin/cos rather than a polynomial substitute", () => {
  const x = [0, 1, 2, 3, 4], y = x.map((v) => Math.sin(v) + 0.5 * Math.cos(v));
  const r = U.SynthDiscover.discover({ x, y, maxTerms: 4 });
  if (!r.ok) throw new Error(r.error);
  if (r.terms.indexOf("sin(x)") < 0 || r.terms.indexOf("cos(x)") < 0) throw new Error("terms: " + JSON.stringify(r.terms));
  near(r.rmse, 0, 1e-10);
});

check("discovery rejects malformed input", () => {
  eq(U.SynthDiscover.discover({ x: [1, 2], y: [1] }).ok, false);
});

check("conflict kernel finds duplicate targets and provenance", () => {
  const b = U.SynthesisBank.normalize({ symbols: { x: { role: "output" } }, equations: [{ id: "a", lhs: "x", rhs: "1", source: "a" }, { id: "b", lhs: "x", rhs: "2", source: "b" }] });
  const r = U.SynthConflicts.detect(b);
  eq(r.ok, false);
  const c = r.conflicts.filter((x) => x.code === "conflict.duplicate-target")[0];
  if (!c || c.equations.length !== 2) throw new Error(JSON.stringify(r.conflicts));
});

check("conflict kernel finds an empty bound interval", () => {
  const b = U.SynthesisBank.normalize({ symbols: { x: { role: "output" } }, equations: [], constraints: [{ id: "c1", lhs: "x", op: "<=", rhs: "1" }, { id: "c2", lhs: "x", op: ">=", rhs: "2" }] });
  const r = U.SynthConflicts.detect(b);
  if (!r.conflicts.some((x) => x.code === "conflict.bounds")) throw new Error(JSON.stringify(r.conflicts));
});

check("conflict kernel reports unit mismatch", () => {
  const b = U.SynthesisBank.normalize({ symbols: { P: { role: "parameter", unit: "MW", value: 1, min: 0, max: 2 }, Q: { role: "parameter", unit: "MWh", value: 1, min: 0, max: 2 }, E: { role: "output", unit: "MWh" } }, equations: [{ id: "e", lhs: "E", rhs: "P+Q" }] });
  const r = U.SynthConflicts.detect(b);
  if (!r.conflicts.some((x) => x.code === "conflict.units")) throw new Error(JSON.stringify(r.conflicts));
});

check("kernel closes a determined bank", () => {
  const b = bank("t in [0,24]\ny = sin(pi*t/12)\nz = y*2");
  const r = U.SynthKernel.analyze(b);
  if (!r.ok) throw new Error(U.SynthKernel.explain(r));
  eq(r.layers.structure.gap.verdict, "determined");
  eq(r.layers.units.ok, true);
  eq(r.layers.conflicts.ok, true);
});

check("kernel plans the free variable explicitly", () => {
  const b = U.SynthesisBank.normalize({ symbols: { x: { role: "output" }, y: { role: "output" } }, equations: [{ id: "e", lhs: "x", rhs: "y+1" }] });
  const r = U.SynthKernel.analyze(b);
  eq(r.ok, false);
  if (!r.plan.free.length) throw new Error("free set missing");
  if (!r.plan.candidateEquations.length) throw new Error("candidate equation missing");
});

check("kernel is deterministic", () => {
  const b = bank("t in [0,24]\ny = sin(pi*t/12)\nz = y*2");
  eq(JSON.stringify(U.SynthKernel.analyze(b)), JSON.stringify(U.SynthKernel.analyze(b)));
});

check("kernel survives a broken bank", () => {
  const r = U.SynthKernel.analyze({ schema: "u3ve.bank/1.0", symbols: {}, equations: [{ id: "e", lhs: "((((", rhs: "" }] });
  if (!r || !r.layers) throw new Error("no report");
});

check("kernel discovers from a bank dataset", () => {
  const b = U.SynthesisBank.normalize({ symbols: { x: { role: "independent", min: 0, max: 4 } }, equations: [], datasets: [{ id: "d", x: [0, 1, 2, 3, 4], series: [{ data: [2, 5, 8, 11, 14] }] }] });
  const r = U.SynthKernel.analyze(b, { dataset: "d" });
  if (!r.layers.discovery || !r.layers.discovery.ok) throw new Error(JSON.stringify(r.layers.discovery));
  near(r.layers.discovery.model[0].coefficient, 2);
});

check("new modules contain no dynamic code", () => {
  ["linalg", "exact", "optimize", "ode", "discover", "conflicts", "kernel", "units"].forEach((m) => {
    const src = fs.readFileSync(path.join(ROOT, "assets/synth", m + ".js"), "utf8");
    if (/\beval\(|new Function\(/.test(src)) throw new Error(m + " contains eval/new Function");
  });
});

console.log(`KERNEL CHECK ${fail ? "FAILED" : "PASSED"} · ${pass} checks, ${fail} failed`);
process.exit(fail ? 1 : 0);
