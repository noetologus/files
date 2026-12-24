/* Shared loader and fixtures for the v30 headless gates. */
"use strict";

const path = require("path");

const FILES = [
  "domain/canonical-json.js", "lib/ast.js", "lib/graph.js", "hash.js", "expr.js",
  "nexus/ontology.js", "nexus/typed.js", "nexus/units.js", "nexus/conflicts.js",
  "nexus/assembler.js", "nexus/structure.js", "nexus/presets.js", "data/concepts.js", "semantic.js", "adequacy.js", "quality.js", "llm-quality.js", "workbench-stand.js",
  "synth/bank.js", "journal.js", "refine.js", "gates.js", "store.js",
  "aggregate.js", "xray.js", "reactive.js", "worker.js", "migrate.js", "report.js",
  "atlas/atlas-data.js", "firm-nodes.js", "workbench-m2.js",
  "tabs.js", "domain/fnv1a.js", "domain/handoff.js", "adapters/transfer-local.js", "solver/solver-handoff.js"
];

function load() {
  global.window = globalThis;
  global.self = globalThis;
  FILES.forEach((file) => require(path.join(__dirname, "..", "..", "assets", file)));
  return globalThis.U3VE;
}

function memoryStorage(seed) {
  const data = new Map(Object.entries(seed || {}));
  return {
    get length() { return data.size; },
    key(i) { return [...data.keys()][i]; },
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); }
  };
}

async function fixture(store, opts) {
  opts = opts || {};
  const U = globalThis.U3VE;
  const snapshot = U.NexusPresets.get(opts.preset || "microgrid");
  const project = await store.createProject({ title: opts.title || "Gate fixture", snapshot: snapshot });
  let p = project;
  const add = async (op) => { const r = await store.appendOp(p.id, op); p = r.project; return r; };
  await add({ op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active", fidelity: "L1" } });
  await add({ op: "layer", action: "create", layerId: "L2", layer: "L2", payload: { title: "Measured", kind: "data", status: "active", fidelity: "L2" } });
  await add({ op: "add", kind: "fragment", layer: "L1", payload: { id: "gas-balance", kind: "equation", lhs: "gas_p", rhs: "gas_p_max" } });
  return p;
}

function check(name, ok, detail) {
  return { name, ok: !!ok, detail: detail == null ? "" : String(detail) };
}

function report(title, checks) {
  let failed = 0;
  checks.forEach((c) => {
    if (!c.ok) failed++;
    console.log(`${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? " :: " + c.detail : ""}`);
  });
  console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
  if (failed) process.exitCode = 1;
  return failed === 0;
}

module.exports = { load, memoryStorage, fixture, check, report, FILES };
