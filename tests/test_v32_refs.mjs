/* v32.1 §16: an operation names an object, so the object must exist. A typo in a
   target used to be appended as a silent no-op; the journal now refuses it with
   TARGET-NOT-FOUND and says which id was missing. Opaque targets keep their old
   permissive behaviour, because not every op names a modelled object. */
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const H = require("../tools/lib/workbench.js");
const U = H.load();

let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };
const AT = "2026-12-22T00:00:00.000Z";
const project = () => U.Journal.blank({
  id: "p", title: "Microgrid",
  snapshot: JSON.parse(JSON.stringify(U.NexusPresets.get("microgrid"))), at: AT
});
const base = project();
const firstConn = U.Journal.materialize(base).ir.connections[0].id;
const append = (op) => U.Journal.append(base, Object.assign({ layer: "0" }, op));
const code = (r) => ((r.diagnostics || [])[0] || {}).code;

check("remove-unknown-component", code(append({ op: "remove", target: "comp:phantom" })) === "TARGET-NOT-FOUND", code(append({ op: "remove", target: "comp:phantom" })));
check("set-unknown-connection", code(append({ op: "set", kind: "connection", target: "conn:nope", payload: { params: {} } })) === "TARGET-NOT-FOUND", "conn:nope");
check("refine-unknown-equation", code(append({ op: "refine", target: "eq:nope", payload: {} })) === "TARGET-NOT-FOUND", "eq:nope");
check("unknown-component-in-connection", code(append({ op: "add", kind: "connection", payload: { id: "c-x", from: { component: "ghost", port: "p" }, to: { component: "bus", port: "bus" }, kind: "flow" } })) === "TARGET-NOT-FOUND", "connection.from");
check("real-set-accepted", !!append({ op: "set", kind: "component", target: "comp:bus", payload: { label: "Main bus" } }).op, "comp:bus exists");
check("real-remove-accepted", !!append({ op: "remove", target: "conn:" + firstConn }).op, firstConn);
check("real-connection-accepted", !!append({ op: "add", kind: "connection", payload: { id: "c-ok", from: { component: "wind", port: "p" }, to: { component: "bus", port: "bus" }, kind: "flow" } }).op, "wind -> bus");
check("opaque-target-still-permissive", !!append({ op: "set", target: "presentation.theme", payload: { theme: "midnight" } }).op, "not a modelled object, no resolver");
check("diagnostic-names-the-id", (append({ op: "remove", target: "comp:phantom" }).diagnostics[0] || {}).construct === "comp:phantom", "the report points at the typo");

// The LLM contract now gets a real refusal instead of a silent no-op.
const task = U.LLMQuality.request(base);
const dangling = U.LLMQuality.pipeline({
  schema: U.LLMQuality.SCHEMA, taskId: task.taskId,
  findings: [{ code: "LL-05", target: "comp:wind", claim: "remove a component that never existed", evidence: ["comp:wind"], ops: [{ op: "remove", target: "comp:phantom" }] }]
}, base, { taskId: task.taskId });
check("llm-pipeline-refuses-dangling", dangling.ok === false && dangling.code === "LQ-OP-REFUSED", JSON.stringify({ code: dangling.code, refused: dangling.refused }));
check("llm-refusal-names-the-op", (dangling.refused || [])[0] && dangling.refused[0].code === "TARGET-NOT-FOUND", JSON.stringify((dangling.refused || [])[0]));

console.log(failed ? `FAIL test_v32_refs · ${failed} failure(s)` : "PASS test_v32_refs · 0 failure(s)");
process.exit(failed ? 1 : 0);
