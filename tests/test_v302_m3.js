/* Workbench v30.2 M3 regression: label spacing, X-RAY selection addresses,
   `[unit]` layer syntax, dynamic layer badges, and a Solver export that
   resolves profiles and closes a battery state in both Solve and Simulate. */
"use strict";
const H = require("../tools/lib/workbench");
const U = H.load();
require("../assets/synth/linalg.js");
require("../assets/synth/ode.js");
require("../assets/solver/solver-handoff.js");
require("../assets/solver/solver-core.js");

const M = U.WorkbenchM2;
const checks = [];
const memory = () => U.ProjectStore.create(U.ProjectStore.memoryAdapter());

async function projectWith(text) {
  const store = memory();
  let p = await store.createProject({ title: "M3 fixture", snapshot: U.NexusPresets.get("microgrid") });
  await store.appendOp(p.id, { op: "layer", action: "create", layerId: "L1", layer: "L1",
    payload: { title: "Spec", kind: "text", status: "active", fidelity: "L1" } });
  const parsed = M.parseFragments(text, "L1", 0);
  for (const f of parsed.fragments) await store.appendOp(p.id, { op: "add", kind: "fragment", layer: "L1", payload: f });
  p = await store.getProject(p.id);
  return { store, project: p, gate: U.Gates.run(p), parsed };
}

(async () => {
  /* WB-M2-04: the layer parser keeps the bracketed unit. */
  const parsed = M.parseFragments("P_test [kW] = 5000\nP_other[MW]= 2", "L2", 0);
  checks.push(H.check("unit-parser", parsed.fragments.length === 2 && parsed.fragments[0].unit === "kW" && parsed.fragments[1].unit === "MW", JSON.stringify(parsed.fragments)));
  checks.push(H.check("unit-parser-rejects", M.parseFragments("P_test [kW] =", "L2").errors.length === 1));

  /* WB-M2-05: badges follow the actual layer id, not the fallback fidelity. */
  checks.push(H.check("layer-badges", ["L0", "L1", "L2", "L3"].every((id) => M.layerBadge(id, { fidelity: "L1" }) === id)));

  const unit = await projectWith("P_test [kW] = 5000");
  checks.push(H.check("unit-layer-symbol", unit.gate.system.symbols.P_test && unit.gate.system.symbols.P_test.unit === "kW"));
  checks.push(H.check("unit-layer-gate", unit.gate.ok, unit.gate.refusals.map((r) => r.code).join(",")));

  const clash = await projectWith("P_test [kW] = 5000\nP_test2 [MW] = 2\nP_link [kW] = P_test2");
  checks.push(H.check("unit-clash-refused", clash.gate.refusals.some((r) => r.code === "UNIT-CONFLICT" || r.code === "UNIT-SCALE-MISMATCH"),
    clash.gate.refusals.map((r) => r.code).join(",")));

  /* WB-M2-02: every X-RAY node has a selectable address; symbols resolve to a
     real component parameter and states to their initial-value parameter. */
  const store = memory();
  const p = await store.createProject({ title: "M3 graph", snapshot: U.NexusPresets.get("microgrid") });
  const g = U.Gates.run(await store.getProject(p.id));
  const layout = U.Xray.layout(g.system, g.structure, { materialized: g.materialized, seed: "m3" });
  const ids = new Set(layout.nodes.map((n) => n.id));
  checks.push(H.check("xray-unique-dom", ids.size === layout.nodes.length, layout.nodes.length + " nodes"));
  checks.push(H.check("xray-targets", layout.nodes.every((n) => !!n.target), layout.nodes.filter((n) => !n.target).map((n) => n.id).join(",")));
  const soc = layout.nodes.find((n) => n.key === "batt_soc");
  checks.push(H.check("xray-state-target", soc && soc.target === "comp:batt.param:soc0", soc && soc.target));
  const eq = layout.nodes.find((n) => n.kind === "eq");
  checks.push(H.check("xray-eq-target", eq && eq.target === "eq:" + eq.key, eq && eq.target));
  const pos = U.Xray.positions(layout);
  const columns = {};
  layout.nodes.forEach((n) => (columns[n.column] = columns[n.column] || []).push(pos[n.id].y));
  const spaced = Object.keys(columns).every((c) => {
    const ys = columns[c].slice().sort((a, b) => a - b);
    return ys.every((y, i) => i === 0 || y - ys[i - 1] >= 18 - 1e-9);
  });
  checks.push(H.check("xray-label-spacing", spaced, JSON.stringify(columns)));

  /* WB-M2-01: the Workbench bank resolves profiles and closes the SOC state. */
  const sbank = M.bankFromGate(g);
  checks.push(H.check("auto-mode", sbank.meta.mode === "simulate", sbank.meta.mode));
  checks.push(H.check("interp-resolved", !sbank.equations.some((e) => /interp\s*\(/.test(e.rhs)), sbank.equations.filter((e) => /interp\s*\(/.test(e.rhs)).map((e) => e.id).join(",")));
  checks.push(H.check("wind-fallback", sbank.equations.some((e) => e.lhs === "wind_p" && /wind_cf/.test(e.rhs))));
  checks.push(H.check("solar-fallback", sbank.equations.some((e) => e.lhs === "solar_p" && /solar_cf/.test(e.rhs))));
  checks.push(H.check("ode-lhs", sbank.equations.some((e) => e.lhs === "dbatt_soc/dt") && !sbank.equations.some((e) => e.lhs === "batt_soc")));

  const simulateText = U.SolverHandoff.fromBank(sbank);
  checks.push(H.check("ode-time", /t in \[0, 12\]/.test(simulateText) && /@dt 1/.test(simulateText)));
  checks.push(H.check("ode-initial", /batt_soc\(0\) = 0\.5/.test(simulateText)));
  const simProblem = U.SolverCore.parseProblem(simulateText, { mode: "simulate" });
  checks.push(H.check("ode-parse", simProblem.ode && simProblem.ode.derivatives.batt_soc && simProblem.ode.initial.batt_soc === 0.5, JSON.stringify(simProblem.diagnostics)));
  const sim = U.SolverCore.run(simProblem, { mode: "simulate" });
  checks.push(H.check("ode-verified", sim.certificate && sim.certificate.verdict === "verified", sim.status + " · " + (sim.certificate && sim.certificate.verdict)));

  const qbank = M.bankFromGate(g, { mode: "solve" });
  checks.push(H.check("solve-closure", qbank.equations.some((e) => e.lhs === "batt_soc" && /batt_soc0 \+ batt_d_soc \* dt/.test(e.rhs))));
  const solveText = U.SolverHandoff.fromBank(qbank);
  const solveProblem = U.SolverCore.parseProblem(solveText, { mode: "solve" });
  const solved = U.SolverCore.run(solveProblem, { mode: "solve" });
  checks.push(H.check("solve-verified", solved.certificate && solved.certificate.verdict === "verified", solved.status + " · " + (solved.certificate && solved.certificate.verdict)));
  checks.push(H.check("solve-constraints", solved.certificate && solved.certificate.constraints.violated === 0, JSON.stringify(solved.certificate && solved.certificate.constraints)));

  H.report("M3", checks);
})().catch((err) => { console.error(err); process.exitCode = 1; });
