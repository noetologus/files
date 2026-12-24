#!/usr/bin/env node
/* CODE-05: a function over 15 decision points or 80 lines is a review item.
   WARN by default; --strict turns it into a failure for a release run. */
"use strict";
const fs = require("fs");
const path = require("path");
const acorn = require("./lib/acorn");
const ROOT = path.resolve(__dirname, "..");
const strict = process.argv.includes("--strict");
const MAX_COMPLEX = 15, MAX_LINES = 80;
const warnings = [];
function walk(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out); else if (ent.isFile() && ent.name.endsWith(".js")) out.push(p);
  }
  return out;
}
function complexity(fn) {
  let n = 1;
  (function visit(node) {
    if (!node || typeof node !== "object") return;
    if (["IfStatement", "ForStatement", "ForInStatement", "ForOfStatement", "WhileStatement", "DoWhileStatement", "CatchClause", "ConditionalExpression", "LogicalExpression"].indexOf(node.type) >= 0) n++;
    if (node.type === "SwitchCase" && node.test) n++;
    for (const k of Object.keys(node)) { if (k === "loc" || k === "range") continue; const v = node[k]; if (Array.isArray(v)) v.forEach(visit); else visit(v); }
  })(fn.body);
  return n;
}
walk(path.join(ROOT, "assets"), []).forEach((file) => {
  let ast;
  try { ast = acorn.parse(fs.readFileSync(file, "utf8"), { ecmaVersion: 2022, sourceType: "module", allowHashBang: true, locations: true }); }
  catch (e) { return; }
  (function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression") {
      const c = complexity(node);
      const lines = node.loc ? node.loc.end.line - node.loc.start.line + 1 : 0;
      if (c > MAX_COMPLEX || lines > MAX_LINES) {
        const name = node.id && node.id.name || "(anonymous)";
        warnings.push(`${path.relative(ROOT, file)}:${node.loc ? node.loc.start.line : "?"} ${name} complexity ${c}, ${lines} lines`);
      }
    }
    for (const k of Object.keys(node)) { if (k === "loc" || k === "range") continue; const v = node[k]; if (Array.isArray(v)) v.forEach(visit); else visit(v); }
  })(ast);
});
warnings.slice(0, 40).forEach((w) => console.log("[WARN] CODE-05 " + w));
console.log(`COMPLEXITY ${strict ? "CHECK" : "REPORT"} · ${warnings.length} warning(s)`);
if (strict && warnings.length) process.exit(1);
