#!/usr/bin/env node
"use strict";
/* Gate for the ДаБазис basket. Static contract + the runtime suite.
   The runtime suite is the source of truth for gate logic; this file refuses
   the packaging mistakes a syntax check cannot see (remote assets, eval,
   wildcard postMessage, missing scripts). */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
let checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) { console.error("[FAIL] " + msg); process.exit(1); }
  console.log("  ok  " + msg);
}
function read(p) { return fs.readFileSync(path.join(ROOT, p), "utf8"); }

const files = [
  "basis.html",
  "assets/basis/basis.css",
  "assets/basis/basis-core.js",
  "assets/basis/basis-ope.js",
  "assets/basis/basis-atlas.js",
  "assets/basis/basis-positioning.js",
  "assets/basis/basis-store.js",
  "assets/basis/basis-export.js",
  "assets/basis/basis-aggregate.js",
  "assets/basis/basis-demo.js",
  "assets/atlas/atlas-portfolio.js",
  "assets/atlas-portfolio.css",
  "atlas.html",
  "assets/basis/basis-ui.js",
  "assets/basis/registry-data.js",
  "assets/basis/catalog-data.js",
  "assets/basis/fallback-nodes.js",
  "TZ_BASIS_BASKET_V1.md"
];
for (const f of files) ok(fs.existsSync(path.join(ROOT, f)), f + " exists");

const html = read("basis.html");
for (const s of ["basis-core.js", "basis-ope.js", "basis-atlas.js", "basis-positioning.js", "basis-store.js", "basis-export.js", "basis-aggregate.js", "basis-demo.js", "basis-ui.js"]) {
  ok(html.includes(s), "basis.html loads " + s);
}
ok(/id="view-aggregate"/.test(html), "basis.html has the aggregate view");
ok(/data-view="aggregate"/.test(html), "basis.html has the aggregate navigation");
ok(/id="view-reality"/.test(html), "basis.html has the reality view");
ok(/data-view="reality"/.test(html), "basis.html has the reality navigation");
ok(/data-reality-tab="assertions"/.test(html), "basis.html has the assertion tab");
ok(!/src=["']https?:/i.test(html), "no remote scripts");
ok(!/<link[^>]+rel=["']stylesheet["'][^>]+href=["']https?:/i.test(html), "no remote stylesheets");
ok(!/\beval\s*\(/.test(html), "no eval in the page");
ok(!/postMessage\([^)]*["']\*["']/.test(html), "no wildcard postMessage in the page");

for (const f of ["assets/basis/basis-core.js", "assets/basis/basis-ope.js", "assets/basis/basis-atlas.js", "assets/basis/basis-positioning.js", "assets/basis/basis-store.js", "assets/basis/basis-export.js", "assets/basis/basis-aggregate.js", "assets/basis/basis-demo.js", "assets/basis/basis-ui.js", "assets/atlas/atlas-portfolio.js"]) {
  const src = read(f);
  ok(!/\beval\s*\(/.test(src), f + " has no eval");
  ok(!/new\s+Function\s*\(/.test(src), f + " has no new Function");
  ok(!/src=["']https?:/i.test(src), f + " has no remote asset");
}

const core = read("assets/basis/basis-core.js");
ok(/SCHEMA\s*=\s*"u3ve\.basis\/1\.0"/.test(core), "core owns u3ve.basis/1.0");
ok(/INSTANCE_SCHEMA\s*=\s*"u3ve\.basis\.instance\/1\.0"/.test(core), "core owns u3ve.basis.instance/1.0");
ok(/PORTFOLIO_SCHEMA\s*=\s*"atlas\.portfolio\/1\.0"/.test(core), "core owns atlas.portfolio/1.0");
ok(/BRIEF_SCHEMA\s*=\s*"u3ve\.basis\.brief\/1\.0"/.test(core), "core owns u3ve.basis.brief/1.0");
ok(/EVIDENCE_SCHEMA\s*=\s*"u3ve\.basis\.evidence\/1\.0"/.test(core), "core owns u3ve.basis.evidence/1.0");
ok(/EPRP_SCHEMA\s*=\s*"u3ve\.eprp\/1\.0"/.test(core), "core owns u3ve.eprp/1.0");
ok(/EPRP_CONTEXT_SCHEMA\s*=\s*"u3ve\.eprp\.context\/1\.0"/.test(core), "core owns u3ve.eprp.context/1.0");
ok(/EPRP_ASSERTION_SCHEMA\s*=\s*"u3ve\.eprp\.assertion\/1\.0"/.test(core), "core owns u3ve.eprp.assertion/1.0");
ok(/EPRP_EVIDENCE_SCHEMA\s*=\s*"u3ve\.eprp\.evidence\/1\.0"/.test(core), "core owns u3ve.eprp.evidence/1.0");
ok(/EPRP_RELATION_SCHEMA\s*=\s*"u3ve\.eprp\.relation\/1\.0"/.test(core), "core owns u3ve.eprp.relation/1.0");
ok(/C\.AXES\s*=\s*\[[^\]]*"similarity"[^\]]*"dataCompleteness"/s.test(core), "eight axes are declared");
ok(/C\.STATES\s*=\s*\[[^\]]*"in-basket"[^\]]*"archived"/s.test(core), "instance states are closed");

const agg = read("assets/basis/basis-aggregate.js");
ok(/SCHEMA\s*=\s*"u3ve\.basis\.aggregate\/1\.0"/.test(agg), "aggregate owns u3ve.basis.aggregate/1.0");
ok(/G\.analyze\s*=\s*function/.test(agg), "aggregate exposes analyze()");
ok(/requirementClosure/.test(agg), "aggregate exposes requirement closure");
ok(/matroid/.test(agg), "aggregate exposes the matroid");
ok(/simplicial/.test(agg), "aggregate exposes the simplicial complex");
ok(/sheaf/.test(agg), "aggregate exposes the sheaf approximation");

const atlas = read("atlas.html");
ok(/atlas-portfolio\.js/.test(atlas), "atlas.html loads the portfolio intake");
ok(/id="portfolio-drawer"/.test(atlas), "atlas.html has the portfolio drawer");
ok(/data-portfolio-open/.test(atlas), "atlas.html has the portfolio navigation");

const registryBytes = fs.statSync(path.join(ROOT, "assets/basis/registry-data.js")).size;
ok(registryBytes > 100000, "registry payload is embedded (" + registryBytes + " B)");
const catalogBytes = fs.statSync(path.join(ROOT, "assets/basis/catalog-data.js")).size;
ok(catalogBytes > 400000, "catalog payload is embedded (" + catalogBytes + " B)");

const run = spawnSync(process.execPath, ["tests/test_basis.mjs"], { cwd: ROOT, encoding: "utf8" });
process.stdout.write(run.stdout || "");
process.stderr.write(run.stderr || "");
ok(run.status === 0, "runtime suite passes");

const runEprp = spawnSync(process.execPath, ["tests/test_eprp.mjs"], { cwd: ROOT, encoding: "utf8" });
process.stdout.write(runEprp.stdout || "");
process.stderr.write(runEprp.stderr || "");
ok(runEprp.status === 0, "EPRP foundation suite passes");

console.log("basis: " + checks + " static checks + runtime suites passed");
