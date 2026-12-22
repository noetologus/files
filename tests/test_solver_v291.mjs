#!/usr/bin/env node
/* v29.1 solver regressions: BUG-08 (DAE aliases + watchdog), BUG-09 (MILP
   integrality), BUG-10 (NLP active boundary), BUG-11 (Explore coverage),
   BUG-12 (Estimate series names). Deterministic: the integrator clock is
   injected, nothing sleeps. */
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

/* ------------------------------------------------------------------ BUG-08 */
const SIX_ODE = [
  "dd1/dt = w1", "dw1/dt = (Pm1 - Pe1) / 8.0",
  "dd2/dt = w2", "dw2/dt = (Pm2 - Pe2) / 6.0",
  "dd3/dt = w3", "dw3/dt = (Pm3 - Pe3) / 5.0",
  "Pe1 = 0.85 + 0.35 * sin(d1)",
  "Pe2 = 0.60 + 0.25 * sin(d2)",
  "Pe3 = 0.40 + 0.15 * sin(d3)",
  "@param Pm1 = 1.0", "@param Pm2 = 0.7", "@param Pm3 = 0.5",
  "d1(0) = 0.5", "w1(0) = 0", "d2(0) = 0.3", "w2(0) = 0", "d3(0) = 0.1", "w3(0) = 0",
  "@time = [0, 3]"
].join("\n");

check("BUG-08: a 6-ODE swing set with algebraic aliases integrates instead of hanging", () => {
  const started = Date.now();
  const r = run(SIX_ODE, "simulate", { budgetMs: 2000 });
  assert.equal(r.status, "integrated");
  assert.equal(r.ok, true);
  assert.deepEqual(r.aliases, ["Pe1", "Pe2", "Pe3"]);
  assert.ok(r.times.length > 2, "trajectory has samples");
  for (const s of r.states) assert.ok(r.series[s].every(Number.isFinite), s + " is finite");
  const expected = (1.0 - (0.85 + 0.35 * Math.sin(0.5))) / 8;
  assert.ok(Math.abs(r.derivatives[0].w1 - expected) < 1e-9, "alias substituted into dw1/dt");
  assert.ok(Date.now() - started < 2000, "no hang");
  assert.equal(r.certificate.verdict, "verified");
});

check("BUG-08: a cycle of aliases is refused with ALGEBRAIC-LOOP, not integrated", () => {
  const r = run("dx/dt = a\na = b + 1\nb = a + 1\nx(0) = 0\n@time = [0, 1]", "simulate");
  assert.equal(r.status, "algebraic-loop");
  assert.equal(r.ok, false);
  assert.equal(r.diagnostics[0].code, "ALGEBRAIC-LOOP");
  assert.equal(r.certificate.verdict, "rejected");
});

check("BUG-08: an exploding state stops as a blow-up and the certificate rejects it", () => {
  const r = run("dy/dt = y^2\ny(0) = 1\n@time = [0, 10]", "simulate");
  assert.equal(r.status, "blow-up");
  assert.equal(r.certificate.verdict, "rejected");
});

check("BUG-08: the watchdog stops a runaway integration at the time budget", () => {
  let clock = 0;
  const r = run("dy/dt = 1\ny(0) = 0\n@time = [0, 1000]", "simulate",
    { budgetMs: 5, now: () => (clock += 3) });
  assert.equal(r.status, "timeout");
  assert.equal(r.timedOut, true);
  assert.ok(r.diagnostics.some((d) => d.code === "ode.timeout"));
  assert.equal(r.certificate.verdict, "rejected");
});

check("BUG-08: the kernel ends on a non-finite derivative instead of looping forever", () => {
  const out = U3VE.SynthODE.dopri5({ f: () => [NaN], y0: [1], t0: 0, t1: 1, dt: 0.1 });
  assert.equal(out.ok, false);
  assert.equal(out.blowUp, true);
  assert.equal(out.attempts, 1);
});

/* ------------------------------------------------------------------ BUG-10 */
const NLP = ["maximize 50*P + 22*Q", "constraint P^2 + Q^2 <= 10000",
  "constraint Q - 0.3*P >= 0", "P in [0, 100]", "Q in [0, 100]"].join("\n");

check("BUG-10: the nonlinear optimum reaches the active circle boundary", () => {
  const r = run(NLP, "optimize");
  assert.equal(r.status, "optimal-found");
  assert.ok(Math.abs(r.values.P - 91.532) < 0.05, "P = " + r.values.P);
  assert.ok(Math.abs(r.values.Q - 40.274) < 0.05, "Q = " + r.values.Q);
  assert.ok(Math.abs(r.objective - 5462.6) < 1, "objective " + r.objective);
  assert.ok(Math.abs(Math.hypot(r.values.P, r.values.Q) - 100) < 1e-6, "on the circle");
  assert.equal(r.kkt.ok, true);
  assert.equal(r.kkt.activeConstraints, 1);
  assert.ok(r.kkt.tangentialGradient < 1e-2, "tangential gradient " + r.kkt.tangentialGradient);
  assert.equal(r.certificate.verdict, "verified");
});

check("BUG-10: an interior non-stationary point is SUBOPTIMAL, not VERIFIED", () => {
  const problem = Core.parseProblem(NLP, { mode: "optimize" });
  const interior = {
    /* The objective must be the value of 50*P + 22*Q at the point below; the
       certificate now recomputes it from the source AST and a fixture with a
       stale number is rejected as an objective mismatch. */
    mode: "optimize", status: "suboptimal", objective: 3621.88, method: "slp-trust-region",
    values: { P: 50.86, Q: 49.04, c1: 0, c2: 0 }, decisions: [50.86, 49.04], names: ["P", "Q"],
    constraints: [
      { id: "c1", op: "<=", lhs: 4992, rhs: 10000, ok: true, violation: 0 },
      { id: "c2", op: ">=", lhs: 33.8, rhs: 0, ok: true, violation: 0 }
    ],
    kkt: { checked: true, ok: false, projectedGradient: 54.6, tangentialGradient: 54.6, activeConstraints: 0, atBound: false }
  };
  const cert = Core.certificate(problem, interior);
  assert.equal(cert.verdict, "verified-with-warnings");
  assert.ok(cert.warnings.includes("kkt-stationarity"));
  assert.equal(Core.verify(problem, interior).ok, true);
});

/* ------------------------------------------------------------------ BUG-11 */
check("BUG-11: samples past the bifurcation are null gaps and the sweep is partial", () => {
  const r = run(["V * sin(delta) + 0.25 * P_load = 0",
    "V^2 - V * cos(delta) + 0.1 * P_load = 0",
    "@param P_load = 0.5", "@sweep P_load in [0.5, 3.2] steps=30", "@output V"].join("\n"), "explore");
  assert.equal(r.status, "swept-partial");
  assert.equal(r.totalSamples, 30);
  assert.ok(r.validSamples > 0 && r.validSamples < 30, "valid " + r.validSamples);
  assert.ok(r.coverage < 1);
  const gaps = r.series.filter((p) => !p.ok);
  assert.ok(gaps.length > 0);
  for (const g of gaps) assert.equal(g.y, null, "a non-converged sample carries no value");
  assert.ok(r.diagnostics.some((d) => d.code === "explore.coverage" && /PARTIAL-COVERAGE/.test(d.message)));
  assert.equal(r.certificate.verdict, "verified-with-warnings");
  assert.ok(r.certificate.warnings.includes("sweep-coverage"));
});

check("BUG-11: a fully solved sweep stays VERIFIED with no gap warning", () => {
  const r = run("x in [0, 4]\n@output y\ny = x^2\n@param y = 0\n@sweep x in [0, 4] steps=9", "explore");
  assert.equal(r.status, "swept");
  assert.equal(r.coverage, 1);
  assert.equal(r.certificate.verdict, "verified");
});

/* ------------------------------------------------------------------ BUG-12 */
check("BUG-12: @data t / @data f identify the parameters without renaming to x/y", () => {
  const text = ["f = 50 + A * exp(-sigma * t) * cos(w * t)",
    "@data t = 0, 0.5, 1, 1.5, 2, 2.5, 3",
    "@data f = 62.1, 55.0, 50.4, 47.0, 45.2, 44.6, 44.9"].join("\n");
  const problem = Core.parseProblem(text, { mode: "auto" });
  assert.equal(problem.mode, "estimate");
  const r = Core.run(problem, {});
  assert.equal(r.status, "fitted");
  assert.equal(r.independent, "t");
  assert.equal(r.dependent, "f");
  assert.deepEqual(r.names, ["A", "sigma", "w"]);
  assert.ok(r.r2 > 0.9, "R² " + r.r2);
  assert.ok(r.fit.every(Number.isFinite));
  assert.equal(r.certificate.verdict, "verified");
});

check("BUG-12: the classic @data x / @data y form still works", () => {
  const r = run("y = a*x + b\n@data x = 0,1,2,3\n@data y = 1.1,3.2,4.9,7.1", "estimate");
  assert.equal(r.status, "fitted");
  assert.equal(r.independent, "x");
  assert.equal(r.dependent, "y");
  assert.ok(Math.abs(r.params[0] - 1.97) < 0.1, "a = " + r.params[0]);
});

check("BUG-12: two series with no name in the model still resolve by elimination", () => {
  const r = run("power = k * flow^2\n@data flow = 1,2,3\n@data power = 2.1,8.2,18.3", "estimate");
  assert.equal(r.status, "fitted");
  assert.equal(r.independent, "flow");
  assert.equal(r.dependent, "power");
});

/* ------------------------------------------------------------------ BUG-09 */
const adapterPath = new URL("../assets/engines/highs/highs-adapter.mjs", import.meta.url);
if (!fs.existsSync(adapterPath)) {
  console.log("SKIP BUG-09: base archive has no HiGHS adapter payload");
} else {
  const adapter = (await import(adapterPath)).default;
  await adapter.init({});
  const mipText = ["maximize 5*x + 4*y", "constraint 6*x + 4*y <= 24", "constraint x + 2*y <= 6",
    "@integer x [0,10]", "@integer y [0,10]"].join("\n");
  const problem = Core.parseProblem(mipText, { mode: "optimize" });
  const mip = await adapter.solve(problem, {});

  check("BUG-09: HiGHS returns an integral point and the certificate verifies it", () => {
    assert.equal(mip.status, "optimal");
    assert.equal(mip.integrality.violations, 0);
    assert.equal(mip.integrality.ok, true);
    assert.ok(Number.isInteger(mip.values.x) && Number.isInteger(mip.values.y));
    assert.equal(Core.certificate(problem, mip).verdict, "verified");
  });

  check("BUG-09: a fractional integer point is REJECTED by the certificate", () => {
    const tampered = JSON.parse(JSON.stringify(mip));
    tampered.values = Object.assign({}, mip.values, { x: 1.4, y: 2.7 });
    tampered.decisions = [1.4, 2.7];
    tampered.integrality = { declared: ["x", "y"], violations: 2, ok: false, maxDeviation: 0.6 };
    const cert = Core.certificate(problem, tampered);
    assert.equal(cert.verdict, "rejected");
    const row = cert.checks.find((c) => c.id === "integer-integrality");
    assert.ok(row && row.ok === false, "integer-integrality must fail");
    assert.equal(Core.verify(problem, tampered).ok, false);
  });
}

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
