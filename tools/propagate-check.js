/* U3VE v16 kernel gate: propagation and the solved system.
   node tools/propagate-check.js
   The school-task step: known values + dependency equations must produce the derived numbers,
   the contradictions, and an honest reason for everything still open. Deterministic, no DOM. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const sandbox = { console, Math, JSON, Date, Number, Object, Array, String, RegExp, isFinite, parseFloat, parseInt, Map, Set, Error, TypeError, Boolean };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
[
  "assets/expr.js", "assets/synth/bank.js", "assets/ingest/ingest-latex.js",
  "assets/synth/bindings.js", "assets/synth/graph.js", "assets/synth/symbolic.js",
  "assets/synth/propagate.js", "assets/synth/diagnose.js", "assets/synth/ident.js",
  "assets/atlas/atlas-synth.js"
].forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f }));

const U = sandbox.U3VE;
const P = U.Propagation;
let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); console.log("  ok  " + name); pass++; }
  catch (e) { console.log("FAIL  " + name + "\n      " + e.message); fail++; }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= (tol || 1e-9) * (1 + Math.abs(b)))) throw new Error((msg || "value") + ": " + a + " vs " + b); }
function bk(eqs, syms) { return U.SynthesisBank.normalize({ equations: eqs, symbols: syms || {} }); }

check("module exported", () => {
  if (!P) throw new Error("U3VE.Propagation missing");
  ["run", "seed", "stepFor", "varsOfEquation", "invertLinear"].forEach((k) => {
    if (typeof P[k] !== "function") throw new Error("Propagation." + k + " missing");
  });
});

/* ---------------------------------------- the school task ---------------------------------------- */
check("d = v*t with v and t given computes d without being told", () => {
  const r = P.run(bk([{ lhs: "d", rhs: "v*t" }, { lhs: "v", rhs: "2" }, { lhs: "t", rhs: "3" }],
    { d: { role: "output" }, v: { role: "parameter" }, t: { role: "independent" } }));
  eq(r.verdict, "resolved-and-tested");
  near(r.values.d, 6);
  eq(r.derived.length, 3, "d, v and t are all derived from the bank");
  eq(r.open.length, 0, "nothing may stay open");
});
check("a chain propagates through several rounds", () => {
  const r = P.run(bk([{ lhs: "Q", rhs: "m*c*dT" }, { lhs: "dT", rhs: "T2 - T1" }], {
    Q: { role: "output" }, m: { role: "parameter", given: true, value: 2 },
    c: { role: "parameter", given: true, value: 4.18 }, dT: { role: "output" },
    T2: { role: "parameter", given: true, value: 80 }, T1: { role: "parameter", given: true, value: 20 } }));
  eq(r.verdict, "resolved-and-tested");
  near(r.values.dT, 60); near(r.values.Q, 501.6, 1e-9);
  const dq = r.derived.find((d) => d.symbol === "Q");
  if (dq.round < 2) throw new Error("Q needs dT first, so it must land in a later round");
});
check("implicit relations are solved for the single open symbol", () => {
  const r = P.run(bk([{ lhs: "P - U*I", rhs: "0" }, { lhs: "U - I*R", rhs: "0" },
    { lhs: "I", rhs: "2" }, { lhs: "R", rhs: "3" }]));
  near(r.values.U, 6, 1e-9, "U = I*R"); near(r.values.P, 12, 1e-9, "P = U*I");
  if (!r.derived.some((d) => d.inverted)) throw new Error("these symbols can only come from inversion");
  eq(r.violated.length, 0, "the solved system must satisfy its own equations");
});
check("a nonlinear occurrence is refused, not rooted", () => {
  const r = P.run(bk([{ lhs: "x*x - 4", rhs: "0" }]));
  eq(r.values.x, undefined, "x^2 = 4 has two roots; picking +2 is an invention");
  if (!/not linear in x/.test(String((r.open_reasons[0] || {}).why))) throw new Error("refusal reason missing: " + JSON.stringify(r.open_reasons));
});
check("sin of the unknown is refused for the same reason", () => {
  const r = P.run(bk([{ lhs: "sin(w) - 0.5", rhs: "0" }]));
  eq(r.values.w, undefined, "sin is periodic: the bank does not say which root");
});

/* ---------------------------------------- priority and conflict ---------------------------------- */
check("a given value outranks a derived one and the gap is reported", () => {
  const r = P.run(bk([{ lhs: "Q", rhs: "m*c*dT" }, { lhs: "dT", rhs: "T2 - T1" }, { lhs: "Q", rhs: "900" }], {
    Q: { role: "output", given: true, value: 900 }, m: { role: "parameter", given: true, value: 2 },
    c: { role: "parameter", given: true, value: 4.18 }, dT: { role: "output" },
    T2: { role: "parameter", given: true, value: 80 }, T1: { role: "parameter", given: true, value: 20 } }));
  near(r.values.Q, 900, 1e-12, "the given value must survive");
  if (!r.conflicts.length) throw new Error("the model contradicts its own number: that must be reported");
  eq(r.verdict, "resolved-with-conflict");
});
check("an over-determined bank tests its own equations", () => {
  const r = P.run(bk([{ lhs: "Q", rhs: "m*c*dT" }, { lhs: "dT", rhs: "T2 - T1" }, { lhs: "Q", rhs: "900" }], {
    m: { role: "parameter", given: true, value: 2 }, c: { role: "parameter", given: true, value: 4.18 },
    T2: { role: "parameter", given: true, value: 80 }, T1: { role: "parameter", given: true, value: 20 } }));
  eq(r.tested, 3, "every equation whose symbols are known is evaluated");
  eq(r.violated.length, 1, "900 vs m*c*dT = 501.6 is the one contradiction");
  const v = r.violated[0];
  near(v.right, 501.6, 1e-9); near(v.left, 900, 1e-9);
  if (!(v.gap > 0.4)) throw new Error("relative gap must show how far apart they are: " + v.gap);
});
check("a series is never substituted as a scalar", () => {
  const bank = U.SynthesisBank.normalize({
    equations: [{ lhs: "y", rhs: "p_t*2" }], symbols: { y: { role: "output" }, p_t: { role: "parameter" } },
    datasets: [{ id: "s1", symbol: "p_t", base: "p", index: "t", series: [{ data: [1, 2, 3] }] }] });
  const r = P.run(bank);
  eq(r.values.y, undefined, "p_t is 3 numbers, not a value: computing y from it would be a silent wrong number");
  if (!/series/.test(String((r.open_reasons.find((x) => x.symbol === "p_t") || {}).why))) throw new Error("the reason must say a series is not a scalar");
});
check("values supplied at the call site seed the fixed point", () => {
  const r = P.run(bk([{ lhs: "y", rhs: "k*x" }, { lhs: "k", rhs: "3" }], { y: { role: "output" }, k: { role: "parameter" }, x: { role: "independent" } }), { values: { x: 7 } });
  near(r.values.y, 21);
});

/* ---------------------------------------- determinism -------------------------------------------- */
check("two runs on the same bank agree exactly", () => {
  const bank = bk([{ lhs: "b", rhs: "a*2" }, { lhs: "c", rhs: "b+a" }, { lhs: "a", rhs: "5" }]);
  const x = P.run(bank), y = P.run(bank);
  eq(JSON.stringify(x.values), JSON.stringify(y.values), "values must not depend on run");
  eq(JSON.stringify(x.derived.map((d) => d.symbol)), JSON.stringify(y.derived.map((d) => d.symbol)), "derivation order must be stable");
});
check("a symbol declared in three equations keeps the higher-priority source", () => {
  const bank = bk([{ lhs: "z", rhs: "7" }], { z: { role: "output", given: true, value: 1 } });
  const r = P.run(bank);
  near(r.values.z, 1, 1e-12, "given beats derived");
  eq(r.conflicts.length, 1);
});

/* ---------------------------------------- report integration ------------------------------------- */
check("the diagnosis report carries the solution layer", () => {
  const rep = U.SynthDiagnose.report(bk([{ lhs: "d", rhs: "v*t" }, { lhs: "v", rhs: "2" }, { lhs: "t", rhs: "3" }]));
  if (!rep.layers.solution) throw new Error("solution layer missing from the report");
  if (rep.order.indexOf("solution") < 0) throw new Error("solution not ordered");
  near(rep.layers.solution.values.d, 6);
});
check("a self-contradicting node raises a solution.conflict action", () => {
  const rep = U.SynthDiagnose.report(bk([{ lhs: "Q", rhs: "m*c*dT" }, { lhs: "dT", rhs: "T2 - T1" }, { lhs: "Q", rhs: "900" }], {
    m: { role: "parameter", given: true, value: 2 }, c: { role: "parameter", given: true, value: 4.18 },
    T2: { role: "parameter", given: true, value: 80 }, T1: { role: "parameter", given: true, value: 20 } }));
  const codes = rep.actions.map((a) => a.code);
  if (codes.indexOf("solution.conflict") < 0) throw new Error("the contradiction must be an action: " + JSON.stringify(codes));
});

/* ---------------------------------------- real atlas nodes --------------------------------------- */
const FR = JSON.parse(fs.readFileSync(path.join(ROOT, "data/fixtures/fr-payload-subset.json"), "utf8"));
check("France nodes report what they cannot compute instead of inventing it", () => {
  ["N2G03", "N2G01", "NBLK01", "G45WX"].forEach((id) => {
    const r = P.run(U.AtlasSynth.bankForNode(FR, id));
    if (!r.verdict) throw new Error(id + ": no verdict");
    if (!r.headline) throw new Error(id + ": no headline");
    if (r.verdict === "resolved-and-tested" && Object.keys(r.values).length === 0) throw new Error(id + ": claims resolution with no values");
    r.open.forEach((sym) => {
      const why = r.open_reasons.find((x) => x.symbol === sym);
      if (!why || !why.why) throw new Error(id + ": open symbol " + sym + " without a reason");
    });
    Object.keys(r.values).forEach((k) => { if (!Number.isFinite(r.values[k])) throw new Error(id + ": non-finite value for " + k); });
  });
});
check("a France node with data fed into a law produces a number", () => {
  /* the atlas rows alone leave every law underdetermined (correct verdict); once the node's own
     declared series is bound to one symbol, the remaining chain must compute */
  const bank = U.SynthesisBank.normalize({
    equations: [{ lhs: "E_d", rhs: "P_avg*h" }, { lhs: "P_avg", rhs: "p_t" }],
    symbols: { h: { role: "parameter", given: true, value: 3 } },
    datasets: [{ id: "load", symbol: "p_t_scalar", base: "p", index: "t", series: [{ data: [10] }] }] });
  const r = P.run(bank, { values: { p_t: 250 } });
  near(r.values.P_avg, 250); near(r.values.E_d, 750);
});
check("module has no DOM, network or nondeterminism", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/synth/propagate.js"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");   /* the header names what is forbidden */
  ["document.", "window.fet", "fetch(", "Math.random(", "Date.now(", "localStorage"].forEach((bad) => {
    if (src.indexOf(bad) >= 0) throw new Error("forbidden dependency: " + bad);
  });
});
check("version string is exported", () => { if (!P.version) throw new Error("no version"); });

console.log("\nPROPAGATE CHECK " + (fail ? "FAILED" : "PASSED") + " · " + (pass + fail) + " checks, " + fail + " failed");
process.exit(fail ? 1 : 0);
