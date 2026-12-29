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

// v32.5: other page scripts delegate by data-action too (app.js, nexus/ui.js,
// composer.js). A branch that compares the attribute value to the action name
// is the handler: scan every asset script for `action|act === "name"`.
function walk(dir, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) { if (ent.name !== "vendor" && ent.name !== "engines") walk(p, out); }
    else if (ent.isFile() && ent.name.endsWith(".js")) out.push(p);
  }
  return out;
}
for (const f of walk(path.join(ROOT, "assets"), [])) {
  const src = fs.readFileSync(f, "utf8");
  for (const m of src.matchAll(/\b(?:action|act)\s*===\s*"([a-z0-9-]+)"/g)) handled.add(m[1]);
  // a dispatcher table: var table = { "name": fn, ... } — the keys are actions
  for (const block of src.matchAll(/var\s+table\s*=\s*\{([\s\S]*?)\};/g)) {
    for (const m of block[1].matchAll(/"([a-z0-9-]+)"\s*:/g)) handled.add(m[1]);
  }
}

const EXEMPT = {
  import: "file input handled by onImport",
  "file-input": "hidden input adapter",
  // v32.6: a textarea cannot have a click branch; its handler is the input event
  "synthesis-input": "textarea handled by the input event"
};
const dead = [...declared].filter((a) => !handled.has(a) && !EXEMPT[a]);
check("actions-declared", declared.size > 10, `${declared.size} actions`);
check("no-dead-actions", dead.length === 0, dead.join(","));
check("no-inline-onclick", !/\sonclick=/.test(html), "inline handlers would bypass the delegation");

let failed = 0;
checks.forEach((c) => { if (!c.ok) failed++; console.log(`${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? " :: " + c.detail : ""}`); });
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) { console.log("DEAD BUTTON FAILED"); process.exitCode = 1; } else console.log("DEAD BUTTON PASSED · every declared action has a handler");
