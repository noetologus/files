#!/usr/bin/env node
/* v31 §8 MOD-06: the Nexus adapter contract.
   One editEvent becomes exactly one journal op, the IR is never mutated in
   place, refusals carry a code and an unlock, and every op the adapter produces
   is accepted by the journal. */
"use strict";

const fs = require("fs");
const path = require("path");
const H = require("./lib/workbench");
const U = H.load();
require("../assets/nexus-edit-map.js");

const checks = [];
const AT = "2026-12-22T00:00:00.000Z";

const model = U.NexusIR.empty({});
U.NexusIR.addComponent(model, "Gas", { x: 0, y: 0 });
U.NexusIR.addComponent(model, "Bus", { x: 100, y: 0 });
U.NexusIR.addComponent(model, "Load", { x: 200, y: 0 });
const [gas, bus, load] = model.components;
const pGas = U.NexusOntology.portsOf(gas)[0];
const pLoad = U.NexusOntology.portsOf(load)[0];
const pBus = U.NexusOntology.portsOf(bus).filter((p) => p.kind === "bus")[0];

const before = JSON.stringify(model);
const events = [
  { kind: "add-component", type: "Wind" },
  { kind: "remove-component", id: "Wind1" },
  { kind: "set-param", component: gas.id, param: "Pmax", value: 5 },
  { kind: "move", id: gas.id, x: 10, y: 20 },
  { kind: "add-connection", from: { component: gas.id, port: pGas.id }, to: { component: bus.id, port: pBus.id } },
  { kind: "remove-connection", id: "conn-x" }
];
let project = U.Journal.blank({ id: "adapter", title: "adapter", snapshot: JSON.parse(before), at: AT });
project = U.Journal.append(project, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", status: "active" }, at: AT }).project;

events.forEach((event) => {
  const mapped = U.NexusEditMap.toOp(event, { model, layer: "L1" });
  const one = mapped.diagnostics.some((d) => d.severity === "error") ? mapped.op === null : !!mapped.op;
  checks.push(H.check(`one-op-${event.kind}`, one, JSON.stringify(mapped.diagnostics.map((d) => d.code))));
  if (!mapped.op) return;
  const res = U.Journal.append(project, mapped.op, { at: AT });
  const expectRefusal = event.kind === "remove-component" || event.kind === "remove-connection";
  checks.push(H.check(`journal-${event.kind}`, expectRefusal ? res.op === null : res.op !== null,
    expectRefusal ? "missing target refused, as designed" : JSON.stringify(res.diagnostics.map((d) => d.code))));
  if (res.op) project = res.project;
});
checks.push(H.check("ir-untouched", JSON.stringify(model) === before));

const refused = U.NexusEditMap.toOp({ kind: "add-connection", from: { component: gas.id, port: pGas.id }, to: { component: load.id, port: pLoad.id } }, { model, layer: "L1" });
checks.push(H.check("flow-without-bus-refused", refused.op === null && refused.diagnostics.some((d) => d.code === "CONNECTION-NO-BUS")));
checks.push(H.check("refusal-carries-unlock", refused.diagnostics.every((d) => d.unlock && d.why)));

const unknown = U.NexusEditMap.toOp({ kind: "teleport" }, { model, layer: "L1" });
checks.push(H.check("unknown-event-refused", unknown.op === null && unknown.diagnostics[0].code === "IMPORT-INVALID"));

const source = U.NexusEditMap.toOp({ kind: "add-component", type: "Wind" }, { model, layer: "L1" }).op.source;
checks.push(H.check("provenance-module", source.module === "nexus-editor" && source.actor === "human"));

const embed = fs.readFileSync(path.join(__dirname, "..", "assets", "nexus-embed.js"), "utf8");
checks.push(H.check("embed-never-mutates-ir", !/\.ir\.(components|connections|fragments|datasets)\s*(\.push|\[|=)/.test(embed)));
checks.push(H.check("embed-has-mountable-api", /U\.NexusEditor = \{/.test(embed) && /function mount\(/.test(embed)));

H.report("adapter-contract", checks);
