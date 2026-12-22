#!/usr/bin/env node
/* U3VE v21 test suite. Deterministic, dependency-free: node tests/run.js */
"use strict";
var assert = require("assert");
var fs = require("fs");
var path = require("path");

var ROOT = path.resolve(__dirname, "..");
global.window = global;
function load(rel) { require(path.join(ROOT, rel)); }
[
  "assets/domain/canonical-json.js", "assets/domain/fnv1a.js", "assets/domain/handoff.js",
  "assets/domain/dim-algebra.js", "assets/domain/dm.js", "assets/domain/ladder.js",
  "assets/domain/qualia.js", "assets/domain/archetypes.js", "assets/domain/planner.js",
  "assets/understanding/c1_lexicon.js", "assets/understanding/c2_semgraph.js",
  "assets/understanding/c4_quant.js", "assets/understanding/c5_laws.js",
  "assets/understanding/pipeline.js",
  "assets/expr.js", "assets/nexus/units.js", "assets/synth/bank.js", "assets/synth/bindings.js", "assets/synth/solver.js",
  "assets/synth/graph.js", "assets/synth/ident.js", "assets/synth/propagate.js",
  "assets/synth/diagnose.js", "assets/synth/units.js", "assets/synth/conflicts.js",
  "assets/synth/linalg.js", "assets/synth/exact.js", "assets/synth/optimize.js",
  "assets/synth/symbolic.js", "assets/synth/problem.js", "assets/synth/deriver.js",
  "assets/synth/ode.js", "assets/synth/discover.js", "assets/synth/kernel.js",
  "assets/synth/synth.js",
  "assets/engine/runtime.js", "assets/engine/runtime2.js", "assets/render/axis-basis.js",
  "assets/solver/solver-handoff.js", "assets/solver/solver-core.js",
  "assets/adapters/transfer-local.js", "assets/adapters/transfer-file.js",
  "assets/adapters/transfer-url.js", "assets/adapters/storage-local.js",
  "assets/adapters/clock-browser.js", "assets/application/import-bank.js", "assets/application/import-mir.js",
  "assets/synth/large-import.js",
  "assets/mathesis/lexicon.js", "assets/mathesis/ontology.js", "assets/mathesis/graph.js",
  "assets/mathesis/causal.js", "assets/mathesis/equations.js", "assets/mathesis/reasoning.js",
  "assets/mathesis/mathesis.js"
].forEach(load);

var U = global.U3VE;
var passed = 0, failed = 0, failures = [], asyncTests = [];
function test(name, fn) {
  try { fn(); passed++; console.log("ok  " + name); }
  catch (e) { failed++; failures.push({ name: name, error: e }); console.log("FAIL  " + name + "\n      " + (e && e.message || e)); }
}
function testAsync(name, fn) { asyncTests.push({ name: name, fn: fn }); }
function fixedClock(seconds) { return { now: function () { return seconds; } }; }
function memStorage() {
  var map = Object.create(null);
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
    setItem: function (k, v) { map[k] = String(v); },
    removeItem: function (k) { delete map[k]; },
    keys: function () { return Object.keys(map); }
  };
}

var TEXT = "Из двух городов, расстояние между которыми 200 км, навстречу друг другу выехали два автомобиля. Скорость первого — 60 км/ч, скорость второго — 40 км/ч. Первый проехал x км, второй — y км. Они встретились через t часов. Расстояние всегда положительно. Выручка не используется.";
var bank = {
  schema: "u3ve.bank/1.1", id: "test-bank",
  symbols: {
    distance: { role: "constant", value: 200, unit: "km" },
    v1: { role: "constant", value: 60, unit: "km/h" },
    v2: { role: "constant", value: 40, unit: "km/h" },
    x: { role: "variable", unit: "km" }, y: { role: "variable", unit: "km" }, t: { role: "variable", unit: "h" }
  },
  equations: [
    { id: "law_balance_legs", lhs: "x + y", rhs: "distance", target: "" },
    { id: "law_closure_x", lhs: "x", rhs: "v1*t", target: "x" },
    { id: "law_closure_y", lhs: "y", rhs: "v2*t", target: "y" }
  ],
  constraints: [], options: {}
};

/* 1 · hashing and canonical form */
test("FNV-1a known vectors", function () {
  assert.strictEqual(U.FNV1a.hex("").toLowerCase(), "811c9dc5");
  assert.strictEqual(U.FNV1a.hex("a").toLowerCase(), "e40c292c");
  assert.strictEqual(U.FNV1a.hex("abc").toLowerCase(), "1a47e90b");
});
test("canonical JSON sorts keys but preserves arrays", function () {
  var a = U.CanonicalJSON.stringify({ b: 1, a: [2, 1], c: { z: 1, y: 2 } });
  var b = U.CanonicalJSON.stringify({ c: { y: 2, z: 1 }, a: [2, 1], b: 1 });
  assert.strictEqual(a, b);
  assert.strictEqual(a, '{"a":[2,1],"b":1,"c":{"y":2,"z":1}}');
});
test("canonical JSON rejects cycles instead of hanging", function () {
  var x = {}; x.self = x;
  assert.throws(function () { U.CanonicalJSON.stringify(x); });
});

test("Mathesis bank seals after C1-C5 leaves output ranges open", function () {
  var report = U.Mathesis.analyze("A gas power plant supplies electricity to the grid. Gas price increases cost. The operator minimizes cost. The environmental constraint limits emissions.");
  var b = U.Mathesis.toBank(report);
  assert.ok(b && b.equations.length > 0, "a draft bank is required");
  Object.keys(b.symbols).forEach(function (k) {
    ["min", "max", "value", "step"].forEach(function (f) {
      assert.ok(isFinite(b.symbols[k][f]), k + "." + f + " must be finite");
    });
  });
  var sealed = U.Handoff.seal("bank", b, { clock: fixedClock(1000), origin: { page: "mathesis", action: "send-bank" } });
  assert.strictEqual(sealed.ok, true);
});

/* 2 · handoff contract */
test("seal -> read round trip", function () {
  var s = U.Handoff.seal("bank", bank, { clock: fixedClock(1000), origin: { page: "mathesis", action: "send-bank" } });
  assert.strictEqual(s.ok, true);
  var r = U.Handoff.read(s.envelope, 1001);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.payload.id, "test-bank");
  assert.strictEqual(s.envelope.envelopeId.slice(0, 3), "he-");
});
test("missing, malformed and unsupported envelopes are named", function () {
  assert.strictEqual(U.Handoff.read(null, 1).code, "H-01");
  assert.strictEqual(U.Handoff.read("{bad", 1).code, "H-08");
  assert.strictEqual(U.Handoff.read({ schema: "u3ve.handoff/3.0" }, 1).code, "H-02");
  assert.strictEqual(U.Handoff.read({ schema: "u3ve.handoff/2.0", kind: "wat" }, 1).code, "H-06");
});
test("handoff seal tolerates open numeric ranges instead of failing", function () {
  var b = JSON.parse(JSON.stringify(bank));
  b.symbols.x.min = NaN; b.symbols.x.max = NaN; b.symbols.x.step = NaN;
  var s = U.Handoff.seal("bank", b, { clock: fixedClock(1000), origin: { page: "mathesis", action: "send-bank" } });
  assert.strictEqual(s.ok, true);
  var r = U.Handoff.read(s.envelope, 1001);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.payload.symbols.x.min, null);
});
test("checksum catches tampering", function () {
  var s = U.Handoff.seal("bank", bank, { clock: fixedClock(1000) });
  s.envelope.payload.symbols.x.value = 999;
  var r = U.Handoff.read(s.envelope, 1001);
  assert.strictEqual(r.code, "H-03");
});
test("TTL is 24h and expiry is explicit", function () {
  var s = U.Handoff.seal("bank", bank, { clock: fixedClock(1000) });
  assert.strictEqual(s.envelope.expiresAt, 1000 + 86400);
  assert.strictEqual(U.Handoff.read(s.envelope, 1000 + 86400).code, "H-04");
  assert.strictEqual(U.Handoff.read(s.envelope, 1000 + 86399).ok, true);
});
test("duplicate envelope is refused with H-09", function () {
  var s = U.Handoff.seal("bank", bank, { clock: fixedClock(1000) });
  var seen = {}; seen[s.envelope.envelopeId] = true;
  assert.strictEqual(U.Handoff.read(s.envelope, 1001, { seen: seen }).code, "H-09");
});
test("unknown origin action is refused with H-07", function () {
  var s = U.Handoff.seal("bank", bank, { clock: fixedClock(1000), origin: { action: "made-up" } });
  assert.strictEqual(s.ok, false);
  assert.strictEqual(s.code, "H-07");
});
test("bank payload validation names the missing field", function () {
  var s = U.Handoff.seal("bank", { schema: "u3ve.bank/1.1", symbols: {} }, { clock: fixedClock(1) });
  assert.strictEqual(s.code, "H-05");
  assert.ok(/equations/.test(s.message));
});
test("oversized payload is refused before it reaches storage", function () {
  var big = JSON.parse(JSON.stringify(bank));
  big.symbols.big = { role: "variable", note: new Array(40000).join("x") };
  assert.strictEqual(U.Handoff.seal("bank", big, { clock: fixedClock(1) }).code, "H-11");
});
test("legacy v20 keys migrate once", function () {
  var st = memStorage();
  st.setItem("u3ve.mathgen.pending", JSON.stringify(bank));
  st.setItem("u3ve.synth.pending", JSON.stringify({ id: "m1", formulaText: "x" }));
  var out = U.Handoff.legacy(st);
  assert.strictEqual(out.bank.id, "test-bank");
  assert.strictEqual(out.modelSpec.id, "m1");
  assert.deepStrictEqual(out.removed.sort(), ["u3ve.mathgen.pending", "u3ve.synth.pending"]);
});
test("sweep removes stale and corrupt envelopes, keeps fresh ones", function () {
  var st = memStorage();
  var fresh = U.Handoff.seal("bank", bank, { clock: fixedClock(1000) }).envelope;
  var stale = U.Handoff.seal("bank", bank, { clock: fixedClock(1000) }).envelope;
  stale.expiresAt = 1;
  st.setItem("fresh", JSON.stringify(fresh));
  st.setItem("stale", JSON.stringify(stale));
  st.setItem("bad", "{oops");
  var out = U.Handoff.sweep(st, ["fresh", "stale", "bad"], 2000);
  assert.deepStrictEqual(out.kept, ["fresh"]);
  assert.deepStrictEqual(out.removed.sort(), ["bad", "stale"]);
});


test("handoff v2: envelope identity binds payload and origin", function () {
  var a = U.Handoff.seal("bank", bank, { ts: 10, origin: { page: "mathesis", action: "send-bank" } }).envelope;
  var b = U.Handoff.seal("bank", bank, { ts: 11, origin: { page: "mathesis", action: "send-bank" } }).envelope;
  assert.notStrictEqual(a.envelopeId, b.envelopeId);
  assert.strictEqual(a.tier, "B");
  assert.strictEqual(U.Handoff.read(a, 11).ok, true);
});
test("handoff v2: identity tamper is H-13 and missing tier is H-14", function () {
  var env = U.Handoff.seal("bank", bank, { ts: 10, origin: { page: "mathesis", action: "send-bank" } }).envelope;
  env.envelopeId = "he-000000000000";
  assert.strictEqual(U.Handoff.read(env, 11).code, "H-13");
  var env2 = U.Handoff.seal("bank", bank, { ts: 10, origin: { page: "mathesis", action: "send-bank" } }).envelope;
  delete env2.tier;
  assert.strictEqual(U.Handoff.read(env2, 11).code, "H-14");
});
test("handoff v2: unknown page, action and tier are refused", function () {
  assert.strictEqual(U.Handoff.seal("bank", bank, { origin: { page: "evil", action: "send-bank" } }).code, "H-07");
  assert.strictEqual(U.Handoff.seal("bank", bank, { origin: { page: "mathesis", action: "evil" } }).code, "H-07");
  assert.strictEqual(U.Handoff.seal("bank", bank, { tier: "Z" }).code, "H-14");
  var env = U.Handoff.seal("bank", bank, { ts: 10, origin: { page: "mathesis", action: "send-bank" } }).envelope;
  env.tier = "Z";
  assert.strictEqual(U.Handoff.read(env, 11).code, "H-14");
  var noOrigin = U.Handoff.seal("bank", bank, { ts: 10 }).envelope;
  delete noOrigin.origin;
  assert.strictEqual(U.Handoff.read(noOrigin, 11).code, "H-05");
});
test("solver task travels as a v2 solver-task envelope", function () {
  var st = memStorage();
  var prev = globalThis.localStorage;
  globalThis.localStorage = st;
  try {
    var out = U.SolverHandoff.offer("x + y = 2\nx = 1", { mode: "solve", source: "synthesis", node: "n1" });
    assert.strictEqual(out.ok, true);
    assert.strictEqual(out.envelope.schema, U.Handoff.SCHEMA);
    assert.strictEqual(out.envelope.kind, "solver-task");
    var got = U.SolverHandoff.consume();
    assert.strictEqual(got.meta.node, "n1");
    assert.strictEqual(got.schema, U.Handoff.SCHEMA);
  } finally { globalThis.localStorage = prev; }
});

test("stand is one page with one name: the alias is rewritten, not admitted", function () {
  var sealed = U.Handoff.seal("bank", bank, { ts: 10, origin: { page: "stand", action: "send-to-solver" } });
  assert.strictEqual(sealed.ok, true);
  assert.strictEqual(sealed.envelope.origin.page, "index", "stand must canonicalise to index");
  assert.strictEqual(U.Handoff.read(sealed.envelope, 11).ok, true);
  assert.strictEqual(U.Handoff.seal("bank", bank, { origin: { page: "standish", action: "send-bank" } }).code, "H-07");
  assert.strictEqual(U.Handoff.seal("bank", bank, { origin: { page: "index", action: "send-to-solver" } }).envelope.origin.page, "index");
});

test("solver task offered by the stand seals as a solver-task envelope", function () {
  var st = memStorage(), prev = globalThis.localStorage;
  globalThis.localStorage = st;
  try {
    var out = U.SolverHandoff.offer("maximize x\nx in [0, 1]", { mode: "optimize", source: "stand", title: "Stand model" });
    assert.strictEqual(out.ok, true, out.message || "offer refused");
    assert.strictEqual(out.envelope.kind, "solver-task");
    assert.strictEqual(out.envelope.origin.page, "index");
    assert.strictEqual(out.envelope.origin.action, "send-to-solver");
    var got = U.SolverHandoff.consume();
    assert.strictEqual(got.text, "maximize x\nx in [0, 1]");
  } finally { globalThis.localStorage = prev; }
});

test("optimize reads standard LP spelling: min, subject to, bare rows and bounds", function () {
  var problem = U.SolverCore.parseProblem(
    "min 3*x + 2*y\nsubject to:\nx + y >= 10\nx >= 0\ny >= 0\nx <= 10\ny <= 10", { mode: "optimize" });
  assert.strictEqual(problem.objectiveSense, "min");
  assert.strictEqual(problem.bank.constraints.length, 1, "bare row must become one constraint");
  assert.strictEqual(problem.bank.constraints[0].op, ">=");
  assert.strictEqual(problem.bank.symbols.x.min, 0);
  assert.strictEqual(problem.bank.symbols.x.max, 10);
  var res = U.SolverCore.run(problem, {});
  assert.strictEqual(res.status, "optimal-found");
  assert.strictEqual(Math.round(res.objective), 20, "min 3x+2y over x+y>=10 is 20");
});

test("a one-sided bound refuses with the DSL hint instead of a bare no-variables", function () {
  var problem = U.SolverCore.parseProblem("min 3*x + 2*y\nsubject to:\nx + y >= 10\nx >= 0\ny >= 0", { mode: "optimize" });
  var res = U.SolverCore.run(problem, {});
  assert.strictEqual(res.status, "unbounded");
  assert.ok(res.diagnostics.some(function (d) { return d.code === "E-UNBOUNDED"; }), "E-UNBOUNDED is missing");
  assert.ok(res.diagnostics.some(function (d) { return d.code === "optimize.grammar" && /x in \[0, 10\]/.test(d.message); }), "grammar hint is missing");
});

test("empty optimize text reports no variables and the DSL hint", function () {
  var res = U.SolverCore.run(U.SolverCore.parseProblem("nothing to see here", { mode: "optimize" }), {});
  assert.strictEqual(res.status, "no-variables");
  assert.ok(res.diagnostics.some(function (d) { return d.code === "optimize.grammar"; }), "grammar hint is missing");
});

test("solve honours an interval: the range bounds the search, it does not pin x", function () {
  var pos = U.SolverCore.run(U.SolverCore.parseProblem("x^2 = 4\nx in [0.1, 10]", { mode: "solve" }), {});
  assert.strictEqual(pos.status, "solved");
  assert.ok(Math.abs(pos.values.x - 2) < 1e-6, "positive range must keep the positive root: " + pos.values.x);
  var neg = U.SolverCore.run(U.SolverCore.parseProblem("x^2 = 4\nx in [-10, -0.1]", { mode: "solve" }), {});
  assert.ok(Math.abs(neg.values.x + 2) < 1e-6, "negative range must keep the negative root: " + neg.values.x);
  var lin = U.SolverCore.run(U.SolverCore.parseProblem("x + y = 3\nx - y = 1\nx in [0, 10]\ny in [0, 10]", { mode: "solve" }), {});
  assert.strictEqual(lin.status, "solved");
  assert.ok(Math.abs(lin.values.x - 2) < 1e-6 && Math.abs(lin.values.y - 1) < 1e-6, JSON.stringify(lin.values));
});

test("one line may declare several parameters and several data series", function () {
  var p = U.SolverCore.parseProblem("@param L = 100 G = 20\nx = L/G", { mode: "analyze" });
  assert.strictEqual(p.params.L.value, 100);
  assert.strictEqual(p.params.G.value, 20);
  var r = U.SolverCore.run(p, {});
  assert.strictEqual(r.status, "solved");
  assert.ok(Math.abs(r.solution.values.x - 5) < 1e-9, "x = L/G must be 5, got " + r.solution.values.x);
  var d = U.SolverCore.parseProblem("@data x = [0, 1, 2, 3] y = [1, 3, 5, 7]\ny = a*x + b", { mode: "estimate" });
  assert.deepStrictEqual(d.data.x, [0, 1, 2, 3]);
  assert.deepStrictEqual(d.data.y, [1, 3, 5, 7]);
  var fit = U.SolverCore.run(d, {});
  assert.strictEqual(fit.status, "fitted");
  assert.ok(Math.abs(fit.params[0] - 2) < 1e-6 && Math.abs(fit.params[1] - 1) < 1e-6, JSON.stringify(fit.params));
});

test("an unknown directive names its line and never reaches the equation bank", function () {
  var p = U.SolverCore.parseProblem("@sweep k in [1, 10] steps=10\n@outputs x\nx = k", { mode: "explore" });
  var err = p.diagnostics.filter(function (d) { return d.code === "directive.unknown"; })[0];
  assert.ok(err, "the unknown directive is not reported");
  assert.ok(/line 2/.test(err.message), "the line number is missing: " + err.message);
  assert.strictEqual(p.bank.equations.length, 1, "the directive leaked into the bank");
});

test("sweep directive carries the range and the step count", function () {
  var p = U.SolverCore.parseProblem("@sweep k in [1, 10] steps=10\nx = a*k\na in [1, 5]\n@output x", { mode: "explore" });
  assert.strictEqual(p.sweep, "k");
  assert.strictEqual(p.sweepSteps, 10);
  var r = U.SolverCore.run(p, {});
  assert.strictEqual(r.status, "swept");
  assert.strictEqual(r.series.length, 10);
  assert.ok(r.series.every(function (pt) { return pt.ok; }), "some samples failed");
  assert.strictEqual(r.certificate.verdict, "verified");
});

test("an integer modifier is read and the built-in engine names the engine it needs", function () {
  var p = U.SolverCore.parseProblem("maximize x + y\nconstraint x + y <= 10\nx in [0, 10] integer\ny in [0, 10]", { mode: "optimize" });
  assert.strictEqual(p.bank.symbols.x.kind, "integer");
  assert.ok(p.bank.symbols.x.min === 0 && p.bank.symbols.x.max === 10);
  var r = U.SolverCore.run(p, {});
  assert.strictEqual(r.status, "unsupported");
  assert.ok(r.diagnostics.some(function (d) { return d.code === "optimize.mip" && /HiGHS/.test(d.message); }), "the MIP hint is missing");
});

test("a blow-up keeps a finite trajectory, reports it and is rejected", function () {
  var r = U.SolverCore.run(U.SolverCore.parseProblem("dx/dt = x^2\nx(0) = 1\n@time = [0, 2]", { mode: "simulate" }), {});
  assert.strictEqual(r.status, "blow-up");
  assert.ok(Array.isArray(r.times), "times must be an array");
  assert.strictEqual(r.times.length, r.series.x.length);
  assert.ok(r.series.x.every(function (v) { return isFinite(v); }), "the accepted history must stay finite");
  assert.ok(r.diagnostics.some(function (d) { return d.code === "ode.blow-up"; }));
  assert.strictEqual(r.certificate.verdict, "rejected");
  assert.ok(r.certificate.checks.some(function (c) { return c.id === "finite-state" && !c.ok; }));
});

test("bank entity classes travel and an unknown class is refused", function () {
  var bankWith = function (cls) {
    return { schema: "u3ve.bank/1.2", symbols: { x: {} }, equations: [], constraints: [],
             entities: [{ name: "котёл", "class": cls, reason: "default_object" }] };
  };
  var ok = U.Handoff.seal("bank", bankWith("object"), { ts: 10 });
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(ok.envelope.schema, "u3ve.handoff/2.2");
  assert.strictEqual(ok.envelope.payload.entities[0]["class"], "object");
  assert.strictEqual(U.Handoff.read(ok.envelope, 11).ok, true);
  var bad = U.Handoff.seal("bank", bankWith("planet"), { ts: 10 });
  assert.strictEqual(bad.ok, false);
  assert.strictEqual(bad.code, "H-05");
  assert.ok(/entities\.class/.test(bad.message));
});

/* 3 · transfer + import use case */
test("local transfer offers, reads and consumes", function () {
  var st = memStorage(), ch = U.TransferLocal.create({ storage: st, key: "k", clock: fixedClock(1) });
  var s = U.Handoff.seal("bank", bank, { clock: fixedClock(1) });
  assert.strictEqual(ch.offer(s.envelope).ok, true);
  assert.strictEqual(ch.read(2).payload.id, "test-bank");
  assert.strictEqual(ch.consume().ok, true);
  assert.strictEqual(ch.read(2).code, "H-01");
});
test("storage failure is H-10, not an exception", function () {
  var ch = U.TransferLocal.create({ storage: null, key: "k", clock: fixedClock(1) });
  assert.strictEqual(ch.offer({}).code, "H-10");
  assert.strictEqual(ch.read(1).code, "H-10");
});
test("import order: normalize -> remember -> consume -> telemetry -> onApplied", function () {
  var st = memStorage(), calls = [];
  var ch = U.TransferLocal.create({ storage: st, key: "k", clock: fixedClock(1) });
  ch.offer(U.Handoff.seal("bank", bank, { clock: fixedClock(1) }).envelope);
  var app = U.ImportBankFromMathesis.create({
    transfer: ch, clock: fixedClock(2),
    storage: { setLastImported: function (id) { calls.push("remember:" + (id ? "yes" : "no")); } },
    telemetry: { event: function (name) { calls.push("telemetry:" + name); } },
    onApplied: function (norm) { calls.push("applied:" + Object.keys(norm.symbols).length); }
  });
  var out = app.run();
  assert.strictEqual(out.ok, true);
  assert.deepStrictEqual(calls, ["remember:yes", "telemetry:BankImported", "applied:6"]);
  assert.strictEqual(ch.read(2).code, "H-01");
});
test("a normalize failure keeps the envelope for retry", function () {
  var st = memStorage(), ch = U.TransferLocal.create({ storage: st, key: "k", clock: fixedClock(1) });
  var bad = JSON.parse(JSON.stringify(bank)); bad.schema = "u3ve.bank/9.9";
  ch.offer(U.Handoff.seal("bank", bank, { clock: fixedClock(1) }).envelope);
  st.setItem("k", JSON.stringify(U.Handoff.seal("bank", bad, { clock: fixedClock(1) }).envelope));
  var app = U.ImportBankFromMathesis.create({ transfer: ch, clock: fixedClock(2) });
  var out = app.run();
  assert.strictEqual(out.ok, false);
  assert.strictEqual(ch.read(2).ok, false); // schema validation refuses the payload
  assert.strictEqual(st.getItem("k") != null, true);
});

/* 4 · understanding pipeline */
test("C1 lexicon finds terms and sentences", function () {
  var lex = U.C1.run(TEXT);
  assert.ok(lex.terms.length >= 10);
  assert.ok(lex.sentences.length >= 5);
  assert.strictEqual(lex.counts.dropped, 0);
});
test("C2 semantic graph keeps motion hyperedges", function () {
  var lex = U.C1.run(TEXT);
  var g = U.C2.run(TEXT, lex);
  assert.ok(g.hyperedges.length >= 1);
  assert.ok(g.edges.length >= 1);
});
test("C4 quantities carry units and dimensions", function () {
  var q = U.C4.run(TEXT, U.C1.run(TEXT));
  assert.ok(q.quantities.length >= 5);
  q.quantities.forEach(function (x) { assert.ok(x.unit, "unit missing for " + x.name); });
  assert.ok(q.quantities.some(function (x) { return x.name === "distance" && x.value === 200 && x.unit === "km"; }));
});
test("C5 laws close x,y,t and DM sees one square block", function () {
  var lex = U.C1.run(TEXT);
  var q = U.C4.run(TEXT, lex);
  var laws = U.C5.compile(q.quantities, U.C2.run(TEXT, lex), null, lex);
  var ids = laws.bank.equations.map(function (e) { return e.id; });
  assert.ok(ids.indexOf("law_balance_legs") >= 0);
  assert.ok(ids.indexOf("law_closure_x") >= 0);
  assert.ok(ids.indexOf("law_closure_y") >= 0);
  var an = U.SynthesisBank.analyze(laws.bank);
  var dm = U.DM.decompose(an.equations.map(function (e) {
    var vv = (e.vars || []).slice(); if (e.target && vv.indexOf(e.target) < 0) vv.push(e.target);
    return { id: e.id, vars: vv, signature: e.lhs + "=" + e.rhs };
  }), an.unknowns);
  assert.ok(dm.blocks.length >= 1);
  var square = dm.blocks.filter(function (b) { return b.kind === "square"; })[0];
  assert.ok(square, "expected a square block");
  assert.strictEqual(square.variables.sort().join(","), "t,x,y");
});
test("DM distinguishes square, under and over blocks", function () {
  var sq = U.DM.decompose([{ id: "a", vars: ["x", "y"] }, { id: "b", vars: ["x", "y"] }]);
  assert.strictEqual(sq.blocks[0].kind, "square");
  var un = U.DM.decompose([{ id: "a", vars: ["x", "y", "z"] }]);
  assert.strictEqual(un.blocks[0].kind, "under");
  var ov = U.DM.decompose([{ id: "a", vars: ["x"] }, { id: "b", vars: ["x"] }]);
  assert.strictEqual(ov.blocks[0].kind, "over");
});
test("qualia quotes bounds and monotone constraints", function () {
  var q = U.Qualia.extract("КИУМ не более 40%. Выручка растёт с ценой.");
  assert.ok(q.constraints.some(function (c) { return c.kind === "bounded" && c.bound === 40; }));
  assert.ok(q.constraints.some(function (c) { return c.kind === "monotone" || c.kind === "positive"; }));
});
test("pipeline stops below L8 and names L8/L9 artifacts", function () {
  var r = U.Understanding.run(TEXT);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.ladder.level, 4);
  assert.ok(r.ladder.levels.length === 10);
  assert.ok(r.ladder.levels[8].missing.indexOf("holdout") >= 0);
  assert.ok(r.ladder.levels[9].missing.indexOf("observables") >= 0);
});

/* 5 · BUG-01 / acceptance */
test("BUG-01: the balance law does not invent a third unknown", function () {
  var r = U.Understanding.run(TEXT);
  var an = U.SynthesisBank.analyze(r.bank);
  var dm = U.DM.decompose(an.equations.map(function (e) {
    var vv = (e.vars || []).slice(); if (e.target && vv.indexOf(e.target) < 0) vv.push(e.target);
    return { id: e.id, vars: vv, signature: e.lhs + "=" + e.rhs };
  }), an.unknowns);
  var square = dm.blocks.filter(function (b) { return b.kind === "square"; })[0];
  assert.ok(square);
  assert.deepStrictEqual(square.variables.slice().sort(), ["t", "x", "y"]);
});
test("file and URL envelopes pass the same state machine", function () {
  var env = U.Handoff.seal("bank", bank, { ts: 100, clock: fixedClock(100) }).envelope;
  assert.ok(U.TransferFile.filename(env, "test bank").indexOf("test-bank-") === 0);
  var loc = { origin: "https://example.test", pathname: "/synthesis.html", hash: "" };
  var out = U.TransferUrl.export(env, loc);
  assert.strictEqual(out.ok, true);
  var back = U.TransferUrl.readHash(loc.hash, 100, {});
  assert.strictEqual(back.ok, true);
  assert.strictEqual(back.payload.symbols.x.role, "variable");
  assert.strictEqual(U.TransferUrl.readHash(loc.hash, 100 + 24 * 3600, {}).code, "H-04");
});
test("i18n ru table has no dead Cyrillic keys and fixes joint density", function () {
  var src = fs.readFileSync(path.join(ROOT, "assets/i18n-data.js"), "utf8");
  var marker = "var DATA = ", i = src.indexOf(marker) + marker.length;
  var end = src.indexOf(";\n  function data", i);
  var data = JSON.parse(src.slice(i, end));
  var cyr = Object.keys(data.ru).filter(function (k) { return /^[А-Яа-яЁё]/.test(k); });
  assert.deepStrictEqual(cyr, []);
  assert.strictEqual(data.ru["A correlated joint density over two variables."], "Коррелированная совместная плотность двух переменных.");
});
test("Mathesis standalone never links to a sibling page that is not shipped", function () {
  var art = fs.readFileSync(path.join(ROOT, "u3ve-mathesis-standalone.html"), "utf8");
  assert.ok(art.indexOf('href="synthesis.html"') === -1);
  assert.ok(art.indexOf("u3ve-synthesis-standalone.html") !== -1);
});
test("C5 maps a quoted constraint onto the bank symbol", function () {
  var r = U.Understanding.run(TEXT);
  var c = r.bank.constraints.filter(function (x) { return x.kind === "bounded"; })[0];
  assert.ok(c, "expected a bounded constraint");
  assert.strictEqual(c.lhs, "distance");
  assert.strictEqual(c.op, ">=");
  assert.strictEqual(c.rhs, "0");
});
test("acceptance: the C1-C5 bank itself solves to x=120, y=80, t=2", function () {
  var r = U.Understanding.run(TEXT);
  var a = U.SynthesisBank.analyze(r.bank);
  var s = U.SynthesisSolver.solve(a, {}, {});
  assert.strictEqual(s.ok, true);
  assert.ok(Math.abs(s.values.x - 120) < 1e-7);
  assert.ok(Math.abs(s.values.y - 80) < 1e-7);
  assert.ok(Math.abs(s.values.t - 2) < 1e-7);
});
test("acceptance: the bank solves to x=120, y=80, t=2", function () {
  var a = U.SynthesisBank.analyze(bank);
  assert.strictEqual(a.square, true);
  var s = U.SynthesisSolver.solve(a, {}, {});
  assert.strictEqual(s.ok, true);
  assert.ok(Math.abs(s.values.x - 120) < 1e-7);
  assert.ok(Math.abs(s.values.y - 80) < 1e-7);
  assert.ok(Math.abs(s.values.t - 2) < 1e-7);
});
test("acceptance: bank handoff survives seal -> storage -> normalize", function () {
  var st = memStorage(), ch = U.TransferLocal.create({ storage: st, key: "bank", clock: fixedClock(1) });
  ch.offer(U.Handoff.seal("bank", bank, { clock: fixedClock(1), origin: { page: "mathesis", action: "send-bank" } }).envelope);
  var app = U.ImportBankFromMathesis.create({ transfer: ch, clock: fixedClock(2) });
  var out = app.run();
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.bank.schema, "u3ve.bank/1.2");
  assert.strictEqual(Object.keys(out.bank.symbols).length, 6);
});

/* 6 · architecture and error surface */
test("domain modules are pure (no DOM, storage, clock, network, eval)", function () {
  ["assets/domain/handoff.js", "assets/domain/dm.js", "assets/domain/ladder.js", "assets/domain/qualia.js",
   "assets/domain/dim-algebra.js", "assets/domain/archetypes.js", "assets/domain/planner.js"].forEach(function (rel) {
    var src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!/\bdocument\.|\bwindow\.localStorage|\blocalStorage\.|\bsessionStorage\.|\bfetch\s*\(|XMLHttpRequest|Date\.now|performance\.now|eval\s*\(|new Function\s*\(/.test(src), rel + " is not pure");
  });
});
test("all H-01..H-15 messages exist", function () {
  for (var i = 1; i <= 15; i++) {
    var code = "H-" + (i < 10 ? "0" + i : i);
    assert.ok(U.Handoff.MESSAGES[code], code + " has no message");
  }
});
test("synthesis loads NexusUnits before the kernel unit layer", function () {
  var html = fs.readFileSync(path.join(ROOT, "synthesis.html"), "utf8");
  assert.ok(html.indexOf("assets/nexus/units.js") < html.indexOf("assets/synth/units.js"));
});
test("synthesis ModelSpec exposes every output and input axis to the 3D basis", function () {
  var bank = U.SynthesisBank.fromText("u in [-2, 2]\nv in [-2, 2]\nw = u*v\nz = w + 1");
  var model = U.Synthesis.toModel(bank, {});
  assert.deepStrictEqual(model.synth.outputs, ["w", "z"]);
  assert.deepStrictEqual(model.synth.inputs, ["u", "v"]);
  var analysis = { family: "synthesis", axes: ["u", "v"], outputs: ["w", "z"] };
  var spec = U.AxisBasis.info(analysis, null, model);
  assert.strictEqual(spec.kind, "synthesis");
  assert.deepStrictEqual(spec.x.map(function (d) { return d.id; }), ["param:u", "param:v"]);
  assert.deepStrictEqual(spec.z.map(function (d) { return d.id; }), ["out:w", "out:z"]);
  var switched = U.Synthesis.compute(model, analysis, {}, { basis: { x: "param:u", y: "param:v", z: "out:w" } });
  assert.strictEqual(switched.scene.axes.z, "w");
  var back = U.Synthesis.compute(model, analysis, {}, { basis: { x: "param:u", y: "param:v", z: "out:z" } });
  assert.strictEqual(back.scene.axes.z, "z");
});

test("mathesis and synthesis both load the handoff contract before their UI", function () {
  ["mathesis.html", "synthesis.html"].forEach(function (page) {
    var html = fs.readFileSync(path.join(ROOT, page), "utf8");
    assert.ok(html.indexOf("assets/domain/handoff.js") >= 0, page + " has no handoff");
    assert.ok(html.indexOf("assets/application/import-bank.js") >= 0, page + " has no import use case");
  });
});

test("synthesis keeps 01 → 02 → 03 → 04 and moves V22 below the kernel", function () {
  var html = fs.readFileSync(path.join(ROOT, "synthesis.html"), "utf8");
  var marks = ["01 · FRAGMENT BANK", "02 · SYSTEM", "03 · PROJECTION", "04 · PREVIEW", "05 · KERNEL", "ARCHETYPE SYNTHESIS", "06 · ATLAS AS ONE SYSTEM"];
  var at = marks.map(function (m) { return html.indexOf(m); });
  at.forEach(function (v, i) { assert.ok(v >= 0, marks[i] + " is missing"); if (i) assert.ok(at[i - 1] < v, marks[i - 1] + " must precede " + marks[i]); });
  assert.ok(html.indexOf('id="synth-solve"') < html.indexOf('id="synth-scene"'), "Synthesize must precede the preview canvas");
  assert.ok(html.indexOf('class="synth-center"') < html.indexOf('class="card synth-panel synth-system"'), "02 must start the centre column");
  assert.ok(html.indexOf('class="card synth-panel synth-system"') < html.indexOf('class="card synth-panel synth-projection"'), "03 must follow 02 in the centre column");
  assert.ok(html.indexOf('class="card synth-panel synth-projection"') < html.indexOf('class="card synth-panel synth-preview"'), "04 must follow the centre column");
  assert.ok(html.indexOf('id="v22-panel"') > html.indexOf('id="kernel-run"'), "V22 must live in the lower tool section, after the kernel");
});

/* 7 · large Mathesis model import */
test("large import: direct bank is recognized without a wrapper", function () {
  var out = U.LargeBankImport.extractFromText(JSON.stringify(bank));
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.kind, "bank");
  assert.strictEqual(out.bank.id, "test-bank");
});
test("large import: a report with megabytes of source text yields only its bank", function () {
  var source = 'The word "bank" is prose here, not a key. '.repeat(180000);
  var report = {
    schema: "u3ve.mathgen/1.0", text: source,
    phases: { model: { equations: { bank: bank } } },
    understanding: { ok: true, bank: bank }
  };
  var out = U.LargeBankImport.extractFromText(JSON.stringify(report));
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.bank.id, "test-bank");
  assert.ok(out.candidateBytes < 4096, "only the bank, not the source, is parsed");
});
test("large import: handoff bank envelope is validated", function () {
  var env = U.Handoff.seal("bank", bank, { clock: fixedClock(1000), origin: { page: "mathesis", action: "send-bank" } }).envelope;
  var out = U.LargeBankImport.extractFromText(JSON.stringify(env), { now: 1001 });
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.bank.id, "test-bank");
});
test("large import: bare bank without schema is accepted", function () {
  var bare = { symbols: bank.symbols, equations: bank.equations, constraints: [] };
  var out = U.LargeBankImport.extractFromText(JSON.stringify(bare));
  assert.strictEqual(out.ok, true);
  assert.strictEqual(Object.keys(out.bank.symbols).length, 6);
});
test("large import: unknown JSON fails with H-05", function () {
  var out = U.LargeBankImport.extractFromText('{"text":"no model here"}');
  assert.strictEqual(out.ok, false);
  assert.strictEqual(out.code, "H-05");
});
test("large import: __proto__ in untrusted JSON cannot pollute a prototype", function () {
  var raw = JSON.stringify(bank).replace('"symbols":', '"__proto__":{"polluted":true},"symbols":');
  var out = U.LargeBankImport.extractFromText(raw);
  assert.strictEqual(out.ok, true);
  assert.strictEqual({}.polluted, undefined);
});
test("large import: top-level bank detection is schema-aware", function () {
  assert.strictEqual(U.LargeBankImport.isTopObject('{"schema":"u3ve.bank/1.1"}'), true);
  assert.strictEqual(U.LargeBankImport.isTopObject('{"schema":"u3ve.mathgen/1.0"}'), false);
});

function makeFile(text, name, type) {
  if (typeof File !== "undefined") return new File([text], name, { type: type || "application/json" });
  var blob = new Blob([text], { type: type || "application/json" });
  blob.name = name;
  return blob;
}
async function gzipFile(text, name) {
  var stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  var reader = stream.getReader(), chunks = [];
  while (true) { var r = await reader.read(); if (r.done) break; chunks.push(r.value); }
  if (typeof File !== "undefined") return new File(chunks, name, { type: "application/gzip" });
  return new Blob(chunks, { type: "application/gzip" });
}
testAsync("large import: streaming read of a multi-megabyte report keeps progress and returns the bank", async function () {
  var report = { schema: "u3ve.mathgen/1.0", text: "source line\n".repeat(300000), understanding: { ok: true, bank: bank } };
  var file = makeFile(JSON.stringify(report), "big-report.json");
  var phases = [];
  var out = await U.LargeBankImport.read(file, { onProgress: function (p) { if (phases.indexOf(p.phase) < 0) phases.push(p.phase); } });
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.bank.id, "test-bank");
  assert.ok(out.stats.scanned > 0);
  assert.ok(phases.indexOf("done") >= 0);
});
testAsync("large import: streaming reads a handoff bank envelope", async function () {
  var env = U.Handoff.seal("bank", bank, { clock: fixedClock(1000), origin: { page: "mathesis", action: "send-bank" } }).envelope;
  var file = makeFile(JSON.stringify(env), "bank.u3ve.json");
  var out = await U.LargeBankImport.read(file, { now: 1001 });
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.bank.id, "test-bank");
});
testAsync("large import: .json.gz is unpacked in the browser", async function () {
  if (typeof CompressionStream === "undefined" || typeof DecompressionStream === "undefined") return;
  var file = await gzipFile(JSON.stringify({ schema: "u3ve.mathgen/1.0", text: "x".repeat(200000), understanding: { bank: bank } }), "model.json.gz");
  var out = await U.LargeBankImport.read(file, {});
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.bank.id, "test-bank");
  assert.strictEqual(out.stats.gzip, true);
});
testAsync("large import: gzip magic is detected even without a .gz suffix", async function () {
  if (typeof CompressionStream === "undefined" || typeof DecompressionStream === "undefined") return;
  var file = await gzipFile(JSON.stringify({ schema: "u3ve.mathgen/1.0", text: "x".repeat(100000), understanding: { bank: bank } }), "model.json");
  file = new File([file], "model.json", { type: "application/json" });
  var out = await U.LargeBankImport.read(file, {});
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.stats.gzip, true);
});
testAsync("large import: cancel returns H-10 and never mutates the current bank", async function () {
  var text = JSON.stringify({ schema: "u3ve.mathgen/1.0", text: "x".repeat(1000000), understanding: { bank: bank } });
  var slow = {
    name: "slow.json", size: text.length,
    stream: function () {
      var offset = 0;
      return new ReadableStream({
        async pull(controller) {
          if (offset >= text.length) { controller.close(); return; }
          var chunk = text.slice(offset, offset + 2048); offset += 2048;
          await new Promise(function (resolve) { setTimeout(resolve, 5); });
          controller.enqueue(new TextEncoder().encode(chunk));
        }
      });
    }
  };
  var ctrl = new AbortController();
  var promise = U.LargeBankImport.read(slow, { signal: ctrl.signal });
  setTimeout(function () { ctrl.abort(); }, 20);
  var out = await promise;
  assert.strictEqual(out.ok, false);
  assert.strictEqual(out.code, "H-10");
  assert.strictEqual(out.detail.cancelled, true);
});
testAsync("large import: files above the hard limit fail before reading", async function () {
  var out = await U.LargeBankImport.read({ name: "huge.json", size: U.LargeBankImport.MAX_FILE + 1 }, {});
  assert.strictEqual(out.ok, false);
  assert.strictEqual(out.code, "H-11");
});

/* 4 · v21.1 regression set: reverse handoff, multi-influence, dimensions,
   limit provenance, @data binding, explicit topology, intervals, laws, RU. */
test("reverse handoff: calibrated Synthesis bank becomes a Mathesis report", function () {
  var b = {
    schema: "u3ve.bank/1.1", id: "calibrated", title: "Calibrated synthesis",
    symbols: {
      power: { role: "output", unit: "MW" }, turbine: { role: "parameter", unit: "MW", value: 1, min: 0, max: 5 },
      array: { role: "parameter", unit: "MW", value: 1, min: 0, max: 5 }, demand: { role: "parameter", unit: "MW", value: 1, min: 0, max: 5 },
      gain_r1: { role: "parameter", unit: "1", value: 1, min: 0, max: 5 }, gain_r2: { role: "parameter", unit: "1", value: 1, min: 0, max: 5 },
      gain_r3: { role: "parameter", unit: "1", value: 1, min: 0, max: 5 }, offset_power: { role: "parameter", unit: "MW", value: 0, min: -5, max: 5 }
    },
    equations: [{ id: "e1", lhs: "power", rhs: "offset_power + gain_r1*turbine + gain_r2*array - gain_r3*demand", target: "power" }],
    constraints: [], datasets: [{ id: "obs_power", x: [0, 1, 2], series: [{ label: "power", data: [1, 2, 3] }], symbol: "power" }]
  };
  var rep = U.Mathesis.fromBank(b, { envelope: { envelopeId: "he-reverse", origin: { page: "synthesis" } } });
  assert.ok(rep, "report is required");
  assert.ok(rep.ladder.level >= 5, "calibrated imported bank must reach L5+");
  assert.strictEqual(rep.phases.model.equations.bank.equations[0].id, "e1");
  assert.ok(rep.diagnostics.some(function (d) { return d.code === "handoff.accepted"; }));
  assert.ok(/Ladder:/.test(U.Mathesis.toMarkdown(rep)));
});
test("reverse handoff: send-bank-back envelope is consumed by the reverse importer", function () {
  var st = memStorage();
  var sealed = U.Handoff.seal("bank", bank, { clock: fixedClock(1000), origin: { page: "synthesis", action: "send-bank-back" } });
  assert.strictEqual(sealed.ok, true);
  var ch = U.TransferLocal.create({ storage: st, key: "u3ve.handoff.bank", clock: fixedClock(1000) });
  assert.strictEqual(ch.offer(sealed.envelope).ok, true);
  var got = null;
  var app = U.ImportBankFromMathesis.create({ transfer: ch, storage: U.LocalStoragePort.create(st), clock: fixedClock(1001), onApplied: function (b) { got = b; } });
  var out = app.run();
  assert.strictEqual(out.ok, true);
  assert.strictEqual(got.id, "test-bank");
  assert.strictEqual(ch.read(1001).code, "H-01", "envelope must be consumed");
});
test("multiple influences on one output merge into one signed balance", function () {
  var rep = U.Mathesis.analyze("Wind turbine generates electric power. Solar array generates electric power. Grid demand consumes electric power.");
  var b = rep.phases.model.equations.bank;
  assert.strictEqual(b.equations.length, 1);
  var rhs = b.equations[0].rhs;
  ["gain_r1", "gain_r2", "gain_r3", "turbine", "array", "demand"].forEach(function (token) { assert.ok(rhs.indexOf(token) >= 0, token + " must be in the merged balance"); });
  assert.ok(rhs.indexOf("- gain_r3*demand") >= 0, "consumption must stay negative");
  var l4 = rep.ladder.levels.filter(function (x) { return x.level === 4; })[0];
  assert.strictEqual(l4.pass, true, "L4 polarities must pass");
});
test("gain dimension is output/input and MW/MW is dimensionless", function () {
  var ontology = { classes: {
    turbine: { label: "turbine", unit: "MW" }, power: { label: "power", unit: "MW" }
  } };
  var causal = { edges: [{ id: "r1", from: "turbine", to: "power", verb: "increases", mechanism: "positive-influence", polarity: 1, confidence: 0.8 }] };
  var out = U.MathesisEquations.build(ontology, causal, {});
  assert.strictEqual(out.bank.symbols.gain_r1.unit, "1");
  assert.strictEqual(out.bank.symbols.offset_r1.unit, "MW");
});
test("Draft bank identifiers use canonical symbols and one inequality per limit", function () {
  var rep = U.Mathesis.analyze("Power balance equals grid demand. Operator limits grid demand. Agency limits carbon emission.");
  var b = rep.phases.model.equations.bank;
  Object.keys(b.symbols).forEach(function (k) { assert.ok(!/[\s-]/.test(k), "symbol has whitespace/hyphen: " + k); });
  b.constraints.forEach(function (c) {
    assert.ok(!/[\s-]/.test(c.lhs), "constraint lhs has whitespace/hyphen: " + c.lhs);
    assert.ok(!/[\s-]/.test(c.rhs), "constraint rhs has whitespace/hyphen: " + c.rhs);
  });
  assert.deepStrictEqual(b.constraints.map(function (c) { return c.lhs + " " + c.op + " " + c.rhs; }),
    ["demand <= cap_demand", "emission <= cap_emission"]);
  assert.ok(b.symbols.demand && b.symbols.cap_demand, "the head symbol and its cap are the export vocabulary");
  assert.ok(b.symbols.emission && b.symbols.cap_emission, "the emission head symbol and its cap survive");
  assert.ok(!b.symbols.grid_demand && !b.symbols.cap_grid_demand, "no unbound compound duplicate may remain");
  assert.ok(!b.symbols.carbon_emission && !b.symbols.cap_carbon_emission, "no unbound compound duplicate may remain");
});
test("balance law and all influence equations coexist; @param names survive", function () {
  var text = "A turbine generates power. An array generates power. Demand consumes power. Gas price increases cost. Power balance equals grid demand.\n"
    + "@param turbine = 1 MW\n@param array = 1 MW\n@param demand = 1 MW\n@param price = 20 EUR/MWh\n@param gain_* = 0.5\n@param offset_* = 1";
  var b = U.Mathesis.analyze(text).phases.model.equations.bank;
  assert.ok(b.equations.length >= 3, "balance plus both influence targets must be present");
  assert.ok(b.equations.some(function (e) { return e.id === "law_balance_text_5"; }), "the balance law survives");
  var power = b.equations.filter(function (e) { return e.target === "power"; })[0];
  assert.ok(power, "power influence equation survives");
  ["gain_r1", "gain_r2", "gain_r3", "turbine", "array", "demand"].forEach(function (token) {
    assert.ok(power.rhs.indexOf(token) >= 0, token + " must be in the merged power balance");
  });
  assert.ok(b.equations.some(function (e) { return e.target === "cost"; }), "price influence survives");
  ["turbine", "array", "demand", "price"].forEach(function (name) { assert.ok(b.symbols[name], name + " keeps its @param identifier"); });
  assert.ok(!Object.keys(b.symbols).some(function (k) { return /^q\d+$/.test(k); }), "@param directives must not become q0..qN");
  assert.strictEqual(U.SynthesisBank.analyze(b).ok, true, "merged bank must be structurally usable in Synthesis");
});
test("gain unit is output/input after @param units; Synthesis units pass", function () {
  var text = "A turbine generates power. An array generates power. Demand consumes power.\n"
    + "@param turbine = 1 MW\n@param array = 1 MW\n@param demand = 1 MW\n@param gain_* = 0.5\n@param offset_* = 1";
  var b = U.Mathesis.analyze(text).phases.model.equations.bank;
  ["gain_r1", "gain_r2", "gain_r3"].forEach(function (g) { assert.strictEqual(b.symbols[g].unit, "1", g + " must be dimensionless for MW/MW"); });
  var u = U.SynthUnits.checkBank(b);
  assert.strictEqual(u.ok, true, "unit check must pass: " + JSON.stringify(u.errors));
});
test("@data obs_<symbol> binds to the merged influence bank", function () {
  var text = "A turbine generates power. Power balance equals grid demand.\n@data power = 1,2,3 MW";
  var b = U.Mathesis.analyze(text).phases.model.equations.bank;
  var d = b.datasets.filter(function (x) { return x.id === "obs_power"; })[0];
  assert.ok(d && d.symbol === "power", "obs_power must name its target symbol");
  var rep = U.SynthKernel.analyze(b);
  assert.deepStrictEqual(rep.layers.diagnosis.layers.data.unreferenced, []);
  assert.ok(!(rep.layers.diagnosis.actions || []).some(function (a) { return a.code === "data.detached"; }));
});
test("Russian case forms do not create separate Draft-bank symbols", function () {
  var b = U.Mathesis.analyze("Газ увеличивает стоимость. Газа становится больше.").phases.model.equations.bank;
  assert.ok(b.symbols.gaz, "gaz is the canonical symbol");
  assert.ok(!b.symbols.gaza, "gaza must not become a separate symbol");
});
test("limits constrain the target, not the agent", function () {
  var rep = U.Mathesis.analyze("Operator limits grid demand. Agency limits carbon emission.");
  var b = rep.phases.model.equations.bank;
  assert.strictEqual(b.constraints[0].lhs, "demand");
  assert.strictEqual(b.constraints[0].rhs, "cap_demand");
  assert.strictEqual(b.constraints[1].lhs, "emission");
  assert.ok(!b.symbols.operator, "operator must not become a free variable");
  assert.ok(!b.symbols.agency, "agency must not become a free variable");
});
test("C3 limit carries an ASCII display symbol for the regulated target", function () {
  var q = U.Qualia.extract("The grid operator limits peak load.");
  var rows = U.Qualia.toBankConstraints(q.constraints);
  var lim = rows.filter(function (x) { return x.kind === "limit"; })[0];
  assert.ok(lim, "a limit row is required");
  assert.strictEqual(lim.lhs, "peak_load");
  assert.strictEqual(lim.symbol, "peak_load");
  assert.strictEqual(lim.rhs, "cap_peak_load");
});
test("reverse handoff preserves the original task text", function () {
  var b = {
    schema: "u3ve.bank/1.1", id: "task-bank", description: "generic compiler text",
    meta: { taskText: "A gas plant supplies the grid." },
    symbols: { power: { role: "output", unit: "MW" }, gain: { role: "parameter", unit: "1", value: 1, min: 0, max: 5 } },
    equations: [{ id: "e1", lhs: "power", rhs: "gain", target: "power" }], constraints: [], datasets: []
  };
  var rep = U.Mathesis.fromBank(b, {});
  assert.strictEqual(rep.text, "A gas plant supplies the grid.");
});
test("a bound is not a structural equation", function () {
  var bank = {
    schema: "u3ve.bank/1.1",
    symbols: { x: { role: "output", value: null }, cap: { role: "parameter", value: 10, given: true } },
    equations: [{ id: "e1", lhs: "x", rhs: "1" }],
    constraints: [{ id: "c1", lhs: "x", op: "<=", rhs: "cap" }], datasets: []
  };
  var g = U.ModelGraph.analyzeBank(bank);
  assert.strictEqual(g.gap.verdict, "determined");
  assert.strictEqual(g.bounds, 1);
  assert.ok(g.unknowns.indexOf("x") >= 0);
});
test("@data closes twin.data and creates an obs_<symbol> dataset", function () {
  var rep = U.Mathesis.analyze("Wind turbine generates electric power.\n@data power = 1,2,3");
  var b = rep.phases.model.equations.bank;
  assert.ok(b.datasets.some(function (d) { return d.id === "obs_power" && d.symbol === "power"; }));
  assert.strictEqual(rep.ladder.dataBound, true);
  assert.ok(!rep.plan.actions.some(function (a) { return a.code === "twin.data"; }));
});
test("Synthesis binds obs_<symbol> data to the target equation", function () {
  var b = U.SynthesisBank.normalize({
    schema: "u3ve.bank/1.1", symbols: { power: { role: "output", unit: "MW" } },
    equations: [{ id: "e1", lhs: "power", rhs: "2", target: "power" }], constraints: [],
    datasets: [{ id: "obs_power", x: [0, 1], series: [{ label: "power", data: [1, 2] }] }]
  });
  var rep = U.SynthDiagnose.report(b, {});
  assert.deepStrictEqual(rep.layers.data.unreferenced, []);
  assert.ok(!(rep.actions || []).some(function (a) { return a.code === "data.detached"; }));
});
test("explicit chain is topologically ordered, 0 Newton iterations, full grid", function () {
  var b = U.SynthesisBank.fromText("net_load = max(0, demand - wind)\ntotal_cost = 50 + price * net_load");
  b.symbols.demand.min = 0; b.symbols.demand.max = 10;
  b.symbols.wind.min = 0; b.symbols.wind.max = 10;
  b.symbols.price.min = 1; b.symbols.price.max = 5;
  var a = U.SynthesisBank.analyze(b);
  assert.deepStrictEqual(a.explicitOrder.map(function (e) { return e.target; }), ["net_load", "total_cost"]);
  assert.strictEqual(a.implicit.length, 0);
  var s = U.Synthesis.sample(b, { resolution: 36 });
  assert.strictEqual(s.stats.points, 1296);
  assert.strictEqual(s.stats.finite, 1296);
  assert.strictEqual(s.stats.iterations, 0);
  assert.strictEqual(s.stats.failures, 0);
});
test("interval constraints do not conflict; empty intervals do", function () {
  var ok = U.SynthesisBank.fromText("constraint voltage >= 0.95\nconstraint voltage <= 1.05");
  assert.strictEqual(U.SynthConflicts.detect(ok).ok, true);
  assert.strictEqual(U.Propagation.run(ok, {}).conflicts.length, 0);
  var bad = U.SynthesisBank.fromText("constraint voltage >= 1.05\nconstraint voltage <= 0.95");
  var cf = U.SynthConflicts.detect(bad);
  assert.strictEqual(cf.ok, false);
  assert.ok(cf.conflicts.some(function (c) { return c.code === "conflict.bounds"; }));
});
test("balance/equality text produces a law and opens L6", function () {
  var rep = U.Mathesis.analyze("Power balance equals grid demand. Total generation equals load plus losses.");
  assert.ok(rep.understanding.draft.laws.length >= 1);
  var l6 = rep.ladder.levels.filter(function (x) { return x.level === 6; })[0];
  assert.strictEqual(l6.pass, true);
});
test("Russian noun case forms collapse to one symbol", function () {
  var lex = U.MathesisLexicon.analyze("Газ увеличивает стоимость. Газа становится больше.");
  assert.ok(lex.terms["газ"], "gaz is required");
  assert.ok(!lex.terms["газа"], "gaza must not become a separate symbol");
});
test("discovery returns an auditable model candidate", function () {
  var r = U.SynthDiscover.discover({ x: [0, 1, 2, 3], y: [1, 3, 5, 7], maxTerms: 4 });
  assert.strictEqual(r.ok, true);
  assert.ok(r.model.some(function (m) { return m.term === "x"; }));
  assert.ok(r.r2 > 0.999);
});
test("Apply discovered equation writes the formula into the fragment bank", function () {
  var b = U.SynthesisBank.normalize({
    schema: "u3ve.bank/1.1", symbols: { power: { role: "output", unit: "MW" } }, equations: [], constraints: [],
    datasets: [{ id: "obs_power", x: [0, 1, 2, 3], series: [{ label: "power", data: [1, 3, 5, 7] }], symbol: "power" }]
  });
  var r = U.SynthDiscover.discoverBank(b, "obs_power", { maxTerms: 4 });
  assert.strictEqual(r.ok, true);
  var applied = U.SynthDiscover.applyToBank(b, "obs_power", r);
  assert.ok(applied && applied.equations.some(function (e) { return e.target === "power" && e.source === "discovery"; }));
  assert.ok(applied.equations.filter(function (e) { return e.target === "power"; }).length === 1);
  assert.strictEqual(b.equations.length, 0, "the source bank must not be mutated");
});

/* 10 · ported data layer: Deriver, archetypes, value-bank, param-map, math-defects */
function dataJSON(rel) { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8")); }
function seriesSpec() {
  return U.Problem.compileProblem(
    "\\max_{u_t}\\ \\sum_t \\lambda_t u_t \\quad\\text{s.t.}\\quad u_t \\le 100,\\ u_t \\ge 0",
    { node: "GATE", indexSets: { t: ["1", "2", "3"] } });
}
function dsWith(points) {
  return [{ id: "ds", title: "prices", fields: [{ name: "price", role: "measure", unit: "EUR/MWh" }],
    series: [{ id: "s1", label: "lambda", unit: "EUR/MWh", points: points }] }];
}
test("value-bank snapshot carries the measured 23 datasets / 272 series / 27 507 points", function () {
  var vb = dataJSON("data/atlas/value-bank.json");
  assert.strictEqual(vb.schema, "u3ve.valuebank/1.0");
  assert.deepStrictEqual(vb.counts, { datasets: 23, series: 272, points: 27507 });
  assert.ok(!/\/root\//.test(JSON.stringify(vb)), "portable source path");
});
test("Deriver certifies identities and bridges without applying them", function () {
  var vb = dataJSON("data/atlas/value-bank.json");
  var d = U.Deriver.deriveFromBank(vb.datasets, {});
  assert.ok(d.summary.identities >= 1, "at least one zero-DOF identity");
  assert.ok(d.summary.cross_bridges >= 19, "19 taxonomy bridges");
  assert.strictEqual(d.summary.fitted, 0, "no fitted relation admitted");
  assert.strictEqual(d.summary.duplicate_series, 2, "duplicates are data defects");
  assert.ok(d.horizons.length >= 20, "horizons are named");
  assert.ok(/INV-1/.test(d.status), "findings boundary");
  assert.ok(!d.relations.some(function (x) { return x.applied || x.injected; }));
});
test("archetype registry is scaffolding: 85 archetypes / 1010 nodes / 3 human bindings", function () {
  var a = dataJSON("data/atlas/archetypes.json");
  assert.strictEqual(a.schema, "u3ve.archetype-registry/1.0");
  assert.strictEqual(a.scaffolding, true);
  assert.strictEqual(a.summary.archetypes, 85);
  assert.strictEqual(a.summary.nodes_with_math, 1010);
  assert.strictEqual(a.summary.formulas_total, 2943);
  assert.strictEqual(a.summary.archetypes_with_name_overlap, 0);
  assert.strictEqual(a.summary.bindings_declared, 3);
  assert.strictEqual(a.summary.bindings_invalid, 0);
  assert.strictEqual(a.summary.archetypes_decidable_from_data, 1);
  assert.strictEqual(a.summary.nodes_decidable_from_data, 78);
  assert.strictEqual(a.archetypes.length, 85);
  assert.strictEqual(a.archetypes.reduce(function (n, x) { return n + x.nodes; }, 0), 1010);
});
test("archetype decisions do not invent solved values", function () {
  var d = dataJSON("data/atlas/decisions.json");
  assert.strictEqual(d.summary.archetypes_in_registry, 85);
  assert.strictEqual(d.summary.archetypes_decided, 0);
  assert.strictEqual(d.summary.nodes_decided, 0);
  assert.strictEqual(d.summary.rows_solved, 0);
  assert.strictEqual(d.summary.unresolved, 2);
});
test("param-map stays proposals-only and math-defects keeps the measured split", function () {
  var pm = dataJSON("data/atlas/param-map.json");
  assert.ok(/proposals-only/.test(pm.status));
  assert.strictEqual(pm.summary.names_missing, 86);
  assert.strictEqual(pm.summary.mappable, 12);
  assert.strictEqual(pm.summary.forms_total, null);
  var md = dataJSON("data/atlas/math-defects.json");
  var fr = md.corpora.filter(function (x) { return x.corpus === "fr"; })[0];
  assert.strictEqual(fr.forms, 311);
  assert.strictEqual(fr.by_class["decision-unbound"], 44);
  assert.strictEqual(fr.by_class["missing-value"], 267);
  assert.strictEqual(fr.solved, 0);
});
test("ported data files contain no absolute source paths", function () {
  ["data/atlas/value-bank.json", "data/atlas/archetypes.json", "data/atlas/archetype-bindings.json",
   "data/atlas/decisions.json", "data/atlas/param-map.json", "data/atlas/math-defects.json"].forEach(function (f) {
    assert.ok(!/\/root\//.test(fs.readFileSync(path.join(ROOT, f), "utf8")), f);
  });
});
test("series-index binds one value per family member", function () {
  var bv = U.Problem.bindValues(seriesSpec(), dsWith([{ x: 1, v: 10 }, { x: 2, v: 20 }, { x: 3, v: 30 }]),
    { indexSets: { t: ["1", "2", "3"] } });
  assert.deepStrictEqual(bv.bound.map(function (b) { return b.via + "=" + bv.values[b.name]; }),
    ["series-index=10", "series-index=20", "series-index=30"]);
  assert.strictEqual(bv.report.units_unknown, 0);
});
test("series-index refuses a short series instead of truncating or repeating", function () {
  var bv = U.Problem.bindValues(seriesSpec(), dsWith([{ x: 1, v: 10 }, { x: 2, v: 20 }]),
    { indexSets: { t: ["1", "2", "3"] } });
  assert.ok(!bv.bound.some(function (b) { return /^lambda/.test(b.name); }));
  var c = bv.candidates.filter(function (x) { return x.name === "lambda_1"; })[0];
  assert.strictEqual(c.reason, "series-length");
  assert.strictEqual(c.series_points, 2);
  assert.strictEqual(c.family_size, 3);
});
test("series-time binds a finer series by hour, not by position", function () {
  var hours = ["2026-12-12T00", "2026-12-12T01", "2026-12-12T02"];
  var pts = [];
  hours.forEach(function (h, hi) {
    for (var q = 0; q < 4; q++) pts.push({ x: h + ":" + (q * 15 < 10 ? "0" + (q * 15) : q * 15) + ":00Z", v: q });
  });
  var bv = U.Problem.bindValues(seriesSpec(), dsWith(pts), { indexSets: { t: ["1", "2", "3"] }, times: hours });
  assert.ok(!bv.bound.some(function (b) { return /^lambda/.test(b.name); }));
  assert.strictEqual(bv.candidates.filter(function (x) { return x.name === "lambda_1"; })[0].reason, "series-ambiguous");
  var one = hours.map(function (h, i) { return { x: h + ":00:00Z", v: 100 + i }; });
  var bv2 = U.Problem.bindValues(seriesSpec(), dsWith(one), { indexSets: { t: ["1", "2", "3"] }, times: hours });
  var b = bv2.bound.filter(function (x) { return x.name === "lambda_2"; })[0];
  assert.strictEqual(b.via, "series-time");
  assert.strictEqual(bv2.values.lambda_3, 102);
});
test("atlas curve shape years[] + values[] is readable", function () {
  var hours = ["2026-12-12T00", "2026-12-12T01", "2026-12-12T02"];
  var curve = { id: "lambda", title: "FR day-ahead", unit: "EUR/MWh", kind: "time",
    years: [Date.UTC(2026, 11, 12, 0), Date.UTC(2026, 11, 12, 1), Date.UTC(2026, 11, 12, 2)], values: [7, 8, 9] };
  var bv = U.Problem.bindValues(seriesSpec(), [curve], { indexSets: { t: ["1", "2", "3"] }, times: hours });
  assert.strictEqual(bv.report.bank_rows, 1);
  assert.strictEqual(bv.values.lambda_2, 8);
});
test("every binding carries the source unit and unknown units stay visible", function () {
  var spec = U.Problem.compileProblem(
    "\\max_{u_t}\\ \\sum_t \\lambda_t u_t\\quad\\text{s.t.}\\quad 0\\le u_t\\le 10",
    { node: "GATE", indexSets: { t: ["1", "2"] } });
  var bv = U.Problem.bindValues(spec, [], { indexSets: { t: ["1", "2"] },
    values: { lambda_1: 21802.905, lambda_2: 19314.2 }, units: { lambda_1: "MW" } });
  var lam = bv.bound.filter(function (x) { return /^lambda/i.test(x.name); })[0];
  assert.strictEqual(lam.unit, "MW");
  assert.ok(bv.report.units_unknown >= 1);
  var clear = U.Problem.bindValues(spec, [], { indexSets: { t: ["1", "2"] },
    values: { lambda_1: 1, lambda_2: 2 }, units: { lambda_1: "EUR/MWh", lambda_2: "EUR/MWh" } });
  assert.strictEqual(clear.report.units_unknown, 0);
});
test("a binder that names a different family lists the names to declare", function () {
  var sp = U.Problem.compileProblem(
    "\\max_{u_t}\\ \\sum_t \\lambda_t(u^{dis}_t-u^{ch}_t)\\quad\\text{s.t.}\\quad 0\\le u^{ch}_t\\le 50",
    { node: "GATE", indexSets: { t: ["1", "2", "3"] } });
  assert.strictEqual(sp.kind, "unknown");
  var u = sp.integrity.unresolved.filter(function (x) { return x.cause === "decision-unbound"; })[0];
  assert.ok(u.declared_elsewhere.length >= 2);
  assert.ok(/u_1_ch/.test(u.declared_elsewhere.join(",")));
  assert.ok(/must be declared by the binder/.test(u.why));
});
test("a named set is not demanded as a numeric parameter", function () {
  var sp = U.Problem.compileProblem("\\min_x\\ \\sum_{s\\in\\mathcal{S}} p_s\\,x \\quad\\text{s.t.}\\quad x \\le 5",
    { node: "GATE", indexSets: {} });
  assert.strictEqual(sp.parameters.map(function (p) { return p.name; }).indexOf("mathcal"), -1);
});

test("Newton multi-start solves valid 2x2 and 3x3 exp/sin/cos/max grids to 1296/1296", function () {
  [
    "a in [1, 2]\nb in [1, 2]\nexp(x) + max(0, y) = a\ncos(x) + y = b\nz = x + y",
    "a in [1, 2]\nb in [1, 2]\nc in [1, 2]\nexp(x) + max(0, y) = a\nsin(x) + cos(y) + z = b\ny + z = c\nw = x + y + z"
  ].forEach(function (text, i) {
    var s = U.Synthesis.sample(U.SynthesisBank.fromText(text), { resolution: 36 });
    assert.strictEqual(s.stats.points, 1296, "grid " + i);
    assert.strictEqual(s.stats.finite, 1296, "finite grid " + i);
    assert.strictEqual(s.stats.failures, 0, "solver failures " + i);
    assert.ok(s.stats.residual < 1e-6, "max residual " + i + " = " + s.stats.residual);
  });
});
test("finite count and output range ignore NaN and Infinity", function () {
  var inv = U.Synthesis.sample(U.SynthesisBank.fromText("x in [0, 1]\ny in [0, 1]\nz = 1 / x"), { resolution: 36 });
  assert.ok(inv.stats.finite < inv.stats.points, "1/x at x=0 must not count as finite");
  assert.ok(Number.isFinite(inv.domain.z[0]) && Number.isFinite(inv.domain.z[1]), "output range must stay finite");
  var root = U.Synthesis.sample(U.SynthesisBank.fromText("x in [0, 1]\ny in [0, 1]\nz = sqrt(x - 0.5)"), { resolution: 36 });
  assert.strictEqual(root.stats.finite, 648, "sqrt below its domain must be excluded");
  assert.ok(root.domain.z[0] >= 0 && Number.isFinite(root.domain.z[1]));
});
test("inequality constraints keep the full grid and expose a feasible mask", function () {
  var b = U.SynthesisBank.fromText("x in [-1, 1]\ny in [-1, 1]\nz = x + y\nconstraint x <= 0");
  var s = U.Synthesis.sample(b, { resolution: 36 });
  assert.strictEqual(s.stats.points, 1296);
  assert.strictEqual(s.stats.finite, 1296, "constraint must not delete surface nodes");
  assert.strictEqual(s.stats.constraints, 648);
  assert.strictEqual(s.stats.feasible, 648);
  assert.ok(Math.abs(s.stats.feasibleRatio - 0.5) < 1e-12);
  var sc = U.Synthesis.scene(s, {});
  assert.strictEqual(sc.meshes[0].faces.length, 1225, "full 35x35 quad mesh must survive");
  assert.ok(sc.points.length && sc.points[0].points.length > 0, "violations must be marked");
  var implicit = U.Synthesis.sample(U.SynthesisBank.fromText("x in [-1, 1]\ny in [-1, 1]\nx + y = 0\nz = x\nconstraint x <= 0"), { resolution: 36 });
  assert.strictEqual(implicit.stats.finite, 1296);
  assert.strictEqual(implicit.stats.feasible, 648, "constraint must be checked on the solved x, not the axis scope");
});
test("Cyrillic @param and @data names use the prose lemma/transliteration pipeline", function () {
  var rep = U.Mathesis.analyze("Газ увеличивает стоимость.\n@param газа = 5 МВт\n@data газа = 1,2,3 МВт");
  var b = rep.phases.model.equations.bank;
  assert.ok(b.symbols.gaz, "gaz is the canonical symbol");
  assert.strictEqual(b.symbols.gaz.given, true);
  assert.strictEqual(b.symbols.gaz.value, 5);
  assert.strictEqual(b.symbols.gaz.unit, "МВт");
  var d = b.datasets.filter(function (x) { return x.id === "obs_gaz"; })[0];
  assert.ok(d && d.symbol === "gaz", "Russian @data must bind obs_gaz");
});
test("a long Russian causal chain emits one equation per link", function () {
  var names = ["альфа", "бета", "гамма", "дельта", "эпсилон", "дзета", "омега", "тета", "йота", "каппа", "лямбда"];
  var text = names.slice(0, 10).map(function (n, i) { return n + " увеличивает " + names[i + 1] + "."; }).join(" ");
  var rep = U.Mathesis.analyze(text);
  var b = rep.phases.model.equations.bank;
  assert.strictEqual(rep.phases.collect.lexicon.counts.relations, 10);
  assert.strictEqual(rep.phases.model.causal.counts.edges, 10);
  assert.strictEqual(b.equations.length, 10, "all ten links must reach the equation bank");
});
test("an intermediate is an output with no range", function () {
  var loop = "Demand increases price. Price reduces demand. Capacity limits demand. "
    + "Demand increases emissions. Emissions reduce health. Health reduces productivity. Productivity increases capacity.";
  var rep = U.Mathesis.analyze(loop);
  var b = U.Mathesis.toBank(rep);
  ["price", "demand", "emission", "health", "productivity", "capacity"].forEach(function (k) {
    assert.strictEqual(b.symbols[k].role, "output", k + " is defined by an equation");
    assert.strictEqual(b.symbols[k].range, false, k + " must not be exported as in [...]");
  });
  var sol = rep.phases.model.kernel.layers.diagnosis.layers.solution || {};
  assert.strictEqual((sol.conflicts || []).length, 0, "a feedback loop must not become solution.conflict");
});
test("a leaf parameter keeps its inferred range", function () {
  var b = U.Mathesis.toBank(U.Mathesis.analyze("Газ увеличивает стоимость."));
  assert.strictEqual(b.symbols.gaz.role, "parameter");
  assert.strictEqual(b.symbols.gaz.range, true);
  assert.strictEqual(b.symbols.gaz.min, 0);
  assert.strictEqual(b.symbols.gaz.max, 10);
  assert.strictEqual(b.symbols.stoimost.range, false);
  var n = U.SynthesisBank.normalize(b);
  assert.strictEqual(n.symbols.stoimost.range, false, "normalize must preserve the no-range flag");
});
test("adjective + noun keeps the noun as the identifier", function () {
  var l = U.MathesisLexicon.analyze("Новую систему обслуживает оператор.");
  assert.ok(l.terms["систем"], "система is the head noun");
  assert.ok(!l.terms["нов"], "новую is an adjective, not a variable");
});
test("introductory words and pronouns never become variables", function () {
  var l = U.MathesisLexicon.analyze("В итоге газ увеличивает стоимость. Кстати цена газа растет. Этот новый газ увеличивает потери.");
  assert.ok(l.terms["газ"]);
  ["итог", "цел", "кстати", "этот", "нов"].forEach(function (k) {
    assert.ok(!l.terms[k], k + " must not reach the Draft bank");
  });
});
test("a same-root relation inside one sentence is not a self-equation", function () {
  var l = U.MathesisLexicon.analyze("Газ увеличивает газа.");
  assert.strictEqual(l.relations.length, 0, "x = f(..., x) must not be generated from an echo");
  assert.ok(l.diagnostics.some(function (d) { return d.code === "lexicon.self-reference"; }));
});
test("an explicit recurrence cue keeps a self relation", function () {
  var l = U.MathesisLexicon.analyze("Positive feedback: population increases population.");
  assert.strictEqual(l.relations.length, 1, "an autocatalytic loop may be explicit");
});
test("units come from exact physical vocabulary, not transliteration guesses", function () {
  var o = U.MathesisOntology.build(U.MathesisLexicon.analyze("Поставка товара увеличивает затраты. Цена увеличивает стоимость. Мощность турбины и температура воздуха."));
  assert.strictEqual(o.classes["поставк"].unit, "");
  assert.strictEqual(o.classes["цен"].unit, "");
  assert.strictEqual(o.classes["стоимост"].unit, "");
  assert.strictEqual(o.classes["мощност"].unit, "MW");
  assert.strictEqual(o.classes["температур"].unit, "K");
});
test("a clean prose bank invents no km/kg", function () {
  var b = U.Mathesis.toBank(U.Mathesis.analyze("Поставка товара увеличивает затраты. Цена увеличивает стоимость."));
  Object.keys(b.symbols).forEach(function (k) {
    assert.ok(!/^(km|kg|m|t|MW|MWh)$/.test(String(b.symbols[k].unit || "")), k + " must stay dimensionless");
  });
});
test("Mathesis filters source tags and speech attribution", function () {
  var text = "[Источник: Reuters]\n\"Газ увеличивает стоимость\", — подчеркнул топ-менеджер.\n"
    + "Аналитики отмечают, что износ шнеков увеличивает затраты.\nПротокол № 42.";
  var rep = U.Mathesis.analyze(text);
  var b = U.Mathesis.toBank(rep);
  var names = Object.keys(b.symbols).join(",");
  assert.ok(!/istochnik|analitik|top_menedzher|direktor|reuters|protokol|tender/i.test(names), "metadata and speakers must not become symbols: " + names);
  assert.ok(!Object.keys(rep.phases.collect.lexicon.terms).some(function (k) { return U.MathesisLexicon.isMetadataTerm(k); }), "metadata must not become terms");
  assert.ok(b.equations.every(function (e) { return !/istochnik|analitik|top_menedzher|direktor|reuters|protokol|tender/i.test(e.lhs + " " + e.rhs); }), "attribution must not become an equation");
  assert.ok(rep.provenance.length >= 2, "removed metadata must be retained as provenance");
});
test("Russian genitive phrase uses the head noun, not the dependent noun", function () {
  var b = U.Mathesis.toBank(U.Mathesis.analyze("Износ шнеков увеличивает затраты. Цена газа увеличивает стоимость."));
  assert.ok(b.symbols.iznos, "износ is the head of износ шнеков");
  assert.ok(b.symbols.cen, "цена is the head of цена газа");
  assert.ok(!b.symbols.shnek, "the genitive dependent шнеков must not become the variable");
  assert.ok(!b.symbols.gaz, "the genitive dependent газа must not become the variable");
  assert.ok(b.equations.some(function (e) { return e.rhs.indexOf("iznos") >= 0; }));
  assert.ok(b.equations.some(function (e) { return e.rhs.indexOf("cen") >= 0; }));
});
test("limit binds the accusative object and drops time/place and degree adverbs", function () {
  var q = U.Qualia.extract("Сетевой оператор жестко ограничивает энергопотребление цеха в часы максимума.");
  var lim = q.constraints.filter(function (x) { return x.kind === "limit"; })[0];
  assert.ok(lim, "a limit row is required");
  assert.strictEqual(lim.agent, "Сетевой оператор");
  assert.strictEqual(lim.target, "энергопотребление");
  assert.ok(/^energopotrebl/.test(lim.symbol), "the target head must own the symbol");
  assert.ok(!/maksimum|zhestko|час/i.test(lim.symbol + " " + lim.agent));
});
test("clean prose bank auto-infers ranges and is structurally plottable", function () {
  var b = U.Mathesis.toBank(U.Mathesis.analyze("Газ увеличивает стоимость."));
  assert.strictEqual(b.symbols.gaz.source, "auto-inferred");
  assert.deepStrictEqual([b.symbols.gaz.min, b.symbols.gaz.max], [0, 10]);
  var gain = Object.keys(b.symbols).filter(function (k) { return /^gain_/.test(k); })[0];
  var offset = Object.keys(b.symbols).filter(function (k) { return /^offset_/.test(k); })[0];
  assert.ok(gain && offset, "gain and offset coefficients are required");
  assert.deepStrictEqual([b.symbols[gain].min, b.symbols[gain].max], [0.1, 2]);
  assert.deepStrictEqual([b.symbols[offset].min, b.symbols[offset].max], [0, 5]);
  assert.strictEqual(U.ModelGraph.analyzeBank(b).gap.verdict, "determined");
  assert.strictEqual(U.SynthesisBank.analyze(b).ok, true);
  var s = U.Synthesis.sample(b, { resolution: 8 });
  assert.ok(!s.error && s.stats.finite > 0, "a clean prose bank must draw a surface");
});
test("Russian qualitative limit names the real variable, not x", function () {
  var q = U.Qualia.extract("Оператор ограничивает спрос.");
  var row = U.Qualia.toBankConstraints(q.constraints).filter(function (x) { return x.kind === "limit"; })[0];
  assert.ok(row, "limit row is required");
  assert.strictEqual(row.lhs, "spros");
  assert.strictEqual(row.symbol, "spros");
  assert.strictEqual(row.rhs, "cap_spros");
  assert.ok(row.lhs !== "x" && row.rhs !== "cap_x");
});
test("MIR fixture imports as a solvable Synthesis bank", function () {
  var mir = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/mir-f01.json"), "utf8"));
  var out = U.MIRAdapter.normalize(mir);
  assert.strictEqual(out.ok, true, out.code || out.message);
  assert.strictEqual(Object.keys(out.bank.symbols).length, 6);
  assert.strictEqual(out.bank.equations.length, 3);
  assert.strictEqual(out.bank.constraints.length, 1);
  ["x", "y"].forEach(function (k) {
    assert.strictEqual(out.bank.symbols[k].role, "output");
    assert.strictEqual(out.bank.symbols[k].range, false);
    assert.ok(!("min" in out.bank.symbols[k]), k + " must not carry a range");
  });
  assert.strictEqual(out.bank.symbols.path.role, "constant", "a measured balance stays an implicit constant");
  var solved = U.SolverCore ? U.SolverCore.solve({ bank: out.bank }, {}) : null;
  if (solved) {
    assert.strictEqual(solved.ok, true, solved.status);
    assert.ok(Math.abs(solved.values.x - 120) < 1e-6);
    assert.ok(Math.abs(solved.values.y - 80) < 1e-6);
  }
});
test("MIR import refuses a formula without a dimensional verdict", function () {
  var mir = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/mir-f01.json"), "utf8"));
  delete mir.formulas[0].homogeneous;
  var out = U.MIRAdapter.normalize(mir);
  assert.strictEqual(out.ok, false);
  assert.strictEqual(out.code, "E-DIM-FLAG");
});
test("handoff knows the MIR and evidence kinds", function () {
  assert.strictEqual(U.Handoff.KINDS.mir, 1);
  assert.strictEqual(U.Handoff.KINDS.evidence, 1);
  var payload = { schema: "u3ve.mir/1.0", project_id: "p", formulas: [], quantities: [] };
  var sealed = U.Handoff.seal("mir", payload, { clock: fixedClock(1000), origin: { page: "atlas", action: "export-mir" } });
  assert.strictEqual(sealed.ok, true, sealed.code || sealed.message);
  var read = U.Handoff.read(sealed.envelope, 1001);
  assert.strictEqual(read.ok, true, read.code);
  assert.strictEqual(read.payload.project_id, "p");
});
test("test_v22_new_feature", require("./test_v22_new_feature"));

(async function () {
  for (var i = 0; i < asyncTests.length; i++) {
    var t = asyncTests[i];
    try { await t.fn(); passed++; console.log("ok  " + t.name); }
    catch (e) { failed++; failures.push({ name: t.name, error: e }); console.log("FAIL  " + t.name + "\n      " + (e && e.message || e)); }
  }
  console.log("\n" + passed + " passed, " + failed + " failed");
  if (failed) {
    failures.forEach(function (f) { console.log("\n" + f.name + "\n" + (f.error && f.error.stack || f.error)); });
    process.exit(1);
  }
})();
