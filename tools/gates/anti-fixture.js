#!/usr/bin/env node
/* G-31 anti-fixture: production assets may not know the evaluation corpus.
   The gate parses every production JS file with Acorn and refuses fixture
   identifiers, exact acceptance values, and runtime reads of tests/ or eval/. */
"use strict";
var fs = require("fs");
var path = require("path");
var acorn = require("acorn");
var assert = require("assert");
var ROOT = path.resolve(__dirname, "..", "..");
var ASSETS = path.join(ROOT, "assets");
var violations = [];
var files = 0;

function walk(dir) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (ent) {
    var p = path.join(dir, ent.name);
    if (ent.isDirectory()) { if (ent.name !== "node_modules") walk(p); return; }
    if (ent.isFile() && p.endsWith(".js")) inspect(p);
  });
}
function rel(p) { return path.relative(ROOT, p).replace(/\\/g, "/"); }
function report(file, node, code, detail) {
  violations.push({ file: rel(file), line: node && node.loc ? node.loc.start.line : 0, code: code, detail: detail });
}
function inspect(file) {
  files++;
  var src = fs.readFileSync(file, "utf8");
  var ast;
  try { ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "script", locations: true, allowHashBang: true }); }
  catch (e) { report(file, e, "E-PARSE", e.message); return; }
  (function visit(node) {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "Identifier" && /^F0[1-8]$/.test(node.name)) report(file, node, "E-FIXTURE-ID", node.name);
    if (node.type === "Literal" && typeof node.value === "string") {
      var v = node.value;
      if (/\bF0[1-8]\b/.test(v)) report(file, node, "E-FIXTURE-ID", v.slice(0, 80));
      if (/(^|\s)x\s*=\s*120\b/.test(v) || /(^|\s)y\s*=\s*80\b/.test(v) || /(^|\s)t\s*=\s*2\b/.test(v)) {
        report(file, node, "E-ACCEPTANCE-VALUE", v.slice(0, 80));
      }
      if (/(^|\/)(tests?|eval|test_fixtures?)(\/|$)/.test(v)) {
        report(file, node, "E-FIXTURE-READ", v.slice(0, 80));
      }
    }
    if (node.type === "CallExpression" && node.callee && (node.callee.name === "fetch" || node.callee.name === "require")) {
      var arg = node.arguments && node.arguments[0];
      if (arg && arg.type === "Literal" && typeof arg.value === "string" && /(^|\/)(fixtures?|eval|tests?)(\/|$)/.test(arg.value)) {
        report(file, node, "E-FIXTURE-CALL", arg.value);
      }
    }
    Object.keys(node).forEach(function (k) {
      var v = node[k];
      if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v === "object" && typeof v.type === "string") visit(v);
    });
  })(ast);
}
walk(ASSETS);
assert.ok(files > 100, "the production tree must be parsed");
var summary = { gate: "anti-fixture", files: files, violations: violations.length, details: violations.slice(0, 20) };
console.log(JSON.stringify(summary, null, 2));
if (violations.length) process.exit(1);
