/* U3VE conflict and provenance kernel.
   Finds the contradictions a bank can carry before any solver runs:
   duplicate ids, several equations defining one target, incompatible bounds,
   contradictory equalities and unit mismatches. Every conflict names its
   equations and keeps their provenance; no conflict is inferred from a colour. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, "").replace(/[−–—]/g, "-"); }
  function constOf(expr) {
    if (!global.Expr || !global.Expr.tryCompile) return null;
    var c = global.Expr.tryCompile(expr); if (!c.ok) return null;
    try { var v = c.fn({}); return typeof v === "number" && isFinite(v) ? v : null; } catch (e) { return null; }
  }
  function prov(e) { return e && e.provenance ? e.provenance : (e && e.source ? { source: e.source } : null); }

  function detect(bank, opts) {
    opts = opts || {};
    var out = { schema: "u3ve.conflicts/1.0", ok: true, conflicts: [], counts: { equations: 0, constraints: 0, datasets: 0 } };
    if (!bank) { out.ok = false; out.error = "bank required"; return out; }
    var eqs = (bank.equations || []), cons = (bank.constraints || []);
    out.counts.equations = eqs.length; out.counts.constraints = cons.length; out.counts.datasets = (bank.datasets || []).length;

    var ids = Object.create(null);
    eqs.concat(cons).forEach(function (e) {
      if (!e || !e.id) return;
      if (!ids[e.id]) ids[e.id] = [];
      ids[e.id].push(e);
    });
    Object.keys(ids).sort().forEach(function (id) {
      if (ids[id].length > 1) out.conflicts.push({ code: "conflict.duplicate-id", severity: "error", id: id, equations: ids[id].map(function (e) { return e.id; }), provenance: ids[id].map(prov), message: "equation id '" + id + "' is declared " + ids[id].length + " times" });
    });

    var targets = Object.create(null);
    eqs.forEach(function (e) { if (e && e.target) { if (!targets[e.target]) targets[e.target] = []; targets[e.target].push(e); } });
    Object.keys(targets).sort().forEach(function (t) {
      if (targets[t].length > 1) out.conflicts.push({ code: "conflict.duplicate-target", severity: "error", target: t, equations: targets[t].map(function (e) { return e.id; }), provenance: targets[t].map(prov), message: "target '" + t + "' is defined by " + targets[t].length + " equations" });
    });

    /* Pairwise bound/equality contradictions on the same left side. */
    var groups = Object.create(null);
    cons.forEach(function (c) { var k = norm(c.lhs); if (!groups[k]) groups[k] = []; groups[k].push(c); });
    Object.keys(groups).sort().forEach(function (k) {
      var g = groups[k];
      for (var i = 0; i < g.length; i++) for (var j = i + 1; j < g.length; j++) {
        var a = g[i], b = g[j], av = constOf(a.rhs), bv = constOf(b.rhs);
        if (av == null || bv == null) continue;
        var bad = false, why = "";
        function le(x, y) { return x <= y; }
        if (a.op === "<=" && b.op === ">=" && bv > av) { bad = true; why = "[" + bv + ", " + av + "] is empty"; }
        if (a.op === ">=" && b.op === "<=" && av > bv) { bad = true; why = "[" + av + ", " + bv + "] is empty"; }
        if (a.op === "<" && b.op === ">=" && bv >= av) { bad = true; why = "no value is both < " + av + " and >= " + bv; }
        if (a.op === ">=" && b.op === "<" && av >= bv) { bad = true; why = "no value is both >= " + av + " and < " + bv; }
        if (a.op === "==" && b.op === "==" && Math.abs(av - bv) > 1e-12) { bad = true; why = "two different equalities"; }
        if (a.op === "==" && (b.op === "<=" || b.op === "<") && av > bv) { bad = true; why = "equality violates upper bound"; }
        if (a.op === "==" && (b.op === ">=" || b.op === ">") && av < bv) { bad = true; why = "equality violates lower bound"; }
        if (b.op === "==" && (a.op === "<=" || a.op === "<") && bv > av) { bad = true; why = "equality violates upper bound"; }
        if (b.op === "==" && (a.op === ">=" || a.op === ">") && bv < av) { bad = true; why = "equality violates lower bound"; }
        if (bad) out.conflicts.push({ code: "conflict.bounds", severity: "error", lhs: a.lhs, equations: [a.id, b.id], provenance: [prov(a), prov(b)], message: "constraints '" + a.id + "' and '" + b.id + "' contradict: " + why });
      }
    });

    if (U.SynthUnits && typeof U.SynthUnits.checkBank === "function") {
      var units = U.SynthUnits.checkBank(bank);
      (units.errors || []).forEach(function (u) {
        out.conflicts.push({ code: "conflict.units", severity: "error", message: u.message, source: u, equations: u.equation ? [u.equation] : [] });
      });
    }

    out.ok = out.conflicts.length === 0;
    out.counts.conflicts = out.conflicts.length;
    out.summary = out.ok ? "no contradictions found" : out.conflicts.length + " contradiction(s) found";
    return out;
  }
  function explain(rep) {
    if (!rep) return "conflicts unavailable";
    if (rep.ok) return rep.summary || "no contradictions";
    return rep.conflicts.map(function (c) { return "• " + c.code + ": " + c.message; }).join("\n");
  }
  U.SynthConflicts = { detect: detect, explain: explain, version: "u3ve.conflicts/1.0" };
})(typeof window !== "undefined" ? window : globalThis);
