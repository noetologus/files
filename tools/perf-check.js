#!/usr/bin/env node
/* v30 performance gate: the TZ §11 budgets on deterministic fixtures. */
"use strict";
const { performance } = require("perf_hooks");
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const AT = "2026-12-22T00:00:00.000Z";

function bigProject() {
  const comps = [];
  for (let i = 0; i < 120; i++) comps.push({ id: "Bus" + i, type: "Bus", params: { slack: i === 0 ? 1 : 0 } });
  const frags = [];
  for (let i = 0; i < 400; i++) frags.push({ id: "f" + i, kind: "equation", lhs: "x" + i, rhs: String(i) });
  const snap = { schema: "u3ve.nexus/1.0", id: "perf", title: "Perf", components: comps, connections: [], fragments: frags, datasets: [] };
  return U.Journal.blank({ title: "Perf", snapshot: snap, at: AT });
}
const p = bigProject();
let t = performance.now();
const m = U.Journal.materialize(p);
const materializeMs = performance.now() - t;
t = performance.now();
const g = U.Gates.run(p);
const gateMs = performance.now() - t;
checks.push(H.check("materialize-budget", materializeMs < 300, materializeMs.toFixed(1) + " ms"));
checks.push(H.check("gates-budget", gateMs < 300, gateMs.toFixed(1) + " ms"));
checks.push(H.check("gates-shape", !!g.structure && g.stateHash.startsWith("sha256:")));

/* 1000 journal operations, replayed directly. */
const ops = [];
for (let i = 1; i <= 1000; i++) ops.push({ seq: i, id: "op-" + i, branch: "main", layer: "L1", op: "set", target: "comp:Bus0.param:slack", value: 0, at: AT });
const replay = U.Journal.blank({ title: "Replay", snapshot: U.NexusPresets.get("microgrid"), at: AT });
replay.journal = ops;
t = performance.now();
const rm = U.Journal.materialize(replay);
const replayMs = performance.now() - t;
checks.push(H.check("replay-budget", replayMs < 1000, replayMs.toFixed(1) + " ms"));
checks.push(H.check("replay-shape", !!rm.ir && rm.diagnostics.length >= 0));

/* 500-node X-RAY: 250 equations and 250 symbols. */
const sys = { symbols: {}, equations: [] };
for (let i = 0; i < 250; i++) {
  sys.symbols["x" + i] = { id: "x" + i, role: "algebraic", unit: "1" };
  sys.equations.push({ id: "e" + i, lhs: "x" + i, rhs: "1", vars: ["x" + i] });
}
const st = U.NexusStructure.analyze(sys);
t = performance.now();
const x = U.Xray.layout(sys, st, { seed: "perf" });
const xrayMs = performance.now() - t;
checks.push(H.check("xray-budget", xrayMs < 100, xrayMs.toFixed(1) + " ms"));
checks.push(H.check("xray-500", x.nodes.length >= 500, String(x.nodes.length)));

H.report("perf", checks);
