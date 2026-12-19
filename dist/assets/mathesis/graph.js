/* U3VE Mathesis · sparse structure graph.
   The ontology is treated as a sparse object graph: entities are nodes, verbs
   are labelled edges, and the same data is exposed as adjacency lists and a
   coordinate matrix. Everything is deterministic and bounded. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function build(ontology, opts) {
    opts = opts || {};
    var classes = ontology.classes || {};
    var nodes = Object.keys(classes).sort();
    var index = Object.create(null);
    nodes.forEach(function (id, i) { index[id] = i; });
    var adj = Object.create(null), rev = Object.create(null);
    nodes.forEach(function (id) { adj[id] = []; rev[id] = []; });
    var coo = [], seen = Object.create(null);
    (ontology.relations || []).forEach(function (r) {
      if (!classes[r.from] || !classes[r.to]) return;
      var key = r.from + "\u0000" + r.to + "\u0000" + r.verb;
      if (seen[key]) { seen[key].weight++; return; }
      var e = { from: r.from, to: r.to, verb: r.verb, mechanism: r.mechanism, polarity: r.polarity, weight: 1, id: r.id };
      seen[key] = e; coo.push(e);
      adj[r.from].push(e);
      rev[r.to].push(e);
    });
    Object.keys(adj).forEach(function (k) {
      adj[k].sort(function (a, b) { return b.weight - a.weight || a.to.localeCompare(b.to) || a.verb.localeCompare(b.verb); });
    });

    var degree = {}, inDegree = {}, outDegree = {};
    nodes.forEach(function (id) {
      outDegree[id] = adj[id].reduce(function (n, e) { return n + e.weight; }, 0);
      inDegree[id] = rev[id].reduce(function (n, e) { return n + e.weight; }, 0);
      degree[id] = outDegree[id] + inDegree[id];
    });

    /* Deterministic PageRank over the undirected projection. Damping and
       iteration count are fixed so two runs produce byte-identical output. */
    var n = nodes.length || 1, rank = {}, damping = 0.85, iterations = 20;
    nodes.forEach(function (id) { rank[id] = 1 / n; });
    for (var it = 0; it < iterations; it++) {
      var next = {}, dangling = 0;
      nodes.forEach(function (id) { next[id] = (1 - damping) / n; });
      nodes.forEach(function (id) {
        var total = 0;
        adj[id].forEach(function (e) { total += e.weight; });
        if (!total) { dangling += rank[id]; return; }
        adj[id].forEach(function (e) { next[e.to] += damping * rank[id] * e.weight / total; });
      });
      nodes.forEach(function (id) { next[id] += damping * dangling / n; });
      rank = next;
    }

    function components() {
      var seen = Object.create(null), out = [];
      nodes.forEach(function (start) {
        if (seen[start]) return;
        var queue = [start], comp = [];
        seen[start] = 1;
        while (queue.length) {
          var id = queue.shift(); comp.push(id);
          adj[id].forEach(function (e) { if (!seen[e.to]) { seen[e.to] = 1; queue.push(e.to); } });
          rev[id].forEach(function (e) { if (!seen[e.from]) { seen[e.from] = 1; queue.push(e.from); } });
        }
        comp.sort();
        out.push(comp);
      });
      out.sort(function (a, b) { return b.length - a.length || a[0].localeCompare(b[0]); });
      return out;
    }

    function cycles(maxLen) {
      maxLen = maxLen || 7;
      var found = [], seen = Object.create(null);
      nodes.forEach(function (start) {
        var path = [start], edges = [], onPath = Object.create(null);
        onPath[start] = 1;
        (function walk(cur) {
          if (path.length > maxLen) return;
          adj[cur].forEach(function (e) {
            if (e.to === start && path.length >= 2) {
              var key = path.slice().sort().join("|") + "|" + edges.map(function (x) { return x.id; }).sort().join(",");
              if (!seen[key]) {
                seen[key] = 1;
                found.push({ nodes: path.slice(), edges: edges.concat([e]), length: path.length });
              }
              return;
            }
            if (onPath[e.to] || path.length >= maxLen) return;
            onPath[e.to] = 1; path.push(e.to); edges.push(e);
            walk(e.to);
            edges.pop(); path.pop(); delete onPath[e.to];
          });
        })(start);
      });
      found.sort(function (a, b) { return a.length - b.length || a.nodes.join("|").localeCompare(b.nodes.join("|")); });
      return found.slice(0, 40);
    }

    var comps = components();
    var cyc = cycles(opts.maxCycleLength || 7);
    var top = nodes.slice().sort(function (a, b) { return rank[b] - rank[a] || degree[b] - degree[a] || a.localeCompare(b); }).slice(0, 12);
    var bridges = [];
    coo.forEach(function (e) {
      /* A cheap bridge proxy: an edge whose endpoints lose their only direct
         link when removed. Exact bridge finding is O(V+E) and unnecessary for
         a report that already exposes components. */
      var only = adj[e.from].length === 1 && rev[e.to].length === 1;
      if (only) bridges.push({ from: e.from, to: e.to, verb: e.verb });
    });
    bridges.sort(function (a, b) { return a.from.localeCompare(b.from) || a.to.localeCompare(b.to); });

    return {
      schema: "u3ve.structuregraph/1.0", nodes: nodes, index: index,
      edges: coo, adjacency: adj, reverse: rev,
      matrix: { rows: nodes.length, cols: nodes.length, nnz: coo.length, entries: coo.map(function (e) { return { i: index[e.from], j: index[e.to], w: e.weight }; }) },
      degree: degree, inDegree: inDegree, outDegree: outDegree, pagerank: rank,
      top: top, components: comps, cycles: cyc, bridges: bridges,
      counts: {
        nodes: nodes.length, edges: coo.length, components: comps.length, cycles: cyc.length,
        density: nodes.length > 1 ? coo.length / (nodes.length * (nodes.length - 1)) : 0,
        isolated: comps.filter(function (c) { return c.length === 1; }).length
      },
      ok: nodes.length > 0 && coo.length > 0
    };
  }

  function toDot(graph) {
    var lines = ["digraph mathesis {"];
    graph.nodes.forEach(function (id) { lines.push('  "' + id + '";'); });
    graph.edges.forEach(function (e) { lines.push('  "' + e.from + '" -> "' + e.to + '" [label="' + e.verb + '"];'); });
    lines.push("}");
    return lines.join("\n");
  }

  U.MathesisGraph = { build: build, toDot: toDot, version: "u3ve.structuregraph/1.0" };
})(typeof window !== "undefined" ? window : globalThis);
