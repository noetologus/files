#!/usr/bin/env node
/* M1 export gate: a pack carries pinned children and opens in a clean store. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const AT = "2026-12-22T00:00:00.000Z";

(async () => {
  const store = U.ProjectStore.create();
  const child = await store.createProject({ title: "Wind child", snapshot: U.NexusPresets.get("microgrid") });
  await store.appendOp(child.id, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" }, at: AT });
  await store.appendOp(child.id, { op: "add", kind: "component", layer: "L1", payload: { id: "Wind9", type: "Wind" }, at: AT });
  const committed = await store.commit(child.id, "pinned", { at: AT });
  const pin = committed.commit;
  await store.appendOp(child.id, { op: "add", kind: "component", layer: "L1", payload: { id: "Wind10", type: "Wind" }, at: AT });

  const parent = await store.createProject({ title: "Aggregate parent", snapshot: U.NexusIR.empty({ title: "parent" }) });
  await store.appendOp(parent.id, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Aggregate", kind: "nexus", status: "active" }, at: AT });
  const pinned = await store.appendOp(parent.id, { op: "pin", alias: "wind", projectId: child.id, branch: "main", commit: pin.id, stateHash: pin.stateHash, layer: "L1", at: AT });
  checks.push(H.check("pin-recorded", pinned.project.pins.wind && pinned.project.pins.wind.commit === pin.id));

  const pack = await store.exportPack(pinned.project);
  checks.push(H.check("pack-has-child", !!pack.children.wind));
  const childDoc = pack.children.wind.project;
  checks.push(H.check("child-truncated", childDoc.journal.every((op) => op.seq <= pin.seq) && !childDoc.journal.some((op) => op.payload && op.payload.id === "Wind10")));
  checks.push(H.check("pack-manifest", /^sha256:[0-9a-f]{64}$/.test(pack.manifest.stateHash)));
  checks.push(H.check("pack-journal-hash", pack.manifest.journalHash === U.Hash.journalHash(pinned.project.journal)));
  checks.push(H.check("pack-no-key", !/sk-/.test(JSON.stringify(pack))));

  const clean = U.ProjectStore.create();
  const imported = await clean.importPack(pack);
  checks.push(H.check("child-imported", !!(await clean.getProject(child.id))));
  const tampered = JSON.parse(JSON.stringify(pack)); tampered.manifest.stateHash = "sha256:" + "0".repeat(64);
  let rejected = false; try { await U.ProjectStore.create().importPack(tampered); } catch (e) { rejected = /IMPORT-INVALID/.test(e.message); }
  checks.push(H.check("manifest-tamper-rejected", rejected));
  const reopened = await clean.getProject(imported.project.id);
  checks.push(H.check("parent-pin-intact", reopened.pins.wind.commit === pin.id));
  const cm = U.Journal.materialize(childDoc);
  checks.push(H.check("child-statehash", U.Hash.stateHash({ ir: cm.ir, interface: cm.interface, pins: cm.pins }) === pin.stateHash));

  const missingParent = await clean.createProject({ title: "Missing child", snapshot: U.NexusIR.empty({ title: "x" }) });
  const missing = await clean.appendOp(missingParent.id, { op: "pin", alias: "gone", projectId: "prj-nope", branch: "main", commit: "c-nope", layer: "L1", at: AT });
  const mp = await clean.exportPack(missing.project);
  checks.push(H.check("missing-child-external", mp.external.some((x) => x.alias === "gone" && x.missing)));
  const copy = await clean.importPack(pack);
  checks.push(H.check("duplicate-copy", copy.project.id !== imported.project.id && /импорт/.test(copy.project.title)));

  H.report("export", checks);
})().catch((err) => { console.error(err); process.exitCode = 1; });
