/* v32.3 M4 (R-8.2): CAL hardening fixtures, driven from tests/test_v32_cal.py.
 *
 * Six fixtures the release ТЗ names — double-count, fidelity L0↔L3,
 * unidentifiable, emergent loop, assumption conflict, time-semantics — plus the
 * deterministic facts each one is expected to state. The runner prints one JSON
 * document; the python test asserts the facts, so a CAL rule that stopped firing
 * (or started firing on clean input) is a red test, not a silent drift.
 *
 * Deterministic: fixed AT, no clock, no network. */
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const H = require("../tools/lib/workbench.js");
const U = H.load();

const AT = "2026-12-22T00:00:00.000Z";
const mg = U.NexusPresets.get("microgrid");

const sym = (name, role, extra) => Object.assign({ id: name, name, role, value: 0, min: 0, max: 1 }, extra || {});
const eq = (id, lhs, rhs, kind, vars) => ({ id, lhs, rhs, kind: kind || "constitutive", vars: vars || [] });
const sys = (parts) => Object.assign({
  schema: "u3ve.system/1.0", modelId: "cal-fixture", title: "cal-fixture", symbols: {},
  equations: [], constraints: [], states: [], outputs: [], options: { t0: 0, t1: 4, dt: 1 }, datasets: []
}, parts);

/* 1. double-count: two children export the same exogenous import, so the
   aggregate would count that import twice unless it is reclassified. */
const doubleCount = U.Semantic.reconcile([{ alias: "a", model: mg }, { alias: "b", model: mg }]);

/* 2. fidelity L0↔L3: the ladder is durable through the journal, and L2/L3
   refuse without evidence (FIT-QUALITY). */
let fid = U.Journal.blank({ id: "cal-fid", title: "cal-fid", snapshot: JSON.parse(JSON.stringify(mg)), at: AT });
["L1", "L2", "L3"].forEach((level) => {
  fid = U.Journal.append(fid, { op: "layer", action: "create", layerId: level, layer: level,
    payload: { title: "Layer " + level, status: "active", fidelity: level }, at: AT }).project;
});
const mat0 = U.Journal.materialize(fid, "main");
const compId = (mat0.ir.components[0] || {}).id;
const noEvidence = U.Journal.append(fid, { op: "refine", layer: "L2", fidelity: "L2",
  target: "comp:" + compId, payload: { value: {} }, at: AT });
const withHash = U.Journal.append(fid, { op: "refine", layer: "L2", fidelity: "L2",
  target: "comp:" + compId, payload: { value: {} }, evidence: { datasetHash: "sha256:abc" }, at: AT });
const withValidation = U.Journal.append(fid, { op: "refine", layer: "L3", fidelity: "L3",
  target: "comp:" + compId, payload: { value: {} }, evidence: { validation: "report-1" }, at: AT });
const fidelity = {
  ladder: Object.keys(U.Refine.FIDELITY || {}),
  badgeL2: U.Refine.badge("L2"),
  badgeL3: U.Refine.badge("L3"),
  refusedWithoutEvidence: !noEvidence.op && noEvidence.diagnostics.some((d) => d.code === "FIT-QUALITY"),
  acceptedWithHash: !!withHash.op && withHash.diagnostics.length === 0,
  acceptedWithValidation: !!withValidation.op && withValidation.diagnostics.length === 0
};

/* 3. unidentifiable: a declared-but-unused parameter cannot be pinned. */
const closed = sys({
  symbols: { t: sym("t", "time"), a: sym("a", "parameter", { value: 2, min: 0, max: 10 }),
    b: sym("b", "parameter", { value: 3, min: 0, max: 10 }), x: sym("x", "output") },
  equations: [eq("eq_x", "x", "a*b"), eq("eq_bal", "x-x", "0", "balance")], outputs: ["x"]
});
const ghost = sys({
  symbols: Object.assign({}, closed.symbols, { ghost: sym("ghost", "parameter", { value: 1, min: 0, max: 5 }) }),
  equations: closed.equations.slice(), outputs: ["x"]
});
const ident = U.Adequacy.analyze(ghost, { at: AT }).certificate;
const unused = ident.sections.identifiability.find((c) => c.id === "ADEQ-PARAM-UNUSED");
const unidentifiable = {
  verdict: ident.verdict,
  unusedReported: !!unused,
  ghostNamed: !!unused && (unused.evidence.symbols || []).indexOf("ghost") >= 0
};

/* 4. emergent loop: algebraic loop is warned, the dynamic battery loop passes. */
const algebraic = sys({
  symbols: { t: sym("t", "time"), p: sym("p", "parameter", { value: 1, min: 0, max: 4 }),
    u: sym("u", "output"), v: sym("v", "output") },
  equations: [eq("eq_u", "u", "v+p", "constitutive", ["u", "v", "p"]),
    eq("eq_v", "v", "u-p", "constitutive", ["v", "u", "p"])], outputs: ["u"]
});
const algCert = U.Adequacy.analyze(algebraic, { at: AT }).certificate;
const mgGate = U.Gates.run(U.Journal.blank({ id: "cal-mg", title: "cal-mg", snapshot: JSON.parse(JSON.stringify(mg)), at: AT }));
const mgCert = U.Adequacy.analyze(mgGate.system, { at: AT }).certificate;
const loopCert = mgCert.sections.loops.find((c) => /ADEQ-LOOP-/.test(c.id) && c.id !== "ADEQ-LOOP-FREE");
const algLoop = algCert.sections.loops.find((c) => c.id.indexOf("ADEQ-LOOP-") === 0 && c.id !== "ADEQ-LOOP-FREE");
const emergentLoop = {
  algebraicWarned: !!algLoop && algLoop.status === "warn",
  dynamicPasses: !!loopCert && loopCert.status === "pass" && !!loopCert.evidence && !!loopCert.evidence.dynamic
};

/* 5. assumption conflict: lossless vs lossy. */
const conflict = U.Semantic.reconcile([
  { alias: "a", model: mg, assumptions: [{ kind: "lossless", value: true }] },
  { alias: "b", model: mg, assumptions: [{ kind: "lossy", value: 0.98 }] }
]);
const assumptionConflict = {
  codes: conflict.gates.map((g) => g.code),
  warns: conflict.gates.some((g) => g.code === "ASSUMPTION-CONFLICT")
};

/* 6. time semantics: dispatch vs averaged is a BLOCK and the aggregate refuses. */
const timeSem = U.Semantic.reconcile([
  { alias: "a", model: mg, assumptions: [{ kind: "dispatch", value: 1 }] },
  { alias: "b", model: mg, assumptions: [{ kind: "averaged", value: 1 }] }
]);
const mkChild = (alias, assumptions) => {
  const project = U.Journal.blank({ id: "cal-" + alias, title: alias, snapshot: JSON.parse(JSON.stringify(mg)), at: AT });
  return { alias: alias, project: project, branch: "main", commit: null, assumptions: assumptions };
};
const timeBlocked = U.Aggregate.compile([
  mkChild("c", [{ kind: "dispatch", value: 1 }]),
  mkChild("d", [{ kind: "averaged", value: 1 }])
], { at: AT, title: "cal-time" });
const timeSemantics = {
  gateBlocks: timeSem.gates.some((g) => g.code === "TIME-SEMANTICS-MISMATCH" && g.severity === "BLOCK"),
  aggregateRefuses: timeBlocked.ok === false &&
    timeBlocked.diagnostics.some((d) => d.code === "TIME-SEMANTICS-MISMATCH" && d.severity === "error")
};

/* 7. certificate replay across two machines (the artifact R-8.2 names). */
const replayReport = (() => {
  try {
    return JSON.parse(require("fs").readFileSync(
      require("path").resolve(require("path").dirname(new URL(import.meta.url).pathname), "..", "artifacts", "certificate-replay.json"), "utf8"));
  } catch (e) { return null; }
})();

console.log(JSON.stringify({
  schema: "u3ve.cal-fixtures/1.0",
  at: AT,
  doubleCount: { codes: doubleCount.gates.map((g) => g.code) },
  fidelity,
  unidentifiable,
  emergentLoop,
  assumptionConflict,
  timeSemantics,
  replay: replayReport ? { failed: replayReport.failed, cases: (replayReport.cases || []).length,
    identical: (replayReport.cases || []).every((c) => c.identical) } : null
}, null, 2));
