#!/usr/bin/env node
/* v31 §8 ARCH-06: the journal is the only source of truth.
   Views may read the materialized IR; only the journal may write it. This gate
   parses the view modules and refuses direct IR mutation or a store write that
   bypasses appendOp. */
"use strict";

const fs = require("fs");
const path = require("path");
const acorn = require("./lib/acorn");
const ROOT = path.resolve(__dirname, "..");
const VIEWS = ["assets/shell.js", "assets/nexus-embed.js", "assets/quality.js", "assets/xray.js", "assets/reactive.js"];
const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || "" });

function walk(node, visit) {
  if (!node || typeof node.type !== "string") return;
  visit(node);
  Object.keys(node).forEach((key) => {
    if (key === "start" || key === "end" || key === "loc") return;
    const value = node[key];
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit));
    else if (value && typeof value.type === "string") walk(value, visit);
  });
}

const MUTATORS = /^(push|pop|shift|unshift|splice|sort|reverse|fill|copyWithin)$/;
const IR_PATH = /(^|\.)(ir|materialized)(\.|$)/;

VIEWS.forEach((rel) => {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) { check(`present-${rel}`, false, "missing"); return; }
  const text = fs.readFileSync(full, "utf8");
  const ast = acorn.parse(text, { ecmaVersion: 2022, sourceType: "script" });
  const problems = [];
  walk(ast, (node) => {
    if (node.type === "AssignmentExpression" && IR_PATH.test(text.slice(node.left.start, node.left.end))) {
      problems.push(`assign ${text.slice(node.left.start, node.left.end)}`);
    }
    if (node.type === "CallExpression" && node.callee.type === "MemberExpression") {
      const prop = (node.callee.property && node.callee.property.name) || "";
      const obj = text.slice(node.callee.object.start, node.callee.object.end);
      if (MUTATORS.test(prop) && IR_PATH.test(obj)) problems.push(`${obj}.${prop}()`);
    }
  });
  check(`no-direct-ir-mutation-${path.basename(rel)}`, problems.length === 0, problems.slice(0, 3).join(", "));
});

const shell = fs.readFileSync(path.join(ROOT, "assets/shell.js"), "utf8");
check("edits-go-through-appendOp", /appendOp\(/.test(shell));
// Project-level operations (new project, import, cherry-pick, aggregate compile)
// legitimately replace the project; a content edit must never do that.
const applyBody = (shell.match(/function apply\(op\)[\s\S]*?\n    \}/) || [""])[0];
check("apply-uses-appendOp-only", /appendOp\(/.test(applyBody) && !/putProject/.test(applyBody));

const journal = fs.readFileSync(path.join(ROOT, "assets/journal.js"), "utf8");
check("journal-owns-applyOp", /function applyOp\(/.test(journal));
check("presentation-not-in-statehash", /presentation: presentation/.test(journal) && /stateHash\(\{ ir: mat\.ir, interface: mat\.interface, pins: mat\.pins \}\)/.test(journal));

let failed = 0;
checks.forEach((c) => { if (!c.ok) failed++; console.log(`${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? " :: " + c.detail : ""}`); });
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) { console.log("SSOT CHECK FAILED"); process.exitCode = 1; } else console.log("SSOT CHECK PASSED · journal is the only writer");
