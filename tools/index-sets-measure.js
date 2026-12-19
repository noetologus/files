#!/usr/bin/env node
/* U3VE report: what does data/fixtures/fr-index-sets.json actually do to the compile yield?
   node tools/index-sets-measure.js [--compiler <dir>]

   This is the measurement behind the table in data/fixtures/fr-index-sets.README.md. It exists as a
   file rather than as prose because the README's numbers are claims about a compiler owned by
   another agent: they must be re-runnable, and they must degrade to SKIP (exit 0, reason printed)
   when assets/synth/problem.js is not in the tree — the compiler lives on
   `v17-wip/problem-compiler` and is not merged to master yet. A gate that fails because a
   neighbour's file has not landed is a gate that gets deleted.

   What it asserts when the compiler IS present:
     · every refusal names a cause (ADR-016 §6.1: no silent loss);
     · supplying the fixture's sets never LOWERS the rows-read of any form (ADR-016 §6.6, the
       non-destructive-degradation property) — that is the assertion, not a yield promise;
     · the yield is printed per FORM, since the 311 rows are 8 templates (ADR-016 §7.1).
   It prints the table and exits 0 with the measured numbers; a violation of the two properties
   exits 1. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const FIXTURE = path.join(ROOT, "data", "fixtures", "fr-index-sets.json");
/* compiler inputs, in load order — the same six modules tools/problem-check.js needs */
const MODULES = ["assets/expr.js", "assets/synth/bank.js", "assets/synth/symbolic.js",
  "assets/synth/units.js", "assets/synth/optimize.js", "assets/synth/problem.js"];
/* corpus, best available first: live payload → /tmp capture → shipped fixture */
const CORPORA = ["/root/projects/france/data/payload/payload.json", "/tmp/fr-live-payload.json",
  path.join(ROOT, "data", "fixtures", "fr-payload-subset.json")];

/* --- where the compiler comes from -------------------------------------------------------
   Default is the working tree. `--compiler <dir>` reads a flat directory instead, which is how
   this measurement was taken: the compiler lives on v17-wip/problem-compiler and is not merged,
   and assets/synth/* is owned by another agent — so the branch copy was extracted with
   `git show v17-wip/problem-compiler:assets/synth/problem.js > /tmp/dir/problem.js` and pointed
   at here, instead of writing into the tree. */
const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const COMPILER_DIR = flag("--compiler");
const modulePath = (rel) => path.join(COMPILER_DIR || ROOT, COMPILER_DIR ? path.basename(rel) : rel);

function skip(reason) { console.log("SKIP index-sets measurement — " + reason); process.exit(0); }
const absent = MODULES.filter((m) => !fs.existsSync(modulePath(m)));
if (absent.length) skip("compiler not in the working tree: " + absent.join(", ") +
  " (present on v17-wip/problem-compiler, not yet merged)");
if (!fs.existsSync(FIXTURE)) skip("no fixture to measure: " + FIXTURE);

const corpusFile = CORPORA.find((f) => fs.existsSync(f));
if (!corpusFile) skip("no France payload found in: " + CORPORA.join(", "));

const sandbox = { console, Math, JSON, Date, Number, Object, Array, String, RegExp, Set, Map,
  Boolean, Error, TypeError, isFinite, parseFloat, parseInt };
sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox;
vm.createContext(sandbox);
MODULES.forEach((f) => vm.runInContext(fs.readFileSync(modulePath(f), "utf8"), sandbox,
  { filename: f }));
const P = sandbox.U3VE && sandbox.U3VE.Problem;
if (!P || typeof P.compileProblem !== "function") skip("U3VE.Problem.compileProblem is not exported");

/* --- the corpus, extracted the way ADR-016 §6.1 defines it: objective AND literal s.t. --- */
function texItems(node) {
  const m = node && node.math;
  if (!m) return [];
  if (typeof m === "string") return [m];
  if (Array.isArray(m)) return m.map((x) => (typeof x === "string" ? x : x && x.tex)).filter(Boolean);
  return ((m.items) || []).map((x) => x && x.tex).filter(Boolean);
}
const ST = /s\.\s*t\.(?![A-Za-z])|\\(?:text|textrm|mathrm|mbox|operatorname)\s*\{\s*(?:s\.?\s*t\.?|subject\s+to|such\s+that)\s*\}|\bsubject\s+to\b|\bsuch\s+that\b/i;
const OB = /\\(?:min|max|sup|inf)|\b(?:arg\s*)?(?:min|max)\b/;
const norm = (s) => s.replace(/\s+/g, " ").trim();
const payload = JSON.parse(fs.readFileSync(corpusFile, "utf8"));
const byForm = new Map();
(payload.nodes || []).forEach((n) => texItems(n).forEach((tex) => {
  if (!ST.test(tex) || !OB.test(tex)) return;
  const k = norm(tex);
  if (!byForm.has(k)) byForm.set(k, { form: k, rows: 0, nodes: [] });
  const e = byForm.get(k); e.rows++; e.nodes.push(String(n.i != null ? n.i : n.id));
}));
const forms = Array.from(byForm.values());
forms.forEach((f) => f.nodes.sort());
forms.sort((a, b) => b.rows - a.rows || (a.form < b.form ? -1 : 1));

const fx = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
/* --sets <file> overrides the fixture's sets (see `flag` above). It exists so the ADR's "5 of 8"
   claim can be reproduced and shown to be bought with invented axes rather than asserted in prose. */
const supplied = flag("--sets") ? JSON.parse(fs.readFileSync(flag("--sets"), "utf8")) : fx.sets;
function run(sets) {
  return forms.map((f, i) => {
    const spec = P.compileProblem(f.form, { node: "MEASURE", indexSets: sets });
    const causes = (spec.counts && spec.counts.causes) || {};
    return {
      i: i, rows: f.rows, head: f.form.slice(0, 46), kind: spec.kind,
      cons: (spec.constraints || []).length,
      read: (spec.counts && spec.counts.read) || 0,
      unsized: (spec.unsized_indices || []).slice().sort(),
      causes: causes,
      slots: (spec.decisions || []).map((d) => (d.slots || []).length).reduce((a, b) => a + b, 0),
      refusalless: (spec.constraints || []).some((c) => !c.read && !c.cause)
    };
  });
}
const before = run({});
const after = run(supplied);

const problems = [];
before.forEach((b, i) => {
  if (b.refusalless) problems.push("form " + i + " has an unread row with no cause (ADR §6.1)");
  if (after[i].read < b.read) problems.push("form " + i + " lost readable rows: " + b.read + " → " +
    after[i].read + " (ADR §6.6 non-destructive degradation)");
  if (b.kind !== "unknown" && after[i].kind === "unknown") problems.push("form " + i +
    " lost a kind it had earned: " + b.kind + " → unknown");
});

const label = (r) => r.i + " | " + r.rows + " | " + r.head + " | " + r.kind + " | " + r.read +
  "/" + r.cons + " | " + (r.unsized.join(",") || "-") + " | " +
  Object.keys(r.causes).sort().map((k) => k + ":" + r.causes[k]).join(",");
console.log("corpus " + corpusFile);
console.log("sets supplied " + JSON.stringify(Object.keys(supplied).map((k) => k + "=" + supplied[k].length)));
console.log("form | rows | tex head | kind | rows read | unsized | causes");
console.log("-- without index sets");
before.forEach((r) => console.log("  " + label(r)));
console.log("-- with " + path.relative(ROOT, FIXTURE));
after.forEach((r) => console.log("  " + label(r)));
const kinds = (rs) => rs.filter((r) => r.kind !== "unknown").length;
const reads = (rs) => rs.reduce((a, r) => a + r.read, 0);
const rowSum = (rs) => rs.reduce((a, r) => a + r.rows, 0);
console.log("forms with a kind: " + kinds(before) + " → " + kinds(after) + " of " + forms.length +
  " | rows read: " + reads(before) + " → " + reads(after) +
  " | corpus rows " + rowSum(before) + " | distinct forms " + forms.length);
if (problems.length) {
  problems.forEach((p) => console.log("FAIL " + p));
  console.log("INDEX SETS MEASURE FAILED · " + problems.length + " problem(s)");
  process.exit(1);
}
console.log("INDEX SETS MEASURE OK · " + forms.length + " forms, yield reported not promised");
