#!/usr/bin/env node
/* Contract test: every sim model must separate the surface axis from the
   animated targets, and changing a target must deform the holo surface. */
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
  "assets/models/presentation.js",
  "assets/ui/sim-targets.js"
].forEach(function (file) {
  vm.runInThisContext(fs.readFileSync(path.join(root, file), "utf8"), { filename: file });
});

var U = global.U3VE;
var failures = [];
function assert(cond, msg) { if (!cond) { failures.push(msg); console.error("FAIL " + msg); } }
function clone(o) { return JSON.parse(JSON.stringify(o)); }

if (!U || !U.SimTargets) {
  console.error("FAIL sim-targets module did not load");
  process.exit(1);
}

var sims = U.Catalog.models.filter(function (m) { return m.family === "sim"; });
assert(sims.length === 6, "expected 6 sim models, got " + sims.length);

function zDiff(a, b) {
  var va = a.scene.meshes[0].vertices, vb = b.scene.meshes[0].vertices;
  if (va.length !== vb.length) return -1;
  var n = 0;
  for (var i = 0; i < va.length; i++) {
    var za = va[i][2], zb = vb[i][2];
    if (isFinite(za) && isFinite(zb) && Math.abs(za - zb) > 1e-9) n++;
  }
  return n;
}

sims.forEach(function (model) {
  var analysis = U.Analysis.analyze(model);
  var params = {};
  analysis.parameters.forEach(function (p) { params[p.id] = p.defaultValue; });
  assert(analysis.surfaceParam, model.id + " has no surfaceParam");
  var targets = Object.keys(analysis.defaultMotion || {}).filter(function (k) { return analysis.defaultMotion[k]; });
  assert(targets.length > 0, model.id + " has no default motion target");
  assert(targets.some(function (id) { return id !== analysis.surfaceParam; }),
    model.id + " default motion equals the surface axis");

  var simState = {
    cursor: model.sim && model.sim.cursor != null ? model.sim.cursor : 12,
    active: {}, motion: analysis.defaultMotion,
    surfaceParam: analysis.surfaceParam, compareBaseline: true
  };
  var base = U.Runtime.compute(model, analysis, params, simState);
  assert(base.scene && base.scene.holo, model.id + " has no holo scene");
  if (!base.scene || !base.scene.holo) return;
  var hm = base.scene.holoMeta;
  assert(hm.surfaceParam === analysis.surfaceParam, model.id + " holo surfaceParam mismatch");
  assert(hm.deforms === true, model.id + " holoMeta.deforms must be true");
  assert(hm.baseline === false, model.id + " baseline must be off at default params");
  assert(hm.axes.some(function (a) { return a.surface; }), model.id + " axes have no surface marker");

  targets.forEach(function (id) {
    if (id === analysis.surfaceParam) return;
    var p = analysis.parameters.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var moved = clone(params);
    moved[id] = p.defaultValue + (p.max - p.min) * 0.3;
    if (moved[id] > p.max) moved[id] = p.max;
    var r = U.Runtime.compute(model, analysis, moved, simState);
    assert(r.scene && r.scene.holo, model.id + " lost holo after moving " + id);
    if (!r.scene || !r.scene.holo) return;
    assert(r.scene.holoMeta.baseline === true, model.id + " baseline ghost missing after moving " + id);
    var diff = zDiff(base, r);
    assert(diff > 0, model.id + " surface did not deform when " + id + " changed (diff=" + diff + ")");
  });
});

(function () {
  var day = U.Catalog.byId["sim-energy-day"];
  var a = U.Analysis.analyze(day);
  var params = {};
  a.parameters.forEach(function (p) { params[p.id] = p.defaultValue; });
  var spec = U.AxisBasis.info(a, null, day);
  assert(spec && spec.kind === "sim", "AxisBasis must describe sim models");
  var swapped = U.Runtime.compute(day, a, params, {
    cursor: 12, active: {}, motion: {}, surfaceParam: a.surfaceParam, compareBaseline: true,
    basis: { x: "param:solarCap", y: "time", z: "out:gas" }
  });
  var solar = a.parameters.filter(function (p) { return p.id === "solarCap"; })[0];
  assert(swapped.scene.holoMeta.basis.x === "param:solarCap", "basis X was not applied");
  assert(swapped.scene.holoMeta.basis.y === "time", "basis Y was not applied");
  assert(Math.abs(swapped.scene.bounds.x[0] - solar.min) < 1e-9 && Math.abs(swapped.scene.bounds.x[1] - solar.max) < 1e-9, "swapped X bounds do not match the parameter range");
  assert(Math.abs(swapped.scene.bounds.y[0] - 0) < 1e-9 && swapped.scene.bounds.y[1] > 20, "swapped Y bounds do not match time");
  assert(swapped.scene.axes.x.indexOf(solar.name) === 0, "swapped axis label is wrong");

  var coarse = U.Runtime.compute(day, a, params, {
    cursor: 12, active: {}, motion: {}, surfaceParam: a.surfaceParam,
    grid: { nx: 15, ny: 7, chart: 61 }
  });
  assert(coarse.scene.grid.nx === 15 && coarse.scene.grid.ny === 7, "grid metadata mismatch");
  assert(coarse.scene.meshes[0].vertices.length === 15 * 7, "grid node count mismatch");
  assert(coarse.views[0].series[0].data.length <= 61, "chart samples were not clamped");

  var out2 = day.sim.series.filter(function (s) { return s.id !== "gas"; })[0];
  var otherOut = U.Runtime.compute(day, a, params, {
    cursor: 12, active: {}, motion: {}, surfaceParam: a.surfaceParam,
    basis: { x: "time", y: "param:cloud", z: "out:" + out2.id }
  });
  assert(otherOut.scene.holoMeta.output === out2.id, "Z output was not applied");
  assert(otherOut.scene.axes.z.indexOf(out2.label) === 0, "Z label was not applied");

  var twoParams = U.Runtime.compute(day, a, params, {
    cursor: 12, active: {}, motion: {}, surfaceParam: a.surfaceParam,
    basis: { x: "param:solarCap", y: "param:cloud", z: "out:gas" }
  });
  assert(twoParams.scene.holoMeta.xDim.kind === "param" && twoParams.scene.holoMeta.yDim.kind === "param", "two-parameter basis failed");
  assert(twoParams.scene.bounds.x[1] > twoParams.scene.bounds.x[0] && twoParams.scene.bounds.y[1] > twoParams.scene.bounds.y[0], "two-parameter bounds are empty");
})();

(function () {
  var day = U.Catalog.byId["sim-energy-day"];
  var a = U.Analysis.analyze(day);
  var d = U.SimTargets.defaults(a);
  assert(Object.keys(d).length === a.parameters.filter(function (p) { return p.editable; }).length, "SimTargets.defaults shape");
  var t = U.SimTargets.toggle(d, "solarCap");
  assert(t.solarCap !== d.solarCap, "SimTargets.toggle did not toggle");
  var all = U.SimTargets.setAll(d, U.SimTargets.ids(a), true);
  assert(U.SimTargets.ids(a).every(function (id) { return all[id]; }), "SimTargets.setAll did not select all");
  var inv = U.SimTargets.invert(d, ["solarCap"]);
  assert(inv.solarCap !== d.solarCap, "SimTargets.invert did not invert");
  assert(U.SimTargets.surfaceParam(a, { surfaceParam: "cloud" }) === "cloud", "SimTargets.surfaceParam override");
  assert(U.SimTargets.explain(a, { cloud: true }, "cloud") !== null, "SimTargets.explain must warn for surface-only target");
  assert(U.SimTargets.explain(a, { solarCap: true }, "cloud") === null, "SimTargets.explain must be quiet for a deforming target");
})();

if (failures.length) {
  console.error("\n" + failures.length + " failure(s)");
  process.exit(1);
}
console.log("SIM CHECK PASSED · " + sims.length + " sim models");
