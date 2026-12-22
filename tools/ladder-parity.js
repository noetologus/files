#!/usr/bin/env node
/* G-38: the same fixture must produce the same ladder frontier in both contours. */
"use strict";
var fs = require("fs");
var path = require("path");
var ROOT = path.resolve(__dirname, "..");
global.window = global;
["assets/domain/canonical-json.js", "assets/domain/fnv1a.js", "assets/domain/handoff.js",
 "assets/domain/dim-algebra.js", "assets/domain/dm.js", "assets/domain/ladder.js",
 "assets/domain/qualia.js", "assets/domain/archetypes.js", "assets/domain/planner.js",
 "assets/understanding/c1_lexicon.js", "assets/understanding/c2_semgraph.js",
 "assets/understanding/c4_quant.js", "assets/understanding/c5_laws.js",
 "assets/understanding/pipeline.js"].forEach(function (f) { require(path.join(ROOT, f)); });
var fx = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/registry.json"), "utf8")).fixtures;
var out = {};
["F-01", "F-02", "F-06"].forEach(function (id) {
  var r = U3VE.Understanding.run(fx[id].text);
  out[id] = { frontier: "L" + r.ladder.frontier, index: r.ladder.index };
});
console.log(JSON.stringify(out));
