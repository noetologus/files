#!/usr/bin/env node
/* Contract checks for assets/synth/atlas-system.js — the "one bank for the whole atlas" layer.
   Runs against the REAL France/RTE fixture, because the value of this layer is a claim about
   that corpus, not about a toy bank. Numbers asserted here were measured, not written first. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const FIXTURE = path.join(ROOT, "data", "fixtures", "fr-payload-subset.json");
const files = [
  "assets/expr.js", "assets/nexus/units.js",
  "assets/synth/bank.js", "assets/synth/solver.js", "assets/synth/synth.js",
  "assets/synth/bindings.js", "assets/synth/symbolic.js", "assets/synth/graph.js",
  "assets/synth/ident.js", "assets/synth/propagate.js", "assets/synth/diagnose.js",
  "assets/synth/units.js", "assets/synth/conflicts.js", "assets/synth/kernel.js",
  /* The ingest channel must load before atlas-synth, exactly as synthesis.html does: the TeX
     parser it installs replaces the bare fallback, and the difference is a factor of four in the
     defect rate. A test without it measures a pipeline the product does not ship. */
  "assets/ingest/ingest-syntax.js", "assets/ingest/ingest-latex.js", "assets/ingest/ingest.js",
  "assets/atlas/atlas-synth.js", "assets/synth/atlas-system.js"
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
  } catch (e) { fail++; console.log(`not ok ${pass + 1} - ${name}: ${(e && e.message || e).toString().slice(0, 200)}`); }
}
function truth(v, m) { if (!v) throw new Error(m || "not truthy"); }
function eq(a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); }

const payload = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const rep = U.AtlasSystem.analyze(payload, {});

check("module exports the four stages", () =>
  ["analyze", "collect", "merge", "components", "solve"].every((k) => typeof U.AtlasSystem[k] === "function"));

check("collect counts only nodes that carry a relation", () => {
  const c = U.AtlasSystem.collect(payload, {});
  truth(c.nodes_with_relations > 0, "no node with relations");
  truth(c.nodes_with_relations <= c.nodes_total, "more banks than nodes");
  /* skipped nodes carry a reason, never a silence */
  return c.skipped.every((s) => typeof s.reason === "string" && s.reason.length > 0);
});

check("collect is deterministic and selfOnly", () => {
  const a = U.AtlasSystem.collect(payload, {});
  const b = U.AtlasSystem.collect(payload, {});
  eq(a.nodes_with_relations, b.nodes_with_relations);
  /* selfOnly means a descendant does not inherit its ancestors' equations, so the merged
     relation count cannot exceed the sum of what each node declares by itself */
  const perNode = a.per_node.reduce((s, r) => s + r.equations + r.constraints, 0);
  const merged = U.AtlasSystem.merge(a.per_node, {});
  return merged.relations.length === perNode;
});

check("merge keeps every relation traceable to its node", () => {
  const m = rep._merge || U.AtlasSystem.merge(U.AtlasSystem.collect(payload, {}).per_node, {});
  return m.relations.every((r) => typeof r.node === "string" && r.node.length > 0 && r.id.indexOf(r.node + "/") === 0);
});

check("shared symbols are reported as a counted risk, not as fact", () => {
  truth(rep.merge.counts.shared > 0, "expected some shared names in the FR corpus");
  truth(typeof rep.merge.assumption === "string" && /same quantity unless/.test(rep.merge.assumption),
    "the merge assumption must be stated in the report");
  /* one- and two-letter names are placeholders: an atlas-wide merge that treats them as
     the same physical quantity is a naming artefact, and the report has to say so */
  truth(rep.merge.counts.generic > 0, "expected generic-name risks in the FR corpus");
  return rep.merge.generic.every((g) => g.nodes > 1);
});

check("unit disagreement splits instead of merging", () => {
  const synthetic = [{
    node: "A", bank: {
      symbols: { load: { symbol: "load", role: "variable", unit: "MW", value: 5, given: true, source: "measurement" } },
      equations: [{ id: "e1", lhs: "load", rhs: "1", kind: "assignment" }], constraints: [], datasets: []
    }
  }, {
    node: "B", bank: {
      symbols: { load: { symbol: "load", role: "variable", unit: "kW", value: 5, given: true, source: "measurement" } },
      equations: [{ id: "e1", lhs: "load", rhs: "1", kind: "assignment" }], constraints: [], datasets: []
    }
  }];
  const m = U.AtlasSystem.merge(synthetic, {});
  eq(m.counts.splits, 1, "unit clash must be recorded");
  truth(!m.symbols.load, "clashing names must not share one symbol");
  truth(!!m.symbols["A::load"] && !!m.symbols["B::load"], "both must survive separately");
  return true;
});

check("same unit merges into one symbol", () => {
  const mk = (node, unit) => ({
    node, bank: { symbols: { p: { symbol: "p", role: "variable", unit } }, equations: [{ id: "e", lhs: "p", rhs: "1" }], constraints: [], datasets: [] }
  });
  const m = U.AtlasSystem.merge([mk("A", "EUR/MWh"), mk("B", "EUR/MWh")], {});
  eq(m.counts.splits, 0);
  eq(m.symbols.p.nodes.length, 2);
  return true;
});

check("conflicting asserted values for one name are reported as a contradiction", () => {
  const mk = (node, v) => ({
    node, bank: {
      symbols: { x: { symbol: "x", role: "variable", unit: "MW", value: v, given: true, source: "measurement" } },
      equations: [{ id: "e", lhs: "x", rhs: "1" }], constraints: [], datasets: []
    }
  });
  const m = U.AtlasSystem.merge([mk("A", 1), mk("B", 7)], {});
  eq(m.counts.conflicts, 1, "nodes disagreeing about x must surface");
  eq(m.conflicts[0].symbol, "x");
  return true;
});

check("components decompose the merged bank", () => {
  const two = [{
    node: "A", bank: { symbols: { x: {}, y: {} }, equations: [{ id: "e1", lhs: "x", rhs: "y * 2" }], constraints: [], datasets: [] }
  }, {
    node: "B", bank: { symbols: { a: {}, b: {} }, equations: [{ id: "e2", lhs: "a", rhs: "b + 1" }], constraints: [], datasets: [] }
  }];
  const m = U.AtlasSystem.merge(two, {});
  const c = U.AtlasSystem.components(m, {});
  eq(c.counts.components, 2, "disjoint symbols must not share a component");
  truth(c.components.every((k) => k.symbols.length > 0 && k.relations.length > 0));
  return true;
});

check("component ids are stable regardless of insertion order", () => {
  const two = [{
    node: "A", bank: { symbols: { x: {}, y: {} }, equations: [{ id: "e1", lhs: "x", rhs: "y * 2" }], constraints: [], datasets: [] }
  }, {
    node: "B", bank: { symbols: { a: {}, b: {} }, equations: [{ id: "e2", lhs: "a", rhs: "b + 1" }], constraints: [], datasets: [] }
  }];
  const c1 = U.AtlasSystem.components(U.AtlasSystem.merge(two, {}), {});
  const c2 = U.AtlasSystem.components(U.AtlasSystem.merge(two.slice().reverse(), {}), {});
  eq(c1.components.map((c) => c.id), c2.components.map((c) => c.id));
  return true;
});

check("relations the engine cannot parse are counted as a defect, not dropped", () => {
  const q = [{
    node: "A", bank: {
      symbols: { x: {} }, equations: [
        { id: "ok", lhs: "x", rhs: "1" },
        { id: "bad", lhs: "x", rhs: "sum( ==" },
        { id: "bad2", lhs: "P_i := V", rhs: "1" }
      ], constraints: [], datasets: []
    }
  }];
  const c = U.AtlasSystem.components(U.AtlasSystem.merge(q, {}), {});
  eq(c.counts.relations_unparsable, 2, "unparsable relations must be counted");
  truth(Object.keys(c.counts.parse_reasons).length >= 1, "a reason string per failure class");
  return true;
});

check("a relation with no unknowns is a check, not an equation", () => {
  const q = [{
    node: "A", bank: { symbols: { x: {} }, equations: [{ id: "k", lhs: "1", rhs: "2" }], constraints: [], datasets: [] }
  }];
  const c = U.AtlasSystem.components(U.AtlasSystem.merge(q, {}), {});
  eq(c.counts.relations_pure_checks, 1);
  eq(c.counts.components, 0, "a pure check joins no component");
  return true;
});

/* ---- the corpus claim: measured, and the reason this layer exists ---- */
check("FR fixture: one bank is NOT one system", () => {
  const n = rep.components.counts.components;
  truth(n >= 1 && n <= 12, "measured 3 on the FR subset, got " + n);
  return true;
});

check("FR fixture: cross-node coupling is created by name merging alone", () => {
  /* 93 independent node-banks become 3 'systems' once names are united. If this ever
     stops differing, either the corpus gained typed relations or the merge broke. */
  truth(rep.sensitivity, "sensitivity analysis missing");
  truth(rep.sensitivity.scope_node_components > rep.sensitivity.scope_name_components,
    "name merging must reduce the component count");
  eq(rep.sensitivity.coupling_created,
    rep.sensitivity.scope_name_components - rep.sensitivity.scope_node_components);
  return rep.sensitivity.scope_node_components >= 50;
});

/* Measured on this fixture with the same module set synthesis.html loads:
     ingest channel -> 35 of 453 relations are not carried by the scalar engine (7.7%)
     bare fallback  -> 200 of 692 (28.9%)
   The 35 are matrix/vector notation ("[[Delta_P; Delta_Q]]"), which needs a matrix layer, not a
   parser fix — so they are counted as coverage, not as conversion defects. A test that loaded only
   the bare path would report a pipeline the product does not ship. */
check("FR fixture: coverage is measured on the shipped channel and split by cause", () => {
  truth(rep.quality.coverage_share > 0.03 && rep.quality.coverage_share < 0.15,
    "expected ~0.077 with the ingest channel, got " + rep.quality.coverage_share);
  eq(rep.quality.non_scalar, 21, "matrix/vector relations left after decision problems are lifted out");
  eq(rep.quality.unparsable, 0, "with the ingest channel no scalar relation fails to convert");
  truth(/matrix layer/.test(rep.explain), "the explanation must name the missing layer");
  truth(/could not be parsed/.test(rep.components.headline) === (rep.quality.unparsable > 0),
    "the headline must not claim parse failures that do not exist");
  truth((rep.failures.list || []).length === 0 ||
    rep.failures.list.every((f) => f.node && f.relation && f.text),
    "every repair item must name node, relation and text");
  return true;
});

/* The single most misleading number in a formula bank: the same law written by 231 sibling
   nodes is one constraint, not 231. Left undeduped, ModelGraph reports "overdetermined" for a
   block that is merely duplicated — the exact opposite of the defect this layer hunts for. */
check("restatements are not constraints", () => {
  const dup = [
    { node: "A", id: "A/1", kind: "equation", op: "=", lhs: "y", rhs: "a + b*t" },
    { node: "B", id: "B/1", kind: "equation", op: "=", lhs: "y", rhs: "a + b*t" },
    { node: "C", id: "C/1", kind: "equation", op: "=", lhs: "y", rhs: "a  +  b*t" }
  ];
  const m = { relations: dup.map((r) => Object.assign({}, r)), symbols: {} };
  const d = U.AtlasSystem.distinct(m.relations);
  eq(d.length, 1, "whitespace-identical statements must collapse");
  eq(d[0].copies, 3, "the multiplicity must survive as corroboration");
  const c = U.AtlasSystem.components(m, {});
  eq(c.components[0].distinct_relations, 1);
  eq(c.components[0].restatements, 2);
  truth(c.components[0].verdict !== "overdetermined",
    "a duplicated single equation must not read as overdetermined: " + c.components[0].verdict);
  return true;
});

check("FR fixture: the bank is mostly echo, and the report says so", () => {
  truth(rep.components.counts.relations_distinct < rep.merge.counts.relations / 2,
    "measured 102 distinct of 453 records on the FR subset, got " + rep.components.counts.relations_distinct);
  eq(rep.components.counts.relations_joined,
    rep.components.counts.relations_distinct + rep.components.counts.relations_restatements);
  truth(rep.components.counts.relations_joined <= rep.merge.counts.relations);
  truth(/distinct statement/.test(rep.explain), "bank-size line must state the echo ratio");
  const big = rep.components.top[0];
  truth(big.top_restatement[0].copies >= 10, "the FR corpus repeats whole formulas across nodes");
  truth((rep.components.counts.by_verdict.overdetermined || 0) === 0,
    "no FR component is overdetermined once restatements collapse");
  return true;
});

/* Every relation record must land in exactly one bucket. This is the accounting law of the layer: the
   buckets are mutually exclusive by construction (a record returns at its first match), and a leak in
   either direction shows up here — double counting is what made the atlas look overdetermined, and a
   dropped record would silently shrink the bank the reader thinks they are looking at. */
check("every relation record is accounted for exactly once", () => {
  const c = rep.components.counts, total = rep.merge.counts.relations;
  const acc = c.relations_distinct + c.relations_restatements + c.relations_problems +
    c.relations_non_scalar + c.relations_unparsable + c.relations_pure_checks + c.relations_unjoined;
  eq(acc, total, "distinct + restatements + problems + non-scalar + unparsable + checks + unjoined");
  eq(c.relations_joined, c.relations_distinct + c.relations_restatements, "joined = distinct + restatements");
  return true;
});

check("a decision problem never enters the equation graph", () => {
  /* rebuilt here rather than read off rep: analyze() trims its sections, and this claim is about the
     record-level partition, so the check must look at the same objects the graph saw. */
  const m = U.AtlasSystem.merge(U.AtlasSystem.collect(payload, {}).per_node, {});
  const c = U.AtlasSystem.components(m, {});
  const tagged = m.relations.filter((r) => r.problem);
  truth(tagged.length > 0, "fixture must contain problem statements to prove anything");
  const inBlock = new Set();
  c.components.forEach((k) => (k.relations || []).forEach((id) => inBlock.add(id)));
  const leaked = tagged.filter((r) => inBlock.has(r.id));
  eq(leaked.length, 0, "objective/constraint records of a problem must not be counted as equations");
  eq(c.counts.relations_problems, tagged.length, "and every one of them must be counted as a problem");
  return true;
});

check("FR fixture: the decision layer is real, ranked, and honest about its engine", () => {
  const pr = rep.problems;
  truth(pr.counts.problems >= 3, "the FR atlas is built on optimisation templates, got " + pr.counts.problems);
  pr.top.forEach((x) => {
    truth(x.direction === "minimise" || x.direction === "maximise", "a problem must state its direction");
    truth(/LP|QP|MILP|stochastic/.test(x.class), "a problem must be classified, got " + x.class);
    truth(x.constraints > 0 || x.objectives > 0, "its records must be split into objective vs constraints");
    truth(/not shipped|needs/.test(x.engine),
      "the layer may not claim an engine it cannot run on a LaTeX statement: " + x.engine);
    truth(/coefficients/.test(x.needs), "and must name what is missing to solve it");
  });
  eq(pr.top[0].records, Math.max(...pr.top.map((x) => x.records)), "ranked by how often it is declared");
  truth(/not equations/i.test(rep.explain), "the explanation must state that a problem is not an equation");
  return true;
});

check("FR fixture: typed links are absent, and the layer does not pretend otherwise", () => {
  eq(rep.gaps.typed_links, 0);
  return /parent.*child|taxonomy/i.test(rep.gaps.note);
});

check("solve() reports values without inventing them", () => {
  const q = [{
    node: "A", bank: {
      symbols: { x: { symbol: "x", unit: "MW", value: 3, given: true, source: "measurement" }, y: { symbol: "y", unit: "MW" } },
      equations: [{ id: "e", lhs: "y", rhs: "x * 2", kind: "assignment" }], constraints: [], datasets: []
    }
  }];
  const m = U.AtlasSystem.merge(q, {});
  const c = U.AtlasSystem.components(m, {});
  const s = U.AtlasSystem.solve(c, m, {});
  eq(s.counts.resolved, 1);
  eq(s.results[0].values, 2, "x given and y derived");
  return true;
});

check("a bound is a bound: never a numeric contradiction", () => {
  const q = [{
    node: "A", bank: {
      symbols: {
        load: { symbol: "load", unit: "MW", value: 1, given: true, source: "measurement" },
        cap: { symbol: "cap", unit: "MW", value: 100, given: true, source: "measurement" }
      },
      equations: [], constraints: [{ id: "c1", lhs: "load", op: "<=", rhs: "cap" }], datasets: []
    }
  }];
  const m = U.AtlasSystem.merge(q, {});
  const c = U.AtlasSystem.components(m, {});
  const s = U.AtlasSystem.solve(c, m, {});
  eq(s.counts.contradictory, 0, "load=1 <= cap=100 is satisfied, not a conflict");
  return true;
});

check("analyze handles a payload with no math at all", () => {
  const r = U.AtlasSystem.analyze({ nodes: [{ i: "A" }, { i: "B" }], links: [], series: [] }, {});
  eq(r.ok, false);
  truth(typeof r.error === "string" && r.error.length > 0, "an empty corpus must say why");
  return true;
});

check("analyze respects a node id allowlist", () => {
  const r = U.AtlasSystem.analyze(payload, { ids: ["N2G01"] });
  truth(r.collect.nodes_with_relations <= 1);
  return true;
});

check("explain mentions bank, system, sensitivity, solution, ontology", () => {
  ["bank:", "system:", "sensitivity:", "solution:", "ontology:"].forEach((k) => {
    if (rep.explain.indexOf(k) < 0) throw new Error("missing " + k);
  });
  return true;
});

check("no Math.random / eval / new Function in the layer", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/synth/atlas-system.js"), "utf8");
  return !/Math\.random|\beval\s*\(|new\s+Function\s*\(/.test(src);
});

check("every report number is a count of records, not an estimate", () => {
  /* the layer's promise: counts are derived from arrays it built in the same call */
  const m = U.AtlasSystem.merge(U.AtlasSystem.collect(payload, {}).per_node, {});
  eq(m.counts.relations, m.relations.length);
  eq(m.counts.symbols, Object.keys(m.symbols).length);
  eq(m.counts.conflicts, m.conflicts.length);
  eq(m.counts.splits, m.splits.length);
  return true;
});

check("a compiled statement is not automatically a faithful one", () => {
  /* The bug this closes: the layer used to report "0 defects" for the whole France bank while the bank
     itself had already stamped 68% of its records spec_only. Compile success is not translation success. */
  const rec = {
    kind: "equation", op: "=", lhs: "abs(P_ij)", rhs: "P_bar", verdict: "spec_only",
    reasons: ["latex.text_dropped"]
  };
  const m = { relations: [Object.assign({ id: "A/1", node: "A" }, rec)], symbols: {} };
  const c = U.AtlasSystem.components(m, {});
  eq(c.components[0].distinct_relations, 1, "one statement present");
  eq(c.components[0].faithful_relations, 0, "a spec_only record must not count as faithful");
  eq(c.components[0].trust, 0);
  return true;
});

check("faithful records are counted and the two buckets partition distinct", () => {
  const mk = (node, v) => ({ id: node + "/1", node, kind: "equation", op: "=", lhs: "y", rhs: "a + b*t", verdict: v });
  const m = { relations: [mk("A", "embedded"), mk("B", "spec_only"), mk("C", "embedded")], symbols: {} };
  const c = U.AtlasSystem.components(m, {});
  eq(c.components[0].distinct_relations, 1);
  /* the same law restated by different authors with different verdicts: faithful wins, because at least
     one node's copy survived translation unchanged */
  eq(c.components[0].faithful_relations, 1, "one distinct statement, faithfully reached at least once");
  eq(c.components[0].speculative_relations, 0);
  eq(c.components[0].trust, 1);
  return true;
});

check("a block closed only on sketches is not reported as a model", () => {
  /* x is solved by exactly one faithful-looking equation count, but every statement is spec_only:
     arithmetic balances, substance does not. determined_firm must catch that. */
  const mk = (id, lhs, rhs) => ({ id, node: "A", kind: "equation", op: "=", lhs, rhs, verdict: "spec_only" });
  const m = {
    relations: [mk("A/1", "x", "y + 1"), mk("A/2", "y", "2")],
    symbols: { x: { nodes: ["A"], declared: [], values: [] }, y: { nodes: ["A"], declared: [], values: [] } }
  };
  const c = U.AtlasSystem.components(m, {});
  const k = c.components[0];
  eq(k.faithful_relations, 0);
  truth(k.verdict !== "determined" || !k.firm, "a sketch-only block must not be firm");
  eq(c.counts.determined_firm, 0, "no closed-on-faithful block may be claimed here");
  return true;
});

check("FR fixture: the report states how much of the bank is a sketch", () => {
  const q = rep.quality;
  eq(q.faithful + q.speculative, rep.components.counts.relations_distinct,
    "faithful + speculative must partition the distinct statements");
  truth(q.speculative > 0,
    "the shipped France corpus is dominated by spec_only records; a report claiming full faithfulness is wrong");
  truth(/faithful/i.test(rep.explain), "the explanation must name faithfulness, not only parse defects");
  /* measured: 102 distinct, 24 faithful on the subset */
  truth(q.faith_share < 0.5, "subset faith share is 0.235, got " + q.faith_share);
  /* the two "closed" blocks of the subset are closed on sketches only — the headline must not hide it */
  if (rep.components.counts.determined > q.firm_determined)
    truth(/only on sketches/i.test(rep.components.headline),
      "headline must qualify a sketch-closed block: " + rep.components.headline);
  return true;
});

check("the data stage counts what a decision problem needs, from its own symbols", () => {
  const d = rep.data;
  truth(d && d.counts, "analyze must report a data stage");
  /* measured on the fixture: 35 parameters named by 6 decision problems */
  truth(d.counts.problem_parameters > 0, "a decision problem always names parameters, got " + d.counts.problem_parameters);
  eq(d.counts.parameters_reachable <= d.counts.problem_parameters, true,
    "reachable parameters cannot exceed the parameters named");
  return true;
});

check("a parameter without a value cannot make the verdict better than open-loop", () => {
  /* no values anywhere, no series anywhere: the only honest answer is open-loop */
  const r = U.AtlasSystem.analyze({
    nodes: [{ i: "A", math: { items: [{ tex: "min_x c^T x  s.t.  Ax = b,  l <= x <= u" }] } }],
    links: [], series: [],
  }, {});
  eq(r.problems.counts.problems >= 1, true, "the statement must be recognised as a decision problem");
  truth(r.data.counts.problem_parameters >= 3, "the named coefficients must be counted, got " + r.data.counts.problem_parameters);
  eq(r.data.counts.parameters_with_value, 0, "nothing in this payload carries a value");
  eq(r.data.verdict, "open-loop", "a problem with unresolvable coefficients is open-loop, got " + r.data.verdict);
  eq(r.data.binding_share, 0, "and its binding share is zero");
  return true;
});

check("declared datasets that the payload does not ship are named, not hidden", () => {
  /* the fixture references nine dataset ids and ships all nine: nothing may be reported as missing */
  const d = rep.data;
  eq(d.counts.datasets_declared, 9, "fixture nodes declare nine datasets");
  eq(d.counts.datasets_present_in_payload, 9, "and the fixture carries all nine rows");
  eq(d.declared_missing.length, 0, "so the missing list must be empty");
  truth(/series/.test(d.note) || /parameter/.test(d.note), "the note must say what is unresolved: " + d.note);
  return true;
});

check("a node that declares a dataset the payload omits shows in declared_missing", () => {
  const r = U.AtlasSystem.analyze({
    nodes: [{ i: "A", ds: ["nope-1", "nope-2"], math: { items: [{ tex: "min_x c*x s.t. x >= 1" }] } }],
    links: [], series: [{ id: "other", values: [1, 2] }],
  }, {});
  eq(r.data.counts.datasets_declared, 2, "two ids declared");
  eq(r.data.counts.datasets_present_in_payload, 0, "none of them shipped");
  eq(r.data.declared_missing, ["nope-1", "nope-2"], "and both must be listed");
  return true;
});

check("explain closes with the stated-vs-computable gap, not with structure", () => {
  /* the report must end where a decision model actually dies: parameters without numbers */
  const line = rep.explain.split("\n").filter((l) => /^data: /.test(l));
  eq(line.length, 1, "exactly one data: line, got " + line.length);
  truth(/parameter\(s\) named by/.test(line[0]), "line must name the parameter count: " + line[0]);
  truth(/→ (open-loop|partial|twin)/.test(line[0]), "line must carry the verdict: " + line[0]);
  return true;
});

check("deterministic across two full analyses", () => {
  const r2 = U.AtlasSystem.analyze(payload, {});
  eq(r2.explain, rep.explain);
  eq(r2.components.counts, rep.components.counts);
  return true;
});

check("a name resemblance never becomes a binding on France", () => {
  /* Measured 2026-12-14: the old substring test reported reachable 2 / partial / share 0.057 on a corpus
     where nobody declared which series answers which parameter, because `A_s` normalises to "as" and
     "as" occurs inside a dataset title token. A metric that can be raised by an accidental substring is
     not a measurement, and it manufactures a digital twin out of an open loop. */
  eq(rep.data.counts.parameters_reachable, 0,
    "the shipped France fixture declares no parameter mapping, so nothing may be reported reachable");
  eq(rep.data.verdict, "open-loop", "an unbound atlas must be labelled open-loop");
  eq(rep.data.binding_share, 0, "and its binding share must be zero");
  /* resemblance is still reported, but as a separate count that cannot move the verdict */
  eq(rep.data.counts.parameters_suggestive >= 0, true, "suggestions must be counted apart");
  return true;
});

check("a confirmation closes the loop on the next run", () => {
  /* The panel invites a judgement; a judgement that changes nothing is decoration. confirm() writes the
     ledger, analyze({bindings}) reads it, and the parameter must move from candidate to bound. */
  const open = (rep.data.bindings || []).find((b) => (b.candidates || []).length);
  if (!open) throw new Error("no candidate was offered, so the confirmation path is untestable here");
  const ledger = U.Bindings.confirm({}, open.symbol, open.candidates[0].dataset);
  const r2 = U.AtlasSystem.analyze(payload, { bindings: ledger });
  eq(r2.data.counts.parameters_reachable, rep.data.counts.parameters_reachable + 1,
    "one confirmation must bind exactly one parameter");
  eq((r2.data.committed || []).some((c) => c.symbol === open.symbol), true, "and appear in committed");
  eq(r2.data.verdict, "partial", "and move the atlas off open-loop");
  eq(r2.data.counts.parameters_suggestive, rep.data.counts.parameters_suggestive,
    "suggestive names must not be inflated by a real binding");
  return true;
});

check("a declared map in the payload closes the loop without any click", () => {
  /* The integration case: France ships quantities.json (symbol → dataset) inside the payload, and every
     consumer — the site, the API server, another stand — gets the closed loop with no local judgement.
     A corpus fact outranks a viewer's click, and an attempted override is reported, not applied. */
  const declared = JSON.parse(JSON.stringify(payload));
  declared.bindings = [
    { symbol: "C_i", dataset: "rte-fr-consolidated-power-consumption", reason: "the node measures consumption" },
    { symbol: "T", dataset: "climate-fr-occitanie", reason: "temperature row" }
  ];
  const r = U.AtlasSystem.analyze(declared, {});
  if (!(r.data.counts.parameters_reachable > rep.data.counts.parameters_reachable)) {
    throw new Error("a declared binding did not become reachable: " + r.data.counts.parameters_reachable);
  }
  eq(r.data.verdict, "partial", "declared evidence moves the atlas off open-loop");
  eq(r.data.declared_bindings, 2, "and the report must show the declarations it consumed");
  const c = U.AtlasSystem.analyze(declared, { bindings: { C_i: "rte-fr-water-reserves" } });
  eq((c.data.binding_conflicts || []).length, 1, "an override attempt must be visible");
  eq((c.data.committed.find((x) => x.symbol === "C_i") || {}).dataset, "rte-fr-consolidated-power-consumption",
    "the corpus fact wins over one viewer's click");
  eq(c.data.counts.parameters_reachable, r.data.counts.parameters_reachable, "and the count stays honest");
  return true;
});

check("node scope alone binds nothing, however confident the atlas looks", () => {
  /* bindings.js states it outright: "the node references this dataset" is scope evidence, not identity
     evidence — an OPF node points at one consumption row while its formulas name p_t, q_t, s_i, E_i.
     If this ever regresses, plan() again binds storage symbols to load series and the stand produces a
     believable wrong number instead of an honest gap. */
  eq((rep.data.committed || []).length, 0, "no ledger, therefore no committed binding");
  eq((rep.data.bindings || []).every((b) => !b.bound), true, "candidates only, never a silent commit");
  return true;
});

console.log(`\nATLAS-SYSTEM CHECK ${fail ? "FAILED" : "PASSED"} · ${pass} checks, ${fail} failed`);
process.exit(fail ? 1 : 0);
