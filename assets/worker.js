/* v30 pipeline worker. The UI posts a project reference and gets a compile
   result back without blocking the main thread. The same `run` function is
   callable from Node gates; importScripts runs only in a real Worker. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function run(task) {
    task = task || {};
    var project = task.project;
    if (!project) return { ok: false, error: { code: "TARGET-NOT-FOUND", why: "worker needs a project" } };
    var gates = U.Gates.run(project, { branch: task.branch, commit: task.commit });
    var out = {
      ok: gates.ok, task: task.task || "compile", stateHash: gates.stateHash,
      route: gates.route, refusals: gates.refusals, warnings: gates.warnings,
      units: gates.units, counts: null, certificate: null, xray: null
    };
    if (gates.structure && U.Xray) {
      out.xray = U.Xray.layout(gates.system, gates.structure, { materialized: gates.materialized, seed: gates.stateHash, diff: task.diff });
      out.counts = out.xray.counts;
    }
    if (task.task === "certificate" && U.Report) out.certificate = U.Report.certificate(project, gates, task);
    if (task.task === "report" && U.Report) out.report = U.Report.markdown(project, gates, task);
    return out;
  }

  U.WorkerPipeline = { run: run };

  if (typeof global.importScripts === "function" && typeof global.document === "undefined") {
    global.importScripts(
      "domain/canonical-json.js", "lib/ast.js", "lib/graph.js", "hash.js", "expr.js",
      "nexus/ontology.js", "nexus/typed.js", "nexus/units.js", "nexus/conflicts.js",
      "nexus/assembler.js", "nexus/structure.js", "nexus/presets.js", "synth/bank.js",
      "journal.js", "refine.js", "gates.js", "aggregate.js", "xray.js", "reactive.js", "report.js"
    );
    global.onmessage = function (ev) {
      try { global.postMessage(run(ev.data)); }
      catch (e) { global.postMessage({ ok: false, error: { code: "WORKER-ERROR", why: String(e && e.message || e) } }); }
    };
  }
})(typeof window !== "undefined" ? window : globalThis);
