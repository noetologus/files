/* U3VE v15 gate: the exact symbolic core.
   node tools/symbolic-check.js

   What this gate owns and nothing else does: the claim that a derivative is EXACT.
   Two independent oracles are used, so the kernel cannot certify itself:
     1. numeric central differences through the existing Expr evaluator — catches wrong values;
     2. hand-written expected canonical forms — catches wrong simplifications.
   A third class of checks protects the honesty flags: whenever the kernel refuses to expand
   something, it must SAY so (blocked/lossy), and a zero derivative must never be reported as a
   proof when an unexpanded atom was involved.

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
  "assets/expr.js",
  "assets/synth/symbolic.js"
].forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f }));

const U = sandbox.U3VE;
const E = sandbox.Expr;
const S = U.Symbolic;
let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); console.log("  ok  " + name); pass++; }
  catch (e) { console.log("FAIL  " + name + "\n      " + e.message); fail++; }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); }
function near(a, b, tol, msg) {
  if (!(Math.abs(a - b) <= (tol || 1e-9) * (1 + Math.abs(b)))) throw new Error((msg || "value") + ": " + a + " vs " + b);
}
function text(expr, opts) { const c = S.canonical(expr, opts); if (!c.ok) throw new Error("canonical refused " + expr + ": " + c.error); return c.text; }
function derive(expr, v, opts) { const d = S.diff(expr, v, opts); if (!d.ok) throw new Error("diff refused " + expr + " d/d" + v + ": " + d.error); return d; }
/* the numeric reference the kernel must not contradict */
function fd(expr, v, scope, h) {
  const fn = E.compile(expr), s1 = Object.assign({}, scope), s2 = Object.assign({}, scope);
  s1[v] = scope[v] + h; s2[v] = scope[v] - h;
  return (fn(s1) - fn(s2)) / (2 * h);
}
function value(expr, scope, opts) {
  const c = S.canonical(expr, opts);
  if (!c.ok) throw new Error("canonical refused " + expr);
  return S.evalRf(c.rf, scope);
}
const POS = { a: 2, b: 3, c: 5, d: 4, x: 1.4, y: 2.1, z: 0.9, k: 0.7, T: 1.1, tau: 0.5, R: 2, r: 1.9,
  V: 6, V_i: 1.3, V_j: 0.9, G_ij: 1.2, P_t: 5, dt: 0.25, n_S_N: 4, P: 7, Q: 6, h: 0.5, w: 1.2, s: 2.5, i: 2, t: 3 };

check("module exported", () => {
  if (!S) throw new Error("U3VE.Symbolic missing");
  ["canonical", "diff", "dependsOn", "jacobianAt", "equals", "evalRf"].forEach((k) => {
    if (typeof S[k] !== "function") throw new Error("Symbolic." + k + " missing");
  });
});

/* ---------------- canonical form ---------------- */
check("like terms collapse exactly", () => {
  eq(text("x+x"), "2*x");
  eq(text("2*x+3*x-x"), "4*x");
  eq(text("x-x"), "0");
  eq(text("7"), "7");
});
check("products of powers merge on rational exponents", () => {
  eq(text("sqrt(x)*x", { nonnegative: ["x"] }), "x^(3/2)");
  eq(text("x^2*x^3"), "x^5");
  eq(text("x^2/x^2"), "1");
  eq(text("a^2*b/(a*b)"), "a");
});
check("binomial expansion is exact", () => {
  eq(text("(x+1)^2"), "x^2 + 2*x + 1");
  eq(text("(a+b)^3"), "a^3 + 3*a^2*b + 3*a*b^2 + b^3");
  eq(text("(x+1)*(x-1)"), "x^2 - 1");
});
check("signs survive a rational combination", () => {
  eq(text("a-b"), "a - b");
  eq(text("-b^3"), "-b^3");
  eq(text("a^3-b^3"), "a^3 - b^3");
  eq(text("2-a"), "-a + 2");
  eq(value("a^3-3*a^2*b+3*a*b^2-b^3", POS), Math.pow(POS.a - POS.b, 3));
});
check("a constant denominator folds into the coefficient", () => {
  eq(text("(2*a)/(4*a*b)"), "1/(2*b)");
  eq(value("(2*a)/(4*a*b)", POS), 1 / (2 * POS.b));
});
check("a symbolic denominator is NOT cancelled (no invented simplification)", () => {
  /* (a*x+b)/a has no common monomial factor across both terms — cancelling a would be a lie */
  eq(text("(a*x+b)/a"), "(a*x + b)/a");
  near(value("(a*x+b)/a", POS), (POS.a * POS.x + POS.b) / POS.a, 1e-12);
});
check("nested reciprocal collapses", () => {
  eq(text("1/(1/x)"), "x");
});
check("rational sum gets a common denominator", () => {
  eq(text("a/b+c/d"), "(a*d + b*c)/(b*d)");
  near(value("a/b+c/d", POS), POS.a / POS.b + POS.c / POS.d, 1e-12);
});

/* ---------------- exact derivative vs numeric oracle ---------------- */
const DERIV_CASES = [
  ["x^2+3*x", "x"], ["a*x+b", "a"], ["a*x+b", "b"], ["a*sin(y)", "y"], ["sin(a*b)", "a"],
  ["sqrt(x)", "x"], ["a/b", "b"], ["exp(k*T)", "k"], ["(a+b)^3", "a"], ["x/y+z", "y"],
  ["1/(1+exp(-k*x))", "x"], ["(V_i-V_j)^2/R", "V_i"], ["n_S_N*P", "P"], ["a*b*c-a-c", "c"],
  ["pi*r^2", "r"], ["a/b+c/d", "a"], ["sqrt(V_i^2+V_j^2)", "V_j"], ["(a+b)/(c+d)", "a"],
  ["sin(a)*cos(b)", "b"], ["x^-1", "x"], ["abs(a-x)", "a"], ["V*1.44", "V"]
];
DERIV_CASES.forEach(([expr, v]) => {
  check("exact d/d" + v + " " + expr + " matches central differences", () => {
    const d = derive(expr, v);
    if (d.blocked) throw new Error("unexpectedly blocked: " + JSON.stringify(d.lossy));
    const exact = value(expr, POS), h = 1e-6;
    void exact;
    const numeric = fd(expr, v, POS, h);
    const at = S.evalRf(d.rf, POS);
    near(at, numeric, 1e-4, "derivative value");
  });
});
check("a provably absent parameter gives an exact zero", () => {
  eq(derive("x^2+3*x", "a").zero, true);
  eq(derive("x^2+3*x", "a").exact, true);
  eq(derive("P_t*dt", "a").zero, true);
  eq(derive("a*x+b", "y").zero, true);
});
check("derivative text is re-parseable and agrees (render is not decoration)", () => {
  DERIV_CASES.forEach(([expr, v]) => {
    const d = derive(expr, v);
    if (!d.ok || d.blocked) return;
    const re = S.canonical(d.text);
    if (!re.ok) throw new Error("derivative text will not parse: " + d.text);
    near(S.evalRf(re.rf, POS), S.evalRf(d.rf, POS), 1e-9, "re-parse of " + expr + " d/d" + v + " -> " + d.text);
  });
});

/* ---------------- honesty: unexpanded things are declared, never assumed ---------------- */
check("symbolic exponent is refused for differentiation, not guessed", () => {
  const d = S.diff("x^y", "x");
  if (d.ok && d.exact) throw new Error("claimed exactness on x^y");
  if (d.ok && !d.blocked) throw new Error("blocked flag missing for x^y");
});
check("a non-analytic function blocks the derivative it touches", () => {
  const d = S.diff("min(a,b)+c", "a");
  if (d.ok && d.exact) throw new Error("min() is not differentiable here; exactness claimed");
  const dc = S.diff("min(a,b)+c", "c");
  if (!dc.ok || dc.text !== "1") throw new Error("c is plain in min(a,b)+c, derivative must be exactly 1, got " + (dc.ok ? dc.text : dc.error));
  if (!dc.exact) throw new Error("an unrelated min() must not make d/dc inexact");
});
check("opaque atoms still evaluate exactly like Expr", () => {
  const c = S.canonical("min(a,b)+max(c,d)");
  if (!c.ok) throw new Error("refused: " + c.error);
  near(value("min(a,b)+max(c,d)", POS), E.compile("min(a,b)+max(c,d)")(POS), 1e-12);
});
check("lossy list names what was not expanded", () => {
  const c = S.canonical("2^x+x");
  if (!c.ok) throw new Error("refused");
  if (c.exact) throw new Error("2^x stays an atom; exact must be false");
  if (!c.lossy.length) throw new Error("lossy empty while exact false");
});

/* ---------------- domain correctness (the classic symbolic trap) ---------------- */
check("sqrt(x^2) is |x|, not x, without a non-negativity assumption", () => {
  const neg = { x: -3 };
  eq(value("sqrt(x^2)", neg), 3);
  const d = derive("sqrt(x^2)", "x");
  if (d.zero) throw new Error("d/dx sqrt(x^2) reported as 0");
  near(S.evalRf(d.rf, { x: 3 }), 1, 1e-9);
  near(S.evalRf(d.rf, { x: -3 }), -1, 1e-9);
});
check("sqrt(x^2) collapses to x only when x is declared non-negative", () => {
  eq(text("sqrt(x^2)", { nonnegative: ["x"] }), "x");
  const c = S.canonical("sqrt(x^2)");
  if (c.text === "x") throw new Error("collapsed without an assumption");
});
check("even root of an even power stays exact at negatives", () => {
  eq(value("(x^4)^(1/2)", { x: -2 }), 4);
  eq(value("sqrt(x^6)", { x: -2 }), 8);
});
check("odd root keeps the sign", () => {
  eq(value("cbrt(x^3)", { x: -3 }), -3);
});
check("sqrt(a/b) is not a^(1/2)/b^(1/2) for negative operands", () => {
  const sc = { a: -4, b: -2 };
  near(value("sqrt(a/b)", sc), Math.sqrt(2), 1e-12);
});
check("assumptions are recorded when they buy a simplification", () => {
  const c = S.canonical("sqrt(a*b)", { nonnegative: ["a", "b"] });
  if (!c.ok) throw new Error("refused");
  if (!c.assumptions || !c.assumptions.length) throw new Error("no assumption recorded");
});

/* ---------------- series binder ---------------- */
check("a bounded sum unrolls exactly", () => {
  eq(text("sum(t,0,3,a*t^2)"), "14*a");
  eq(text("sum(i,1,4,a*i)"), "10*a");
  eq(text("sum(i,1,3,x)"), "3*x");
  eq(value("sum(t,0,3,a*t^2)", POS), POS.a * (0 + 1 + 4 + 9));
});
check("sum is differentiable after unrolling", () => {
  const d = derive("sum(t,0,3,a*t^2)", "a");
  if (d.blocked) throw new Error("blocked: " + JSON.stringify(d.lossy));
  eq(S.evalRf(d.rf, POS), 14);
});
check("an oversized sum stays an atom and says so", () => {
  const c = S.canonical("sum(t,0,2000,a*t)");
  if (c.ok && c.exact) throw new Error("claimed exactness on a 2001-term unroll");
});

/* ---------------- bounded sums: the atlas workhorse ---------------- */
const SUM_SCOPE = { V_i: 1.02, V_j: 0.98, G_ij: 0.5, B_ij: 0.1, theta_ij: 0.03, n_S_N: 24,
  P_ij: 3, dt: 0.25, a: 2, n: 10, R: 2, x: 1.4, i: 3, j: 5 };
const SUMS = [
  "sum(j,1,n_S_N,V_j*(G_ij*cos(theta_ij)+B_ij*sin(theta_ij)))",
  "sum(j,0,24,P_ij*dt)",
  "sum(i,1,n,a*i)",
  "V_i*sum(j,1,n_S_N,G_ij)",
  "sum(i,1,n,a*i^2)"
];
check("a symbolic-limit sum still evaluates like Expr", () => {
  SUMS.forEach(function (e) {
    const c = S.canonical(e);
    if (!c.ok) throw new Error("refused: " + e + " " + c.error);
    near(S.evalRf(c.rf, SUM_SCOPE), E.compile(e)(SUM_SCOPE), 1e-9, "value of " + e);
  });
});
check("d/dp of sum(f(p,i)) equals sum(d f/dp) numerically", () => {
  [["sum(i,1,n,a*i)", "a", 55], ["V_i*sum(j,1,n_S_N,G_ij)", "V_i", 12],
   ["sum(i,1,n,a*i^2)", "a", 385]].forEach(function (t) {
    const d = derive(t[0], t[1]);
    eq(d.blocked, false, t[0] + " d/d" + t[1] + " unexpectedly blocked");
    eq(S.evalRf(d.rf, SUM_SCOPE), t[2], "derivative value of " + t[0]);
  });
});
check("a bound index is not a free symbol", () => {
  const c = S.canonical("sum(i,1,n,a*i)");
  if (c.symbols.indexOf("i") >= 0) throw new Error("the bound index leaked into the symbol set");
  eq(c.symbols.join(","), "a,n");
});
check("differentiating by a limit is refused, not answered with 0", () => {
  const d = S.diff("sum(i,1,n,a*i)", "n");
  if (d.ok && d.zero && d.exact) throw new Error("claimed an exact zero for a limit dependency");
  if (d.ok && !d.blocked) throw new Error("a limit dependency must set blocked");
});
check("an absent symbol inside a sum gives an exact zero", () => {
  const d = derive("sum(j,1,n_S_N,G_ij)", "x");
  eq(d.zero, true);
  eq(d.blocked, false);
  eq(d.exact, true);
  /* while a symbol that sets the LIMIT stays undecided rather than getting a fabricated 0 */
  const dl = derive("sum(j,1,n_S_N,G_ij)", "n_S_N");
  eq(dl.blocked, true, "a limit dependency must be blocked");
});

/* ---------------- equality / redundancy primitives ---------------- */
check("equals proves identity and rejects a near-miss", () => {
  eq(S.equals("(a+b)^2", "a^2+2*a*b+b^2").equal, true);
  eq(S.equals("(a+b)^2", "a^2+b^2").equal, false);
  eq(S.equals("x/x+q", "1+q").equal, true);
});
check("subtract detects a redundant law exactly", () => {
  eq(S.subtract("2*(x+1)", "2*x+2").zero, true);
  eq(S.subtract("2*(x+1)", "2*x+3").zero, false);
});

/* ---------------- exact Jacobian (replaces central differences) ---------------- */
check("jacobianAt agrees with finite differences on a real bank shape", () => {
  const exprs = ["a*x+b", "a*sqrt(x)-b/2", "exp(-x/tau)*a", "a*b/(a+b)"];
  const names = ["a", "b", "tau"];
  const rfs = exprs.map((e) => S.canonical(e).rf);
  const sc = Object.assign({}, POS);
  const J = S.jacobianAt(rfs, names, sc);
  if (!J.ok) throw new Error("jacobian refused");
  exprs.forEach((e, i) => names.forEach((v, j) => {
    const h = 1e-6;
    const fn = E.compile(e), s1 = Object.assign({}, sc), s2 = Object.assign({}, sc);
    s1[v] = sc[v] + h; s2[v] = sc[v] - h;
    near(J.matrix[i][j], (fn(s1) - fn(s2)) / (2 * h), 1e-4, e + " d/d" + v);
  }));
});
check("jacobianAt flags non-exact rows instead of lying", () => {
  const rfs = ["min(a,b)", "x^y"].map((e) => S.canonical(e).rf);
  const J = S.jacobianAt(rfs, ["a", "y"], POS);
  if (J.exact) throw new Error("exact reported on non-differentiable atoms");
  if (!J.blocked.length) throw new Error("blocked list empty");
});

/* ---------------- determinism ---------------- */
check("byte-identical output across runs and input permutations", () => {
  const es = ["a*b+b*a+(a+b)^2", "b*a+a*b+(b+a)^2"];
  eq(text(es[0]), text(es[0]));
  eq(text(es[0]), text(es[1]));
  const run = () => S.canonical("sqrt(a^2+b^2)/(a*b)-c/d").text;
  eq(run(), run());
});
check("no DOM, no eval, no external symbols in the source", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/synth/symbolic.js"), "utf8");
  /* strip comments first: the header sentence "no eval, no new Function" must not satisfy its own rule */
  const code = src.replace(/\*[\s\S]*?\*\//g, " ").replace(/^[ \t]*\/\/.*$/gm, " ");
  const banned = [
    [/\beval\s*\(/, "eval"], [/new Function/, "new Function"], [/\brequire\s*\(/, "require"],
    [/document/, "document"], [/\bfetch\s*\(/, "fetch"], [/XMLHttpRequest/, "XMLHttpRequest"],
    [/\bDate\s*\(/, "Date breaks byte-reproducibility"], [/Math.random/, "Math.random"]
  ];
  banned.forEach(function (b) { if (b[0].test(code)) throw new Error("forbidden construct: " + b[1]); });
  if (/=>/.test(code)) throw new Error("arrow function present (ES5 target)");
});

console.log("\nSYMBOLIC CHECK " + (fail ? "FAILED" : "PASSED") + " · " + (pass + fail) + " checks, " + fail + " failed");
process.exit(fail ? 1 : 0);
