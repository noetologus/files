#!/usr/bin/env node
/* Problem Ontology Engineering Environment — offline CLI.
   Deterministic, dependency-free.  It reads an atlas slice and a portfolio JSON
   file, never a live service.

     node tools/poee.js search  --atlas data/atlas/problem-slice.json --query "..."
     node tools/poee.js init    --atlas data/atlas/problem-slice.json --out pf.json --title "..." --enterprise "..."
     node tools/poee.js add     --portfolio pf.json --atlas ... --query "..." [--node ID] --title "..." --importance 6 --confirm
     node tools/poee.js relate --portfolio pf.json --from ep-... --to ep-... --type CAUSES --weight 0.8 --status proposed
     node tools/poee.js rank    --portfolio pf.json [--metric systemic|local|effect|confidenceRank]
     node tools/poee.js basis   --portfolio pf.json --atlas ...
     node tools/poee.js report  --portfolio pf.json --atlas ... --out report.md
*/
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm");
var ROOT = path.resolve(__dirname, "..");
global.window = global;
["assets/problem/text.js", "assets/problem/relations.js", "assets/problem/ontology.js",
 "assets/problem/basis.js", "assets/problem/alignment.js", "assets/problem/portfolio.js", "assets/problem/ensemble.js",
 "assets/problem/gates.js", "assets/problem/export.js", "assets/problem/import.js", "assets/problem/ai.js"].forEach(function (rel) {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), { filename: rel });
});
var U = global.U3VE, PS = U.ProblemSpace;

function fail(msg, code) {
  console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
  process.exit(code == null ? 1 : code);
}
function readJson(file) { return JSON.parse(fs.readFileSync(path.resolve(file), "utf8")); }
function writeJson(file, value) {
  fs.writeFileSync(path.resolve(file), JSON.stringify(value, null, 2) + "\n", "utf8");
}
function print(value, json) {
  if (json || typeof value !== "string") console.log(JSON.stringify(value, null, 2));
  else console.log(value);
}
function loadAtlas(file) {
  if (!file) fail("--atlas is required");
  var atlas = readJson(file);
  var v = PS.Ontology.validateAtlas(atlas);
  if (!v.ok) fail("atlas validation failed: " + v.diagnostics.filter(function (d) { return d.severity === "error"; }).map(function (d) { return d.message; }).join("; "));
  return PS.Ontology.buildIndex(atlas);
}
function loadPortfolio(file) {
  if (!file) fail("--portfolio is required");
  return readJson(file);
}
function numArg(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
function parser() {
  var args = process.argv.slice(2), cmd = args.shift(), out = { _: [] };
  for (var i = 0; i < args.length; i++) {
    var a = args[i];
    if (a.indexOf("--") === 0) {
      var key = a.slice(2), next = args[i + 1];
      if (next != null && next.indexOf("--") !== 0) { out[key] = next; i++; }
      else out[key] = true;
    } else out._.push(a);
  }
  out._command = cmd;
  return out;
}
function profileFrom(o) {
  return {
    similarity: o.similarity == null ? 0 : numArg(o.similarity, 0) > 1 ? numArg(o.similarity, 0) / 100 : numArg(o.similarity, 0),
    applicability: numArg(o.applicability, 0), importance: numArg(o.importance, 0),
    impact: numArg(o.impact, 0), urgency: numArg(o.urgency, 0),
    frequency: numArg(o.frequency, 0), confidence: numArg(o.confidence, 0),
    coverage: numArg(o.coverage, 0)
  };
}

function cmdSearch(o) {
  var idx = loadAtlas(o.atlas), prep = PS.Alignment.prepare(idx);
  var a = PS.Alignment.align(idx, o.query || "", { prepared: prep, topK: numArg(o.top, 8) });
  print({ ok: true, decision: a.decision, best: a.best ? { nodeId: a.best.nodeId, title: a.best.title, score: a.best.score, kind: a.best.kind } : null,
    candidates: a.candidates.map(function (c) { return { nodeId: c.nodeId, title: c.title, kind: c.kind, score: c.score, components: c.components }; }),
    diagnostics: a.diagnostics, proposal: a.proposal }, true);
}

function cmdInit(o) {
  var idx = loadAtlas(o.atlas);
  var pf = PS.Ontology.createPortfolio({
    title: o.title || "Портфель проблем предприятия", enterprise: o.enterprise || "",
    scope: o.scope || "", at: o.at || new Date().toISOString(),
    atlasId: (idx.source && idx.source.url) || "atlas.emd.energy", source: (idx.source && idx.source.url) || ""
  });
  writeJson(o.out, pf);
  print({ ok: true, out: o.out, id: pf.id, instances: 0 }, true);
}

function cmdAdd(o) {
  var idx = loadAtlas(o.atlas), pf = loadPortfolio(o.portfolio);
  var prep = PS.Alignment.prepare(idx);
  var query = o.query || o.statement || o.title || "";
  var a = PS.Alignment.align(idx, query, { prepared: prep, portfolio: pf });
  var requested = [];
  if (o.node) requested = Array.isArray(o.node) ? o.node : String(o.node).split(",");
  if (!requested.length && a.best) requested = [a.best.nodeId];
  if (!requested.length) fail("no canonical node found; pass --node or a more specific --query");
  var alignments = requested.map(function (id) {
    var c = a.candidates.filter(function (x) { return x.nodeId === id; })[0];
    return {
      canonicalNodeId: id,
      similarity: o.similarity == null ? (c ? c.score : a.best && a.best.nodeId === id ? a.best.score : 0) : profileFrom(o).similarity,
      status: o.confirm ? "confirmed" : "proposed",
      method: "cli-align", rationale: c ? "weighted overlap: " + JSON.stringify(c.components) : o.rationale || "",
      diagnostics: a.diagnostics, components: c ? c.components : {}
    };
  });
  var first = idx.byId[requested[0]];
  var instance = {
    title: o.title || (first ? first.title : "Проблема предприятия"),
    statement: o.statement || query || (first ? first.problem : ""),
    scope: o.scope || "", deviation: o.deviation || "",
    profile: profileFrom(o), layer: o.layer || (first ? first.layer : "technological"),
    status: o.confirm ? "confirmed" : "proposed",
    mathReadiness: o["math-readiness"] || "MR-0",
    mathNeeds: { variables: (o.variables || "").split(",").filter(Boolean), data: (o.data || "").split(",").filter(Boolean), models: (o.models || "").split(",").filter(Boolean) },
    evidence: (o.evidence || "").split("|").filter(Boolean).map(function (t) { return { title: t }; }),
    node: first, alignments: alignments, canonicalNodeIds: requested, confirm: !!o.confirm
  };
  var r = PS.Portfolio.addInstance(pf, instance, { at: o.at || new Date().toISOString() });
  writeJson(o.portfolio, r.portfolio);
  print({ ok: true, instanceId: r.instance.id, title: r.instance.title, canonicalNodeIds: r.instance.canonicalNodeIds,
    similarity: alignments.map(function (x) { return x.similarity; }), diagnostics: a.diagnostics, portfolio: o.portfolio }, true);
}

function cmdRelate(o) {
  var pf = loadPortfolio(o.portfolio);
  var r = PS.Portfolio.addRelation(pf, {
    source: o.from, target: o.to, type: o.type || "ASSOCIATED_WITH",
    weight: numArg(o.weight, 1), confidence: numArg(o.confidence, o.status === "confirmed" ? 1 : 0.5),
    status: o.status || "proposed", origin: o.origin || "engineer",
    rationale: o.rationale || "", evidence: (o.evidence || "").split("|").filter(Boolean).map(function (t) { return { title: t }; })
  }, { at: o.at || new Date().toISOString() });
  if (!r.ok) fail(r.error || (r.errors || []).join("; "));
  writeJson(o.portfolio, r.portfolio);
  print({ ok: true, relation: r.relation, warnings: r.warnings || [] }, true);
}

function cmdNeighbors(o) {
  var idx = loadAtlas(o.atlas), pf = loadPortfolio(o.portfolio), prep = PS.Alignment.prepare(idx);
  var r = PS.Alignment.neighbors(idx, pf, o.instance, { prepared: prep, limit: numArg(o.limit, 8) });
  print(r, true);
}
function cmdRank(o) {
  var pf = loadPortfolio(o.portfolio);
  print(PS.Ensemble.rank(pf, { metric: o.metric || "systemic", stability: o.stability !== "false" }), true);
}
function cmdStructure(o) { print(PS.Ensemble.structure(loadPortfolio(o.portfolio)), true); }
function cmdGaps(o) {
  var idx = loadAtlas(o.atlas), pf = loadPortfolio(o.portfolio);
  print({ ok: true, gaps: PS.Alignment.gaps(idx, pf) }, true);
}
function cmdGates(o) {
  var idx = loadAtlas(o.atlas), pf = loadPortfolio(o.portfolio);
  var result = PS.Gates.runAll(pf, idx);
  result.readiness = PS.Gates.readiness(pf, idx);
  print(result, true);
}
function cmdBasis(o) {
  var idx = loadAtlas(o.atlas), pf = loadPortfolio(o.portfolio);
  print({ ok: true, basis: PS.Basis.matrix(pf, idx), map: PS.Basis.map(pf, idx), gaps: PS.Basis.gaps(pf, idx) }, true);
}
function cmdTrace(o) { print(PS.Gates.traceability(loadPortfolio(o.portfolio)), true); }
function cmdSkeleton(o) {
  var pf = PS.Gates.skeleton(loadPortfolio(o.portfolio), { at: o.at || "" });
  writeJson(o.portfolio, pf);
  print({ ok: true, portfolio: o.portfolio, requirements: pf.trace.requirements.length }, true);
}
function cmdReport(o) {
  var idx = loadAtlas(o.atlas), pf = loadPortfolio(o.portfolio);
  var text = PS.Export.report(pf, idx);
  if (o.out) { fs.writeFileSync(path.resolve(o.out), text, "utf8"); print({ ok: true, out: o.out }, true); }
  else process.stdout.write(text);
}
function cmdExport(o) {
  var idx = loadAtlas(o.atlas), pf = loadPortfolio(o.portfolio);
  var art = PS.Export.artifact(pf, idx);
  if (o.out) { writeJson(o.out, art); print({ ok: true, out: o.out, digest: art.digest }, true); }
  else print(art, true);
}
function cmdBrief(o) {
  var idx = loadAtlas(o.atlas), pf = loadPortfolio(o.portfolio);
  var text = PS.Export.brief(pf, o.instance, idx);
  if (o.out) { fs.writeFileSync(path.resolve(o.out), text, "utf8"); print({ ok: true, out: o.out }, true); }
  else process.stdout.write(text);
}
function cmdAi(o) {
  var idx = loadAtlas(o.atlas), pf = loadPortfolio(o.portfolio), prep = PS.Alignment.prepare(idx);
  var a = PS.Alignment.align(idx, o.query || "", { prepared: prep, portfolio: pf });
  var inst = o.instance ? pf.instances.filter(function (x) { return x.id === o.instance; })[0] : null;
  var near = inst ? PS.Alignment.neighbors(idx, pf, inst.id, { prepared: prep }) : null;
  print(PS.AI.create().propose({ alignment: a, node: a.best && a.best.node, query: o.query, portfolio: pf, neighbors: near, instanceId: o.instance }), true);
}
function cmdDemo(o) {
  var idx = loadAtlas(o.atlas), prep = PS.Alignment.prepare(idx);
  var pf = PS.Ontology.createPortfolio({ title: o.title || "Демонстрационный портфель", enterprise: o.enterprise || "Demo DSO", at: "2027-01-01T00:00:00Z", source: (idx.source && idx.source.url) || "" });
  var seeds = [
    { q: "Недостаточная наблюдаемость распределительной сети из-за неполной телеметрии", title: "Неполнота телеметрии в распределительной сети", scope: "LV/MV распределительная сеть", layer: "information", importance: 8, impact: 7, urgency: 6, frequency: 7, applicability: 8, confidence: 6, coverage: 5, math: "MR-1", vars: "напряжение,ток,топология", data: "PMU,SCADA,AMI" },
    { q: "Ошибка прогноза нагрузки домохозяйств", title: "Ошибка прогноза нагрузки домохозяйств", scope: "бытовой сектор", layer: "technological", importance: 6, impact: 6, urgency: 5, frequency: 6, applicability: 7, confidence: 5, coverage: 5, math: "MR-1", vars: "P_load", data: "smart meter" },
    { q: "Пропускная способность сети ограничивает подключение новых потребителей", title: "Очередь на подключение из-за ограничения пропускной способности", scope: "MV сеть", layer: "technological", importance: 7, impact: 8, urgency: 7, frequency: 5, applicability: 6, confidence: 5, coverage: 4, math: "MR-0", vars: "P_flow", data: "load profiles" }
  ];
  seeds.forEach(function (s) {
    var a = PS.Alignment.align(idx, s.q, { prepared: prep, portfolio: pf });
    if (!a.best) return;
    var r = PS.Portfolio.addInstance(pf, {
      title: s.title, statement: s.q, scope: s.scope, layer: s.layer,
      profile: { similarity: a.best.score, applicability: s.applicability, importance: s.importance, impact: s.impact, urgency: s.urgency, frequency: s.frequency, confidence: s.confidence, coverage: s.coverage },
      mathReadiness: s.math, mathNeeds: { variables: s.vars.split(","), data: s.data.split(","), models: [] },
      evidence: [{ title: "demo assumption — replace with enterprise evidence" }],
      node: idx.byId[a.best.nodeId], alignment: a.best, canonicalNodeIds: [a.best.nodeId], confirm: true
    }, { at: "2027-01-01T00:00:00Z" });
    pf = r.portfolio;
  });
  if (pf.instances.length >= 3) {
    var p = PS.Portfolio.addRelation(pf, { source: pf.instances[0].id, target: pf.instances[1].id, type: "CAUSES", weight: 0.8, confidence: 0.6, status: "proposed", origin: "example", rationale: "demo: incomplete telemetry degrades load forecast" }, { at: "2027-01-01T00:00:00Z" });
    if (p.ok) pf = p.portfolio;
    var q = PS.Portfolio.addRelation(pf, { source: pf.instances[1].id, target: pf.instances[2].id, type: "AMPLIFIES", weight: 0.6, confidence: 0.5, status: "proposed", origin: "example", rationale: "demo: forecast error amplifies connection queue" }, { at: "2027-01-01T00:00:00Z" });
    if (q.ok) pf = q.portfolio;
  }
  writeJson(o.out, pf);
  print({ ok: true, out: o.out, instances: pf.instances.length, relations: pf.relations.length, demo: true }, true);
}

var o = parser();
var commands = { search: cmdSearch, init: cmdInit, add: cmdAdd, relate: cmdRelate, neighbors: cmdNeighbors,
  rank: cmdRank, structure: cmdStructure, gaps: cmdGaps, gates: cmdGates, basis: cmdBasis, trace: cmdTrace,
  skeleton: cmdSkeleton, report: cmdReport, export: cmdExport, brief: cmdBrief, ai: cmdAi, demo: cmdDemo };
if (!commands[o._command]) fail("unknown command: " + (o._command || "—") + "\n" + Object.keys(commands).join(", "));
commands[o._command](o);
