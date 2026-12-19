#!/usr/bin/env node
/* Contract test for partial/external model specs and the Atlas adapter.
   Models arriving from an integration may omit families, params, domains,
   sim series or even most presentation metadata. The stand must normalize,
   analyze and compute them without touching the core runtime. */
"use strict";
var fs = require("fs");
var path = require("path");
var vm = require("vm");

global.window = global;
var root = path.resolve(__dirname, "..");
[
  "assets/expr.js",
  "assets/engine/planner.js",
  "assets/engine/analysis.js",
  "assets/render/axis-basis.js",
  "assets/engine/runtime.js",
  "assets/engine/runtime2.js",
  "assets/engine/runtime-sim.js",
  "assets/engine/validation.js",
  "assets/models/catalog.js",
  "assets/models/energy.js",
  "assets/models/nodes.js",
  "assets/ui/sim-targets.js",
  "assets/atlas/atlas-data.js",
  "assets/atlas/atlas-import.js"
].forEach(function (file) {
  vm.runInThisContext(fs.readFileSync(path.join(root, file), "utf8"), { filename: file });
});

var U = global.U3VE;
var failures = [];
function assert(cond, msg) { if (!cond) { failures.push(msg); console.error("FAIL " + msg); } }
function compute(model) {
  var analysis = U.Analysis.analyze(model);
  var params = {};
  analysis.parameters.forEach(function (p) { params[p.id] = p.value; });
  return { analysis: analysis, result: U.Runtime.compute(model, analysis, params, model.sim ? { cursor: 6, active: {}, motion: {} } : null) };
}

(function () {
  var m = U.Catalog.register({ id: "partial-formula", title: "Partial formula", formula: "x^2 + y^2" });
  assert(m.family === "explicit", "formula-only model must infer explicit family");
  assert(m.exprs.z === "x^2 + y^2", "formula must normalize to exprs.z");
  assert(m.params && typeof m.params === "object", "params must default to an object");
  var out = compute(m);
  assert(out.result.scene && out.result.scene.meshes[0].vertices.length > 0, "formula-only model must produce a scene");
})();

(function () {
  var m = U.Catalog.register({
    id: "partial-params-array",
    params: [{ id: "a", label: "Amplitude", min: 0, max: 2, value: 1 }],
    exprs: { z: "a*x + y" }
  });
  assert(m.params.a && m.params.a.label === "Amplitude", "params array must normalize to an object");
  var out = compute(m);
  assert(out.analysis.parameters.some(function (p) { return p.id === "a"; }), "params array parameter was not analyzed");
  assert(out.result.scene && out.result.scene.meshes[0].vertices.length > 0, "params-array model must compute");
})();

(function () {
  var m = U.Catalog.register({
    id: "partial-data",
    data: [{ x: 1, y: 2 }, { x: 2, y: 4 }, { x: 3, y: 9 }]
  });
  assert(m.family === "data", "row data must infer the data family");
  assert(m.data.x.length === 3 && m.data.series[0].data[2] === 9, "row data was not normalized");
  var out = compute(m);
  assert(out.result.views[0].type === "line" && out.result.views[0].series[0].data.length === 3, "data model must render a line");
})();

(function () {
  var m = U.Catalog.register({
    id: "partial-sim",
    sim: true,
    exprs: { y: "sin(t)", z: "cos(t)" },
    domain: { t: [0, 12] }
  });
  assert(m.family === "sim", "sim flag must infer the sim family");
  assert(Array.isArray(m.sim.series) && m.sim.series.length === 2, "sim series must be synthesized");
  var out = compute(m);
  var types = out.result.views.map(function (v) { return v.type; });
  ["line", "stacked", "radar", "bar"].forEach(function (t) { assert(types.indexOf(t) >= 0, "partial sim missing view " + t); });
})();

(function () {
  var threw = false;
  try { U.Catalog.register({ title: "No id" }); } catch (e) { threw = true; }
  assert(threw, "register must reject a model without id");
})();

(function () {
  var D = U.AtlasData, I = U.AtlasImport;
  assert(D.nodes.length >= 45, "atlas fixture must expose at least 45 nodes");
  assert(I.stats().partial >= 4, "atlas fixture must expose partial nodes");
  var partial = D.nodes.filter(function (n) { return n.status === "partial"; })[0];
  assert(partial && I.resolveModel(partial), "partial atlas node must resolve to a fallback model");
  assert(I.list().every(function (n) { return n.path.length >= 3; }), "every atlas node must have a path");
})();

if (failures.length) {
  console.error("\n" + failures.length + " failure(s)");
  process.exit(1);
}
console.log("MODULAR CHECK PASSED · partial specs + atlas adapter");
