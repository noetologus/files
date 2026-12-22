#!/usr/bin/env node
/* v30 reactive gate: only blocks touched by a value change are recomputed. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const AT = "2026-12-22T00:00:00.000Z";

function project(value) {
  let p = U.Journal.blank({ title: "Reactive", snapshot: U.NexusPresets.get("microgrid"), at: AT });
  p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" }, at: AT }).project;
  p = U.Journal.append(p, { op: "set", target: "comp:gas.param:eta", layer: "L1", value: value, at: AT }).project;
  return p;
}
const a = U.Gates.run(project(0.5));
const b = U.Gates.run(project(0.6));
const same = U.Reactive.plan(a.system, a.system, a.structure, a.structure);
const plan = U.Reactive.plan(a.system, b.system, a.structure, b.structure);
checks.push(H.check("no-change-reuses-all", same.recompute.length === 0 && same.reuse.length === same.blocks.length, JSON.stringify(same.recompute)));
checks.push(H.check("value-change-detected", plan.diff.changedSymbols.some((s) => /gas_eta/.test(s)), JSON.stringify(plan.diff.changedSymbols)));
checks.push(H.check("affected-blocks", plan.recompute.length > 0 && plan.recompute.length < plan.blocks.length, JSON.stringify(plan.recompute)));
checks.push(H.check("topology-stable", plan.topologyChanged === false));
checks.push(H.check("block-hash-stable", U.Reactive.blockHash(plan.blocks[0], a.system) === U.Reactive.blockHash(plan.blocks[0], a.system)));
const c = U.Gates.run(project(0.7));
checks.push(H.check("block-hash-changes", Object.keys(plan.hashes).some((k) => plan.hashes[k] !== U.Reactive.blockHash(plan.blocks.find((x) => x.id === k), c.system))));
checks.push(H.check("order-preserved", plan.recompute.join(",") === plan.blocks.map((b) => b.id).filter((id) => plan.recompute.indexOf(id) >= 0).join(",")));

H.report("reactive", checks);
