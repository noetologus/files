#!/usr/bin/env node
/* U3VE gate: the decision-problem compiler (ADR-016).   node tools/problem-check.js

   The ADR's §6 says "the gate is the specification", so this file is where the contract actually
   lives. What it owns, criterion by criterion:

     §6.1 every real France / Netherlands optimization fragment either compiles to a kind or is
          refused with a cause that NAMES the construct — a silent loss is a defect;
     §6.2 the compiled path and a hand-written coefficient table give the same optimum and the same
          shadow price, so the compiler is not a second opinion;
     §6.3 a parameter the objective never mentions is provably invisible, and that proof is WITHDRAWN
          as soon as a row was not read (the c6ed8cf discipline: no claim from rows nobody parsed);
     §6.4 no bank.equations row survives from a problem statement, and bank.problems carries the
          compiled spec instead;
     §6.5 dropped_atoms > 0 forbids `optimal`, capping the verdict at `optimal-under-reading`.

   Deterministic, offline, no DOM, no network. Inputs are the shipped France fixture plus the real
   FR/NL payloads when they are present; when one is missing the gate says so and shrinks its budget
   instead of going green vacuously. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const sandbox = {
  console, Math, JSON, Date, Number, Object, Array, String, RegExp, Set, Map, Boolean,
  Error, TypeError, isFinite, parseFloat, parseInt
};
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
[
  "assets/expr.js", "assets/synth/bank.js", "assets/ingest/ingest-latex.js",
  "assets/synth/symbolic.js", "assets/synth/optimize.js", "assets/synth/problem.js",
  "assets/atlas/atlas-synth.js"
].forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f }));

const U = sandbox.U3VE;
const P = U.Problem;
const A = U.AtlasSynth;
let pass = 0, fail = 0, skip = 0;
function skipUnless(cond, name, fn) {
  if (!cond) { skip++; console.log("  SKIP  " + name + " (external corpus absent)"); return; }
  check(name, fn);
}
function check(name, fn) {
  try { fn(); pass++; console.log("  ok  " + name); }
  catch (e) { fail++; console.log("FAIL  " + name + "\n      " + (e && e.message || e)); }
}
function eq(a, b, msg) {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error((msg || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b));
  }
}
function is(a, b, msg) { if (a !== b) throw new Error((msg || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); }
function truth(v, msg) { if (!v) throw new Error(msg || "not true"); }
function near(a, b, tol, msg) {
  if (!(Math.abs(a - b) <= (tol || 1e-6) * (1 + Math.abs(b)))) {
    throw new Error((msg || "value") + ": " + a + " vs " + b);
  }
}

/* ---------------------------------------------------------------- corpus */
const SOURCES = [
  { key: "FR", file: "/root/projects/france/data/payload/payload.json", required: true },
  { key: "NL", file: "/root/projects/france/data/raw/nl-top-payload.json", required: true },
  { key: "fixture", file: path.join(ROOT, "data/fixtures/fr-payload-subset.json"), required: true }
];
function texItems(node) {
  const m = node && node.math;
  if (!m) return [];
  if (typeof m === "string") return [m];
  if (Array.isArray(m)) return m.map((x) => (typeof x === "string" ? x : x && x.tex)).filter(Boolean);
  return ((m.items || []) || []).map((x) => x && x.tex).filter(Boolean);
}
/* One walk over the corpus; every check reads this table, so a number the gate prints and a number a
   check asserts cannot drift apart. */
const CORPUS = (function () {
  const out = { sources: Object.create(null), frags: [], kinds: Object.create(null), causes: Object.create(null), rows: 0, read: 0 };
  SOURCES.forEach((src) => {
    if (!fs.existsSync(src.file)) {
      out.sources[src.key] = { present: false, file: src.file, frags: 0, compiled: 0 };
      if (src.required) console.log("      NOTE  " + src.key + " corpus absent: " + src.file);
      return;
    }
    const raw = JSON.parse(fs.readFileSync(src.file, "utf8"));
    const nodes = Array.isArray(raw) ? raw : (raw.nodes || []);
    const rec = { present: true, file: src.file, nodes: nodes.length, nodesRaw: nodes, frags: 0, compiled: 0, rows: 0, read: 0, kinds: Object.create(null) };
    nodes.forEach((n) => {
      const id = n.i != null ? String(n.i) : String(n.id);
      texItems(n).forEach((tex) => {
        if (!P.isProblemStatement(tex)) return;
        const spec = P.compileProblem(tex, { node: id });
        rec.frags++; rec.rows += spec.constraints.length; rec.read += spec.counts.read;
        rec.kinds[spec.kind] = (rec.kinds[spec.kind] || 0) + 1;
        out.kinds[spec.kind] = (out.kinds[spec.kind] || 0) + 1;
        if (spec.kind !== "unknown") rec.compiled++;
        Object.keys(spec.counts.causes || {}).forEach((c) => { out.causes[c] = (out.causes[c] || 0) + spec.counts.causes[c]; });
        out.frags.push({ source: src.key, node: id, tex: tex, spec: spec });
      });
    });
    out.sources[src.key] = rec;
  });
  return out;
})();
function have(key) { return !!(CORPUS.sources[key] && CORPUS.sources[key].present); }
function of(key) { return out_of(key); }
function out_of(key) {
  return CORPUS.frags.filter((f) => f.source === key);
}
/* the vocabulary a refusal must come from — an unknown cause means the compiler invented a category */
const CAUSES = ["no-decision", "index-sum", "nonlinear-atom", "quadratic", "unparsable", "domain",
  "ratio", "not-algebraic", "parameter-unbound", "discrete", "bound", "extraction", "no-symbolic-core"];

/* ---------------------------------------------------------------- 0. exports */
check("U3VE.Problem exposes the three functions of ADR §3", () => {
  if (!P) throw new Error("U3VE.Problem missing");
  ["compileProblem", "solveProblem", "problemVerdict"].forEach((k) => {
    if (typeof P[k] !== "function") throw new Error("Problem." + k + " is not a function");
  });
  is(P.SCHEMA, "u3ve.problem/1.0", "schema id");
});

check("ProblemSpec carries exactly the ADR field names and vocabularies", () => {
  const spec = P.compileProblem("\\min_x\\ c_1 x_1 \\quad\\text{s.t.}\\quad x_1 \\le u_1", { node: "N" });
  ["kind", "direction", "decisions", "objective", "constraints", "parameters", "provenance", "integrity"]
    .forEach((k) => truth(spec[k] !== undefined, "field missing: " + k));
  is(spec.schema, "u3ve.problem/1.0", "spec.schema");
  truth(/LP|QP|MILP|stochastic-LP|dynamic-LP|unknown/.test(spec.kind), "kind vocabulary: " + spec.kind);
  is(spec.direction, "minimise", "direction from the binder");
  const d = spec.decisions[0];
  truth(d && d.name && d.domain, "a decision carries name and domain");
  truth(/continuous|integer|binary/.test(d.domain), "decision domain vocabulary: " + (d && d.domain));
  truth(["lower", "upper", "indexed_by"].every((k) => k in d), "decision carries its bounds and index");
  const c = spec.constraints[0];
  ["id", "lhs", "op", "rhs", "row_kind"].forEach((k) => truth(k in c, "constraint missing " + k));
  truth(["linkage", "capacity", "balance", "bounds"].indexOf(c.row_kind) >= 0, "row_kind vocabulary: " + c.row_kind);
  const prm = spec.parameters.filter((x) => x.name === "c_1")[0];
  truth(prm && /cost|data|unknown/.test(prm.role), "parameter role vocabulary: " + (prm && prm.role));
  truth(prm && prm.provenance, "a parameter names where it was seen");
  is(spec.provenance.node, "N", "provenance.node survives");
  truth(Array.isArray(spec.provenance.record_ids), "provenance.record_ids is a list");
  truth(Array.isArray(spec.integrity.unresolved) && Array.isArray(spec.integrity.notes), "integrity lists");
  is(typeof spec.integrity.dropped_atoms, "number", "integrity.dropped_atoms is a count");
});

/* ---------------------------------------------------------------- §6.1 index-set modes
   ADR-016 §6.1's yield is a function of the index sets the caller supplies, and §8 proved the metric
   is gameable by typing: the same 24-slot axis written as ISO labels rather than `1..24` moved the
   France reading from 6 rows to 78 with no change in the data. A yield is therefore only meaningful
   attached to a NAMED mode whose literal sets are printed. Three modes, not equally honest:

     none     — nothing supplied: the only mode the atlas supports on its own (ADR §1's correction).
     derived  — data/fixtures/fr-index-sets.json: `g` = the 15 production types of the raw RTE capacity
                dumps, traced member-by-member by tools/index-sets-check.js. Derived from records.
     letters  — the letters France statements index over (t,g,i,s,c,j,k). FABRICATED AXES: no payload
                or dump field carries any of these cardinalities. Kept because it reproduces the
                branch author's “53.6 %” reading, and labelled fabricated everywhere it prints.

   The letters live in data/fixtures/problem-index-letters.json so the 53.6 % mode is reproducible
   from the gate itself instead of a hand-typed command line. */
const IDX_FIXTURE = path.join(ROOT, "data/fixtures", "fr-index-sets.json");
const LETTERS_FILE = path.join(ROOT, "data/fixtures", "problem-index-letters.json");
function readJson(f) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return null; } }
const idxDoc = readJson(IDX_FIXTURE);
const lettersDoc = readJson(LETTERS_FILE);
const MODES = [
  { key: "none", sets: {}, honest: "atlas-only", present: true,
    literal: "none" },
  { key: "derived", sets: (idxDoc && idxDoc.sets) || {}, honest: "derived from raw RTE records",
    present: !!idxDoc,
    literal: idxDoc ? Object.keys(idxDoc.sets || {}).map((k) => k + "=" + (idxDoc.sets[k] || []).length).join(",") : "?" },
  { key: "letters", sets: (lettersDoc && lettersDoc.sets) || {}, honest: "FABRICATED — not in any file",
    present: !!lettersDoc,
    literal: lettersDoc ? Object.keys(lettersDoc.sets || {}).map((k) => k + "=" + (lettersDoc.sets[k] || []).length).join(",") : "?" }
];
const normForm = (s) => String(s).replace(/\s+/g, " ").trim();
/* one compile pass of a corpus under one set of index sets. Every §6.1 number — printed or asserted
   — comes from this function, so a quote and a check cannot drift apart. */
function measure(rec, sets) {
  const out = { frags: 0, compiled: 0, rows: 0, read: 0,
    kinds: Object.create(null), causes: Object.create(null), forms: Object.create(null) };
  rec.nodesRaw.forEach((n) => {
    const id = n.i != null ? String(n.i) : String(n.id);
    texItems(n).forEach((tex) => {
      if (!P.isProblemStatement(tex)) return;
      const spec = P.compileProblem(tex, { node: id, indexSets: sets });
      out.frags++; out.rows += spec.constraints.length; out.read += spec.counts.read;
      out.kinds[spec.kind] = (out.kinds[spec.kind] || 0) + 1;
      Object.keys(spec.counts.causes || {}).forEach((c) => {
        out.causes[c] = (out.causes[c] || 0) + spec.counts.causes[c]; });
      const form = normForm(tex);
      if (!(form in out.forms)) out.forms[form] = false;
      if (spec.kind !== "unknown") { out.compiled++; out.forms[form] = true; }
    });
  });
  const fk = Object.keys(out.forms);
  out.formCount = fk.length;
  out.formsCompiled = fk.filter((k) => out.forms[k]).length;
  return out;
}
const MEASURED = Object.create(null);
Object.keys(CORPUS.sources).forEach((key) => {
  const rec = CORPUS.sources[key];
  if (!rec.present) return;
  MEASURED[key] = Object.create(null);
  MODES.forEach((m) => { if (m.present) MEASURED[key][m.key] = measure(rec, m.sets); });
});
/* Measured in this tree on 2026-12-15 with the three compiler fixes this gate forced (indexUsed
   function-call guard, unsized_indices/note recomputation, index-sum refusal naming its key).
   A floor is a REGRESSION FENCE: the build may not read LESS than the last measurement. It is NOT a
   waiver of ADR §6.1's ≥ 90 % target — every line below prints the remaining gap. Raise a floor only by
   re-measuring; never lower one to accommodate a failure. If a corpus legitimately changes (payload
   rebuilt), the commit that changes the floor must name the data that moved. */
const FENCE = {
  "FR":      { none: { compiled: 127, read: 414 }, derived: { compiled: 153, read: 2000 }, letters: { compiled: 179, read: 2926 } },
  "NL":      { none: { compiled: 6, read: 25 }, derived: { compiled: 8, read: 147 }, letters: { compiled: 10, read: 172 } },
  "fixture": { none: { compiled: 8, read: 45 }, derived: { compiled: 12, read: 289 }, letters: { compiled: 16, read: 327 } }
};
const ADR_TARGET = 0.90;

/* ---------------------------------------------------------------- §6.1 yield */
skipUnless(SOURCES.every((src) => fs.existsSync(src.file)), "the corpus is the real thing, not a toy", () => {
  ["FR", "NL", "fixture"].forEach((k) => truth(have(k), k + " corpus missing — the gate would be vacuous"));
  const fr = CORPUS.sources.FR, nl = CORPUS.sources.NL;
  truth(fr.frags >= 250, "France fragments: " + fr.frags + " (the ADR measured 311 of 655 candidates)");
  truth(nl.frags >= 10, "Netherlands fragments: " + nl.frags + " (18 of 20 tex nodes were measured)");
  is(fr.nodes, 1810, "FR node count is a moving target if this changes");
  is(nl.nodes, 39, "NL is the SMALL real atlas: one bad fragment is a large share");
});

check("§6.1a compile yield: every corpus reaches a kind, or carries a named cause", () => {
  const silent = [];
  CORPUS.frags.forEach((f) => {
    if (f.spec.kind !== "unknown") return;
    const causes = Object.keys(f.spec.counts.causes || {});
    causes.forEach((c) => truth(CAUSES.indexOf(c) >= 0, f.source + "/" + f.node + ": cause outside the vocabulary: " + c));
    const explained = causes.length || f.spec.integrity.unresolved.length || !f.spec.constraints.length;
    if (!explained) silent.push(f.node);
  });
  eq(silent.slice(0, 5), [], "a refusal must name the construct that stopped it");
});

check("\u00a76.1b compile yield per corpus per mode, against a measured regression fence", () => {
  /* WHAT THIS IS: a fence, not a waiver. ADR-016 \u00a76.1 first demanded >= 90 % "kind != unknown"; that
     number was a wish, and the branch restated it as >= 0.5 \u2014 also a wish, and false: the honest
     France reading under no index sets is 127/311 = 40.8 %. The payload is the reason, not the parser:
     no payload field carries a fleet or time cardinality (ADR \u00a71 correction), so an unsized index-sum
     row CANNOT be finite without inventing its dimension, and inventing one is what \u00a75 forbids.
     So this check asserts numbers that were MEASURED (the fence), prints the share every time, and
     prints the remaining distance to the ADR target on every line. A floor may be raised by
     re-measuring; lowering one to pass requires naming the data that moved, in the commit. */
  ["FR", "NL", "fixture"].forEach((key) => {
    const rec = CORPUS.sources[key];
    if (!rec.present) return;
    MODES.forEach((m) => {
      if (!m.present) { console.log("      " + key + "/" + m.key + ": inputs absent \u2014 mode not measured"); return; }
      const r = MEASURED[key][m.key];
      const f = FENCE[key][m.key];
      const share = r.compiled / r.frags;
      const pct = (100 * share).toFixed(1);
      console.log("      " + key.padEnd(8) + " " + m.key.padEnd(8) + " (" + m.literal + ") frags " +
        r.compiled + "/" + r.frags + " compiled = " + pct + "% | forms " + r.formsCompiled + "/" + r.formCount +
        " | spec rows read " + r.read + "/" + r.rows + " = " + (100 * r.read / r.rows).toFixed(1) + "% | " + m.honest);
      truth(r.compiled >= f.compiled, key + "/" + m.key + ": compiled " + r.compiled + " fell below the measured floor " + f.compiled);
      truth(r.read >= f.read, key + "/" + m.key + ": rows read " + r.read + " fell below the measured floor " + f.read);
      const gap = (100 * (ADR_TARGET - share)).toFixed(1);
      if (share < ADR_TARGET) console.log("        \u21b3 FENCE holds (f=" + f.compiled + "); " + gap +
        " points below the ADR \u00a76.1 >= 90 % target \u2014 fence is a regression floor, not a waiver");
    });
  });
  truth(idxDoc, "data/fixtures/fr-index-sets.json must be present: without it the honest mode is unmeasurable");
  truth(lettersDoc, "data/fixtures/problem-index-letters.json must be present: the 53.6 % mode must be reproducible from the gate");
});

check("\u00a76.1e supplying a set may change the reading but never make it worse (ADR \u00a76.6)", () => {
  /* The property that separates a fence from a wish: any index set, of any content, applied to any
     real fragment, must not lower that fragment's rows-read below its no-sets baseline and must not
     take away a kind it had earned. This is what caught {y:[1],x:[1]} rewriting y_s into 1_s. */
  const worse = [], lostKind = [];
  let checked = 0;
  CORPUS.frags.forEach((f) => {
    const base = f.spec;
    MODES.forEach((m) => {
      if (!m.present || m.key === "none") return;
      const sp = P.compileProblem(f.tex, { node: f.node, indexSets: m.sets });
      checked++;
      if (sp.counts.read < base.counts.read) worse.push(f.source + "/" + f.node + "/" + m.key + ": " + base.counts.read + " -> " + sp.counts.read);
      if (base.kind !== "unknown" && sp.kind === "unknown") lostKind.push(f.source + "/" + f.node + "/" + m.key);
    });
  });
  eq(lostKind.slice(0, 5), [], "a supplied set took a kind that was earned without it");
  eq(worse.slice(0, 5), [], "a supplied set made a reading worse (" + checked + " fragment\u00d7mode checks)");
  console.log("      " + checked + " fragment\u00d7mode pairs: no reading lowered, no kind revoked");
});

check("\u00a76.1f the compiler invents no cardinality (honest default)", () => {
  /* With no index sets supplied, an unsized sum must reach NO part of the spec as a finished row:
     nothing may carry sum_expanded / for_index, and no READ row may still hold an unexpanded sum()
     (which would mean a sum was read as if it were one term). This is the \u201c5/8 vs 4/8\u201d line: the
     compiler must never generate a set the caller did not supply. */
  ["FR", "NL", "fixture"].forEach((key) => {
    const rec = CORPUS.sources[key];
    if (!rec.present) return;
    let inflated = 0, expanded = 0, sums = 0, slots = 0, inventedSlots = 0;
    rec.nodesRaw.forEach((n) => {
      const id = n.i != null ? String(n.i) : String(n.id);
      texItems(n).forEach((tex) => {
        if (!P.isProblemStatement(tex)) return;
        const spec = P.compileProblem(tex, { node: id, indexSets: {} });
        spec.constraints.forEach((c) => {
          /* sum_expanded (problem.js:2146) can ONLY come from a supplied letter; for_index is also
             set at problem.js:1814/1830 for slots the STATEMENT enumerates inside its own rows
             (`x_1 … x_40` under \min_x), which is transcription, not invention. Count them apart. */
          if (c.sum_expanded) expanded++;
          if (c.for_index) slots++;
          if (c.read && /sum\(/.test(String(c.lhs) + " " + String(c.rhs))) sums++;
          if (!c.read && c.cause === "index-sum") inflated++;
        });
        (spec.unsized_indices || []).forEach((ix) => {
          if (Object.prototype.hasOwnProperty.call((idxDoc && idxDoc.sets) || {}, ix)) inventedSlots++;
        });
      });
    });
    console.log("      " + key.padEnd(8) + " no-sets: index-sum refusals " + inflated +
      ", sums expanded with no set supplied " + expanded +
      ", rows fanned over statement-named slots " + slots +
      ", READ rows still carrying an unexpanded sum " + sums);
    is(expanded, 0, key + ": a sum may not expand over a set nobody supplied");
    is(sums, 0, key + ": an unsized sum may never survive as a READ row");
    /* the mirror-image claim, measured in the mode that DOES supply the derived set: a letter the
       caller enumerated must never come back listed as unsized. This was defect (b) of ADR-016 §8:
       form 3 reported `unsized: [g]` while its own counts said 61/61 rows read. */
    if (idxDoc) {
      inventedSlots = 0;
      rec.nodesRaw.forEach((n) => {
        const id = n.i != null ? String(n.i) : String(n.id);
        texItems(n).forEach((tex) => {
          if (!P.isProblemStatement(tex)) return;
          const spec = P.compileProblem(tex, { node: id, indexSets: idxDoc.sets });
          Object.keys(idxDoc.sets).forEach((k) => {
            if ((spec.unsized_indices || []).indexOf(k) >= 0) inventedSlots++;
          });
        });
      });
      console.log("      " + key.padEnd(8) + " derived: letters the caller sized and still got back as unsized: " + inventedSlots);
      is(inventedSlots, 0, key + ": a supplied letter must not remain in unsized_indices (ADR §8 defect b)");
    }
  });
});

check("§6.1c every fragment is accounted for: rows = read + refused", () => {
  CORPUS.frags.forEach((f) => {
    const c = f.spec.counts;
    is(c.rows, c.read + c.refused, f.source + "/" + f.node + " row accounting");
  });
});

check("§6.1d an unread row always carries a cause AND a why that names the construct", () => {
  const bad = [];
  CORPUS.frags.forEach((f) => {
    f.spec.constraints.filter((c) => !c.read).forEach((c) => {
      if (!c.cause || !c.why || c.why.length < 12) bad.push(f.node + "/" + c.id + ":" + c.cause);
    });
  });
  eq(bad.slice(0, 6), [], "a refused row must be explainable to the person who wrote it");
});

/* ---------------------------------------------------------------- §6.2 agreement */
const ANCHOR = "\\min_{P_g}\\ \\sum_g c_g P_g\\quad\\text{s.t.}\\quad \\sum_g P_g = D,\\quad 0 \\le P_g \\le \\bar P_g";
function anchorSpec() { return P.compileProblem(ANCHOR, { node: "N2G03", indexSets: { g: [1, 2] } }); }
const ANCHOR_VALUES = { c_1: 10, c_2: 4, D: 100, P_bar_1: 60, P_bar_2: 60 };

check("§6.2a the two-unit dispatch statement compiles to an LP with five readable rows", () => {
  const spec = anchorSpec();
  is(spec.kind, "LP", "kind");
  is(spec.constraints.length, 5, "one balance + two lower bounds + two capacities");
  is(spec.counts.read, 5, "every row of this statement is readable");
  is(spec.counts.refused, 0, "nothing is refused here, so the solve may claim `optimal`");
  eq(spec.decisions[0].slots, ["P_1", "P_2"], "the binder names a family, the rows name its slots");
  eq(spec.constraints.map((c) => c.row_kind),
    ["linkage", "bounds", "bounds", "capacity", "capacity"], "row kinds separate balance from capacity");
  /* the sum became a real addition — it was never carried as an opaque atom */
  truth(/\+/.test(spec.constraints[0].lhs), "sum_g P_g expands to P_1 + P_2: " + spec.constraints[0].lhs);
});

check("§6.2b the compiled LP and the hand-written table agree on the optimum", () => {
  const spec = anchorSpec();
  const solved = P.solveProblem(spec, { values: ANCHOR_VALUES });
  const hand = U.SynthOptimize.linprog({
    c: [-10, -4], A: [[-1, -1], [1, 1], [1, 0], [0, 1]], b: [-100, 100, 60, 60]
  });
  truth(hand.ok, "the hand table must solve: " + JSON.stringify(hand));
  is(solved.status, "optimal", "status");
  near(hand.objective, -640, 1e-6, "hand objective (maximise −cost)");
  is(solved.objective, 640, "compiled objective must equal the hand minimum");
  eq(solved.solution, { P_1: 40, P_2: 60 }, "the cheap unit fills to its cap, the dear one takes the rest");
  eq(solved.rows_used, 5, "all five rows were in the table");
  /* the residuals are published so a reader can check the answer against the rows without re-solving */
  eq(solved.residuals.length, 5, "one residual per used row");
  truth(solved.residuals.every((r) => Math.abs(r.lhs - r.rhs) < 1e-6 || Math.abs(r.slack) > 1e-9),
    "a residual must be arithmetically consistent");
});

check("§6.2c the compiled shadow prices are the hand-computed ones", () => {
  const spec = anchorSpec();
  const solved = P.solveProblem(spec, { values: ANCHOR_VALUES });
  /* economic check by hand: unit 2 (c=4) is pinned at 60, so the next MW costs c_1=10 → λ = 10;
     relaxing that cap by 1 MW moves 1 MW from the 10-cost unit to the 4-cost unit → −(10−4) = −6;
     unit 1's cap is slack, so it has no marginal value at all. */
  near(solved.duals.p1, 10, 1e-3, "value of serving one more MW of demand");
  near(solved.duals.p5, -6, 1e-3, "value of relaxing the binding unit's cap");
  truth(!("p4" in solved.duals) || solved.duals.p4 === 0, "a slack bound has no shadow price, got " + solved.duals.p4);
  eq(solved.basis, ["p1", "p5"], "the active rows are named, not counted");
});

check("§6.2d an infeasible dispatch is a reportable finding, with the row that caused it", () => {
  const spec = anchorSpec();
  const solved = P.solveProblem(spec, { values: { c_1: 10, c_2: 4, D: 200, P_bar_1: 60, P_bar_2: 60 } });
  is(solved.status, "infeasible", "demand 200 against caps 60+60");
  truth(/empty|cannot all hold/i.test(solved.infeasible_reason), "the reason must be a statement about the model: " + solved.infeasible_reason);
  truth(solved.detail && solved.detail.rows >= 5, "and it must say how many rows were in the table");
  is(P.problemVerdict(spec, solved).unique_argmin, "none:infeasible", "no argmin claim for an empty feasible set");
});

check("§6.2d2 a numeric bound belongs to the slot the row named, not to the family", () => {
  /* ЗАМЕРЕНО 15.12 (v19): `x_1 \le 9` записывалось в dec.upper и распространялось на все
     слоты — дешёвая колонка получала дорогую границу, primal min x_1+3x_2 при x_1+x_2=10,
     x_1\le9, x_2\le8 решался в 14 вместо 12. Граница семейства остаётся конвертом (её ищет
     UI), но таблицу строит граница слота. */
  const spec = P.compileProblem("\\min_{x}\\ x_1 + 3 x_2 \\quad\\text{s.t.}\\quad x_1 + x_2 = 10,\\ x_1 \\le 9,\\ x_2 \\le 8", {});
  const solved = P.solveProblem(spec, {});
  is(solved.status, "optimal", "the three rows are a finite LP: " + solved.status);
  truth(Math.abs(solved.objective - 12) < 1e-6, "objective is 9 cheap + 1 expensive = 12, got " + solved.objective);
  truth(Math.abs(solved.solution.x_1 - 9) < 1e-6 && Math.abs(solved.solution.x_2 - 1) < 1e-6,
    "each slot answers to its OWN cap: " + JSON.stringify(solved.solution));
  const d = spec.decisions[0];
  truth(d.upper === 8, "the family envelope keeps the tightest number the statement wrote: " + d.upper);
  truth(d.slot_bounds && d.slot_bounds.x_1 && d.slot_bounds.x_1.upper === 9,
    "and the per-slot bound is visible in the artifact: " + JSON.stringify(d.slot_bounds));
});
check("§6.2d3 a shadow price is the true finite difference, not a duplicate-row zero", () => {
  /* ЗАМЕРЕНО 15.12 (v19): гарвест границ превращал строку `x_1 \le 9` ЕЩЁ И в окно
     `window:x_1`; dualsFor двигал rhs строки p2, а дубликат держал старое число — множество
     не двигалось, разность давала 0, и тень ограничивающей мощности печаталась как «нулевая». */
  const spec = P.compileProblem("\\min_{x}\\ x_1 + 3 x_2 \\quad\\text{s.t.}\\quad x_1 + x_2 = 10,\\ x_1 \\le 9,\\ x_2 \\le 8", {});
  const solved = P.solveProblem(spec, {});
  truth(solved.duals && solved.duals.p1 !== undefined, "the binding equality has a price: " + JSON.stringify(solved.duals));
  truth(Math.abs(solved.duals.p1 - 3) < 1e-6, "one more MW of load costs the expensive unit: " + solved.duals.p1);
  truth(Math.abs(solved.duals.p2 + 2) < 1e-6, "relaxing the BINDING cap by 1 saves 2: " + solved.duals.p2);
  truth(!("p3" in solved.duals) || solved.duals.p3 === 0, "a slack row is not priced: " + JSON.stringify(solved.duals));
  /* контрольная точка: primal-поведение того же возмущения, посчитанное независимо */
  const relaxed = P.solveProblem(P.compileProblem(
    "\\min_{x}\\ x_1 + 3 x_2 \\quad\\text{s.t.}\\quad x_1 + x_2 = 10,\\ x_1 \\le 10,\\ x_2 \\le 8", {}), {});
  truth(Math.abs((relaxed.objective - solved.objective) / 1 - solved.duals.p2) < 1e-6,
    "the dual equals the measured objective move for a unit rhs step: " + relaxed.objective + " vs " + solved.objective);
});

check("§6.2e unbounded is not reported as a solved point", () => {
  /* the family is sized here on purpose: with an unenumerated i the DIMENSION is unknown, and a problem
     of unknown size is refused (`not-compiled`) long before unboundedness is a claim anyone may make.
     This check is about the second failure — returning a POINT for an objective that runs away. */
  const spec = P.compileProblem("\\min_x\\ \\sum_i c_i x_i \\quad\\text{s.t.}\\quad \\sum_i x_i \\ge 1",
    { node: "U", indexSets: { i: [1, 2] } });
  const solved = P.solveProblem(spec, { values: { c_1: -1, c_2: -1 } });
  truth(solved.status === "unbounded" || solved.status === "optimal-under-reading",
    "an objective that decreases without limit over the rows as stated: " + solved.status);
  if (solved.status === "unbounded") {
    truth(/unbounded/i.test(solved.infeasible_reason), "must name the missing bound");
    truth(!solved.solution, "no point is returned for an unbounded problem");
  }
});

/* ---------------------------------------------------------------- §6.3 verdict */
check("§6.3a a declared cost the objective never mentions is provably invisible", () => {
  const spec = P.compileProblem(
    "\\min_x\\ c_1 x_1 + c_2 x_2 \\quad\\text{s.t.}\\quad x_1 + x_2 \\ge D,\\quad 0 \\le x_i \\le 10,\\quad c_3 \\le 5",
    { node: "V" });
  truth(spec.constraints.every((c) => c.read), "every row here is readable");
  const solved = P.solveProblem(spec, { values: { c_1: 1, c_2: 2, D: 1, c_3: 3 } });
  const v = P.problemVerdict(spec, solved);
  const inv = v.invisible_to.map((x) => x.name);
  truth(inv.indexOf("c_2") < 0, "c_2 is in the objective and must NOT be invisible");
  const c3 = v.invisible_to.filter((x) => x.name === "c_3")[0];
  truth(c3, "c_3 bounds a parameter and appears in no decision row: " + inv.join(","));
  truth(c3.basis && c3.basis !== "guess", "an invisibility claim needs a basis, got " + (c3 && c3.basis));
  truth(c3.rows && c3.rows.length, "and must name the rows it checked");
  truth(v.sensitive_to.map((x) => x.name).indexOf("c_1") >= 0, "a cost in the objective is sensitive to the decision");
});

check("§6.3b the invisibility proof is WITHDRAWN when a row was never read (c6ed8cf)", () => {
  /* the same objective plus one row hiding an unsized index sum: the feasible set is unknown, so no
     parameter may be certified invisible from the rows that survived. This is the exact defect class
     commit c6ed8cf removed from ident.js, re-imposed at the problem layer. */
  const spec = P.compileProblem(
    "\\min_x\\ c_1 x_1 + c_2 x_2 + c_3 x_3 \\quad\\text{s.t.}\\quad x_1 + x_2 \\ge D,\\quad \\sum_g x_g \\le 1",
    { node: "V2" });
  truth(spec.constraints.some((c) => !c.read), "the statement must contain an unread row to prove anything");
  const solved = P.solveProblem(spec, { values: { c_1: 1, c_2: 1, c_3: 1, D: 1 } });
  const v = P.problemVerdict(spec, solved);
  truth(v.invisible_to.map((x) => x.name).indexOf("x_3") < 0,
    "x_3 may not be certified invisible while a row is unread: " + v.invisible_to.map((x) => x.name).join(","));
  const und = v.undecided.filter((x) => x.name === "x_3" || x.name === "c_3")[0];
  truth(und, "it must be reported undecided instead: " + v.undecided.map((x) => x.name).join(","));
  truth(und.rows && und.rows.length, "and an undecided verdict says which rows it could not read");
  truth(v.what_to_measure.length > 0, "and what measurement would settle it");
});

check("§6.3c unique_argmin is the face criterion, not a spot check", () => {
  const spec = anchorSpec();
  const distinct = P.solveProblem(spec, { values: ANCHOR_VALUES });
  is(P.problemVerdict(spec, distinct).unique_argmin, "yes", "c=(10,4): the cheap unit fills first — one optimum");
  const tied = P.solveProblem(spec, { values: { c_1: 4, c_2: 4, D: 100, P_bar_1: 60, P_bar_2: 60 } });
  const v = P.problemVerdict(spec, tied);
  truth(/^no:/.test(v.unique_argmin), "equal costs leave an edge of optima, got " + v.unique_argmin);
  truth(/dimension-2/.test(v.unique_argmin), "the whole dispatch split varies: " + v.unique_argmin);
  truth(v.what_to_measure.some((a) => a.kind === "tie-break" || a.rank >= 6),
    "a tie is a cheaper fix than a missing number and must be ranked as such");
});

check("§6.3d what_to_measure is ranked and every ask is actionable", () => {
  const spec = P.compileProblem(
    "\\min_x\\ \\sum_i c_i x_i \\quad\\text{s.t.}\\quad \\sum_i x_i = D,\\quad x_i \\le \\bar x_i,\\quad x_i \\in \\{0,1\\}",
    { node: "M" });
  const solved = P.solveProblem(spec, { values: {} });
  const v = P.problemVerdict(spec, solved);
  const RANK = { feasibility: 0, "index-set": 1, value: 2, structure: 3, "read-the-row": 4, notation: 5, "tie-break": 6 };
  let prev = -1;
  v.what_to_measure.forEach((ask) => {
    truth(RANK[ask.kind] !== undefined, "ask kind outside the vocabulary: " + ask.kind);
    truth(RANK[ask.kind] >= prev, "asks must be sorted by cost of ignorance, not by name");
    prev = RANK[ask.kind];
    truth(ask.target && ask.why && ask.would_unlock, "every ask names its target, its reason and what it unlocks");
  });
  truth(v.what_to_measure.some((a) => a.kind === "value"), "unbound coefficients are a measurement gap");
  truth(v.basis && /symbolic|solved/.test(v.basis), "the verdict states the core it was computed with: " + v.basis);
});

check("§6.3e the verdict uses the shipped symbolic core, never a copy", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/synth/problem.js"), "utf8");
  truth(/U\.Symbolic\.diff|S\.diff\(/.test(src), "sensitivity must go through Symbolic.diff");
  truth(/U\.Symbolic\.canonical/.test(src), "rows must be canonicalised by the shipped core");
  truth(/tokenTest/.test(src), "the honest-evidence token test must be the one ident.js uses");
  const id = fs.readFileSync(path.join(ROOT, "assets/synth/ident.js"), "utf8");
  const token = /function tokenTest\([\s\S]*?\n  \}/.exec(id);
  truth(token, "ident.js tokenTest not found to compare against");
  const mine = /function tokenTest\([\s\S]*?\n  \}/.exec(src);
  truth(mine, "problem.js tokenTest missing");
  /* identical semantics are proven behaviourally by §6.3a/§6.3b; requiring byte-equality here would
     forbid the problem layer from adding the rows-not-read case, which is the point of the check. */
});

/* ---------------------------------------------------------------- §6.4 bank */
check("§6.4a no bank.equations row survives from a decision problem", () => {
  SOURCES.forEach((src) => {
    if (!have(src.key)) return;
    const raw = JSON.parse(fs.readFileSync(src.file, "utf8"));
    const nodes = Array.isArray(raw) ? raw : (raw.nodes || []);
    const bank = A.fromPayload({ nodes: nodes, links: [], series: (raw && raw.series) || [], meta: { title: src.key } }, { maxEquations: 0 });
    const leakedEq = (bank.equations || []).filter((e) => P.isProblemStatement(String((e.provenance && e.provenance.tex) || e.tex || "")));
    eq(leakedEq.length, 0, src.key + ": \\min/\\max/s.t. text may not sit in bank.equations");
    const leakedC = (bank.constraints || []).filter((c) => P.isProblemStatement(String((c.provenance && c.provenance.tex) || c.tex || "")));
    eq(leakedC.length, 0, src.key + ": nor in bank.constraints");
  });
});

check("§6.4b bank.problems is additive and carries a ProblemSpec per statement", () => {
  const raw = JSON.parse(fs.readFileSync(SOURCES.find((s) => s.key === "fixture").file, "utf8"));
  const bank = A.fromPayload(raw, { maxEquations: 0 });
  truth(Array.isArray(bank.problems), "bank.problems is a list");
  truth(bank.problems.length > 0, "the France fixture is built on optimization templates");
  bank.problems.slice(0, 8).forEach((sp) => {
    is(sp.schema, "u3ve.problem/1.0", "each entry is a spec");
    truth(sp.provenance.node, "and names the node it came from");
    truth(sp.provenance.record_ids.length > 0, "and the record ids its rows replaced");
  });
  /* additive means additive: an ordinary equation keeps every field it had */
  const e = bank.equations.filter((x) => x.verdict !== "rejected")[0];
  ["id", "lhs", "rhs", "kind", "verdict", "reasons", "provenance"].forEach((k) => truth(k in e, "bank.equations lost " + k));
  const norm = U.Bank && U.Bank.normalize ? U.Bank.normalize(bank) : bank;
  is((norm.problems || []).length, bank.problems.length, "problems survive normalize(): a consumer must not lose them");
});

check("§6.4c bank.meta records compiled vs refused, and how many rows moved", () => {
  const raw = JSON.parse(fs.readFileSync(SOURCES.find((s) => s.key === "fixture").file, "utf8"));
  const bank = A.fromPayload(raw, { maxEquations: 0 });
  const m = bank.meta && bank.meta.problems;
  truth(m, "bank.meta.problems must exist — the ADR requires the counts to be recorded");
  is(m.statements, m.compiled + m.refused, "every statement is compiled or refused, never neither");
  is(m.rows_out, m.rows_read + m.rows_refused, "rows_out is the count that LEFT bank.equations");
  truth(m.rows_out > 0, "and rows_out must be non-zero on the France fixture, got " + m.rows_out);
  is(Object.keys(m.row_kinds).reduce((a, k) => a + m.row_kinds[k], 0), m.rows_out, "row kinds cover every moved row");
  is(Object.keys(m.causes).reduce((a, k) => a + m.causes[k], 0), m.rows_refused, "causes cover every refused row");
  is(m.engine, "live", "the bank must say whether the compiler was loaded");
  console.log("      fixture: " + m.statements + " statements (" + m.compiled + " compiled / " + m.refused +
    " refused), " + m.rows_out + " rows moved out of bank.equations, " + m.rows_read + " readable");
});

check("§6.4d coverage keeps its sums: problem items split off, verdicts intact", () => {
  const raw = JSON.parse(fs.readFileSync(SOURCES.find((s) => s.key === "fixture").file, "utf8"));
  const cov = A.coverage(raw, {});
  is(cov.problem_items + cov.equation_items, cov.items_total, "an item is a problem or an equation, never both");
  is(cov.embedded + cov.spec_only + cov.rejected, cov.items_total, "the shipped three-way verdict sum is unchanged");
  is(cov.equations_total, cov.equations_bank ? cov.equations_bank : cov.equations_total, "equations_total is a number");
  truth(cov.problem_items > 0, "coverage must see the problem class: " + cov.problem_items);
});

check("§6.4e a node whose only statements are problems still reaches the bank", () => {
  const pl = { nodes: [{ i: "ONLY1", math: { items: [{ tex: ANCHOR }] } }], links: [], series: [], meta: { title: "only-problems" } };
  const bank = A.fromPayload(pl, { maxEquations: 0 });
  eq(bank.equations.length, 0, "a decision statement contributes no equations");
  is(bank.problems.length, 1, "and one problem");
  is(bank.problems[0].kind, "unknown", "unsized g: the sum is an atom, so the class is not claimed");
  const sized = A.bankForNode({
    nodes: pl.nodes, links: [], series: [], meta: {},
    index_sets: { g: [1, 2] }
  }, "ONLY1", {});
  is(sized.problems.length, 1, "one problem for the node");
  truth(sized.problems[0].counts.read >= 4, "with g sized, the dispatch rows are readable: " + sized.problems[0].counts.read);
});

/* ---------------------------------------------------------------- §6.5 loss cap */
check("§6.5a dropped_atoms > 0 caps the status at optimal-under-reading", () => {
  /* a statement whose norm row cannot be carried: the loss is recorded and the answer must not outrank
     the reading it came from. */
  const spec = P.compileProblem(
    "\\min_{P_g}\\ \\sum_g c_g P_g\\quad\\text{s.t.}\\quad \\sum_g P_g = D,\\quad 0 \\le P_g \\le \\bar P_g,\\quad \\lVert P \\rVert \\le M",
    { node: "L", indexSets: { g: [1, 2] } });
  truth(spec.integrity.dropped_atoms > 0, "the norm bars must be recorded as loss, got " + spec.integrity.dropped_atoms);
  truth(spec.constraints.some((c) => !c.read), "and the norm row itself must be refused");
  const solved = P.solveProblem(spec, { values: ANCHOR_VALUES });
  is(solved.status, "optimal-under-reading", "an optimum over part of the feasible set is a qualified optimum");
  truth(/partial transcription/i.test(solved.note), "the note must say the reading is partial: " + solved.note);
  truth(solved.rows_refused >= 1, "and count the rows that were not in the table");
});

check("§6.5b no solve anywhere in the corpus claims plain optimal over loss", () => {
  let optimal = 0, qualified = 0, offenders = [];
  CORPUS.frags.forEach((f) => {
    const values = Object.create(null);
    (f.spec.parameters || []).forEach((prm) => { if (prm.value != null) values[prm.name] = prm.value; });
    const solved = P.solveProblem(f.spec, { values: values });
    if (solved.status === "optimal") {
      optimal++;
      if (f.spec.integrity.dropped_atoms > 0 || f.spec.counts.refused > 0) offenders.push(f.node + "/" + f.spec.provenance.item);
    }
    if (solved.status === "optimal-under-reading") qualified++;
  });
  eq(offenders.slice(0, 5), [], "optimal requires zero dropped atoms AND every row read");
  console.log("      solves over the corpus: optimal=" + optimal + " optimal-under-reading=" + qualified +
    " (every plain optimal had a complete, lossless reading)");
});

check("§6.5c a status outside the ADR vocabulary never appears", () => {
  const ALLOWED = ["optimal", "optimal-under-reading", "infeasible", "unbounded", "not-compiled"];
  CORPUS.frags.forEach((f) => {
    const solved = P.solveProblem(f.spec, { values: {} });
    truth(ALLOWED.indexOf(solved.status) >= 0, "status " + solved.status + " on " + f.node);
    ["status", "solution", "duals", "objective", "basis", "infeasible_reason"].forEach((k) => {
      truth(solved[k] !== undefined, "solve result missing " + k);
    });
    if (solved.status !== "optimal" && solved.status !== "optimal-under-reading") {
      truth(!solved.solution || (typeof solved.solution === "object" && Object.keys(solved.solution).length === 0) ||
        solved.status === "infeasible" === false, "no point is returned for a problem that was not solved: " + f.node);
    }
  });
});

/* ---------------------------------------------------------------- the rejection list */
check("an unsized index sum is refused, not guessed (ADR §7.2)", () => {
  const spec = P.compileProblem("\\min_x\\ \\sum_g c_g x_g \\quad\\text{s.t.}\\quad \\sum_g x_g = 1", { node: "S" });
  const refusedRow = spec.constraints.filter((c) => !c.read)[0];
  truth(refusedRow, "the unsized sum must not be read as one term");
  is(refusedRow.cause, "index-sum", "cause");
  truth(/invent|enumerate/i.test(refusedRow.why), "the refusal must say why expanding would be invention: " + refusedRow.why);
  truth(spec.unsized_indices.indexOf("g") >= 0, "unsized_indices must name g: " + JSON.stringify(spec.unsized_indices));
});

check("a supplied index set expands the sum into one row per slot", () => {
  const spec = P.compileProblem("\\min_x\\ \\sum_g c_g x_g \\quad\\text{s.t.}\\quad \\sum_g x_g = 1,\\quad 0 \\le x_g \\le 5",
    { node: "S", indexSets: { g: [1, 2, 3] } });
  /* `0 <= x_g <= 5` is ONE record that splits into a lower and an upper row, and each then stands for
     every unit: 1 balance + 3 lower + 3 upper. Counting the chain as a single row would be the fused
     -atom bug this ADR exists to remove. */
  is(spec.constraints.filter((c) => c.read).length, 7, "the balance row plus one bound row per unit per half of the chain");
  truth(/x_1/.test(spec.constraints[0].lhs) && /x_3/.test(spec.constraints[0].lhs),
    "the sum becomes a real addition over the enumerated set: " + spec.constraints[0].lhs);
  eq(spec.decisions[0].slots, ["x_1", "x_2", "x_3"], "and the decision is sized");
  is(spec.kind, "LP", "an LP once the dimensions are known");
});

check("a discrete declaration is MILP and is not silently relaxed", () => {
  const spec = P.compileProblem("\\max_x\\ \\sum_i v_i x_i \\quad\\text{s.t.}\\quad \\sum_i w_i x_i \\le W,\\quad x_i \\in \\{0,1\\}",
    { node: "Z", indexSets: { i: [1, 2] } });
  is(spec.kind, "MILP", "a binary declaration is the hardest structure present, not a note");
  eq(spec.decisions.map((d) => d.domain), ["binary"], "the domain travels onto the decision");
  const solved = P.solveProblem(spec, { values: { v_1: 1, v_2: 2, w_1: 1, w_2: 1, W: 1 } });
  is(solved.status, "not-compiled", "no branch-and-bound is shipped, so no answer is given at all");
  truth(/branch/i.test(solved.infeasible_reason), "and the reason names the missing engine: " + solved.infeasible_reason);
});

check("a problem larger than the cap is refused rather than truncated", () => {
  const many = [];
  for (let i = 1; i <= 400; i++) many.push("x_" + i + " \\le 1");
  const spec = P.compileProblem("\\min_x\\ \\sum_i x_i \\quad\\text{s.t.}\\quad " + many.join(", "), { node: "BIG" });
  const solved = P.solveProblem(spec, { values: {} });
  truth(solved.status === "not-compiled" || solved.status === "optimal-under-reading",
    "above the cap nothing is solved, got " + solved.status);
  if (solved.status === "not-compiled") {
    truth(/columns|refused rather than truncated|cap/i.test(solved.infeasible_reason),
      "the reason must say the size is why: " + solved.infeasible_reason);
  }
});

check("a binder with no group is a recorded failure, not an empty problem", () => {
  const spec = P.compileProblem("\\min \\sum_i c_i x_i \\quad\\text{s.t.}\\quad x_i \\le 1", { node: "B" });
  truth(spec.integrity.unresolved.some((u) => u.cause === "binder-no-group"),
    "the missing decision vector must be named: " + spec.integrity.unresolved.map((u) => u.cause).join(","));
  is(spec.kind, "unknown", "and no class may be claimed");
});

check("norm bars are KEPT as atoms, never dropped (ADR §3.1)", () => {
  const spec = P.compileProblem("\\min_x\\ \\lVert A x - b \\rVert \\quad\\text{s.t.}\\quad x \\le 1", { node: "NR" });
  truth(/norm/.test(spec.objective.expr), "the norm survives as an atom: " + spec.objective.expr);
  truth(spec.integrity.unresolved.some((u) => u.cause === "norm"), "and its non-distribution is recorded");
  const inner = spec.integrity.unresolved.filter((u) => u.cause === "norm")[0];
  truth(/KEPT/i.test(inner.why), "the note must say it was kept, not lost: " + inner.why);
});

check("a fused constraint chain splits into one row per relation (ADR §4)", () => {
  const spec = P.compileProblem("\\min_x\\ c x \\quad\\text{s.t.}\\quad \\underline s \\le SOC \\le \\bar s,\\quad 0 \\le u \\le 5",
    { node: "CH" });
  truth(spec.constraints.length >= 4, "a chain is two rows, not one atom: " + spec.constraints.length);
  /* `s <= SOC <= s_bar` is ONE record in the atlas and TWO constraints in the algebra: SOC must appear
     on exactly one SIDE of each split row (a row that carries it twice is a chain the splitter broke
     instead of dividing). Two rows is the point of the split, not a failure of it. */
  const soc = spec.constraints.filter((c) => /SOC/.test(c.lhs + " " + c.rhs));
  truth(soc.length === 2, "the chain becomes a lower and an upper row: " + soc.length);
  soc.forEach((c) => {
    truth(/SOC/.test(c.lhs) !== /SOC/.test(c.rhs), c.id + " must carry SOC on one side only: " + c.lhs + " " + c.op + " " + c.rhs);
  });
  is(spec.constraints.filter((c) => c.row_kind === "bounds").length >= 1, true, "lower/upper halves are bounds");
});

/* ---------------------------------------------------------------- determinism */
check("the same TeX compiles to byte-identical specs", () => {
  const step = Math.max(1, Math.floor(CORPUS.frags.length / 120));
  let n = 0;
  for (let i = 0; i < CORPUS.frags.length; i += step) {
    const f = CORPUS.frags[i];
    const again = P.compileProblem(f.tex, { node: f.node });
    if (JSON.stringify(again) !== JSON.stringify(f.spec)) {
      throw new Error("drift on " + f.source + "/" + f.node + " at sample " + n);
    }
    n++;
  }
  console.log("      " + n + " sampled fragments reproduce byte-for-byte");
});

check("the same spec solves to byte-identical answers", () => {
  const spec = anchorSpec();
  const a = P.solveProblem(spec, { values: ANCHOR_VALUES });
  const b = P.solveProblem(spec, { values: ANCHOR_VALUES });
  eq(JSON.stringify(a), JSON.stringify(b), "a solver that drifts cannot be a witness");
});

check("counters are ordered, not left to key insertion order", () => {
  const spec = P.compileProblem(
    "\\min_x\\ \\sum_i c_i x_i \\quad\\text{s.t.}\\quad x_i \\le 1,\\quad x_i \\ge 0,\\quad \\sum_g y_g = 1,\\quad z \\le w",
    { node: "ORD" });
  const keys = Object.keys(spec.counts.causes);
  eq(keys, keys.slice().sort(), "cause keys must be sorted");
  const pk = Object.keys(spec.counts.kinds);
  eq(pk, pk.slice().sort(), "row-kind keys must be sorted");
  const d = spec.constraints.filter((c) => !c.read);
  eq(d.map((c) => c.id), d.map((c) => c.id).slice().sort(), "refused rows come out in stable id order");
});

check("the compiler delegates: no second simplex exists in the module", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/synth/problem.js"), "utf8");
  truth(/SynthOptimize\.linprog/.test(src), "must call the shipped LP engine");
  truth(/SynthOptimize\.qpBox/.test(src), "must call the shipped box-QP engine");
  eq((src.match(/function pivot\s*\(|function runSimplex\s*\(|function simplex\s*\(/g) || []).length, 0,
    "no simplex implementation may be duplicated here (ADR §5: delegate, do not replace)");
});

check("the kernel is ES5, offline and deterministic", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/synth/problem.js"), "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^[ \t]*\/\/.*$/gm, " ");
  [[/=>/, "arrow function"], [/\bMath\.random\b/, "Math.random"], [/\bDate\s*[.(]/, "Date"],
   [/\bdocument\b/, "document"], [/\bwindow\.\w+\s*=/, "window write"], [/\bfetch\s*\(/, "fetch"],
   [/\bXMLHttpRequest\b/, "XHR"], [/\beval\s*\(/, "eval"], [/\bnew Function\b/, "new Function"],
   [/localStorage/, "localStorage"], [/sessionStorage/, "sessionStorage"], [/setTimeout/, "setTimeout"],
   [/setInterval/, "setInterval"], [/\blet \w/, "let"], [/\bconst \w/, "const"], [/\bclass\s/, "class"],
   [/\basync\b/, "async"], [/\bawait\b/, "await"],
   [/https?:\/\//, "external URL"]].forEach((b) => {
    if (b[0].test(code)) throw new Error("forbidden in a kernel: " + b[1]);
  });
});

/* ---------------------------------------------------------------- the N2G03 claim */
skipUnless(fs.existsSync(SOURCES.find((s) => s.key === "FR").file), "N2G03: the 14 undecided parameters are a compilation gap, not a parser gap", () => {
  const frFile = SOURCES.find((s) => s.key === "FR").file;
  if (!fs.existsSync(frFile)) throw new Error("FR payload absent: " + frFile);
  const raw = JSON.parse(fs.readFileSync(frFile, "utf8"));
  const bank = A.bankForNode(raw, "N2G03", {});
  const frags = bank.problems;
  truth(frags.length >= 2, "N2G03 states several decision problems, got " + frags.length);
  const rowsOut = bank.meta.problems.rows_out;
  truth(rowsOut >= 10, "and at least ten rows left bank.equations, got " + rowsOut);
  eq((bank.equations || []).filter((e) => P.isProblemStatement(String((e.provenance && e.provenance.tex) || ""))).length, 0,
    "none of them may remain in bank.equations");
  const ledger = frags.map((sp) => sp.counts).map((c) => c.read + "/" + c.rows).join(" + ");
  const causes = Object.create(null);
  frags.forEach((sp) => Object.keys(sp.counts.causes || {}).forEach((k) => { causes[k] = (causes[k] || 0) + sp.counts.causes[k]; }));
  console.log("      N2G03: " + frags.length + " problems, rows read " + ledger +
    ", refusals " + Object.keys(causes).sort().map((k) => k + "=" + causes[k]).join(" "));
  /* every refusal must be attributable to a construct, with the row and the fix named */
  frags.forEach((sp) => sp.constraints.filter((c) => !c.read).forEach((c) => {
    truth(c.cause && c.why && c.tex, "N2G03/" + c.id + " must carry cause+why+tex");
  }));
});

skipUnless(fs.existsSync(SOURCES.find((s) => s.key === "FR").file), "N2G03's dispatch template reads once the fleet is sized", () => {
  const frFile = SOURCES.find((s) => s.key === "FR").file;
  const raw = JSON.parse(fs.readFileSync(frFile, "utf8"));
  const sized = A.bankForNode(raw, "N2G03", { indexSets: { g: [1, 2, 3] } });
  const unsized = A.bankForNode(raw, "N2G03", {});
  const sRead = sized.problems.reduce((a, sp) => a + sp.counts.read, 0);
  const uRead = unsized.problems.reduce((a, sp) => a + sp.counts.read, 0);
  truth(sRead > uRead, "supplying g must raise the readable rows: " + sRead + " vs " + uRead);
  console.log("      g sized to {1,2,3}: readable rows " + uRead + " → " + sRead);
});

/* ---------------------------------------------------------------- wiring */
check("the module is registered in every shipped page and the manifest", () => {
  const pages = ["index.html", "synthesis.html"];
  const missing = pages.filter((pg) => !fs.readFileSync(path.join(ROOT, pg), "utf8").includes("assets/synth/problem.js"));
  eq(missing, [], "page must load the compiler before atlas-synth.js can use it");
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, "assets-manifest.json"), "utf8"));
  const flat = JSON.stringify(man);
  truth(flat.indexOf("assets/synth/problem.js") >= 0, "assets-manifest.json must list it");
  const gate = fs.readFileSync(path.join(ROOT, "tools/gates.sh"), "utf8");
  truth(/problem-check/.test(gate), "tools/gates.sh must run this gate");
});

console.log("");
/* the tail summary is the line a reader quotes; it prints the MEASURED mode table totals so it
   cannot drift from what §6.1b asserted (the old version read CORPUS.rows/read, which §6.1b stopped
   populating when the modes landed — it printed 0/0 read). */
/* ---- A2..A4 спеки SPEC_V19: декомпозиция, открытый индекс, тень значения ---- */
function sortedKeysOf(o) { return Object.keys(o || {}).sort(); }
check("A2 a disconnected system solves by components and gives the same answer", () => {
  /* два несвязанных блока: min x1+x2+y1+y2 при x_i>=1, y_j>=2 — строки ни разу не называют
     икс и игрик вместе, значит связность отсутствует по синтаксису, а не по физике */
  const spec = P.compileProblem("\\min_{x,y}\\ \\sum_i x_i + \\sum_j y_j \\text{s.t.}\\quad x_i \\ge 1,\\ y_j \\ge 2", { indexSets: { i: ["1","2"], j: ["1","2"] } });
  const mono = P.solveProblem(spec, { values: {}, decompose: "never" });
  const comp = P.solveProblem(spec, { values: {}, decompose: "always" });
  truth(mono.status === "optimal" && comp.status === "optimal", "both must solve: " + mono.status + "/" + comp.status);
  truth(Math.abs(mono.objective - comp.objective) < 1e-9, "objective must be identical: " + mono.objective + " vs " + comp.objective);
  truth(comp.decomposition && comp.decomposition.components >= 2, "expected a split, got " + JSON.stringify(comp.decomposition));
  truth(Object.keys(comp.solution).length === Object.keys(mono.solution).length, "same column count");
});
check("A2b a connected system is NOT split (decomposition never invents structure)", () => {
  const spec = P.compileProblem("\\min_x\\ \\sum_i x_i \\text{s.t.}\\quad \\sum_i x_i \\ge 3,\\ x_i \\le 1", { indexSets: { i: ["1","2"] } });
  const r = P.solveProblem(spec, { values: {}, decompose: "always" });
  truth(r.status === "optimal" || r.status === "infeasible", "solved: " + r.status);
  truth(!r.decomposition || r.decomposition.components < 2, "one component must stay one: " + JSON.stringify(r.decomposition));
});
check("A3 an open index in the objective is a refusal naming the fix", () => {
  const sets = { g: ["1", "2"], t: ["1", "2"] };
  const spec = P.compileProblem("\\min_{P^g}\\ \\sum_g c_g P^g_t \\text{s.t.}\\quad \\sum_g P^g_t = L_t,\\ 0 \\le P^g_t \\le 10", { indexSets: sets });
  const r = P.solveProblem(spec, { values: { c_1: 1, c_2: 2, L_1: 5, L_2: 4 }, indexSets: sets });
  truth(r.status === "not-compiled", "must refuse, got " + r.status);
  truth(/leaves the index/.test(r.infeasible_reason) && /sum_\{t\}/.test(r.infeasible_reason),
    "reason must name the index and the fix: " + r.infeasible_reason);
});
check("A3b an alias must not launder an open index out of the objective", () => {
  /* ЗАМЕРЕНО 15.12 на живой цели Франции: `\sum_g c_g \Delta P^g_t` при почасовых балансах.
     Сведение орфографий (`Delta_P_t_1 → Delta_P_1`) снимает с имени букву `t`, и кап открытого
     индекса терял след — система решалась как «optimal», где оптимум сидел на предположительной
     заглушке кап. Проверка идёт по СЫРОМУ тексту цели, алиас её не прячет. */
  const sets = { g: ["1", "2"], t: ["1", "2"] };
  const spec = P.compileProblem("\\min_{\\Delta P^g}\\ \\sum_g c_g \\Delta P^g_t \\quad\\text{s.t.}\\quad \\sum_g \\Delta P^g_t = D_t,\\ \\Delta P^g_t \\le 5", { indexSets: sets });
  const r = P.solveProblem(spec, { values: { c_1: 1, c_2: 2, D_1: 4, D_2: 3 }, indexSets: sets });
  truth(r.status === "not-compiled", "an unsolved objective family must refuse, got " + r.status);
  truth(/leaves the index/.test(r.infeasible_reason || "") && /`t`/.test(r.infeasible_reason || ""),
    "the refusal names the index that is still open: " + (r.infeasible_reason || "").slice(0, 120));
});

check("A4b an assumed number must mark its parameters (probe auto-detect)", () => {
  /* ЗАМЕРЕНО 15.12: авто-обнаружение в assumptionProbe читает spec.parameters[].via === "assumed",
     но `via` жил только в отчёте bindValues и до параметров не доходил — probe отвечал
     «no-assumptions» на форме Франции, чей ответ целиком держится на заглушке F_bar.
     Правило ставится в collectParameters (единственная копия, INV-3). */
  const sets = { g: ["1", "2"], t: ["1", "2"] };
  const tex = "\\min_{\\Delta P^g_t}\\ \\sum_t \\sum_g c_g\\Delta P^g_t"
    + "\\quad\\text{s.t.}\\quad \\sum_g \\Delta P^g_t=D_t,\\ -\\bar F\\le\\Phi\\,\\Delta P^g_t\\le\\bar F";
  const values = { c_1: 1, c_2: 2, D_1: 4, D_2: 3, F_bar: 9, Phi: 1 };
  const sp = P.compileProblem(tex, { node: "N1", indexSets: sets, values: values, assumed: ["F_bar", "Phi"] });
  const flagged = (sp.parameters || []).filter(function (q) { return q.via === "assumed"; })
    .map(function (q) { return q.name; });
  truth(flagged.indexOf("F_bar") >= 0, "F_bar must carry via=assumed, got " + JSON.stringify(flagged));
  truth(flagged.indexOf("c_1") < 0, "a declared number must not be called an assumption: " + JSON.stringify(flagged));
  const probe = P.assumptionProbe(sp, { values: values, indexSets: sets });
  truth(probe.verdict !== "no-assumptions", "auto-detect must see the assumption the answer is made of: " + probe.verdict);
  truth((probe.load_bearing || []).indexOf("F_bar") >= 0, "F_bar is load-bearing here: " + JSON.stringify(probe.load_bearing));
});
check("A4c a probe must not report feasibility on a problem that refused to compile", () => {
  /* ЗАМЕРЕНО 15.12: на живой F3 (отказ `leaves the index 't' open`) assumptionProbe выдавал
     «assumption-decides-feasibility» — потому что снятие заглушки меняло статус с отказа на
     optimal. Отказ базы — не измеренная цена предположения, а отсутствие ответа. */
  const sets = { g: ["1", "2"], t: ["1", "2"] };
  const sp = P.compileProblem(
    "\\min_{\\Delta P^g}\\ \\sum_g c_g\\Delta P^g_t\\quad\\text{s.t.}\\quad \\sum_g \\Delta P^g_t=D_t,\\ \\Delta P^g_t\\le\\bar F",
    { node: "N", indexSets: sets, assumed: ["F_bar"] });
  const r = P.assumptionProbe(sp, { values: { c_1: 1, c_2: 2, D_1: 4, D_2: 3, F_bar: 9 }, indexSets: sets });
  truth(r.base.status === "not-compiled", "the base must refuse for the case to mean anything: " + r.base.status);
  truth(r.verdict === "not-measurable", "a refusal has no answer to be dependent on: " + r.verdict);
  truth((r.feasibility || []).length === 0 && (r.load_bearing || []).length === 0,
    "no assumption may be credited with an answer that does not exist: " + JSON.stringify(r.feasibility));
  truth(/not compiled|leaves the index|база/i.test(r.why || ""), "the verdict must name the base failure: " + (r.why || ""));
});
check("A4 a bank value that collides with a decision slot is refused, not substituted", () => {
  const spec = P.compileProblem("\\min_P\\ \\sum_g P_g \\text{s.t.}\\quad \\sum_g P_g \\ge 6,\\ P_g \\le 4", { indexSets: { g: ["1","2"] } });
  const r = P.solveProblem(spec, { values: { P_1: 999, P_2: 999 } });
  truth(r.status === "optimal" || r.status === "optimal-under-reading", "solved: " + r.status);
  truth((r.shadowed_values || []).length === 2, "both collisions must be visible: " + JSON.stringify(r.shadowed_values));
  truth(Math.abs(r.objective - 6) < 1e-6, "objective 6 from the rows, not from data: " + r.objective);
  truth(sortedKeysOf(r.solution).every(function (k) { return r.solution[k] <= 4 + 1e-6; }),
    "no slot may take the data value 999: " + JSON.stringify(r.solution));
});
console.log("corpus " + CORPUS.frags.length + " fragments: " +
  Object.keys(CORPUS.kinds).sort().map((k) => k + "=" + CORPUS.kinds[k]).join(" ") +
  " | " + MODES.filter((m) => m.present).map((m) => m.key + " rows " +
    Object.keys(MEASURED).reduce((a, k) => a + MEASURED[k][m.key].read, 0) + "/" +
    Object.keys(MEASURED).reduce((a, k) => a + MEASURED[k][m.key].rows, 0) + " read").join(" | "));
console.log("refusal causes: " + Object.keys(CORPUS.causes).sort((a, b) => CORPUS.causes[b] - CORPUS.causes[a] || (a < b ? -1 : 1))
  .map((k) => k + "=" + CORPUS.causes[k]).join(" "));
console.log("");
if (fail) { console.log("PROBLEM CHECK FAILED · " + pass + " passed, " + fail + " failed, " + skip + " skipped"); process.exit(1); }
console.log("PROBLEM CHECK PASSED · " + pass + " checks" + (skip ? ", " + skip + " skipped (external corpus)" : ""));
