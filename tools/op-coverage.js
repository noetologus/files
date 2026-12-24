#!/usr/bin/env node
/* v31 §8 MOD-05: every journal op kind has a UI path and a test.
   A kind with no producer is dead weight; a kind with no test is a promise
   nobody verifies. Both are blocking. */
"use strict";

const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || "" });

const journal = read("assets/journal.js");
const opsLine = (journal.match(/var OPS = \{([^}]+)\}/) || [])[1] || "";
const kinds = [...opsLine.matchAll(/([a-z]+): 1/g)].map((m) => m[1]);
check("ops-declared", kinds.length >= 9, kinds.join(","));

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(js|mjs|py)$/.test(entry.name)) out.push(full);
  }
  return out;
}
const ui = walk(path.join(ROOT, "assets"), []).map((f) => fs.readFileSync(f, "utf8")).join("\n");
const tests = walk(path.join(ROOT, "tests"), []).concat(walk(path.join(ROOT, "tools"), []).filter((f) => /-check\.js$/.test(f)))
  .map((f) => fs.readFileSync(f, "utf8")).join("\n");
kinds.forEach((op) => {
  const uiHit = new RegExp(`op: "${op}"|op === "${op}"`).test(ui);
  const testHit = new RegExp(`op: "${op}"|op === "${op}"`).test(tests);
  check(`ui-${op}`, uiHit);
  check(`test-${op}`, testHit);
});

let failed = 0;
checks.forEach((c) => { if (!c.ok) failed++; console.log(`${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? " :: " + c.detail : ""}`); });
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) { console.log("OP COVERAGE FAILED"); process.exitCode = 1; } else console.log("OP COVERAGE PASSED · every op kind has UI and test");
