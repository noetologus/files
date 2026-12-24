/* v32 CAL milestone 1: concept registry, coupling rules, alignment, boundary
   ledger and the journaled semantic decisions. */
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const fs = require("fs");
const H = require("../tools/lib/workbench.js");
const U = H.load();

let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };
const AT = "2026-12-22T00:00:00.000Z";

// --- registry --------------------------------------------------------------
const json = JSON.parse(fs.readFileSync(new URL("../assets/data/concepts.json", import.meta.url)));
check("registry-loaded", U.CONCEPTS && U.CONCEPTS.concepts.length >= 10, String(U.CONCEPTS.concepts.length));
check("registry-versioned", /^\d+\.\d+\.\d+$/.test(U.CONCEPTS.version || ""), U.CONCEPTS.version);
check("json-mirror-parity", JSON.stringify(json) === JSON.stringify(U.CONCEPTS), "concepts.json must equal U.CONCEPTS");

// every ontology port resolves through the registry
const types = U.NexusOntology.types;
const unmapped = [];
Object.keys(types).forEach((type) => U.NexusOntology.types[type].ports.forEach((p) => {
  const c = U.Semantic.conceptOf(type, p.id, p);
  if (!c.id) unmapped.push(`${type}.${p.id}`);
}));
check("every-ontology-port-mapped", unmapped.length === 0, unmapped.join(","));
check("concept-source-registry", U.Semantic.conceptOf("Wind", "p", {}).source === "registry");
check("unknown-port-unmapped", U.Semantic.conceptOf("Nope", "x", { domain: "plasma" }).id === null);

// --- coupling --------------------------------------------------------------
check("couple-gen-node", U.Semantic.couple({ id: "elec.gen" }, { id: "elec.node" }).ok);
const mismatch = U.Semantic.couple({ id: "elec.gen" }, { id: "elec.load" });
check("couple-gen-load-refused", !mismatch.ok && mismatch.diagnostics.some((d) => d.code === "SEM-CONCEPT-MISMATCH"));
check("couple-block-severity", mismatch.diagnostics[0].severity === "BLOCK");
check("couple-unmapped", U.Semantic.couple({ id: null }, { id: "elec.node" }).diagnostics[0].code === "SEM-UNMAPPED");
const sign = U.Semantic.couple({ id: "elec.storage" }, { id: "elec.node" });
check("couple-sign-transform", sign.ok && sign.transform === "identity");
const loadGlue = U.Semantic.couple({ id: "elec.load" }, { id: "elec.node" });
check("couple-load-flips-sign", loadGlue.ok && loadGlue.transform === "sign-flip");
check("sign-transform-is-info", loadGlue.diagnostics.some((d) => d.code === "SEM-SIGN-TRANSFORM" && d.severity === "INFO"));

// --- alignment -------------------------------------------------------------
const childA = { alias: "wind", model: U.NexusPresets.get("microgrid") };
const childB = { alias: "bess", model: U.NexusPresets.get("microgrid") };
const alignment = U.Semantic.align([childA, childB]);
check("align-rows", alignment.rows.length > 0, String(alignment.rows.length));
check("align-no-unmapped", alignment.unmapped === 0, JSON.stringify(alignment.gates.map((g) => g.code)));
check("align-confidence", alignment.confidence > 0.9, String(alignment.confidence));
check("align-deterministic", JSON.stringify(U.Semantic.align([childA, childB])) === JSON.stringify(alignment));
const badChild = { alias: "x", interface: [{ id: "if-p", domain: "plasma", kind: "flow", unit: "MW" }] };
check("align-unmapped-blocks", U.Semantic.align([badChild]).gates.some((g) => g.code === "SEM-UNMAPPED" && g.severity === "BLOCK"));

// --- ledger + reconcile ----------------------------------------------------
const ledgerA = U.Semantic.ledger({ alias: "a", model: U.NexusPresets.get("microgrid"), assumptions: [{ kind: "lossless", value: true }] });
check("ledger-boundary", ledgerA.boundary.inside.length > 0 && Array.isArray(ledgerA.boundary.exogenous));
const conflict = U.Semantic.reconcile([
  { alias: "a", model: U.NexusPresets.get("microgrid"), assumptions: [{ kind: "lossless", value: true }] },
  { alias: "b", model: U.NexusPresets.get("microgrid"), assumptions: [{ kind: "lossy", value: 0.98 }] }
]);
check("assumption-conflict", conflict.gates.some((g) => g.code === "ASSUMPTION-CONFLICT"), JSON.stringify(conflict.gates.map((g) => g.code)));
const timeMismatch = U.Semantic.reconcile([
  { alias: "a", model: U.NexusPresets.get("microgrid"), assumptions: [{ kind: "dispatch", value: 1 }] },
  { alias: "b", model: U.NexusPresets.get("microgrid"), assumptions: [{ kind: "averaged", value: 1 }] }
]);
check("time-semantics-block", timeMismatch.gates.some((g) => g.code === "TIME-SEMANTICS-MISMATCH" && g.severity === "BLOCK"));
const sharedImport = U.Semantic.reconcile([
  { alias: "a", model: U.NexusPresets.get("microgrid") },
  { alias: "b", model: U.NexusPresets.get("microgrid") }
]);
check("shared-exogenous-info", sharedImport.gates.some((g) => g.code === "BOUNDARY-EXOGENOUS-SHARED" && g.severity === "INFO"), JSON.stringify(sharedImport.gates.map((g) => g.code)));
check("clean-reconcile", U.Semantic.reconcile([{ alias: "a", model: U.NexusPresets.get("microgrid") }]).gates.length === 0);

// --- journaled semantic decisions -----------------------------------------
let project = U.Journal.blank({ id: "p-sem", title: "sem", snapshot: JSON.parse(JSON.stringify(U.NexusPresets.get("microgrid"))), at: AT });
project = U.Journal.append(project, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", status: "active" }, at: AT }).project;
const ops = U.Semantic.opsFor(alignment, "L1").slice(0, 2);
ops.forEach((op) => {
  const res = U.Journal.append(project, op, { at: AT });
  check(`journal-${op.op}`, res.op !== null, JSON.stringify(res.diagnostics.map((d) => d.code)));
  if (res.op) project = res.project;
});
const assumed = U.Journal.append(project, { op: "assume", layer: "L1", payload: { alias: "wind", assumptions: [{ kind: "lossless", value: true }] }, at: AT });
check("journal-assume", assumed.op !== null, JSON.stringify(assumed.diagnostics.map((d) => d.code)));
const aligned = U.Journal.append(project, { op: "align", layer: "L1", payload: { rows: alignment.rows.slice(0, 1) }, at: AT });
check("journal-align", aligned.op !== null, JSON.stringify(aligned.diagnostics.map((d) => d.code)));
const mat = U.Journal.materialize(aligned.project, "main");
check("semantic-replayed", Object.keys(mat.semantic.conceptMap).length >= 1 && mat.semantic.align.length === 1);
check("semantic-does-not-touch-ir", (mat.ir.components || []).length === (U.NexusPresets.get("microgrid").components || []).length);

// --- CAL runs inside aggregate.compile, before structural compilation --------
const mkChild = (alias, assumptions) => {
  const project = U.Journal.blank({ id: "p-" + alias, title: alias, snapshot: JSON.parse(JSON.stringify(U.NexusPresets.get("microgrid"))), at: AT });
  return { alias: alias, project: project, branch: "main", commit: null, assumptions: assumptions };
};
const compiled = U.Aggregate.compile([mkChild("a"), mkChild("b")], { at: AT, title: "cal" });
check("compile-exposes-alignment", Array.isArray(compiled.alignment) && compiled.alignment.length > 0, String(compiled.alignment && compiled.alignment.length));
check("compile-no-semantic-block", !compiled.diagnostics.some((d) => /^SEM-|^TIME-/.test(d.code)), JSON.stringify(compiled.diagnostics.map((d) => d.code)));
check("compile-concept-confidence", compiled.conceptConfidence === 1, String(compiled.conceptConfidence));
const timeBlocked = U.Aggregate.compile([
  mkChild("c", [{ kind: "dispatch", value: 1 }]),
  mkChild("d", [{ kind: "averaged", value: 1 }])
], { at: AT, title: "cal-time" });
check("compile-blocks-time-mismatch", !timeBlocked.ok && timeBlocked.diagnostics.some((d) => d.code === "TIME-SEMANTICS-MISMATCH" && d.severity === "error"));
check("compile-block-keeps-unlock", timeBlocked.diagnostics.filter((d) => d.code === "TIME-SEMANTICS-MISMATCH").every((d) => d.unlock));

console.log(`\n${failed === 0 ? "PASS" : "FAIL"} test_v32_semantic · ${failed} failure(s)`);
if (failed) process.exitCode = 1;
