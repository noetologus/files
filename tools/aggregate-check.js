#!/usr/bin/env node
/* v30 aggregation gate: namespacing, pins, time grid, problem routing. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const AT = "2026-12-22T00:00:00.000Z";

function child(id, opts) {
  opts = opts || {};
  let p = U.Journal.blank({ id: id, title: id, snapshot: JSON.parse(JSON.stringify(opts.snapshot || U.NexusPresets.get("microgrid"))), settings: opts.settings, at: AT });
  p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" }, at: AT }).project;
  return p;
}
const a = child("prj-a"), b = child("prj-b");
const compiled = U.Aggregate.compile([{ alias: "wind", project: a }, { alias: "solar", project: b }], { title: "VPP", at: AT });
checks.push(H.check("compile-ok", compiled.ok && compiled.diagnostics.length === 0, JSON.stringify(compiled.diagnostics)));
checks.push(H.check("namespace-components", compiled.ir.components.every((c) => c.id.startsWith("wind__") || c.id.startsWith("solar__") || c.id === "aggregate_bus")));
checks.push(H.check("namespace-fragments", compiled.ir.fragments.filter((f) => f.kind !== "objective" && f.kind !== "declaration").every((f) => /^(wind|solar)__/.test(f.id))));
checks.push(H.check("pins-recorded", compiled.pins.wind && compiled.pins.solar && /^sha256:/.test(compiled.pins.wind.stateHash)));
checks.push(H.check("interface-mapped", compiled.interface.some((p) => p.id === "if-p" && p.mapsTo === "comp:aggregate_bus.bus")));
const gate = U.Gates.run(compiled.project);
checks.push(H.check("problem-route", gate.route.id === "milp", JSON.stringify(gate.route)));
checks.push(H.check("problem-objective", !!U.Aggregate.problem(compiled.ir).objective));
checks.push(H.check("sign-audit", U.Aggregate.signAudit(gate.system).length >= 1));

const again = U.Aggregate.compile([{ alias: "wind", project: child("prj-a") }, { alias: "solar", project: child("prj-b") }], { title: "VPP", at: AT });
checks.push(H.check("deterministic", compiled.stateHash === again.stateHash, compiled.stateHash));

const mismatch = U.Aggregate.compile([{ alias: "wind", project: a, stateHash: "sha256:" + "0".repeat(64) }], { title: "bad" });
checks.push(H.check("pin-state-mismatch", mismatch.diagnostics.some((d) => d.code === "PIN-STATE-MISMATCH")));

const gridA = child("prj-g1", { settings: { timeGrid: { steps: 96, step: "15min" } } });
const gridB = child("prj-g2", { settings: { timeGrid: { steps: 48, step: "30min" } } });
const grid = U.Aggregate.compile([{ alias: "a", project: gridA }, { alias: "b", project: gridB }], { title: "grid" });
checks.push(H.check("time-grid-mismatch", grid.diagnostics.some((d) => d.code === "TIME-GRID-MISMATCH")));

const badAlias = U.Aggregate.compile([{ alias: "bad alias", project: a }], { title: "bad" });
checks.push(H.check("alias-safe", badAlias.diagnostics.some((d) => d.code === "IMPORT-INVALID")));

const many = [];
for (let i = 0; i < 9; i++) many.push({ alias: "p" + i, project: child("prj-m" + i) });
const cap = U.Aggregate.compile(many, { title: "many" });
checks.push(H.check("children-cap", cap.diagnostics.some((d) => d.code === "CAP-CHILDREN")));

const renamed = U.Aggregate.renameExpression("max(0, a - t) + b", "wind");
checks.push(H.check("ast-rename", renamed.ok && renamed.text === "max(0,(wind__a-t))+wind__b", renamed.text));
checks.push(H.check("ast-function-kept", /max\(/.test(renamed.text)));

const sub = U.Aggregate.subNode("wind", a, compiled.pins.wind);
checks.push(H.check("subnode", sub.type === "SubNode" && sub.params.alias === "wind"));

H.report("aggregate", checks);
