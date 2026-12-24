#!/usr/bin/env node
/* Workbench v30.2 M2 contract: text layers become fragments, component
   templates stay square, VPP children and objectives are dynamic, Atlas forks
   are named uniquely, and the Solver bank carries the compiled system. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const M = U.WorkbenchM2;

(async () => {
  const parsed = M.parseFragments("P_gtu = 12.0\ncost_gtu = 42 * P_gtu + 180", "L2", 0);
  checks.push(H.check("text-parser", parsed.fragments.length === 2 && parsed.fragments[0].lhs === "P_gtu"));
  checks.push(H.check("text-parser-rejects", M.parseFragments("not an equation", "L2").errors.length === 1));
  checks.push(H.check("next-layer", M.nextLayerId({ layers: [{ id: "L0" }, { id: "L4" }] }) === "L5"));
  checks.push(H.check("unique-title", M.uniqueTitle([{ title: "Microgrid 2026-12-23" }], "Microgrid 2026-12-23") === "Microgrid 2026-12-23 #2"));

  const atlas = M.atlasNodes();
  checks.push(H.check("atlas-nodes", atlas.length > 5 && atlas.some((n) => n.id === "nl-rotterdam-grid")));
  checks.push(H.check("atlas-snapshot", !!M.atlasSnapshot({ defaultModelId: "sim-energy-storage" })));

  const adapter = U.ProjectStore.memoryAdapter();
  const store = U.ProjectStore.create(adapter);
  let p = await store.createProject({ title: "M2 fixture", snapshot: U.NexusPresets.get("microgrid") });
  await store.appendOp(p.id, { op: "layer", action: "create", layerId: "L2", layer: "L2",
    payload: { title: "GTU 12 MW Firm Layer", kind: "text", status: "active", fidelity: "L2" } });
  for (const f of parsed.fragments) await store.appendOp(p.id, { op: "add", kind: "fragment", layer: "L2", payload: f });
  p = await store.getProject(p.id);
  const mat = U.Journal.materialize(p);
  checks.push(H.check("layer-fragments-materialize", mat.ir.fragments.some((f) => f.lhs === "P_gtu")));
  checks.push(H.check("layer-badge", p.layers.find((l) => l.id === "L2").fidelity === "L2"));

  const template = M.componentTemplate("Battery", p.prototype.snapshot, "Battery-1");
  checks.push(H.check("component-template-connects", template.ops.length === 1 && template.ops[0].payload.to.component === "bus"));
  let bp = p;
  await store.appendOp(bp.id, { op: "add", kind: "component", layer: "L2", payload: { id: "Battery-1", type: "Battery" } });
  for (const op of template.ops) await store.appendOp(bp.id, Object.assign({ layer: "L2" }, op));
  bp = await store.getProject(bp.id);
  const bg = U.Gates.run(bp);
  checks.push(H.check("component-square", !!bg.structure && bg.structure.square, bg.refusals.map((r) => r.code).join(",")));

  const children = [];
  for (let i = 1; i <= 4; i++) {
    const c = await store.createProject({ title: "Child " + i, snapshot: U.NexusPresets.get("microgrid") });
    children.push({ alias: "p" + i, project: c, branch: "main", commit: null });
  }
  const probe = U.Aggregate.compile(children, { title: "VPP", problem: false });
  const objective = M.aggregateObjective(probe.ir, "min_total_cost", "");
  checks.push(H.check("aggregate-objective", objective.expression !== "0" && /p1__/.test(objective.expression), objective.expression));
  const agg = U.Aggregate.compile(children, { title: "VPP", objective: objective.expression, objectiveLabel: objective.label });
  const objectiveFragment = agg.ir.fragments.find((f) => f.id === "aggregate_objective");
  checks.push(H.check("aggregate-four-children", agg.ok && Object.keys(agg.pins).length === 4));
  checks.push(H.check("aggregate-no-placeholder", objectiveFragment && objectiveFragment.rhs !== "0"));
  checks.push(H.check("aggregate-cap", U.Aggregate.MAX_CHILDREN === 8, "cap " + U.Aggregate.MAX_CHILDREN));

  const under = await store.createProject({ title: "Under fixture", snapshot: U.NexusPresets.get("microgrid") });
  await store.appendOp(under.id, { op: "add", kind: "component", layer: "L2", payload: { id: "Interconnector-1", type: "Interconnector" } });
  for (const op of M.componentTemplate("Interconnector", under.prototype.snapshot, "Interconnector-1").ops) {
    await store.appendOp(under.id, Object.assign({ layer: "L2" }, op));
  }
  const ug = U.Gates.run(await store.getProject(under.id));
  const missing = Object.keys(ug.system.symbols).find((k) => /Interconnector_1_p$/.test(k));
  await store.appendOp(under.id, { op: "add", kind: "fragment", layer: "L2",
    payload: { id: "decl-p-test", kind: "parameter", lhs: "decl_test_p", rhs: "1", unit: "MW" } });
  await store.appendOp(under.id, { op: "add", kind: "fragment", layer: "L2",
    payload: { id: "decl-e-test", kind: "definition", lhs: missing, rhs: "decl_test_p", unit: "MW" } });
  const dg = U.Gates.run(await store.getProject(under.id));
  checks.push(H.check("declare-parameter-closes", !!dg.structure && dg.structure.square, dg.refusals.map((r) => r.code).join(",")));

  const bank = M.bankFromGate(bg);
  checks.push(H.check("solver-bank", bank && bank.symbols && bank.equations.length > 0 && bank.constraints.length > 0));

  if (U.FirmNodes) {
    U.FirmNodes.upsert(bp); U.FirmNodes.rename(bp.id, "Renamed node");
    checks.push(H.check("firm-nodes-sync", U.FirmNodes.list().some((n) => n.id === bp.id && n.title === "Renamed node")));
    U.FirmNodes.remove(bp.id);
    checks.push(H.check("firm-nodes-remove", !U.FirmNodes.list().some((n) => n.id === bp.id)));
  } else checks.push(H.check("firm-nodes-module", false));

  H.report("M2", checks);
})().catch((err) => { console.error(err); process.exitCode = 1; });
