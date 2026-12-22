#!/usr/bin/env node
/* v29.3 regressions for the industrial audit (SUPER-TZ) defects that are
   reproducible in the base tree:
   SOLVER-01 optimize with no objective reported a numeric failure instead of
             `no-objective`; an empty editor must stay `no-variables`.
   SOLVER-02 a bank whose text does not match the chosen mode must surface the
             mode error, not an empty result.
   SYNTH-01 `MW + kW` was dimensionally legal and numerically wrong, and the
             unit layer still printed "units consistent".
   SYNTH-02 `<name> [unit] = value` lost its target and its unit in the parser.
   SYNTH-03 the Solver handoff kept the `[unit]` annotations and always asked
             for the Solve tab.
   SYNTH-04 a MW series was offered to every symbol, whatever its dimension.
   NEXUS-01 the extractor split multi-word names, accepted a negative energy,
             ignored kW→MW and re-read named numbers as free-standing hints. */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

globalThis.window = globalThis;
for (const file of ["assets/domain/canonical-json.js", "assets/domain/fnv1a.js",
  "assets/expr.js", "assets/synth/linalg.js", "assets/synth/bank.js",
  "assets/synth/optimize.js", "assets/synth/ode.js", "assets/synth/units.js",
  "assets/synth/bindings.js", "assets/nexus/units.js", "assets/nexus/typed.js",
  "assets/nexus/extract.js", "assets/solver/solver-core.js",
  "assets/domain/handoff.js", "assets/solver/solver-handoff.js"]) {
  vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
}
const Core = U3VE.SolverCore;
const run = (text, mode, opts) => Core.run(Core.parseProblem(text, { mode }), opts || {});
let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e && e.message || e)); }
}

/* ------------------------------------------------------------------ SOLVER-01 */
check("SOLVER-01 optimize without an objective is no-objective, not a numeric miss", () => {
  const r = run("x + y = 4\nx in [0, 10]\ny in [0, 10]", "optimize");
  assert.equal(r.status, "no-objective");
  assert.ok((r.diagnostics || []).some((d) => d.code === "objective.empty"));
});

check("SOLVER-01 an empty editor reports bank.empty, never a numeric miss", () => {
  const r = run("", "solve");
  assert.equal(r.status, "invalid");
  assert.ok((r.diagnostics || []).some((d) => d.code === "bank.empty"));
});

/* ------------------------------------------------------------------ SOLVER-02 */
check("SOLVER-02 a mode error is a diagnostic the UI can name", () => {
  const p = Core.parseProblem("x + y = 4\nx in [0, 10]", { mode: "optimize" });
  assert.ok((p.diagnostics || []).some((d) => d.code === "objective.empty" && d.severity === "error"));
});

/* ------------------------------------------------- CORE-01 (audit, core) */
check("CORE-01 an assignment target is recomputed from the root", () => {
  const r = run("y^2 = 25\nz = y^2\ny in [0, 6]", "solve");
  assert.equal(r.status, "solved");
  assert.equal(r.values.y, 5);
  assert.equal(r.values.z, 25, "z kept the value it had at the starting point");
  assert.ok((r.equationResiduals || []).every((e) => Math.abs(e.residual) < 1e-9));
});

check("CORE-01 an explore sample satisfies the implicit equation", () => {
  const r = Core.run(Core.parseProblem("y^2 + x^2 = 25\nz = y^2\nx in [-5, 5]\ny in [0, 6]", { mode: "explore" }), { variable: "x", samples: 5 });
  assert.equal(r.status, "swept");
  assert.equal(r.validSamples, r.totalSamples);
  r.series.forEach((s) => {
    const y = Math.sqrt(Math.max(0, s.y));
    assert.ok(Math.abs(s.x * s.x + y * y - 25) < 1e-6, "sample at x=" + s.x + " violates x^2 + y^2 = 25");
  });
});

/* ------------------------------------------------------------------ SYNTH-01 */
check("SYNTH-01 MW + kW is refused with UNIT-SCALE-MISMATCH", () => {
  const symbols = { P_gen: { unit: "MW" }, P_pv: { unit: "kW" }, P_load: { unit: "MW" }, P_total: { unit: "MW" } };
  const out = U3VE.NexusUnits.checkEquation("P_total", "P_gen + P_pv - P_load", symbols);
  assert.equal(out.ok, false);
  assert.equal(out.code, "UNIT-SCALE-MISMATCH");
  assert.match(out.reason, /\[MW\] and \[kW\]/);
  assert.match(out.reason, /1e-3/);
});

check("SYNTH-01 the same units and the same scale stay clean", () => {
  const symbols = { a: { unit: "MW" }, b: { unit: "MW" }, c: { unit: "MW" } };
  assert.equal(U3VE.NexusUnits.checkEquation("c", "a + b", symbols).ok, true);
  const one = { a: { unit: "kW" }, b: { unit: "kW" }, c: { unit: "kW" } };
  assert.equal(U3VE.NexusUnits.checkEquation("c", "a - b", one).ok, true);
});

check("SYNTH-01 a mixed bank fails the unit layer and passes after normalisation", () => {
  const bank = {
    schema: "u3ve.bank/1.2",
    symbols: {
      P_gen: { unit: "MW", role: "independent", min: 0, max: 50 },
      P_pv: { unit: "kW", role: "independent", min: 0, max: 9000 },
      P_load: { unit: "MW", role: "parameter", value: 12.5 },
      P_total: { unit: "MW", role: "output" }
    },
    equations: [{ id: "e1", lhs: "P_total", rhs: "P_gen + P_pv - P_load", target: "P_total" }]
  };
  const bad = U3VE.SynthUnits.checkBank(bank);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.code === "UNIT-SCALE-MISMATCH" && /equation P_total/.test(e.message)));
  const fixed = JSON.parse(JSON.stringify(bank));
  fixed.symbols.P_pv.unit = "MW";
  assert.equal(U3VE.SynthUnits.checkBank(fixed).ok, true);
});

/* ------------------------------------------------------------------ SYNTH-02 */
const FRAGMENT = ["P_gen [MW] in [0, 50]", "P_pv [kW] = 4500", "P_load [MW] = 12.5",
  "cost [€/MWh] = 45 * P_gen", "P_total [MW] = P_gen + P_pv - P_load"].join("\n");

check("SYNTH-02 <name> [unit] = value keeps the unit and the name", () => {
  const b = U3VE.SynthesisBank.fromText(FRAGMENT);
  assert.equal(b.symbols.P_pv.unit, "kW");
  assert.equal(b.symbols.P_pv.role, "constant");
  assert.equal(b.symbols.P_pv.value, 4500);
  assert.equal(b.symbols.P_load.unit, "MW");
});

check("SYNTH-02 <name> [unit] = expression becomes a targeted assignment", () => {
  const b = U3VE.SynthesisBank.fromText(FRAGMENT);
  const cost = b.equations.filter((e) => e.target === "cost")[0];
  assert.ok(cost, "cost equation missing");
  assert.equal(cost.rhs, "45 * P_gen");
  assert.equal(cost.kind, "assignment");
  assert.equal(b.symbols.cost.unit, "€/MWh");
  assert.ok(b.equations.every((e) => e.target), "an equation lost its target");
});

/* ------------------------------------------------------------------ SYNTH-03 */
check("SYNTH-03 the handoff strips [unit] and keeps ranges", () => {
  const out = U3VE.SolverHandoff.stripUnits(FRAGMENT);
  assert.equal(out, "P_gen in [0, 50]\nP_pv = 4500\nP_load = 12.5\ncost = 45 * P_gen\nP_total = P_gen + P_pv - P_load");
  assert.doesNotMatch(out, /\[MW\]|\[kW\]|\[€\/MWh\]/);
});

check("SYNTH-03 the stripped text parses and solves", () => {
  const text = U3VE.SolverHandoff.stripUnits(FRAGMENT);
  const r = run(text, "solve");
  assert.equal(r.status, "solved");
  assert.ok(Math.abs(r.values.P_total - (r.values.P_gen + 4500 - 12.5)) < 1e-9);
});

check("SYNTH-03 the sender picks the tab the model belongs to", () => {
  const modeFor = U3VE.SolverHandoff.modeFor;
  assert.equal(modeFor({ equations: [{ lhs: "dT/dt", rhs: "-k*T" }] }), "simulate");
  assert.equal(modeFor({ equations: [{ lhs: "dSoC/dt", rhs: "-0.1" }] }), "simulate");
  assert.equal(modeFor({ equations: [], objective: "3*x" }), "optimize");
  assert.equal(modeFor({ equations: [], options: { sweep: "P_load" } }), "explore");
  assert.equal(modeFor({ equations: [] }), "solve");
});

/* ------------------------------------------------------------------ SYNTH-04 */
check("SYNTH-04 a series reaches only a dimension-compatible symbol", () => {
  /* The panel may still ASK about a same-dimension series; what it must never
     do is offer MW to MWh, °C or €/MWh, or any row to a binary symbol. */
  const cat = [{ id: "rte-cons", unit: "MW", n: 24, tokens: ["power"] },
    { id: "soc-series", unit: "MWh", n: 24, tokens: ["soc"] }];
  const units = { SOC_1: "MWh", P_1: "MW", T_1: "degC", c_1: "EUR/MWh" };
  const ids = (sym) => (U3VE.Bindings.decide(sym, cat, { units }).candidates || []).map((c) => c.dataset);
  assert.deepEqual(ids("SOC_1"), ["soc-series"]);
  assert.deepEqual(ids("T_1"), []);
  assert.deepEqual(ids("c_1"), []);
  assert.deepEqual(ids("P_1"), ["rte-cons"], "a MW series is a compatible candidate for a MW symbol");
  const scoped = U3VE.Bindings.decide("P_1", cat, { units, series: ["rte-cons"] });
  assert.deepEqual(scoped.candidates.map((c) => c.dataset), ["rte-cons"]);
  assert.equal(scoped.candidates[0].reasons.indexOf("unit MW") >= 0, true);
});

check("SYNTH-04 a binary symbol takes no continuous series", () => {
  const cat = [{ id: "rte-cons", unit: "MW", n: 24 }];
  const out = U3VE.Bindings.decide("u_1", cat, { units: { u_1: "MW" }, kinds: { u_1: "binary" }, series: ["rte-cons"] });
  assert.deepEqual(out.candidates, []);
});

/* ------------------------------------------------------------------ NEXUS-01 */
const NEXUS_TEXT = "Wind capacity = 4500 kW, Gas price = 250 EUR/MWh, Battery energy = -500 MWh, Heat demand = 12000 MW.";
const nx = U3VE.NexusExtract.extract(NEXUS_TEXT);

check("NEXUS-01 a multi-word name stays one quantity", () => {
  const names = nx.numbers.map((n) => n.name);
  assert.deepEqual(names, ["Wind capacity", "Gas price", "Battery energy", "Heat demand"]);
});

check("NEXUS-01 a negative energy is an error, not a value", () => {
  const row = nx.numbers.filter((n) => n.name === "Battery energy")[0];
  assert.equal(row.value, -500);
  assert.equal(row.invalid, true);
  assert.ok(nx.warnings.some((w) => w.code === "extract.bounds" && w.severity === "error" && /Battery energy/.test(w.message)));
});

check("NEXUS-01 kW is normalised to MW and named numbers are not re-read", () => {
  const row = nx.numbers.filter((n) => n.name === "Wind capacity")[0];
  assert.deepEqual(row.normalized, { value: 4.5, unit: "MW" });
  assert.equal(nx.numbers.length, 4, "free-standing scan duplicated a named number");
  assert.equal(nx.numbers.filter((n) => /^value\d+$/.test(n.name)).length, 0);
});

check("NEXUS-01 a positive capacity produces no bound warning", () => {
  const clean = U3VE.NexusExtract.extract("Heat demand = 12000 MW");
  assert.equal(clean.warnings.length, 0);
  assert.equal(clean.numbers[0].invalid, undefined);
});

/* ------------------------------------------------------------- MAT-01 */
/* The ladder used to read `causal.counts.edges` unconditionally: a causal
   layer that failed before building counts threw a TypeError and the whole
   analysis was lost. Load the Mathesis layer and drive both shapes. */
for (const file of fs.readdirSync("assets/mathesis").filter((f) => f.endsWith(".js") && f !== "ui.js")) {
  vm.runInThisContext(fs.readFileSync("assets/mathesis/" + file, "utf8"), { filename: file });
}

check("MAT-01 a causal layer without counts cannot crash the ladder", () => {
  const r = U3VE.Mathesis.analyze("Котёл выдаёт 120 МВт тепла.\nНасос потребляет 45 кВт.");
  assert.ok(r && r.ladder && Array.isArray(r.ladder.gates), "analyze returned no ladder");
  const causal = r.ladder.gates.filter((g) => g.id === "causal")[0];
  assert.ok(causal, "ladder has no causal gate");
  assert.doesNotMatch(String(causal.detail), /undefined|NaN/);
});

check("MAT-01 a narrative without causal edges reports why, not a number", () => {
  const r = U3VE.Mathesis.analyze("Котёл выдаёт 120 МВт тепла.");
  const causal = r.ladder.gates.filter((g) => g.id === "causal")[0];
  assert.equal(causal.ok, false);
  assert.match(String(causal.detail), /causal|edges/i);
});

check("MAT-01 a Russian report still reaches the model level", () => {
  const r = U3VE.Mathesis.analyze("Ветер увеличивает выработку. Выработка снижает цену. Цена ограничивает спрос.");
  assert.ok(r.counts && r.counts.edges >= 1, "causal edges were not extracted");
  const model = r.ladder.gates.filter((g) => g.id === "model")[0];
  assert.ok(model, "ladder has no model gate");
  assert.doesNotMatch(String(model.detail), /undefined|NaN/);
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
