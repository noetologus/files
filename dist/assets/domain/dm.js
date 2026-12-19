/* Dulmage–Mendelsohn decomposition (TZ v21 §6.2).
   Equations and variables are a bipartite graph. Maximum matching names the
   structurally determined part; strongly connected components name the blocks;
   unmatched variables are exposed as `free`, never as an error. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function unique(list) { var seen = Object.create(null), out = []; (list || []).forEach(function (x) { if (x != null && !seen[x]) { seen[x] = 1; out.push(String(x)); } }); return out; }

  function hopcroftKarp(eqIds, adj, varIds) {
    var pairU = Object.create(null), pairV = Object.create(null), dist = Object.create(null);
    var queue = [], INF = 1e9;
    function bfs() {
      queue = []; var found = false;
      eqIds.forEach(function (u) {
        if (!pairU[u]) { dist[u] = 0; queue.push(u); } else dist[u] = INF;
      });
      for (var qi = 0; qi < queue.length; qi++) {
        var u = queue[qi];
        (adj[u] || []).forEach(function (v) {
          var pu = pairV[v];
          if (!pu) found = true;
          else if (dist[pu] === INF) { dist[pu] = dist[u] + 1; queue.push(pu); }
        });
      }
      return found;
    }
    function dfs(u) {
      for (var i = 0; i < (adj[u] || []).length; i++) {
        var v = adj[u][i], pu = pairV[v];
        if (!pu || (dist[pu] === dist[u] + 1 && dfs(pu))) {
          pairU[u] = v; pairV[v] = u; return true;
        }
      }
      dist[u] = INF; return false;
    }
    while (bfs()) eqIds.forEach(function (u) { if (!pairU[u]) dfs(u); });
    return { pairU: pairU, pairV: pairV, size: Object.keys(pairU).length };
  }

  function tarjan(nodes, edges) {
    var index = 0, stack = [], on = Object.create(null), idx = Object.create(null), low = Object.create(null), comps = [];
    function strong(v) {
      idx[v] = low[v] = index++; stack.push(v); on[v] = 1;
      (edges[v] || []).forEach(function (w) {
        if (idx[w] == null) { strong(w); low[v] = Math.min(low[v], low[w]); }
        else if (on[w]) low[v] = Math.min(low[v], idx[w]);
      });
      if (low[v] === idx[v]) {
        var comp = [], x;
        do { x = stack.pop(); on[x] = 0; comp.push(x); } while (x !== v);
        comps.push(comp.sort());
      }
    }
    nodes.forEach(function (v) { if (idx[v] == null) strong(v); });
    return comps;
  }

  function decompose(equations, variables) {
    var eqs = (equations || []).map(function (e, i) { return { id: String(e.id || ("e" + (i + 1))), vars: unique(e.vars || e.variables || []), signature: e.signature || "" }; });
    var vars = unique(variables || eqs.reduce(function (a, e) { return a.concat(e.vars); }, []));
    if (!eqs.length) return { blocks: [], dof_total: 0, equations: 0, variables: vars.length, matching: 0 };
    var adj = Object.create(null), vset = Object.create(null);
    vars.forEach(function (v) { vset[v] = 1; });
    eqs.forEach(function (e) { adj[e.id] = e.vars.filter(function (v) { return vset[v]; }); });
    var match = hopcroftKarp(eqs.map(function (e) { return e.id; }), adj, vars);
    var pairU = match.pairU, pairV = match.pairV;
    var nodes = [], edges = Object.create(null);
    function addEdge(a, b) { (edges[a] = edges[a] || []).push(b); (edges[b] = edges[b] || []); }
    eqs.forEach(function (e) {
      var en = "e:" + e.id; nodes.push(en);
      adj[e.id].forEach(function (v) {
        var vn = "v:" + v; nodes.push(vn);
        if (pairU[e.id] === v) addEdge(vn, en); else addEdge(en, vn);
      });
    });
    vars.forEach(function (v) { if (!nodes.some(function (n) { return n === "v:" + v; })) nodes.push("v:" + v); });
    nodes = unique(nodes);
    /* Weakly connected components are the DM blocks for a rectangular system:
       an unmatched variable belongs to the same structural block as the equations
       it can influence, even when the alternating path has no directed cycle. */
    var parent = Object.create(null);
    function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
    function union(a, b) { a = find(a); b = find(b); if (a !== b) parent[b] = a; }
    nodes.forEach(function (n) { parent[n] = n; });
    eqs.forEach(function (e) { adj[e.id].forEach(function (v) { union("e:" + e.id, "v:" + v); }); });
    var groups = Object.create(null);
    nodes.forEach(function (n) { var r = find(n); (groups[r] = groups[r] || []).push(n); });
    var blocks = [];
    Object.keys(groups).sort().forEach(function (root, ci) {
      var comp = groups[root];
      var eIds = comp.filter(function (n) { return n.indexOf("e:") === 0; }).map(function (n) { return n.slice(2); });
      if (!eIds.length) return;
      var vIds = comp.filter(function (n) { return n.indexOf("v:") === 0; }).map(function (n) { return n.slice(2); });
      var free = vIds.filter(function (v) { return !pairV[v]; });
      var rank = eIds.filter(function (id) { return pairU[id]; }).length;
      /* Identical rows are redundant: a matching can pair both to different variables,
         but the system still has one independent row. A caller that knows the formula
         supplies `signature`; absent it, structural rank stays the matching size. */
      var seenSig = Object.create(null), duplicates = 0;
      eIds.forEach(function (id) {
        var sig = (eqs.filter(function (e) { return e.id === id; })[0] || {}).signature || "";
        if (sig) { if (seenSig[sig]) duplicates++; else seenSig[sig] = 1; }
      });
      rank = Math.max(0, rank - duplicates);
      var kind = eIds.length > rank ? "over" : vIds.length > rank ? "under" : "square";
      blocks.push({
        id: "dm" + (ci + 1), kind: kind, equations: eIds.sort(), variables: vIds.sort(), free: free.sort(),
        rank: rank
      });
    });
    /* A component with no equations but variables is not a block; those variables
       are free in the empty system and remain visible through dof_total. */
    var totalFree = blocks.reduce(function (a, b) { return a + b.free.length; }, 0);
    var blockOfEq = Object.create(null);
    blocks.forEach(function (b) { b.equations.forEach(function (id) { blockOfEq[id] = b.id; }); });
    var dag = Object.create(null), indeg = Object.create(null);
    blocks.forEach(function (b) { dag[b.id] = []; indeg[b.id] = 0; });
    eqs.forEach(function (e) {
      var from = blockOfEq[e.id];
      e.vars.forEach(function (v) {
        var target = null;
        blocks.forEach(function (b) { if (b.variables.indexOf(v) >= 0 && b.id !== from) target = b.id; });
        if (target && dag[from].indexOf(target) < 0) { dag[from].push(target); indeg[target]++; }
      });
    });
    var order = [], ready = blocks.filter(function (b) { return indeg[b.id] === 0; }).map(function (b) { return b.id; }).sort();
    while (ready.length) {
      var id = ready.shift(); order.push(id);
      (dag[id] || []).slice().sort().forEach(function (to) { if (--indeg[to] === 0) { ready.push(to); ready.sort(); } });
    }
    blocks.sort(function (a, b) { return (order.indexOf(a.id) - order.indexOf(b.id)) || a.id.localeCompare(b.id); });
    return { blocks: blocks, dof_total: totalFree, equations: eqs.length, variables: vars.length, matching: match.size, order: order };
  }

  U.DM = { decompose: decompose, hopcroftKarp: hopcroftKarp, tarjan: tarjan };
})(typeof window !== "undefined" ? window : globalThis);
