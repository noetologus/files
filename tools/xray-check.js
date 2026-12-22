#!/usr/bin/env node
/* v30 X-RAY gate: counts agree with structure.js, layout is deterministic. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const AT = "2026-12-22T00:00:00.000Z";

function project() {
  let p = U.Journal.blank({ title: "Xray", snapshot: U.NexusPresets.get("microgrid"), at: AT });
  p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" }, at: AT }).project;
  p = U.Journal.append(p, { op: "add", kind: "fragment", layer: "L1", payload: { id: "balance", kind: "equation", lhs: "gas_p", rhs: "gas_p_max" }, at: AT }).project;
  return p;
}
const p = project();
const gate = U.Gates.run(p);
const a = U.Xray.layout(gate.system, gate.structure, { materialized: gate.materialized });
const b = U.Xray.layout(gate.system, gate.structure, { materialized: gate.materialized });
checks.push(H.check("equation-count", a.counts.equations === gate.structure.equations));
checks.push(H.check("symbol-count", a.counts.symbols === Object.keys(gate.system.symbols).length));
checks.push(H.check("block-count", a.counts.blocks === gate.structure.blocks.length));
checks.push(H.check("over-count", a.counts.over === gate.structure.unmatchedEquations.length));
checks.push(H.check("under-count", a.counts.under === gate.structure.unmatchedVariables.length));
checks.push(H.check("deterministic", U.Hash.canonical(a) === U.Hash.canonical(b)));
checks.push(H.check("seed-statehash", a.seed === gate.stateHash));
checks.push(H.check("nodes-bipartite", a.nodes.some((n) => n.kind === "eq") && a.nodes.some((n) => n.kind === "sym")));
checks.push(H.check("edges-resolve", a.edges.every((e) => a.nodes.some((n) => n.id === e[0]) && a.nodes.some((n) => n.id === e[1]))));
const filtered = U.Xray.filter(a, "L1");
checks.push(H.check("layer-filter", filtered.nodes.every((n) => n.layer === "L1")));
const diff = U.Xray.layout(gate.system, gate.structure, { materialized: gate.materialized, diff: [{ address: "eq:balance", kind: "changed" }] });
checks.push(H.check("diff-overlay", diff.nodes.some((n) => n.change === "changed")));
checks.push(H.check("columns", a.columns >= 1 && a.rows >= 1));

H.report("xray", checks);
