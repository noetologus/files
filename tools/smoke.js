#!/usr/bin/env node
/* Headless smoke test: loads the same engine modules as the browser, computes every
   catalog model, runs validation, checks closed-mesh topology and optimizer convergence. */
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
  "assets/ui/catalog.js",
  "assets/ui/sim-targets.js",
  "assets/data/ontology.js",
  "assets/data/core.js",
  "assets/data/entsoe.js",
  "assets/atlas/atlas-data.js",
  "assets/atlas/atlas-import.js",
  "assets/synth/bank.js",
  "assets/synth/solver.js",
  "assets/synth/synth.js",
  "assets/synth/presets.js"
].forEach(function (file) {
  vm.runInThisContext(fs.readFileSync(path.join(root, file), "utf8"), { filename: file });
});

var U = global.U3VE;
var failures = [];
var totals = { ok: 0, warn: 0, fail: 0 };

function fail(msg) { failures.push(msg); console.error("FAIL " + msg); }
function assert(cond, msg) { if (!cond) fail(msg); }

if (!U || !U.Catalog || !U.Analysis || !U.Runtime || !U.Validation) {
  console.error("FAIL engine modules did not load");
  process.exit(1);
}

var models = U.Catalog.models;
assert(models.length >= 45, "expected at least 45 models, got " + models.length);
assert(U.Nodes && U.Nodes.list.length === 4, "expected 4 nodes");
assert(U.Nodes.count("energy") === 3, "energy node should have 3 models");
assert(U.Nodes.count("mobility") === 2, "mobility node should have 2 models");
assert(U.Nodes.count("heat") === 1, "heat node should have 1 model");
assert(U.Nodes.count("lab") >= 38, "lab node should expose the mathematical models");
assert(U.AtlasImport && U.AtlasImport.stats().total >= 45, "atlas portfolio should expose at least 45 nodes");
assert(U.AtlasImport.stats().withModel >= 45, "every atlas node should resolve to a model");
assert(U.AtlasImport.stats().partial >= 4, "atlas fixture should include partial nodes");

models.forEach(function (model) {
  try {
    var analysis = U.Analysis.analyze(model);
    var params = {};
    analysis.parameters.forEach(function (p) { params[p.id] = p.value; });
    var simState = model.sim ? { cursor: model.sim.cursor, active: {} } : null;
    var result = U.Runtime.compute(model, analysis, params, simState);
    if (!result || !result.views) throw new Error("no result views");
    var validation = U.Validation.validate(model, analysis, params, result);
    var failed = validation.checks.filter(function (c) { return c.status === "fail"; });
    var warned = validation.checks.filter(function (c) { return c.status === "warn"; });
    if (failed.length) {
      totals.fail++;
      fail(model.id + " validation: " + failed.map(function (c) { return c.id; }).join(","));
    } else if (warned.length) {
      totals.warn++;
      console.warn("WARN " + model.id + ": " + warned.map(function (c) { return c.id; }).join(","));
    } else {
      totals.ok++;
    }
    if (model.family === "sim") {
      var types = result.views.map(function (v) { return v.type; });
      ["line", "stacked", "radar", "bar"].forEach(function (t) {
        assert(types.indexOf(t) >= 0, model.id + " is missing " + t + " view");
      });
      var radar = result.views.filter(function (v) { return v.type === "radar"; })[0];
      assert(radar && radar.axes.length >= 3, model.id + " radar has too few axes");
      var line = result.views.filter(function (v) { return v.type === "line"; })[0];
      var finite = line && line.series.every(function (s) { return s.data.some(function (v) { return isFinite(v); }); });
      assert(finite, model.id + " has no finite series");
      assert(result.indicators.length >= 3, model.id + " has too few indicators");
      assert(result.scene && result.scene.holo, model.id + " is missing the holographic scenario surface");
      assert(result.scene.meshes[0].vertices.length > 100, model.id + " hologram is too small");
      assert(result.scene.meshes[0].faces.length > 100, model.id + " hologram has too few faces");
      assert(result.scene.holoMeta && result.scene.holoMeta.output, model.id + " hologram has no output axis");
    }
  } catch (e) {
    totals.fail++;
    fail(model.id + " threw: " + e.message);
  }
});

function topology(mesh) {
  var V = mesh.vertices, F = mesh.faces;
  var seen = new Map(), id = new Map();
  V.forEach(function (v, i) {
    var k = v.map(function (x) { return Math.round(x / 1e-5); }).join(",");
    if (!seen.has(k)) seen.set(k, seen.size);
    id.set(i, seen.get(k));
  });
  var edges = new Map();
  F.forEach(function (f) {
    var ids = f.map(function (i) { return id.get(i); });
    for (var i = 0; i < 3; i++) {
      var a = ids[i], b = ids[(i + 1) % 3];
      var k = a < b ? a + "_" + b : b + "_" + a;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  });
  var boundary = 0, nonmanifold = 0;
  edges.forEach(function (c) { if (c === 1) boundary++; else if (c > 2) nonmanifold++; });
  return { boundary: boundary, nonmanifold: nonmanifold };
}

["imp3-sphere", "imp3-torus"].forEach(function (id) {
  var model = U.Catalog.byId[id];
  if (!model) return fail("missing " + id);
  var analysis = U.Analysis.analyze(model);
  var params = {};
  analysis.parameters.forEach(function (p) { params[p.id] = p.value; });
  var result = U.Runtime.compute(model, analysis, params);
  var topo = topology(result.scene.meshes[0]);
  assert(topo.boundary === 0, id + " has " + topo.boundary + " boundary edges");
  assert(topo.nonmanifold === 0, id + " has " + topo.nonmanifold + " non-manifold edges");
});

function indicator(result, label) {
  var found = result.indicators.filter(function (i) { return i.label === label; })[0];
  return found ? found.value : null;
}

[
  { id: "opt-paraboloid", f: 1e-6 },
  { id: "opt-rosenbrock", f: 1e-6 }
].forEach(function (spec) {
  var model = U.Catalog.byId[spec.id];
  var analysis = U.Analysis.analyze(model);
  var params = {};
  analysis.parameters.forEach(function (p) { params[p.id] = p.value; });
  var result = U.Runtime.compute(model, analysis, params);
  var f = indicator(result, "Final f");
  var g = indicator(result, "Gradient norm");
  assert(typeof f === "number" && f < spec.f, spec.id + " final f = " + f);
  assert(typeof g === "number" && g < 1e-6, spec.id + " gradient norm = " + g);
});

(function () {
  var model = U.Catalog.byId["opt-constrained"];
  var analysis = U.Analysis.analyze(model);
  var params = {};
  analysis.parameters.forEach(function (p) { params[p.id] = p.value; });
  var result = U.Runtime.compute(model, analysis, params);
  assert(indicator(result, "Constraint") === "feasible", "constrained model is not feasible");
  assert(Math.abs(indicator(result, "Final f") - 0.5) < 1e-6, "constrained model did not reach 0.5");
})();

(function () {
  var bad = global.Expr.tryCompile("x^2+");
  assert(bad.ok === false, "parser accepted an invalid expression");
  var good = global.Expr.tryCompile("a*sin(x)");
  assert(good.ok === true, "parser rejected a valid expression");
  assert(Math.abs(good.fn({ a: 1, x: 0 })) < 1e-12, "parser evaluation is wrong");
})();

(function () {
  var model = {
    id: "smoke-composed", family: "explicit", title: "Smoke composed",
    exprs: { z: "a*sin(x)*cos(y)" }, domain: { x: [-5, 5], y: [-5, 5] },
    params: { a: { label: "Amplitude", min: 0.1, max: 2, step: 0.01, value: 1, unit: "", group: "Geometry", priority: 0.9 } },
    sources: ["smoke"]
  };
  var analysis = U.Analysis.analyze(model);
  var params = { a: 1 };
  var result = U.Runtime.compute(model, analysis, params);
  assert(result.family === "explicit", "composed model classified as " + result.family);
  assert(result.scene && result.scene.meshes.length === 1, "composed model has no surface mesh");
})();

(function () {
  var day = U.Catalog.byId["sim-energy-day"];
  var a = U.Analysis.analyze(day), p = {};
  a.parameters.forEach(function (x) { p[x.id] = x.value; });
  var r1 = U.Runtime.compute(day, a, p, { cursor: 12, active: {} });
  p.solarCap = 1.0;
  var r2 = U.Runtime.compute(day, a, p, { cursor: 12, active: {} });
  var s1 = r1.views[0].series.filter(function (s) { return s.label === "Солнце"; })[0].data;
  var s2 = r2.views[0].series.filter(function (s) { return s.label === "Солнце"; })[0].data;
  assert(s2[60] > s1[60], "changing solarCap did not change the scenario");
  var noPrice = U.Runtime.compute(day, a, p, { cursor: 12, active: { price: false } });
  assert(!noPrice.views.some(function (v) { return v.type === "line" && v.yLabel === "€/MWh"; }), "driver toggle did not remove the price view");
})();

/* ENTSO-E adapter: fixture parser, demo provenance, data model contract. */
(function () {
  var xml = fs.readFileSync(path.join(root, "assets/data/entsoe-fixture.xml"), "utf8");
  var parsed = U.ENTSOE.parseXml(xml);
  assert(parsed.series.length === 1, "ENTSO-E fixture series count");
  assert(parsed.series[0].unit === "MW", "ENTSO-E unit normalization");
  assert(parsed.series[0].resolution === "PT15M", "ENTSO-E resolution");
  assert(parsed.series[0].points.length === 4, "ENTSO-E point count");
  assert(parsed.series[0].points[0].v === 9120, "ENTSO-E first quantity");
  assert(parsed.series[0].points[0].t === "2026-12-10T23:00:00Z", "ENTSO-E timestamp");
  var demo = U.ENTSOE.demo({ area: "NL", dataset: "generation" });
  assert(demo.mode === "demo", "ENTSO-E demo must be labelled demo");
  assert(demo.series.length === 2 && demo.series[0].points.length === 96, "ENTSO-E demo shape");
  var summary = U.ENTSOE.summarize(demo);
  assert(summary.points === 96 && summary.unit === "MW", "ENTSO-E summary");
  var model = U.ENTSOE.toModel(demo, { context: "Rotterdam Grid" });
  assert(model.family === "data" && model.data.series.length === 2, "ENTSO-E model contract");
  assert(model.provenance.mode === "demo" && model.provenance.points === 96, "ENTSO-E provenance");
  var analysis = U.Analysis.analyze(model);
  var result = U.Runtime.compute(model, analysis, {}, {});
  assert(result.family === "data" && result.views[0].type === "line", "ENTSO-E data runtime");
  assert(result.views[0].series[0].data.length === 96, "ENTSO-E data series length");
  assert(result.scene && result.scene.holo, "multi-series ENTSO-E data must expose a 3D scene");
})();

/* Atlas tree: stable ids, model classes and data bindings must stay consistent. */
(function () {
  var D = U.AtlasData;
  var ids = Object.keys(D.byId);
  assert(ids.length === new Set(ids).size, "Atlas tree has duplicate ids");
  assert(D.nodes.length >= 45, "Atlas tree node count");
  assert(D.byId["nl-rotterdam-grid"].modelNode === "energy", "Atlas energy node mapping");
  var classes = D.modelNodes.map(function (m) { return m.id; });
  D.nodes.forEach(function (node) {
    assert(classes.indexOf(node.modelNode) >= 0, node.id + " has unknown modelNode");
    if (node.defaultModelId) assert(U.Catalog.byId[node.defaultModelId], node.id + " default model does not exist");
    assert(U.AtlasImport.resolveModel(node), node.id + " does not resolve to a model");
    (node.dataBindings || []).forEach(function (b) {
      assert(U.ENTSOE.AREAS[b.area], node.id + " has unknown ENTSO-E area");
      b.datasets.forEach(function (d) { assert(U.ENTSOE.DATASETS[d], node.id + " has unknown ENTSO-E dataset"); });
    });
  });
  assert(D.pathOf("nl-rotterdam-ss").map(function (n) { return n.id; }).join("/") === "eh3/portfolio/rotterdam/nl-rotterdam-grid/nl-rotterdam-ss", "Atlas path is wrong");
})();


/* v4 contracts: catalog, simulation targets, surface axis and version. */
(function () {
  assert(U.CatalogUI && U.SimTargets, "v4 UI modules did not load");
  var wave = U.Catalog.byId["explicit-wave"];
  assert(U.CatalogUI.matches(wave, "sin"), "catalog search does not match an expression");
  assert(U.CatalogUI.modelFormula(wave).indexOf("sin") >= 0, "catalog formula is missing");
  assert(U.CatalogUI.matches(wave, "amplitude"), "catalog search does not match a parameter label");

  U.Catalog.models.filter(function (m) { return m.family === "sim"; }).forEach(function (model) {
    var a = U.Analysis.analyze(model);
    assert(a.surfaceParam, model.id + " has no analysis.surfaceParam");
    var targets = Object.keys(a.defaultMotion || {}).filter(function (k) { return a.defaultMotion[k]; });
    assert(targets.some(function (id) { return id !== a.surfaceParam; }), model.id + " defaultMotion equals surfaceParam");
    assert(a.simulationTargets.some(function (t) { return t.isSurface && t.id === a.surfaceParam; }), model.id + " targets miss the surface flag");
    var d = U.SimTargets.defaults(a);
    assert(Object.keys(d).length === a.parameters.filter(function (p) { return p.editable; }).length, model.id + " SimTargets.defaults shape");
  });

  var html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  /* The number must not be hardcoded here: every release bumped one and left the other, so the
     gate proved nothing except that two files were edited together by hand. The invariant is
     agreement between the wordmark and the version the runtime reports to its host. */
  var wordmark = (html.match(/U3VE <span>v([0-9][^<]*)<\/span>/) || [])[1] || "";
  var appjs = fs.readFileSync(path.join(root, "assets", "app.js"), "utf8");
  var declared = (appjs.match(/version:\s*"([0-9][^"]*)"/) || [])[1] || "";
  assert(wordmark !== "", "index.html carries no versioned wordmark");
  assert(wordmark === declared,
    "wordmark v" + wordmark + " disagrees with the runtime version v" + declared + " in assets/app.js");
  assert(html.indexOf("assets/ui/catalog.js") >= 0, "index.html does not load the catalog module");
  ["assets/app.js", "assets/engine/runtime-sim.js", "assets/engine/analysis.js"].forEach(function (f) {
    var code = fs.readFileSync(path.join(root, f), "utf8");
    assert(!/\beval\s*\(/.test(code) && !/new\s+Function\s*\(/.test(code), f + " uses eval/new Function");
  });

  assert(typeof U.Catalog.replace === "function" && typeof U.Catalog.register === "function", "catalog is not mutable");
  assert(typeof U.Nodes.replace === "function" && typeof U.Nodes.add === "function", "nodes are not mutable");
  ["assets/integration/u3ve-data.js", "assets/integration/u3ve-universal.js", "assets/integration/u3ve-embed.js"].forEach(function (f) {
    assert(fs.existsSync(path.join(root, f)), f + " is missing");
  });
  var app = fs.readFileSync(path.join(root, "assets/app.js"), "utf8");
  assert(app.indexOf("u3ve:applyConfig") >= 0 && app.indexOf("function applyConfig") >= 0, "app has no universal config handler");
  assert(app.indexOf("applyFeatures") >= 0 && app.indexOf("applyTheme") >= 0 && app.indexOf("applyBrand") >= 0, "app has no feature/theme/brand handlers");
})();

console.log("SUMMARY ok " + totals.ok + " warn " + totals.warn + " fail " + totals.fail + " total " + models.length);
if (failures.length) {
  console.error("\n" + failures.length + " failure(s)");
  process.exit(1);
}
console.log("ALL CHECKS PASSED");
