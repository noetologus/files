#!/usr/bin/env node
/* LIVE-PARITY (R-1.2b): the served stand is the built tree, byte for byte.
 *
 * Three questions, all machine-checkable:
 *   1. root deploy-manifest.json == dist/deploy-manifest.json (parity root↔dist);
 *   2. every asset the manifest lists answers 200 with the recorded sha256;
 *   3. every ?v= token is the first ten hex of the file's sha256 (deploy-check).
 * The URL comes from artifacts/live-target.json — one owner, never a literal in
 * this file. deploy-check.js --live does 2 and 3 against the deploy tree; this
 * gate adds 1 and runs only when a target is declared.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const TARGET = path.join(ROOT, "artifacts", "live-target.json");

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

if (!fs.existsSync(TARGET)) {
  console.log("LIVE PARITY SKIP · no artifacts/live-target.json (no target declared)");
  process.exit(0);
}
let target;
try { target = JSON.parse(fs.readFileSync(TARGET, "utf8")); }
catch (e) { console.log("LIVE PARITY FAILED · live-target.json is unreadable: " + e.message); process.exit(1); }
const url = String(target.url || "").trim();
if (!url) { console.log("LIVE PARITY FAILED · live-target.json has no url"); process.exit(1); }

const problems = [];
const rootMan = path.join(ROOT, "deploy-manifest.json");
const distMan = path.join(ROOT, "dist", "deploy-manifest.json");
for (const [label, file] of [["root", rootMan], ["dist", distMan]]) {
  if (!fs.existsSync(file)) problems.push(label + " deploy-manifest.json is missing");
}
if (fs.existsSync(rootMan) && fs.existsSync(distMan) && sha256(rootMan) !== sha256(distMan)) {
  problems.push("root/deploy-manifest.json differs from dist/deploy-manifest.json");
}

let liveOut = "";
try {
  liveOut = execFileSync(process.execPath, [path.join(ROOT, "tools", "deploy-check.js"), "--live", url],
    { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
} catch (error) {
  const out = String(error.stdout || "") + String(error.stderr || "");
  out.split("\n").filter((l) => l.startsWith("[FAIL]")).slice(0, 12).forEach((l) => problems.push(l.replace(/^\[FAIL\]\s*/, "")));
  if (!problems.length) problems.push(out.trim().split("\n").pop() || "deploy-check --live failed");
}

if (problems.length) {
  problems.forEach((p) => console.log("[FAIL] LIVE-PARITY · " + p));
  console.log(`LIVE PARITY FAILED · ${problems.length} problem(s) against ${url}`);
  process.exit(1);
}
const tail = liveOut.trim().split("\n").pop() || "";
console.log(`LIVE PARITY PASSED · ${url} · root↔dist manifest identical · ${tail}`);
