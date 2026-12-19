#!/usr/bin/env node
/* G-52 browser-lite budget: the real Understanding contour on a 120 KB text. */
"use strict";
var fs = require("fs"), path = require("path");
var ROOT = path.resolve(__dirname, "..");
global.window = global;
["assets/domain/canonical-json.js", "assets/domain/fnv1a.js", "assets/domain/handoff.js",
 "assets/domain/dim-algebra.js", "assets/domain/dm.js", "assets/domain/ladder.js",
 "assets/domain/qualia.js", "assets/domain/archetypes.js", "assets/domain/planner.js",
 "assets/understanding/c1_lexicon.js", "assets/understanding/c2_semgraph.js",
 "assets/understanding/c4_quant.js", "assets/understanding/c5_laws.js",
 "assets/understanding/pipeline.js"].forEach(function (f) { require(path.join(ROOT, f)); });
var parts = [];
for (var i = 0; i < 4000; i++) parts.push("Sentence " + i + " has value " + i + " units.");
var text = parts.join(" ");
var start = process.hrtime.bigint();
var result = global.U3VE.Understanding.run(text);
var ms = Number(process.hrtime.bigint() - start) / 1e6;
var out = { ok: ms <= 3000, ms: Math.round(ms * 100) / 100, bytes: Buffer.byteLength(text),
            frontier: result && result.ladder && result.ladder.frontier };
console.log(JSON.stringify(out));
process.exit(out.ok ? 0 : 1);
