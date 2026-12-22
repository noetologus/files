#!/usr/bin/env node
/* M1 determinism gate: same operations, same hashes on two stores. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const AT = "2026-12-22T00:00:00.000Z";
const SNAP = U.NexusPresets.get("microgrid");

async function build(store, name) {
  const p = await store.createProject({ title: name, snapshot: JSON.parse(JSON.stringify(SNAP)) });
  await store.appendOp(p.id, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" }, at: AT });
  await store.appendOp(p.id, { op: "add", kind: "fragment", layer: "L1", payload: { id: "gas-balance", kind: "equation", lhs: "gas_p", rhs: "gas_p_max" }, at: AT });
  const c = await store.commit(p.id, "tip", { at: AT });
  return c.project;
}

(async () => {
  const a = await build(U.ProjectStore.create(), "A");
  const b = await build(U.ProjectStore.create(), "B");
  const ma = U.Journal.materialize(a), mb = U.Journal.materialize(b);
  checks.push(H.check("stateHash", U.Hash.stateHash({ ir: ma.ir, interface: ma.interface, pins: ma.pins }) === U.Hash.stateHash({ ir: mb.ir, interface: mb.interface, pins: mb.pins })));
  checks.push(H.check("journalHash", U.Hash.journalHash(a.journal) === U.Hash.journalHash(b.journal)));
  checks.push(H.check("commitId", a.commits[0].id === b.commits[0].id, a.commits[0].id));
  checks.push(H.check("resultHash", U.Hash.resultHash({ status: "ok", objective: 0.1 + 0.2, values: { x: 1 / 3 } }) === U.Hash.resultHash({ status: "ok", objective: 0.3, values: { x: 0.3333333333333333 } })));
  checks.push(H.check("number-rounding", U.Hash.canonical(0.1 + 0.2) === U.Hash.canonical(0.3)));

  const pack = await U.ProjectStore.create().exportPack(a);
  const imported = await U.ProjectStore.create().importPack(pack);
  const mi = U.Journal.materialize(imported.project);
  checks.push(H.check("pack-hash", U.Hash.stateHash({ ir: mi.ir, interface: mi.interface, pins: mi.pins }) === U.Hash.stateHash({ ir: ma.ir, interface: ma.interface, pins: ma.pins })));

  const cert = U.Report.certificate(a, U.Gates.run(a), { at: AT });
  const cert2 = U.Report.certificate(b, U.Gates.run(b), { at: AT });
  checks.push(H.check("certificate", cert.stateHash === cert2.stateHash && cert.journalHash === cert2.journalHash));
  checks.push(H.check("certificate-verify", U.Report.verify(cert).ok));

  const c1 = await build(U.ProjectStore.create(), "C1");
  const c2 = await build(U.ProjectStore.create(), "C2");
  const agg1 = U.Aggregate.compile([{ alias: "a", project: c1 }, { alias: "b", project: c2 }], { title: "Agg", at: AT });
  const agg2 = U.Aggregate.compile([{ alias: "a", project: c1 }, { alias: "b", project: c2 }], { title: "Agg", at: AT });
  checks.push(H.check("aggregate-hash", agg1.stateHash === agg2.stateHash, agg1.stateHash));
  const g1 = U.Gates.run(agg1.project), g2 = U.Gates.run(agg2.project);
  const x1 = U.Xray.layout(g1.system, g1.structure, { materialized: g1.materialized });
  const x2 = U.Xray.layout(g2.system, g2.structure, { materialized: g2.materialized });
  checks.push(H.check("xray-deterministic", U.Hash.canonical(x1) === U.Hash.canonical(x2)));

  H.report("determinism", checks);
})().catch((err) => { console.error(err); process.exitCode = 1; });
