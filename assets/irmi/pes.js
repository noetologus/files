/* IRMI P0.1 — PES scaffold.
   This is a deterministic research aid, not a claim that a found basis is the
   unique truth. It reuses problem records; it does not rebuild Ensemble. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var IRMI = U.IRMI = U.IRMI || {};
  function arr(v) { return Array.isArray(v) ? v : []; }
  function key(x) { return String(x == null ? "" : x); }
  function relations(problems) {
    var out = [], by = function (field) {
      var m = Object.create(null);
      arr(problems).forEach(function (p) { arr(p[field]).forEach(function (x) { (m[key(x)] = m[key(x)] || []).push(p.id); }); });
      return m;
    };
    ["resources", "constraints", "data_gaps", "requirements"].forEach(function (field) {
      var m = by(field);
      Object.keys(m).forEach(function (k) { if (m[k].length > 1) out.push({ kind: "SHARED_" + field.toUpperCase(), ref: k, problems: m[k].slice().sort() }); });
    });
    return out.sort(function (a, b) { return (a.kind + a.ref).localeCompare(b.kind + b.ref); });
  }
  function minimumBasis(candidates, opts) {
    opts = opts || {};
    var items = arr(candidates).map(function (c) {
      return { id: key(c.id), covers: arr(c.covers).map(key).sort(), cost: c.cost == null ? 1 : Number(c.cost),
        evidence: arr(c.evidence).map(key), effect: c.effect == null ? 0 : Number(c.effect), unresolved: c.unresolved == null ? 0 : Number(c.unresolved) };
    });
    var target = arr(opts.target).map(key), uncovered = target.length ? target.slice() : null, selected = [];
    while (items.length) {
      var best = null;
      items.forEach(function (c) {
        var gain = c.covers.filter(function (x) { return !uncovered || uncovered.indexOf(x) >= 0; }).length;
        var score = gain - (opts.costWeight == null ? 0.01 : Number(opts.costWeight)) * c.cost + (opts.effectWeight == null ? 0 : Number(opts.effectWeight)) * c.effect;
        if (gain <= 0 && uncovered) return;
        if (!best || score > best.score) best = { c: c, score: score, gain: gain };
      });
      if (!best || (uncovered && best.gain === 0)) break;
      selected.push(best.c.id); items = items.filter(function (c) { return c.id !== best.c.id; });
      if (uncovered) uncovered = uncovered.filter(function (x) { return best.c.covers.indexOf(x) < 0; });
      if (!uncovered) break;
    }
    var covered = Object.create(null); selected.forEach(function (id) {
      var c = candidates.filter(function (x) { return key(x.id) === id; })[0];
      arr(c && c.covers).forEach(function (x) { covered[x] = 1; });
    });
    return { selected: selected, covered: Object.keys(covered).sort(), uncovered: uncovered || [], target: target,
      note: "greedy deterministic research aid; not a proof of a unique minimum basis" };
  }
  function activeDiscovery(questions, opts) {
    opts = opts || {};
    return arr(questions).map(function (q, i) {
      var cost = q.cost == null ? 1 : Number(q.cost);
      var gain = q.expectedReduction != null ? Number(q.expectedReduction) : (q.priority != null ? Number(q.priority) : 0);
      return { id: key(q.id), question: key(q.question), cost: cost, expectedReduction: gain,
        value: cost > 0 ? gain / cost : null, rank: i };
    }).sort(function (a, b) { return (b.value == null ? -1 : b.value) - (a.value == null ? -1 : a.value) || a.rank - b.rank; });
  }
  IRMI.pes = { relations: relations, minimumBasis: minimumBasis, activeDiscovery: activeDiscovery };
})(typeof window !== "undefined" ? window : globalThis);
