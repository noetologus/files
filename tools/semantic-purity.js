#!/usr/bin/env node
/* v32 §12 ARCH-07: the CAL gates are pure. semantic.js must not read the DOM,
   the clock, the network or eval, and it must not reach into the structure
   analyser — the verdict is computed before structural compilation. */
"use strict";

const fs = require("fs");
const path = require("path");
const acorn = require("./lib/acorn");
const ROOT = path.resolve(__dirname, "..");
const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || "" });

const text = fs.readFileSync(path.join(ROOT, "assets", "semantic.js"), "utf8");
const ast = acorn.parse(text, { ecmaVersion: 2022, sourceType: "script" });
const forbidden = [];
const globalReads = new Set();

(function walk(node) {
  if (!node || typeof node.type !== "string") return;
  if (node.type === "Identifier") globalReads.add(node.name);
  if (node.type === "MemberExpression" && node.object.type === "Identifier") globalReads.add(node.object.name);
  if (node.type === "NewExpression" && node.callee.type === "Identifier" && node.callee.name === "Function") forbidden.push("new Function");
  Object.keys(node).forEach((key) => {
    if (["start", "end", "loc"].includes(key)) return;
    const value = node[key];
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value.type === "string") walk(value);
  });
})(ast);

["document", "window", "localStorage", "fetch", "XMLHttpRequest", "performance"].forEach((name) => {
  if (new RegExp("\\b" + name + "\\b").test(text.replace(/typeof window !== "undefined" \? window : globalThis/, ""))) forbidden.push(name);
});
check("no-dom-clock-network", forbidden.length === 0, forbidden.join(","));
check("no-eval", !/\beval\s*\(/.test(text));
check("no-random", !/Math\.random/.test(text));
check("no-now", !/\bDate\.now|new Date\(/.test(text));
check("no-structure-dependency", !/NexusStructure|NexusAssembler|NexusDAE/.test(text), "CAL decides before structural compilation");
check("pure-api", /U\.Semantic = \{/.test(text) && /function align\(/.test(text) && /function reconcile\(/.test(text));
check("registry-versioned", /version: "\d+\.\d+\.\d+"/.test(fs.readFileSync(path.join(ROOT, "assets", "data", "concepts.js"), "utf8")));

let failed = 0;
checks.forEach((c) => { if (!c.ok) failed++; console.log(`${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? " :: " + c.detail : ""}`); });
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) { console.log("SEMANTIC PURITY FAILED"); process.exitCode = 1; } else console.log("SEMANTIC PURITY PASSED · CAL gates are pure");
