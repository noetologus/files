#!/usr/bin/env node
/* v29.2 regressions from the DEFECT-01..04 report:
   DEFECT-01 the quadratic classifier dropped a cos() term (probe aliasing on
   the integer lattice) and the certificate trusted the engine's objective;
   DEFECT-02 the SLP stopped 0.23 outside a linear row and called a feasible
   problem INFEASIBLE; DEFECT-03 the certificate used a 1e-5 integrality
   tolerance while the adapter used 1e-6, so 7 violations came back VERIFIED;
   DEFECT-04 Explore needed a sweep variable that is a knob, not an @output.
   The adapter half of DEFECT-01/03 is skipped when the plus payload is absent,
   which is the normal case for the base archive. */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

globalThis.window = globalThis;
for (const file of ["assets/expr.js", "assets/synth/linalg.js", "assets/synth/bank.js",
  "assets/synth/optimize.js", "assets/synth/ode.js", "assets/solver/solver-core.js"]) {
  vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
}
const Core = U3VE.SolverCore;
const run = (text, mode, opts) => Core.run(Core.parseProblem(text, { mode }), opts || {});
let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e && e.message || e)); }
}

/* ------------------------------------------------------------------ DEFECT-01 */
const MIXED = ["minimize (x - 3.5)^2 + (y - 2.5)^2 + 15 * (2 - cos(2*pi*(x - 3.5)) - cos(2*pi*(y - 2.5)))",
  "constraint x + y >= 4", "x in [-10, 10]", "y in [-10, 10]"].join("\n");

check("DEFECT-01: a quadratic + cos() objective reaches the global minimum (0 at 3.5, 2.5)", () => {
  const r = run(MIXED, "optimize");
  assert.equal(r.status, "optimal-found");
  assert.ok(Math.abs(r.values.x - 3.5) < 1e-3, "x = " + r.values.x);
  assert.ok(Math.abs(r.values.y - 2.5) < 1e-3, "y = " + r.values.y);
  assert.ok(Math.abs(r.objective) < 1e-6, "objective " + r.objective);
  assert.equal(r.certificate.verdict, "verified");
  assert.ok(r.diagnostics.some(d => d.code === "optimize.multistart"), "multistart is reported");
});

check("DEFECT-01: the certificate recomputes the objective from the source AST", () => {
  const problem = Core.parseProblem(MIXED, { mode: "optimize" });
  /* The defect: the QP adapter reported 60 for the point (2.5, 1.5), whose
     source value is 2. The certificate must not trust the reported number. */
  const forged = {
    mode: "optimize", status: "optimal-found", method: "highs-qp-active-set",
    objective: 60, values: { x: 2.5, y: 1.5 },
    constraints: [{ id: "c1", ok: true, violation: 0 }]
  };
  const cert = Core.certificate(problem, forged);
  const check01 = cert.checks.find(c => c.id === "objective-source");
  assert.ok(check01, "objective-source check exists");
  assert.equal(check01.ok, false, check01.detail);
  assert.equal(cert.verdict, "rejected");
  assert.equal(Core.verify(problem, forged).ok, false);
});

check("DEFECT-01: a convex QP still reports its own optimum", () => {
  const r = run(["minimize (x - 1)^2 + (y - 2)^2", "constraint x + y <= 10",
    "x in [0, 10]", "y in [0, 10]"].join("\n"), "optimize");
  assert.equal(r.status, "optimal-found");
  assert.ok(Math.abs(r.values.x - 1) < 1e-3 && Math.abs(r.values.y - 2) < 1e-3, JSON.stringify(r.values));
  assert.equal(r.certificate.verdict, "verified");
});

/* ------------------------------------------------------------------ DEFECT-02 */
const JOINT = ["minimize 32*P_gen + 0.08*Export^2 + 15*Q_comp",
  "constraint P_gen - Export >= 140", "constraint Export^2 + Q_comp^2 <= 12000",
  "P_gen in [0, 300]", "Export in [0, 100]", "Q_comp in [0, 100]"].join("\n");

check("DEFECT-02: linear + quadratic constraints converge instead of a false INFEASIBLE", () => {
  const r = run(JOINT, "optimize");
  /* The report expected 5662 at (170, 30, 10); that point is feasible but not
     optimal — 32*140 + 0.08*0 + 15*0 = 4480 at (140, 0, 0) is smaller, and the
     constraints allow it. The test pins the true optimum, not the report's. */
  assert.equal(r.status, "optimal-found");
  assert.ok(r.constraints.every(c => c.ok), "every row satisfied");
  assert.ok(Math.abs(r.values.P_gen - 140) < 1e-3, "P_gen = " + r.values.P_gen);
  assert.ok(Math.abs(r.values.Export) < 1e-3, "Export = " + r.values.Export);
  assert.ok(Math.abs(r.objective - 4480) < 1e-2, "objective " + r.objective);
  assert.equal(r.certificate.verdict, "verified");
});

check("DEFECT-02: a point 239 outside a `>=` row is projected back, not abandoned", () => {
  const r = run(["minimize P + Q", "constraint P - Q >= 140",
    "P in [0, 300]", "Q in [0, 100]"].join("\n"), "optimize");
  assert.ok(r.constraints.every(c => c.ok), JSON.stringify(r.constraints));
  assert.ok(Math.abs(r.values.P - 140) < 1e-3, "P = " + r.values.P);
  assert.equal(r.status, "optimal-found");
});

/* ------------------------------------------------------------------ DEFECT-03 */
check("DEFECT-03: an integrality violation above the shared tolerance is REJECTED", () => {
  const problem = Core.parseProblem(["minimize 1.2*u1 + 0.8*u2", "constraint 0.9*u1 - 1.1*u2 = 0.3",
    "@integer u1 [0, 1]", "@integer u2 [0, 1]"].join("\n"), { mode: "optimize" });
  const fractional = {
    mode: "optimize", status: "optimal-found", method: "highs-branch-and-cut",
    objective: 1.44, values: { u1: 1, u2: 0.3 },
    constraints: [{ id: "c1", ok: true, violation: 0 }],
    integrality: { declared: ["u1", "u2"], violations: 1, tolerance: 1e-6 },
    mip: { gap: 0, declared: ["u1", "u2"], integerViolations: 1 }
  };
  const cert = Core.certificate(problem, fractional);
  const integrality = cert.checks.find(c => c.id === "integer-integrality");
  assert.equal(integrality.ok, false, integrality.detail);
  assert.equal(cert.verdict, "rejected");
});

check("DEFECT-03: the engine's violation count blocks even when the deviation looks small", () => {
  const problem = Core.parseProblem(["minimize u1 + u2", "constraint u1 + u2 >= 1",
    "@integer u1 [0, 1]", "@integer u2 [0, 1]"].join("\n"), { mode: "optimize" });
  /* 7 deviations of 5e-6: under the old 1e-5 certificate tolerance, over the
     adapter's 1e-6. The certificate used to say VERIFIED next to a table that
     said INTEGER VIOLATIONS: 7. */
  const cert = Core.certificate(problem, {
    mode: "optimize", status: "optimal-found", method: "highs-branch-and-cut",
    objective: 1, values: { u1: 0.999995, u2: 0.000005 },
    constraints: [{ id: "c1", ok: true, violation: 0 }],
    integrality: { declared: ["u1", "u2"], violations: 2, tolerance: 1e-6 },
    mip: { gap: 0, integerViolations: 2, declared: ["u1", "u2"] }
  });
  assert.equal(cert.checks.find(c => c.id === "integer-integrality").ok, false);
  assert.equal(cert.verdict, "rejected");
});

/* ------------------------------------------------------------------ DEFECT-04 */
const SWEEP = ["V * sin(delta) + 0.25 * P_load = 0",
  "V^2 - V * cos(delta) + 0.25 * 0.4 * P_load = 0",
  "P_load in [0.5, 3.2]", "V in [0.3, 1.1]", "delta in [-1.5, 0]", "@output V"].join("\n");

check("DEFECT-04: the default sweep is a knob, never the @output symbol", () => {
  const problem = Core.parseProblem(SWEEP, { mode: "explore" });
  assert.equal(problem.sweep, "P_load");
  assert.equal(problem.output, "V");
});

check("DEFECT-04: several ranged variables sweep the knob and break the curve", () => {
  const r = run(SWEEP, "explore", { samples: 30, variable: "P_load" });
  assert.equal(r.variable, "P_load");
  assert.equal(r.status, "swept-partial");
  assert.ok(r.validSamples > 0 && r.validSamples < r.totalSamples, r.validSamples + "/" + r.totalSamples);
  assert.ok(r.series.some(p => p.ok && p.y == null) === false, "a valid sample carries a value");
  assert.ok(r.series.some(p => !p.ok && p.y === null), "an unsolved sample is a null gap");
  assert.equal(r.certificate.verdict, "verified-with-warnings");
});

check("DEFECT-04: a sweep variable without a range fails with an actionable message", () => {
  const r = run(["V * sin(delta) + 0.25 * P_load = 0",
    "V^2 - V * cos(delta) + 0.25 * 0.4 * P_load = 0",
    "P_load in", "V in", "delta in [-1.5, 0]", "@output V"].join("\n"),
    "explore", { variable: "P_load", samples: 10 });
  assert.equal(r.status, "no-range");
  const message = r.diagnostics[0].message;
  assert.ok(/has no finite range/.test(message), message);
  assert.ok(/sweep one of: delta/.test(message), message);
  assert.equal(r.certificate.verdict, "rejected");
});

/* A smooth convex QP has a closed form; the SLP must reach it, not stop a hair
   short and call the exact optimum `suboptimal` (found by probing 120 random
   QPs: one stopped at gradient 1.2e-6 against a 1.1e-6 tolerance). */
check("DEFECT-02: a smooth convex QP converges to the closed form", () => {
  const models = [
    { text: "minimize 0.5*(3.0334*x^2 + 1.4562*x*y + 1.8391*y^2) + -0.0288*x + 0.5991*y\nx in [-6, 6]\ny in [-6, 6]",
      want: -0.11046646696884951 },
    { text: "minimize 0.5*(4.4604*x^2 + 1.3397*x*y + 3.1493*y^2) + -0.8778*x + -0.5985*y\nx in [-6, 6]\ny in [-6, 6]",
      want: -0.12209251553681905 },
    { text: "minimize 0.5*(1.5388*x^2 + -0.4950*x*y + 4.6053*y^2) + -0.6946*x + -7.3395*y\nx in [-6, 6]\ny in [-6, 6]",
      want: -6.237236987264541 }
  ];
  models.forEach(m => {
    const r = run(m.text, "optimize");
    assert.equal(r.status, "optimal-found", m.text);
    assert.ok(Math.abs(r.objective - m.want) <= 1e-9 * (1 + Math.abs(m.want)), r.objective + " vs " + m.want);
    assert.equal(r.certificate.verdict, "verified", JSON.stringify(r.kkt));
  });
});

/* A Solve model dropped into Optimize used to report a trivial "optimum" at a
   bound; the mode mismatch is now a refusal with an actionable message. */
check("mode mismatch: a Solve system in Optimize is refused, not optimised", () => {
  const r = run("x + y = 10\n2*x - y = 2", "optimize");
  assert.equal(r.status, "no-objective");
  assert.equal(r.ok, false);
  assert.equal(r.objective, undefined);
  assert.equal(r.values, undefined);
  assert.equal(r.diagnostics[0].code, "objective.empty");
  assert.ok(/maximize/.test(r.diagnostics[0].message), r.diagnostics[0].message);
});

check("mode mismatch: a bounded system without an objective is refused too", () => {
  const r = run("x + y = 10\nx in [-1000, 1000]\ny in [-1000, 1000]", "optimize");
  assert.equal(r.status, "no-objective");
  assert.equal(r.values, undefined);
});

/* ------------------------------------------------- adapter (plus payload only) */
const ADAPTER = "assets/engines/highs/highs-adapter.mjs";
if (fs.existsSync(ADAPTER)) {
  globalThis.Expr = vm.runInThisContext("Expr");
  const adapter = (await import(new URL("../" + ADAPTER, import.meta.url))).default;
  check("DEFECT-01: the adapter classifies a cos() objective as unsupported", () => {
    const shape = adapter.classify(Core.parseProblem(MIXED, { mode: "optimize" }));
    assert.equal(shape.ok, false);
    assert.equal(shape.kind, "unsupported");
    assert.ok(/polynomial/.test(shape.reason), shape.reason);
  });
  check("DEFECT-01: the adapter refuses a quadratic constraint", () => {
    const shape = adapter.classify(Core.parseProblem(JOINT, { mode: "optimize" }));
    assert.equal(shape.ok, false);
    assert.ok(/constraint/.test(shape.reason), shape.reason);
  });
  check("DEFECT-01: LP, MIP and convex QP keep their classifications", () => {
    assert.equal(adapter.classify(Core.parseProblem("maximize 3*x + 2*y\nconstraint x + y <= 10\nx in [0, 10]\ny in [0, 10]", { mode: "optimize" })).kind, "lp");
    assert.equal(adapter.classify(Core.parseProblem("maximize 5*x + 4*y\nconstraint 6*x + 4*y <= 24\n@integer x [0, 10]\n@integer y [0, 10]", { mode: "optimize" })).kind, "mip");
    assert.equal(adapter.classify(Core.parseProblem("minimize (x - 1)^2 + (y - 2)^2\nconstraint x + y <= 10\nx in [0, 10]\ny in [0, 10]", { mode: "optimize" })).kind, "qp");
  });
  check("DEFECT-01: an output alias that hides sin() is not a polynomial", () => {
    const shape = adapter.classify(Core.parseProblem("minimize P^2 + Pe\nPe = sin(P)\nconstraint P >= 0\nP in [0, 5]", { mode: "optimize" }));
    assert.equal(shape.ok, false, JSON.stringify(shape));
  });
} else {
  console.log("SKIP  adapter classification (the plus payload is not in this archive)");
}

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
