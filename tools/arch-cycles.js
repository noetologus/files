#!/usr/bin/env node
/* ARCH-02: no internal import cycle. The graph is the same relative-edge set
   the browser loader uses; a cycle is reported with its path. */
"use strict";
const fs = require("fs");
const path = require("path");
const acorn = require("./lib/acorn");
const ROOT = path.resolve(__dirname, "..");
const graph = new Map();
function walk(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out); else if (ent.isFile() && ent.name.endsWith(".js")) out.push(p);
  }
  return out;
}
function refs(file) {
  const src = fs.readFileSync(file, "utf8");
  let ast;
  try { ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: "module", allowHashBang: true }); }
  catch (e) { return []; }
  const out = [];
  (function visit(n) {
    if (!n || typeof n !== "object") return;
    if (n.type === "ImportDeclaration" && n.source) out.push(n.source.value);
    if (n.type === "CallExpression" && n.callee && n.callee.name === "require" && n.arguments[0] && n.arguments[0].value) out.push(n.arguments[0].value);
    if (n.type === "CallExpression" && n.callee && n.callee.name === "importScripts") n.arguments.forEach((a) => { if (a.value) out.push(a.value); });
    for (const k of Object.keys(n)) { if (k === "loc" || k === "range") continue; const v = n[k]; if (Array.isArray(v)) v.forEach(visit); else visit(v); }
  })(ast);
  return out;
}
walk(path.join(ROOT, "assets"), []).forEach((file) => {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  const set = new Set();
  refs(file).forEach((r) => {
    if (!r.startsWith(".") && !r.startsWith("assets/")) return;
    const target = r.startsWith("assets/") ? path.resolve(ROOT, r) : path.resolve(path.dirname(file), r.split("?")[0]);
    const targetRel = path.relative(ROOT, target).replace(/\\/g, "/");
    if (fs.existsSync(target)) set.add(targetRel);
  });
  graph.set(rel, set);
});
const state = new Map(), stack = [], problems = [];
function dfs(node) {
  state.set(node, 1); stack.push(node);
  for (const next of graph.get(node) || []) {
    if (!graph.has(next)) continue;
    if (state.get(next) === 1) problems.push(stack.slice(stack.indexOf(next)).concat(next).join(" -> "));
    else if (!state.get(next)) dfs(next);
  }
  stack.pop(); state.set(node, 2);
}
for (const node of graph.keys()) if (!state.get(node)) dfs(node);
if (problems.length) {
  problems.forEach((p) => console.log("[FAIL] ARCH-02 cycle: " + p));
  console.log(`ARCH CYCLES FAILED · ${problems.length} cycle(s)`);
  process.exit(1);
}
console.log(`ARCH CYCLES PASSED · ${graph.size} modules, 0 cycle(s)`);
