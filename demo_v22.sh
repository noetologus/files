#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
OUT="${1:-demo_v22.json}"
node tools/v22-archetype-synth.js --archetype A60 --node G45G_FR_solar --out "$OUT"
node - "$OUT" <<'NODE'
var fs = require("fs");
var r = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
console.log("DEMO V22");
console.log("  archetype: " + r.archetype.id + " (" + r.archetype.nodes + " nodes)");
console.log("  node:      " + r.node);
console.log("  binding:   " + r.binding.dataset + " axis=" + r.binding.axis + " op=" + r.binding.op);
console.log("  series:    " + r.series.length + " · equations: " + r.equations.length);
console.log("  units:     " + r.unit_provenance.series_units.join(",") + " (unknown=" + r.unit_provenance.unknown_units + ")");
console.log("  identity:  " + r.deriver.identities[0].relation.slice(0, 80) + "…");
console.log("  CV sample: " + r.series[0].code + " = " + r.series[0].cv);
console.log("  output:    " + process.argv[2]);
NODE
