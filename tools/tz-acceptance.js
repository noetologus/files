#!/usr/bin/env node
/* TZ v27 acceptance: one fixture registry, two contours, one ladder contract. */
"use strict";
var fs = require("fs");
var path = require("path");
var ROOT = path.resolve(__dirname, "..");
global.window = global;
[
  "assets/domain/canonical-json.js", "assets/domain/fnv1a.js", "assets/domain/handoff.js",
  "assets/domain/dim-algebra.js", "assets/domain/dm.js", "assets/domain/ladder.js",
  "assets/domain/qualia.js", "assets/domain/archetypes.js", "assets/domain/planner.js",
  "assets/understanding/c1_lexicon.js", "assets/understanding/c2_semgraph.js",
  "assets/understanding/c4_quant.js", "assets/understanding/c5_laws.js",
  "assets/understanding/pipeline.js", "assets/expr.js", "assets/nexus/units.js",
  "assets/synth/bank.js", "assets/synth/linalg.js", "assets/synth/solver.js",
  "assets/synth/symbolic.js", "assets/solver/solver-core.js",
  "assets/mathesis/lexicon.js", "assets/mathesis/ontology.js", "assets/mathesis/graph.js",
  "assets/mathesis/causal.js", "assets/mathesis/equations.js", "assets/mathesis/reasoning.js",
  "assets/mathesis/mathesis.js", "assets/application/import-mir.js"
].forEach(function (f) { require(path.join(ROOT, f)); });
var U = global.U3VE;
var fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/registry.json"), "utf8")).fixtures;
var checks = [];
function check(id, ok, detail) { checks.push({ id: id, ok: !!ok, detail: detail == null ? "" : detail }); }
function near(a, b, eps) { return Math.abs(Number(a) - Number(b)) <= (eps == null ? 1e-6 : eps); }

function contour(id, text, wantFrontier, wantIndex) {
  var report = U.Mathesis.analyze(text);
  var bank = U.Mathesis.toBank(report);
  check(id + ":frontier", report.ladder && report.ladder.level === wantFrontier,
    "level=" + (report.ladder && report.ladder.level));
  check(id + ":index", report.ladder && near(report.ladder.index, wantIndex, 0.01),
    "index=" + (report.ladder && report.ladder.index));
  check(id + ":laws", bank && bank.equations.length === 3,
    bank && bank.equations.length + " equations");
  check(id + ":targets", (bank.equations || []).every(function (e) {
    return !e.target || (bank.symbols[e.target] || {}).role === "output";
  }), "every target is an output");
  var solved = U.SolverCore.solve({ bank: bank }, {});
  check(id + ":solve", solved.ok, solved.status);
  check(id + ":conflict", !(solved.diagnostics || []).some(function (d) {
    return /solution\.conflict/.test(String(d.code || ""));
  }), JSON.stringify(solved.diagnostics || []));
  return { report: report, bank: bank, solved: solved };
}

var f01 = contour("F01", fixtures["F-01"].text, 4, 0.704);
["x", "y"].forEach(function (k) {
  var s = f01.bank.symbols[k] || {};
  check("F01:no-range:" + k, s.range === false, JSON.stringify({ range: s.range, min: s.min, max: s.max }));
});
check("F01:x", near((f01.solved.values || {}).x, 120), (f01.solved.values || {}).x);
check("F01:y", near((f01.solved.values || {}).y, 80), (f01.solved.values || {}).y);
check("F01:t", near((f01.solved.values || {}).t, 2), (f01.solved.values || {}).t);

check("F01:L3", near(f01.report.ladder.levels[3].score, 1.0, 1e-6), f01.report.ladder.levels[3].score);
check("F01:L5", near(f01.report.ladder.levels[5].score, 1.0, 1e-6), f01.report.ladder.levels[5].score);
var f02 = contour("F02", fixtures["F-02"].text, 8, 0.76);
check("F02:L3", near(f02.report.ladder.levels[3].score, 0.8809523809523809, 1e-6), f02.report.ladder.levels[3].score);
check("F02:L5", near(f02.report.ladder.levels[5].score, 1.0, 1e-6), f02.report.ladder.levels[5].score);
check("F02:revenue", near((f02.solved.values || {}).revenue, 120000), (f02.solved.values || {}).revenue);
check("F02:cost", near((f02.solved.values || {}).cost, 48000), (f02.solved.values || {}).cost);
check("F02:margin", near((f02.solved.values || {}).margin, 72000), (f02.solved.values || {}).margin);

var empty = U.Understanding.run("");
check("empty:L0", empty.ladder && empty.ladder.levels[0].pass === false,
  empty.ladder && empty.ladder.levels[0].pass);

var mir = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/mir-f01.json"), "utf8"));
var imported = U.MIRAdapter.normalize(mir);
check("mir:import", imported.ok, imported.code || imported.message);
if (imported.ok) {
  var mirSolved = U.SolverCore.solve({ bank: imported.bank }, {});
  check("mir:solve", mirSolved.ok, mirSolved.status);
  check("mir:x", near((mirSolved.values || {}).x, 120), (mirSolved.values || {}).x);
  check("mir:open", imported.bank.symbols.x.range === false && imported.bank.symbols.x.min == null,
    JSON.stringify(imported.bank.symbols.x));
}
var bad = JSON.parse(JSON.stringify(mir));
delete bad.formulas[0].homogeneous;
var refused = U.MIRAdapter.normalize(bad);
check("mir:E-DIM-FLAG", !refused.ok && refused.code === "E-DIM-FLAG", refused.code);

var failed = checks.filter(function (c) { return !c.ok; });
console.log(JSON.stringify({ gate: "tz-acceptance", passed: checks.length - failed.length,
  total: checks.length, failed: failed, checks: checks }, null, 2));
if (failed.length) process.exit(1);
