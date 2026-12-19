/* U3VE synthesis kernel orchestrator.
   One deterministic call composes every independent layer into a single report:
   bank analysis, Dulmage–Mendelsohn structure, units, conflicts, diagnosis,
   identifiability/fit, and an actionable closure plan. The layers stay separate;
   the kernel only orders them and never hides a disagreement. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  function safe(fn, fallback) { try { return fn(); } catch (e) { return { error: String(e && e.message || e).slice(0, 180), fallback: fallback }; } }
  function valuesScope(bank) {
    var sc = Object.create(null);
    Object.keys((bank && bank.symbols) || {}).forEach(function (k) {
      var s = bank.symbols[k];
      if (s && s.value != null && isFinite(Number(s.value))) sc[k] = Number(s.value);
    });
    return sc;
  }
  function plan(bank, structure, units, conflicts, diagnosis, opts) {
    var actions = [];
    (diagnosis && diagnosis.actions || []).forEach(function (a) { actions.push(a); });
    if (units && units.errors) units.errors.forEach(function (e) { actions.push({ severity: "error", code: e.code, message: e.message, fix: "declare a compatible unit or correct the expression" }); });
    if (conflicts && conflicts.conflicts) conflicts.conflicts.forEach(function (c) { actions.push({ severity: c.severity || "error", code: c.code, message: c.message, fix: "remove or reconcile the conflicting records" }); });
    var free = (structure && structure.gap && structure.gap.freeVariables || []).map(function (x) { return x.symbol; });
    var missing = (structure && structure.gap && structure.gap.unknownsWithoutValue || []).map(function (x) { return x.symbol; });
    var measurements = [];
    var id = diagnosis && diagnosis.layers && diagnosis.layers.identifiability;
    if (id && id.parameters_ranked) id.parameters_ranked.forEach(function (p) { if (p.status !== "identified") measurements.push(p.name); });
    var candidateEquations = free.map(function (s) { return { target: s, template: s + " = ?", reason: "free variable: no equation pins it", source: "kernel.plan" }; });
    var order = [];
    if (conflicts && !conflicts.ok) order.push("resolve conflicts");
    if (units && !units.ok) order.push("fix dimensions");
    if (free.length) order.push("close free variables");
    if (measurements.length) order.push("measure or fix weak parameters");
    if (!order.length) order.push("solve and validate");
    return {
      schema: "u3ve.plan/1.0", ok: !(free.length || (units && !units.ok) || (conflicts && !conflicts.ok)),
      order: order, free: free, missing: missing, measurements: measurements,
      candidateEquations: candidateEquations, actions: actions,
      summary: order.join(" → ")
    };
  }
  function analyze(bank, opts) {
    opts = opts || {};
    var analysis = safe(function () { return U.SynthesisBank.analyze(bank); });
    var structure = safe(function () { return U.ModelGraph.analyzeBank(bank, { values: opts.values }); });
    var units = safe(function () { return U.SynthUnits.checkBank(bank); });
    var conflicts = safe(function () { return U.SynthConflicts.detect(bank); });
    var diagnosis = safe(function () { return U.SynthDiagnose.report(bank, opts); });
    var planOut = plan(bank, structure, units, conflicts, diagnosis, opts);
    var solve = null;
    if (analysis && analysis.ok && !analysis.error) {
      solve = safe(function () { return U.SynthesisSolver.solve(analysis, valuesScope(bank), { maxIterations: opts.maxIterations }); });
    }
    var discovery = null;
    if (opts.dataset && U.SynthDiscover) discovery = safe(function () { return U.SynthDiscover.discoverBank(bank, opts.dataset, opts.discovery || {}); });
    var ok = !!(analysis && analysis.ok && structure && structure.gap && structure.gap.verdict === "determined" &&
      units && units.ok && conflicts && conflicts.ok && (!solve || solve.ok));
    return {
      schema: "u3ve.kernel/1.0", ok: ok,
      bank: { id: bank && bank.id, title: bank && bank.title, symbols: analysis && analysis.counts && analysis.counts.symbols, equations: analysis && analysis.counts && analysis.counts.equations },
      layers: { analysis: analysis, structure: structure, units: units, conflicts: conflicts, diagnosis: diagnosis, solve: solve, discovery: discovery },
      plan: planOut,
      summary: planOut.summary,
      version: "u3ve.kernel/1.0"
    };
  }
  function explain(report) {
    if (!report) return "kernel report unavailable";
    var lines = ["kernel: " + (report.ok ? "closed" : "needs work") + " · " + report.summary];
    var st = report.layers && report.layers.structure;
    if (st && st.gap) lines.push("structure: " + st.gap.verdict + " · " + st.gap.summary);
    var un = report.layers && report.layers.units;
    if (un) lines.push("units: " + (un.ok ? "consistent" : un.errors.length + " error(s)"));
    var cf = report.layers && report.layers.conflicts;
    if (cf) lines.push("conflicts: " + (cf.ok ? "none" : cf.counts.conflicts + " found"));
    (report.plan && report.plan.actions || []).forEach(function (a) { if (a.severity !== "ok") lines.push("→ " + a.code + ": " + a.message); });
    return lines.join("\n");
  }
  U.SynthKernel = { analyze: analyze, plan: plan, explain: explain, version: "u3ve.kernel/1.0" };
})(typeof window !== "undefined" ? window : globalThis);
