/* v32.6: the pure halves of the polish release (no browser):
   1. bracket units in expressions (stripUnitAnnotations) and the Workbench
      parser: trailing after a subexpression, multiple inline annotations, and
      the SI UNIT-MISMATCH gate on mixed dimensions;
   2. the Workbench → stand mirror in localStorage (per-model + latest keys,
      one-shot slot still wins, a reload reads the mirror);
   3. unique 3D basis Z labels and the default Z = last user symbol for an L1+
      layer, plus presentation.wire;
   4. chart rect heights never negative, and the synthesis-input hook.
   Registered as node gate "v32.6-contracts" in tools/gates.sh. */
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import vm from "vm";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
globalThis.window = globalThis;

/* A localStorage that behaves enough for the handoff layer. */
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
  get length() { return mem.size; },
  key: (i) => [...mem.keys()][i]
};

const H = require("../tools/lib/workbench.js");
const U = H.load();
/* the stand's analysis chain, as tools/sim-check.js loads it */
for (const f of ["assets/expr.js", "assets/engine/planner.js", "assets/engine/analysis.js",
  "assets/render/axis-basis.js", "assets/engine/runtime.js", "assets/engine/runtime2.js",
  "assets/engine/runtime-sim.js", "assets/engine/validation.js", "assets/models/catalog.js",
  "assets/models/energy.js", "assets/models/nodes.js", "assets/models/presentation.js",
  "assets/ui/sim-targets.js", "assets/presentation.js"]) {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f });
}
const E = globalThis.Expr;
const M = U.WorkbenchM2;

let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };

/* ---- 1. bracket units --------------------------------------------------- */
check("expr-strip-trailing-after-paren",
  E.tryCompile("0.08 * (x^2 + y^2) + 12 * sin(0.35 * x) * cos(0.35 * y) [MW]").ok);
check("expr-strip-inline-units", E.tryCompile("100 [MW] + 25 [degC]").ok);
check("expr-index-still-errors", E.tryCompile("a[1]").ok === false, E.tryCompile("a[1]").error);
check("expr-range-still-errors", E.tryCompile("x in [0, 10]").ok === false);

const trailing = M.parseFragments("P_loss_nl = 0.08 * (x^2 + y^2) + 12 * sin(0.35 * x) * cos(0.35 * y) [MW]", "L1", 0);
check("parse-trailing-unit-after-subexpr",
  trailing.fragments.length === 1 && trailing.fragments[0].unit === "MW"
  && trailing.fragments[0].rhs === "0.08 * (x^2 + y^2) + 12 * sin(0.35 * x) * cos(0.35 * y)",
  JSON.stringify(trailing.fragments[0]));
const inline = M.parseFragments("P_test = 100 [MW] + 25 [degC]", "L1", 0);
check("parse-multiple-inline-units",
  inline.fragments[0].literalUnits.length === 2 && inline.fragments[0].rhs === "100 + 25",
  JSON.stringify(inline.fragments[0].literalUnits));

function gateFor(text) {
  let p = U.Journal.blank({ title: "v326", snapshot: U.NexusPresets.get("microgrid") });
  const parsed = M.parseFragments(text, "L1", 0);
  p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L1", layer: "L1",
    payload: { title: "x", kind: "equations", status: "active", fidelity: "L1" } }).project;
  parsed.fragments.forEach((f) => { p = U.Journal.append(p, { op: "add", kind: "fragment", layer: "L1", payload: f }).project; });
  return { parsed, gate: U.Gates.run(p) };
}
const mixedGate = gateFor("Q = 50 [MW] + 10 [kV]");
check("si-mixed-mw-kv-blocked", mixedGate.gate.ok === false
  && mixedGate.gate.refusals.some((r) => r.code === "UNIT-MISMATCH"),
  (mixedGate.gate.refusals || []).map((r) => r.code).join(","));
const sameDim = gateFor("Q = 50 [MW] + 10 [kW]");
check("si-same-dimension-passes", sameDim.gate.refusals.every((r) => r.code !== "UNIT-MISMATCH"));
const nonlinear = gateFor("P_loss_nl = 0.08 * (x^2 + y^2) + 12 * sin(0.35 * x) * cos(0.35 * y) [MW]");
/* the bracket must not be a PARSE error (no IMPORT-INVALID, nothing fails to
   compile); the SI gate may still refuse unknown dimensions of x/y. */
check("nonlinear-layer-unit-parsed", nonlinear.parsed.fragments.length === 1
  && nonlinear.parsed.fragments[0].rhs === "0.08 * (x^2 + y^2) + 12 * sin(0.35 * x) * cos(0.35 * y)"
  && nonlinear.parsed.fragments[0].unit === "MW"
  && nonlinear.gate.refusals.every((r) => r.code !== "IMPORT-INVALID"),
  (nonlinear.gate.refusals || []).map((r) => r.code).join(","));

/* ---- 2. handoff mirror in localStorage ---------------------------------- */
const bank = M.bankFromGate(nonlinear.gate);
check("bank-meta-user-symbols", Array.isArray(bank.meta.userSymbols) && bank.meta.userSymbols.indexOf("P_loss_nl") >= 0,
  JSON.stringify(bank.meta.userSymbols));
const spec = U.WorkbenchStand.toStandSpec(bank, { title: "ARNHEM GRID 2026-12-29", projectId: "p1" });
check("spec-built", !!spec && spec.id === "wb-arnhem-grid-2026-12-29");

const now = Math.floor(Date.now() / 1000);
const clock = { now: () => now };
const sealed = U.Handoff.seal("model-spec", spec, {
  origin: { page: "workbench", action: "open-in-stand" }, appVersion: "32.6", clock
});
check("seal-ok", sealed.ok === true, sealed.code || "");
const raw = JSON.stringify(sealed.envelope);
mem.set("u3ve.handoff.spec", raw);
mem.set("u3ve.workbench.stand." + spec.id, raw);
mem.set("u3ve.workbench.stand.latest", raw);

/* The exact ?model= key is found, whatever the latest mirror holds. */
function latestMirror(search) {
  const q = new URLSearchParams(search);
  const id = q.get("model") || "";
  if (id) { const exact = localStorage.getItem("u3ve.workbench.stand." + id); if (exact) return exact; }
  return localStorage.getItem("u3ve.workbench.stand.latest");
}
const exactRaw = latestMirror("?from=workbench&model=" + spec.id);
const readA = U.Handoff.read(exactRaw, now, { clock });
check("mirror-exact-model-key", readA.ok && readA.payload.id === spec.id, readA.code || "");
const readB = U.Handoff.read(latestMirror("?from=workbench"), now, { clock });
check("mirror-latest-fallback", readB.ok && readB.payload.id === spec.id, readB.code || "");
localStorage.removeItem("u3ve.handoff.spec");
const readAfterSlot = U.Handoff.read(latestMirror("?from=workbench&model=" + spec.id), now, { clock });
check("mirror-survives-one-shot-slot", readAfterSlot.ok && readAfterSlot.payload.id === spec.id);
const readTwice = U.Handoff.read(latestMirror("?from=workbench"), now, { clock });
check("mirror-is-reusable-after-reload", readTwice.ok && readTwice.payload.id === spec.id);

/* ---- 3. unique Z labels + default Z = last user symbol ------------------ */
const model = U.Catalog.normalize(Object.assign({}, spec, { custom: true }));
const analysis = U.Analysis.analyze(model);
const basis = U.AxisBasis.info(analysis, null, model);
const labels = basis.z.map((d) => d.label);
check("z-labels-unique", new Set(labels).size === labels.length, labels.join(","));
check("z-label-is-variable-id", labels.indexOf("P_loss_nl") >= 0, labels.join(","));
check("default-z-last-user-symbol", basis.defaultBasis.z === "out:P_loss_nl", basis.defaultBasis.z);
check("spec-presentation-wire", !!spec.presentation && spec.presentation.metric === "P_loss_nl" && spec.presentation.wire === true,
  JSON.stringify(spec.presentation));

/* ---- 4. chart rect height clamp + synthesis hook ------------------------ */
const charts = fs.readFileSync(path.join(ROOT, "assets/render/charts.js"), "utf8");
check("charts-rect-height-clamped", /Math\.max\(0, v \/ max \* plotH\)/.test(charts) && /Math\.max\(0, \(b\.count \|\| 0\) \/ max \* plotH\)/.test(charts));
const synth = fs.readFileSync(path.join(ROOT, "synthesis.html"), "utf8");
check("synthesis-input-hook", /data-action="synthesis-input"/.test(synth));
check("solver-handoff-lazy-in-workbench",
  !/<script src="assets\/solver\/solver-handoff\.js/.test(fs.readFileSync(path.join(ROOT, "workbench.html"), "utf8"))
  && /ensureSolverHandoff/.test(fs.readFileSync(path.join(ROOT, "assets/shell.js"), "utf8")));

if (failed) { console.log(`\nV32.6 CONTRACTS FAILED · ${failed} check(s)`); process.exit(1); }
console.log("\nV32.6 CONTRACTS PASSED");
