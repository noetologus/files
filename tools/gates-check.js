#!/usr/bin/env node
/* M1 gate contract: every refusal is actionable; draft never solves. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const AT = "2026-12-22T00:00:00.000Z";

function base(opts) {
  let p = U.Journal.blank({ title: "Gates", snapshot: U.NexusPresets.get("microgrid"), at: AT });
  p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L1", layer: "L1",
    payload: { title: "Spec", kind: "equations", status: (opts && opts.draft) ? "draft" : "active" }, at: AT }).project;
  return p;
}

const p = base();
const g = U.Gates.run(p);
checks.push(H.check("baseline-ok", g.ok && g.route.id === "dae", JSON.stringify(g.route)));
checks.push(H.check("hash-present", /^sha256:[0-9a-f]{64}$/.test(g.stateHash)));
checks.push(H.check("refusal-shape", g.refusals.every((r) => r.code && r.why && r.unlock)));

const draftProject = base({ draft: true });
draftProject.branches.main.enabled.L1 = true;
const draft = U.Gates.run(draftProject);
checks.push(H.check("draft-blocks", !draft.ok && draft.refusals.some((r) => r.code === "DRAFT-LLM" && r.unlock)));

let under = U.Journal.blank({ title: "under", snapshot: U.NexusIR.empty({ title: "empty" }), at: AT });
under = U.Journal.append(under, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" }, at: AT }).project;
under = U.Journal.append(under, { op: "add", kind: "component", layer: "L1", payload: { id: "Bus1", type: "Bus" }, at: AT }).project;
const ug = U.Gates.run(under);
checks.push(H.check("under-refusal", !ug.ok && ug.refusals.some((r) => /^STRUCT-UNDER$/.test(r.code))));

const dup = U.Journal.append(p, { op: "add", kind: "component", layer: "L1", payload: { id: "bus", type: "Bus" }, at: AT });
checks.push(H.check("duplicate-refused", !dup.op && dup.diagnostics.some((d) => d.code === "SYMBOL-CONFLICT" && d.unlock)));

const noTarget = U.Journal.append(p, { op: "set", target: "comp:missing.param:x", layer: "L1", payload: { value: 1 }, at: AT });
// v32.1 moved the same error earlier: the journal now refuses an op that names an
// object which does not exist, instead of appending it and letting the gates notice.
checks.push(H.check("target-not-found", !noTarget.op && noTarget.diagnostics.some((d) => d.code === "TARGET-NOT-FOUND" && d.unlock)));

const badRefine = U.Journal.append(p, { op: "refine", target: "eq:none", layer: "L1", fidelity: "L2", payload: { text: "x = 1" }, at: AT });
checks.push(H.check("evidence-block", !badRefine.op && badRefine.diagnostics.some((d) => d.code === "FIT-QUALITY")));

const one = U.Gates.run(p), two = U.Gates.run(p);
checks.push(H.check("deterministic-gates", one.stateHash === two.stateHash && U.Hash.canonical(one.refusals) === U.Hash.canonical(two.refusals)));

/* Problem routing: an underdetermined model with an objective and a declaration
   is an optimization problem, not a refusal. */
let opt = U.Journal.blank({ title: "opt", snapshot: U.NexusIR.empty({ title: "opt" }), at: AT });
opt = U.Journal.append(opt, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Opt", kind: "equations", status: "active" }, at: AT }).project;
opt = U.Journal.append(opt, { op: "add", kind: "component", layer: "L1", payload: { id: "Bus1", type: "Bus" }, at: AT }).project;
opt = U.Journal.append(opt, { op: "add", kind: "fragment", layer: "L1", payload: { id: "obj", kind: "objective", lhs: "obj", rhs: "0" }, at: AT }).project;
opt = U.Journal.append(opt, { op: "add", kind: "fragment", layer: "L1", payload: { id: "decl", kind: "declaration", lhs: "decl", rhs: "0", provenance: { indexSets: { i: 2 }, integer: true } }, at: AT }).project;
const og = U.Gates.run(opt);
checks.push(H.check("problem-route", og.route.id === "milp", JSON.stringify(og.route)));
checks.push(H.check("problem-ok", og.ok));

let cap = U.Journal.blank({ title: "cap", snapshot: U.NexusIR.empty({ title: "cap" }), at: AT });
cap = U.Journal.append(cap, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Cap", kind: "equations", status: "active" }, at: AT }).project;
cap = U.Journal.append(cap, { op: "add", kind: "fragment", layer: "L1", payload: { id: "f", kind: "equation", lhs: "x", rhs: "1", provenance: { indexSets: { i: 100 } } }, at: AT }).project;
const cg = U.Gates.run(cap);
checks.push(H.check("index-cap", cg.refusals.some((r) => r.code === "INDEX-SET-CAP")));

H.report("gates", checks);
