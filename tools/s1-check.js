#!/usr/bin/env node
/* S1 headless acceptance: fork -> text draft -> confirm -> formulas -> CSV ->
   toggle -> reload -> export/import -> identical stateHash, no layer lost. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const AT = "2026-12-22T00:00:00.000Z";
const SNAP = U.NexusPresets.get("microgrid");

function hash(p) {
  const m = U.Journal.materialize(p);
  return U.Hash.stateHash({ ir: m.ir, interface: m.interface, pins: m.pins });
}

(async () => {
  const adapter = U.ProjectStore.memoryAdapter();
  const store = U.ProjectStore.create(adapter);
  let p = await store.createProject({ title: "S1 twin", snapshot: JSON.parse(JSON.stringify(SNAP)) });

  await store.appendOp(p.id, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Text", kind: "text", status: "draft", fidelity: "L1", source: { module: "mathesis", actor: "llm" } }, at: AT });
  p = (await store.getProject(p.id));
  const draftGate = U.Gates.run(p);
  checks.push(H.check("draft-blocks-solve", !draftGate.ok && draftGate.refusals.some((r) => r.code === "DRAFT-LLM")));

  await store.appendOp(p.id, { op: "layer", action: "confirm", layerId: "L1", layer: "L1", payload: { title: "Text" }, source: { module: "workbench", actor: "human" }, at: AT });
  await store.appendOp(p.id, { op: "layer", action: "create", layerId: "L2", layer: "L2", payload: { title: "Formulas", kind: "equations", status: "active", fidelity: "L1" }, at: AT });
  await store.appendOp(p.id, { op: "layer", action: "create", layerId: "L3", layer: "L3", payload: { title: "SCADA", kind: "data", status: "active", fidelity: "L2" }, at: AT });
  await store.appendOp(p.id, { op: "add", kind: "fragment", layer: "L2", payload: { id: "spec-gas", kind: "equation", lhs: "gas_p", rhs: "0.5 * gas_p_max" }, at: AT });
  await store.appendOp(p.id, { op: "refine", target: "eq:spec-gas", layer: "L3", fidelity: "L2", payload: { text: "gas_p = 0.47 * gas_p_max" }, evidence: { datasetHash: "sha256:scada", fitReport: { r2: 0.91 } }, at: AT });
  const datasetHash = "sha256:" + U.Hash.sha256Hex("t,P\n1,4.1\n2,4.0\n3,3.9\n4,4.2\n5,4.0\n6,3.8\n");
  await store.saveDataset(datasetHash, { meta: { name: "scada.csv", columns: ["t", "P"] }, rows: [[1, 4.1], [2, 4.0], [3, 3.9], [4, 4.2], [5, 4.0], [6, 3.8]] });
  await store.appendOp(p.id, { op: "add", kind: "dataset", layer: "L3", payload: { id: "scada", title: "scada.csv", x: [1, 2, 3, 4, 5, 6], series: [{ name: "P", data: [4.1, 4.0, 3.9, 4.2, 4.0, 3.8] }], hash: datasetHash }, at: AT });
  await store.appendOp(p.id, { op: "bind", target: "series:scada", layer: "L3", payload: { datasetHash: datasetHash, column: "P" }, evidence: { datasetHash: datasetHash }, at: AT });

  p = await store.getProject(p.id);
  const before = hash(p);
  checks.push(H.check("layers-three", p.layers.filter((l) => l.id !== "L0").length === 3));
  checks.push(H.check("active-refine", U.Journal.materialize(p).ir.fragments.find((f) => f.id === "spec-gas").rhs === "0.47 * gas_p_max"));

  const off = await store.setLayerEnabled(p.id, "L3", false);
  const offHash = hash(off.project);
  checks.push(H.check("toggle-changes-state", offHash !== before));
  checks.push(H.check("toggle-fallback", U.Journal.materialize(off.project).ir.fragments.find((f) => f.id === "spec-gas").rhs === "0.5 * gas_p_max"));
  await store.setLayerEnabled(p.id, "L3", true);

  const reloadedStore = U.ProjectStore.create(adapter);
  const reloaded = await reloadedStore.getProject(p.id);
  checks.push(H.check("reload-state", hash(reloaded) === before));
  checks.push(H.check("reload-layers", reloaded.layers.length === p.layers.length));

  const pack = await store.exportPack(reloaded);
  checks.push(H.check("pack-has-dataset", !!pack.datasets[datasetHash]));
  const clean = U.ProjectStore.create();
  const imported = await clean.importPack(pack);
  checks.push(H.check("import-state", hash(imported.project) === before, hash(imported.project)));
  checks.push(H.check("import-layers", imported.project.layers.length === p.layers.length));
  checks.push(H.check("import-journal", imported.project.journal.length === p.journal.length));
  checks.push(H.check("import-dataset", !!(await clean.getDataset(datasetHash))));

  H.report("S1", checks);
})().catch((err) => { console.error(err); process.exitCode = 1; });
