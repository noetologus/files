#!/usr/bin/env node
/* L0–L5 runner: one report, one exit code. Existing specialised gates remain
   in tools/gates.sh; this runner adds the architectural rules and writes the
   machine-readable evidence a release review needs. */
"use strict";
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "artifacts", "lint-report.json");
const checks = [
  ["ARCH-01", "arch-deps.js", true],
  ["ARCH-02", "arch-cycles.js", true],
  ["CODE-04", "secret-scan.js", true],
  ["CODE-05", "complexity.js", false],
  ["MOD-04", "loc-budget.js", true],
  ["SEC-HTML", "security-check.js", true],
  ["UI-03", "ui-binding-check.js", true]
];
const rows = [];
let failed = 0;
checks.forEach(([id, file, block]) => {
  const script = path.join(ROOT, "tools", file);
  if (!fs.existsSync(script)) {
    rows.push({ id, file, rc: 0, status: "SKIP", detail: "missing" });
    return;
  }
  const started = Date.now();
  const res = spawnSync(process.execPath, [script], { cwd: ROOT, encoding: "utf8" });
  const detail = ((res.stdout || "") + (res.stderr || "")).trim().split(/\r?\n/).slice(-1)[0] || "";
  const rc = res.status == null ? 1 : res.status;
  const status = rc === 0 ? "PASS" : (block ? "FAIL" : "WARN");
  if (status === "FAIL") failed++;
  rows.push({ id, file, rc, status, detail, durationMs: Date.now() - started });
  console.log(`[${status}] ${id} · ${detail}`);
});
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ schema: "u3ve.lint/1.0", at: new Date().toISOString(), checks: rows, failed }, null, 1));
console.log(`LINT REPORT · ${rows.length} checks, ${failed} blocking failure(s) · ${path.relative(ROOT, OUT)}`);
if (failed) process.exit(1);
