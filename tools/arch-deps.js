#!/usr/bin/env node
/* ARCH-01: dependencies point inward, and the domain layer stays pure.
   The browser build has few import statements, so this gate also reads the
   classic require()/importScripts() forms and checks the domain for browser
   APIs. A violation names the file, line and the forbidden dependency. */
"use strict";
const fs = require("fs");
const path = require("path");
const acorn = require("./lib/acorn");
const ROOT = path.resolve(__dirname, "..");
const problems = [];
const edges = [];

function walk(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (ent.isFile() && ent.name.endsWith(".js")) out.push(p);
  }
  return out;
}
function refsOf(file) {
  const src = fs.readFileSync(file, "utf8");
  let ast;
  try { ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: "module", allowHashBang: true }); }
  catch (e) { problems.push(`${path.relative(ROOT, file)}: cannot parse (${e.message})`); return []; }
  const refs = [];
  (function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "ImportDeclaration" && node.source) refs.push(node.source.value);
    if (node.type === "CallExpression" && node.callee && node.callee.name === "require" && node.arguments[0] && node.arguments[0].value) refs.push(node.arguments[0].value);
    if (node.type === "CallExpression" && node.callee && node.callee.name === "importScripts") node.arguments.forEach((a) => { if (a.value) refs.push(a.value); });
    for (const k of Object.keys(node)) {
      if (k === "loc" || k === "range") continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(visit); else visit(v);
    }
  })(ast);
  return refs;
}
function layerOf(rel) {
  const m = /^assets\/(domain|application|adapters|ui)\//.exec(rel);
  return m ? m[1] : "other";
}
const files = walk(path.join(ROOT, "assets"), []);
files.forEach((file) => {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  const refs = refsOf(file);
  refs.forEach((ref) => {
    if (!ref.startsWith(".") && !ref.startsWith("assets/")) return;
    const target = ref.startsWith("assets/") ? path.resolve(ROOT, ref) : path.resolve(path.dirname(file), ref.split("?")[0]);
    const targetRel = path.relative(ROOT, target).replace(/\\/g, "/");
    edges.push([rel, targetRel]);
    const from = layerOf(rel), to = layerOf(targetRel);
    if (from === "domain" && (to === "application" || to === "adapters" || to === "ui")) {
      problems.push(`${rel}: domain imports outward to ${targetRel}`);
    }
    if (from === "application" && (to === "adapters" || to === "ui")) {
      problems.push(`${rel}: application imports outward to ${targetRel}`);
    }
  });
  if (rel.startsWith("assets/domain/")) {
    const src = fs.readFileSync(file, "utf8");
    let ast;
    try { ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: "module", allowHashBang: true }); }
    catch (e) { ast = null; }
    const hits = new Set();
    (function visit(node) {
      if (!node || typeof node !== "object") return;
      if (node.type === "Identifier" && ["document", "localStorage", "sessionStorage"].indexOf(node.name) >= 0) hits.add(node.name);
      if (node.type === "CallExpression" && node.callee && node.callee.name === "fetch") hits.add("fetch");
      if (node.type === "MemberExpression" && node.object && node.object.name === "Date" && node.property && node.property.name === "now") hits.add("clock");
      if (node.type === "MemberExpression" && node.object && node.object.name === "Math" && node.property && node.property.name === "random") hits.add("random");
      for (const k of Object.keys(node)) { if (k === "loc" || k === "range") continue; const v = node[k]; if (Array.isArray(v)) v.forEach(visit); else visit(v); }
    })(ast);
    hits.forEach((name) => problems.push(`${rel}: domain uses ${name}`));
  }
});
if (problems.length) {
  problems.slice(0, 30).forEach((p) => console.log("[FAIL] ARCH-01 " + p));
  console.log(`ARCH DEPS FAILED · ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`ARCH DEPS PASSED · ${files.length} modules, ${edges.length} internal edge(s)`);
