#!/usr/bin/env node
/* IRMI P0.1 acceptance tests: contracts, units, linker, runner, Lens and the
   four required scenarios. Deterministic; no network, clock or storage. */
"use strict";
var assert = require("assert");
var fs = require("fs");
var path = require("path");
var vm = require("vm");
var ROOT = path.resolve(__dirname, "..");
global.window = global;
[
  "assets/domain/canonical-json.js", "assets/domain/fnv1a.js",
  "assets/irmi/contracts.js", "assets/irmi/units.js", "assets/irmi/registry.js",
  "assets/irmi/linker.js", "assets/irmi/runner.js", "assets/irmi/lens.js",
  "assets/irmi/guarantees.js", "assets/irmi/pes.js"
].forEach(function (f) { vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }); });
var I = global.U3VE.IRMI, C = I.contracts, U = I.units;
var M = I.registry.MODELS, A = I.registry.ADAPTERS;
var passed = 0, failed = 0, failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log("ok  " + name); }
  catch (e) { failed++; failures.push({ name: name, error: e }); console.log("FAIL " + name + "\n     " + (e && e.message || e)); }
}
function clone(x) { return JSON.parse(JSON.stringify(x)); }
function model(id) { return clone(M.filter(function (m) { return m.id === id; })[0]); }
function problem(intent, extra) {
  return Object.assign({ id: "problem.test", intent: intent || "ASSESS", question: "q", scope_ref: "atlas:context.test" }, extra || {});
}
function planFor(intent, models, inputs, connections) {
  return I.linker.compile(problem(intent, { required_connections: connections || [] }), models, A, { inputs: inputs || {} });
}
function hasType(plan, type) { return plan.unresolved.some(function (u) { return u.type === type; }); }

test("contract: ModelSpec requires a pinned version and valid ports", function () {
  var bad = C.validateModelSpec({ id: "m", family: "NETWORK", status: "IMPLEMENTED", ports: [] });
  assert.strictEqual(bad.ok, false);
  assert.ok(bad.diagnostics.some(function (d) { return d.field === "version"; }));
});
test("1. °C + MW is a typed refusal", function () {
  assert.throws(function () { U.convert(20, "degC", "MW"); }, /unit mismatch/);
});
test("2. kW -> MW converts exactly", function () {
  assert.ok(Math.abs(U.convert(1000, "kW", "MW") - 1) < 1e-12);
});
test("3. dynamic -> static declares information loss", function () {
  var a = C.assessAdapter(A.filter(function (x) { return x.id === "adapter.min15_to_h"; })[0]);
  assert.strictEqual(a.value.status, "VALIDATED");
  assert.strictEqual(a.value.lossy, true);
  assert.ok(/aggregated/.test(a.value.loss_note));
});
test("4. UNKNOWN parameter is not zero", function () {
  var p = planFor("PREDICT", [model("model.network.flow")], { "model.network.flow.demand": 10 });
  assert.ok(hasType(p, "MISSING_PARAM"));
  assert.strictEqual(p.valid, false);
  var run = I.runner.execute(p, { "model.network.flow.demand": 10 });
  assert.strictEqual(run.verdict, "INCONCLUSIVE");
  assert.strictEqual(run.results.length, 0);
});
test("5. PROB + FUZZY is not merged into one score", function () {
  var merged = I.uncertainty.merge({ type: "PROB", payload: { p: 0.5 } }, { type: "FUZZY", payload: { a: 1 } });
  assert.strictEqual(merged.type, "CONFLICT");
});
test("6. empty scope intersection is OUT_OF_SCOPE", function () {
  var a = model("model.network.flow"), b = model("model.network.flow");
  a.id = "m.a"; b.id = "m.b";
  a.ports = [{ name: "out", direction: "OUT", sem_type: "x:Thing", unit: "MW", kind: "VALUE", scope: { spatial: "NL" }, uncertainty: { type: "NONE", payload: null } }];
  b.ports = [{ name: "in", direction: "IN", sem_type: "x:Thing", unit: "MW", kind: "VALUE", scope: { spatial: "DE" }, uncertainty: { type: "NONE", payload: null } }];
  var p = planFor("PREDICT", [a, b], {});
  assert.ok(hasType(p, "OUT_OF_SCOPE"));
});
test("7. no adapter is NO_PATH", function () {
  var a = model("model.network.flow"), b = model("model.network.flow");
  a.id = "m.out"; b.id = "m.in";
  a.ports = [{ name: "x", direction: "OUT", sem_type: "x:Thing", unit: "kW", kind: "VALUE", scope: {}, uncertainty: { type: "NONE", payload: null } }];
  b.ports = [{ name: "y", direction: "IN", sem_type: "x:Thing", unit: "MWh", kind: "VALUE", scope: {}, uncertainty: { type: "NONE", payload: null } }];
  var p = I.linker.compile(problem("PREDICT", { required_connections: [{ from: "m.out.x", to: "m.in.y" }] }), [a, b], [], { inputs: {} });
  assert.ok(hasType(p, "NO_PATH"));
});
test("8. failing adapter is BLOCKED, never silently used", function () {
  var bad = clone(A[0]); bad.id = "adapter.bad"; bad.tests = [{ input: 1000, expected: 2, tol: 1e-9 }];
  var a = model("model.storage"), b = model("model.network.flow");
  var p = I.linker.compile(problem("PREDICT", { required_connections: [{ from: "model.storage.power_out", to: "model.network.flow.demand" }] }),
    [a, b], [bad], { inputs: { "model.storage.power": 1000, "model.storage.duration": 1, "model.network.flow.capacity": 1 } });
  assert.ok(hasType(p, "BLOCKED"));
  assert.strictEqual(p.valid, false);
});
test("9. missing required parameter is MISSING_PARAM", function () {
  var p = planFor("ASSESS", [model("model.economics")], { "model.economics.price": 50 });
  assert.ok(hasType(p, "MISSING_PARAM"));
});
test("10. unconfirmed causation forbids intervention", function () {
  assert.strictEqual(I.guarantees.interventionAllowed({ correlation: true }).allowed, false);
  assert.strictEqual(I.guarantees.interventionAllowed({ causal_model: true, intervention_allowed: false, evidence_refs: ["e"] }).allowed, false);
  assert.strictEqual(I.guarantees.interventionAllowed({ causal_model: true, intervention_allowed: true, evidence_refs: ["e"] }).allowed, true);
});
test("11. conflicting models are both retained and not averaged", function () {
  var a = model("model.degradation.a"), b = model("model.degradation.b");
  var p = planFor("COMPARE", [a, b], { "model.degradation.a.hotspot_temp": 80, "model.degradation.b.cycles": 100 });
  assert.strictEqual(p.valid, true);
  var run = I.runner.execute(p, { "model.degradation.a.hotspot_temp": 80, "model.degradation.b.cycles": 100 });
  assert.strictEqual(run.verdict, "INCONCLUSIVE");
  assert.strictEqual(run.conflicts.length, 1);
  assert.strictEqual(run.results.filter(function (r) { return r.port === "health"; }).length, 2);
});
test("12. changing a model version changes the BuildPlan hash", function () {
  var p1 = planFor("ASSESS", [model("model.economics")], { "model.economics.served": 1, "model.economics.price": 1 });
  var m2 = model("model.economics"); m2.version = "1.0.1";
  var p2 = planFor("ASSESS", [m2], { "model.economics.served": 1, "model.economics.price": 1 });
  assert.notStrictEqual(p1.hash, p2.hash);
});
test("13. changing inputs changes the inputs hash", function () {
  var p = planFor("ASSESS", [model("model.economics")], { "model.economics.served": 1, "model.economics.price": 1 });
  var r1 = I.runner.execute(p, { "model.economics.served": 1, "model.economics.price": 1 });
  var r2 = I.runner.execute(p, { "model.economics.served": 2, "model.economics.price": 1 });
  assert.notStrictEqual(r1.inputs_hash, r2.inputs_hash);
});
test("14. incompatible time steps are TEMPORAL_MISMATCH", function () {
  var a = model("model.network.flow"), b = model("model.network.flow");
  a.id = "m.a"; b.id = "m.b";
  a.ports = [{ name: "out", direction: "OUT", sem_type: "x:Thing", unit: "MW", kind: "VALUE", scope: { dt: 15 }, uncertainty: { type: "NONE", payload: null } }];
  b.ports = [{ name: "in", direction: "IN", sem_type: "x:Thing", unit: "MW", kind: "VALUE", scope: { dt: 60 }, uncertainty: { type: "NONE", payload: null } }];
  var p = planFor("PREDICT", [a, b], {});
  assert.ok(hasType(p, "TEMPORAL_MISMATCH"));
});
test("15. deterministic rerun reproduces results", function () {
  var inputs = { "model.network.flow.demand": 10, "model.network.flow.capacity": 8 };
  var p = planFor("ASSESS", [model("model.network.flow")], inputs);
  var r1 = I.runner.execute(p, inputs), r2 = I.runner.execute(p, inputs);
  assert.strictEqual(r1.inputs_hash, r2.inputs_hash);
  assert.deepStrictEqual(r1.results, r2.results);
  assert.strictEqual(I.runner.replay(p, r1, { inputs: inputs }).ok, true);
});
test("16. an empty build without edges is a valid L0 result", function () {
  var p = planFor("ASSESS", [model("model.economics")], { "model.economics.served": 1, "model.economics.price": 2 });
  assert.strictEqual(p.valid, true);
  assert.strictEqual(p.edges.length, 0);
  assert.strictEqual(p.strategy, "COEXISTENCE");
});
test("PES: minimum basis is deterministic and reports uncovered targets", function () {
  var r = I.pes.minimumBasis([{ id: "a", covers: ["x", "y"] }, { id: "b", covers: ["y", "z"] }], { target: ["x", "y", "z"] });
  assert.deepStrictEqual(r.selected, ["a", "b"]);
  assert.deepStrictEqual(r.uncovered, []);
});
test("Lens: prose inference is not promoted to OBSERVED", function () {
  var p = I.lens.fromAtlas([{ id: "atlas:n1", title: "n1", evidence: [{ ref: "e1" }] }], { intent: "ASSESS" });
  assert.strictEqual(p.kernel.evidence[0].epistemic_status, "DOCUMENTED");
  assert.strictEqual(p.kernel.signature.UNCERTAINTY.state, "UNKNOWN");
});
test("Scenario A: thermal model composes with degradation", function () {
  var thermal = model("model.thermal"), deg = model("model.degradation.a");
  var inputs = { "model.thermal.electrical_power": 1000, "model.thermal.ambient_temp": 25 };
  var p = I.linker.compile(problem("ASSESS", { required_connections: [{ from: "model.thermal.hotspot_temp", to: "model.degradation.a.hotspot_temp" }] }),
    [thermal, deg], A, { inputs: inputs });
  assert.strictEqual(p.valid, true);
  var r = I.runner.execute(p, inputs);
  assert.strictEqual(r.verdict, "COMPLETED");
  assert.ok(r.results.some(function (x) { return x.port === "hotspot_temp"; }));
});
test("Scenario B: missing capacity is not zero-substituted", function () {
  var p = planFor("PREDICT", [model("model.network.flow")], { "model.network.flow.demand": 50 });
  assert.ok(hasType(p, "MISSING_PARAM"));
  assert.strictEqual(I.runner.execute(p, { "model.network.flow.demand": 50 }).verdict, "INCONCLUSIVE");
});
test("Scenario C: hosting capacity LP composition with OBJECTIVE + CONSTRAINT", function () {
  var inputs = { "model.network.flow.demand": 100, "model.network.flow.capacity": 80, "model.economics.price": 50 };
  var p = I.linker.compile(problem("OPTIMIZE", { required_connections: [
    { from: "model.network.flow.served", to: "model.economics.served" },
    { from: "model.network.flow.constraint", to: "model.hosting.optimization.limit" },
    { from: "model.economics.objective", to: "model.hosting.optimization.objective" }
  ] }), [model("model.network.flow"), model("model.economics"), model("model.hosting.optimization")], A, { inputs: inputs });
  assert.strictEqual(p.valid, true);
  assert.ok(p.edges.some(function (e) { return e.kind === "OBJECTIVE"; }));
  assert.ok(p.edges.some(function (e) { return e.kind === "CONSTRAINT"; }));
  var r = I.runner.execute(p, inputs);
  assert.strictEqual(r.verdict, "COMPLETED");
  assert.ok(r.results.some(function (x) { return x.port === "cost" && x.value === 4000; }));
});
test("Scenario D: conflicting explanations remain unresolved", function () {
  var p = planFor("COMPARE", [model("model.degradation.a"), model("model.degradation.b")],
    { "model.degradation.a.hotspot_temp": 80, "model.degradation.b.cycles": 100 });
  var r = I.runner.execute(p, { "model.degradation.a.hotspot_temp": 80, "model.degradation.b.cycles": 100 });
  assert.strictEqual(r.verdict, "INCONCLUSIVE");
  assert.ok(r.unresolved.some(function (u) { return u.next_action === "RESOLVE_CONFLICT"; }));
});
console.log("\n" + (failed ? "IRMI TESTS FAILED" : "IRMI TESTS PASSED") + " · " + passed + " passed, " + failed + " failed");
if (failed) { failures.forEach(function (f) { console.error(f.name + ": " + (f.error.stack || f.error)); }); process.exit(1); }
