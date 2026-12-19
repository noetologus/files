#!/usr/bin/env node
/* TZ v26 acceptance: the same artifact the browser sends, solved by the same
   kernel, plus the MIR bridge. This is a gate, not a demo. */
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
var checks = [];
function check(id, ok, detail) { checks.push({ id: id, ok: !!ok, detail: detail == null ? "" : detail }); }
var F01 = "Из двух городов, расстояние между которыми 200 км, одновременно навстречу друг другу выехали два автомобиля. Скорость первого — 60 км/ч, скорость второго — 40 км/ч. Первый проехал x км, второй — y км. Встреча произошла через t часов. Расстояние всегда положительно.";
var report = U.Mathesis.analyze(F01);
check("L8-frontier", report.ladder && report.ladder.level >= 8, "level=" + (report.ladder && report.ladder.level));
check("L8-index", report.ladder && report.ladder.index >= 0.76, "index=" + (report.ladder && report.ladder.index));
var bank = U.Mathesis.toBank(report);
check("bank", !!bank && Array.isArray(bank.equations), bank && bank.equations.length + " equations");
["x", "y"].forEach(function (k) {
  var s = bank.symbols[k] || {};
  check("no-range:" + k, s.range === false, JSON.stringify({ range: s.range, min: s.min, max: s.max, role: s.role }));
});
check("targets", (bank.equations || []).every(function (e) { return !e.target || (bank.symbols[e.target] || {}).role === "output"; }), "every target is an output");
var solved = U.SolverCore.solve({ bank: bank }, {});
check("solve-ok", solved.ok, solved.status);
["x", "y", "t"].forEach(function (k) {
  var want = { x: 120, y: 80, t: 2 }[k];
  check("solve:" + k, Math.abs((solved.values || {})[k] - want) < 1e-6, (solved.values || {})[k]);
});
check("no-solution-conflict", !(solved.diagnostics || []).some(function (d) { return /solution\.conflict/.test(String(d.code || "")); }), JSON.stringify(solved.diagnostics || []));
var mir = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/mir-f01.json"), "utf8"));
var imported = U.MIRAdapter.normalize(mir);
check("mir-import", imported.ok, imported.code || imported.message);
if (imported.ok) {
  var mirSolved = U.SolverCore.solve({ bank: imported.bank }, {});
  check("mir-solve", mirSolved.ok, mirSolved.status);
  check("mir-x", Math.abs((mirSolved.values || {}).x - 120) < 1e-6, (mirSolved.values || {}).x);
  check("mir-outputs-open", imported.bank.symbols.x.range === false && imported.bank.symbols.x.min == null, JSON.stringify(imported.bank.symbols.x));
}
var bad = JSON.parse(JSON.stringify(mir));
delete bad.formulas[0].homogeneous;
var refused = U.MIRAdapter.normalize(bad);
check("mir-refuses-missing-flag", !refused.ok, refused.code);
var failed = checks.filter(function (c) { return !c.ok; });
console.log(JSON.stringify({ gate: "tz-acceptance", passed: checks.length - failed.length, total: checks.length, failed: failed, checks: checks }, null, 2));
if (failed.length) process.exit(1);
