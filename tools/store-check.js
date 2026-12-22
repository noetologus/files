#!/usr/bin/env node
/* M1 store gate: CRUD, write-ahead, crash recovery, pack round-trip. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];

function stateHash(project) {
  const m = U.Journal.materialize(project);
  return U.Hash.stateHash({ ir: m.ir, interface: m.interface, pins: m.pins });
}

(async () => {
  const store = U.ProjectStore.create();
  const project = await store.createProject({ title: "Store gate" });
  checks.push(H.check("create", project.schema === "u3ve.project/1.0" && project.journal.length === 0));
  checks.push(H.check("list", (await store.listProjects()).length === 1));

  const layer = await store.appendOp(project.id, { op: "layer", action: "create", layerId: "L1", layer: "L1",
    payload: { title: "Spec", kind: "equations", status: "active" } });
  checks.push(H.check("layer-active", layer.project.branches.main.enabled.L1 === true));

  const add = await store.appendOp(project.id, { op: "add", kind: "component", layer: "L1",
    payload: { id: "Bus1", type: "Bus" } });
  const loaded = await store.getProject(project.id);
  checks.push(H.check("write-ahead", loaded.journal.length === 2 && loaded.journal[1].payload.id === "Bus1"));

  const adapter = U.ProjectStore.memoryAdapter();
  const s2 = U.ProjectStore.create(adapter);
  const fresh = await s2.createProject({ title: "Crash recovery" });
  await s2.appendOp(fresh.id, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" } });
  await s2.appendOp(fresh.id, { op: "add", kind: "component", layer: "L1", payload: { id: "Bus1", type: "Bus" } });
  const recovered = U.ProjectStore.create(adapter);
  const afterCrash = await recovered.getProject(fresh.id);
  checks.push(H.check("crash-recovery", afterCrash && afterCrash.journal.length === 2 && afterCrash.journal[1].payload.id === "Bus1"));

  const pack = await store.exportPack(loaded);
  checks.push(H.check("pack-schema", pack.schema === "u3ve.pack/1.0" && pack.manifest.stateHash === stateHash(loaded)));
  const clean = U.ProjectStore.create();
  const imported = await clean.importPack(pack);
  checks.push(H.check("pack-roundtrip", stateHash(imported.project) === stateHash(loaded), stateHash(imported.project)));
  checks.push(H.check("pack-no-keys", !/sk-[A-Za-z0-9]/.test(JSON.stringify(pack))));

  const again = await clean.importPack(pack);
  checks.push(H.check("duplicate-id-copy", again.project.id !== imported.project.id && /импорт/.test(again.project.title)));

  const polluted = U.ProjectStore.sanitizeImport(JSON.parse('{"__proto__":{"polluted":true},"safe":1}'));
  checks.push(H.check("prototype-pollution", polluted.safe === 1 && ({}).polluted === undefined));

  await store.saveDataset("sha256:demo", { meta: { name: "demo.csv" }, rows: [[0, 1]] });
  checks.push(H.check("dataset-blob", !!(await store.getDataset("sha256:demo"))));

  const scratch = await store.scratch({ module: "mathesis", kind: "text" });
  checks.push(H.check("scratch-project", scratch.schema === "u3ve.project/1.0" && scratch.layers.some((l) => l.status === "draft")));

  await store.deleteProject(project.id);
  checks.push(H.check("delete", (await store.listProjects()).length === 1));

  H.report("store", checks);
})().catch((err) => { console.error(err); process.exitCode = 1; });
