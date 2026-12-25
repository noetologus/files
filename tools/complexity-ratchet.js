#!/usr/bin/env node
/* COMPLEXITY-RATCHET / COMPLEXITY-VENDOR-LEAK · owned code may not get worse.
 *
 * Two rules, because a ratchet alone only freezes the status quo:
 *   1. owned warnings may not exceed the recorded baseline (no new offenders);
 *   2. a file touched since that baseline may not contain a function above the
 *      hard cap (15 decision points, 80 lines). Old debt is grandfathered, new
 *      debt is refused.
 * Vendor code is out of scope: complexity.js skips it, so a minified bundle can
 * never be used to justify a threshold change.
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const REPORT = path.join(ROOT, "artifacts", "complexity-report.json");
const BASELINE = path.join(ROOT, "artifacts", "complexity-baseline.json");
const MAX_COMPLEX = 15;
const MAX_LINES = 80;

function fail(lines) {
  for (const line of lines.slice(0, 20)) console.log(`[FAIL] ${line}`);
}

let out = "";
try {
  out = execFileSync("node", [path.join(ROOT, "tools", "complexity.js"), "--ratchet"], { cwd: ROOT, encoding: "utf8" });
} catch (error) {
  out = String(error.stdout || "") + String(error.stderr || "");
  const tail = out.trim().split("\n").filter((l) => l.startsWith("[FAIL]") || l.startsWith("COMPLEXITY"));
  fail(tail.length ? tail.map((l) => l.replace(/^\[FAIL\] /, "")) : ["ratchet run failed"]);
  console.log("COMPLEXITY RATCHET FAILED · owned code grew");
  process.exit(1);
}

const report = JSON.parse(fs.readFileSync(REPORT, "utf8"));
const baseline = JSON.parse(fs.readFileSync(BASELINE, "utf8"));

let changed = [];
try {
  const range = baseline.commit ? `${baseline.commit}..HEAD` : "HEAD~1..HEAD";
  changed = execFileSync("git", ["diff", "--name-only", range], { cwd: ROOT, encoding: "utf8" })
    .split("\n").map((l) => l.trim()).filter((l) => l.endsWith(".js"));
} catch {
  changed = [];
}

const changedSet = new Set(changed);
/* A file counts as touched when its text changed, not when its functions did: a
   version sweep rewrites one literal in app.js and would otherwise report a
   1923-line anonymous function as newly created debt. Debt is new when the
   offender is not in the baseline — same file, same name. */
const known = new Set(baseline.functions || []);
const fresh = (report.top || []).filter((e) => changedSet.has(e.file)
  && !known.has(`${e.file}:${e.name}`)
  && (e.complexity > MAX_COMPLEX || e.lines > MAX_LINES));

if (fresh.length) {
  fail(fresh.map((e) => `COMPLEXITY-RATCHET new debt in a touched file: ${e.file}:${e.line} ${e.name} `
    + `complexity ${e.complexity}, ${e.lines} lines`));
  console.log(`COMPLEXITY RATCHET FAILED · ${fresh.length} function(s) above the cap in changed files`);
  process.exit(1);
}

const owned = Number(report.count || 0);
const ceiling = Number(baseline.count || 0);
if (owned > ceiling) {
  fail([`COMPLEXITY-RATCHET owned warnings ${owned} > baseline ${ceiling}`]);
  console.log("COMPLEXITY RATCHET FAILED · owned code grew");
  process.exit(1);
}

console.log(`COMPLEXITY RATCHET PASSED · owned ${owned} ≤ baseline ${ceiling} `
  + `(vendor skipped ${report.vendorSkipped || 0}, changed files ${changed.length}, new debt 0)`);
