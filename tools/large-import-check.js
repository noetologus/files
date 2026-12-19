#!/usr/bin/env node
/* Gate: a Mathesis report with a 20+ MB source must yield its small bank without
   parsing or retaining the source. This is the performance contract the browser
   importer relies on; it runs in Node so it is part of the normal gate sweep. */
"use strict";
var assert = require("assert");
var fs = require("fs");
var path = require("path");

var ROOT = path.resolve(__dirname, "..");
global.window = global;
["assets/domain/canonical-json.js", "assets/domain/fnv1a.js", "assets/domain/handoff.js",
 "assets/synth/large-import.js"].forEach(function (rel) {
  require(path.join(ROOT, rel));
});
var U = global.U3VE;

var mb = 24;
var arg = process.argv.indexOf("--mb");
if (arg >= 0 && process.argv[arg + 1]) mb = Number(process.argv[arg + 1]) || mb;

var bank = {
  schema: "u3ve.bank/1.1", id: "gate-large-bank",
  symbols: {
    distance: { role: "constant", value: 200, unit: "km" },
    v1: { role: "constant", value: 60, unit: "km/h" },
    v2: { role: "constant", value: 40, unit: "km/h" },
    x: { role: "variable", unit: "km" }, y: { role: "variable", unit: "km" }, t: { role: "variable", unit: "h" }
  },
  equations: [
    { id: "balance", lhs: "x + y", rhs: "distance" },
    { id: "x", lhs: "x", rhs: "v1*t", target: "x" },
    { id: "y", lhs: "y", rhs: "v2*t", target: "y" }
  ],
  constraints: [], options: {}
};
var source = ('The report says "bank" in prose; it is not a JSON key. ' +
  "A long source is kept for provenance and must never reach the solver. ").repeat(Math.ceil(mb * 1024 * 1024 / 116));
var report = {
  schema: "u3ve.mathgen/1.0", ok: true, text: source,
  understanding: { ok: true, bank: bank },
  phases: { model: { equations: { bank: bank } } }
};
var raw = JSON.stringify(report);
assert.ok(raw.length > mb * 1024 * 1024 * 0.9, "fixture is not large enough");
var started = Date.now();
var out = U.LargeBankImport.extractFromText(raw);
var elapsed = Date.now() - started;
assert.strictEqual(out.ok, true, out.message);
assert.strictEqual(out.bank.id, bank.id);
assert.ok(out.candidateBytes < 64 * 1024, "the whole report was parsed instead of the bank");
assert.ok(elapsed < 5000, "extraction took " + elapsed + " ms");
console.log("[OK] " + (raw.length / 1024 / 1024).toFixed(1) + " MB report -> " +
  (out.candidateBytes / 1024).toFixed(1) + " KB bank in " + elapsed + " ms; source was not parsed");

(async function () {
  if (typeof File === "undefined") return;
  var file = new File([raw], "large-report.json", { type: "application/json" });
  var streamed = await U.LargeBankImport.read(file, {});
  assert.strictEqual(streamed.ok, true, streamed.message);
  assert.strictEqual(streamed.bank.id, bank.id);
  assert.ok(streamed.stats.scanned > mb * 1024 * 1024 * 0.8, "stream did not reach the bank");
  console.log("[OK] streaming read: " + (streamed.stats.bytes / 1024 / 1024).toFixed(1) +
    " MB file -> " + (streamed.bank.equations || []).length + " equations in " +
    streamed.stats.elapsed + " ms");
})();
