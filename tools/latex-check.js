#!/usr/bin/env node
/* Contract tests for the LaTeX canonicalizer (v14) — the atlas formula channel. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const sandbox = { console, Math, JSON, Date, Number, Object, Array, String, RegExp, isFinite, parseFloat, parseInt, Map, Set, Error, TypeError };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
["assets/expr.js", "assets/ingest/ingest-latex.js"].forEach((f) =>
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f })
);
const U = sandbox.U3VE;
let ok = 0, fail = 0;
function truth(cond, m) { if (!cond) throw new Error(m || "assertion failed"); }
function check(name, fn) {
  try { fn(); ok++; } catch (e) { fail++; console.error(`FAIL ${name}: ${e.message}`); }
}
function eq(a, b, m) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error(`${m || "mismatch"}: ${sa} !== ${sb}`);
}
function near(a, b, eps, m) {
  if (!Number.isFinite(a) || Math.abs(a - b) > (eps || 1e-9)) throw new Error(`${m || "not near"}: ${a} vs ${b}`);
}
function one(tex) {
  const r = U.IngestLatex.equations(tex);
  if (!r.length) throw new Error("no equations from " + tex);
  return r;
}
function compile(side) { return sandbox.Expr.tryCompile(side); }
function value(tex, scope, idx) {
  const e = one(tex)[idx || 0];
  const c = compile(e.rhs);
  if (!c.ok) throw new Error("rhs not compilable: " + e.rhs + " :: " + c.error);
  return c.fn(scope || {});
}

/* ---------- 1. scalar core ---------- */
check("mass-energy identity", () => {
  const e = one("E=mc^2")[0];
  eq([e.lhs, e.op, e.rhs], ["E", "=", "m*(c^(2))"]);
  eq(e.status, "embedded");
  near(value("E=mc^2", { m: 2, c: 3 }), 18);
});
check("explicit product and acronym merge", () => {
  const e = one("LCOE=CRF\\cdot C+OPEX")[0];
  eq([e.lhs, e.rhs], ["LCOE", "CRF*C +(OPEX)"]);   // acronym merges, explicit product survives
  near(value("y=CRF\\cdot C+OPEX", { CRF: 2, C: 3, OPEX: 4 }), 10);
});
check("fraction with subscripted variables", () => {
  const e = one("P_{ij}=\\frac{V_i\\theta_i-V_j\\theta_j}{x_{ij}}")[0];
  eq(e.status, "embedded");
  eq(e.vars, ["P_ij", "V_i", "V_j", "theta_i", "theta_j", "x_ij"]);
  near(value("P_{ij}=\\frac{V_i\\theta_i-V_j\\theta_j}{x_{ij}}", { V_i: 2, theta_i: 1, V_j: 1, theta_j: 1, x_ij: 1 }), 1);
});
check("thousands separator 1{,}48", () => {
  const e = one("E^{rev}=1{,}48")[0];
  near(value("E^{rev}=1{,}48"), 1.48, 1e-12);
});
check("percent is a fraction", () => {
  near(value("eff=15\\%"), 0.15, 1e-12);
});
check("power-law and negative exponent", () => {
  near(value("y=(1+r)^{-1}", { r: 1 }), 0.5);
  near(value("y=x^{-1}", { x: 4 }), 0.25);
});

/* ---------- 2. relations, constraints, statements ---------- */
check("chained relation becomes two statements", () => {
  const r = one("\\eta=1-\\frac{T_c}{T_h}\\le 1-\\frac{273}{T_h}");
  eq(r.length, 2);
  eq([r[0].kind, r[1].kind], ["equation", "constraint"]);
  eq(r[1].op, "<=");
});
check("inequality keeps direction", () => {
  const e = one("\\sum_{t=0}^{24} p_t \\le 100")[0];
  eq(e.op, "<=");
  eq(e.kind, "constraint");
});
check("comma-separated statements split", () => {
  const r = one("P_i = V_i\\sum_{j\\in\\mathcal{N}} V_j(G_{ij}\\cos\\theta_{ij}),\\qquad Q_i = V_i\\sum_{j\\in\\mathcal{N}} V_j(G_{ij}\\sin\\theta_{ij})");
  eq(r.length, 2);
  eq([r[0].lhs, r[1].lhs], ["P_i", "Q_i"]);
});
check("range declaration is embedded", () => {
  const e = one("t in [0, 24]")[0];
  eq([e.kind, e.status, e.lhs, e.rhs], ["range", "embedded", "t", "0..24"]);
});

/* ---------- 3. summation semantics ---------- */
check("sum compiles and evaluates over an explicit range", () => {
  const e = one("\\sum_{t=0}^{24} p_t \\le 100")[0];
  eq(e.status, "computable-with-data");
  const c = compile(e.lhs);
  if (!c.ok) throw new Error("sum lhs must compile: " + c.error);
  near(c.fn({ p_t: 2 }), 50);            // 25 terms x 2
});
check("sum over a set requires the set size, no invented bound", () => {
  const e = one("Q_i = V_i\\sum_{j\\in\\mathcal{N}} V_j")[0];
  eq(e.status, "computable-with-data");
  if (!/n_S_N/.test(e.rhs)) throw new Error("expected set-size symbol n_S_N in " + e.rhs);
  const c = compile(e.rhs);
  if (!c.ok) throw new Error("rhs must compile: " + c.error);
  near(c.fn({ V_i: 1, V_j: 3, n_S_N: 4 }), 12);
});
check("symbolic bound stays symbolic", () => {
  const e = one("NPV=\\sum_{t=0}^{n}\\frac{R_t}{(1+r)^t}")[0];
  if (!/,n,/.test(e.rhs)) throw new Error("bound 'n' must survive: " + e.rhs);
  const c = compile(e.rhs);
  if (!c.ok) throw new Error("must compile: " + c.error);
  near(c.fn({ R_t: 2, r: 0, n: 3 }), 8);
});

/* ---------- 4. structural objects are reported, not mangled ---------- */
check("matrix kept as structure and refused by the solver", () => {
  const r = one("\\begin{bmatrix}\\Delta P\\\\ \\Delta Q\\end{bmatrix}=\\begin{bmatrix}H & N\\\\ J & L\\end{bmatrix}\\begin{bmatrix}\\Delta\\theta\\end{bmatrix}");
  eq(r[0].status, "display-only");
  if (!r[0].diagnostics.some((d) => d.code === "latex.matrix")) throw new Error("matrix diagnostic missing");
  if (!/\[\[|\]\]/.test(r[0].lhs + r[0].rhs)) throw new Error("matrix must remain visible in text");
});
check("matrix() returns shape and cells", () => {
  const m = U.IngestLatex.matrix("\\begin{bmatrix}H & N\\\\ J & L\\end{bmatrix}");
  eq(m.matrices.length, 1);
  eq(m.matrices[0].shape, [2, 2]);
  eq(m.matrices[0].cells, [["H", "N"], ["J", "L"]]);
});
check("piecewise becomes if() preserving order", () => {
  const e = one("p=\\begin{cases}P^{max}, & S\\ge S_0\\\\ 0, & S<S_0\\end{cases}")[0];
  if (!/^if\(/.test(e.rhs)) throw new Error("expected if(...) got " + e.rhs);
  const c = compile(e.rhs);
  if (!c.ok) throw new Error("piecewise must compile: " + c.error);
  near(c.fn({ S: 10, S_0: 5, P_max: 7 }), 7);
  near(c.fn({ S: 1, S_0: 5, P_max: 7 }), 0);
});
check("integral is reported as needing quadrature", () => {
  const e = one("W=\\int_{0}^{1} p\\,dt");
  const has = e.some((x) => x.requirements.indexOf("quadrature") >= 0);
  if (!has) throw new Error("integral must demand a quadrature requirement: " + JSON.stringify(e));
});
check("derivative is reported, never silently dropped", () => {
  const r = one("\\dot Q = \\dot m c_p \\Delta T");
  if (!r.some((x) => x.requirements.indexOf("derivative") >= 0)) throw new Error("derivative requirement missing");
});
check("optimization binder is not faked as an equation", () => {
  const r = one("\\min_{x}\\ c^{\\top}x");
  if (!r.some((e) => e.requirements.some((k) => /argmin|min_binder/.test(k)) || e.status === "display-only"))
    throw new Error("argmin must be declared: " + JSON.stringify(r.map((e) => e.status + "/" + e.requirements)));
});
check("implication arrow splits statements and is announced", () => {
  const r = one("c_g^{\\prime}(P_g)=\\lambda\\ \\Rightarrow\\ P_g=\\bar P");
  const announced = r.some((e) => e.diagnostics.some((d) => d.code === "latex.implication_split"));
  if (!announced) throw new Error("arrow split must be reported");
});

/* ---------- 5. honesty guarantees ---------- */
check("nothing is silently dropped: unknown command produces a diagnostic", () => {
  const r = one("y=\\unknowncmd{x}");
  if (!r[0].diagnostics.length) throw new Error("expected diagnostics for unknown command");
});
check("garbage is rejected, never marked embedded", () => {
  for (const junk of ["", "???", "###", "\\;", "text only"]) {
    const r = U.IngestLatex.equations(junk);
    if (r.some((e) => e.status === "embedded")) throw new Error("junk accepted: " + junk);
  }
});
check("deterministic: same tex -> same result", () => {
  const t = "LCOE=\\frac{C^{inv}\\,CRF+OPEX}{\\sum_t \\eta^{rt}\\,\\Delta E^{dis}_t}";
  eq(U.IngestLatex.equations(t), U.IngestLatex.equations(t), "non-deterministic output");
});
check("provenance: tex is always preserved", () => {
  const t = "P_{ij}=\\frac{V_i\\theta_i}{x_{ij}}";
  one(t).forEach((e) => { if (e.tex !== t) throw new Error("tex lost"); });
});
check("toBankFragments yields usable bank rows", () => {
  const f = U.IngestLatex.toBankFragments("P_{ij}=\\frac{V_i\\theta_i-V_j\\theta_j}{x_{ij}}");
  if (!f.length) throw new Error("no fragments");
  eq(["kind", "lhs", "rhs", "op", "tex", "source", "vars"].every((k) => f[0][k] !== undefined), true);
  eq(f[0].kind, "equation");
});

/* ---------- 6. corpus coverage (real atlas numbers) ---------- */
check("audit() reports coverage honestly", () => {
  const a = U.IngestLatex.audit([
    "E=mc^2",
    "\\begin{bmatrix}H & N\\\\ J & L\\end{bmatrix}",
    "NPV=\\sum_{t=0}^{n}\\frac{R_t-C_t}{(1+r)^t}",
    "???"
  ]);
  eq(a.items, 4);
  eq(a.embedded + a.computable + a.display_only + a.rejected, a.items);
  if (a.computable_pct <= 0) throw new Error("coverage must be positive on real formulas");
});
check("France-scale corpus keeps the channel open (>80% usable)", () => {
  const file = "/root/projects/france/data/payload/payload.json";
  if (!fs.existsSync(file)) { console.log("  (france payload absent — corpus check skipped)"); return; }
  const p = JSON.parse(fs.readFileSync(file, "utf8"));
  const items = [];
  (p.nodes || []).forEach((n) => ((n.math || {}).items || []).forEach((it) => it && it.tex && items.push({ node: n.i, tex: it.tex })));
  if (items.length < 2000) throw new Error("expected the full FR formula bank, got " + items.length);
  const a = U.IngestLatex.audit(items);
  console.log(`  corpus: ${a.items} items -> embedded ${a.embedded}, computable-with-data ${a.computable}, display-only ${a.display_only}, rejected ${a.rejected} (${a.computable_pct}%)`);
  if (a.computable_pct < 80) throw new Error("LaTeX channel regressed below 80%: " + a.computable_pct + "%");
  if (a.rejected > a.items * 0.05) throw new Error("too many hard rejections: " + a.rejected);
});
check("no eval / Function in the module source", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/ingest/ingest-latex.js"), "utf8");
  if (/\beval\(|new Function\(/.test(src)) throw new Error("forbidden dynamic code in ingest-latex.js");
});

/* ---------- regression: audit-found defects (v15) ---------- */
check("a greek superscript on a group is ONE symbol, not a product of letters", () => {
  /* texInner("\varepsilon") yields the word "epsilon". Re-tokenizing that word read it as six
     letters and emitted e*p*s*i*l*o*n — a phantom unknown per node in the France atlas. */
  const e = one("\\frac{q_t}{q^{0}_t} = \\left(\\frac{p_t}{\\bar p}\\right)^{\\varepsilon}")[0];
  if (/e\*p\*s\*i\*l\*o\*n/.test(e.rhs)) throw new Error("exponent split into letters: " + e.rhs);
  if (!/\(epsilon\)|\^epsilon|epsilon\)\^/.test(e.rhs) && !/\^\(?epsilon/.test(e.rhs)) {
    throw new Error("epsilon exponent missing: " + e.rhs);
  }
  const c = compile(e.rhs);
  if (!c.ok) throw new Error("not compilable: " + c.error);
  const v = c.fn({ p_t: 2, p_bar: 1, epsilon: 2 });
  near(v, 4, 1e-9, "exponent must be the value of epsilon");
});
check("a symbolic exponent on a group stays a power of the group", () => {
  const e = one("y = (a + b)^{n}")[0];
  const c = compile(e.rhs);
  if (!c.ok) throw new Error("not compilable: " + e.rhs);
  near(c.fn({ a: 1, b: 2, n: 3 }), 27, 1e-9, "(a+b)^n");
});
check("a subscript after a numeric superscript is not lost", () => {
  /* q^{0}_t collapsed to q^{0}: the reference load profile became one scalar and every row of
     the series evaluated identically. */
  const e = one("Delta_E = \\sum_t (q^{0}_t - q_t)")[0];
  const src = e.lhs + "|" + e.rhs;
  if (!/q_t/.test(src)) throw new Error("q_t lost: " + src);
  const c = compile(e.rhs);
  if (!c.ok) throw new Error("not compilable: " + c.error + " :: " + e.rhs);
});
check("scripts keep the base name for every later layer", () => {
  const e = one("x_i^{2} + P^{loss}_\\ell")[0];
  if (!/x_i/.test(e.lhs + e.rhs)) throw new Error("indexed name mangled: " + JSON.stringify(e));
});

/* An optimisation statement is the dominant carrier of this corpus, and its rows must stay separate.
   The defect this locks: "\quad\text{s.t.}\quad" collapsed into an empty atom, so the objective and the
   constraint that follows it were parsed as ONE expression joined at the next "=" —
   `min_x f(x) s.t. g(x)=0` came out as the invented equation `min(...) = g(x)`, which is neither the goal
   nor the row, and it welded the problem's symbols into the equation graph. */
check("an s.t. marker separates the objective from its constraints", () => {
  const rows = one("\\min_{\\Delta P^g}\\ \\sum_g c_g\\Delta P^g_t\\quad\\text{s.t.}\\quad \\sum_g \\Delta P^g_t=\\Delta P^{imb}_t");
  truth(rows.length >= 2, "objective and constraint must not be one record: " + JSON.stringify(rows.map((r) => r.lhs + r.op + r.rhs)));
  const obj = rows.find((r) => /min|sum_g|Delta_P_g/.test(String(r.lhs)));
  const con = rows.find((r) => String(r.rhs || "").indexOf("Delta_P_imb") >= 0);
  truth(obj && con, "both a goal row and a balance row expected: " + JSON.stringify(rows.map((r) => r.lhs + " " + r.op + " " + r.rhs)));
  truth(String(obj.rhs || "").length === 0 || obj.op !== "=",
    "the objective may not be an equality against a constraint: " + obj.lhs + obj.op + obj.rhs);
  const subj = one("\\max_{u}\\ J(u)\\ \\mathrm{subject\\ to}\\ \\ |u|\\le\\bar u");
  truth(subj.length >= 2, "\subject to must separate as well: " + subj.length);
  /* a unit label is prose-free: it must NOT become a separator */
  const unit = one("P = 100\\,\\text{kW}");
  truth(unit.length === 1 && /100/.test(unit[0].rhs + unit[0].lhs), "a unit label must stay inside its value: " + JSON.stringify(unit.map((r) => r.lhs + r.op + r.rhs)));
  return true;
});

console.log(`LATEX CHECK ${fail ? "FAILED" : "PASSED"} · ${ok} checks, ${fail} failed`);
process.exit(fail ? 1 : 0);
