/* U3VE v15 gate: the identifiability layer built on the exact symbolic core.
   node tools/ident-check.js

   What this gate owns: the claim that a verdict is actionable and never fabricated.
     · a parameter invisible to every formula is a phantom, not a weak direction;
     · a symmetry is proved by substitution over ALL observables, never vacuously;
     · identifiability is judged row-per-observation, so a line fitted to 5 points is
       certified while the same line at 1 point is honestly refused;
     · every negative verdict names what to measure next, or says that no measurement
       in the bank can help;
     · the exact verdict never contradicts the numeric verdict that v14 produced.

   Deterministic, no network, no DOM. */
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
  "assets/synth/diagnose.js", "assets/synth/ident.js", "assets/atlas/atlas-synth.js"
].forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f }));

const U = sandbox.U3VE;
const G = U.ModelGraph;
const I = U.Identification;
let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); console.log("  ok  " + name); pass++; }
  catch (e) { console.log("FAIL  " + name + "\n      " + e.message); fail++; }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); }
function near(a, b, tol, msg) {
  if (!(Math.abs(a - b) <= (tol || 1e-9) * (1 + Math.abs(b)))) throw new Error((msg || "value") + ": " + a + " vs " + b);
}
function bank(symbols, equations) { return { symbols: symbols, equations: equations, constraints: [] }; }

check("modules exported", () => {
  if (!I) throw new Error("U3VE.Identification missing");
  ["verdict", "phantoms", "symmetryGroups", "completionPlan", "exactJacobian", "dataJacobian",
   "rankOf", "pivotColumns"].forEach((k) => { if (typeof I[k] !== "function") throw new Error("Ident." + k + " missing"); });
});

/* ---------------------------------------- phantom parameters ---------------------------------------- */
check("a parameter no formula mentions is a phantom, not a weak direction", () => {
  const b = bank(
    { a: { role: "parameter" }, k: { role: "parameter" }, x: { role: "independent", value: 2 }, y: { role: "output" } },
    [{ id: "e1", lhs: "y", rhs: "a*x", target: "y", kind: "equation" }]);
  const v = I.verdict(b);
  eq(v.phantom.map((p) => p.name).join(","), "k");
  eq(v.live.indexOf("k"), -1, "a phantom must not be counted as a live parameter");
  eq(v.symmetries.length, 0, "an unused parameter is not a finite symmetry");
  if (v.status === "certified") throw new Error("k invisible yet status certified");
  if (v.headline.indexOf("k") < 0) throw new Error("headline does not name the phantom: " + v.headline);
});
check("phantoms are proven by an exact zero derivative", () => {
  const b = bank({ a: { role: "parameter" }, z: { role: "parameter" }, x: { role: "independent", value: 3 } },
    [{ id: "e1", lhs: "q", rhs: "a*x^2", kind: "definition" }]);
  const p = I.phantoms(["q-a*x^2"], ["a", "z"]);
  eq(p.phantom.map((x) => x.name).join(","), "z");
  eq(p.phantom[0].proof, "exact");
});
check("a parameter that only looks weak (small data range) is NOT a phantom", () => {
  /* 1e-9 sensitivity would fail a threshold test; the exact derivative says it is present */
  const b = bank({ a: { role: "parameter" }, x: { role: "independent", value: 1e-9 } },
    [{ id: "e1", lhs: "y", rhs: "a*x", kind: "definition" }]);
  eq(I.phantoms(["y-a*x"], ["a"]).phantom.length, 0);
});

/* ---------------------------------------- discrete symmetries ---------------------------------------- */
check("a^2 gives the two-branch symmetry a ~ -a", () => {
  const b = bank({ a: { role: "parameter", value: 2 }, x: { role: "independent", value: 3 }, y: { role: "output" } },
    [{ id: "e1", lhs: "y", rhs: "a^2*x", target: "y", kind: "equation" }]);
  const v = I.verdict(b);
  eq(v.status, "finite-symmetry");
  eq(v.symmetries[0].param, "a");
  eq(v.symmetries[0].kind, "negation");
  if (!v.symmetries[0].proofs.length) throw new Error("symmetry reported without a proof");
  if (v.rank !== v.needed) throw new Error("a symmetry is not a rank deficiency: rank must be full");
});
check("a linear term breaks the negation symmetry", () => {
  const b = bank({ a: { role: "parameter", value: 2 }, x: { role: "independent", value: 3 }, y: { role: "output" } },
    [{ id: "e1", lhs: "y", rhs: "a^2*x + a", target: "y", kind: "equation" }]);
  const v = I.verdict(b);
  eq(v.symmetries.length, 0, "a + a is not invariant under a -> -a");
});
check("symmetry must hold for EVERY observable that mentions the parameter", () => {
  /* e1 is even in a, e2 is not: the model as a whole distinguishes the branches */
  const b = bank(
    { a: { role: "parameter", value: 2 }, x: { role: "independent", value: 3 },
      y: { role: "output" }, w: { role: "output" } },
    [{ id: "e1", lhs: "y", rhs: "a^2*x", target: "y", kind: "equation" },
     { id: "e2", lhs: "w", rhs: "a*x", target: "w", kind: "equation" }]);
  eq(I.verdict(b).symmetries.length, 0);
});
check("a + 1/a is invariant under the inverse symmetry a ~ 1/a", () => {
  const b = bank({ a: { role: "parameter", value: 2 }, y: { role: "output" } },
    [{ id: "e1", lhs: "y", rhs: "a + 1/a", target: "y", kind: "equation" }]);
  const v = I.verdict(b);
  eq(v.symmetries.map((s) => s.kind).join(","), "inverse");
});
check("x/a distinguishes a from 1/a — no inverse symmetry reported", () => {
  const b = bank({ a: { role: "parameter", value: 2 }, x: { role: "independent", value: 3 }, y: { role: "output" } },
    [{ id: "e1", lhs: "y", rhs: "x/a", target: "y", kind: "equation" }]);
  eq(I.verdict(b).symmetries.filter((s) => s.kind === "inverse").length, 0);
});

/* ---------------------------------------- data decides the rank ---------------------------------------- */
check("a line measured at 5 points is certified", () => {
  const b = bank(
    { a: { role: "parameter", value: 2 }, b: { role: "parameter", value: 1 },
      x: { role: "independent", value: [1, 2, 3, 4, 5] }, y: { role: "output", value: [3, 5, 7, 9, 11] } },
    [{ id: "e1", lhs: "y", rhs: "a*x+b", target: "y", kind: "equation" }]);
  const v = I.verdict(b);
  eq(v.rows, 5, "one Jacobian row per observation");
  eq(v.rank, 2); eq(v.needed, 2);
  eq(v.status, "certified");
});
check("a line measured at 1 point is refused, with the reason stated", () => {
  const b = bank(
    { a: { role: "parameter", value: 2 }, b: { role: "parameter", value: 1 },
      x: { role: "independent", value: 3 }, y: { role: "output" } },
    [{ id: "e1", lhs: "y", rhs: "a*x+b", target: "y", kind: "equation" }]);
  const v = I.verdict(b);
  eq(v.status, "unidentifiable");
  eq(v.rank, 1); eq(v.needed, 2);
  if (!v.plan) throw new Error("a negative verdict must carry a plan");
  if (String(v.plan.note).indexOf("more measurement") < 0) throw new Error("plan does not say what to add: " + v.plan.note);
  if (String(v.plan.note).indexOf("x") < 0) throw new Error("plan must name the variable to vary: " + v.plan.note);
});
check("data-bound datasets feed the same verdict (atlas shape)", () => {
  const b = bank(
    { a: { role: "parameter", value: 2 }, b: { role: "parameter", value: 1 }, t: { role: "independent" }, E: { role: "output" } },
    [{ id: "e1", lhs: "E_t", rhs: "a*t+b", target: "E_t", kind: "equation" }]);
  b.datasets = [{ id: "s1", base: "E", index: "t", symbol: "E_t", values: [3, 5, 7, 9], x: [1, 2, 3, 4] }];
  const v = I.verdict(b);
  eq(v.rows, 4, "a bound dataset must unroll to its rows");
  eq(v.rank, 2);
});
check("rank is a lower bound when atoms block differentiation", () => {
  const b = bank(
    { a: { role: "parameter" }, b: { role: "parameter" }, x: { role: "independent", value: [1, 2, 3] },
      y: { role: "output", value: [2, 4, 6] } },
    [{ id: "e1", lhs: "y", rhs: "a*x + min(b,5)", target: "y", kind: "equation" }]);
  const v = I.verdict(b);
  if (v.exact && v.status === "certified") throw new Error("min() blocked a column; verdict claimed exactness");
  if (v.blocked.indexOf("b") < 0 && v.status === "certified") throw new Error("a blocked column must be visible");
});

/* ---------------------------------------- exact vs numeric never disagree ---------------------------------------- */
function numericVerdict(b, names, scope) {
  /* residualPlan closes over the scope object it was handed, so the iterate must be written back
     into THAT object — a copy would leave every evaluation identical and force a spurious rank 0. */
  const live = Object.create(null);
  Object.keys(scope).forEach(function (k) { live[k] = scope[k]; });
  const plan = G.residualPlan(b, live, {});
  const theta0 = names.map((n) => Number((b.symbols[n] || {}).value) || 1);
  const jac = G.numericJacobian(function (th) {
    const vec = th == null ? theta0 : th;
    names.forEach(function (nm, i) { live[nm] = vec[i]; });
    return plan.items.map(function (it) {
      var v; try { v = it.fn(); } catch (e) { return NaN; }
      return isFinite(v) ? v : NaN;
    });
  }, theta0, {});
  return G.identifiability(jac.J, names, {});
}
check("the exact verdict agrees with v14's numeric rank on estimable banks", () => {
  const b1 = bank({ a: { role: "parameter", value: 2 }, x: { role: "independent", value: [1, 2, 3] }, y: { role: "output", value: [2, 4, 6] } },
    [{ id: "e1", lhs: "y", rhs: "a*x", target: "y", kind: "equation" }]);
  const b2 = bank({ a: { role: "parameter", value: 2 }, b: { role: "parameter", value: 1 },
    x: { role: "independent", value: [1, 2, 3, 4] }, y: { role: "output", value: [3, 5, 7, 9] } },
    [{ id: "e1", lhs: "y", rhs: "a*x+b", target: "y", kind: "equation" }]);
  const b3 = bank({ a: { role: "parameter", value: 1 }, b: { role: "parameter", value: 1 },
    x: { role: "independent", value: [1, 2, 3, 4] }, y: { role: "output", value: [2, 4, 6, 8] } },
    [{ id: "e1", lhs: "y", rhs: "a*b*x", target: "y", kind: "equation" }]);
  const series = function (name, vals) { return { __series: true, base: name, index: "t", values: vals, x: vals.map(function (v, i) { return i + 1; }), start: 1 }; };
  const banks = [b1, b2, b3];
  const scopes = [
    { a: 2, y: 2, x: series("x", [1, 2, 3]) },
    { a: 2, b: 1, y: 3, x: series("x", [1, 2, 3, 4]) },
    { a: 1, b: 1, y: 2, x: series("x", [1, 2, 3, 4]) }
  ];
  const namesList = [["a"], ["a", "b"], ["a", "b"]];
  namesList.forEach(function (c, idx) {
    const J = I.dataJacobian(banks[idx], c, scopes[idx], {});
    const exactRank = I.rankOf(J.matrix, 1e-9).rank;
    /* v14's numeric path, on the same rows and the same starting point */
    const num = numericVerdict(banks[idx], c, scopes[idx]);
    if (!num || num.rank == null) throw new Error("numeric path unavailable");
    /* a*b*x is degenerate in both worlds: one observable cannot split a product */
    if (idx === 2 && !(exactRank <= 1 && num.rank <= 1)) {
      throw new Error("degenerate product must be rank-deficient in both: exact " + exactRank + " numeric " + num.rank);
    }
    if (idx !== 2 && exactRank !== c.length) {
      throw new Error("case " + idx + " exact rank " + exactRank + " of " + c.length + " (numeric said " + num.rank + ")");
    }
    if (idx !== 2 && num.rank < c.length) throw new Error("case " + idx + " numeric rank " + num.rank + " contradicts the exact " + exactRank);
  });
});
check("exact Jacobian matches finite differences entry by entry", () => {
  const exprs = ["a*x^2+b", "exp(-a*x)", "a/(b+x)"];
  const names = ["a", "b", "x"];
  const sc = { a: 1.7, b: 0.8, x: 1.3 };
  const J = I.exactJacobian(exprs, names, sc, {}).matrix;
  exprs.forEach(function (e, i) { names.forEach(function (v, j) {
    const h = 1e-6, f1 = Object.assign({}, sc), f2 = Object.assign({}, sc);
    f1[v] = sc[v] + h; f2[v] = sc[v] - h;
    near(J[i][j], (sandbox.Expr.compile(e)(f1) - sandbox.Expr.compile(e)(f2)) / (2 * h), 1e-4, e + " d/d" + v);
  }); });
});

/* ---------------------------------------- completion plan ---------------------------------------- */
check("a missing equation is closed by naming the observable to measure", () => {
  /* c appears in e2 only as a multiplier of an unmeasured output: measuring q makes it resolvable */
  const b = bank({
    a: { role: "parameter", value: 1 }, c: { role: "parameter", value: 1 },
    x: { role: "independent", value: [1, 2, 3] }, y: { role: "output", value: [1, 2, 3] },
    q: { role: "output" }
  }, [{ id: "e1", lhs: "y", rhs: "a*x", target: "y", kind: "equation" },
      { id: "e2", lhs: "q", rhs: "c*x", target: "q", kind: "equation" }]);
  const plan = I.completionPlan(b, { params: ["a", "c"] });
  if (!plan.ok) throw new Error("plan refused: " + plan.error);
  if (plan.steps.length && plan.steps[0].add !== "q") throw new Error("expected q, got " + plan.steps[0].add);
  if (plan.steps.length && plan.steps[0].resolves.indexOf("c") < 0) throw new Error("step must name what it resolves");
});
check("the plan is deterministic across runs", () => {
  const b = bank({
    a: { role: "parameter", value: 1 }, c: { role: "parameter", value: 1 }, d: { role: "parameter", value: 1 },
    x: { role: "independent", value: [1, 2, 3] }, y: { role: "output", value: [1, 2, 3] },
    q: { role: "output" }, w: { role: "output" }, z: { role: "output" }
  }, [{ id: "e1", lhs: "y", rhs: "a*x", target: "y", kind: "equation" },
      { id: "e2", lhs: "q", rhs: "c*x", target: "q", kind: "equation" },
      { id: "e3", lhs: "w", rhs: "d*x", target: "w", kind: "equation" }]);
  const a = JSON.stringify(I.completionPlan(b, { params: ["a", "c", "d"] }));
  const c = JSON.stringify(I.completionPlan(b, { params: ["a", "c", "d"] }));
  eq(a, c, "same bank must give a byte-identical plan");
});
check("an unresolvable bank says so instead of returning an empty success", () => {
  const b = bank({ a: { role: "parameter", value: 1 }, x: { role: "independent", value: [2] }, y: { role: "output", value: [2] } },
    [{ id: "e1", lhs: "y", rhs: "a*x", target: "y", kind: "equation" }]);
  const p = I.completionPlan(b, { params: ["a", "ghost"] });
  if (p.ok && p.unresolved.indexOf("ghost") < 0) throw new Error("ghost must stay unresolved");
  if (p.ok && p.unresolved.length && !p.need && !p.steps.length) throw new Error("unresolved without a stated need");
});

/* ---------------------------------------- no bank is assessed without content ---------------------------------------- */
check("an empty bank is not-assessable, never certified", () => {
  const v = I.verdict(bank({ a: { role: "parameter" } }, []));
  eq(v.ok, false); eq(v.status, "not-assessable");
});
check("a bank without parameters is not-assessable", () => {
  const v = I.verdict(bank({ x: { role: "independent", value: 1 } }, [{ id: "e1", lhs: "y", rhs: "x^2", kind: "definition" }]));
  eq(v.ok, false);
});

/* ---------------------------------------- Atlas integration ---------------------------------------- */
check("a real France node returns an honest verdict", () => {
  const payload = JSON.parse(fs.readFileSync(path.join(ROOT, "data/fixtures/fr-payload-subset.json"), "utf8"));
  const b = U.AtlasSynth.bankForNode(payload, "N2G01");
  const v = I.verdict(b);
  if (!v.ok && v.status !== "not-assessable") throw new Error("verdict failed: " + v.error);
  if (v.ok) {
    ["invisible", "finite-symmetry", "unidentifiable", "partially-undecidable", "certified", "certified-with-phantoms"]
      .indexOf(v.status) >= 0 || (() => { throw new Error("unknown status " + v.status); })();
    if (!v.headline || v.headline.length < 10) throw new Error("verdict must be explainable");
    if (v.status === "certified" && !v.exact) throw new Error("certified without exactness");
  }
});
check("verdicts on atlas nodes are stable across two runs", () => {
  const payload = JSON.parse(fs.readFileSync(path.join(ROOT, "data/fixtures/fr-payload-subset.json"), "utf8"));
  const ids = ["N2G01", "NBLK01", "G45WX"];
  ids.forEach(function (id) {
    const a = JSON.stringify(I.verdict(U.AtlasSynth.bankForNode(payload, id), null, { maxRows: 4 }));
    const c = JSON.stringify(I.verdict(U.AtlasSynth.bankForNode(payload, id), null, { maxRows: 4 }));
    eq(a, c, id + " verdict drifted");
  });
});

/* ---------------------------------------- structural guards ---------------------------------------- */
check("module has no DOM, network or nondeterminism", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/synth/ident.js"), "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^[ \t]*\/\/.*$/gm, " ");
  [[/=>/, "arrow function"], [/\bMath\.random\b/, "Math.random"], [/\bDate\s*\(/, "Date"],
   [/\bdocument\b/, "document"], [/\bfetch\s*\(/, "fetch"]].forEach(function (b) {
    if (b[0].test(code)) throw new Error("forbidden: " + b[1]);
  });
});
check("version string is exported", () => { if (!I.version) throw new Error("no version"); });


/* ------- the chain the product exists for: bank + real data -> system -> solution ------- */
function frSeries(id, n) {
  const payload = JSON.parse(fs.readFileSync(path.join(ROOT, "data/fixtures/fr-payload-subset.json"), "utf8"));
  const row = payload.series.find((x) => x.id === id);
  if (!row) throw new Error("fixture series missing: " + id);
  return { x: row.years.slice(0, n).map(Number), v: row.values.slice(0, n).map(Number) };
}
function dataBank(eqs, symbols, s, n) {
  return U.SynthesisBank.normalize({
    equations: eqs, symbols: symbols,
    datasets: [{ id: "load", symbol: "p_t", base: "p", index: "t",
      x: s.x.slice(0, n), series: [{ data: s.v.slice(0, n) }], unit: "MW" }]
  });
}
check("a real France series plus a written law gives a certified, solved model", () => {
  const s = frSeries("rte-fr-consolidated-power-consumption", 12);
  const b = dataBank([{ lhs: "p_t", rhs: "a + b*t" }], { a: { role: "parameter" }, b: { role: "parameter" } }, s, 12);
  const v = I.verdict(b);
  if (v.status !== "certified") throw new Error("2 parameters over 12 distinct hours must be identifiable: " + v.headline);
  if (v.rank !== 2) throw new Error("rank " + v.rank);
  if (v.rows !== 12) throw new Error("one Jacobian row per observation, got " + v.rows);
  const fit = U.ModelGraph.leastSquares(b, { parameters: ["a", "b"], scope: U.SynthDiagnose.seriesScope(b) });
  if (!fit.ok || !fit.converged) throw new Error("no solution: " + JSON.stringify(fit.why || fit).slice(0, 120));
  if (!Number.isFinite(fit.rmse)) throw new Error("fit quality missing");
  let worst = 0;
  for (let k = 0; k < 12; k++) worst = Math.max(worst, Math.abs(fit.fit.a + fit.fit.b * s.x[k] - s.v[k]));
  const spread = Math.max.apply(null, s.v) - Math.min.apply(null, s.v);
  if (!(worst <= spread)) throw new Error("the solved model does not describe the data it was solved on");
});
check("the same law on one row is honestly refused, not solved", () => {
  const s = frSeries("rte-fr-consolidated-power-consumption", 1);
  const b = dataBank([{ lhs: "p_t", rhs: "a + b*t" }], { a: { role: "parameter" }, b: { role: "parameter" } }, s, 1);
  const v = I.verdict(b);
  if (v.status === "certified") throw new Error("1 row cannot identify 2 parameters");
  if (v.rank !== 1) throw new Error("one row constrains one direction, rank=" + v.rank);
  if (!v.plan) throw new Error("the refusal must come with a completion plan");
});
check("a duplicated column is unidentifiable and never trusted", () => {
  const s = frSeries("rte-fr-consolidated-power-consumption", 12);
  /* a·(1+t) + b·(2+2t) is the same direction twice: ∂r/∂a = −(1+t), ∂r/∂b = −2(1+t). No number of
     rows separates them, so this is the honest rank-deficient case (a + b·t + a·t is NOT: its
     columns are (1+t) and t, which differ by a constant and do span a plane). */
  const b = dataBank([{ lhs: "p_t", rhs: "a*(1 + t) + b*(2 + 2*t)" }], { a: { role: "parameter" }, b: { role: "parameter" } }, s, 12);
  const v = I.verdict(b);
  if (v.status !== "unidentifiable") throw new Error("expected unidentifiable, got " + v.status + " :: " + v.headline);
  const fit = U.ModelGraph.leastSquares(b, { parameters: ["a", "b"], scope: U.SynthDiagnose.seriesScope(b) });
  if (fit.trusted === true) throw new Error("an unidentifiable fit must not be presented as a solution");
});
check("an empty Jacobian is a verdict, not a crash", () => {
  const r = I.rankOf([]);
  if (r.rank !== 0) throw new Error("no rows must mean rank 0");
  const v = I.verdict(bank({ a: { role: "parameter" } }, []));
  if (v.ok !== false || !v.error) throw new Error("an empty bank must say what is missing");
});
check("assignment-style formulas are claims, not invisible rows", () => {
  /* observableTexts used to filter kind==="equation" only; the atlas writes p_t = a + b*t as an
     assignment, so every law-shaped bank came back not-assessable while its own Jacobian rows
     were computed from the very same equations. */
  const s = frSeries("rte-fr-consolidated-power-consumption", 8);
  const b = dataBank([{ lhs: "p_t", rhs: "a + b*t" }], { a: { role: "parameter" }, b: { role: "parameter" } }, s, 8);
  const obs = I.observableTexts(b);
  if (!obs.length) throw new Error("an assignment law produced no observable claim");
  if (obs.join(" ").indexOf("b*t") < 0) throw new Error("law body dropped: " + JSON.stringify(obs));
});
console.log("\nIDENT CHECK " + (fail ? "FAILED" : "PASSED") + " · " + (pass + fail) + " checks, " + fail + " failed");
process.exit(fail ? 1 : 0);
