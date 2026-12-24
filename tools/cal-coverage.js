#!/usr/bin/env node
/* v32 §12 MOD-07: every CAL gate has a test and a fixture, the concept registry
   is versioned, and the JSON mirror cannot drift from the JS registry. */
"use strict";

const fs = require("fs");
const path = require("path");
const H = require("./lib/workbench");
const U = H.load();
const ROOT = path.resolve(__dirname, "..");
const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || "" });

const concepts = JSON.parse(fs.readFileSync(path.join(ROOT, "assets", "data", "concepts.json"), "utf8"));
check("json-mirror-parity", JSON.stringify(concepts) === JSON.stringify(U.CONCEPTS), "concepts.json must equal U.CONCEPTS");
check("registry-schema", concepts.schema === "u3ve.concepts/1.0" && /^\d+\.\d+\.\d+$/.test(concepts.version), concepts.schema + " " + concepts.version);
check("registry-small", concepts.concepts.length <= 40, String(concepts.concepts.length));

const tests = fs.readdirSync(path.join(ROOT, "tests")).filter((f) => /\.(mjs|js)$/.test(f))
  .map((f) => fs.readFileSync(path.join(ROOT, "tests", f), "utf8")).join("\n");
U.Semantic.GATES.forEach((code) => {
  check(`gate-tested-${code}`, tests.includes(code));
  check(`gate-emitted-${code}`, fs.readFileSync(path.join(ROOT, "assets", "semantic.js"), "utf8").includes(`"${code}"`));
});

const presets = U.NexusPresets.list().map((p) => p.id);
let aligned = 0;
presets.forEach((id) => {
  const res = U.Semantic.align([{ alias: "p", model: U.NexusPresets.get(id) }]);
  if (res.unmapped === 0 && res.rows.length > 0) aligned++;
});
check("fixtures-aligned", aligned === presets.length, `${aligned}/${presets.length} presets align cleanly`);

const types = U.NexusOntology.types;
const unmapped = [];
Object.keys(types).forEach((type) => types[type].ports.forEach((p) => {
  if (!U.Semantic.conceptOf(type, p.id, p).id) unmapped.push(`${type}.${p.id}`);
}));
check("all-ports-mapped", unmapped.length === 0, unmapped.join(","));

let failed = 0;
checks.forEach((c) => { if (!c.ok) failed++; console.log(`${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? " :: " + c.detail : ""}`); });
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) { console.log("CAL COVERAGE FAILED"); process.exitCode = 1; } else console.log("CAL COVERAGE PASSED · every CAL gate is tested and fixtured");
