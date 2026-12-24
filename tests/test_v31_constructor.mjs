/* v31 constructor contract: Nexus edit → journal op, presentation sidecar,
   deterministic quality findings, and the apply sandbox. */
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const H = require("../tools/lib/workbench.js");
const U = H.load();
require("../assets/nexus-edit-map.js");
require("../assets/quality.js");

let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`);
};
const AT = "2026-12-22T00:00:00.000Z";

// --- edit map ---------------------------------------------------------------
const model = U.NexusIR.empty({});
U.NexusIR.addComponent(model, "Gas", { x: 10, y: 10 });
U.NexusIR.addComponent(model, "Bus", { x: 200, y: 10 });
U.NexusIR.addComponent(model, "Load", { x: 400, y: 10 });
const gas = model.components[0], bus = model.components[1], load = model.components[2];
const ports = (c) => U.NexusOntology.portsOf(c).map((p) => p.id + ":" + p.domain + "/" + p.kind).join(",");
console.log(`# ports gas ${ports(gas)} | bus ${ports(bus)} | load ${ports(load)}`);

const frozen = JSON.stringify(model);
const add = U.NexusEditMap.toOp({ kind: "add-component", type: "Wind" }, { model, layer: "L1" });
check("add-component-op", add.op && add.op.op === "add" && add.op.kind === "component" && add.op.payload.type === "Wind");
check("add-component-provenance", add.op.source.module === "nexus-editor" && add.op.source.actor === "human");
check("edit-does-not-mutate-ir", JSON.stringify(model) === frozen);

const gasPort = U.NexusOntology.portsOf(gas)[0], loadPort = U.NexusOntology.portsOf(load)[0];
const busPort = U.NexusOntology.portsOf(bus).filter((p) => p.kind === "bus")[0];
check("fixture-ports", !!gasPort && !!loadPort && !!busPort, `${gasPort && gasPort.id} ${loadPort && loadPort.id}`);

const direct = U.NexusEditMap.toOp({ kind: "add-connection", from: { component: gas.id, port: gasPort.id }, to: { component: load.id, port: loadPort.id } }, { model, layer: "L1" });
const noBus = direct.diagnostics.some((d) => d.code === "CONNECTION-NO-BUS") || direct.diagnostics.some((d) => d.code === "DOMAIN-MISMATCH");
check("flow-flow-refused-without-bus", direct.op === null && noBus, JSON.stringify(direct.diagnostics.map((d) => d.code)));

const viaBus = U.NexusEditMap.toOp({ kind: "add-connection", from: { component: gas.id, port: gasPort.id }, to: { component: bus.id, port: busPort.id } }, { model, layer: "L1" });
check("flow-to-bus-allowed", viaBus.op && viaBus.op.kind === "connection", JSON.stringify(viaBus.diagnostics.map((d) => d.code)));

const wrongPort = U.NexusEditMap.toOp({ kind: "add-connection", from: { component: gas.id, port: "nope" }, to: { component: bus.id, port: busPort.id } }, { model, layer: "L1" });
check("unknown-port-refused", wrongPort.op === null && wrongPort.diagnostics.some((d) => d.code === "PORT-NOT-FOUND"));

const move = U.NexusEditMap.toOp({ kind: "move", id: gas.id, x: 55, y: 66 }, { model, layer: "L1" });
check("move-is-presentation", move.op && move.op.op === "presentation" && move.op.payload.x === 55);

const param = U.NexusEditMap.toOp({ kind: "set-param", component: gas.id, param: "Pmax", value: 12 }, { model, layer: "L1" });
check("set-param-target", param.op && param.op.target === `comp:${gas.id}.param:Pmax`);

// --- journal: presentation never changes the model hash ---------------------
let project = U.Journal.blank({ id: "p-edit", title: "edit", snapshot: JSON.parse(JSON.stringify(model)), at: AT });
project = U.Journal.append(project, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", status: "active" }, at: AT }).project;
const before = U.Journal.materialize(project, "main");
const hashOf = (mat) => U.Hash.stateHash({ ir: mat.ir, interface: mat.interface, pins: mat.pins });
const moved = U.Journal.append(project, move.op, { at: AT });
check("presentation-accepted", moved.op !== null && moved.diagnostics.length === 0, JSON.stringify(moved.diagnostics));
const afterMat = U.Journal.materialize(moved.project, "main");
check("presentation-recorded", afterMat.presentation[gas.id] && afterMat.presentation[gas.id].x === 55);
check("presentation-outside-statehash", hashOf(before) === hashOf(afterMat));

// --- edit op round-trips through the journal --------------------------------
const added = U.Journal.append(project, add.op, { at: AT });
check("component-op-applies", added.op !== null && added.diagnostics.length === 0, JSON.stringify(added.diagnostics));
const connOp = U.NexusEditMap.toOp({ kind: "add-connection", from: { component: gas.id, port: gasPort.id }, to: { component: bus.id, port: busPort.id } }, { model: U.Journal.materialize(added.project, "main").ir, layer: "L1" }).op;
const connected = U.Journal.append(added.project, connOp, { at: AT });
check("connection-op-applies", connected.op !== null && connected.diagnostics.length === 0, JSON.stringify(connected.diagnostics));

// --- deterministic quality analyzer ----------------------------------------
const bad = { components: [{ id: "G1", type: "Gas" }, { id: "L1", type: "Load" }], connections: [
  { id: "c1", from: { component: "G1", port: gasPort.id }, to: { component: "L1", port: loadPort.id }, domain: "electrical", kind: "flow" },
  { id: "c2", from: { component: "G1", port: gasPort.id }, to: { component: "L1", port: loadPort.id }, domain: "electrical", kind: "flow" }
], fragments: [{ id: "eq1", kind: "equation", lhs: "a", rhs: "b" }] };
const q1 = U.Quality.analyze(bad, { datasets: { "sha256:x": { rows: 10 } } });
const q2 = U.Quality.analyze(bad, { datasets: { "sha256:x": { rows: 10 } } });
check("quality-deterministic", JSON.stringify(q1) === JSON.stringify(q2));
check("quality-rw01", q1.findings.some((f) => f.code === "RW-01" && f.suggestedOps.length >= 3));
check("quality-rw03", q1.findings.some((f) => f.code === "RW-03"));
check("quality-rf01-evidence", q1.findings.some((f) => f.code === "RF-01" && f.evidenceRequired));
check("quality-rf03-units", q1.findings.some((f) => f.code === "RF-03"));
check("quality-sorted", q1.findings.every((f, i, all) => i === 0 || all[i - 1].code <= f.code));

// --- apply sandbox: suggested ops must pass the journal before they land ----
const clean = { components: [{ id: "G1", type: "Gas" }, { id: "L1", type: "Load" }], connections: [
  { id: "c1", from: { component: "G1", port: gasPort.id }, to: { component: "L1", port: loadPort.id }, domain: "electrical", kind: "flow" }
], fragments: [] };
const finding = U.Quality.analyze(clean, {}).findings.find((f) => f.code === "RW-01");
let sandbox = U.Journal.blank({ id: "p-q", title: "quality", snapshot: JSON.parse(JSON.stringify(clean)), at: AT });
sandbox = U.Journal.append(sandbox, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", status: "active" }, at: AT }).project;
let applied = 0, refused = [];
for (const op of finding.suggestedOps) {
  const res = U.Journal.append(sandbox, Object.assign({ layer: "L1" }, op), { at: AT });
  if (res.op) { sandbox = res.project; applied++; } else refused.push((res.diagnostics[0] || {}).code);
}
check("apply-ops-accepted", applied === finding.suggestedOps.length, `applied ${applied}/${finding.suggestedOps.length} refused ${refused.join(",")}`);
const finalModel = U.Journal.materialize(sandbox, "main");
const stillBroken = U.Quality.analyze(finalModel.ir, {}).findings.filter((f) => f.code === "RW-01");
check("apply-removes-finding", stillBroken.length === 0, JSON.stringify(stillBroken.map((f) => f.target)));

// --- every journal op kind executes -----------------------------------------
const preset = U.NexusPresets.get("microgrid");
const kinds = [
  { name: "add", op: { op: "add", kind: "fragment", payload: { id: "eq-kind", lhs: "a", rhs: "b" } } },
  { name: "set", op: { op: "set", target: "comp:" + preset.components[0].id + ".param:Pmax", payload: { value: 7 } } },
  { name: "refine", op: { op: "refine", target: "comp:" + preset.components[0].id + ".param:Pmax", fidelity: "L1", payload: { value: 8 } } },
  { name: "calibrate", op: { op: "calibrate", target: "comp:" + preset.components[0].id + ".param:Pmax", values: {}, datasetHash: "sha256:kind" } },
  { name: "bind", op: { op: "bind", target: "eq:eq-kind", payload: { datasetHash: "sha256:kind", inline: true } } },
  { name: "iface", op: { op: "iface", payload: { port: { id: "if-kind", domain: "electrical", role: "flow", unit: "MW" } } } },
  { name: "pin", op: { op: "pin", alias: "kind", projectId: "prj-kind" } },
  { name: "presentation", op: { op: "presentation", payload: { id: preset.components[0].id, x: 5, y: 6 } } },
  { name: "remove", op: { op: "remove", target: "eq:eq-kind" } },
  { name: "layer", op: { op: "layer", action: "create", layerId: "L-kind", payload: { title: "Kind", status: "active" } } }
];
let kindsProject = U.Journal.blank({ id: "p-kinds", title: "kinds", snapshot: JSON.parse(JSON.stringify(preset)), at: AT });
kinds.forEach((entry) => {
  const res = U.Journal.append(kindsProject, Object.assign({ layer: "L1" }, entry.op), { at: AT });
  check(`op-kind-${entry.name}`, res.op !== null, JSON.stringify(res.diagnostics.map((d) => d.code)));
  if (res.op) kindsProject = res.project;
});

console.log(`\n${failed === 0 ? "PASS" : "FAIL"} test_v31_constructor · ${failed} failure(s)`);
if (failed) process.exitCode = 1;
