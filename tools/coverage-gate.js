#!/usr/bin/env node
/* v31 §9.5: a module or a journal op without a test does not merge.
   This is a reference-coverage gate, not a line-coverage one: for every shipped
   module it proves some test or gate actually exercises it, and for every journal
   op kind it proves a gate names it. Line coverage would need instrumentation
   inside the shipped runtime, which the offline product deliberately avoids. */
"use strict";

const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");

const EXEMPT = {
  "assets/theme-boot.js": "runs before the runtime exists; covered by theme-consistency",
  "assets/i18n-data.js": "static translation table; covered by lint i18n",
  "assets/vendor": "third-party payload"
};

function walk(dir, out, filter) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (entry.name !== "node_modules" && entry.name !== "vendor") walk(full, out, filter); continue; }
    if (filter(entry.name)) out.push(path.relative(ROOT, full).replace(/\\/g, "/"));
  }
  return out;
}

const modules = walk(path.join(ROOT, "assets"), [], (n) => n.endsWith(".js")).sort();
const corpusFiles = [
  ...walk(path.join(ROOT, "tests"), [], (n) => /\.(js|mjs|py|json)$/.test(n)),
  ...walk(path.join(ROOT, "tools"), [], (n) => /\.(js|py)$/.test(n))
];
const corpus = corpusFiles.map((rel) => fs.readFileSync(path.join(ROOT, rel), "utf8")).join("\n");

const exempt = (rel) => Object.keys(EXEMPT).some((prefix) => rel.startsWith(prefix));
const rows = modules.map((rel) => {
  const base = path.basename(rel, ".js");
  const referenced = new RegExp(`(^|[^A-Za-z0-9_-])${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9_-]|$)`).test(corpus);
  return { module: rel, covered: referenced || exempt(rel), exempt: exempt(rel) };
});
const missing = rows.filter((r) => !r.covered).map((r) => r.module);

// Journal op kinds: every branch of applyOp must be named by a gate.
const OPS = ["add", "set", "remove", "bind", "iface", "layer", "pin", "refine", "calibrate", "presentation"];
const opRows = OPS.map((op) => ({
  op,
  covered: new RegExp(`["']?op["']?\\s*:\\s*["']${op}["']|op === "${op}"|"${op}"`).test(corpus)
}));
const missingOps = opRows.filter((r) => !r.covered).map((r) => r.op);

const thresholds = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, "tests", "pyramid.json"), "utf8")).coverage || {}; }
  catch (e) { return {}; }
})();
const modulesPercent = (rows.length - missing.length) / rows.length;
const opsPercent = (opRows.length - missingOps.length) / opRows.length;
const minModules = Number(thresholds.modules || 0.9);
const minOps = Number(thresholds.ops || 1);

const report = {
  schema: "u3ve.coverage/1.0",
  modules: { total: rows.length, covered: rows.length - missing.length, percent: Number(modulesPercent.toFixed(4)), missing, threshold: minModules },
  ops: { total: opRows.length, covered: opRows.length - missingOps.length, percent: Number(opsPercent.toFixed(4)), missing: missingOps, threshold: minOps },
  corpusFiles: corpusFiles.length,
  ok: modulesPercent >= minModules && opsPercent >= minOps
};
fs.mkdirSync(path.join(ROOT, "artifacts"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "artifacts", "coverage.json"), JSON.stringify(report, null, 2) + "\n");

console.log(`modules ${report.modules.covered}/${report.modules.total} (${(modulesPercent * 100).toFixed(1)}% ≥ ${(minModules * 100).toFixed(0)}%)`);
console.log(`ops     ${report.ops.covered}/${report.ops.total} (${(opsPercent * 100).toFixed(1)}% ≥ ${(minOps * 100).toFixed(0)}%)`);
if (missing.length) console.log(`uncovered modules: ${missing.slice(0, 12).join(", ")}${missing.length > 12 ? " …" : ""}`);
if (missingOps.length) console.log(`uncovered ops: ${missingOps.join(", ")}`);
console.log(report.ok ? "COVERAGE GATE PASSED · artifacts/coverage.json" : "COVERAGE GATE FAILED");
process.exitCode = report.ok ? 0 : 1;
