#!/usr/bin/env node
/* M1 journal gate: deterministic replay, branch isolation, cherry-pick, squash. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const AT = "2026-12-22T00:00:00.000Z";

function hash(p) {
  const m = U.Journal.materialize(p);
  return U.Hash.stateHash({ ir: m.ir, interface: m.interface, pins: m.pins });
}
const SNAP = U.NexusPresets.get("microgrid");
function base() {
  let p = U.Journal.blank({ title: "Journal gate", snapshot: JSON.parse(JSON.stringify(SNAP)), at: AT });
  p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" }, at: AT }).project;
  p = U.Journal.append(p, { op: "add", kind: "component", layer: "L1", payload: { id: "Bus9", type: "Bus" }, at: AT }).project;
  return p;
}

let p = base();
const h1 = hash(p);
const h2 = hash(base());
checks.push(H.check("deterministic-replay", h1 === h2, h1));

const op = { op: "add", kind: "component", layer: "L1", payload: { id: "Bus8", type: "Bus" } };
const r1 = U.Journal.append(p, op, { at: AT });
const r2 = U.Journal.append(r1.project, op, { at: AT });
checks.push(H.check("op-idempotent", r2.duplicate === true && r2.project.journal.length === r1.project.journal.length));

const baseSeq = p.journal.length;
const br = U.Journal.createBranch(p, "bess", "main", baseSeq, { at: AT });
let b = br.project;
b = U.Journal.append(b, { op: "add", kind: "component", layer: "L1", payload: { id: "Bess9", type: "Battery" }, at: AT }).project;
const bm = U.Journal.materialize(b, "bess");
const mm = U.Journal.materialize(b, "main");
checks.push(H.check("branch-isolation", bm.ir.components.some((c) => c.id === "Bess9") && !mm.ir.components.some((c) => c.id === "Bess9")));

let main = U.Journal.append(p, { op: "add", kind: "component", layer: "L1", payload: { id: "Main9", type: "Wind" }, at: AT }).project;
const bm2 = U.Journal.materialize(main, "bess");
checks.push(H.check("branch-base-freeze", !bm2.ir.components.some((c) => c.id === "Main9")));

const cp = U.Journal.cherryPickLayer(main, "main", "L1", "L1-copy", { toBranch: "main", at: AT });
checks.push(H.check("cherry-pick-layer", cp.project.layers.some((l) => l.id === "L1-copy") && cp.project.journal.some((o) => o.layer === "L1-copy")));

const committed = U.Journal.commit(main, "tip", { at: AT });
const sq = U.Journal.squash(committed.project, { at: AT });
checks.push(H.check("squash-statehash", sq.stateHash === hash(committed.project), `${sq.stateHash} vs ${hash(committed.project)}`));

const vok = U.Journal.verify(committed.project);
checks.push(H.check("verify-chain", vok.ok && vok.commits === 1));
const tampered = JSON.parse(JSON.stringify(committed.project));
tampered.commits[0].stateHash = "sha256:" + "0".repeat(64);
const vbad = U.Journal.verify(tampered);
checks.push(H.check("verify-tamper", !vbad.ok && vbad.problems.some((x) => x.code === "PIN-STATE-MISMATCH")));

const co = U.Journal.checkout(committed.project, "main", committed.commit.id);
checks.push(H.check("history-readonly", co.project.head.mode === "history" && co.project.head.commit === committed.commit.id));

const d = U.Journal.diff(committed.project, b);
checks.push(H.check("diff-rows", d.some((x) => x.address === "comp:Main9") && d.some((x) => x.address === "comp:Bess9")));

const disabled = U.Journal.setLayerEnabled(committed.project, "main", "L1", false);
checks.push(H.check("toggle-restores-snapshot", U.Journal.materialize(disabled.project, "main").ir.components.length < U.Journal.materialize(committed.project, "main").ir.components.length));

let setp = U.Journal.append(p, { op: "set", target: "comp:gas.param:eta", layer: "L1", value: 0.61, at: AT }).project;
checks.push(H.check("set-param", U.Journal.materialize(setp).ir.components.find((c) => c.id === "gas").params.eta === 0.61));
let rem = U.Journal.append(setp, { op: "remove", target: "comp:gas.param:eta", layer: "L1", at: AT }).project;
checks.push(H.check("remove-param", U.Journal.materialize(rem).ir.components.find((c) => c.id === "gas").params.eta === 0.55));
const missingBind = U.Journal.append(p, { op: "bind", target: "comp:wind", layer: "L1", payload: { datasetHash: "sha256:" + "0".repeat(64) }, at: AT });
checks.push(H.check("bind-needs-dataset", missingBind.op === null && missingBind.diagnostics.some((d) => d.code === "DATASET-NOT-FOUND")));
const conflict = U.Journal.append(p, { op: "add", kind: "component", layer: "L1", payload: { id: "Bus7", type: "Bus" }, at: AT }, { expectedRev: 999 });
checks.push(H.check("rev-conflict", conflict.op === null && conflict.diagnostics.some((d) => d.code === "REV-CONFLICT")));
const historyAppend = U.Journal.append(co.project, { op: "add", kind: "component", layer: "L1", payload: { id: "Bus6", type: "Bus" }, at: AT });
checks.push(H.check("history-append-blocked", historyAppend.op === null && historyAppend.diagnostics.some((d) => d.code === "TARGET-NOT-FOUND")));
const pFrag = U.Journal.append(p, { op: "add", kind: "fragment", layer: "L1", payload: { id: "gas-balance", kind: "equation", lhs: "gas_p", rhs: "gas_p_max" }, at: AT }).project;
const setEq = U.Journal.append(pFrag, { op: "set", target: "eq:gas-balance", layer: "L1", value: "gs_f=gas_f", at: AT }).project;
checks.push(H.check("set-equation", U.Journal.materialize(setEq).ir.fragments.find((f) => f.id === "gas-balance").rhs === "gas_f"));
checks.push(H.check("diff-sorted", d.every((row, i) => i === 0 || d[i - 1].address <= row.address)));

H.report("journal", checks);
