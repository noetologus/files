/* U3VE Mathesis · causal layer.
   Converts labelled domain edges into a signed directed graph, finds feedback
   loops, separates stocks/flows/constraints, and ranks leverage points. It is
   deliberately conservative: a verb is not a proof of causation, so every edge
   keeps its evidence and confidence. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function signOf(rel) {
    if (["definition","composition"].includes(rel.mechanism)) return 0;
    if (rel.mechanism === "constraint") return -1;
    // A negated sentence is not a reliable polarity cue: keep the edge unsigned
    // unless a caller supplies an explicit non-prose warrant.
    if (!rel.warrant && /(^|\s)(не|not|no)\s+\S/i.test(String(rel.sentence || ""))) return 0;
    if (rel.polarity > 0) return 1;
    if (rel.polarity < 0) return -1;
    /* An association is not a sign. The old default of +1 turned every
       "relates" edge into evidence for L4, which made the gate look passed on
       text that never stated a direction. */    return 0;
  }
  function roleOf(cls) {
    if (!cls) return "entity";
    if (cls.type === "Stock") return "stock";
    if (cls.type === "Flow") return "flow";
    if (cls.type === "Constraint") return "constraint";
    if (cls.type === "Goal") return "goal";
    if (cls.type === "Quantity") return "quantity";
    if (cls.type === "Agent") return "agent";
    if (cls.type === "Asset") return "asset";
    return "entity";
  }

  function build(ontology, graph, opts) {
    opts = opts || {};
    var classes = ontology.classes || {};
    var nodes = Object.keys(classes).sort();
    var edges = (ontology.relations || []).map(function (r) {
      return {
        id: r.id, from: r.from, to: r.to, verb: r.verb,
        mechanism: r.mechanism, sign: signOf(r), confidence: r.confidence || 0.6,
        evidence: r.evidence, sentence: r.sentence
      };
    }).filter(function (e) {
      if (e.from !== e.to) return true;
      var ev = String(e.evidence || "");
      return !!(U.MathesisLexicon && U.MathesisLexicon.isRecurrent && U.MathesisLexicon.isRecurrent(ev));
    });
    var out = Object.create(null), inn = Object.create(null);
    nodes.forEach(function (id) { out[id] = []; inn[id] = []; });
    edges.forEach(function (e) {
      if (!out[e.from] || !inn[e.to]) return;
      out[e.from].push(e); inn[e.to].push(e);
    });
    Object.keys(out).forEach(function (id) {
      out[id].sort(function (a, b) { return b.sign - a.sign || a.to.localeCompare(b.to) || a.verb.localeCompare(b.verb); });
      inn[id].sort(function (a, b) { return a.from.localeCompare(b.from) || a.verb.localeCompare(b.verb); });
    });

    function loops(maxLen) {
      maxLen = maxLen || 8;
      var found = [], seen = Object.create(null);
      nodes.forEach(function (start) {
        var path = [start], pathEdges = [], onPath = Object.create(null);
        onPath[start] = 1;
        (function walk(cur) {
          if (path.length > maxLen) return;
          out[cur].forEach(function (e) {
            if (e.to === start && path.length >= 2) {
              var key = path.slice().sort().join("|");
              if (!seen[key]) {
                seen[key] = 1;
                var loopEdges = pathEdges.concat([e]);
                var sign = loopEdges.reduce(function (p, x) { return p * x.sign; }, 1);
                found.push({
                  id: "loop" + (found.length + 1), nodes: path.slice(), edges: loopEdges,
                  length: path.length, sign: sign,
                  polarity: sign > 0 ? "reinforcing" : (sign < 0 ? "balancing" : "unsigned"),
                  confidence: Math.min.apply(null, loopEdges.map(function (x) { return x.confidence; }))
                });
              }
              return;
            }
            if (onPath[e.to] || path.length >= maxLen) return;
            onPath[e.to] = 1; path.push(e.to); pathEdges.push(e);
            walk(e.to);
            pathEdges.pop(); path.pop(); delete onPath[e.to];
          });
        })(start);
      });
      found.sort(function (a, b) { return a.length - b.length || a.nodes.join("|").localeCompare(b.nodes.join("|")); });
      return found.slice(0, 40);
    }

    var cyc = loops(opts.maxLoopLength || 8);
    var incoming = {}, outgoing = {};
    nodes.forEach(function (id) { incoming[id] = inn[id].length; outgoing[id] = out[id].length; });
    var exogenous = nodes.filter(function (id) { return incoming[id] === 0 && outgoing[id] > 0; });
    var sinks = nodes.filter(function (id) { return outgoing[id] === 0 && incoming[id] > 0; });
    var leverage = nodes.map(function (id) {
      var cls = classes[id];
      return {
        id: id, label: cls.label, type: cls.type, role: roleOf(cls),
        in: incoming[id], out: outgoing[id],
        score: outgoing[id] * 2 - incoming[id] + (["Goal","Constraint"].includes(cls.type) ? 2 : 0),
        reason: cls.type === "Stock" ? "stock: accumulation and inertia"
          : cls.type === "Flow" ? "flow: rate lever"
          : cls.type === "Constraint" ? "rule/constraint: changes the feasible set"
          : cls.type === "Goal" ? "goal: changes the objective"
          : "network position"
      };
    }).sort(function (a, b) { return b.score - a.score || a.id.localeCompare(b.id); });

    var byRole = { stock: [], flow: [], constraint: [], goal: [], quantity: [], agent: [], asset: [], entity: [] };
    nodes.forEach(function (id) { byRole[roleOf(classes[id])].push(id); });

    return {
      schema: "u3ve.causal/1.0", nodes: nodes, edges: edges,
      out: out, in: inn, loops: cyc,
      exogenous: exogenous, sinks: sinks, leverage: leverage, byRole: byRole,
      counts: {
        nodes: nodes.length, edges: edges.length, positive: edges.filter(function (e) { return e.sign > 0; }).length,
        negative: edges.filter(function (e) { return e.sign < 0; }).length,
        unsigned: edges.filter(function (e) { return e.sign === 0; }).length,
        loops: cyc.length, reinforcing: cyc.filter(function (l) { return l.polarity === "reinforcing"; }).length,
        balancing: cyc.filter(function (l) { return l.polarity === "balancing"; }).length
      },
      ok: edges.length > 0,
      diagnostics: edges.length ? [] : [{ severity: "warn", code: "causal.no-edges", message: "No causal edges: add sentences of the form 'A increases/decreases/limits B'." }]
    };
  }

  U.MathesisCausal = { build: build, signOf: signOf, roleOf: roleOf, version: "u3ve.causal/1.0" };
})(typeof window !== "undefined" ? window : globalThis);
