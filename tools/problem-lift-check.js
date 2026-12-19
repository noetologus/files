#!/usr/bin/env node
/* Contract checks for assets/synth/problem-lift.js — the stage between "the atlas states a decision
   problem" and "an engine returns a number".

   What this gate is really guarding is the difference between a refusal and a wrong answer. Every defect
   found while building this layer produced an ANSWER (status "optimal") for a problem whose data was
   missing, collapsed or unbounded — a solver that lies is worse than one that stops. So most checks here
   assert the SHAPE of a refusal, and the ones that assert a number assert it against a hand-computed LP.

   Runs against the REAL France/RTE fixture (data/fixtures/fr-payload-subset.json), because the value of
   the layer is a claim about that corpus. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const FIXTURE = path.join(ROOT, "data", "fixtures", "fr-payload-subset.json");
const LIVE = "/root/projects/france/data/payload/payload.json";
const files = [
  "assets/expr.js", "assets/nexus/units.js",
  "assets/synth/bank.js", "assets/synth/solver.js", "assets/synth/synth.js",
  "assets/synth/bindings.js", "assets/synth/symbolic.js", "assets/synth/graph.js",
  "assets/synth/ident.js", "assets/synth/propagate.js", "assets/synth/diagnose.js",
  "assets/synth/units.js", "assets/synth/conflicts.js", "assets/synth/optimize.js",
  "assets/synth/kernel.js",
  /* the ingest channel is part of the pipeline under test: the TeX reader it installs is what turns
     `0*sum(...)` into a readable objective, and without it the layer measures a product that is not shipped */
  "assets/ingest/ingest-syntax.js", "assets/ingest/ingest-latex.js", "assets/ingest/ingest.js",
  "assets/atlas/atlas-synth.js", "assets/synth/atlas-system.js", "assets/synth/problem-lift.js"
];
const sandbox = {
  console, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Set, Map, Date,
  Error, TypeError, isFinite, parseFloat, parseInt, encodeURIComponent, decodeURIComponent
};
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f }));
const U = sandbox.U3VE;

let pass = 0, fail = 0;
function check(name, fn) {
  try {
    const r = fn();
    if (r === false) throw new Error("returned false");
    pass++; console.log(`ok ${pass} - ${name}`);
  } catch (e) { fail++; console.log(`not ok ${pass + 1} - ${name}: ${(e && e.message || e).toString().slice(0, 240)}`); }
}
function truth(v, m) { if (!v) throw new Error(m || "not truthy"); }
function eq(a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); }
function near(a, b, t) { if (!(Math.abs(a - b) <= (t || 1e-9))) throw new Error(`${a} != ${b}`); }

/* a whole statement, pushed through the shipped pipeline: payload -> merged -> problems -> lift -> bind -> run */
function pipeline(tex, bindings) {
  const pl = { nodes: [{ i: "T", math: { items: [{ tex }] } }], links: [], series: [] };
  const rep = U.AtlasSystem.analyze(pl, {});
  const p = (rep.problems.top || [])[0];
  if (!p) return { error: "AtlasSystem did not recognise a problem in " + tex };
  const schema = U.ProblemLift.lift(p, { records: p.records_of || [], statement: tex });
  const bound = U.ProblemLift.bind(schema, bindings || {});
  const run = U.ProblemLift.run(bound, {});
  return { rep, p, schema, bound, run };
}

check("module exports the four-stage contract", () =>
  ["lift", "bind", "run", "explain"].every((k) => typeof U.ProblemLift[k] === "function"));

/* ------------------------------------------------------------------ the engine contract
   Measured 2026-12-14 on assets/synth/optimize.js. These are regressions on a real defect, not style
   preferences: the phase-I objective row was one column too short (rhs became NaN), the infeasibility
   test had the wrong sign, and phase II let artificial columns re-enter the basis. Together they made
   `x >= 10, x <= 1` return {ok:true, status:"optimal", x:[0]}. */
check("linprog refuses an empty feasible set", () => {
  const r = U.SynthOptimize.linprog({ c: [-1], A: [[-1], [1]], b: [-10, 1] });
  truth(!r.ok, "an infeasible LP was accepted: " + JSON.stringify(r));
  truth(r.status === "infeasible", "expected infeasible, got " + r.status);
  near(r.phase1, 9, 1e-6);
});

check("linprog returns a feasible optimum, verified against the rows", () => {
  const r = U.SynthOptimize.linprog({ c: [-3, -2], A: [[-1, -1], [1, 0], [0, 1]], b: [-10, 4, 9] });
  truth(r.ok, r.status);
  const [x1, x2] = r.x;
  truth(x1 + x2 >= 10 - 1e-9, "violates x1+x2>=10: " + JSON.stringify(r.x));
  truth(x1 <= 4 + 1e-9 && x2 <= 9 + 1e-9, "violates an upper bound");
  near(r.objective, -21, 1e-8);
  near(x1, 1, 1e-9); near(x2, 9, 1e-9);
});

check("linprog still names an unbounded objective", () => {
  const r = U.SynthOptimize.linprog({ c: [1, 1], A: [[-1, 0], [0, -1]], b: [5, 5] });
  truth(!r.ok && /unbounded/.test(r.status), JSON.stringify(r));
});

/* ------------------------------------------------------------------ the reader-collaps
   `\min_x f(x)` is lowered to a pointwise min by design (tools/latex-check.js asserts that contract),
   which multiplies the objective by 0 inside the bank. The lift must not inherit that loss. */
check("statement reader recovers an objective the bank collapsed to 0*", () => {
  const st = U.ProblemLift._internal.readStatement("\\min_x\\ 3x_1 + 2x_2\\ \\text{s.t.}\\ x_1 + x_2 \\ge 10,\\ x_1 \\le 4");
  truth(st.ok, "reader failed");
  eq(st.direction, "minimise");
  eq((st.binders || []).map((b) => b.name), ["x"]);
  const obj = st.rows.filter((r) => r.role === "objective");
  truth(obj.length === 1, "expected one objective stretch, got " + obj.length);
  const lhs = obj[0].eqs[0].lhs;
  truth(!/^0\s*\*/.test(lhs), "objective still collapsed: " + lhs);
  truth(/3\*x_1/.test(lhs), "first objective term lost: " + lhs);
});

check("a two-sided bound is not shattered by a thin space", () => {
  /* `-\bar F \le \Phi\,\Delta P^g \le \bar F` : `\,` is whitespace. Reading it as a separator produced
     two rows the author never wrote, each missing a factor. */
  const st = U.ProblemLift._internal.readStatement(
    "\\min_{\\Delta P^g}\\ \\sum_g c_g\\Delta P^g_t\\quad\\text{s.t.}\\quad -\\bar F\\le \\Phi\\,\\Delta P^g\\le\\bar F");
  const cons = st.rows.filter((r) => r.role === "constraint");
  truth(cons.length === 1, "s.t. stretch split into " + cons.length);
  const eqs = cons[0].eqs;
  truth(eqs.length === 2, "two-sided bound must yield two one-sided rows, got " + eqs.length);
  truth(eqs.every((e) => /Phi\*Delta_P_g/.test(e.lhs) || /Phi\*Delta_P_g/.test(e.rhs)),
    "factor lost: " + JSON.stringify(eqs.map((e) => [e.lhs, e.rhs])));
});

check("an index without bounds is named, never invented", () => {
  const sp = U.ProblemLift._internal.indexSpaces("\\sum_g c_g + \\sum_{t=0}^{T} u_t + \\sum_{s\\in\\mathcal S} p_s");
  eq(sp.map((x) => x.kind), ["unbounded", "symbolic", "set"]);
  truth(sp[0].needs.indexOf("g") >= 0, "no need stated for the bare index");
  /* the reader fills these with 24; the layer must not carry that forward as a fact */
  truth(!sp.some((x) => x.kind === "numeric"), "a 24 appeared where nothing was declared");
});

/* ------------------------------------------------------------------ lift / bind / run */
check("lift reads a direction and a decision from a plain LP", () => {
  const { schema, run } = pipeline(
    "\\min_x\\ 3x_1 + 2x_2\\ \\text{s.t.}\\ x_1 + x_2 \\ge 10,\\ 0 \\le x_1 \\le 4,\\ 0 \\le x_2 \\le 9",
    {});
  eq(schema.direction, "minimise");
  eq(schema.provenance.source, "statement");
  truth(schema.counts.linear >= 3, "expected linear rows, got " + schema.counts.linear);
  truth(run.ok, "run refused: " + JSON.stringify(run.gap));
  near(run.value, 21, 1e-8);
  /* the answer must satisfy every row the statement declared */
  run.residuals.forEach((res) => {
    if (res.op === "<=") truth(res.slack <= 1e-9, "row " + res.record + " violated by " + res.slack);
    if (res.op === ">=") truth(res.slack >= -1e-9, "row " + res.record + " violated by " + res.slack);
    if (res.op === "=") truth(Math.abs(res.slack) <= 1e-9, "equality row " + res.record + " off by " + res.slack);
  });
});

check("a decision declared over R is not silently forced nonnegative", () => {
  /* min 3x1+2x2 with x free and only x1+x2>=10 is genuinely unbounded. Forcing x>=0 would hide that
     behind an answer invented by the engine's own convention. */
  const { run } = pipeline("\\min_x\\ 3x_1 + 2x_2\\ \\text{s.t.}\\ x_1 + x_2 \\ge 10,\\ x \\in \\mathbb{R}", {});
  truth(!run.ok, "the layer answered an unbounded problem: " + JSON.stringify(run));
  truth(run.gap.gap === "engine-refused", "expected engine-refused, got " + run.gap.gap);
  truth(/unbounded/.test(run.gap.hint || "") || /unbounded/.test(run.gap.detail.status),
    "the refusal must say the objective is unbounded: " + JSON.stringify(run.gap));
  const schema = pipeline("\\min_x\\ 3x_1 + 2x_2\\ \\text{s.t.}\\ x_1 + x_2 \\ge 10,\\ x \\in \\mathbb{R}", {}).schema;
  const declared = schema.decisions.find((d) => (d.domains || []).length);
  truth(declared, "the declared domain was dropped from every slot: " + JSON.stringify(schema.decisions));
  /* R is a type annotation, not a quantity: it must not come back as a parameter needing a value */
  truth(schema.parameters.indexOf("R") < 0 && schema.parameters.indexOf("mathbbR") < 0,
    "the domain became a phantom parameter: " + JSON.stringify(schema.parameters));
});

check("an equality is enforced both ways", () => {
  /* min x1+x2 s.t. x1+2x2 = 10, 0<=x1<=6, 0<=x2<=4 → x=(4,3) wait: solve by hand below, assert instead */
  const { run } = pipeline("\\min_x\\ x_1 + x_2\\ \\text{s.t.}\\ x_1 + 2x_2 = 10,\\ 0 \\le x_1 \\le 6,\\ 0 \\le x_2 \\le 4", {});
  truth(run.ok, JSON.stringify(run.gap));
  const eqs = run.residuals.filter((r) => r.op === "=");
  truth(eqs.length === 1, "equality row missing from residuals");
  truth(Math.abs(eqs[0].lhs - eqs[0].rhs) <= 1e-9, "equality violated: " + JSON.stringify(eqs[0]));
  /* brute-forced, not assumed: x1+2x2=10 with x1<=6 forces x2>=2, cheapest sum at x=(2,4) → 6 */
  near(run.value, 6, 1e-8);
  near(run.x[0].value, 2, 1e-8); near(run.x[1].value, 4, 1e-8);
});

check("a maximisation is not solved as a minimisation", () => {
  const { schema, run } = pipeline(
    "\\max_x\\ 5x_1 + 4x_2\\ \\text{s.t.}\\ 0 \\le x_1 \\le 3,\\ 0 \\le x_2 \\le 5,\\ x_1 + x_2 \\le 6", {});
  eq(schema.direction, "maximise");
  truth(run.ok, JSON.stringify(run.gap));
  /* brute-forced: 5x1+4x2 under x1+x2<=6, x1<=3 → x=(3,3) gives 27, better than (1,5)=25 */
  near(run.value, 27, 1e-8);
});

check("a domain split by the reader is refused, not relaxed", () => {
  /* `x_i \in \{0,1\}` reaches the bank as x_i / 0 / 1. Reading them as equations manufactures 0 = 1;
     reading them as a continuous LP answers a knapsack with fractional items. Both are refusals here. */
  const { schema, run } = pipeline(
    "\\max_x\\ \\sum_i m_i x_i\\ \\text{s.t.}\\ \\sum_i b_i x_i \\le B,\\ x_i \\in \\{0,1\\}",
    { m_i: 1, b_i: 1, B: 3 });
  /* The reader may hand `{0,1}` back either as fragments (x_i / 0 / 1) or as a domain annotation on x_i.
     Either way the layer must SEE the discreteness — that is the only thing that makes a refusal honest. */
  var seenDiscrete = (schema.declared_domains || []).length > 0 ||
    schema.counts.fragments >= 1 ||
    schema.decisions.some(function (d) { return (d.domains || []).length; });
  truth(seenDiscrete, "the {0,1} set vanished from the schema: " + JSON.stringify(schema.counts));
  /* declared_domains exists precisely because `\sum_i` hides x_i: the annotation must outlive the slot */
  if (!(schema.counts.fragments >= 1)) {
    truth((schema.declared_domains || []).some(function (d) { return /0\s*,\s*1/.test(d.domain); }),
      "domain not preserved: " + JSON.stringify(schema.declared_domains));
  }
  truth(!run.ok, "an integer program was answered by a continuous solver: " + JSON.stringify(run));
  truth(["index-space", "no-optimisable-objective", "discrete-domain", "unbound-parameters",
    "no-linear-rows"].indexOf(run.gap.gap) >= 0, "unexpected gap: " + run.gap.gap);
  /* the refusal must not just stop — it must tell the reader that what they wrote is an INTEGER program,
     otherwise the next person "fixes" it by feeding it to linprog and gets a fractional knapsack */
  truth(/finite|integer|0\s*,\s*1|relax/i.test(JSON.stringify(run.gap)),
    "the refusal never mentioned the discrete domain: " + JSON.stringify(run.gap));
});

check("an unbound parameter set is refused with names", () => {
  const { bound, run } = pipeline("\\min_x\\ c\\,x\\ \\text{s.t.}\\ x \\ge d,\\ 0 \\le x \\le 5", {});
  truth(bound.ok === false || run.ok === false, "the layer answered while parameters had no value");
  truth((bound.missing || []).length >= 1, "no missing name reported");
});

check("run() refuses lift() output: skipping bind() must not return a number", () => {
  /* Measured on the live France payload 2026-12-14: run(lift) answered ok:true, status "optimal",
     value 0 for a problem whose 15 parameters were never bound. Wire the stages in the wrong order and
     the stand prints a confident zero — the single most damaging failure mode for an energy atlas, because
     a zero looks like an answer. bind() stamps its schema id and run() demands it. */
  const { schema } = pipeline("\\min_x\\ c^{\\top}x\\ \\text{s.t.}\\ x \\\ge 1", {});
  const lifted = schema;
  const wrong = U.ProblemLift.run(lifted, {});
  truth(wrong && wrong.ok === false, "run() solved a schema that never went through bind()");
  truth(wrong && wrong.gap && wrong.gap.gap === "not-prepared",
    "the refusal must name the missing stage: " + JSON.stringify(wrong && wrong.gap));
  truth(String((wrong.gap || {}).why).indexOf("bind()") >= 0, "and say what to call instead");
  const right = U.ProblemLift.run(U.ProblemLift.bind(lifted, {}), {});
  truth(right.ok === true || (right.gap && right.gap.gap !== "not-prepared"),
    "the contract path must not be blocked by the guard: " + JSON.stringify(right).slice(0, 120));
  return true;
});

check("explain() is short text, not an object dump", () => {
  const { schema } = pipeline("\\min_x\\ x_1 + x_2\\ \\text{s.t.}\\ x_1 \\ge 1", {});
  const t = U.ProblemLift.explain(schema);
  truth(typeof t === "string" && t.length > 10 && t.length < 900, "bad explain: " + String(t).slice(0, 80));
});

check("nothing throws on broken input", () => {
  [null, undefined, {}, { rows: null }, { ok: true, rows: [], decisions: [] }].forEach((bad) => {
    const r = U.ProblemLift.run(bad, {});
    truth(r && r.ok === false && r.gap, "run() did not refuse " + JSON.stringify(bad));
  });
  const l = U.ProblemLift.lift({}, { records: [] });
  truth(l && l.ok === false, "lift() did not refuse an empty record set");
});

/* ------------------------------------------------------------------ the real corpus */
check("every France problem lifts and reports its distance to an answer", () => {
  const payload = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
  const rep = U.AtlasSystem.analyze(payload, {});
  const probs = rep.problems.top || [];
  truth(probs.length >= 4, "the fixture should state several problems, got " + probs.length);
  let solved = 0, gaps = Object.create(null);
  probs.forEach((p) => {
    const schema = U.ProblemLift.lift(p, { records: p.records_of || [] });
    truth(schema.ok !== false, p.id + " lift failed: " + schema.error);
    /* the statement, not the duplicated bank rows, is the source of truth */
    eq(schema.provenance.source, "statement", p.id + " read the lossy channel");
    truth(schema.direction === "minimise" || schema.direction === "maximise", p.id + " has no direction");
    const run = U.ProblemLift.run(U.ProblemLift.bind(schema, {}), {});
    if (run.ok) { solved++; return; }
    truth(run.gap && run.gap.gap, p.id + " refused without naming a gap");
    truth(typeof run.gap.why === "string" && run.gap.why.length > 10, p.id + " gap has no explanation");
    gaps[run.gap.gap] = (gaps[run.gap.gap] || 0) + 1;
  });
  console.log(`   ${probs.length} problem(s): ${solved} solved, gaps ${JSON.stringify(gaps)}`);
  /* at this stage the honest result for a LaTeX atlas with no bound coefficients is that NOTHING solves
     without data — a green "all solved" here would mean the layer invented bindings */
  truth(solved === 0, "problems solved with no data bound — the layer fabricated values");
});

check("repeated node copies collapse to one row each, with copy evidence kept", () => {
  const payload = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
  const rep = U.AtlasSystem.analyze(payload, {});
  rep.problems.top.forEach((p) => {
    const schema = U.ProblemLift.lift(p, { records: p.records_of || [] });
    truth(schema.counts.records < schema.counts.records_declared ||
      schema.counts.records === schema.counts.records_declared, p.id + " counts inverted");
    /* Two channels deduplicate differently and both are honest: the bank channel folds node copies into
       r.copies, the statement channel reads one TeX once and leaves the fold count in provenance. */
    if (schema.provenance.source === "bank" && schema.counts.records_declared > schema.counts.records) {
      truth(schema.rows.every((r) => r.copies >= 1), p.id + " lost its copy evidence");
      truth(Math.max.apply(null, schema.rows.map((r) => r.copies)) > 1, p.id + " deduplicated without proof");
    } else if (schema.provenance.source === "statement") {
      truth(schema.counts.records_declared >= schema.counts.records, p.id + " declared < lifted");
      truth(schema.provenance.cross.bank_records === schema.counts.records_declared,
        p.id + " lost the bank cross-check count");
    }
  });
});

check("a solved problem stays deterministic across runs", () => {
  const tex = "\\min_x\\ 3x_1 + 2x_2\\ \\text{s.t.}\\ x_1 + x_2 \\ge 10,\\ 0 \\le x_1 \\le 4,\\ 0 \\le x_2 \\le 9";
  const a = U.ProblemLift.run(U.ProblemLift.bind(pipeline(tex, {}).schema, {}), {});
  const b = U.ProblemLift.run(U.ProblemLift.bind(pipeline(tex, {}).schema, {}), {});
  eq(a.x, b.x); eq(a.value, b.value);
});

check("coefficients stay exact rationals", () => {
  /* 1/3 must not become 0.3333333333333333 anywhere the schema prints a coefficient */
  const { schema } = pipeline("\\min_x\\ \\frac{1}{3}x_1 + x_2\\ \\text{s.t.}\\ x_1 + x_2 \\ge 10,\\ 0 \\le x_1 \\le 4,\\ 0 \\le x_2 \\le 9", {});
  const row = schema.rows.find((r) => r.coeffs && Object.keys(r.coeffs).length);
  truth(row, "no coefficient row survived");
  const txt = JSON.stringify(row.coeffs) + JSON.stringify(row.coeff_src || {});
  truth(/1\/3/.test(txt), "the exact third is gone: " + txt.slice(0, 120));
  truth(!/0\.3333/.test(txt), "a float replaced the rational: " + txt.slice(0, 120));
});

if (fs.existsSync(LIVE)) {
  check("the live France corpus lifts without a single throw", () => {
    const payload = JSON.parse(fs.readFileSync(LIVE, "utf8"));
    const rep = U.AtlasSystem.analyze(payload, {});
    const probs = rep.problems.top || [];
    truth(probs.length >= 6, "expected the 8 France templates, got " + probs.length);
    let solved = 0;
    probs.forEach((p) => {
      const schema = U.ProblemLift.lift(p, { records: p.records_of || [] });
      truth(schema.ok !== false, p.id + ": " + schema.error);
      const run = U.ProblemLift.run(U.ProblemLift.bind(schema, {}), {});
      if (run.ok) solved++;
      else truth(run.gap.gap && run.gap.why, p.id + " refused unnamed");
      /* the collapsed objective must be visible in provenance, not silently repaired */
      truth(schema.provenance.cross.bank_records >= 1, p.id + " lost the bank cross-check");
    });
    console.log(`   live France: ${probs.length} templates, ${solved} solve without data`);
  });
} else {
  console.log("   (live France payload not present — corpus check skipped)");
}

console.log(`\n${fail ? "FAILED" : "PROBLEM-LIFT CHECK PASSED"} · ${pass} checks, ${fail} failed`);
process.exit(fail ? 1 : 0);
