#!/usr/bin/env node
/* Deterministic audit of the shipped Atlas slice against the Reality Record
   dimensions. It records emptiness, never fills it with a default. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
global.window = global;
[
  "assets/domain/canonical-json.js", "assets/domain/fnv1a.js",
  "assets/irmi/contracts.js", "assets/irmi/units.js", "assets/irmi/reality.js"
].forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }));

const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "data/atlas/problem-slice.json"), "utf8"));
const R = global.U3VE.IRMI.reality;
const nodes = Array.isArray(raw.nodes) ? raw.nodes : [];
const records = nodes.map((n) => R.fromAtlasNode(n));
const audit = R.auditAtlas(records);
const layers = {};
records.forEach((rec) => {
  const layer = rec.atlas && rec.atlas.layer || "unknown";
  const row = layers[layer] = layers[layer] || { layer: layer, nodes: 0, mean: {} };
  row.nodes += 1;
  const levels = R.dimLevels(rec);
  R.DIMS.forEach((d) => { row.mean[d] = (row.mean[d] || 0) + levels[d]; });
});
Object.keys(layers).forEach((k) => {
  const row = layers[k];
  R.DIMS.forEach((d) => { row.mean[d] = row.nodes ? +(row.mean[d] / row.nodes).toFixed(4) : 0; });
});
const out = {
  schema: "irmi.atlas-audit/0.2",
  at: "2027-01-02T00:00:00Z",
  source: raw.source || "data/atlas/problem-slice.json",
  counts: { nodes: nodes.length, links: raw.links ? raw.links.length : 0 },
  dims: audit,
  layers: Object.keys(layers).sort().map((k) => layers[k]),
  note: "a zero dimension is missing evidence, not a measured zero; no default is substituted"
};
fs.mkdirSync(path.join(ROOT, "out/irmi"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "data/irmi/atlas-audit.json"), JSON.stringify(out, null, 2) + "\n");
fs.writeFileSync(path.join(ROOT, "out/irmi/atlas-audit.json"), JSON.stringify(out, null, 2) + "\n");
console.log("IRMI atlas audit: nodes=" + nodes.length + " · dims=" + JSON.stringify(audit));
