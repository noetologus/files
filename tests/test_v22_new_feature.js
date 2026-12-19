#!/usr/bin/env node
/* V22 acceptance test through the MAIN product: the page must carry the panel
   and load the data/core/UI scripts, and the same core must build A60 for
   G45G_FR_solar from the embedded value-bank. On v21 every file below is absent. */
"use strict";
var assert = require("assert");
var fs = require("fs");
var path = require("path");

var ROOT = path.resolve(__dirname, "..");
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), "utf8"); }

function run() {
  var html = read("synthesis.html");
  ["id=\"v22-panel\"", "id=\"v22-archetype\"", "id=\"v22-node\"", "id=\"v22-run\"",
   "id=\"v22-load\"", "id=\"v22-stand\"", "assets/synth/v22-data.js",
   "assets/synth/v22-archetype-synth.js", "assets/synth/v22-ui.js"
  ].forEach(function (needle) {
    assert.ok(html.indexOf(needle) >= 0, "synthesis.html is missing " + needle);
  });
  var ui = read("assets/synth/v22-ui.js");
  assert.ok(/U\.V22\.build/.test(ui), "v22 UI does not call the product core");
  assert.ok(/v22-run/.test(ui) && /v22-report/.test(ui), "v22 UI is not wired to the panel");
  assert.ok(/bankFromResult/.test(ui) && /loadIntoBank/.test(ui) && /openStand/.test(ui),
    "v22 UI lacks the fragment-bank and main-stand handoffs");

  global.window = global;
  require(path.join(ROOT, "assets/expr.js"));
  require(path.join(ROOT, "assets/synth/bank.js"));
  require(path.join(ROOT, "assets/synth/solver.js"));
  require(path.join(ROOT, "assets/synth/synth.js"));
  require(path.join(ROOT, "assets/synth/deriver.js"));
  require(path.join(ROOT, "assets/synth/v22-data.js"));
  require(path.join(ROOT, "assets/synth/v22-archetype-synth.js"));
  assert.ok(global.U3VE.V22Data, "the page data layer is absent");
  var r = global.U3VE.V22.build({ archetypeId: "A60", nodeId: "G45G_FR_solar" });
  assert.strictEqual(r.schema, "u3ve.v22.archetype-synthesis/1.0");
  assert.strictEqual(r.status, "ok");
  assert.strictEqual(r.archetype.id, "A60");
  assert.strictEqual(r.node, "G45G_FR_solar");
  assert.strictEqual(r.archetype.nodes, 78);
  assert.strictEqual(r.series.length, 13);
  assert.strictEqual(r.equations.length, 12);
  assert.strictEqual(r.unit_provenance.expected_unit, "МВт");
  assert.deepStrictEqual(r.unit_provenance.series_units, ["МВт"]);
  assert.strictEqual(r.unit_provenance.unknown_units, 0);
  assert.strictEqual(r.deriver.identities.length, 1);
  assert.strictEqual(r.deriver.identities[0].kind, "family-sum");
  assert.strictEqual(r.deriver.identities[0].certified, "identity");
  assert.strictEqual(r.deriver.identities[0].max_abs_residual, 0);
  assert.ok(r.series.every(function (s) { return isFinite(s.mean) && isFinite(s.std) && isFinite(s.cv); }));
  assert.ok(r.checks.nodeInArchetype && r.checks.bindingResolved && r.checks.deriverIdentity);
  assert.ok(r.checks.unitsKnown && r.checks.unitsConsistent && r.checks.allCvFinite);

  var previousDocument = global.document;
  global.document = { readyState: "loading", addEventListener: function () {}, querySelector: function () { return null; } };
  try { require(path.join(ROOT, "assets/synth/v22-ui.js")); }
  finally { global.document = previousDocument; }
  var bank = global.U3VE.V22UI.bankFromResult(r);
  assert.strictEqual(bank.equations.length, 13, "every V22 series must become a CV equation");
  var analysis = global.U3VE.SynthesisBank.analyze(bank);
  assert.strictEqual(analysis.ok, true);
  assert.strictEqual(analysis.axes.length, 26);
  assert.strictEqual(analysis.outputs.length, 13);
  var sample = global.U3VE.Synthesis.sample(bank, { resolution: 12 });
  assert.strictEqual(sample.stats.points, 144);
  assert.strictEqual(sample.stats.finite, 144);

  // Removing the human binding must break the scenario, not silently invent a value.
  var noBinding = {
    archetypes: global.U3VE.V22Data.archetypes,
    bank: global.U3VE.V22Data.bank,
    bindings: { bindings: [] }
  };
  assert.throws(function () {
    global.U3VE.V22.build({ archetypeId: "A60", nodeId: "G45G_FR_solar", data: noBinding });
  }, /no aggregate binding/);
  var noBank = {
    archetypes: global.U3VE.V22Data.archetypes,
    bindings: global.U3VE.V22Data.bindings,
    bank: { datasets: [] }
  };
  assert.throws(function () {
    global.U3VE.V22.build({ archetypeId: "A60", nodeId: "G45G_FR_solar", data: noBank });
  }, /absent from the value-bank/);
  return r;
}

module.exports = run;
if (require.main === module) {
  try {
    var result = run();
    console.log("test_v22_new_feature PASS · main product synthesis.html · " + result.archetype.id + " · " +
      result.node + " · " + result.series.length + " series · " +
      result.equations.length + " equations · identity=" + result.deriver.identities.length);
  } catch (e) {
    console.error("test_v22_new_feature FAIL · " + (e && e.message || e));
    process.exit(1);
  }
}
