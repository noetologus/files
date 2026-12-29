#!/usr/bin/env node
/* CODE-05: a function over 15 decision points or 80 lines is a review item.
   WARN by default; --strict turns it into a failure for a release run. */
"use strict";
const fs = require("fs");
const path = require("path");
const acorn = require("./lib/acorn");
const ROOT = path.resolve(__dirname, "..");
const strict = process.argv.includes("--strict");
const ratchet = process.argv.includes("--ratchet");
const MAX_COMPLEX = 15, MAX_LINES = 80;
/* Third-party code is not ours to refactor: a minified bundle scores thousands
   and would drown every owned offender in the report. */
const VENDOR = [/[\\/]assets[\\/]vendor[\\/]/, /[\\/]assets[\\/]engines[\\/]highs[\\/]/, /\.min\.js$/];
const isVendor = (file) => VENDOR.some((re) => re.test(file));
const warnings = [];
const entries = [];
function walk(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out); else if (ent.isFile() && ent.name.endsWith(".js")) out.push(p);
  }
  return out;
}
/* McCabe cyclomatic complexity of ONE function: decision points in its own
   body. A nested function is a separate function with its own number — counting
   its branches in the parent made every file-spanning IIFE a "function" of
   complexity 1682 (assets/synth/problem.js: 4110 lines) and hid the real
   offenders behind a wrapper that has no logic of its own (own complexity 2). */
function complexity(fn) {
  let n = 1;
  (function visit(node, isRoot) {
    if (!node || typeof node !== "object") return;
    if (!isRoot && (node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression")) return;
    if (["IfStatement", "ForStatement", "ForInStatement", "ForOfStatement", "WhileStatement", "DoWhileStatement", "CatchClause", "ConditionalExpression", "LogicalExpression"].indexOf(node.type) >= 0) n++;
    if (node.type === "SwitchCase" && node.test) n++;
    for (const k of Object.keys(node)) { if (k === "loc" || k === "range") continue; const v = node[k]; if (Array.isArray(v)) v.forEach((x) => visit(x, false)); else visit(v, false); }
  })(fn.body, true);
  return n;
}
/* Lines a function owns: its span minus the spans of nested functions. A
   wrapper whose body is a list of inner functions is not a 4000-line function. */
function ownLines(fn) {
  if (!fn.loc) return 0;
  const nested = [];
  (function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node !== fn && (node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression")) {
      if (node.loc) nested.push([node.loc.start.line, node.loc.end.line]);
      return;
    }
    for (const k of Object.keys(node)) { if (k === "loc" || k === "range") continue; const v = node[k]; if (Array.isArray(v)) v.forEach(visit); else visit(v); }
  })(fn.body);
  let covered = 0;
  for (const [a, b] of nested) covered += Math.max(0, b - a + 1);
  return Math.max(0, (fn.loc.end.line - fn.loc.start.line + 1) - covered);
}
let vendorSkipped = 0;
walk(path.join(ROOT, "assets"), []).forEach((file) => {
  if (isVendor(file)) { vendorSkipped += 1; return; }
  let ast;
  try { ast = acorn.parse(fs.readFileSync(file, "utf8"), { ecmaVersion: 2022, sourceType: "module", allowHashBang: true, locations: true }); }
  catch (e) { return; }
  (function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression") {
      const c = complexity(node);
      const lines = ownLines(node);
      if (c > MAX_COMPLEX || lines > MAX_LINES) {
        const name = node.id && node.id.name || "(anonymous)";
        const entry = { file: path.relative(ROOT, file), line: node.loc ? node.loc.start.line : 0,
                        name, complexity: c, lines };
        warnings.push(`${entry.file}:${entry.line} ${name} complexity ${c}, ${lines} lines`);
        entries.push(entry);
      }
    }
    for (const k of Object.keys(node)) { if (k === "loc" || k === "range") continue; const v = node[k]; if (Array.isArray(v)) v.forEach(visit); else visit(v); }
  })(ast);
});
warnings.slice(0, 40).forEach((w) => console.log("[WARN] CODE-05 " + w));

/* The report is the artefact: without it the count is a number in a log that
   nobody can compare to the previous release. */
const reportFile = path.join(ROOT, "artifacts", "complexity-report.json");
const baselineFile = path.join(ROOT, "artifacts", "complexity-baseline.json");
const top = entries.slice().sort((a, b) => b.complexity - a.complexity || b.lines - a.lines).slice(0, 25);
fs.mkdirSync(path.dirname(reportFile), { recursive: true });
fs.writeFileSync(reportFile, JSON.stringify({ schema: "u3ve.complexity/1.1", maxComplexity: MAX_COMPLEX,
  maxLines: MAX_LINES, count: warnings.length, vendorSkipped, top }, null, 2) + "\n");

if (ratchet) {
  let baseline = null;
  try { baseline = JSON.parse(fs.readFileSync(baselineFile, "utf8")); } catch (e) { baseline = null; }
  if (!baseline) {
    let commit = "";
    try { commit = require("child_process").execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim(); } catch (e) { commit = ""; }
    fs.writeFileSync(baselineFile, JSON.stringify({ schema: "u3ve.complexity-baseline/1.1", commit,
      count: warnings.length, functions: entries.map((e) => e.file + ":" + e.name) }, null, 2) + "\n");
    console.log(`COMPLEXITY RATCHET · baseline written · ${warnings.length} warning(s)`);
    process.exit(0);
  }
  const known = new Set(baseline.functions || []);
  const added = entries.filter((e) => !known.has(e.file + ":" + e.name));
  if (warnings.length > baseline.count) {
    console.log(`[FAIL] CODE-05 ratchet: ${warnings.length} warning(s) > baseline ${baseline.count}`);
  }
  if (added.length) {
    added.slice(0, 10).forEach((e) => console.log(`[FAIL] CODE-05 new: ${e.file}:${e.line} ${e.name} complexity ${e.complexity}, ${e.lines} lines`));
  }
  if (warnings.length > baseline.count || added.length) process.exit(1);
  console.log(`COMPLEXITY RATCHET PASSED · ${warnings.length} warning(s), baseline ${baseline.count}`);
  process.exit(0);
}

console.log(`COMPLEXITY ${strict ? "CHECK" : "REPORT"} · ${warnings.length} warning(s) · artifacts/complexity-report.json`);
if (strict && warnings.length) process.exit(1);
