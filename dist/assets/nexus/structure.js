/* U3VE Nexus structural analysis.
   Bipartite matching, Dulmage-Mendelsohn classification, a structural
   Pantelides pass (differentiation count / high-index diagnosis), Tarjan SCC
   and BLT blocks. It works on the equation graph only; no expression is
   evaluated here. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function unknownIds(system) {
    var out = [];
    Object.keys(system.symbols).forEach(function (id) {
      var s = system.symbols[id];
      if (s.role === "parameter" || s.role === "input" || s.role === "time" || s.role === "constant") return;
      if (s.role === "state") return; // states are known from integration
      out.push(id);
    });
    return out;
  }
  function adjacency(system, unknowns) {
    var index = Object.create(null);
    unknowns.forEach(function (id, i) { index[id] = i; });
    return system.equations.map(function (e) {
      return (e.vars || []).map(function (v) { return index[v]; }).filter(function (i) { return i != null; });
    });
  }
  function maximumMatching(adj, nVars) {
    var matchVar = new Array(nVars).fill(-1), matchEq = new Array(adj.length).fill(-1);
    function tryKuhn(e, seen) {
      var list = adj[e];
      for (var i = 0; i < list.length; i++) {
        var v = list[i];
        if (seen[v]) continue;
        seen[v] = 1;
        if (matchVar[v] < 0 || tryKuhn(matchVar[v], seen)) {
          matchVar[v] = e; matchEq[e] = v; return true;
        }
      }
      return false;
    }
    for (var e = 0; e < adj.length; e++) tryKuhn(e, new Array(nVars).fill(0));
    return { matchVar: matchVar, matchEq: matchEq };
  }
  function dm(system, unknowns, adj, matchVar, matchEq) {
    var nE = adj.length, nV = unknowns.length;
    var reachE = new Array(nE).fill(false), reachV = new Array(nV).fill(false);
    var queue = [];
    // Unmatched equations: over-constrained side.
    for (var e = 0; e < nE; e++) if (matchEq[e] < 0) { reachE[e] = true; queue.push({ t: "e", i: e }); }
    // Unmatched variables: under-constrained side.
    for (var v = 0; v < nV; v++) if (matchVar[v] < 0) { reachV[v] = true; queue.push({ t: "v", i: v }); }
    while (queue.length) {
      var cur = queue.shift();
      if (cur.t === "e") {
        adj[cur.i].forEach(function (vi) { if (!reachV[vi]) { reachV[vi] = true; queue.push({ t: "v", i: vi }); } });
      } else {
        var me = matchVar[cur.i];
        if (me >= 0 && !reachE[me]) { reachE[me] = true; queue.push({ t: "e", i: me }); }
      }
    }
    return {
      over: reachE.map(function (x, i) { return x ? system.equations[i].id : null; }).filter(Boolean),
      under: reachV.map(function (x, i) { return x ? unknowns[i] : null; }).filter(Boolean)
    };
  }
  function tarjan(system, matchVar, unknowns) {
    var n = system.equations.length;
    // Build equation -> provider equation edges from the matching.
    var varIndex = Object.create(null);
    unknowns.forEach(function (id, i) { varIndex[id] = i; });
    var deps = system.equations.map(function (e, ei) {
      var out = [];
      (e.vars || []).forEach(function (v) {
        var vi = varIndex[v];
        if (vi == null) return;
        var p = matchVar[vi];
        if (p != null && p >= 0 && p !== ei) out.push(p);
      });
      return out;
    });
    var index = 0, indices = new Array(n).fill(-1), low = new Array(n).fill(0), on = new Array(n).fill(false), stack = [], comps = [];
    function strong(v) {
      indices[v] = low[v] = index++;
      stack.push(v); on[v] = true;
      deps[v].forEach(function (w) {
        if (indices[w] < 0) { strong(w); low[v] = Math.min(low[v], low[w]); }
        else if (on[w]) low[v] = Math.min(low[v], indices[w]);
      });
      if (low[v] === indices[v]) {
        var comp = [], w;
        do { w = stack.pop(); on[w] = false; comp.push(w); } while (w !== v);
        comps.push(comp);
      }
    }
    for (var i = 0; i < n; i++) if (indices[i] < 0) strong(i);
    return comps;
  }
  function analyze(system) {
    var unknowns = unknownIds(system);
    var adj = adjacency(system, unknowns);
    var match = maximumMatching(adj, unknowns.length);
    var unmatchedEq = [], unmatchedVar = [];
    for (var e = 0; e < system.equations.length; e++) if (match.matchEq[e] < 0) unmatchedEq.push(system.equations[e].id);
    for (var v = 0; v < unknowns.length; v++) if (match.matchVar[v] < 0) unmatchedVar.push(unknowns[v]);
    var square = system.equations.length === unknowns.length && unmatchedEq.length === 0 && unmatchedVar.length === 0;
    var decomposition = dm(system, unknowns, adj, match.matchVar, match.matchEq);
    var states = system.states || [];
    var derivativeIds = Object.create(null);
    states.forEach(function (s) { derivativeIds[s.derivative] = 1; });
    var derivativeEqs = system.equations.filter(function (e) { return e.kind === "differential" || e.derivative; });
    var differentiated = [];
    var highIndex = states.some(function (s) { return !derivativeIds[s.derivative]; }) || derivativeEqs.length < states.length;
    // A structural Pantelides pass: if an unmatched equation contains a state,
    // it must be differentiated. We record the structural index rather than
    // pretending to differentiate the expression symbolically.
    if (unmatchedEq.length) {
      unmatchedEq.forEach(function (id) {
        var eq = system.equations.filter(function (x) { return x.id === id; })[0];
        if (eq && (eq.vars || []).some(function (v) { return system.symbols[v] && system.symbols[v].role === "state"; })) {
          differentiated.push(id);
        }
      });
      if (differentiated.length) highIndex = true;
    }
    var comps = tarjan(system, match.matchVar, unknowns);
    var blocks = comps.slice().reverse().map(function (c, i) {
      return { id: "blt" + (i + 1), size: c.length, equations: c.map(function (x) { return system.equations[x].id; }) };
    });
    var diagnostics = [];
    if (!square) {
      diagnostics.push({ severity: "warn", code: "structure.non-square", message: "The system is " + (unmatchedEq.length ? "over" : "under") + "determined: " + system.equations.length + " equations, " + unknowns.length + " unknowns." });
    }
    if (highIndex) diagnostics.push({ severity: "warn", code: "structure.high-index", message: "A high-index DAE or a state without a derivative equation was detected. Only index-1 semi-explicit systems are solved in v13." });
    if (unmatchedEq.length) diagnostics.push({ severity: "warn", code: "structure.unmatched-equations", message: "Unmatched equations: " + unmatchedEq.join(", ") });
    if (unmatchedVar.length) diagnostics.push({ severity: "warn", code: "structure.unmatched-variables", message: "Unmatched variables: " + unmatchedVar.join(", ") });
    return {
      ok: square && !highIndex, square: square,
      equations: system.equations.length, unknowns: unknowns.length,
      unknownIds: unknowns, match: match, unmatchedEquations: unmatchedEq, unmatchedVariables: unmatchedVar,
      dm: decomposition, pantelides: { differentiated: differentiated, index: 1 + differentiated.length, highIndex: highIndex, derivativeEquations: derivativeEqs.length },
      blocks: blocks, diagnostics: diagnostics
    };
  }
  U.NexusStructure = { analyze: analyze, unknownIds: unknownIds, maximumMatching: maximumMatching };
})(window);
