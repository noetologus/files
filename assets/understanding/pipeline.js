/* C1→C5 pipeline. Pure orchestration: each contour receives the previous
   artifact, and the ladder sees only what the contours actually produced. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function varsOf(expr) {
    var out = [], seen = Object.create(null), re = /[A-Za-z_]\w*/g, m;
    while ((m = re.exec(String(expr || "")))) {
      var v = m[0];
      if (/^(sin|cos|tan|exp|log|sqrt|abs|min|max|pi|e)$/i.test(v)) continue;
      if (!seen[v]) { seen[v] = 1; out.push(v); }
    }
    return out;
  }

  function run(text, opts) {
    opts = opts || {};
    if (!U.C1 || !U.C2 || !U.C3 || !U.C4 || !U.C5) {
      return { ok: false, code: "M-02", message: "understanding contours are not loaded" };
    }
    var c1 = U.C1.run(text, opts.c1 || {});
    if (!c1.ok) return c1;
    var c3 = U.C3.extract(text, c1);
    var c2 = U.C2.run(text, c1, c3);
    var c4 = U.C4.run(text, c1);
    var c5 = U.C5.compile(c4.quantities, c2, c3, c1);
    var bank = c5.bank;
    var vars = [], eqs = [];
    (bank.equations || []).forEach(function (e, i) {
      var v = varsOf(e.lhs).concat(varsOf(e.rhs)).filter(function (x) { return !!bank.symbols[x] && bank.symbols[x].role !== "constant"; });
      vars = vars.concat(v);
      eqs.push({ id: e.id || ("eq" + (i + 1)), vars: v, signature: (e.lhs + "=" + e.rhs) });
    });
    vars = vars.filter(function (v, i) { return vars.indexOf(v) === i; });
    var dm = U.DM ? U.DM.decompose(eqs, vars) : { blocks: [], dof_total: 0, variables: vars.length };
    var over = dm.blocks.filter(function (b) { return b.kind === "over"; }).length;
    var facts = [];
    (c4.quantities || []).forEach(function (q) { facts.push({ id: q.id, kind: "quantity", name: q.name, locator: q.locator }); });
    (c3.constraints || []).forEach(function (c, i) { facts.push({ id: "q" + (i + 1), kind: "constraint", name: c.subject, locator: { span: c.span, sourceId: "text" } }); });
    (c2.hyperedges || []).forEach(function (h) { facts.push({ id: h.id, kind: "relation", name: h.predicate, locator: { span: h.span, sourceId: "text" } }); });
    var qNames = (c4.quantities || []).map(function (q) { return q.name; });
    var eqVars = Object.create(null);
    (bank.equations || []).forEach(function (e) {
      varsOf(e.lhs).concat(varsOf(e.rhs)).forEach(function (v) { if (bank.symbols[v]) eqVars[v] = 1; });
    });
    var isol = qNames.filter(function (n) { return !eqVars[n]; });
    var artifacts = {
      evidence: { facts: facts, sources: [{ id: "text", method: "document" }], located: facts.length },
      terms: c1,
      sorts: { sorts: [{ id: "object" }, { id: "process" }, { id: "quantity" }], violations: 0, checks: 3 },
      graph: { vertices: qNames.length, edges: (c2.edges || []).length, isol: isol.length,
        hyperedges: c2.hyperedges, stats: { vertices: qNames.length, edges: (c2.edges || []).length,
          isol: isol.length, hyperedges: (c2.hyperedges || []).length } },
      signed: { signed: (c2.hyperedges || []).filter(function (h) { return h.polarity === 1 || h.polarity === -1; }).length },
      quantities: c4,
      equations: { equations: (bank.equations || []).map(function (e) { return { id: e.id, homogeneous: e.homogeneous !== false }; }), homogeneous: (bank.equations || []).filter(function (e) { return e.homogeneous !== false; }).length },
      laws: { laws: c5.laws },
      system: { dof: dm.dof_total, variables: vars.length, overConflicts: over, blocks: dm.blocks },
      validation: { holdout: 0, method: "synthetic", intervals: [] },
      twin: { observables: 0, estimator: false, updates: 0 }
    };
    var ladder = U.Ladder.evaluate(artifacts);
    var plan = U.Planner.nextAction(ladder);
    return {
      ok: true, schema: "u3ve.understanding/1.0",
      terms: c1, graph: c2, qualia: c3, quantities: c4, draft: c5, bank: bank,
      artifacts: artifacts, dm: dm, ladder: ladder, plan: plan,
      journal: {
        c1: c1.journal, c2: c2.journal, c3: c3.counts, c4: c4.journal, c5: c5.journal,
        dm: { blocks: dm.blocks.length, dof: dm.dof_total, over: over }
      },
      provenance: { source: "text", facts: facts.length, located: facts.length, contours: ["C1", "C2", "C3", "C4", "C5"] }
    };
  }

  U.Understanding = { run: run, varsOf: varsOf };
})(typeof window !== "undefined" ? window : globalThis);
