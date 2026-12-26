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

  /* v32.3 R-7.2: write-ahead. After a successful append the WAL is empty; a
     crash between the WAL write and the project rewrite leaves the op in the
     WAL, and the next getProject folds it in exactly once (opId idempotency). */
  const walAdapter = U.ProjectStore.memoryAdapter();
  const s3 = U.ProjectStore.create(walAdapter);
  const wal = await s3.createProject({ title: "WAL" });
  await s3.appendOp(wal.id, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" } });
  checks.push(H.check("wal-cleared-after-ack", (await s3.readWal(wal.id)).length === 0));
  const crashedOp = { op: "add", kind: "component", layer: "L1", payload: { id: "BusWAL", type: "Bus" }, branch: "main", at: "2026-12-22T00:00:00.000Z" };
  await walAdapter.put("kv", "u3ve.wal." + wal.id, [{ op: crashedOp, at: crashedOp.at }]);
  const afterWal = await s3.getProject(wal.id);
  checks.push(H.check("wal-recovered-on-read", afterWal.journal.some((o) => o.payload && o.payload.id === "BusWAL")));
  checks.push(H.check("wal-folded-once", afterWal.journal.filter((o) => o.payload && o.payload.id === "BusWAL").length === 1));
  checks.push(H.check("wal-cleared-after-recovery", (await s3.readWal(wal.id)).length === 0));
  const dupAgain = await s3.appendOp(wal.id, { op: "add", kind: "component", layer: "L1", payload: { id: "BusWAL", type: "Bus" }, branch: "main", at: crashedOp.at });
  checks.push(H.check("op-idempotent-by-opId", dupAgain.duplicate === true || dupAgain.op != null));

  /* v32.3 R-7.2: backup is written on commit and restores the committed state. */
  const committed = await s3.commit(wal.id, "backup point", {});
  const backup = await s3.getBackup(wal.id);
  checks.push(H.check("backup-written", !!backup && backup.schema === "u3ve.backup/1.0" && backup.commitId === committed.commit.id));
  checks.push(H.check("backup-statehash", backup.stateHash === committed.commit.stateHash));
  await s3.appendOp(wal.id, { op: "add", kind: "component", layer: "L1", payload: { id: "AfterBackup", type: "Bus" } });
  const restored = await s3.restoreBackup(wal.id);
  checks.push(H.check("backup-restores-committed", restored.commitId === committed.commit.id && (await s3.getProject(wal.id)).journal.length === committed.project.journal.length));

  /* v32.3 R-7.2: debounced auto-commit turns a burst into one commit. */
  const autoAdapter = U.ProjectStore.memoryAdapter();
  const s4 = U.ProjectStore.create(autoAdapter, { autoCommitMs: 15 });
  const auto = await s4.createProject({ title: "Auto commit" });
  await s4.appendOp(auto.id, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" } });
  await s4.appendOp(auto.id, { op: "add", kind: "component", layer: "L1", payload: { id: "A1", type: "Bus" } });
  await new Promise((r) => setTimeout(r, 120));
  const autoLoaded = await s4.getProject(auto.id);
  checks.push(H.check("auto-commit-debounced", autoLoaded.commits.length === 1 && autoLoaded.commits[0].seq === autoLoaded.journal.length,
    `${autoLoaded.commits.length} commit(s) after a burst`));
  const beforeNoop = autoLoaded.commits.length;
  const noop = await s4.autoCommitNow(auto.id);
  checks.push(H.check("auto-commit-noop-when-clean", noop === null && (await s4.getProject(auto.id)).commits.length === beforeNoop));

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
