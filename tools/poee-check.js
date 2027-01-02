#!/usr/bin/env node
/* Gate for the Problem Ontology Engineering Environment.
   Synthetic atlas only: the corpus and the demo slice must not teach the engine
   its answers.  Run: node tools/poee-check.js */
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
var ROOT = path.resolve(__dirname, "..");
global.window = global;
["assets/problem/text.js", "assets/problem/relations.js", "assets/problem/ontology.js",
 "assets/problem/alignment.js", "assets/problem/portfolio.js", "assets/problem/ensemble.js",
 "assets/problem/gates.js", "assets/problem/export.js", "assets/problem/ai.js"].forEach(function (rel) {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), { filename: rel });
});
var U = global.U3VE, PS = U.ProblemSpace;
var checks = 0, failed = 0;
function ok(cond, label, detail) {
  checks++;
  if (!cond) { failed++; console.error("FAIL " + label + (detail == null ? "" : " · " + detail)); }
}
function eq(a, b, label) { ok(a === b, label, JSON.stringify(a) + " !== " + JSON.stringify(b)); }
function near(a, b, tol, label) { ok(typeof a === "number" && Math.abs(a - b) <= (tol || 1e-6), label, a + " vs " + b); }

function node(id, title, kind, parent, opts) {
  opts = opts || {};
  return {
    id: id, title: title, kind: kind || "problem", layer: opts.layer || "technological",
    criticality: opts.criticality == null ? 3 : opts.criticality, trl: opts.trl == null ? 4 : opts.trl,
    depth: opts.depth == null ? 3 : opts.depth, parent: parent || null,
    path: opts.path || ["Root", "Section", title], tags: opts.tags || [],
    problem: opts.problem || title, inputs: opts.inputs || [], outputs: opts.outputs || [],
    constraints: opts.constraints || [], failureModes: opts.failureModes || [], metrics: opts.metrics || [],
    state: opts.state || "open", math: { summary: opts.math || "", items: opts.mathItems == null ? 1 : opts.mathItems, titles: [] },
    evidence: opts.evidence || [{ kind: "reference", title: "source" }], roles: [], children: []
  };
}
var atlas = {
  schema: "u3ve.problem-atlas/1.0",
  source: { url: "synthetic://test", title: "Synthetic" },
  roots: ["ROOT"],
  nodes: [
    node("ROOT", "Root", "root", null, { depth: 0, path: ["Root"], layer: "meta" }),
    node("SEC", "Сеть и данные", "section", "ROOT", { depth: 1, path: ["Root", "Сеть и данные"], layer: "meta" }),
    node("STATE", "Оценка состояния сети", "problem", "SEC", { depth: 2, path: ["Root", "Сеть и данные", "Оценка состояния сети"],
      tags: ["state estimation", "наблюдаемость"], problem: "Оценка состояния сети по телеметрии и измерениям", inputs: ["телеметрия", "топология"], outputs: ["напряжения"], constraints: ["V в [0.9,1.1]"], metrics: ["невязка"], evidence: [{ title: "PMU" }] }),
    node("TELEM", "Неполнота телеметрии", "problem", "SEC", { depth: 2, path: ["Root", "Сеть и данные", "Неполнота телеметрии"],
      tags: ["телеметрия", "измерения"], problem: "Не хватает измерений для наблюдаемости распределительной сети", inputs: ["SCADA"], outputs: ["оценка полноты"], metrics: ["покрытие"], layer: "information" }),
    node("FORECAST", "Прогноз нагрузки домохозяйств", "problem", "SEC", { depth: 2, path: ["Root", "Сеть и данные", "Прогноз нагрузки домохозяйств"],
      tags: ["прогноз", "нагрузка"], problem: "Прогноз нагрузки домохозяйств", inputs: ["smart meter"], outputs: ["P_load"], metrics: ["MAE"] }),
    node("QUEUE", "Очередь на подключение", "problem", "SEC", { depth: 2, path: ["Root", "Сеть и данные", "Очередь на подключение"],
      tags: ["подключение", "пропускная способность"], problem: "Ограничение пропускной способности создаёт очередь на подключение", inputs: ["заявки"], outputs: ["время ожидания"], metrics: ["очередь"] }),
    node("DATA", "Качество данных", "problem", "SEC", { depth: 2, path: ["Root", "Сеть и данные", "Качество данных"],
      tags: ["данные", "пропуски"], problem: "Пропуски и ошибки в данных", inputs: ["ряды"], outputs: ["качество"], layer: "information" }),
    node("REG", "Регуляторная неопределённость", "problem", "SEC", { depth: 2, path: ["Root", "Сеть и данные", "Регуляторная неопределённость"],
      tags: ["регулирование", "тариф"], problem: "Неопределённость тарифного регулирования", inputs: ["нормы"], outputs: ["риски"], layer: "regulatory" })
  ],
  links: [
    { source: "STATE", target: "TELEM", kind: "tags+text", weight: 0.8 },
    { source: "FORECAST", target: "DATA", kind: "tags+text", weight: 0.7 },
    { source: "QUEUE", target: "FORECAST", kind: "text", weight: 0.3 }
  ]
};
var idx = PS.Ontology.buildIndex(atlas);
var prep = PS.Alignment.prepare(idx);

/* 1 · text and concepts */
ok(PS.Text.tokens("Оценка состояния сети").indexOf("@observability") >= 0, "phrase concept: state estimation -> observability");
ok(PS.Text.tokens("нагрузк").indexOf("@congestion") < 0, "short concept term does not fire inside an unrelated stem");
eq(PS.Text.stem("телеметрии"), PS.Text.stem("телеметрия"), "light stemmer merges case endings");

/* 2 · atlas validation and hierarchy */
eq(PS.Ontology.validateAtlas(atlas).ok, true, "synthetic atlas validates");
eq(idx.stats.problems, 6, "index counts problem nodes");
eq(PS.Ontology.ancestorIds(idx, "STATE").length, 2, "ancestor chain closes");
eq(PS.Ontology.depthDistance(idx, "STATE", "TELEM"), 2, "sibling distance is two edges");

/* 3 · alignment */
var a = PS.Alignment.align(idx, "Недостаточная наблюдаемость распределительной сети из-за неполной телеметрии", { prepared: prep });
ok(a.best && (a.best.nodeId === "STATE" || a.best.nodeId === "TELEM"), "alignment finds observability/telemetry", a.best && a.best.title);
ok(a.candidates.length > 0 && a.candidates[0].components && a.candidates[0].components.title != null, "alignment reports components");
var exact = PS.Alignment.align(idx, "Прогноз нагрузки домохозяйств", { prepared: prep });
eq(exact.best.nodeId, "FORECAST", "exact title match wins");
ok(exact.best.score > 0.5, "exact title clears the review bar", exact.best.score);
var weak = PS.Alignment.align(idx, "совершенно посторонняя проблема квантового интернета", { prepared: prep });
eq(weak.decision, "new-node", "weak query refuses to force a node");
ok(weak.proposal && weak.proposal.nearestParents.length > 0, "weak query proposes parents for a new node");

/* 4 · many-to-many instance ↔ canonical */
var pf = PS.Ontology.createPortfolio({ title: "Test", enterprise: "Firm", at: "2027-01-01T00:00:00Z" });
var r = PS.Portfolio.addInstance(pf, {
  title: "Наблюдаемость распределительной сети", statement: "Не хватает телеметрии", scope: "LV",
  profile: { similarity: 0.7, applicability: 8, importance: 6, impact: 7, urgency: 6, frequency: 7, confidence: 5, coverage: 4 },
  layer: "information", mathReadiness: "MR-1", mathNeeds: { variables: ["V"], data: ["PMU"] },
  evidence: [{ title: "pilot" }], canonicalNodeIds: ["STATE", "TELEM"], confirm: true
}, { at: "2027-01-01T00:00:00Z" });
pf = r.portfolio;
eq(pf.instances[0].canonicalNodeIds.length, 2, "one instance can align to two canonical nodes");
eq(pf.alignments.length, 2, "two alignment records are stored");
eq(PS.Ontology.validatePortfolio(pf, idx).ok, true, "portfolio validates");

/* 5 · separate axes */
var badProfile = PS.Ontology.validateProfile({ similarity: 70, importance: 6 });
eq(badProfile.ok, false, "similarity outside [0,1] is refused, not silently rescaled");
eq(badProfile.profile.similarity, 1, "out-of-range value is clamped for display");
ok(Math.abs(pf.instances[0].profile.importance - pf.instances[0].profile.similarity * 10) > 0.01, "importance is not derived from similarity");

/* 6 · duplicate and validation diagnostics */
var dup = PS.Portfolio.addInstance(pf, {
  title: "Дубль", statement: "Та же проблема", scope: "LV",
  profile: { similarity: 0.6, applicability: 5, importance: 5, impact: 5, urgency: 5, frequency: 5, confidence: 5, coverage: 5 },
  canonicalNodeIds: ["STATE"], confirm: true
}, { at: "2027-01-01T00:00:00Z" });
var dupDiag = PS.Ontology.validatePortfolio(dup.portfolio, idx).diagnostics.filter(function (d) { return d.code === "P-19"; });
ok(dupDiag.length >= 1, "same canonical node + scope raises a duplicate warning");

/* 7 · typed relations */
var r2 = PS.Portfolio.addInstance(pf, {
  title: "Ошибка прогноза", statement: "Прогноз ошибается", scope: "LV",
  profile: { similarity: 0.8, applicability: 7, importance: 6, impact: 6, urgency: 5, frequency: 6, confidence: 5, coverage: 5 },
  canonicalNodeIds: ["FORECAST"], confirm: true
}, { at: "2027-01-01T00:00:00Z" });
pf = r2.portfolio;
var badRel = PS.Portfolio.addRelation(pf, { source: pf.instances[0].id, target: pf.instances[1].id, type: "WAT", status: "proposed", origin: "engineer" });
eq(badRel.ok, false, "unknown relation type is refused");
var rel = PS.Portfolio.addRelation(pf, { source: pf.instances[0].id, target: pf.instances[1].id, type: "CAUSES", weight: 0.9, confidence: 0.8, status: "confirmed", origin: "engineer", evidence: [{ title: "workshop" }] }, { at: "2027-01-01T00:00:00Z" });
eq(rel.ok, true, "typed relation is accepted");
pf = rel.portfolio;
var relDup = PS.Portfolio.addRelation(pf, { source: pf.instances[0].id, target: pf.instances[1].id, type: "CAUSES", weight: 0.9, status: "confirmed", origin: "engineer" });
eq(relDup.ok, false, "duplicate relation is refused");

/* 8 · local and systemic priority */
var lp = PS.Ensemble.localPriority(pf.instances[0], PS.Ensemble.weights());
near(lp, 0.25 * 6 + 0.2 * 7 + 0.2 * 6 + 0.15 * 7 + 0.2 * 8, 1e-9, "local priority formula");
var sl = PS.Ensemble.systemicLocal(pf, PS.Ensemble.weights(), { lambda: 0.35 });
ok(sl[pf.instances[1].id].systemic > sl[pf.instances[1].id].local, "a caused problem gains systemic priority");
var rank = PS.Ensemble.rank(pf, { stability: false });
eq(rank.rows[0].instanceId, pf.instances[1].id, "systemic rank puts the affected problem first");
ok(rank.rows[0].systemic > rank.rows[0].local, "rank exposes the systemic contribution");

/* 9 · dependency direction */
var pf2 = PS.Portfolio.addRelation(pf, { source: pf.instances[1].id, target: pf.instances[0].id, type: "DEPENDS_ON", weight: 0.9, status: "confirmed", origin: "engineer" });
var edges = PS.Ensemble.influenceEdges(pf2.portfolio);
var dep = edges.filter(function (e) { return e.type === "DEPENDS_ON"; })[0];
eq(dep.from, pf.instances[0].id, "A depends on B means B influences A");
eq(dep.to, pf.instances[1].id, "dependency influence lands on A");

/* 10 · structure */
var st = PS.Ensemble.structure(pf);
eq(st.clusterCount, 1, "one connected cluster");
eq(st.isolated.length, 0, "no isolated instance in the pair");
eq(st.density, 1, "single edge density is one");
var cyc = PS.Portfolio.addRelation(pf, { source: pf.instances[1].id, target: pf.instances[0].id, type: "CAUSES", weight: 0.5, status: "proposed", origin: "ai" });
ok(PS.Ensemble.structure(cyc.portfolio).cycles.length >= 1, "causal cycle is reported");

/* 11 · tensor projection */
var t = PS.Ensemble.tensor(pf);
eq(t.nonzeros, 1, "one typed nonzero");
eq(t.shape[0], 2, "tensor shape follows instances");
var slice = PS.Ensemble.slice(t, "CAUSES");
eq(slice.v.length, 1, "CAUSES slice has one entry");
var m = PS.Ensemble.matricize(t, "CAUSES");
eq(m.matrix[0][1], 0.72, "matrix value is weight × confidence");
eq(m.matrix[1][0], 0, "matrix keeps direction");
var li = PS.Ensemble.layerIncidence(pf);
eq(li.layers.length, PS.Ontology.LAYERS.length, "layer incidence has every layer column");
eq(li.rows.length, 2, "layer incidence has a row per instance");

/* 12 · scenario */
var sc = PS.Ensemble.scenario(pf, { solve: [pf.instances[0].id] });
var affected = sc.rows.filter(function (x) { return x.instanceId === pf.instances[1].id; })[0];
ok(affected.delta < 0, "solving the cause reduces the consequence");
eq(sc.resolved.length, 1, "scenario names the solved problem");
ok(sc.assumptions.length >= 2, "scenario publishes its assumptions");

/* 13 · gates and traceability */
var g = PS.Gates.runAll(pf, idx);
ok(g.gates.length === 7, "seven engineering gates");
eq(g.gates[0].status, "conditional", "portfolio gate is conditional without an explicit fact per claim");
ok(g.next === "G-ATLAS-PORTFOLIO" || g.next === "G-PORTFOLIO-ENSEMBLE", "gate ordering points to the next blocked/conditional stage", g.next);
var tr = PS.Gates.traceability(pf);
ok(tr.diagnostics.some(function (d) { return d.code === "T-04"; }), "confirmed problem without requirement is reported");
var sk = PS.Gates.skeleton(pf, { at: "2027-01-01T00:00:00Z" });
eq(sk.trace.requirements.length, 2, "skeleton creates one draft requirement per confirmed problem");
eq(sk.trace.requirements[0].status, "draft", "skeleton is explicitly a draft");
ok(sk.trace.requirements[0].acceptance.length === 0, "skeleton does not invent acceptance criteria");

/* 14 · export determinism */
var e1 = PS.Export.artifact(pf, idx, { at: "2027-01-01T00:00:00Z" });
var e2 = PS.Export.artifact(JSON.parse(JSON.stringify(pf)), idx, { at: "2027-01-01T00:00:00Z" });
eq(e1.digest, e2.digest, "export digest is stable");
var md = PS.Export.report(pf, idx, { at: "2027-01-01T00:00:00Z" });
ok(md.indexOf("Портфель проблем") >= 0 && md.indexOf("Engineering gates") >= 0, "report contains portfolio and gates");

/* 15 · AI proposes, never confirms */
var ai = PS.AI.create().propose({ alignment: exact, node: exact.best.node, query: "Прогноз нагрузки", portfolio: pf });
eq(ai.ok, true, "offline assistant returns a proposal");
eq(ai.proposal.status, "proposed", "AI proposal is proposed, not confirmed");
eq(ai.proposal.origin, "ai", "AI origin is recorded");
ok(ai.proposal.caveat.length > 0, "AI proposal carries a caveat");
eq(ai.proposal.relationProposals.every(function (r) { return r.status === "proposed"; }), true, "AI relation proposals are never confirmed");

/* 16 · rejection memory and neighbors */
var rej = PS.Portfolio.decision(pf, { instanceId: pf.instances[1].id, action: "reject", reason: "не наш актив" }, { at: "2027-01-01T00:00:00Z" });
var nb = PS.Alignment.neighbors(idx, rej.portfolio, pf.instances[0].id, { prepared: prep });
ok(nb.candidates.every(function (c) { return c.nodeId !== "FORECAST"; }), "rejected canonical node is not suggested again");

/* 17 · demo slice, not the corpus */
var slicePath = path.join(ROOT, "data/atlas/problem-slice.json");
ok(fs.existsSync(slicePath), "demo slice exists");
var demo = JSON.parse(fs.readFileSync(slicePath, "utf8"));
eq(PS.Ontology.validateAtlas(demo).ok, true, "demo slice validates");
ok(demo.counts.problems > 100, "demo slice carries a problem layer", demo.counts.problems);
ok(demo.source && /atlas\.emd\.energy/.test(demo.source.url), "demo slice keeps its attribution");
var prod = ["assets/problem/alignment.js", "assets/problem/ensemble.js", "assets/problem/ontology.js"].map(function (f) { return fs.readFileSync(path.join(ROOT, f), "utf8"); }).join("\n");
ok(prod.indexOf("Nd344952e65") < 0 && prod.indexOf("N24152404e2") < 0, "production engine does not hardcode demo node ids");

console.log("poee: " + (checks - failed) + "/" + checks + " checks passed" + (failed ? " · FAILED " + failed : ""));
process.exit(failed ? 1 : 0);
