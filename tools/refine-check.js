#!/usr/bin/env node
/* M1/M2 refine gate: active definition, fallback, evidence, fidelity map. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const AT = "2026-12-22T00:00:00.000Z";

const SNAP = U.NexusPresets.get("microgrid");
SNAP.fragments.push({ id: "gas-balance", kind: "equation", lhs: "gas_p", rhs: "gas_p_max" });
let p = U.Journal.blank({ title: "Refine gate", snapshot: U.NexusIR.normalize(SNAP), at: AT });
p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active", fidelity: "L1" }, at: AT }).project;
p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L2", layer: "L2", payload: { title: "Cal", kind: "data", status: "active", fidelity: "L2" }, at: AT }).project;

const l1 = U.Journal.append(p, { op: "refine", target: "eq:gas-balance", layer: "L1", fidelity: "L1",
  payload: { text: "gas_p = 0.8 * gas_p_max" }, evidence: { kind: "passport", fileHash: "sha256:doc" }, at: AT });
p = l1.project;
const l2 = U.Journal.append(p, { op: "refine", target: "eq:gas-balance", layer: "L2", fidelity: "L2",
  payload: { text: "gas_p = 0.73 * gas_p_max" }, evidence: { datasetHash: "sha256:scada", fitReport: { r2: 0.94 } }, at: AT });
p = l2.project;

let m = U.Journal.materialize(p);
checks.push(H.check("active-last", m.ir.fragments.find((f) => f.id === "gas-balance").rhs === "0.73 * gas_p_max"));
checks.push(H.check("stack-order", U.Refine.chain(m, "eq:gas-balance").map((x) => x.fidelity).join(",") === "L1,L2"));
checks.push(H.check("fidelity-map", U.Refine.fidelityMap(m)["eq:gas-balance"] === "L2"));

let off = U.Journal.setLayerEnabled(p, "main", "L2", false).project;
m = U.Journal.materialize(off);
checks.push(H.check("fallback-L1", m.ir.fragments.find((f) => f.id === "gas-balance").rhs === "0.8 * gas_p_max"));
off = U.Journal.setLayerEnabled(off, "main", "L1", false).project;
m = U.Journal.materialize(off);
checks.push(H.check("fallback-snapshot", m.ir.fragments.find((f) => f.id === "gas-balance").rhs === "gas_p_max"));

const bad = U.Journal.append(p, { op: "refine", target: "eq:gas-balance", layer: "L2", fidelity: "L2",
  payload: { text: "gas_p = 1" }, at: AT });
checks.push(H.check("evidence-required", !bad.op && bad.diagnostics.some((d) => d.code === "FIT-QUALITY")));

checks.push(H.check("badge", U.Refine.badge("L2") === "CAL" && U.Refine.badge("L1") === "SPEC"));

H.report("refine", checks);
