#!/usr/bin/env node
/* Gate for the Problem Ontology Engineering Environment.
   Synthetic atlas only: the corpus and the demo slice must not teach the engine
   its answers.  Run: node tools/poee-check.js */
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
var ROOT = path.resolve(__dirname, "..");
global.window = global;
["assets/problem/text.js", "assets/problem/relations.js", "assets/problem/ontology.js",
 "assets/problem/basis.js", "assets/problem/math-structures.js", "assets/problem/pocs.js",
 "assets/problem/prb.js", "assets/problem/ufkb.js", "assets/problem/pfsae.js",
 "assets/problem/alignment.js", "assets/problem/portfolio.js", "assets/problem/ensemble.js",
 "assets/problem/gates.js", "assets/problem/export.js", "assets/problem/import.js", "assets/problem/ai.js"].forEach(function (rel) {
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
var affected = rank.rows.filter(function (r) { return r.instanceId === pf.instances[1].id; })[0];
ok(affected.systemic > affected.local, "rank exposes the systemic contribution");
ok(affected.effect >= affected.local && affected.confidenceRank <= affected.local, "rank exposes elimination effect and confidence-adjusted view");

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



/* 18 · universal basis: eleven axes, fingerprint, coverage, vector */
eq(PS.Basis.AXES.length, 11, "basis exposes eleven descriptive axes");
eq(PS.Basis.normalizeTime("часы").r, 5, "time axis ranks hours");
eq(PS.Basis.normalizeTime("2026-01-01").date, true, "an effective date is marked, not treated as duration");
eq(PS.Basis.normalizeBasis({ yk: "core", trl: "4 / 5", trlLabel: "4 / 5" }).layer, "physical", "Atlas layer alias core maps to physical");
var bstate = PS.Basis.of(idx.byId.STATE);
eq(bstate.layer, "technological", "basis keeps the canonical layer");
ok(PS.Basis.fingerprint(idx.byId.STATE).l === "Оценка состояния сети", "fingerprint carries the canonical label");
ok(PS.Basis.coverage(idx.byId.STATE) > 0.5, "coverage reports passport completeness");
var bm = PS.Basis.matrix(pf, idx);
eq(bm.shape[1], 11, "B tensor has eleven columns");
eq(bm.rows.length, pf.instances.filter(function (x) { return x.status !== "rejected"; }).length, "B rows are active instances");
eq(PS.Basis.vector(pf.instances[0], idx.byId.STATE).length, 11, "instance vector has eleven coordinates");
var baseInst = pf.instances[0], baseNode = idx.byId[baseInst.canonicalNodeIds[0]];
var corrected = JSON.parse(JSON.stringify(pf));
corrected.instances[0].basis = JSON.parse(JSON.stringify(PS.Basis.basisOf(baseInst, baseNode)));
corrected.instances[0].basis.trl = 2; corrected.instances[0].basis.layer = "risk";
var vBefore = PS.Basis.vector(baseInst, baseNode), vAfter = PS.Basis.vector(corrected.instances[0], baseNode);
ok(vAfter[1] !== vBefore[1] && vAfter[6] !== vBefore[6], "instance basis correction reaches the B vector");
ok(PS.Basis.gaps(pf, idx).axes.length === 11, "basis gaps cover every axis");

/* 19 · rejected/deferred node registry, separate from instance status */
var rejNode = PS.Portfolio.rejectNode(pf, { node: "QUEUE", reason: "не наш актив" }, { at: "2027-01-01T00:00:00Z" });
eq(rejNode.ok, true, "rejectNode accepts a canonical node");
eq(PS.Portfolio.summary(rejNode.portfolio).rejectedNodes, 1, "summary counts rejected nodes");
ok(PS.Portfolio.isNodeRejected(rejNode.portfolio, "QUEUE"), "rejected node is remembered");
var defNode = PS.Portfolio.deferNode(rejNode.portfolio, { node: "REG", reason: "нужны нормы" }, { at: "2027-01-01T00:00:00Z" });
eq(PS.Portfolio.summary(defNode.portfolio).deferredNodes, 1, "summary counts deferred nodes");
eq(PS.Portfolio.reopenNode(defNode.portfolio, "QUEUE").portfolio.rejectedNodes.length, 0, "reopen removes the rejection");

/* 20 · readiness gates G1–G5 */
var ready = PS.Gates.readiness(pf, idx);
eq(ready.gates.length, 5, "five readiness gates");
eq(ready.gates.map(function (g) { return g.id; }).join(","), "G1,G2,G3,G4,G5", "readiness gate ids are stable");
ok(ready.gates.every(function (g) { return ["pass", "conditional", "blocked"].indexOf(g.status) >= 0; }), "readiness gate status is closed");

/* 21 · four ranking views */
var rk = PS.Ensemble.rank(pf, { stability: false });
ok(rk.rows.every(function (r) { return typeof r.effect === "number" && typeof r.confidenceRank === "number"; }), "ranking exposes E and confidence-adjusted R");

/* 22 · atlas.portfolio/0.1 interoperability */
var demoPath = path.join(ROOT, "data/atlas/atlas-portfolio-demo.json");
if (fs.existsSync(demoPath)) {
  var rawDemo = JSON.parse(fs.readFileSync(demoPath, "utf8"));
  var demoIdx = PS.Ontology.buildIndex(demo);
  var imported = PS.ImportPortfolio.normalize(rawDemo, demoIdx);
  eq(imported.portfolio.instances.length, 10, "prototype demo imports ten instances");
  eq(imported.portfolio.relations.length, 7, "prototype demo imports seven relations");
  eq(imported.portfolio.rejectedNodes.length, 1, "prototype demo keeps a rejected node");
  eq(imported.portfolio.deferredNodes.length, 1, "prototype demo keeps a deferred node");
  eq(imported.valid, true, "imported prototype portfolio validates");
  eq(PS.Basis.matrix(imported.portfolio, demoIdx).shape[1], 11, "imported instances keep the basis vector");
  var confRow = PS.Gates.readiness(imported.portfolio, demoIdx).gates[0].rows.filter(function (r) { return /уверенность/.test(r[0]); })[0];
  ok(confRow && confRow[1] !== "0%", "G1 reads confidence from the instance profile", confRow && confRow[1]);
}

/* 23 · mapping layer: problem-kind filter, facet breakdown, mapping type */
var a23 = PS.Alignment.align(idx, "Сеть и данные", { prepared: prep });
ok(a23.candidates.length > 0 && a23.candidates.every(function (c) { return c.kind === "problem"; }), "alignment excludes containers and data nodes by default");
ok(a23.candidates[0].facets && typeof a23.candidates[0].facets.object === "number", "alignment exposes facet breakdown");
ok(a23.candidates[0].coverage > 0 && a23.candidates[0].mappingType, "alignment exposes passport coverage and mapping type");
eq(PS.Ontology.MAPPING_TYPES.INSTANCE_OF, 1, "mapping types are a closed set");
eq(PS.Ontology.MATH_READINESS["MR-BLOCKED"], 1, "MR-BLOCKED is a first-class readiness state");

/* 24 · enterprise profile */
var profPf = PS.Ontology.createPortfolio({ title: "Profile", profile: { name: "Firm", domain: "DSO", assets: ["substation"] } });
eq(profPf.profile.name, "Firm", "enterprise profile is created with the portfolio");
var profUp = PS.Portfolio.updateProfile(profPf, { scale: "12k customers", dataSources: ["SCADA"] }, { at: "2027-01-01T00:00:00Z" });
eq(profUp.profile.scale, "12k customers", "profile update keeps new fields");
eq(profUp.profile.assets[0], "substation", "profile update preserves existing fields");

/* 25 · new-node proposal flywheel */
var prop = PS.Portfolio.addProposal(pf, { title: "Новый узел: телеметрия LV", parent: "SEC", origin: "ai" }, { at: "2027-01-01T00:00:00Z" });
eq(prop.ok, true, "new-node proposal is accepted");
eq(prop.proposal.mappingType, "NEW_NODE_PROPOSAL", "proposal carries the mapping type");
eq(PS.Portfolio.summary(prop.portfolio).proposals, 1, "summary counts proposals");
var propDec = PS.Portfolio.decideProposal(prop.portfolio, prop.proposal.id, "accepted", { at: "2027-01-01T00:00:00Z" });
eq(propDec.proposal.status, "accepted", "proposal can be accepted by a human");

/* 26 · atlas pinning and re-validation queue */
var pinned = PS.Portfolio.pinNodes(pf, idx, { at: "2027-01-01T00:00:00Z" });
ok(Object.keys(pinned.pins).length >= 2, "pins record every canonical node used by the portfolio");
var atlasV2 = JSON.parse(JSON.stringify(atlas));
atlasV2.nodes.forEach(function (n) { if (n.id === "STATE") n.version = 2; });
var idxV2 = PS.Ontology.buildIndex(atlasV2);
var drift = PS.Portfolio.checkDrift(pinned.portfolio, idxV2, { at: "2027-01-02T00:00:00Z" });
ok(drift.count >= 1 && drift.portfolio.revalidation.length >= 1, "changed canonical node enters the re-validation queue");

/* 27 · directional pressure and leverage */
var r27 = PS.Ensemble.rank(pf, { stability: false });
var cause27 = r27.rows.filter(function (x) { return x.instanceId === pf.instances[0].id; })[0];
var effect27 = r27.rows.filter(function (x) { return x.instanceId === pf.instances[1].id; })[0];
ok(cause27.leverage >= cause27.local, "leverage includes the problem's own pain");
ok(effect27.pressure > 0, "the caused problem carries incoming pressure");
ok(typeof cause27.pressure === "number" && typeof effect27.leverage === "number", "both directions are exposed");

/* 28 · MR-BLOCKED, prototype eligibility and signed audit shape */
var blockedPf = PS.Portfolio.addInstance(pf, {
  title: "Модель невозможна без измерений", statement: "Нет данных", scope: "LV",
  profile: { similarity: 0.6, applicability: 5, importance: 5, impact: 5, urgency: 5, frequency: 5, confidence: 5, coverage: 5 },
  mathReadiness: "MR-BLOCKED", canonicalNodeIds: ["STATE"], confirm: true
}, { at: "2027-01-01T00:00:00Z" });
eq(blockedPf.ok === undefined || blockedPf.portfolio.instances.length > 0, true, "MR-BLOCKED instance can be stored");
eq(PS.Ontology.validatePortfolio(blockedPf.portfolio, idx).ok, true, "portfolio with MR-BLOCKED validates");
eq(PS.Portfolio.summary(blockedPf.portfolio).math["MR-BLOCKED"], 1, "summary counts MR-BLOCKED");
var pe = PS.Gates.prototypeEligibility(pf, idx, { top: 2 });
eq(pe.checks.length, 6, "prototype eligibility has six checks");
eq(pe.verdict, "not-eligible", "demo portfolio is not prototype-eligible");
var audit = PS.Gates.auditArtifact(pf, idx, { signedBy: "auditor" });
ok(audit.portfolioHash && audit.verdict && audit.engineering.length === 7, "audit artifact carries hash, verdict and all gates");
var art28 = PS.Export.artifact(pf, idx, { at: "2027-01-01T00:00:00Z" });
ok(art28.prototypeEligibility && art28.audit, "export includes eligibility and audit artifact");

/* 29 · POCS: a typed 12-axis basis, not a flat vector */
eq(PS.POCS.AXES.length, 12, "POCS exposes twelve coordinate axes");
eq(PS.POCS.CATEGORIES.length, 12, "POCS exposes twelve metaphysical categories");
eq(PS.POCS.FOUNDATIONS.length, 6, "POCS exposes six foundations");
eq(PS.POCS.AXES.map(function (a) { return a.key; }).join(","), "ontic,system,phenomenon,causal,dynamic,context,function,constraint,epistemic,mathematical,value,transform", "POCS axis order is stable");
var paxisIds = PS.POCS.AXES.map(function (a) { return a.values.map(function (v) { return a.key + ":" + v.id; }).join(","); }).join("|");
ok(paxisIds.length > 1000, "POCS axes carry closed value dictionaries");
var ppos = PS.POCS.position(pf.instances[0], idx.byId.STATE, { portfolio: pf });
eq(Object.keys(ppos.coordinates).length, 12, "position has one coordinate per axis");
ok(ppos.coordinates.ontic.values.length > 0 && ppos.coordinates.phenomenon.values.length > 0, "position infers ontic and phenomenon values");
ok(ppos.unknowns.every(function (k) { return PS.POCS.AXIS_BY_KEY[k]; }), "unknowns refer to real axes");
var pempty = PS.POCS.emptyCoordinates();
ok(pempty.ontic.unknown === true && pempty.ontic.values.length === 0, "unknown is explicit and distinct from zero");
eq(PS.POCS.validate({ ontic: { values: ["NOT_A_VALUE"] } }).ok, false, "unknown POCS value is rejected");
eq(PS.POCS.validate({ nope: { values: [] } }).ok, false, "unknown POCS axis is rejected");

/* 30 · explicit correction and partial POCS persistence */
var correctedPocs = JSON.parse(JSON.stringify(pf));
correctedPocs.instances[0].pocs = { coordinates: { ontic: { values: ["EMERGENT_PATHOLOGY"], source: "engineer", confidence: 0.9 } } };
var cpos = PS.POCS.position(correctedPocs.instances[0], idx.byId.STATE, { portfolio: correctedPocs });
eq(cpos.coordinates.ontic.values[0], "EMERGENT_PATHOLOGY", "engineer correction overrides inferred coordinate");
eq(cpos.coordinates.phenomenon.values.length > 0, true, "uncorrected axes remain inferred");
var pocsUp = PS.Portfolio.updatePocs(pf, pf.instances[0].id, { coordinates: { ontic: { values: ["GOAL_CONFLICT"], source: "engineer" } } }, { at: "2027-01-01T00:00:00Z" });
eq(pocsUp.ok, true, "updatePocs accepts a partial coordinate patch");
eq(pocsUp.portfolio.instances[0].pocs.coordinates.ontic.values[0], "GOAL_CONFLICT", "updatePocs stores the correction");
eq(Object.keys(pocsUp.portfolio.instances[0].pocs.coordinates).length, 1, "updatePocs does not freeze inferred axes");

/* 31 · multiple metrics: similarity, compatibility and causality are separate */
var pmath = PS.POCS.similarity(ppos, ppos, { profile: "mathematical" });
near(pmath.score, 1, 1e-9, "a problem is fully similar to itself");
var pmech = PS.POCS.similarity(ppos, cpos, { profile: "mechanistic" });
ok(pmech.score >= 0 && pmech.score <= 1 && pmech.note.indexOf("не доказывает") >= 0, "mechanistic similarity is bounded and caveated");
var pcmp = PS.POCS.compatibility(ppos, cpos);
ok(pcmp.note.indexOf("не доказывает") >= 0, "compatibility is not advertised as causality");
eq(PS.MathStructures.compatibility("LP", "MILP").compatible, true, "LP and MILP are structurally compatible with a warning");
ok(PS.MathStructures.compatibility("ODE", "LP").blockers.length >= 1, "static LP and dynamic ODE have a structural blocker");
ok(PS.MathStructures.detect(idx.byId.STATE, { mathematical: { values: [] } }).candidates.indexOf("STATE_ESTIMATION") >= 0, "state estimation is detected from the node text");

/* 32 · basis quality, gaps and POCS-aware export */
var pq = PS.POCS.quality(pf, idx);
eq(pq.profile.length, 12, "basis quality exposes twelve criteria");
ok(pq.profile.every(function (c) { return ["pass", "partial", "gap"].indexOf(c.status) >= 0; }), "quality status is a closed set");
ok(pq.note.indexOf("не одна истина") >= 0, "quality is not collapsed to one score");
eq(PS.POCS.gaps(pf, idx).axes.length, 12, "POCS gaps cover all axes");
var artP = PS.Export.artifact(pf, idx, { at: "2027-01-01T00:00:00Z" });
ok(artP.pocs && artP.pocs.matrix.shape[1] === 12 && artP.pocs.quality.profile.length === 12, "export carries POCS matrix and quality");
eq(artP.portfolio.basis.schema, "u3ve.problem-basis-space/1.0", "portfolio carries the PBS metadata");
eq(artP.portfolio.basis.ontology, "POCS-0.1", "PBS names its POCS version");
var rankPocs = PS.Ensemble.rank(pf, { stability: false, index: idx });
ok(rankPocs.rows.length > 0 && rankPocs.rows[0].pocsCoverage != null, "ranking exposes POCS coverage without replacing the priority profile");

/* 33 · PRB: ontological basis, not another classifier */
eq(PS.PRB.CATEGORIES.length, 16, "PRB exposes sixteen fundamental categories");
eq(PS.PRB.DDD.length, 10, "DDD exposes ten developmental constructs");
eq(PS.PRB.DISTINCTIONS.length, 10, "PRB carries ten machine-checkable distinctions");
eq(PS.PRB.COMPONENTS.length, 9, "problem representation has Sa,Sd,Delta,G,N,C,B,T,E");
eq(PS.PRB.CATEGORIES.map(function (c) { return c.id; }).join(","), "ENTITY,PROPERTY,STATE,PROCESS,EVENT,RELATION,STRUCTURE,MECHANISM,CONDITION,CONSTRAINT,FUNCTION,GOAL,NORM,RESOURCE,POTENTIAL,BOUNDARY", "PRB category order is stable");
var prb0 = PS.PRB.position(pf.instances[0], idx.byId.STATE, { portfolio: pf });
eq(prb0.schema, "u3ve.prb-problem/1.0", "PRB position has a versioned schema");
eq(Object.keys(prb0.components).length, 9, "PRB reconstructs all nine problem components");
ok(prb0.unknowns.every(function (k) { return PS.PRB.COMPONENTS.some(function (c) { return c.key === k; }); }), "PRB unknowns are explicit component keys");
ok(prb0.grammar && prb0.grammar.diagnostics.length > 0, "PRB exposes grammar diagnostics");
var prbBad = PS.PRB.validate({ schema: "u3ve.prb-problem/1.0", categories: ["NOT_A_CATEGORY"], graph: { edges: [] } });
eq(prbBad.ok, false, "unknown PRB category is rejected");

/* 34 · UFKB: FTP, levels, patterns, operators, vocabulary */
eq(PS.UFKB.LEVELS.length, 8, "UFKB exposes eight formal levels");
ok(PS.UFKB.THEORIES.length >= 50, "UFKB carries a substantive theory passport registry");
ok(PS.UFKB.THEORIES.every(function (t) { return t.id && t.name && t.formalObjects.length && t.limitations.length && t.composableWith; }), "every theory has a formal passport");
eq(PS.UFKB.PATTERNS.length, 16, "UFKB exposes sixteen formal structural patterns");
eq(PS.UFKB.OPERATORS.length, 21, "operator registry has twenty-one formal operations");
eq(PS.UFKB.PRIMITIVES.length, 28, "universal formal vocabulary has twenty-eight primitives");
eq(PS.UFKB.FIT_KEYS.length, 7, "alignment exposes seven fit criteria");
eq(PS.UFKB.REGISTRIES.length, 6, "six registries are separated");
eq(PS.UFKB.STATUS_LADDER.join(","), "POTENTIAL_MATCH,STRUCTURALLY_MATCHED,ASSUMPTIONS_CHECKED,DATA_READY,MODEL_CONSTRUCTED,MODEL_VALIDATED,CONTEXT_VALIDATED", "status ladder is ordered and closed");
ok(PS.UFKB.THEORY_BY_ID["MATH.GRAPH_THEORY"].limitations.indexOf("не доказывает причинность") >= 0, "theory passport states a real limitation");

/* 35 · structural signature has fourteen groups and is not a model */
var demoPortfolioPath = path.join(ROOT, "data/atlas/problem-demo-portfolio.json");
var dualPf = JSON.parse(fs.readFileSync(demoPortfolioPath, "utf8"));
var dualIdx = PS.Ontology.buildIndex(demo);
var dualNode = (dualPf.instances[0].canonicalNodeIds || []).map(function (id) { return dualIdx.byId[id]; }).filter(Boolean)[0];
var dualPos = PS.PFSAE.position(dualPf.instances[0], dualNode, { portfolio: dualPf });
eq(dualPos.schema, "u3ve.pfsae-position/1.0", "PFSAE position has a versioned schema");
eq(dualPos.signature.groups.length, 14, "structural signature exposes fourteen groups");
ok(dualPos.signature.note.indexOf("не модель") >= 0, "signature explicitly denies being a model");
eq(dualPos.alignment.candidates.length, PS.UFKB.PATTERNS.length, "every pattern is scored, not silently filtered");
ok(dualPos.alignment.candidates.every(function (c) { return Object.keys(c.fits).length === 7; }), "every candidate exposes seven fit values");
ok(dualPos.alignment.candidates.some(function (c) { return c.status === "STRUCTURALLY_MATCHED"; }), "at least one pattern reaches structural match");
ok(dualPos.alignment.candidates.some(function (c) { return c.status === "INCOMPATIBLE"; }), "hard incompatibilities are visible, not averaged away");

/* 36 · hard preconditions and B -> A feedback */
var noResources = { schema: "u3ve.problem-structural-signature/1.0", groups: PS.PFSAE.GROUPS.map(function (g) { return { key: g.key, present: g.key !== "resources", strength: g.key === "resources" ? 0 : 0.8 }; }), observability: "UNKNOWN" };
var hard = PS.UFKB.alignPattern(dualPos.prb, noResources, PS.UFKB.PATTERN_BY_ID["FP.CONSTRAINED.ALLOCATION"]);
ok(hard.blockers.length >= 1 && hard.status === "INCOMPATIBLE", "missing resources makes allocation incompatible");
var fb = PS.PFSAE.feedback(dualPos.prb, dualPos.signature, dualPos.alignment, dualPos.gaps);
eq(fb.direction, "B_TO_A", "feedback has an explicit B to A direction");
ok(fb.questions.length === 0 || fb.questions.every(function (q) { return q.action === "REVISE_PRB"; }), "every feedback question returns to PRB");

/* 37 · engineer acceptance is persisted as a hypothesis, never as a model */
var pfsPatch = PS.Portfolio.updatePfsae(dualPf, dualPf.instances[0].id, {
  acceptedPatternId: "FP.STATE.ESTIMATION",
  rejectedPatternIds: [],
  signature: { observability: { present: true, strength: 0.7 } }
}, { at: "2027-01-01T00:00:00Z" });
eq(pfsPatch.ok, true, "updatePfsae accepts a typed engineer patch");
eq(pfsPatch.portfolio.instances[0].pfsae.acceptedPatternId, "FP.STATE.ESTIMATION", "accepted pattern is stored");
eq(PS.PFSAE.validatePatch({ acceptedPatternId: "NOPE" }).ok, false, "unknown accepted pattern is rejected");
eq(PS.Ontology.validatePortfolio(pfsPatch.portfolio, dualIdx).ok, true, "portfolio with PFSAE patch validates");
var pfsPos = PS.PFSAE.position(pfsPatch.portfolio.instances[0], dualNode, { portfolio: pfsPatch.portfolio });
ok(pfsPos.alignment.candidates.some(function (c) { return c.engineerAccepted; }), "engineer acceptance is visible in the position");
ok(pfsPos.status === "POSITIONED" || pfsPos.status === "NEEDS_RECONSTRUCTION", "position has a closed status");

/* 38 · dual-basis export and readiness */
var dualArt = PS.Export.artifact(dualPf, dualIdx, { at: "2027-01-01T00:00:00Z" });
ok(dualArt.dualBasis && dualArt.dualBasis.portfolio.rows.length === dualPf.instances.length, "export carries one PFSAE row per instance");
eq(dualArt.dualBasis.alignments.schema, "u3ve.alignment-registry/1.0", "export carries the Formal Alignment Registry");
ok(dualArt.dualBasis.alignments.count >= 16, "alignment registry records every candidate, including blocked ones");
eq(dualArt.dualBasis.ufkb.fitKeys.length, 7, "export carries the seven fit keys");
eq(dualArt.dualBasis.prb.categories.length, 16, "export carries the PRB categories");
eq(dualArt.dualBasis.ufkb.registries.length, 6, "export carries six registries");
var dualMd = PS.Export.report(dualPf, dualIdx, { at: "2027-01-01T00:00:00Z" });
ok(dualMd.indexOf("PRB × UFKB") >= 0 && dualMd.indexOf("не доказательство модели") >= 0, "Markdown report includes the dual basis and its caveat");
ok(dualArt.dualBasis.portfolio.note.indexOf("не являются построенными моделями") >= 0, "export does not claim constructed models");

console.log("poee: " + (checks - failed) + "/" + checks + " checks passed" + (failed ? " · FAILED " + failed : ""));
process.exit(failed ? 1 : 0);
