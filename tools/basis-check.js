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
  "assets/basis/basis-general.js",
  "assets/basis/basis-weights.js",
  "assets/basis/basis-units.js",
  "assets/basis/basis-ope.js",
  "assets/basis/basis-atlas.js",
  "assets/basis/basis-positioning.js",
  "assets/basis/basis-positions.js",
  "assets/basis/basis-store.js",
  "assets/basis/basis-export.js",
  "assets/basis/basis-aggregate.js",
  "assets/basis/basis-discovery.js",
  "assets/basis/basis-composition.js",
  "assets/basis/basis-bundle.js",
  "assets/basis/basis-assembly.js",
  "assets/basis/basis-twin.js",
  "assets/basis/basis-demo.js",
  "assets/atlas/atlas-portfolio.js",
  "TZ_BASIS_V2.md",
  "assets/atlas-portfolio.css",
  "atlas.html",
  "assets/basis/basis-ui.js",
  "assets/basis/registry-data.js",
  "assets/basis/catalog-data.js",
  "assets/basis/fallback-nodes.js",
  "TZ_BASIS_BASKET_V1.md",
  "TZ_BASIS_POSITIONS_V1.md"
];
for (const f of files) ok(fs.existsSync(path.join(ROOT, f)), f + " exists");

const html = read("basis.html");
for (const s of ["basis-core.js", "basis-general.js", "basis-weights.js", "basis-units.js", "basis-ope.js", "basis-atlas.js", "basis-positioning.js", "basis-positions.js", "basis-store.js", "basis-export.js", "basis-aggregate.js", "basis-discovery.js", "basis-composition.js", "basis-twin.js", "basis-demo.js", "basis-ui.js"]) {
  ok(html.includes(s), "basis.html loads " + s);
}
ok(/id="view-aggregate"/.test(html), "basis.html has the aggregate view");
ok(/data-view="aggregate"/.test(html), "basis.html has the aggregate navigation");
ok(/id="view-reality"/.test(html), "basis.html has the reality view");
ok(/data-view="reality"/.test(html), "basis.html has the reality navigation");
ok(/data-reality-tab="assertions"/.test(html), "basis.html has the assertion tab");
for (const tab of ["lenses", "ensemble", "readiness", "discovery"]) ok(new RegExp('data-reality-tab="' + tab + '"').test(html), "basis.html has the " + tab + " tab");
ok(!/src=["']https?:/i.test(html), "no remote scripts");
ok(!/<link[^>]+rel=["']stylesheet["'][^>]+href=["']https?:/i.test(html), "no remote stylesheets");
ok(!/\beval\s*\(/.test(html), "no eval in the page");
ok(!/postMessage\([^)]*["']\*["']/.test(html), "no wildcard postMessage in the page");
const ui = read("assets/basis/basis-ui.js");
const stand = read("assets/app.js");
const standBundle = read("assets/application/stand-bundle.js");
const solverUi = read("assets/solver/solver-ui.js");
const index = read("index.html");
ok(/data-act="disc-decide"/.test(ui), "frontier candidates have explicit decisions");
ok(/import-eprp-atlas/.test(ui), "EPRP can be imported back from Atlas");
ok(/EPRP_HANDOFF_SCHEMA/.test(ui), "file import accepts EPRP handoff");

for (const f of ["assets/basis/basis-core.js", "assets/basis/basis-general.js", "assets/basis/basis-weights.js", "assets/basis/basis-units.js", "assets/basis/basis-ope.js", "assets/basis/basis-atlas.js", "assets/basis/basis-positioning.js", "assets/basis/basis-positions.js", "assets/basis/basis-store.js", "assets/basis/basis-export.js", "assets/basis/basis-aggregate.js", "assets/basis/basis-discovery.js", "assets/basis/basis-composition.js", "assets/basis/basis-twin.js", "assets/basis/basis-demo.js", "assets/basis/basis-ui.js", "assets/atlas/atlas-portfolio.js"]) {
  const src = read(f);
  ok(!/\beval\s*\(/.test(src), f + " has no eval");
  ok(!/new\s+Function\s*\(/.test(src), f + " has no new Function");
  ok(!/src=["']https?:/i.test(src), f + " has no remote asset");
}

const core = read("assets/basis/basis-core.js");
const units = read("assets/basis/basis-units.js");
const exportJs = read("assets/basis/basis-export.js");
const atlasPortfolio = read("assets/atlas/atlas-portfolio.js");
ok(/SCHEMA\s*=\s*"u3ve\.basis\/1\.0"/.test(core), "core owns u3ve.basis/1.0");
const general = read("assets/basis/basis-general.js");
const weights = read("assets/basis/basis-weights.js");
const composition = read("assets/basis/basis-composition.js");
const candidate = read("assets/basis/basis-candidate.js");
const topology = read("assets/basis/basis-topology.js");
const bundle = read("assets/basis/basis-bundle.js");
const assembly = read("assets/basis/basis-assembly.js");
const twin = read("assets/basis/basis-twin.js");
const positions = read("assets/basis/basis-positions.js");
ok(/SCHEMA\s*=\s*"u3ve\.basis\.general\/1\.0"/.test(general), "general basis owns u3ve.basis.general/1.0");
ok(/SCHEMA\s*=\s*"u3ve\.basis\.weights\/1\.0"/.test(weights), "weights own u3ve.basis.weights/1.0");
ok(/SCHEMA\s*=\s*"u3ve\.basis\.composition\/1\.0"/.test(composition), "composition owns u3ve.basis.composition/1.0");
ok(/SCHEMA\s*=\s*"u3ve\.firm\.twin\/1\.0"/.test(twin), "twin owns u3ve.firm.twin/1.0");
ok(/collapse:\s*false/.test(weights), "weights forbid scalar collapse");
ok(/groupProfile/.test(weights), "weights provide block/layer profiles");
ok(/weighted/.test(read("assets/basis/basis-aggregate.js")), "aggregate carries weighted profiles");
ok(/MR_RANK/.test(composition), "composition gates on maturity");
ok(/u3ve\.model\.candidate\/1\.0/.test(candidate), "candidate schema is versioned");
ok(/structural-only/.test(candidate) && !/\beval\s*\(/.test(candidate), "candidate stays structural and never evaluates");
ok(/u3ve\.model\.topology\/1\.0/.test(topology), "topology schema is versioned");
ok(/hierarchy/.test(topology) && /portfolio/.test(topology), "topology separates hierarchy and portfolio");
ok(/E-INTERFACE-MISSING/.test(topology), "topology records missing interfaces");
ok(!/PART_OF:\s*1/.test(composition), "hierarchy does not collapse into one candidate");
ok(/basis-topology\.js/.test(html), "basis.html loads the topology contract");
ok(/u3ve\.model\.bundle\/1\.0/.test(bundle), "bundle schema is versioned");
ok(/not-built/.test(bundle) && !/\beval\s*\(/.test(bundle), "bundle carries drafts, not equations");
ok(/basis-bundle\.js/.test(html), "basis.html loads the bundle contract");
ok(/SCHEMA\s*=\s*"u3ve\.model\.assembly\/1\.0"/.test(assembly), "assembly schema is versioned");
ok(/autoMerge:\s*false/.test(assembly) && !/\beval\s*\(/.test(assembly), "assembly never merges or evaluates");
ok(/basis-assembly\.js/.test(index) && /bundle-assemble/.test(stand), "Stand exposes group assembly");
ok(/firm\.twin\.evidence/.test(twin) && /evidenceRows/.test(twin), "twin indexes evidence");
ok(/firm\.twin\.assemblies/.test(twin), "twin indexes group assemblies");
ok(/unitCheck/.test(assembly) && /E-ASSEMBLY-UNIT/.test(assembly), "assembly checks interface units");
ok(/bundle-audit/.test(stand) && /bundle-audit/.test(stand), "Stand exports bundle audit");
ok(/data-reality-tab="topology"/.test(html), "basis.html exposes the topology tab");
ok(/export-bundle/.test(ui), "UI exports the Stand bundle");
ok(/StandBundle/.test(stand) && /data-tab="bundle"/.test(index), "Stand exposes the bundle tab");
ok(/basis-bundle\.js/.test(index) && /stand-bundle\.js/.test(index), "Stand loads the bundle contracts");
ok(/not-built/.test(standBundle) && !/\beval\s*\(/.test(standBundle), "Stand intake keeps drafts explicit");
ok(/saveEvidence/.test(standBundle) && /evidenceFor/.test(standBundle), "Stand stores Solver evidence");
ok(/return-to-stand/.test(solverUi) && /return-to-stand/.test(read("assets/domain/handoff.js")), "Solver returns evidence to Stand");
ok(/validateTwin/.test(read("assets/atlas/atlas-portfolio.js")), "Atlas receives the firm twin");
ok(/validatePositions/.test(read("assets/atlas/atlas-portfolio.js")) && /positionsPanel/.test(read("assets/atlas/atlas-portfolio.js")), "Atlas receives the positioning contract");
ok(/u3ve\.atlas\.positions/.test(read("assets/basis/basis-export.js")), "basis sends positions to Atlas");
ok(/sendTwinToAtlas/.test(read("assets/basis/basis-export.js")), "basis sends the twin to Atlas");
ok(/candidate-model/.test(composition), "composition marks candidate models, not proofs");
ok(/SCHEMA\s*=\s*"u3ve\.eprp\.positioning\/1\.0"/.test(positions), "positions own u3ve.eprp.positioning/1.0");
ok(/BASIS_SCHEMA\s*=\s*"u3ve\.basis\.created\/1\.0"/.test(positions), "created bases own u3ve.basis.created/1.0");
ok(/P\.derive\s*=\s*function/.test(positions), "positions derive a created basis from an ensemble");
ok(/P\.position\s*=\s*function/.test(positions), "positions expose the composite view");
ok(/collapse:\s*false/.test(read("assets/basis/basis-weights.js")) && !/score\s*=\s*/.test(positions), "positioning never creates a scalar score");
ok(/unknown/.test(positions) && /blocked/.test(positions), "positioning keeps unknown and blocked distinct");
ok(/definition\.scores|d\.scores/.test(positions) && /contextRef/.test(positions), "positioning can test score bands and EPRP context");
ok(/trace:\s*\{/.test(positions), "positioning keeps node and requirement trace");
ok(/basis-positions\.js/.test(html), "basis.html loads the positioning contract");
ok(/data-reality-tab="positions"/.test(html), "basis.html exposes the positions tab");
ok(/data-act="create-basis"/.test(ui), "UI creates a named created basis");
ok(/data-act="edit-basis"/.test(ui), "UI edits created-basis criteria");
ok(/export-positions/.test(ui) && /export-created-bases/.test(ui), "UI exports positions and created bases");
ok(/positioning/.test(bundle) && /positioning/.test(twin), "bundle and twin carry positioning provenance");
ok(/basis-twin\.js/.test(html), "basis.html loads the twin");
ok(/data-reality-tab="twin"/.test(html), "basis.html exposes the twin tab");
ok(/SCHEMA\s*=\s*"u3ve\.basis\.units\/1\.0"/.test(units), "units owns u3ve.basis.units/1.0");
ok(/enrichRecord/.test(units), "units adapter enriches OPE records");
ok(/missing\s*=\s*function/.test(units), "units adapter lists missing units");
ok(!/localStorage|document\.|window\./.test(units), "units module has no DOM or storage");
ok(/setRecordUnit\s*=\s*function/.test(core), "core owns audited unit mutation");
ok(/setScores\s*=\s*function/.test(core), "core owns atomic score mutation");
ok(/updateInstance\s*=\s*function/.test(core), "core owns audited instance updates");
ok(/data-act="set-unit"/.test(ui), "UI exposes the missing-unit editor");
ok(/U\.BasisAggregate\.nature/.test(ui), "basis view names the aggregate nature");
ok(/INSTANCE_SCHEMA\s*=\s*"u3ve\.basis\.instance\/1\.0"/.test(core), "core owns u3ve.basis.instance/1.0");
ok(/PORTFOLIO_SCHEMA\s*=\s*"atlas\.portfolio\/1\.0"/.test(core), "core owns atlas.portfolio/1.0");
ok(/BRIEF_SCHEMA\s*=\s*"u3ve\.basis\.brief\/1\.0"/.test(core), "core owns u3ve.basis.brief/1.0");
ok(/EVIDENCE_SCHEMA\s*=\s*"u3ve\.basis\.evidence\/1\.0"/.test(core), "core owns u3ve.basis.evidence/1.0");
ok(/EPRP_SCHEMA\s*=\s*"u3ve\.eprp\/1\.0"/.test(core), "core owns u3ve.eprp/1.0");
ok(/EPRP_CONTEXT_SCHEMA\s*=\s*"u3ve\.eprp\.context\/1\.0"/.test(core), "core owns u3ve.eprp.context/1.0");
ok(/EPRP_ASSERTION_SCHEMA\s*=\s*"u3ve\.eprp\.assertion\/1\.0"/.test(core), "core owns u3ve.eprp.assertion/1.0");
ok(/EPRP_EVIDENCE_SCHEMA\s*=\s*"u3ve\.eprp\.evidence\/1\.0"/.test(core), "core owns u3ve.eprp.evidence/1.0");
ok(/EPRP_RELATION_SCHEMA\s*=\s*"u3ve\.eprp\.relation\/1\.0"/.test(core), "core owns u3ve.eprp.relation/1.0");
ok(/EPRP_HANDOFF_SCHEMA\s*=\s*"u3ve\.eprp\.handoff\/1\.0"/.test(core), "core owns u3ve.eprp.handoff/1.0");
ok(/exportEprpHandoff/.test(core), "core exports the EPRP handoff");
ok(/sendEprpToAtlas/.test(exportJs), "export adapter sends EPRP to Atlas");
ok(/acceptEprp/.test(atlasPortfolio), "Atlas intake accepts the EPRP handoff");
ok(/C\.AXES\s*=\s*\[[^\]]*"similarity"[^\]]*"dataCompleteness"/s.test(core), "eight axes are declared");
ok(/C\.STATES\s*=\s*\[[^\]]*"in-basket"[^\]]*"archived"/s.test(core), "instance states are closed");

const agg = read("assets/basis/basis-aggregate.js");
ok(/SCHEMA\s*=\s*"u3ve\.basis\.aggregate\/1\.0"/.test(agg), "aggregate owns u3ve.basis.aggregate/1.0");
ok(/G\.analyze\s*=\s*function/.test(agg), "aggregate exposes analyze()");
ok(/requirementClosure/.test(agg), "aggregate exposes requirement closure");
ok(/matroid/.test(agg), "aggregate exposes the matroid");
ok(/simplicial/.test(agg), "aggregate exposes the simplicial complex");
ok(/sheaf/.test(agg), "aggregate exposes the sheaf approximation");

const disc = read("assets/basis/basis-discovery.js");
for (const [name, schema] of [["ENSEMBLE", "u3ve.eprp.ensemble/1.0"], ["BASIS", "u3ve.eprp.basis/1.0"], ["RIGHT", "u3ve.eprp.right-basis/1.0"], ["READINESS", "u3ve.eprp.readiness/1.0"], ["DISCOVERY", "u3ve.eprp.discovery/1.0"]]) {
  ok(new RegExp(name + "_SCHEMA\\s*=\\s*\"" + schema.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\"").test(disc), "discovery owns " + schema);
}
ok(/D\.ensemble\s*=\s*function/.test(disc), "discovery exposes ensemble()");
ok(/D\.individualBasis\s*=\s*function/.test(disc), "discovery exposes individualBasis()");
ok(/D\.readiness\s*=\s*function/.test(disc), "discovery exposes readiness()");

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
