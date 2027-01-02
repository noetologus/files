#!/usr/bin/env node
/* IRMI P0.2 reality/formal-layer tests. Pure; no clock, DOM or network. */
"use strict";
var assert = require("assert");
var fs = require("fs");
var path = require("path");
var vm = require("vm");
var ROOT = path.resolve(__dirname, "..");
global.window = global;
["assets/domain/canonical-json.js", "assets/domain/fnv1a.js", "assets/irmi/contracts.js",
 "assets/irmi/units.js", "assets/irmi/reality.js", "assets/irmi/formal.js", "assets/irmi/pes.js"].forEach(function (f) {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f });
});
var R = global.U3VE.IRMI.reality, F = global.U3VE.IRMI.formal;
var REG = JSON.parse(fs.readFileSync(path.join(ROOT, "data/irmi/formal-registry.json"), "utf8"));
var passed = 0, failed = 0, failures = [];
function test(name, fn) { try { fn(); passed++; console.log("ok  " + name); } catch (e) { failed++; failures.push({ name: name, error: e }); console.log("FAIL " + name + "\n     " + (e && e.message || e)); } }
function makeRecord() {
  var r = R.newRecord({ id: "rec.test", title: "Hosting capacity", kind: "manual", ref: "test" });
  var system = "e1";
  r.entities.push({ id: system, label: "LV network", kind: "AGENT", roles: ["system", "party"], status: "reported", src: "test" });
  r.entities.push({ id: "e2", label: "solar feed-in", kind: "PROCESS", roles: ["resource"], status: "reported", src: "test" });
  r.states.push({ id: "s1", label: "active power", of: system, variable: "P", scale: "numeric", unit: "MW", value: null, t: { kind: "discrete" }, status: "reported", src: "test" });
  r.states.push({ id: "s2", label: "voltage", of: system, variable: "V", scale: "numeric", unit: "kV", value: null, t: { kind: "discrete" }, status: "measured", src: "test" });
  r.relations.push({ id: "r1", kind: "FLOW", from: "e2", to: system, sign: 1, time: "discrete", status: "reported", src: "test", nonlinear: false });
  r.causes.push({ id: "c1", from: "e2", to: "s1", sign: 1, mechanism: "feed-in", evidence: "literature", status: "reported", src: "test", phrase: "solar increases power", conditions: [] });
  r.causes.push({ id: "c2", from: "s1", to: "s2", sign: -1, mechanism: "voltage drop", evidence: "literature", status: "reported", src: "test", phrase: "", conditions: [] });
  r.norms.push({ id: "n1", variable: "s2", op: "<=", value: 1.1, unit: "kV", deontic: "must", issuer: "grid code", status: "reported", src: "test", critical: true });
  r.goals.push({ id: "g1", phrase: "maximize hosting capacity", variable: "s1", direction: "max", target: null, horizon: "2030", stakeholder: "DSO", status: "reported", src: "test" });
  r.interventions.push({ id: "i1", what: "increase transformer capacity", affects: ["s1", "s2"], evidence: "intervention", structural: true, regime: false, status: "reported", src: "test" });
  r.epistemics.data.push({ id: "d1", series: "SCADA", coverage: 0.9, unit: "MW", status: "measured", src: "test" });
  r.epistemics.uncertainty.push("forecast");
  r.time.kind = "discrete"; r.time.data_kind = "discrete"; r.time.note = "hourly";
  r.boundary.scope = "LV feeder"; r.boundary.levels = ["feeder", "substation"]; r.boundary.spatial = true;
  return r;
}
test("reality: record has eight dimensions and two transversals", function () {
  var r = makeRecord(), D = R.dimLevels(r);
  assert.deepStrictEqual(Object.keys(D).sort(), ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "X1", "X2"]);
});
test("reality: signature is computed from counts and statuses, not constants", function () {
  var r = makeRecord(), a = R.signature(r);
  assert.strictEqual(a.features.states.n, 2);
  assert.ok(a.features.states.level > 0.5);
  r.states.push({ id: "s3", label: "current", of: "e1", variable: "I", scale: "numeric", unit: "kA", status: "unknown", src: "test" });
  var c = R.signature(r);
  assert.ok(c.features.states.level < a.features.states.level);
});
test("reality: actual Atlas math/evidence/regulatory shape is reconstructed", function () {
  var r = R.fromAtlasNode({ id: "NX1", title: "Borssele", math: { items: 2, titles: ["Ожидаемый ущерб", "Хвостовые метрики"] }, evidence: [{ kind: "series", title: "nl_co2_share" }], regulatory: ["Netcode elektriciteit"], constraints: ["Цель и срок: 2030"], problem: "Измерить разрыв" });
  assert.strictEqual(r.states.length, 2);
  assert.strictEqual(r.epistemics.data.length, 1);
  assert.ok(r.norms.length >= 2);
  assert.ok(r.goals.length >= 1);
});
test("reality: unknown sign 0 is legal and loops become unsigned", function () {
  var r = makeRecord(); r.causes.push({ id: "c3", from: "s2", to: "e2", sign: 0, mechanism: "unknown", evidence: "hypothesis", status: "unknown", src: "test", conditions: [] });
  var l = R.loops(r);
  assert.ok(l.unsigned.length >= 1);
});
test("reality: validator reports missing carrier and unit", function () {
  var r = makeRecord(); r.states.push({ id: "s9", label: "bad", of: null, variable: "X", scale: "numeric", unit: null, status: "reported", src: "" });
  var d = R.validate(r, REG);
  assert.ok(d.some(function (x) { return x.rule === "T1" && x.severity === "error"; }));
  assert.ok(d.some(function (x) { return x.rule === "T2"; }));
});
test("reality: DDD detects a balancing loop and a critical threshold", function () {
  var r = makeRecord();
  r.causes.push({ id: "c3", from: "s2", to: "e2", sign: 1, mechanism: "feedback", evidence: "literature", status: "reported", src: "test", conditions: [] });
  var d = R.detectDDD(r);
  assert.ok(d.loops.reinforcing + d.loops.balancing >= 1);
  assert.ok(d.objects.some(function (o) { return o.type === "THRESHOLD"; }));
});
test("formal: 27 patterns and 70 theories are aligned without constant scores", function () {
  var r = makeRecord(), sig = R.signature(r), al = F.align(r, sig, REG);
  assert.strictEqual(al.patterns.length, 27);
  assert.strictEqual(al.theories.length, 70);
  var p = al.patterns.filter(function (x) { return x.id === "OPT"; })[0];
  assert.ok(p && p.score >= 0 && p.score <= 1);
  assert.ok(al.theories.every(function (t) { return t.score >= 0 && t.score <= 1; }));
});
test("formal: hard checks block a causal theory without intervention", function () {
  var r = makeRecord(); r.interventions = [];
  var sig = R.signature(r), al = F.align(r, sig, REG);
  var causal = al.theories.filter(function (t) { return t.id === "S.CAUSAL" || t.pattern === "CAUSAL"; });
  assert.ok(causal.length > 0);
  assert.ok(causal.some(function (t) { return t.hard.some(function (h) { return h.id === "H2" && h.ok === false; }); }));
});
test("formal: status ladder advances only with confirmations", function () {
  var r = makeRecord(), sig = R.signature(r), al = F.align(r, sig, REG);
  var candidate = al.theories.filter(function (t) { return t.status !== "INCOMPATIBLE" && t.requires.every(function (d) { return (sig.dims[d] || 0) >= 0.75; }); })[0];
  assert.ok(candidate);
  r.confirmations.assumptions[candidate.id] = true;
  var afterAssumption = F.align(r, R.signature(r), REG);
  assert.ok(afterAssumption.theories.some(function (t) { return t.id === candidate.id && t.rank >= 3; }));
  r.confirmations.models.built.push(candidate.id);
  var afterBuild = F.align(r, R.signature(r), REG);
  assert.ok(afterBuild.theories.some(function (t) { return t.id === candidate.id && t.rank >= 4; }));
});
test("formal: questions are prioritized and include dimension gaps", function () {
  var r = makeRecord(), sig = R.signature(r), al = F.align(r, sig, REG);
  var qs = F.questions(r, sig, al, R.detectDDD(r), R.validate(r, REG), REG);
  assert.ok(qs.questions.length > 0);
  assert.ok(qs.questions.some(function (q) { return q.trigger === "dimension_gap"; }));
  assert.ok(qs.questions.every(function (q) { return q.priority >= 0; }));
});
test("bridge: association is sign 0 and negation is a risk flag", function () {
  var rep = { id: "m1", text: "Solar does not increase voltage.", phases: { collect: { ontology: { classes: { solar: { label: "solar", type: "Asset" }, voltage: { label: "voltage", type: "Quantity" } } }, lexicon: {} }, model: { causal: { edges: [{ from: "solar", to: "voltage", mechanism: "association", verb: "increase", sentence: 0 }] }, equations: { bank: { symbols: {}, datasets: [] }, equations: [] } } } };
  var r = R.fromMathgen(rep);
  assert.strictEqual(r.causes[0].sign, 0);
  assert.ok(r.causes[0].flags.indexOf("BR-4:negation") >= 0);
  assert.strictEqual(r.source.bridge.corrected_default_positive, 1);
});
test("bridge: PFSAE placeholders are not imported", function () {
  var r = R.fromPfsae({ id: "p1", prb: { title: "x", components: { actualState: { value: "критерий A", status: "OBSERVED" } } } });
  assert.strictEqual(r.states.length, 0);
  assert.ok(r.source.notes.some(function (n) { return /placeholder/.test(n); }));
});
test("reality: batch Atlas audit reports empty dimensions without filling them", function () {
  var a = R.auditAtlas([R.fromAtlasNode({ id: "N1", title: "no math", problem: "gap" })]);
  assert.strictEqual(a.schema, "irmi.audit/0.2");
  assert.strictEqual(a.records, 1);
  assert.ok(a.empty.D5 === 1 && a.mean.D5 === 0);
});
test("PES: reality questions can be ranked by deterministic value of information", function () {
  var ranked = global.U3VE.IRMI.pes.activeDiscovery([{ id: "q1", question: "a", priority: 4, cost: 2 }, { id: "q2", question: "b", priority: 3, cost: 1 }]);
  assert.strictEqual(ranked[0].id, "q2");
  assert.strictEqual(ranked[0].value, 3);
});
test("formal: counterfactual audit ranks empty dimensions without claiming evidence", function () {
  var empty = R.newRecord({ id: "empty", title: "empty" });
  var cf = F.counterfactual([empty], REG);
  assert.strictEqual(cf.dimensions.length, 10);
  assert.ok(cf.dimensions.some(function (x) { return x.nodes === 1; }));
  assert.ok(/sensitivity test/.test(cf.note));
});
test("fragment: emitted TZ states uncertainty honestly", function () {
  var r = makeRecord(), sig = R.signature(r), al = F.align(r, sig, REG);
  var qs = F.questions(r, sig, al, R.detectDDD(r), R.validate(r, REG), REG);
  var text = F.fragment(r, al, qs);
  assert.ok(/Фрагмент ТЗ/.test(text));
  assert.ok(/не заменяется нулём/.test(text));
});
console.log("\n" + (failed ? "IRMI REALITY TESTS FAILED" : "IRMI REALITY TESTS PASSED") + " · " + passed + " passed, " + failed + " failed");
if (failed) { failures.forEach(function (f) { console.error(f.name + ": " + (f.error.stack || f.error)); }); process.exit(1); }
