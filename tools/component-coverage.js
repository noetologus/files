#!/usr/bin/env node
/* v32.3 M4 (R-8.3): component coverage — no dead ontology type, no dead tab, no
 * dead menu item, and an isolated component is detected rather than ignored.
 *
 * The ontology is the product's vocabulary: a type in NexusOntology.types that
 * cannot be added through the workbench palette, materialized and gated is a
 * dead type. This gate proves, per type:
 *
 *   C-1  the type is in the palette and in a palette group the UI renders;
 *   C-2  WorkbenchM2.componentTemplate gives ops for it;
 *   C-3  those ops (add component + template) are ACCEPTED by Journal.append on
 *        a blank project and the component is materialized with that type;
 *   C-4  the component can be found by Gates.run (no unknown-type refusal);
 *   C-5  isolated detection: a component with no connection yields RW-07, a
 *        connected one does not (R-8.3 "isolated детектится").
 *
 * Tabs and menu items: every tab declared in the shell has a panel and a tab
 * button (tab-integrity covers the shell side); every [data-action] in the shell
 * has a handler (dead-button). This gate adds the ontology part only, so one
 * rule has one owner (§one owner per rule).
 *
 * Usage: node tools/component-coverage.js   Exit 0 PASS / 1 FAIL.
 * Artifact: artifacts/component-coverage.json */
"use strict";
const fs = require("fs");
const path = require("path");
const H = require(path.join(__dirname, "lib", "workbench.js"));
const U = H.load();
const ROOT = path.resolve(__dirname, "..");
const AT = "2026-12-22T00:00:00.000Z";

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail) });
  return !!ok;
}

function blankProject(tag) {
  let p = U.Journal.blank({ id: "cov-" + tag, title: tag, snapshot: JSON.parse(JSON.stringify(U.NexusPresets.get("blank"))), at: AT });
  p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L1", layer: "L1",
    payload: { title: "Spec", status: "active", fidelity: "L1" }, at: AT }).project;
  return p;
}

const O = U.NexusOntology;
const types = Object.keys(O.types || {});
const palette = O.palette();
const paletteIds = new Set(palette.map((t) => t.id));
const groups = O.groups();
const groupIds = new Set(Object.keys(groups));

check("types-present", types.length >= 10, String(types.length));

let placed = 0, detectedIsolation = 0;
types.forEach((type) => {
  check(`C-1 palette ${type}`, paletteIds.has(type), "not in NexusOntology.palette()");
  const group = (O.types[type] || {}).group;
  check(`C-1 group ${type}`, groupIds.has(group), `group ${group} not in groups()`);

  let p = blankProject(type);
  let tpl = null;
  try { tpl = U.WorkbenchM2.componentTemplate(type, p.prototype.snapshot, "X1"); } catch (e) { tpl = null; }
  check(`C-2 template ${type}`, !!tpl, "componentTemplate threw or is missing");

  const ops = [{ op: "add", kind: "component", layer: "L1", payload: { id: "X1", type: type } }].concat(tpl && tpl.ops || []);
  let accepted = true;
  ops.forEach((op) => {
    const r = U.Journal.append(p, op, { at: AT });
    if (!r.op) accepted = false; else p = r.project;
  });
  check(`C-3 accepted ${type}`, accepted, ops.map((o) => o.op).join(","));

  const mat = U.Journal.materialize(p, "main");
  const comp = (mat.ir.components || []).find((c) => c.id === "X1");
  check(`C-3 materialized ${type}`, !!comp && comp.type === type, comp ? comp.type : "absent");
  placed++;

  const gate = U.Gates.run(p);
  const unknown = (gate.refusals || []).filter((r) => /UNKNOWN|unknown type/i.test(String(r.code || r.why || "")));
  check(`C-4 gate-knows ${type}`, unknown.length === 0, JSON.stringify(unknown.slice(0, 1)));

  /* C-5: a bare component (no template connection) must be named by RW-07.
     The template may wire X1 to a bus, so isolation is tested on the
     component-only model — that is the shape an isolated node has. */
  let bare = blankProject(type + "-bare");
  bare = U.Journal.append(bare, { op: "add", kind: "component", layer: "L1", payload: { id: "X1", type: type } }, { at: AT }).project;
  const bareMat = U.Journal.materialize(bare, "main");
  const isolated = U.Quality.analyze(bareMat.ir, {}).findings.some((f) => f.code === "RW-07" && f.target === "comp:X1");
  check(`C-5 isolated-detected ${type}`, isolated, "RW-07 did not fire for an unconnected component");
  if (isolated) detectedIsolation++;
});

/* one connected microgrid must have no RW-07: the rule is not noise */
const mg = U.Journal.materialize(U.Journal.blank({
  id: "cov-mg", title: "cov-mg", snapshot: JSON.parse(JSON.stringify(U.NexusPresets.get("microgrid"))), at: AT
}), "main");
const mgIso = U.Quality.analyze(mg.ir, {}).findings.filter((f) => f.code === "RW-07");
check("C-5 microgrid-no-isolated", mgIso.length === 0, JSON.stringify(mgIso.map((f) => f.target)));

const failed = checks.filter((c) => !c.ok);
const report = {
  schema: "u3ve.component-coverage/1.0",
  at: new Date().toISOString(),
  types: types.length, placed, isolatedDetected: detectedIsolation,
  checks: checks.length, failed: failed.length, failures: failed
};
fs.mkdirSync(path.join(ROOT, "artifacts"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "artifacts", "component-coverage.json"), JSON.stringify(report, null, 2) + "\n");

failed.slice(0, 30).forEach((c) => console.log(`[FAIL] ${c.name} :: ${c.detail}`));
if (failed.length) {
  console.log(`COMPONENT COVERAGE FAILED · ${failed.length} of ${checks.length} check(s)`);
  process.exit(1);
}
console.log(`COMPONENT COVERAGE PASSED · ${types.length} ontology types placed/materialized, isolated detection on ${detectedIsolation}/${types.length} · artifacts/component-coverage.json`);
