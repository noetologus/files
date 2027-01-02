#!/usr/bin/env node
/* POEE typed-port and category-layer tests. Pure; no DOM, clock or network. */
"use strict";
var assert = require("assert");
var fs = require("fs");
var path = require("path");
var vm = require("vm");
var ROOT = path.resolve(__dirname, "..");
global.window = global;
["assets/domain/canonical-json.js", "assets/domain/fnv1a.js", "assets/irmi/units.js",
 "assets/problem/ports.js", "assets/problem/category.js"].forEach(function (f) {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f });
});
var P = global.U3VE.ProblemSpace.Ports, C = global.U3VE.ProblemSpace.Category;
var passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log("ok  " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e && e.message || e)); } }
function problem(id) { return P.fromProblem({ id: id, title: id }); }
function port(over) { return Object.assign({ id: "p", name: "p", direction: "OUT", kind: "VALUE", sem_type: "state.p", domain: "STATE", role: "FLOW", unit: "MW", cardinality: "ONE" }, over || {}); }

test("ports: Nexus discipline refuses OUT -> OUT", function () {
  var r = P.compatible(port({ direction: "OUT" }), port({ direction: "OUT", sem_type: "state.q" }));
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some(function (x) { return x.code === "PORT-DIRECTION"; }));
});
test("ports: different semantic domains are refused", function () {
  var r = P.compatible(port({}), port({ id: "q", sem_type: "goal.q", domain: "GOAL", direction: "IN" }));
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some(function (x) { return x.code === "PORT-DOMAIN"; }));
});
test("ports: units are checked dimensionally, unknown units fail closed", function () {
  assert.strictEqual(P.compatible(port({ unit: "MW" }), port({ id: "q", direction: "IN", unit: "kW" })).ok, true);
  assert.strictEqual(P.compatible(port({ unit: "MW" }), port({ id: "q", direction: "IN", unit: "degC" })).ok, false);
  assert.strictEqual(P.compatible(port({ unit: "furlong" }), port({ id: "q", direction: "IN", unit: "m" })).ok, false);
});
test("ports: bus connects to a contribution, not to another bus", function () {
  var a = port({ id: "bus", role: "BUS", direction: "OUT" });
  var b = port({ id: "bus2", role: "BUS", direction: "IN" });
  assert.strictEqual(P.compatible(a, b).ok, false);
  assert.strictEqual(P.compatible(a, port({ id: "in", direction: "IN", role: "SINK" })).ok, true);
});
test("ports: a cycle without feedback is blocked", function () {
  var A = problem("A"), B = problem("B");
  var a = P.assemble([A, B], [
    { from: { component: A.id, port: "cause_out" }, to: { component: B.id, port: "cause_in" } },
    { from: { component: B.id, port: "cause_out" }, to: { component: A.id, port: "cause_in" } }
  ]);
  assert.strictEqual(a.status, "BLOCKED");
  assert.ok(a.errors.some(function (x) { return x.code === "PORT-CYCLE"; }));
});
test("ports: a ONE input refuses a second source", function () {
  var A = problem("A"), B = problem("B"), T = problem("T");
  var a = P.assemble([A, B, T], [
    { from: { component: A.id, port: "time_out" }, to: { component: T.id, port: "time_in" } },
    { from: { component: B.id, port: "time_out" }, to: { component: T.id, port: "time_in" } }
  ]);
  assert.strictEqual(a.status, "BLOCKED");
  assert.ok(a.errors.some(function (x) { return x.code === "PORT-CARDINALITY"; }));
});
test("ports: portfolio relation CAUSES becomes a typed connection", function () {
  var p = P.fromPortfolio({ instances: [{ id: "A", title: "A" }, { id: "B", title: "B" }],
    relations: [{ id: "r1", source: "A", target: "B", type: "CAUSES", status: "confirmed" }] }, { byId: {} });
  assert.strictEqual(p.connections.length, 1);
  assert.strictEqual(p.connections[0].domain, "CAUSE");
  assert.strictEqual(p.assembly.errors.length, 0);
});
test("category: free category satisfies identity, closure and associativity", function () {
  var c = C.category({ objects: [{ id: "A", ports: problem("A").ports }, { id: "B", ports: problem("B").ports }],
    morphisms: [{ id: "f", src: "A", dst: "B" }, { id: "g", src: "B", dst: "A" }] });
  var v = C.check(c);
  assert.strictEqual(v.ok, true);
  assert.strictEqual(v.laws.identity, true);
  assert.strictEqual(v.laws.associativity, true);
});
test("category: a missing morphism image makes a partial, not a functor", function () {
  var c = C.category({ objects: [{ id: "A" }, { id: "B" }], morphisms: [{ id: "f", src: "A", dst: "B" }] });
  var f = C.functor({ source: c, target: c, objectMap: { A: "A", B: "B" }, morphismMap: {} });
  var v = C.checkFunctor(f);
  assert.strictEqual(v.status, "PARTIAL_FUNCTOR");
  assert.deepStrictEqual(v.missingMorphisms, ["f"]);
});
test("category: a complete identity functor is accepted", function () {
  var c = C.category({ objects: [{ id: "A" }, { id: "B" }], morphisms: [{ id: "f", src: "A", dst: "B" }] });
  var f = C.functor({ source: c, target: c, objectMap: { A: "A", B: "B" }, morphismMap: { f: "f" } });
  assert.strictEqual(C.checkFunctor(f).status, "FUNCTOR");
});
test("category: naturality failure is reported, not hidden", function () {
  var S = C.category({ objects: [{ id: "A" }, { id: "B" }], morphisms: [{ id: "f", src: "A", dst: "B" }] });
  var T = C.category({ objects: [{ id: "X" }, { id: "Y" }], morphisms: [{ id: "g", src: "X", dst: "Y" }, { id: "h", src: "X", dst: "Y" }] });
  var F = C.functor({ source: S, target: T, objectMap: { A: "X", B: "Y" }, morphismMap: { f: "g" } });
  var G = C.functor({ source: S, target: T, objectMap: { A: "X", B: "Y" }, morphismMap: { f: "h" } });
  var n = C.naturalTransformation({ sourceFunctor: F, targetFunctor: G, components: { A: "id:X", B: "id:Y" } });
  var v = C.checkNaturality(n);
  assert.strictEqual(v.status, "NATURALITY_FAILED");
});
test("category: pushout is a candidate and reports unit conflicts", function () {
  var a = C.object({ id: "A", ports: [port({ id: "p", unit: "MW" })] });
  var b = C.object({ id: "B", ports: [port({ id: "p", unit: "kW" })] });
  var p = C.pushout(a, b);
  assert.strictEqual(p.status, "CANDIDATE");
  assert.strictEqual(p.universal, false);
  assert.ok(p.conflicts.length >= 1);
});
test("category: monoid checks only the declared interface equations", function () {
  var a = C.object({ id: "A", ports: [port({ id: "p" })] });
  var m = C.checkMonoid(a, C.object({ id: "B", ports: [] }), C.unit());
  assert.strictEqual(m.status, "CHECKED_ON_INTERFACES");
  assert.strictEqual(m.unitLeft, true);
});
console.log("\nPOEE PORTS/CATEGORY TESTS " + (failed ? "FAILED" : "PASSED") + " · " + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
