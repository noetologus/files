import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

globalThis.window = globalThis;
for (const file of [
  "assets/domain/fnv1a.js",
  "assets/domain/canonical-json.js",
  "assets/domain/handoff.js",
  "assets/adapters/storage-local.js",
  "assets/adapters/transfer-local.js",
  "assets/solver/solver-handoff.js",
  "ope_engine_v03.js",
  "assets/basis/registry-data.js",
  "assets/basis/catalog-data.js",
  "assets/basis/fallback-nodes.js",
  "assets/basis/basis-core.js",
  "assets/basis/basis-general.js",
  "assets/basis/basis-weights.js",
  "assets/basis/basis-units.js",
  "assets/basis/basis-ope.js",
  "assets/basis/basis-atlas.js",
  "assets/basis/basis-store.js",
  "assets/basis/basis-export.js",
  "assets/basis/basis-aggregate.js",
  "assets/basis/basis-positioning.js",
  "assets/basis/basis-positions.js",
  "assets/basis/basis-discovery.js",
  "assets/basis/basis-composition.js",
  "assets/basis/basis-candidate.js",
  "assets/basis/basis-topology.js",
  "assets/basis/basis-bundle.js",
  "assets/basis/basis-assembly.js",
  "assets/application/stand-bundle.js",
  "assets/basis/basis-twin.js",
  "assets/basis/basis-demo.js",
  "assets/atlas/atlas-portfolio.js"
]) {
  vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
}

const C = globalThis.U3VE.BasisCore;
const UN = globalThis.U3VE.BasisUnits;
const O = globalThis.U3VE.BasisOPE;
const A = globalThis.U3VE.BasisAtlas;
const ST = globalThis.U3VE.BasisStore;
const DM = globalThis.U3VE.BasisDemo;
const AG = globalThis.U3VE.BasisAggregate;
const DSC = globalThis.U3VE.BasisDiscovery;
const POS = globalThis.U3VE.BasisPositioning;
const PZ = globalThis.U3VE.BasisPositions;
const GEN = globalThis.U3VE.BasisGeneral;
const WT = globalThis.U3VE.BasisWeights;
const CMP = globalThis.U3VE.BasisComposition;
const CAND = globalThis.U3VE.BasisCandidate;
const TP = globalThis.U3VE.BasisTopology;
const BD = globalThis.U3VE.BasisBundle;
const ASM = globalThis.U3VE.BasisAssembly;
const SB = globalThis.U3VE.StandBundle;
const TW = globalThis.U3VE.BasisTwin;
const REG = globalThis.U3VE.BasisRegistryData;
const AP = globalThis.U3VE.AtlasPortfolio;
const EX = globalThis.U3VE.BasisExport;
const NOW = "2027-01-02T10:00:00.000Z";

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok  " + name); }
  catch (e) { console.error("  FAIL " + name); throw e; }
}
function memStorage() {
  const m = Object.create(null);
  return {
    getItem(k) { return k in m ? m[k] : null; },
    setItem(k, v) { m[k] = String(v); },
    removeItem(k) { delete m[k]; }
  };
}
function basketWith(n) {
  const b = C.newBasket({ id: "b-test", title: "Test", org: "Org", now: NOW, policy: { minInstances: 1 } });
  for (let i = 0; i < n; i++) {
    const node = { i: "N" + i, l: "Node " + i, b: "Block", y: "tech", t: "задача", tags: ["t" + i], series: [] };
    const inst = C.newInstance(node, { id: "pi-" + i, now: NOW });
    b.instances.push(inst);
  }
  return b;
}
function fillScores(inst) {
  for (const a of C.AXES) assert.equal(C.setScore(inst, a, 3, "basis", NOW).ok, true);
}

console.log("basis: unit");

test("eight axes", () => assert.equal(C.AXES.length, 8));
test("score 4 requires a basis", () => {
  const b = basketWith(1), i = b.instances[0];
  assert.equal(C.setScore(i, "importance", 5, "", NOW).code, "E-SCORE-BASIS");
  assert.equal(C.setScore(i, "importance", 5, "written", NOW).ok, true);
  assert.equal(C.setScore(i, "importance", 6, "written", NOW).code, "E-SCORE-VALUE");
});
test("score save is atomic and audited", () => {
  const b = basketWith(1), i = b.instances[0];
  C.setScore(i, "importance", 2, "old", NOW);
  const bad = C.setScores(b, i.id, { importance: { value: 4, basis: "new" }, urgency: { value: 5, basis: "" } }, { now: NOW, actor: "engineer" });
  assert.equal(bad.code, "E-SCORE-BASIS");
  assert.equal(i.scores.importance.value, 2);
  assert.equal(i.scores.urgency.value, null);
  const ok = C.setScores(b, i.id, { importance: { value: 4, basis: "new" }, urgency: { value: 5, basis: "quarter" } }, { now: NOW, actor: "engineer" });
  assert.equal(ok.ok, true);
  assert.equal(i.scores.importance.value, 4);
  assert.equal(i.scores.urgency.value, 5);
  assert.equal(b.audit.filter((a) => a.action === "set-score").length, 2);
});
test("summary update is audited", () => {
  const b = basketWith(1), i = b.instances[0];
  assert.equal(C.updateInstance(b, i.id, { owner: "Owner", status: "bogus" }, { now: NOW }).code, "E-INSTANCE-STATUS");
  assert.equal(C.updateInstance(b, i.id, { owner: "Owner", comment: "Context" }, { now: NOW, actor: "engineer" }).ok, true);
  assert.equal(i.owner, "Owner");
  assert.ok(b.audit.some((a) => a.action === "update-instance" && a.target === i.id));
});
test("pareto front excludes dominated rows", () => {
  const b = basketWith(3);
  const [a, c, d] = b.instances;
  for (const axis of C.AXES) { C.setScore(a, axis, 5, "x", NOW); C.setScore(c, axis, 3, "x", NOW); C.setScore(d, axis, 4, "x", NOW); }
  assert.deepEqual(C.paretoFront(b.instances), [a.id]);
});
test("lexicographic puts null last", () => {
  const b = basketWith(2);
  C.setScore(b.instances[0], "importance", 2, "", NOW);
  C.setScore(b.instances[1], "importance", 5, "x", NOW);
  assert.equal(C.lexicographic(b.instances, ["importance"])[0].id, b.instances[1].id);
});
test("neighbour candidates are deterministic and explain themselves", () => {
  const node = { i: "N1", l: "Offshore wind connection", b: "Grid", y: "tech", t: "задача", tags: ["wind", "grid"], series: ["s1"] };
  const cat = [node,
    { i: "N2", l: "Offshore wind grid", b: "Grid", y: "tech", t: "задача", tags: ["wind"], series: ["s1"] },
    { i: "N3", l: "Retail tariff", b: "Market", y: "metric", t: "метрика", tags: ["price"], series: [] }];
  const a = C.neighbourCandidates(node, cat, { limit: 12 });
  const b = C.neighbourCandidates(node, cat, { limit: 12 });
  assert.deepEqual(a, b);
  assert.equal(a[0].nodeId, "N2");
  assert.ok(a[0].reasons.length >= 2);
});
test("gap key is stable", () => {
  const q = { trigger: "dimension_gap", target: "D8", text: "Need measurements" };
  assert.equal(C.gapKey(q), C.gapKey(Object.assign({}, q)));
});
test("causal gate finds a path", () => {
  const b = basketWith(1), i = b.instances[0];
  i.record = { goals: [{ variable: "y" }], causes: [{ from: "x", to: "y", sign: 1 }], interventions: [{ affects: ["x"] }] };
  assert.equal(C.causalCheck(i).state, "pass");
  i.record.causes = [];
  assert.equal(C.causalCheck(i).state, "fail");
});

console.log("basis: catalog & OPE");

const catalogData = await A.load(globalThis.U3VE.BasisCatalogData);
test("catalog decodes 2274 nodes", () => assert.equal(catalogData.nodes.length, 2274));
test("catalog search finds flexibility", () => assert.ok(A.search(catalogData.nodes, "гибкость").length >= 1));
test("OPE positions a real node", () => {
  const node = catalogData.nodes.find((n) => n.i === "N2G04");
  const r = O.positionNode(node, REG);
  assert.equal(r.ok, true);
  assert.ok(["POSITIONED", "NEEDS_RECONSTRUCTION"].includes(r.positioning.status));
  assert.equal(r.positioning.alignment.theories.length, 70);
  assert.ok(r.positioning.questions.count > 0);
});

console.log("basis: units");

test("explicit units are parsed with boundaries", () => {
  assert.deepEqual(UN.parse("Тяговые подстанции и баланс 15 kV AC").units.map((u) => u.unit), ["kV"]);
  assert.deepEqual(UN.parse("Тариф €/MWh и доля 10 %").units.map((u) => u.unit), ["EUR/MWh", "%"]);
});
test("unit parser does not turn letters into units", () => {
  assert.deepEqual(UN.parse("AC and DC are not units").units, []);
  assert.deepEqual(UN.parse("P_i = V_i sum").units, []);
});
test("formula unit uses an exact symbol cue", () => {
  assert.equal(UN.unitForFormula({ title: "Мощность подстанции и доля рекуперации", tex: "P_{\\mathrm{sub}}(t)=..." }).unit, "MW");
  assert.equal(UN.unitForFormula({ title: "Энергия тяги и возврат при торможении", tex: "E_{\\mathrm{tract}}=..." }).unit, "MWh");
  assert.equal(UN.unitForFormula({ title: "Формула цены баланса", tex: "p^{imb}_t=..." }).unit, "EUR/MWh");
  assert.equal(UN.unitForFormula({ title: "Индексы надёжности и недоставленная энергия", tex: "\\mathrm{SAIDI}=..." }).unit, "h");
  assert.equal(UN.unitForFormula({ title: "Неизвестная величина", tex: "x=y+1" }), null);
});
test("engineer unit is explicit and audited", () => {
  const b = basketWith(1), i = b.instances[0];
  i.record = { states: [{ id: "s1", scale: "numeric", unit: null }, { id: "s2", scale: "numeric", unit: "MW" }] };
  assert.equal(UN.coverage(i.record).complete, false);
  assert.equal(C.setRecordUnit(b, i.id, "s1", "", { now: NOW, actor: "engineer" }).code, "E-UNIT");
  assert.equal(C.setRecordUnit(b, i.id, "s1", "customer", { now: NOW, actor: "engineer" }).code, "E-UNIT-UNKNOWN");
  assert.equal(UN.isKnownUnit("EUR/MWh"), true);
  assert.equal(UN.isKnownUnit("customer"), false);
  const r = C.setRecordUnit(b, i.id, "s1", "MW", { now: NOW, actor: "engineer" });
  assert.equal(r.ok, true);
  assert.equal(i.record.states[0].unit, "MW");
  assert.equal(i.record.states[0].unitSource, "engineer");
  assert.equal(UN.coverage(i.record).complete, true);
  assert.ok(b.audit.some((a) => a.action === "set-unit" && a.target === i.id));
  assert.equal(C.setRecordUnit(b, i.id, "missing", "MW", { now: NOW }).code, "E-UNIT-STATE");
});
test("enrichRecord fills only evidenced units", () => {
  const rec = { states: [
    { id: "s1", scale: "numeric", unit: null, src: "atlas:math" },
    { id: "s2", scale: "numeric", unit: null, src: "atlas:math" },
    { id: "s3", scale: "numeric", unit: null, src: "atlas:math" }
  ], norms: [], unknowns: [{ what: "переменные и единицы величин формул" }] };
  const node = { math: [
    { title: "Мощность подстанции", tex: "P_{\\mathrm{sub}}=..." },
    { title: "Энергия тяги", tex: "E_{\\mathrm{tract}}=..." },
    { title: "Неизвестная величина", tex: "x=y+1" }
  ] };
  const r = UN.enrichRecord(rec, node);
  assert.equal(r.ok, true);
  assert.equal(r.filled, 2);
  assert.equal(r.skipped, 1);
  assert.equal(rec.states[0].unit, "MW");
  assert.equal(rec.states[1].unit, "MWh");
  assert.equal(rec.states[2].unit, null);
  assert.equal(rec.unitEvidence.schema, UN.SCHEMA);
});
test("OPE positioning carries unit evidence", () => {
  const node = catalogData.nodes.find((n) => n.i === "NC1015");
  const r = O.positionNode(node, REG);
  assert.equal(r.ok, true);
  assert.ok(r.units && r.units.filled > 0, "at least one explicit unit");
  assert.ok(r.record.states.some((s) => s.unit), "record has a unit");
});

console.log("basis: demo basket");

const demo = DM.build(catalogData.nodes, REG, { now: NOW });
test("demo builds three instances", () => assert.equal(demo.basket.instances.length, 3));
test("demo instances reach MR-2", () => assert.deepEqual(demo.basket.instances.map((i) => i.gates.mr), ["MR-2", "MR-2", "MR-2"]));
test("demo carries unit evidence without invention", () => {
  const e = demo.basket.instances[0].unitEvidence;
  assert.equal(e.schema, UN.SCHEMA);
  assert.ok(e.filled >= 0 && e.skipped >= 0);
});
test("demo basket is sealable", () => assert.equal(demo.evaluation.sealable, true));
test("demo closes 24 neighbours", () => assert.equal(demo.evaluation.analytics.closure.discovered, 24));
test("demo has nine rejections", () => assert.equal(demo.basket.rejections.length, 9));
test("demo covers three target blocks", () => assert.equal(Object.keys(demo.evaluation.analytics.byBlock).length, 3));

console.log("basis: seal & export");

const sealed = C.sealBasket(demo.basket, { now: NOW, actor: "test", catalogIndex: A.index(catalogData.nodes) });
test("seal succeeds", () => assert.equal(sealed.ok, true));
test("seal increments revision", () => assert.equal(sealed.basket.revision, 2));
test("seal writes a verifiable digest", () => assert.equal(C.verifyDigest(sealed.basket), true));
test("sealed basket refuses edits", () => {
  const inst = C.newInstance({ i: "NX", l: "X" }, { now: NOW });
  assert.equal(C.addInstance(sealed.basket, inst, { now: NOW }).code, "E-SEALED");
});
test("unseal requires a reason", () => assert.equal(C.unsealBasket(sealed.basket, "", { now: NOW }).code, "E-SEALED"));
test("unseal restores draft", () => assert.equal(C.unsealBasket(sealed.basket, "review", { now: NOW }).basket.status, "draft"));

const portfolio = C.exportPortfolio(sealed.basket);
test("portfolio schema and items", () => {
  assert.equal(portfolio.schema, "atlas.portfolio/1.0");
  assert.equal(portfolio.items.length, 3);
  assert.equal(portfolio.items[0].nodeId, "N2G04");
  assert.ok(portfolio.items[0].ports.length >= 3);
});
const brief = C.exportBrief(sealed.basket, sealed.basket.instances[0]);
test("brief schema, ports, requirements", () => {
  assert.equal(brief.schema, "u3ve.basis.brief/1.0");
  assert.ok(brief.ports.length >= 3);
  assert.ok(brief.requirements.length >= 1);
  assert.equal(brief.scores.importance, 5);
});
const text = C.solverText(sealed.basket, sealed.basket.instances[0]);
test("solver text carries params and the problem", () => {
  assert.ok(text.includes("@param P_demand"));
  assert.ok(text.includes("Гибкость и управление"));
  assert.ok(text.includes("Уравнения не построены"));
});

console.log("basis: evidence");

const report = {
  schema: "u3ve.solver.report/1.0",
  payload: {
    meta: { model: "synthesis:model-1" },
    result: { status: "optimal", certificate: { digest: "fnv1a-64:0123456789abcdef", verified: true, ok: true, engine: { id: "builtin" } } }
  }
};
test("solver report maps to evidence", () => {
  const r = C.evidenceFromReport(report, { instanceId: "pi-001", now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.evidence.digest, "fnv1a-64:0123456789abcdef");
  assert.equal(r.evidence.verified, true);
});
test("evidence without digest is rejected", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  const bad = { schema: "u3ve.basis.evidence/1.0", instanceId: "pi-001", verified: true };
  assert.equal(C.applyEvidence(b, "pi-001", bad, { now: NOW }).code, "E-EVIDENCE");
});
test("verified evidence is accepted and gates recompute", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  const ev = C.evidenceFromReport(report, { instanceId: "pi-001", now: NOW }).evidence;
  const r = C.applyEvidence(b, "pi-001", ev, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.instance.evidence.length, 1);
  assert.equal(r.gates.items.find((g) => g.id === "G-EVID").state, "pass");
});

console.log("basis: gates & storage");

test("a single-instance basket fails B-MULTI", () => {
  const b = basketWith(1);
  b.policy.minInstances = 2;
  fillScores(b.instances[0]);
  b.instances[0].neighboursExploredAt = NOW;
  const ev = C.evaluateBasket(b, {});
  assert.equal(ev.items.find((g) => g.id === "B-MULTI").state, "fail");
});
test("a numeric port without unit warns G-PORT", () => {
  const b = basketWith(1), i = b.instances[0];
  fillScores(i);
  i.ports = [C.newPort({ direction: "in", symbol: "a", unit: "" }), C.newPort({ direction: "out", symbol: "b", unit: "" })];
  const g = C.evaluateInstance(i, b, {}).items.find((x) => x.id === "G-PORT");
  assert.equal(g.state, "warn");
});
test("reject without reason fails", () => {
  const b = basketWith(2);
  assert.equal(C.setNeighbourDecision(b, "pi-0", "N1", "reject", "", { now: NOW }).code, "E-NEIGH-REASON");
});
test("reject lands in the registry and reconsider restores the frontier", () => {
  const b = basketWith(2);
  assert.equal(C.setNeighbourDecision(b, "pi-0", "N1", "reject", "вне границ", { now: NOW, nodeLabel: "Node 1" }).ok, true);
  assert.equal(b.rejections.length, 1);
  assert.equal(b.instances[0].neighbours.N1.state, "reject");
  const rej = b.rejections[0];
  assert.equal(C.reconsiderRejection(b, rej.id, { now: NOW, reason: "вернули" }).ok, true);
  assert.equal(rej.state, "reconsidered");
  assert.equal(b.instances[0].neighbours.N1, undefined);
});
test("defer and request-data keep a reason", () => {
  const b = basketWith(2);
  assert.equal(C.setNeighbourDecision(b, "pi-0", "N1", "defer", "нужны данные", { now: NOW }).ok, true);
  assert.equal(C.setNeighbourDecision(b, "pi-0", "N1", "request-data", "нет ряда", { now: NOW }).ok, true);
  assert.equal(b.instances[0].neighbours.N1.state, "request-data");
  assert.equal(b.instances[0].dataRequests.length, 1);
});
test("portfolio carries rejections and requirements", () => {
  const p = C.exportPortfolio(sealed.basket);
  assert.equal(p.rejections.length, demo.basket.rejections.length);
  assert.equal(p.requirements.length, demo.basket.requirements.length);
});
test("portfolio import adds nodes, requirements and rejections", () => {
  const p = C.exportPortfolio(demo.basket);
  const target = C.newBasket({ id: "import-test", title: "Import", org: "Org", now: NOW });
  const r = C.importPortfolio(target, p, { catalogIndex: A.index(catalogData.nodes), now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.added.length, p.items.length);
  assert.equal(target.instances.length, p.items.length);
  assert.equal(target.requirements.length, p.requirements.length);
  assert.equal(target.rejections.length, p.rejections.length);
  assert.equal(target.instances[0].scores.importance.value, p.items[0].scores.importance);
  assert.equal(target.atlasPortfolio.id, p.id);
  assert.equal(target.atlasPortfolio.revision, p.revision);
});
test("portfolio import skips an already present node", () => {
  const p = C.exportPortfolio(demo.basket);
  const target = C.newBasket({ id: "import-test-2", title: "Import", org: "Org", now: NOW });
  assert.equal(C.importPortfolio(target, p, { now: NOW }).ok, true);
  const again = C.importPortfolio(target, p, { now: NOW });
  assert.equal(again.ok, true);
  assert.equal(again.added.length, 0);
  assert.equal(again.skipped.length, p.items.length);
});
test("portfolio import rejects a foreign schema and a sealed basis", () => {
  const target = C.newBasket({ id: "import-test-3", title: "Import", org: "Org", now: NOW });
  assert.equal(C.importPortfolio(target, { schema: "other/1.0", items: [] }, { now: NOW }).code, "E-SCHEMA");
  assert.equal(C.importPortfolio(sealed.basket, C.exportPortfolio(demo.basket), { now: NOW }).code, "E-SEALED");
});
test("aggregate is one object, not a queue of nodes", () => {
  const r = AG.analyze(demo.basket, { now: NOW, registry: REG });
  assert.equal(r.ok, true);
  const a = r.aggregate;
  assert.equal(a.schema, AG.SCHEMA);
  assert.equal(a.provenance.members.length, 3);
  assert.ok(a.structure.clusters.length >= 1);
  assert.equal(a.structure.simplicial.betti.length, 3);
  assert.equal(a.structure.matroid.rank, 3);
  assert.ok(a.right.reachable > 0);
  assert.ok(a.left.coordinates.total >= 16);
  assert.ok(a.digest.startsWith("fnv1a-64:"));
  assert.equal(AG.nature(a), "aggregate");
  assert.equal(AG.summary(a).nature, "aggregate");
  assert.equal(AG.nature(null), "portfolio");
});
test("unknown dimensions are not averaged as zero", () => {
  const b = C.newBasket({ id: "agg-unknown", title: "Unknown", org: "Org", now: NOW });
  b.instances.push(C.newInstance({ i: "N1", l: "No positioning", b: "B", y: "tech", t: "x" }, { id: "pi-unknown", now: NOW }));
  const a = AG.analyze(b, { now: NOW, registry: REG }).aggregate;
  assert.equal(a.left.dims.D1.max, null);
  assert.equal(a.left.dims.D1.mean, null);
  assert.equal(a.left.dims.D1.unknown, 1);
  assert.equal(a.left.dims.D1.covered, false);
});
test("aggregate is deterministic", () => {
  const a = AG.analyze(demo.basket, { now: NOW, registry: REG }).aggregate;
  const b = AG.analyze(demo.basket, { now: NOW, registry: REG }).aggregate;
  assert.equal(a.digest, b.digest);
});
test("specialised nodes produce an emergent theory", () => {
  const b = C.newBasket({ id: "agg-emergent", title: "Emergent", org: "Org", now: NOW, policy: { minInstances: 2 } });
  function put(id, dims, features) {
    const inst = C.newInstance({ i: "N" + id, l: "Node " + id, b: "Block", y: "tech", t: "задача", tags: ["t" + id] }, { id: "pi-" + id, now: NOW });
    inst.positioning = { signature: { dims: dims, features: features, klir: 2, time: "static", uncertainty: "det" }, alignment: { theories: [], patterns: [] }, diagnostics: [], questions: { count: 0, questions: [] } };
    b.instances.push(inst);
  }
  put("a", { D2: 0.8, D6: 0.8 }, { objects: { present: true, level: 0.5 }, states: { present: true, level: 0.5 } });
  put("b", { D7: 0.8 }, { objects: { present: true, level: 0.5 }, states: { present: true, level: 0.5 } });
  const a = AG.analyze(b, { now: NOW, registry: REG }).aggregate;
  assert.ok(a.emergence.emergentTheories.includes("O.LP"));
  assert.equal(a.right.theories.find((t) => t.id === "O.LP").emergent, true);
  assert.ok(a.right.emergent >= 1);
});
test("requirement closure has a closed left/right pair", () => {
  const a = AG.analyze(demo.basket, { now: NOW, registry: REG }).aggregate;
  assert.ok(Array.isArray(a.correspondence.requirementClosure.leftClosed));
  assert.ok(a.correspondence.requirementClosure.fixedPoints.length >= 1);
  assert.ok(a.correspondence.requirementClosure.rightClosed.length > 0);
});
test("aggregate markdown carries the aggregate contract", () => {
  const a = AG.analyze(demo.basket, { now: NOW, registry: REG }).aggregate;
  const md = AG.toMarkdown(a);
  assert.ok(md.includes("Агрегат базиса"));
  assert.ok(md.includes("Эмерджентные теории"));
});
test("ensemble is one object with coverage and typed structure", () => {
  const a = AG.analyze(demo.basket, { now: NOW, registry: REG }).aggregate;
  const r = DSC.ensemble(demo.basket, { now: NOW, aggregate: a });
  assert.equal(r.ok, true);
  assert.equal(r.ensemble.schema, DSC.ENSEMBLE_SCHEMA);
  assert.equal(r.ensemble.members.length, 3);
  assert.ok(r.ensemble.coverage.prb.covered.length > 0);
  assert.ok(Array.isArray(r.ensemble.structure.components));
});
test("individual basis is a candidate, never a proof", () => {
  const a = AG.analyze(demo.basket, { now: NOW, registry: REG }).aggregate;
  const r = DSC.individualBasis(demo.basket, { now: NOW, aggregate: a });
  assert.equal(r.ok, true);
  assert.ok(["candidate", "heuristic"].includes(r.basis.status));
  assert.notEqual(r.basis.status, "formally_validated");
  assert.ok(r.basis.coverage.ratio >= 0);
});
test("readiness is a vector, not a single score", () => {
  const a = AG.analyze(demo.basket, { now: NOW, registry: REG }).aggregate;
  const r = DSC.readiness(demo.basket, { now: NOW, aggregate: a });
  assert.equal(r.ok, true);
  assert.equal(r.readiness.schema, DSC.READINESS_SCHEMA);
  assert.equal(Object.keys(r.readiness.dimensions).length, 10);
  assert.equal(typeof r.readiness.dimensions.problem_definition.status, "string");
});
test("discovery candidates are hypotheses and are not auto-added", () => {
  const a = AG.analyze(demo.basket, { now: NOW, registry: REG }).aggregate;
  const r = DSC.discovery(demo.basket, { now: NOW, aggregate: a });
  assert.equal(r.ok, true);
  assert.ok(Array.isArray(r.discovery.items));
  r.discovery.items.forEach((x) => assert.equal(x.hypothesis, true));
  assert.equal(demo.basket.instances.length, 3);
});
test("lenses and positions are computed views", () => {
  const b = C.newBasket({ id: "lens-test", title: "Lens", org: "Org", now: NOW });
  const inst = C.newInstance({ i: "N1", l: "Lens", b: "B", y: "tech", t: "x" }, { id: "pi-lens", now: NOW });
  b.instances.push(inst);
  C.setEprpContext(b, { enterprise: { name: "Org" }, scope: { departments: ["Grid"] } }, { now: NOW });
  const e = C.eprpOf(b);
  const l = POS.lensView(e, "pi-lens", "ontological", { instance: inst });
  assert.equal(l.ok, true);
  assert.equal(l.schema, POS.LENS_SCHEMA);
  assert.equal(l.id, "ontological");
  const p = POS.positionFor(e, "pi-lens", { instance: inst });
  assert.equal(p.schema, POS.POSITION_SCHEMA);
  assert.equal(Object.keys(p.lenses).length, 8);
});
test("portfolio items keep block and layer for Atlas intake", () => {
  const p = C.exportPortfolio(demo.basket);
  assert.ok(p.items[0].block);
  assert.ok(p.items[0].layer);
});
test("storage adapter accepts the port interface, not only raw localStorage", () => {
  const mem = Object.create(null);
  const port = { available: true, get(k) { return k in mem ? mem[k] : null; }, set(k, v) { mem[k] = String(v); return true; }, remove(k) { delete mem[k]; return true; } };
  const st = ST.create({ storage: port, now: () => NOW });
  assert.equal(st.available, true);
  assert.equal(st.save(demo.basket).ok, true);
  assert.equal(st.load().ok, true);
});
test("storage round-trip preserves digest", () => {
  const st = ST.create({ storage: memStorage(), now: () => NOW });
  assert.equal(st.save(sealed.basket).ok, true);
  const loaded = st.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.basket.id, sealed.basket.id);
  assert.equal(C.verifyDigest(loaded.basket), true);
});
test("storage refuses a corrupted digest", () => {
  const mem = memStorage();
  const st = ST.create({ storage: mem, now: () => NOW });
  const bad = JSON.parse(JSON.stringify(sealed.basket));
  bad.digest = "fnv1a-64:0000000000000000";
  mem.setItem(st.key, JSON.stringify(bad));
  assert.equal(st.load().code, "E-DIGEST");
});
test("shape validation accepts the demo", () => assert.equal(C.validateShape(demo.basket).ok, true));
test("migration fills a v0 object", () => {
  const old = { id: "old", instances: [{ id: "pi", canonical: { nodeId: "N1" } }] };
  const r = C.migrate(old);
  assert.equal(r.ok, true);
  assert.equal(r.basket.schema, C.SCHEMA);
  assert.equal(r.basket.instances[0].scores.importance.value, null);
});

test("Atlas accepts the EPRP handoff envelope", () => {
  const h = C.exportEprpHandoff(demo.basket, { now: NOW });
  assert.equal(h.ok, true);
  assert.equal(AP.validateEprp(h.handoff).ok, true);
  assert.equal(AP.validateEprp({ schema: "atlas.portfolio/1.0" }).ok, false);
  assert.equal(AP.validateEprp({ schema: "u3ve.eprp.handoff/1.0", context: {}, selection: { selected: [] } }).ok, false);
});
test("EPRP can be imported back from the Atlas key", () => {
  const h = C.exportEprpHandoff(demo.basket, { now: NOW });
  assert.equal(h.ok, true);
  const old = globalThis.localStorage;
  globalThis.localStorage = { getItem(k) { return k === "u3ve.atlas.eprp" ? JSON.stringify(h.handoff) : null; } };
  const dst = C.newBasket({ id: "atlas-return", now: NOW });
  dst.instances = demo.basket.instances.map((x) => JSON.parse(JSON.stringify(x)));
  const r = EX.importEprpFromAtlas(dst, { now: NOW });
  globalThis.localStorage = old;
  assert.equal(r.ok, true);
  assert.equal(C.eprpOf(dst).importedFrom.sourceBasisId, demo.basket.id);
  assert.equal(C.validateEprp(dst).ok, true);
});
test("Atlas accepts the firm twin envelope", () => {
  const r = TW.build(demo.basket, { now: NOW, registry: REG });
  assert.equal(r.ok, true);
  assert.equal(AP.validateTwin(r.twin).ok, true);
  assert.equal(AP.validateTwin({ schema: "u3ve.firm.twin/1.0" }).ok, false);
  const oldDoc = globalThis.document;
  const oldStore = globalThis.localStorage;
  const store = {};
  globalThis.document = { querySelector() { return null; } };
  globalThis.localStorage = { getItem(k) { return store[k] || null; }, setItem(k, v) { store[k] = v; }, removeItem(k) { delete store[k]; } };
  const a = AP.acceptTwin(r.twin, { open: false });
  assert.equal(a.ok, true);
  assert.equal(AP.twin().identity.id, r.twin.identity.id);
  assert.ok(store["u3ve.atlas.twin"]);
  globalThis.document = oldDoc;
  globalThis.localStorage = oldStore;
});
test("EPRP handoff keeps the aggregate basis and provenance", () => {
  const agg = AG.analyze(demo.basket, { now: NOW, registry: REG }).aggregate;
  const h = C.exportEprpHandoff(demo.basket, { now: NOW, aggregate: agg });
  assert.equal(h.ok, true);
  assert.equal(h.handoff.positions.ensemble.schema, "u3ve.eprp.ensemble/1.0");
  assert.equal(h.handoff.provenance.sourceBasisId, demo.basket.id);
  assert.ok(h.handoff.variables.length > 0);
});

test("general basis is a versioned left/right contract", () => {
  const r = GEN.build(REG, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.general.schema, "u3ve.basis.general/1.0");
  assert.equal(GEN.validate(r.general).ok, true);
  assert.equal(r.general.left.dimensions.length, 10);
  assert.equal(r.general.right.theories.length, 70);
  assert.equal(r.general.right.patterns.length, 27);
  assert.ok(r.general.digest.startsWith("fnv1a-64:"));
  const later = GEN.build(REG, { now: "2027-01-03T00:00:00.000Z" });
  assert.equal(later.general.digest, r.general.digest, "general digest is not clock-dependent");
});
test("weights keep eight axes and never collapse", () => {
  const r = WT.build(demo.basket, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(WT.validate(r.weights).ok, true);
  assert.equal(r.weights.members.length, 3);
  assert.equal(r.weights.members[0].vector.similarity, 5);
  assert.equal(r.weights.score, undefined);
  assert.equal(r.weights.weight, undefined);
  assert.equal(r.weights.policy.collapse, false);
  const channels = WT.edgeChannels(r.weights, r.weights.members[0].id, r.weights.members[1].id);
  assert.equal(channels.importance.known, true);
  assert.ok("importance" in channels);
});
test("aggregate edges carry weight channels", () => {
  const a = AG.analyze(demo.basket, { now: NOW, registry: REG }).aggregate;
  assert.ok(a.weights, "aggregate carries the weighted basis");
  assert.equal(a.weights.schema, "u3ve.basis.weights/1.0");
  assert.ok(a.structure.graph.edges.some((e) => e.channels && e.channels.importance));
  assert.equal(AG.summary(a).weights.collapse, false);
  assert.ok(a.weighted.byBlock.groups, "weighted block profile exists");
  assert.ok(a.weighted.byLayer.groups, "weighted layer profile exists");
  assert.equal(a.weighted.byBlock.collapse, false);
});
test("selected position is separate from global", () => {
  const r = DSC.selectedPosition(demo.basket, demo.basket.instances[0].id, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.selectedPosition.schema, "u3ve.eprp.selected-position/1.0");
  assert.equal(r.selectedPosition.status, "inside");
  assert.ok(r.selectedPosition.match);
  assert.ok(r.selectedPosition.coverage.dims.total >= 1);
  assert.ok(demo.basket.instances[0].positioning, "global position is still stored separately");
});
test("composition separates one-model candidates from coexistence", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "composition-test";
  b.status = "draft";
  const rel = POS.newRelation({ type: "DEPENDS_ON", sourceId: b.instances[0].id, targetId: b.instances[1].id, epistemicStatus: "reported", now: NOW });
  assert.equal(C.addRelation(b, rel, { now: NOW }).ok, true);
  const r = CMP.build(b, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(CMP.validate(r.composition).ok, true);
  assert.equal(r.composition.components.length, 1);
  assert.deepEqual(r.composition.components[0].members, [b.instances[0].id, b.instances[1].id].sort());
  assert.ok(r.composition.coexist.length >= 1);
});
test("model candidates carry ports, blockers and no equations", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "candidate-test";
  b.status = "draft";
  const rel = POS.newRelation({ type: "DEPENDS_ON", sourceId: b.instances[0].id, targetId: b.instances[1].id, epistemicStatus: "reported", now: NOW });
  C.addRelation(b, rel, { now: NOW });
  const r = CAND.build(b, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(CAND.validate(r.candidates).ok, true);
  assert.equal(r.candidates.candidates.length, 1);
  const c = r.candidates.candidates[0];
  assert.equal(c.members.length, 2);
  assert.equal(c.proof, "structural-only");
  assert.ok(c.modelDrafts.every((d) => d.text.includes("Уравнения не построены")));
  assert.equal(r.candidates.summary.candidates, 1);
  assert.ok(r.candidates.summary.ports >= 0);
});
test("topology keeps unmodeled problems explicit", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "topology-empty";
  b.status = "draft";
  const r = TP.build(b, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(TP.validate(r.topology).ok, true);
  assert.equal(r.topology.models.length, 0);
  assert.equal(r.topology.unmodeled.length, 3);
  assert.equal(r.topology.summary.traced, 0);
});
test("topology builds a traceable model unit", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "topology-unit";
  b.status = "draft";
  const rel = POS.newRelation({ type: "DEPENDS_ON", sourceId: b.instances[0].id, targetId: b.instances[1].id, epistemicStatus: "reported", now: NOW });
  C.addRelation(b, rel, { now: NOW });
  const r = TP.build(b, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(TP.validate(r.topology).ok, true);
  assert.equal(r.topology.models.length, 1);
  const m = r.topology.models[0];
  assert.equal(m.members.length, 2);
  assert.ok(m.atlasNodeIds.length >= 1);
  assert.ok(m.requirementIds.length >= 1);
  assert.equal(r.topology.standaloneModels.length, 1);
  assert.equal(r.topology.summary.traced, 1);
  assert.ok(r.topology.digest.startsWith("fnv1a-64:"));
});
test("topology blocks a cross-model edge without an interface", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "topology-blocked";
  b.status = "draft";
  const copy = JSON.parse(JSON.stringify(b.instances[2]));
  copy.id = "pi-copy";
  copy.canonical.nodeId = "N-COPY";
  copy.canonical.label = "Копия тарифа";
  copy.title = "Копия тарифа";
  copy.gates = Object.assign({}, copy.gates, { mr: "MR-2" });
  copy.ports = [];
  C.addInstance(b, copy, { now: NOW });
  C.addRelation(b, POS.newRelation({ type: "DEPENDS_ON", sourceId: b.instances[0].id, targetId: b.instances[1].id, epistemicStatus: "reported", now: NOW }), { now: NOW });
  C.addRelation(b, POS.newRelation({ type: "DEPENDS_ON", sourceId: b.instances[2].id, targetId: copy.id, epistemicStatus: "reported", now: NOW }), { now: NOW });
  C.addRelation(b, POS.newRelation({ type: "PART_OF", sourceId: b.instances[0].id, targetId: b.instances[2].id, epistemicStatus: "reported", now: NOW }), { now: NOW });
  const r = TP.build(b, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(TP.validate(r.topology).ok, true);
  assert.equal(r.topology.models.length, 2);
  assert.ok(r.topology.edges.some((e) => e.status === "blocked"));
  assert.ok(r.topology.gaps.some((g) => g.code === "E-INTERFACE-MISSING"));
  assert.ok(r.topology.groups.some((g) => g.status === "blocked"));
});
test("topology matches a compatible hierarchy interface", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "topology-hierarchy";
  b.status = "draft";
  b.instances[1].ports = [C.newPort({ symbol: "link", name: "Связь", direction: "out", unit: "MW", scale: "absolute" })];
  b.instances[1].positioning.signature.time = "static";
  b.instances[2].ports = [C.newPort({ symbol: "link", name: "Связь", direction: "in", unit: "MW", scale: "absolute" })];
  const copy = JSON.parse(JSON.stringify(b.instances[2]));
  copy.id = "pi-copy-h";
  copy.canonical.nodeId = "N-COPY-H";
  copy.canonical.label = "Копия иерархии";
  copy.title = "Копия иерархии";
  copy.gates = Object.assign({}, copy.gates, { mr: "MR-2" });
  copy.ports = [];
  C.addInstance(b, copy, { now: NOW });
  C.addRelation(b, POS.newRelation({ type: "DEPENDS_ON", sourceId: b.instances[0].id, targetId: b.instances[1].id, epistemicStatus: "reported", now: NOW }), { now: NOW });
  C.addRelation(b, POS.newRelation({ type: "DEPENDS_ON", sourceId: b.instances[2].id, targetId: copy.id, epistemicStatus: "reported", now: NOW }), { now: NOW });
  C.addRelation(b, POS.newRelation({ type: "PART_OF", sourceId: b.instances[0].id, targetId: b.instances[2].id, epistemicStatus: "reported", now: NOW }), { now: NOW });
  const r = TP.build(b, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(TP.validate(r.topology).ok, true);
  assert.equal(r.topology.models.length, 2);
  assert.equal(r.topology.hierarchy.length, 1);
  assert.equal(r.topology.interfaces.length, 1);
  assert.equal(r.topology.interfaces[0].status, "compatible");
  assert.equal(r.topology.edges[0].status, "active");
  assert.equal(r.topology.groups.length, 1);
  assert.equal(r.topology.groups[0].kind, "hierarchical");
  assert.equal(r.topology.groups[0].status, "coupled");
  const bad = JSON.parse(JSON.stringify(r.topology));
  bad.interfaces[0].unit.to = "kW";
  bad.interfaces[0].adapter = null;
  bad.digest = "";
  const v = TP.validate(bad);
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => e.includes("adapter")));
});
test("bundle packages drafts without inventing equations", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "bundle-unit";
  b.status = "draft";
  C.addRelation(b, POS.newRelation({ type: "DEPENDS_ON", sourceId: b.instances[0].id, targetId: b.instances[1].id, epistemicStatus: "reported", now: NOW }), { now: NOW });
  const r = BD.build(b, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(BD.validate(r.bundle).ok, true);
  assert.equal(r.bundle.models.length, 1);
  assert.equal(r.bundle.models[0].equations, "not-built");
  assert.equal(r.bundle.models[0].drafts.length, 2);
  assert.equal(r.bundle.summary.equations, "not-built");
  assert.ok(r.bundle.digest.startsWith("fnv1a-64:"));
});
test("Stand accepts a bundle without promoting drafts to equations", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "stand-bundle-unit";
  b.status = "draft";
  C.addRelation(b, POS.newRelation({ type: "DEPENDS_ON", sourceId: b.instances[0].id, targetId: b.instances[1].id, epistemicStatus: "reported", now: NOW }), { now: NOW });
  const r = BD.build(b, { now: NOW });
  assert.equal(r.ok, true);
  const s = SB.ingest(r.bundle);
  assert.equal(s.ok, true);
  assert.equal(s.summary.equations, "not-built");
  const m = SB.models(r.bundle)[0];
  assert.equal(SB.draftText(m, m.drafts[0].memberId).length > 0, true);
  const meta = SB.solverMeta(r.bundle, m, m.drafts[0]);
  assert.equal(meta.equations, "not-built");
  assert.equal(meta.modelId, m.id);
  assert.equal(meta.atlasNodeIds.length > 0, true);
  assert.equal(SB.ingest({ schema: "wrong" }).ok, false);
});
test("Stand attaches a Solver certificate to the exact draft", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "stand-evidence-unit";
  b.status = "draft";
  C.addRelation(b, POS.newRelation({ type: "DEPENDS_ON", sourceId: b.instances[0].id, targetId: b.instances[1].id, epistemicStatus: "reported", now: NOW }), { now: NOW });
  const built = BD.build(b, { now: NOW });
  const bundle = built.bundle;
  const model = SB.models(bundle)[0];
  const draft = model.drafts[0];
  const store = {};
  const old = globalThis.localStorage;
  globalThis.localStorage = { getItem(k) { return store[k] || null; }, setItem(k, v) { store[k] = v; }, removeItem(k) { delete store[k]; } };
  try {
    const report = {
      schema: "u3ve.solver.report/1.0",
      meta: { bundleId: bundle.identity.id, modelId: model.id, memberId: draft.memberId, atlasNodeIds: model.atlasNodeIds, requirementIds: model.requirementIds },
      result: { status: "solved", engine: { id: "builtin" }, certificate: { verdict: "verified", digest: "abc", ok: true } }
    };
    const saved = SB.saveEvidence(report);
    assert.equal(saved.ok, true);
    const ev = SB.evidenceFor(bundle, model.id, draft.memberId);
    assert.equal(ev.certificate.digest, "abc");
    assert.equal(ev.atlasNodeIds.length, model.atlasNodeIds.length);
    assert.equal(SB.saveEvidence({ schema: "u3ve.solver.report/1.0", meta: {}, result: {} }).ok, false);
  } finally { globalThis.localStorage = old; }
});
test("composition refuses a candidate below MR-2", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "composition-mr-test";
  b.status = "draft";
  b.instances[1].gates = Object.assign({}, b.instances[1].gates, { mr: "MR-1" });
  const rel = POS.newRelation({ type: "DEPENDS_ON", sourceId: b.instances[0].id, targetId: b.instances[1].id, epistemicStatus: "reported", now: NOW });
  C.addRelation(b, rel, { now: NOW });
  const r = CMP.build(b, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.composition.components.length, 0);
  assert.ok(r.composition.blocked.some((p) => p.reasons.some((x) => x.startsWith("below-MR-2"))));
  assert.equal(r.composition.summary.belowMaturity, 1);
});
test("firm twin binds all four contracts", () => {
  const r = TW.build(demo.basket, { now: NOW, registry: REG });
  assert.equal(r.ok, true);
  assert.equal(r.twin.schema, "u3ve.firm.twin/1.0");
  assert.equal(TW.validate(r.twin).ok, true);
  assert.equal(r.twin.instances.length, 3);
  assert.equal(r.twin.basis.general.schema, "u3ve.basis.general/1.0");
  assert.equal(r.twin.basis.weights.schema, "u3ve.basis.weights/1.0");
  assert.equal(r.twin.basis.aggregate.schema, AG.SCHEMA);
  assert.equal(r.twin.basis.composition.schema, CMP.SCHEMA);
  assert.equal(r.twin.basis.aggregate.schema, AG.SCHEMA);
  assert.ok(r.twin.composition.members[0].weights, "composition members keep their weight vector");
  assert.equal(r.twin.positions.selected.inside, 3);
  assert.ok(r.twin.digest.startsWith("fnv1a-64:"));
});
test("group assembly joins drafts and refuses unsafe merges", () => {
  const bundle = {
    schema: "u3ve.model.bundle/1.0",
    policy: { schema: "u3ve.model.bundle.policy/1.0", equations: "not-built" },
    identity: { id: "bundle-assembly", topologyId: "top-assembly", twinId: null },
    models: [{
      id: "mu-a", status: "draft", proof: "structural-only", equations: "not-built",
      members: ["pi-a"], atlasNodeIds: ["N-A"], requirementIds: ["REQ-A"], mr: "MR-2", modelable: true,
      ports: { inputs: [], outputs: [{ symbol: "x", direction: "out", unit: "kW", scale: "ratio" }], parameters: [], conflicts: [] },
      drafts: [{ memberId: "pi-a", text: "@param x = 1 unit=kW\n# draft A" }], digest: ""
    }, {
      id: "mu-b", status: "draft", proof: "structural-only", equations: "not-built",
      members: ["pi-b"], atlasNodeIds: ["N-B"], requirementIds: ["REQ-B"], mr: "MR-2", modelable: true,
      ports: { inputs: [{ symbol: "x", direction: "in", unit: "kW", scale: "ratio" }], outputs: [], parameters: [], conflicts: [] },
      drafts: [{ memberId: "pi-b", text: "@param x = 1 unit=kW\n# draft B" }], digest: ""
    }],
    interfaces: [{ id: "if-assembly", symbol: "x", fromModelId: "mu-a", fromPort: "x", toModelId: "mu-b", toPort: "x", status: "compatible", unit: { from: "kW", to: "kW" }, scale: { from: "ratio", to: "ratio" }, direction: { from: "out", to: "in" } }], edges: [], hierarchy: [], portfolio: [],
    groups: [{ id: "mg-assembly", kind: "coupled", status: "coupled", modelIds: ["mu-a", "mu-b"], interfaceIds: ["if-assembly"], atlasNodeIds: [], requirementIds: [] }],
    standaloneModels: [], unmodeled: [], conflicts: [], gaps: [], digest: ""
  };
  const r = ASM.build(bundle, "mg-assembly");
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.assembly.schema, "u3ve.model.assembly/1.0");
  assert.equal(r.assembly.ready, true, JSON.stringify(r.assembly.blockers));
  assert.equal(r.assembly.models.length, 2);
  assert.ok(r.assembly.warnings.some((w) => w.code === "E-ASSEMBLY-NO-EQUATIONS"));
  assert.match(r.assembly.text, /# GROUP mg-assembly/);
  assert.equal(ASM.validate(r.assembly).ok, true);
  assert.equal(ASM.build(bundle, "missing").ok, false);
  const bad = JSON.parse(JSON.stringify(r.assembly)); bad.ready = true; bad.blockers.push({ code: "X", message: "x" });
  assert.equal(ASM.validate(bad).ok, false);
  const variant = (mut) => { const x = JSON.parse(JSON.stringify(bundle)); mut(x); return ASM.build(x, "mg-assembly").assembly; };
  const noIf = variant((x) => { x.groups[0].interfaceIds = []; });
  assert.equal(noIf.ready, false);
  assert.ok(noIf.blockers.some((b) => b.code === "E-ASSEMBLY-NO-INTERFACE"));
  const scope = variant((x) => { x.interfaces[0].fromModelId = "mu-z"; });
  assert.ok(scope.blockers.some((b) => b.code === "E-ASSEMBLY-INTERFACE-SCOPE"));
  const missing = variant((x) => { x.interfaces[0].toPort = "missing"; });
  assert.ok(missing.blockers.some((b) => b.code === "E-ASSEMBLY-PORT-MISSING"));
  const unit = variant((x) => { x.interfaces[0].unit.to = "MW"; });
  assert.ok(unit.blockers.some((b) => b.code === "E-ASSEMBLY-UNIT"));
  assert.equal(unit.unitCheck[0].ok, false);
  const tw = TW.build(demo.basket, { now: NOW, registry: REG, assemblies: [r.assembly] });
  assert.equal(tw.twin.assemblies.total, 1);
  assert.equal(tw.twin.assemblies.ready, 1);
  assert.equal(tw.twin.assemblies.items[0].groupId, "mg-assembly");
  assert.equal(TW.validate(tw.twin).ok, true);
  assert.match(TW.toMarkdown(tw.twin), /Сборки групп/);
});
test("firm twin indexes Solver evidence by instance", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  const inst = b.instances[0];
  const report = { schema: "u3ve.solver.report/1.0", meta: { model: "mu-twin-evidence" }, result: { status: "solved", certificate: { digest: "cert-abc", ok: true, verified: true, engine: { id: "builtin" } } } };
  assert.equal(C.applyEvidence(b, inst.id, report, { now: NOW }).ok, true);
  const r = TW.build(b, { now: NOW, registry: REG });
  assert.equal(r.ok, true);
  assert.equal(r.twin.evidence.schema, "u3ve.firm.twin.evidence/1.0");
  assert.equal(r.twin.evidence.total, 1);
  assert.equal(r.twin.evidence.verified, 1);
  assert.equal(r.twin.evidence.items[0].instanceId, inst.id);
  assert.equal(r.twin.evidence.items[0].modelRef, "mu-twin-evidence");
  assert.equal(r.twin.instances[0].evidence.length, 1);
  assert.equal(TW.validate(r.twin).ok, true);
  assert.match(TW.toMarkdown(r.twin), /## Доказательства/);
  assert.equal(TW.summary(r.twin).evidence.verified, 1);
});

test("created basis is derived from an ensemble and stored", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "positions-created"; b.status = "draft"; b.bases = [];
  const ids = b.instances.slice(0, 2).map((i) => i.id);
  const d = PZ.derive(b, ids, { now: NOW, name: "Гибкость и сеть" });
  assert.equal(d.ok, true);
  assert.equal(d.basis.schema, PZ.BASIS_SCHEMA);
  assert.equal(PZ.validateBasis(d.basis).ok, true);
  assert.deepEqual(d.basis.seed.instanceIds, ids);
  assert.ok(d.basis.definition.dimensions.length >= 1);
  assert.ok(d.basis.definition.theories.every((t) => t.required === false));
  assert.equal(C.addCreatedBasis(b, d.basis, { now: NOW, actor: "test" }).ok, true);
  assert.equal(b.bases.length, 1);
  assert.equal(C.findCreatedBasis(b, d.basis.id).name, "Гибкость и сеть");
  assert.ok((b.audit || []).some((a) => a.action === "add-created-basis"));
  assert.equal(C.addCreatedBasis(b, d.basis, { now: NOW }).ok, false, "duplicate id is refused");
});

test("positioning binds general, weighted, created and reality views", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "positions-full"; b.status = "draft"; b.bases = [];
  const d = PZ.derive(b, b.instances.slice(0, 2).map((i) => i.id), { now: NOW, name: "Базис позиции" });
  assert.equal(C.addCreatedBasis(b, d.basis, { now: NOW }).ok, true);
  const r = PZ.position(b, { now: NOW, registry: REG });
  assert.equal(r.ok, true);
  assert.equal(r.position.schema, "u3ve.eprp.positioning/1.0");
  assert.equal(r.position.general.dimensions.length, 10);
  assert.equal(r.position.weighted.axes.length, 8);
  assert.equal(r.position.weighted.collapse, false);
  assert.equal(r.position.created.total, 1);
  assert.equal(r.position.created.bases[0].schema, "u3ve.basis.created.position/1.0");
  assert.equal(r.position.reality.counts.contradictions, 0);
  assert.equal(r.position.score, undefined);
  assert.equal(r.position.weight, undefined);
  assert.ok(r.position.digest.startsWith("fnv1a-64:"));
  assert.equal(PZ.summary(r.position).general.total, 10);
  assert.equal(AP.validatePositions(r.position).ok, true);
  assert.match(PZ.toMarkdown(r.position), /Созидаемые базисы/);
  const later = PZ.position(b, { now: "2027-01-02T11:00:00.000Z", registry: REG });
  assert.equal(later.position.digest, r.position.digest, "digest does not depend on the clock");
});

test("created basis separates inside, boundary, outside, blocked and unknown", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "positions-states"; b.status = "draft"; b.bases = [];
  const first = b.instances[0].id;
  const d = PZ.derive(b, [first], { now: NOW, name: "Один узел" });
  assert.equal(d.ok, true);
  assert.equal(C.addCreatedBasis(b, d.basis, { now: NOW }).ok, true);
  const r = PZ.position(b, { now: NOW, registry: REG });
  const bp = r.position.created.bases[0];
  assert.equal(bp.members.find((m) => m.instanceId === first).status, "inside");
  assert.ok(bp.ensemble.inside.indexOf(first) >= 0);
  assert.ok(bp.members.some((m) => m.status === "boundary" || m.status === "outside" || m.status === "unknown"));
  const noPos = JSON.parse(JSON.stringify(b.instances[1]));
  noPos.id = "pi-no-position"; noPos.positioning = null; noPos.status = "in-basket";
  b.instances.push(noPos);
  const r2 = PZ.position(b, { now: NOW, registry: REG });
  assert.equal(r2.position.created.bases[0].members.find((m) => m.instanceId === "pi-no-position").status, "unknown");
  const blocked = JSON.parse(JSON.stringify(b));
  blocked.bases[0].definition.theories = [{ id: "O.CONVEX", required: true }];
  blocked.bases[0].digest = "";
  PZ.refresh(blocked.bases[0]);
  const r3 = PZ.position(blocked, { now: NOW, registry: REG });
  assert.equal(r3.position.created.bases[0].status, "blocked");
});

test("created basis can require a score band without collapsing axes", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "positions-score"; b.status = "draft"; b.bases = [];
  const first = b.instances[0].id;
  const d = PZ.derive(b, [first], { now: NOW, name: "Высокая важность" });
  d.basis.definition.scores = [{ axis: "importance", max: 4, required: true }];
  PZ.refresh(d.basis);
  assert.equal(PZ.validateBasis(d.basis).ok, true);
  assert.equal(C.addCreatedBasis(b, d.basis, { now: NOW }).ok, true);
  const r = PZ.position(b, { now: NOW, registry: REG });
  const bp = r.position.created.bases[0];
  const other = bp.members.find((m) => m.instanceId !== first);
  assert.ok(other.missing.indexOf("score:importance") >= 0);
  assert.equal(bp.criteria.find((c) => c.kind === "score" && c.id === "importance").status, "uncovered");
  assert.equal(r.position.weighted.collapse, false);
});

test("created basis validation refuses scalar scores and unknown dimensions", () => {
  const d = PZ.derive(demo.basket, [demo.basket.instances[0].id], { now: NOW });
  assert.equal(PZ.validateBasis(d.basis).ok, true);
  const bad = JSON.parse(JSON.stringify(d.basis));
  bad.definition.dimensions.push({ id: "D99", required: true });
  assert.equal(PZ.validateBasis(bad).ok, false);
  const badScore = JSON.parse(JSON.stringify(d.basis));
  badScore.definition.scores = [{ axis: "D1", required: true }];
  assert.equal(PZ.validateBasis(badScore).ok, false);
  const scalar = JSON.parse(JSON.stringify(d.basis));
  scalar.score = 0.5;
  assert.equal(PZ.validateBasis(scalar).ok, false);
  const digest = JSON.parse(JSON.stringify(d.basis));
  digest.definition.minMR = "MR-3";
  assert.equal(PZ.validateBasis(digest).ok, false);
});

test("a rejected basis update leaves the stored basis unchanged", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.id = "positions-atomic"; b.status = "draft"; b.bases = [];
  const d = PZ.derive(b, [b.instances[0].id], { now: NOW, name: "Атомарный" });
  assert.equal(C.addCreatedBasis(b, d.basis, { now: NOW }).ok, true);
  const before = JSON.parse(JSON.stringify(b.bases[0]));
  const r = C.updateCreatedBasis(b, before.id, { definition: { scores: [{ axis: "D1", required: true }] } }, { now: NOW });
  assert.equal(r.ok, false);
  assert.deepEqual(b.bases[0], before);
});

test("sealed basket refuses created-basis mutation", () => {
  const b = JSON.parse(JSON.stringify(demo.basket));
  b.status = "sealed";
  const d = PZ.derive(b, [b.instances[0].id], { now: NOW });
  assert.equal(C.addCreatedBasis(b, d.basis, { now: NOW }).code, "E-SEALED");
  assert.equal(C.updateCreatedBasis(b, "x", {}, { now: NOW }).code, "E-SEALED");
  assert.equal(C.removeCreatedBasis(b, "x", { now: NOW }).code, "E-SEALED");
});

test("storage migration gives an old current-schema basket a bases array", () => {
  const raw = JSON.parse(JSON.stringify(demo.basket));
  delete raw.bases;
  const m = C.migrate(raw);
  assert.equal(m.ok, true);
  assert.deepEqual(m.basket.bases, []);
});

test("twin and bundle carry the positioning contract", () => {
  const tw = TW.build(demo.basket, { now: NOW, registry: REG });
  assert.equal(tw.ok, true);
  assert.equal(tw.twin.basis.positioning.schema, "u3ve.eprp.positioning/1.0");
  assert.ok(tw.twin.basis.created.total >= 1);
  assert.equal(TW.validate(tw.twin).ok, true);
  assert.match(TW.toMarkdown(tw.twin), /Созидаемые базисы/);
  const bd = BD.build(demo.basket, { now: NOW, registry: REG });
  assert.equal(bd.ok, true);
  assert.equal(bd.bundle.positioning.schema, "u3ve.eprp.positioning/1.0");
  assert.equal(BD.validate(bd.bundle).ok, true);
});

console.log("basis: " + passed + " checks passed");
