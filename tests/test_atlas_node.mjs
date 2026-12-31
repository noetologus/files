/* Atlas node import contract (atlas.node/1.0) — headless node gate. */
import fs from "fs";
import path from "path";
import vm from "vm";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
globalThis.window = globalThis;
globalThis.self = globalThis;
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const FILES = [
  "assets/data/ontology.js", "assets/data/core.js", "assets/expr.js",
  "assets/ingest/ingest-syntax.js", "assets/ingest/ingest-xml.js",
  "assets/ingest/ingest-parse.js", "assets/ingest/ingest-infer.js",
  "assets/ingest/ingest-docx.js", "assets/ingest/ingest-latex.js",
  "assets/synth/bindings.js", "assets/synth/problem.js",
  "assets/atlas/atlas-synth.js", "assets/ingest/ingest.js",
  "assets/synth/bank.js", "assets/synth/solver.js", "assets/synth/synth.js",
  "assets/models/catalog.js", "assets/models/nodes.js",
  "assets/integration/atlas-node.js"
];
for (const f of FILES) {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f });
}
const U = globalThis.U3VE;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`);
}
function eq(a, b, m) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b));
}

const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, "data/fixtures/nl-payload-subset.json"), "utf8"));
const byId = Object.fromEntries(fixture.nodes.map((n) => [n.i, n]));
function packetFor(id, extra) {
  const n = byId[id];
  const rows = (n.series || []).map((sid) => {
    const s = fixture.series.find((x) => String(x.id) === String(sid));
    if (!s) return null;
    return { id: s.id, title: s.title || s.id, unit: s.unit || "", years: s.years || s.x || [], values: s.values || [] };
  }).filter(Boolean);
  return Object.assign({
    schema: "atlas.node/1.0", id: n.i, label: n.l || n.i,
    node: {
      i: n.i, p: n.p || "", l: n.l || n.i, t: n.t || "", d: n.d || 0,
      path: n.path || [], math: typeof n.math === "string" ? { summary: "", items: [{ title: "", tex: n.math, tag: "" }] } : (n.math || { items: [] }),
      series: n.series || []
    },
    series: rows,
    provenance: { source: "atlas", nodeId: n.i, generated: "fixture" },
    stats: { math_items: ((n.math && n.math.items) || []).length, series: rows.length }
  }, extra || {});
}

check("schema exported", U.AtlasNode && U.AtlasNode.SCHEMA === "atlas.node/1.0");
check("normalize rejects wrong schema", (() => {
  const r = U.AtlasNode.normalizePacket({ schema: "atlas.node/9.9", id: "x", node: {} });
  return r.ok === false && r.code === "packet.schema";
})());
check("normalize rejects missing id", U.AtlasNode.normalizePacket({ schema: "atlas.node/1.0", node: {} }).ok === false);

const pN2G05 = packetFor("N2G05");
const aN2G05 = U.AtlasNode.assess(pN2G05);
check("N2G05 assess ok-synthesis", aN2G05.status === "ok-synthesis" && aN2G05.models.length >= 1, aN2G05.status + " " + JSON.stringify(aN2G05.diagnostics.slice(0, 2)));

const pNBLK01 = packetFor("NBLK01");
const aNBLK01 = U.AtlasNode.assess(pNBLK01);
check("NBLK01 analysis-failed (no silent demo)", aNBLK01.status === "analysis-failed" && aNBLK01.models.length === 0, aNBLK01.status);

const pN2G01 = packetFor("N2G01");
const aN2G01 = U.AtlasNode.assess(pN2G01);
check("N2G01 data-only with series rows", aN2G01.status === "data-only" && aN2G01.models.length >= 1, aN2G01.status + " models=" + aN2G01.models.length);
check("N2G01 diagnostics are explicit", (aN2G01.diagnostics || []).length > 0 && aN2G01.diagnostics.every((d) => d.code && d.message));

const empty = U.AtlasNode.assess({ schema: "atlas.node/1.0", id: "E1", label: "empty", node: { i: "E1", math: { items: [] }, series: [] }, series: [] });
check("empty node -> status empty", empty.status === "empty" && empty.models.length === 0);

const rN2G05 = U.AtlasNode.import(pN2G05, { select: false });
check("import registers synthesis model in catalog", rN2G05.ok && rN2G05.status === "ok-synthesis" && U.Catalog.byId[rN2G05.modelId], rN2G05.modelId || "");
const model = U.Catalog.byId[rN2G05.modelId];
check("model provenance carries atlas node id", model && model.provenance && model.provenance.nodeId === "N2G05", JSON.stringify(model && model.provenance));
check("model is synthesis with equations", model && model.family === "synthesis" && model.synth && model.synth.bank && model.synth.bank.equations.length > 0);
check("model params have finite ordered ranges", model && Object.values(model.params || {}).every((p) => p.min <= p.max && p.value >= p.min && p.value <= p.max));

if (failed) {
  console.log(`\nATLAS NODE CONTRACTS FAILED · ${failed}`);
  process.exit(1);
}
console.log("\nATLAS NODE CONTRACTS PASSED");
