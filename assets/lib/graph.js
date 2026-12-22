/* Deterministic graph helpers shared by X-RAY and reactive scheduling. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function stableUnique(list) {
    var seen = Object.create(null), out = [];
    (list || []).forEach(function (x) { if (x != null && !seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }

  /* Kahn topological sort. Ties are broken by the input order, so two runs on
     the same structure produce the same sequence on every engine. */
  function topo(nodes, edges) {
    var index = Object.create(null), out = [], indeg = Object.create(null);
    (nodes || []).forEach(function (n, i) { index[n] = i; indeg[n] = 0; });
    (edges || []).forEach(function (e) { if (indeg[e[1]] != null && indeg[e[0]] != null) indeg[e[1]]++; });
    var ready = (nodes || []).filter(function (n) { return indeg[n] === 0; });
    while (ready.length) {
      ready.sort(function (a, b) { return index[a] - index[b]; });
      var n = ready.shift();
      out.push(n);
      (edges || []).forEach(function (e) { if (e[0] === n && indeg[e[1]] != null && --indeg[e[1]] === 0) ready.push(e[1]); });
    }
    return { order: out, acyclic: out.length === (nodes || []).length, remaining: (nodes || []).filter(function (n) { return out.indexOf(n) < 0; }) };
  }

  function barycenter(rows, edges, iterations) {
    var cur = Object.assign({}, rows);
    for (var pass = 0; pass < (iterations || 4); pass++) {
      var next = {};
      Object.keys(cur).forEach(function (id) {
        var neigh = [];
        (edges || []).forEach(function (e) { if (e[0] === id) neigh.push(cur[e[1]]); else if (e[1] === id) neigh.push(cur[e[0]]); });
        next[id] = neigh.length ? neigh.reduce(function (a, b) { return a + b; }, 0) / neigh.length : cur[id];
      });
      cur = next;
    }
    return cur;
  }

  function groupBy(list, keyFn) {
    var out = Object.create(null);
    (list || []).forEach(function (x) { var k = keyFn(x); (out[k] = out[k] || []).push(x); });
    return out;
  }

  U.Graph = { stableUnique: stableUnique, topo: topo, barycenter: barycenter, groupBy: groupBy };
})(typeof window !== "undefined" ? window : globalThis);
