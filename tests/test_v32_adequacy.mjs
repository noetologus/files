/* v32 §6–§9: the adequacy certificate. Conservation, fidelity, identifiability
   and loops are proven on small systems where the right answer is known by
   construction, then exercised on the real microgrid gate. */
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const H = require("../tools/lib/workbench.js");
const U = H.load();

let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };
const AT = "2026-12-22T00:00:00.000Z";
const sym = (name, role, extra) => Object.assign({ id: name, name, role, value: 0, min: 0, max: 1 }, extra || {});
const eq = (id, lhs, rhs, kind, vars) => ({ id, lhs, rhs, kind: kind || "constitutive", vars: vars || [] });

function system(parts) {
  return Object.assign({
    schema: "u3ve.system/1.0", modelId: "fixture", title: "fixture", symbols: {}, equations: [],
    constraints: [], states: [], outputs: [], options: { t0: 0, t1: 4, dt: 1 }, datasets: []
  }, parts);
}

// --- A. a closed, identifiable model ---------------------------------------
const closed = system({
  symbols: { t: sym("t", "time"), a: sym("a", "parameter", { value: 2, min: 0, max: 10 }), b: sym("b", "parameter", { value: 3, min: 0, max: 10 }), x: sym("x", "output") },
  equations: [eq("eq_x", "x", "a*b", "constitutive", ["x", "a", "b"]), eq("eq_bal", "x-x", "0", "balance", ["x"])],
  outputs: ["x"]
});
const certA = U.Adequacy.analyze(closed, { at: AT });
check("analyze-ok", certA.ok === true, certA.code || "");
const A = certA.certificate;
check("certificate-schema", A.schema === "u3ve.adequacy/1.0", A.schema);
check("conservation-passes", A.sections.conservation.every((c) => c.status === "pass"), JSON.stringify(A.sections.conservation.map((c) => c.status)));
check("identifiability-clean", A.sections.identifiability.every((c) => c.status === "pass"), JSON.stringify(A.sections.identifiability.map((c) => c.id + ":" + c.status)));
check("fidelity-insufficient", A.sections.fidelity.some((c) => c.status === "insufficient"), A.sections.fidelity[0].id);
check("verdict-insufficient-data", A.verdict === "insufficient-data", A.verdict);
check("score-in-range", A.score > 0.8 && A.score <= 1, String(A.score));
check("digest-shape", /^[0-9a-f]{8}$/.test(A.digest), A.digest);
check("deterministic-digest", U.Adequacy.analyze(closed, { at: AT }).certificate.digest === A.digest, "same input, same digest");

// --- B. a broken balance is unsound ---------------------------------------
const leaky = system({
  symbols: closed.symbols,
  equations: [eq("eq_x", "x", "a*b", "constitutive", ["x", "a", "b"]), eq("eq_bal", "x-a*b", "1", "balance", ["x", "a", "b"])],
  outputs: ["x"]
});
const B = U.Adequacy.analyze(leaky, { at: AT }).certificate;
check("broken-balance-fails", B.sections.conservation.some((c) => c.status === "fail"), B.sections.conservation[0].detail);
check("broken-balance-unsound", B.verdict === "unsound", B.verdict);
check("broken-balance-residual", B.sections.conservation[0].evidence.worst > 0, String(B.sections.conservation[0].evidence.worst));

// --- C. an unused parameter is reported, not hidden ------------------------
const withGhost = system({
  symbols: Object.assign({}, closed.symbols, { ghost: sym("ghost", "parameter", { value: 1, min: 0, max: 5 }) }),
  equations: closed.equations.slice(),
  outputs: ["x"]
});
const C = U.Adequacy.analyze(withGhost, { at: AT }).certificate;
const unused = C.sections.identifiability.find((c) => c.id === "ADEQ-PARAM-UNUSED");
check("unused-param-reported", !!unused && unused.evidence.symbols.indexOf("ghost") >= 0, JSON.stringify(unused && unused.evidence));
check("unused-param-conditional", C.verdict === "conditional", C.verdict);

// --- D. loops: algebraic is declared, feedback through a state is ordinary --
const algebraic = system({
  symbols: { t: sym("t", "time"), p: sym("p", "parameter", { value: 1, min: 0, max: 4 }), u: sym("u", "output"), v: sym("v", "output") },
  equations: [eq("eq_u", "u", "v+p", "constitutive", ["u", "v", "p"]), eq("eq_v", "v", "u-p", "constitutive", ["v", "u", "p"])],
  outputs: ["u"]
});
const D1 = U.Adequacy.analyze(algebraic, { at: AT }).certificate;
const loopCheck = D1.sections.loops.find((c) => c.id.indexOf("ADEQ-LOOP-") === 0 && c.id !== "ADEQ-LOOP-FREE");
check("algebraic-loop-found", !!loopCheck, JSON.stringify(D1.sections.loops.map((c) => c.id)));
check("algebraic-loop-warns", loopCheck && loopCheck.status === "warn", loopCheck && loopCheck.status);
const D2 = U.Adequacy.analyze(algebraic, { at: AT, declaredLoops: [loopCheck.evidence.cycle.join(">")] }).certificate;
check("declared-loop-passes", D2.sections.loops.some((c) => c.status === "pass" && c.evidence.declared), JSON.stringify(D2.sections.loops.map((c) => c.status)));

// --- E. fidelity against observed data ------------------------------------
const observed = { x: { x: [0, 1, 2, 3, 4], y: [6, 6, 6, 6, 6] } };
const E1 = U.Adequacy.analyze(closed, { at: AT, observed }).certificate;
check("fidelity-pass-on-exact", E1.sections.fidelity.some((c) => c.status === "pass"), E1.sections.fidelity[0].detail);
check("fidelity-sound", E1.verdict === "sound", E1.verdict + " :: " + E1.sections.fidelity[0].detail);
const E2 = U.Adequacy.analyze(closed, { at: AT, observed: { x: { x: [0, 1, 2, 3, 4], y: [6, 100, 6, 6, 6] } } }).certificate;
check("fidelity-fails-on-shift", E2.sections.fidelity.some((c) => c.status === "fail" || c.status === "warn"), E2.sections.fidelity[0].detail);
check("fidelity-ragged-is-fail", U.Adequacy.analyze(closed, { at: AT, observed: { x: { x: [0, 1], y: [1] } } }).certificate.sections.fidelity[0].status === "fail", "ragged series");

// --- F. independent verification -----------------------------------------
const verifySame = U.Adequacy.verify(A, closed, { at: AT });
check("verify-clean", verifySame.ok === true, JSON.stringify(verifySame.code));
const tampered = JSON.parse(JSON.stringify(A));
tampered.score = 1;
check("verify-detects-edit", U.Adequacy.verify(tampered, null).code === "ADEQ-DIGEST", "score edited");
// A parameter value alone changes no claim (no data is fitted), so drift is
// proven on a structural change: a new declared-but-unused parameter.
const drift = U.Adequacy.verify(A, withGhost, { at: AT });
check("verify-detects-drift", drift.code === "ADEQ-DRIFT", JSON.stringify(drift.code));
const driftValue = U.Adequacy.verify(A, system({
  symbols: Object.assign({}, closed.symbols, { a: sym("a", "parameter", { value: 5, min: 0, max: 10 }) }),
  equations: closed.equations.slice(), outputs: ["x"]
}), { at: AT });
check("value-only-change-keeps-claims", driftValue.ok === true, "the certificate claims structure, not a fitted value");
check("no-system-refused", U.Adequacy.analyze(null).code === "ADEQ-NO-SYSTEM", "empty input");

// --- G. the real microgrid gate ------------------------------------------
const preset = U.Journal.blank({ id: "p", title: "Microgrid", snapshot: JSON.parse(JSON.stringify(U.NexusPresets.get("microgrid"))), at: AT });
const gate = U.Gates.run(preset);
const G = U.Adequacy.analyze(gate.system, { at: AT }).certificate;
check("microgrid-certificate", G.subject.equations > 10, String(G.subject.equations));
check("microgrid-slack-reported", G.sections.conservation.some((c) => c.status === "warn" && /ic_p|gs_f/.test(JSON.stringify(c.evidence))), G.sections.conservation.map((c) => c.id).join(","));
check("microgrid-dynamic-feedback", G.sections.loops.some((c) => c.status === "pass" && c.evidence.dynamic), JSON.stringify(G.sections.loops.map((c) => c.id)));
check("microgrid-conditional", G.verdict === "conditional", G.verdict);
check("microgrid-verified", U.Adequacy.verify(G, gate.system, { at: AT }).ok === true, "replay");

console.log(failed ? `FAIL test_v32_adequacy · ${failed} failure(s)` : "PASS test_v32_adequacy · 0 failure(s)");
process.exit(failed ? 1 : 0);
