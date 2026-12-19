#!/usr/bin/env node
/* Headless Mathesis bridge for the optional Python backend.
 * Reads {"text": "...", "depth": "standard"} on stdin and writes one JSON object.
 * The browser remains the primary runtime; this exists so API clients and the
 * deep-analysis service can reuse the exact same deterministic JS core. */
"use strict";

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
  "assets/adapters/transfer-local.js", "assets/adapters/transfer-file.js",
  "assets/adapters/transfer-url.js", "assets/adapters/storage-local.js",
  "assets/adapters/clock-browser.js", "assets/application/import-bank.js",
  "assets/synth/large-import.js",
  "assets/mathesis/lexicon.js", "assets/mathesis/ontology.js", "assets/mathesis/graph.js",
  "assets/mathesis/causal.js", "assets/mathesis/equations.js", "assets/mathesis/reasoning.js",
  "assets/mathesis/mathesis.js"
].forEach(load);

function readStdin() {
  return new Promise(function (resolve, reject) {
    var chunks = [];
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", function (chunk) { chunks.push(chunk); });
    process.stdin.on("end", function () { resolve(chunks.join("")); });
    process.stdin.on("error", reject);
  });
}

readStdin().then(function (raw) {
  var U = global.U3VE;
  var input = raw ? JSON.parse(raw) : {};
  var text = String(input.text || "");
  if (!text.trim()) throw new Error("text is empty");
  if (!U || !U.Mathesis || typeof U.Mathesis.analyze !== "function") {
    throw new Error("Mathesis core is not available");
  }
  var report = U.Mathesis.analyze(text, { depth: input.depth || "standard" });
  var bank = U.Mathesis.toBank(report);
  process.stdout.write(JSON.stringify({
    ok: true,
    version: (U.VERSION || ""),
    report: report,
    bank: bank
  }));
}).catch(function (error) {
  process.stdout.write(JSON.stringify({
    ok: false,
    error: String(error && error.message || error)
  }));
  process.exitCode = 1;
});
