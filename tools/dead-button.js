#!/usr/bin/env node
/* v32 §12 UI-06 (AST half): every data-action a view declares must have a
   handler branch. The browser half — click every control and require an effect —
   is tools/dead-node-crawl.py. */
"use strict";

const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const files = ["assets/shell.js", "assets/nexus-embed.js", "assets/quality.js"];
const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || "" });

const declared = new Set();
files.forEach((rel) => {
  const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
  for (const m of text.matchAll(/data-action",\s*"([a-z0-9-]+)"/g)) declared.add(m[1]);
  for (const m of text.matchAll(/data-action="([a-z0-9-]+)"/g)) declared.add(m[1]);
});
const html = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"))
  .map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n");
for (const m of html.matchAll(/data-action="([a-z0-9-]+)"/g)) declared.add(m[1]);

const shell = fs.readFileSync(path.join(ROOT, "assets", "shell.js"), "utf8");
const handled = new Set();
for (const m of shell.matchAll(/action === "([a-z0-9-]+)"/g)) handled.add(m[1]);
for (const m of shell.matchAll(/action === '([a-z0-9-]+)'/g)) handled.add(m[1]);
// change-driven controls (checkboxes, file inputs) are handled in onChange/onImport
for (const m of shell.matchAll(/getAttribute\("data-action"\) === "([a-z0-9-]+)"/g)) handled.add(m[1]);

const EXEMPT = {
  import: "file input handled by onImport",
  "file-input": "hidden input adapter"
};
const dead = [...declared].filter((a) => !handled.has(a) && !EXEMPT[a]);
check("actions-declared", declared.size > 10, `${declared.size} actions`);
check("no-dead-actions", dead.length === 0, dead.join(","));
check("no-inline-onclick", !/\sonclick=/.test(html), "inline handlers would bypass the delegation");

let failed = 0;
checks.forEach((c) => { if (!c.ok) failed++; console.log(`${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? " :: " + c.detail : ""}`); });
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) { console.log("DEAD BUTTON FAILED"); process.exitCode = 1; } else console.log("DEAD BUTTON PASSED · every declared action has a handler");
