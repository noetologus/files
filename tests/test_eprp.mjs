import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

globalThis.window = globalThis;
for (const file of [
  "assets/domain/fnv1a.js",
  "assets/domain/canonical-json.js",
  "assets/basis/basis-core.js",
  "assets/basis/basis-positioning.js",
  "assets/basis/basis-store.js",
  "assets/basis/registry-data.js",
  "assets/basis/basis-discovery.js"
]) {
  vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
}

const C = globalThis.U3VE.BasisCore;
const P = globalThis.U3VE.BasisPositioning;
const ST = globalThis.U3VE.BasisStore;
const NOW = "2027-01-02T10:00:00.000Z";

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok  " + name); }
  catch (e) { console.error("  FAIL " + name); throw e; }
}
function basketWith(n) {
  const b = C.newBasket({ id: "eprp-test", title: "EPRP", org: "Org", now: NOW, policy: { minInstances: 1 } });
  for (let i = 0; i < n; i++) {
    const node = { i: "N" + i, l: "Node " + i, b: "Block", y: "tech", t: "задача", tags: ["t" + i] };
    const inst = C.newInstance(node, { id: "pi-" + i, now: NOW });
    b.instances.push(inst);
  }
  return b;
}
function context(b) {
  const ctx = P.newContext({
    enterprise: { name: "Energy Holland 3", industry: "energy" },
    scope: {
      departments: ["Grid", "Market"],
      processes: ["Connection"],
      assets: ["Substation 12"],
      locations: ["Rotterdam"],
      operatingModes: ["Winter peak"],
      products: ["Flexibility"],
      contracts: ["TSO contract"],
      regulations: ["RfG"]
    },
    objectives: ["Keep the light on"],
    constraints: ["No overload"],
    now: NOW
  });
  assert.equal(C.setEprpContext(b, ctx, { now: NOW }).ok, true);
  return ctx;
}
function assertPresence(b, meta) {
  const a = P.newAssertion(Object.assign({ instanceId: "pi-0", statement: "manifestation", now: NOW }, meta));
  const r = C.addAssertion(b, a, { now: NOW });
  assert.equal(r.ok, true);
  return r.assertion;
}

console.log("eprp: context");

test("new context has all eight scope kinds", () => {
  const b = basketWith(1), ctx = context(b);
  assert.equal(ctx.scope.products.length, 1);
  assert.equal(ctx.scope.contracts.length, 1);
  assert.equal(ctx.scope.regulations.length, 1);
  assert.equal(C.validateEprp(b).ok, true);
});
test("context refs resolve against the context", () => {
  const b = basketWith(1), ctx = context(b);
  const r = P.validateContextRef({ department: ctx.scope.departments[0].id }, ctx);
  assert.equal(r.ok, true);
  assert.equal(P.validateContextRef({ department: "missing" }, ctx).ok, false);
});
test("old basket without eprp is still valid", () => {
  const b = basketWith(1);
  delete b.eprp;
  assert.equal(C.validateShape(b).ok, true);
  assert.equal(C.eprpOf(b).schema, "u3ve.eprp/1.0");
  assert.equal(b.eprp, undefined);
});

console.log("eprp: presence");

test("extent with denominator", () => {
  const b = basketWith(1); context(b);
  const a = assertPresence(b, { manifestation: { mode: "extent", value: 0.1, denominator: "fleet" } });
  assert.equal(a.manifestation.value, 0.1);
});
test("probability is not extent", () => {
  const b = basketWith(1); context(b);
  assert.equal(P.validatePresence({ mode: "probability", value: 0.1 }).ok, true);
  assert.equal(P.validatePresence({ mode: "extent", value: 0.1 }).ok, false);
});
test("fuzzy needs a universe", () => {
  assert.equal(P.validatePresence({ mode: "fuzzy", value: 0.7, universe: "state" }).ok, true);
  assert.equal(P.validatePresence({ mode: "fuzzy", value: 0.7 }).ok, false);
});
test("interval keeps bounds", () => {
  assert.equal(P.validatePresence({ mode: "interval", lower: 0.1, upper: 0.2 }).ok, true);
  assert.equal(P.validatePresence({ mode: "interval", lower: 0.3, upper: 0.2 }).ok, false);
});
test("unknown is not zero", () => {
  assert.equal(P.validatePresence({ mode: "unknown", value: 0, reason: "no data" }).ok, false);
  assert.equal(P.validatePresence({ mode: "unknown", reason: "no data" }).ok, true);
});
test("contradictory claims are preserved", () => {
  const m = { mode: "contradictory", claims: [{ value: 0.1, source: "a" }, { value: 0.2, source: "b" }] };
  assert.equal(P.validatePresence(m).ok, true);
  assert.equal(m.claims.length, 2);
});
test("multiple assertions for one instance", () => {
  const b = basketWith(1); context(b);
  assertPresence(b, { manifestation: { mode: "extent", value: 0.1, denominator: "fleet" } });
  assertPresence(b, { manifestation: { mode: "unknown", reason: "no series" } });
  assert.equal(C.eprpOf(b).assertions.length, 2);
  assert.equal(P.summarizePresence(C.eprpOf(b).assertions).unknown, 1);
});

console.log("eprp: evidence & relations");

test("evidence links to assertions", () => {
  const b = basketWith(1); context(b);
  const a = assertPresence(b, { manifestation: { mode: "extent", value: 0.1, denominator: "fleet" } });
  const ev = P.newEvidence({ kind: "measurement", source: { title: "Meter A" }, supports: [a.id], reliability: 0.8, relevance: 0.9, now: NOW });
  const r = C.addEvidence(b, ev, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(C.eprpOf(b).assertions[0].evidenceRefs.length, 1);
});
test("verified evidence needs a digest", () => {
  const ev = P.newEvidence({ kind: "document", source: { title: "Report" }, verified: true, now: NOW });
  assert.equal(P.validateEvidence(ev, {}).ok, false);
  ev.digest = "fnv1a-64:0123456789abcdef";
  assert.equal(P.validateEvidence(ev, {}).ok, true);
});
test("similarity is not causation", () => {
  const b = basketWith(2);
  const r = C.addRelation(b, P.newRelation({ type: "SIMILAR_TO", sourceId: "pi-0", targetId: "pi-1", now: NOW }), { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.relation.direction, "undirected");
  assert.equal(r.relation.epistemicStatus, "reported");
});
test("causes without mechanism stays hypothesized", () => {
  const b = basketWith(2);
  const rel = P.newRelation({ type: "CAUSES", sourceId: "pi-0", targetId: "pi-1", now: NOW });
  assert.equal(rel.epistemicStatus, "hypothesized");
  const r = C.addRelation(b, rel, { now: NOW });
  assert.equal(r.ok, true);
});
test("verified causal relation needs mechanism", () => {
  const b = basketWith(2);
  const rel = P.newRelation({ type: "CAUSES", sourceId: "pi-0", targetId: "pi-1", epistemicStatus: "verified", now: NOW });
  assert.equal(P.validateRelation(rel, { "pi-0": 1, "pi-1": 1 }, {}, {}).ok, false);
  rel.mechanism = "dispatch delay";
  assert.equal(P.validateRelation(rel, { "pi-0": 1, "pi-1": 1 }, {}, {}).ok, true);
});

console.log("eprp: selection & digest");

test("selection excludes candidate by default", () => {
  const b = basketWith(2);
  b.instances[1].status = "candidate";
  const sel = C.selectEnsemble(b);
  assert.deepEqual(sel.selected, ["pi-0"]);
  assert.equal(sel.excluded[0].reason, "candidate");
});
test("candidate can be included explicitly", () => {
  const b = basketWith(2);
  b.instances[1].status = "candidate";
  const sel = C.selectEnsemble(b, { includeCandidate: true });
  assert.equal(sel.selected.length, 2);
});
test("touch increments editSeq and clears draft digest", () => {
  const b = basketWith(1);
  b.digest = "fnv1a-64:deadbeefdeadbeef";
  const before = b.editSeq || 0;
  assert.equal(C.touch(b, NOW).ok, true);
  assert.equal(b.editSeq, before + 1);
  assert.equal(b.digest, "");
});
test("eprp source digest is stable", () => {
  const b = basketWith(1); context(b);
  assert.equal(C.eprpDigestOfSources(b), C.eprpDigestOfSources(b));
});
test("sealed basket refuses eprp mutation", () => {
  const b = basketWith(1); context(b);
  b.status = "sealed";
  assert.equal(C.setEprpContext(b, P.newContext({ enterprise: { name: "X" }, now: NOW }), { now: NOW }).code, "E-SEALED");
});
test("storage round-trip preserves eprp", () => {
  const mem = Object.create(null);
  const st = ST.create({ storage: { getItem(k) { return k in mem ? mem[k] : null; }, setItem(k, v) { mem[k] = String(v); }, removeItem(k) { delete mem[k]; } }, now: () => NOW });
  const b = basketWith(1); context(b);
  assertPresence(b, { manifestation: { mode: "extent", value: 0.1, denominator: "fleet" } });
  assert.equal(st.save(b).ok, true);
  const loaded = st.load();
  assert.equal(loaded.ok, true);
  assert.equal(C.eprpOf(loaded.basket).assertions.length, 1);
});

test("EPRP handoff carries the ensemble, not a node queue", () => {
  const b = basketWith(2);
  b.instances.forEach((i) => { i.status = "in-basket"; });
  context(b);
  const h = C.exportEprpHandoff(b, { now: NOW });
  assert.equal(h.ok, true);
  assert.equal(h.handoff.schema, "u3ve.eprp.handoff/1.0");
  assert.equal(h.handoff.problemInstances.length, 2);
  assert.equal(h.handoff.selection.selected.length, 2);
  assert.ok(h.handoff.ensembleBasis);
  assert.ok(h.handoff.readiness);
  assert.equal(h.handoff.provenance.sourceBasisId, "eprp-test");
});
test("right basis falls back to the executable registry", () => {
  const b = basketWith(2);
  b.instances.forEach((i) => { i.status = "in-basket"; });
  context(b);
  const rb = globalThis.U3VE.BasisDiscovery.rightBasis(b, {});
  assert.equal(rb.ok, true);
  assert.equal(rb.rightBasis.apparatus.length, 70);
  assert.ok(rb.rightBasis.apparatus.some((a) => a.status === "insufficient_data"));
});
test("EPRP handoff refuses an empty selection", () => {
  const b = basketWith(1);
  b.instances[0].status = "candidate";
  context(b);
  const h = C.exportEprpHandoff(b, { now: NOW });
  assert.equal(h.ok, false);
  assert.ok(h.code === "E-EPRP-ENSEMBLE" || h.code === "E-EPRP-SELECTION");
});
test("EPRP handoff round-trip imports assertions, evidence and relations", () => {
  const src = basketWith(2);
  src.instances.forEach((i) => { i.status = "in-basket"; });
  context(src);
  const a = assertPresence(src, { manifestation: { mode: "extent", value: 0.1, denominator: "fleet" } });
  const ev = P.newEvidence({ kind: "measurement", source: { title: "Meter A" }, supports: [a.id], reliability: 0.8, relevance: 0.9, now: NOW });
  assert.equal(C.addEvidence(src, ev, { now: NOW }).ok, true);
  assert.equal(C.addRelation(src, P.newRelation({ type: "SIMILAR_TO", sourceId: "pi-0", targetId: "pi-1", now: NOW }), { now: NOW }).ok, true);
  const h = C.exportEprpHandoff(src, { now: NOW });
  assert.equal(h.ok, true);
  const dst = basketWith(2);
  const imp = C.importEprpHandoff(dst, h.handoff, { now: NOW });
  assert.equal(imp.ok, true);
  assert.deepEqual(imp.added, { assertions: 1, evidence: 1, relations: 1 });
  assert.equal(C.eprpOf(dst).context.enterprise.name, "Energy Holland 3");
  assert.equal(C.eprpOf(dst).assertions[0].evidenceRefs.length, 1);
  assert.equal(C.validateEprp(dst).ok, true);
});
test("EPRP import skips unknown instances and duplicates", () => {
  const src = basketWith(1);
  context(src);
  assertPresence(src, { manifestation: { mode: "unknown", reason: "no data" } });
  const h = C.exportEprpHandoff(src, { now: NOW });
  assert.equal(h.ok, true);
  const dst = basketWith(1);
  assert.equal(C.importEprpHandoff(dst, h.handoff, { now: NOW }).ok, true);
  const again = C.importEprpHandoff(dst, h.handoff, { now: NOW });
  assert.equal(again.ok, true);
  assert.equal(again.added.assertions, 0);
  assert.ok(again.skipped.some((x) => x.kind === "assertion"));
});
test("discovery decisions require a reason unless accepted", () => {
  const b = basketWith(1); context(b);
  assert.equal(C.setDiscoveryDecision(b, "disc-x", "deferred", "", { now: NOW }).ok, false);
  assert.equal(C.setDiscoveryDecision(b, "disc-x", "accepted", "", { now: NOW }).ok, true);
  assert.equal(C.setDiscoveryDecision(b, "disc-x", "rejected", "not our problem", { now: NOW }).ok, true);
  assert.equal(C.eprpOf(b).discoveryDecisions["disc-x"].decision, "rejected");
  assert.equal(C.setDiscoveryDecision(b, "disc-x", "unknown", "x", { now: NOW }).ok, false);
});
test("EPRP discovery candidates stay hypotheses", () => {
  const b = basketWith(2);
  b.instances.forEach((i) => { i.status = "in-basket"; });
  context(b);
  const d = globalThis.U3VE.BasisDiscovery.discovery(b, {});
  assert.equal(d.ok, true);
  const types = new Set(d.discovery.items.map((x) => x.type));
  for (const t of ["uncovered_prb", "unaccounted_context", "evidence_gap", "missing_relation"]) {
    assert.ok(types.has(t), "missing discovery source " + t);
  }
  assert.ok(d.discovery.items.every((x) => x.hypothesis === true && x.status === "candidate"));
});

console.log("eprp: " + passed + " checks passed");
