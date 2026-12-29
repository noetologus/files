/* v32.5: the contracts TZ12 §5 asks a machine to check.
   1. U.sanitizeAndRepairJson: fences, comments, trailing commas, truncated tail;
   2. bracket units [MW]/[degC] and the SI UNIT-MISMATCH gate;
   3. solver return channel: |flow|/capacity load fraction and the one-shot slot;
   4. CIM JSON-LD export classes;
   5. the page contracts: .nx-port-label, the X-RAY search, "Delete project",
      the conservation auto-close button, the Mathesis/Composer workbench hooks,
      Open in Solver auto-load and the LaTeX channel.
   No browser here: these are the pure and markup halves; the browser half is
   tools/workbench-v325-e2e.py. */
import { createRequire } from "module";
import fs from "fs";
import path from "path";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
globalThis.window = globalThis;
const H = require("../tools/lib/workbench.js");
const U = H.load();
require(path.join(ROOT, "assets/json-repair.js"));
require(path.join(ROOT, "assets/nexus-cim.js"));
require(path.join(ROOT, "assets/solver/solver-return.js"));

let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };

// --- 1. JSON repair ----------------------------------------------------------
const repair = U.sanitizeAndRepairJson;
check("json-repair-exported", typeof repair === "function" && typeof globalThis.U.sanitizeAndRepairJson === "function");
const fenced = repair("```json\n{\"a\":1}\n```");
check("json-repair-fence", fenced && fenced.a === 1, JSON.stringify(fenced));
const trailed = repair("result:\n{\"a\":1, \"b\":[1,2,],}\nthanks");
check("json-repair-trailing-comma", trailed && trailed.b.length === 2, JSON.stringify(trailed));
const commented = repair("{\"a\":1 // note\n, \"b\":2}");
check("json-repair-comment", commented && commented.b === 2, JSON.stringify(commented));
const cut = repair("{\"rows\":[{\"lhs\":\"x\",\"rhs\":\"1\"},{\"lhs\":\"y\",\"rhs\":\"2\"},{\"lhs\":\"z\",\"rh");
check("json-repair-truncated", cut && cut._repaired === true && cut.rows.length >= 2, JSON.stringify(cut).slice(0, 90));
const newline = repair("{\"s\":\"line1\nline2\"}");
check("json-repair-raw-newline", newline && newline.s.indexOf("\n") >= 0);
let threw = false;
try { repair("no json here"); } catch (e) { threw = e.code === "JSON-REPAIR-FAILED"; }
check("json-repair-refuses-garbage", threw);

// --- 2. bracket units and the SI gate ---------------------------------------
const P = U.WorkbenchM2.parseFragments;
const trailing = P("P_total = P_a + P_b [MW]", "L1", 0);
check("bracket-trailing-unit", trailing.fragments[0].unit === "MW" && trailing.fragments[0].rhs === "P_a + P_b",
  JSON.stringify(trailing.fragments[0]));
const mixed = P("P_test = 100 [MW] + 25 [degC]", "L1", 0);
check("bracket-literal-units", mixed.fragments[0].literalUnits.length === 2 && mixed.fragments[0].rhs === "100 + 25",
  JSON.stringify(mixed.fragments[0].literalUnits));
function gateFor(text) {
  let p = U.Journal.blank({ title: "v325", snapshot: U.NexusPresets.get("microgrid") });
  const parsed = P(text, "L1", 0);
  p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L1", layer: "L1",
    payload: { title: "x", kind: "equations", status: "active", fidelity: "L1" } }).project;
  parsed.fragments.forEach((f) => { p = U.Journal.append(p, { op: "add", kind: "fragment", layer: "L1", payload: f }).project; });
  return U.Gates.run(p);
}
const badGate = gateFor("P_test = 100 [MW] + 25 [degC]");
check("si-mismatch-blocks", badGate.ok === false && badGate.refusals.some((r) => r.code === "UNIT-MISMATCH"),
  (badGate.refusals || []).map((r) => r.code).join(","));
const okGate = gateFor("P_test = 100 [MW] + 25 [kW]");
check("si-compatible-passes", okGate.refusals.every((r) => r.code !== "UNIT-MISMATCH"));

// --- 3. solver return channel ------------------------------------------------
const R = U.SolverReturn;
const model = U.NexusPresets.get("microgrid");
const windConn = model.connections.filter((c) => c.from.component === "wind" || c.to.component === "wind")[0];
const mapped = R.loads(model, { wind_p: 400, wind_p_max: 800, solar_p: 0, load_p: 0, gas_p: 0, ic_p: 0, gs_f: 0, gas_f: 0 });
check("solver-return-load-fraction", Math.abs(mapped.loads[windConn.id] - 400 / 800) < 1e-9,
  JSON.stringify(mapped.loads[windConn.id]));
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const offered = R.offer({ projectId: "p1", values: { wind_p: 400 } });
check("solver-return-offer", offered.ok && R.peek() !== null);
const first = R.consume();
check("solver-return-consume-once", first && first.projectId === "p1" && R.consume() === null);

// --- 4. CIM JSON-LD export ---------------------------------------------------
const cim = U.NexusCim.build(model, { projectId: "p1", title: "Microgrid" });
const types = new Set(cim["@graph"].map((n) => n["@type"]));
check("cim-context", !!cim["@context"] && /cim/.test(cim["@context"].cim));
check("cim-bus-is-connectivity-node", types.has("cim:ConnectivityNode"), [...types].join(","));
check("cim-generation-is-generating-unit", types.has("cim:GeneratingUnit"));
check("cim-terminal-per-connection", cim["@graph"].filter((n) => n["@type"] === "cim:Terminal").length === model.connections.length);

// --- 5. page contracts (markup half) ----------------------------------------
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const workbench = read("workbench.html");
const shell = read("assets/shell.js");
const embed = read("assets/nexus-embed.js");
const mathesis = read("mathesis.html");
const index = read("index.html");
const synth = read("synthesis.html");
check("embed-port-label", /nx-port-label/.test(embed) && /nx-port-label/.test(read("assets/workbench.css")));
check("embed-ctm-drag", /getScreenCTM/.test(embed) && /drag\.bx \+ \(pt\.x - drag\.px\)/.test(embed));
check("embed-load-overlay", /setLoads/.test(embed) && /nx-over/.test(read("assets/workbench.css")));
check("shell-xray-search", /wb-xray-search/.test(shell) && /type = "search"/.test(shell));
check("shell-delete-project-label", /Delete project/.test(shell));
check("shell-conservation-close", /conservation-close/.test(shell) && /Auto-close conservation balance/.test(shell));
check("shell-report-preview", /reportMarkdown|wb-report-body/.test(shell) && /copy-report/.test(shell) && /print-report/.test(shell));
check("shell-export-cim", /export-cim/.test(shell) && /NexusCim/.test(shell));
check("shell-return-overlay", /SolverReturn/.test(shell) && /takeSolverReturn/.test(shell));
check("mathesis-open-workbench", /id="mg-to-workbench"/.test(mathesis) && /mg-to-workbench/.test(read("assets/mathesis/ui.js")));
check("index-compose-hook", /data-action="compose-model"/.test(index) && /data-action="open-workbench"/.test(index));
check("solver-return-button", /id="solver-return-workbench"/.test(read("solver.html")));
check("synthesis-tex-channel", /id="synth-tex"/.test(synth) && /synth-tex-parse/.test(read("assets/synth/ui.js")));
check("solver-auto-loads-handoff", /SolverHandoff\.consume\(\)/.test(read("assets/solver/solver-ui.js")));
check("workspace-locale-delete-label", /Delete project/.test(shell));

if (failed) { console.log(`\nV32.5 CONTRACTS FAILED · ${failed} check(s)`); process.exit(1); }
console.log("\nV32.5 CONTRACTS PASSED");
