#!/usr/bin/env node
/* Secondary wrapper for the V22 core. The primary user path is synthesis.html;
   this CLI exists for scripts and the fail-to-pass test. */
"use strict";
var fs = require("fs");
var path = require("path");

var ROOT = path.resolve(__dirname, "..");
global.window = global;
require(path.join(ROOT, "assets/synth/deriver.js"));
require(path.join(ROOT, "assets/synth/v22-archetype-synth.js"));

function readJSON(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}
function data() {
  return {
    archetypes: readJSON("data/atlas/archetypes.json"),
    bindings: readJSON("data/atlas/archetype-bindings.json"),
    bank: readJSON("data/atlas/value-bank.json")
  };
}
function build(opts) {
  opts = opts || {};
  return global.U3VE.V22.build({
    archetypeId: opts.archetypeId,
    nodeId: opts.nodeId,
    data: opts.data || data()
  });
}
function parseArgs(argv) {
  var out = { archetypeId: "A60", nodeId: "G45G_FR_solar", out: "v22-synthesis.json", json: false };
  for (var i = 2; i < argv.length; i++) {
    var a = argv[i];
    if (a === "--archetype") out.archetypeId = argv[++i];
    else if (a === "--node") out.nodeId = argv[++i];
    else if (a === "--out") out.out = argv[++i];
    else if (a === "--json") out.json = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error("unknown argument: " + a);
  }
  return out;
}
function main() {
  var args = parseArgs(process.argv);
  if (args.help) {
    console.log("node tools/v22-archetype-synth.js --archetype A60 --node G45G_FR_solar --out demo_v22.json");
    return 0;
  }
  var result = build(args);
  var out = path.resolve(args.out);
  fs.writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
  console.log("V22 SYNTHESIS " + (result.status === "ok" ? "OK" : "BLOCKED") +
    " · " + result.archetype.id + " · " + result.node +
    " · " + result.series.length + " series · " + result.equations.length + " equations" +
    " · identity=" + result.deriver.identities.length +
    " · units=" + (result.unit_provenance.series_units.join(",") || "none") +
    " · wrote " + out);
  if (args.json) console.log(JSON.stringify(result, null, 2));
  return result.status === "ok" ? 0 : 2;
}
module.exports = { build: build, SCHEMA: global.U3VE.V22.SCHEMA, DEFAULT_ARCHETYPE: "A60", DEFAULT_NODE: "G45G_FR_solar" };
if (require.main === module) {
  try { process.exit(main()); }
  catch (e) { console.error("V22 SYNTHESIS FAILED: " + (e && e.message || e)); process.exit(1); }
}
