#!/usr/bin/env node
/* G-31 anti-fixture v3: scope comes from assets-manifest.json, JS is parsed
   with Acorn, Python is parsed with ast by anti-fixture.py.  Domain lexemes
   are forbidden in extraction/law modules; the only exemptions are the
   declared constant blocks in forbidden.json. */
"use strict";
var fs = require("fs");
var path = require("path");
var acorn = require("acorn");
var ROOT = path.resolve(__dirname, "..", "..");
var CFG = JSON.parse(fs.readFileSync(path.join(__dirname, "forbidden.json"), "utf8"));
var manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "assets-manifest.json"), "utf8"));
var modules = (manifest.modules || []).map(function (m) { return m.path; });
var extra = (manifest.loaded_by_any_page || []);
var scope = Array.from(new Set(modules.concat(extra))).filter(function (p) {
  return p && p.startsWith("assets/") && p.endsWith(".js") && fs.existsSync(path.join(ROOT, p));
});
(function walkTools(dir) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (ent) {
    var p = path.join(dir, ent.name);
    if (ent.isDirectory()) { if (ent.name !== "node_modules") walkTools(p); return; }
    if (ent.isFile() && p.endsWith(".js")) scope.push(rel(p));
  });
})(path.join(ROOT, "tools"));
var violations = [], files = 0;
function rel(p) { return path.relative(ROOT, p).replace(/\\/g, "/"); }
function inData(p) { return (CFG.data_allowlist || []).some(function (x) { return p.indexOf(x) === 0; }); }
function whitelisted(p, line) {
  var ranges = (CFG.js_whitelist || {})[p] || [];
  return ranges.some(function (r) { return line >= r[0] && line <= r[1]; });
}
function report(file, node, code, detail) {
  violations.push({ file: rel(file), line: node && node.loc ? node.loc.start.line : 0, code: code, detail: detail });
}
function inspect(file) {
  files++;
  var p = rel(file), src = fs.readFileSync(file, "utf8"), ast;
  try { ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "script", locations: true, allowHashBang: true }); }
  catch (e) { report(file, e, "E-PARSE", e.message); return; }
  var fixtureRe = new RegExp(CFG.fixture_id, "u");
  var acceptance = (CFG.acceptance || []).map(function (x) { return new RegExp(x, "u"); });
  var readRe = new RegExp(CFG.reads, "u");
  var tooling = p.indexOf("tools/") === 0;
  (function visit(node) {
    if (!node || typeof node.type !== "string") return;
    if (!tooling && node.type === "Identifier" && fixtureRe.test(node.name)) report(file, node, "E-FIXTURE-ID", node.name);
    if (node.type === "Literal" && typeof node.value === "string") {
      var v = node.value, line = node.loc ? node.loc.start.line : 0;
      if (!tooling && fixtureRe.test(v)) report(file, node, "E-FIXTURE-ID", v.slice(0, 80));
      if (!tooling && acceptance.some(function (re) { return re.test(v); })) report(file, node, "E-ACCEPTANCE-VALUE", v.slice(0, 80));
      if (!tooling && readRe.test(v)) report(file, node, "E-FIXTURE-READ", v.slice(0, 80));
      if (!inData(p) && !whitelisted(p, line)) {
        (CFG.lexemes || []).forEach(function (lex) {
          if (v.toLowerCase().indexOf(lex) >= 0) report(file, node, "E-DOMAIN-LEXEME", lex + " in " + v.slice(0, 60));
        });
      }
    }
    if (node.type === "CallExpression" && node.callee && (node.callee.name === "fetch" || node.callee.name === "require")) {
      var arg = node.arguments && node.arguments[0];
      if (!tooling && arg && arg.type === "Literal" && typeof arg.value === "string" && readRe.test(arg.value)) report(file, node, "E-FIXTURE-CALL", arg.value);
    }
    Object.keys(node).forEach(function (k) {
      var v = node[k];
      if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v === "object" && typeof v.type === "string") visit(v);
    });
  })(ast);
}
scope.forEach(function (p) { inspect(path.join(ROOT, p)); });
var summary = { gate: "anti-fixture", scope: "manifest", files: files, violations: violations.length, details: violations.slice(0, 20) };
console.log(JSON.stringify(summary, null, 2));
if (violations.length) process.exit(1);
