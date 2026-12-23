/* Deterministic X-RAY layout for the v30 workbench.

   The graph is bipartite: equations on one side, symbols on the other. Columns
   follow BLT blocks, rows are barycentres of four passes, and ties are broken
   by id. The seed is the stateHash, so two machines draw the same picture. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function arr(v) { return Array.isArray(v) ? v : []; }
  function sanitize(id) { var s = String(id == null ? "" : id).replace(/[^A-Za-z0-9_]/g, "_"); return !s || /^[0-9]/.test(s) ? "c_" + s : s; }
  function nodeId(kind, id) { return kind + ":" + id; }

  function positions(layout) {
    var nodes = arr(layout && layout.nodes);
    var minRow = nodes.reduce(function (m, n) { return Math.min(m, n.row); }, Infinity);
    var pos = {};
    nodes.forEach(function (n) { pos[n.id] = { x: 100 + n.column * 180, y: 16 + (n.row - minRow) * 22 }; });
    /* Barycentre rows may collide after rounding. Keep every label on its own
       column at least one text line apart; zoom only changes the group matrix. */
    var byColumn = {};
    nodes.forEach(function (n) { (byColumn[n.column] = byColumn[n.column] || []).push(n); });
    Object.keys(byColumn).forEach(function (column) {
      byColumn[column].sort(function (a, b) { return pos[a.id].y - pos[b.id].y || (a.id < b.id ? -1 : 1); });
      var last = -Infinity;
      byColumn[column].forEach(function (n) {
        pos[n.id].y = Math.max(pos[n.id].y, last + 18);
        last = pos[n.id].y;
      });
    });
    return pos;
  }
  function layout(system, structure, opts) {
    opts = opts || {};
    system = system || { equations: [], symbols: {} };
    structure = structure || { blocks: [], match: { matchEq: [], matchVar: [] }, unknownIds: [] };
    var mat = opts.materialized || null;
    var origin = mat && mat.origin || {};
    var diff = opts.diff || [];
    var changed = Object.create(null);
    diff.forEach(function (d) { if (d && d.address) changed[d.address] = d.kind || "changed"; });

    var eqs = arr(system.equations);
    var symIds = Object.keys(system.symbols || {}).sort();
    var blockOf = Object.create(null), eqBlock = Object.create(null);
    arr(structure.blocks).forEach(function (b, i) {
      arr(b.equations).forEach(function (id) { eqBlock[id] = i; });
    });
    var eqIndex = Object.create(null);
    eqs.forEach(function (e, i) { eqIndex[e.id] = i; });
    var varIndex = Object.create(null);
    arr(structure.unknownIds).forEach(function (id, i) { varIndex[id] = i; });

    var nodes = [], edges = [];
    eqs.forEach(function (e, i) {
      var status = "matched";
      if (structure.unmatchedEquations && structure.unmatchedEquations.indexOf(e.id) >= 0) status = "over";
      var block = eqBlock[e.id] == null ? arr(structure.blocks).length : eqBlock[e.id];
      var originRow = origin["eq:" + e.id];
      var layer = originRow && originRow.stack && originRow.stack.length ? originRow.stack[originRow.stack.length - 1].layer : "L0";
      nodes.push({ id: nodeId("eq", e.id), kind: "eq", key: e.id, label: e.id, column: block, row: i,
        status: status, layer: layer, target: "eq:" + e.id, vars: arr(e.vars).slice(), fidelity: originRow && originRow.stack && originRow.stack.length ? originRow.stack[originRow.stack.length - 1].fidelity : "L0",
        change: changed["eq:" + e.id] || null, text: (e.lhs || "") + " = " + (e.rhs || "") });
      arr(e.vars).forEach(function (v) { edges.push([nodeId("eq", e.id), nodeId("sym", v)]); });
    });
    symIds.forEach(function (id, i) {
      var s = system.symbols[id] || {};
      var status = "matched";
      if (structure.unmatchedVariables && structure.unmatchedVariables.indexOf(id) >= 0) status = "under";
      if (s.role === "parameter" || s.role === "input" || s.role === "time" || s.role === "constant") status = "known";
      var incident = edges.filter(function (e) { return e[1] === nodeId("sym", id); }).map(function (e) { return eqIndex[e[0].slice(3)]; }).filter(function (n) { return n != null; });
      var column = incident.length ? Math.min.apply(null, incident.map(function (n) { return eqs[n] ? (eqBlock[eqs[n].id] == null ? arr(structure.blocks).length : eqBlock[eqs[n].id]) : 0; })) : arr(structure.blocks).length;
      var originRow = origin["comp:" + (s.component || "") + ".param:" + (s.quantity || "")] || null;
      var local = id, prefix = s.component ? sanitize(s.component) + "_" : "";
      if (prefix && id.indexOf(prefix) === 0) local = id.slice(prefix.length);
      var target = "sym:" + id;
      if (s.component && s.role === "parameter") target = "comp:" + s.component + ".param:" + local;
      else if (s.component && s.role === "state") target = "comp:" + s.component + ".param:" + local + "0";
      nodes.push({ id: nodeId("sym", id), kind: "sym", key: id, label: s.label || id, column: column, row: i,
        status: status, role: s.role || "", unit: s.unit || "", target: target, layer: originRow && originRow.stack && originRow.stack.length ? originRow.stack[originRow.stack.length - 1].layer : "L0",
        change: changed["sym:" + id] || null });
    });

    /* Four barycentre passes; equation rows pull to their symbols and back. */
    var rows = {};
    nodes.forEach(function (n) { rows[n.id] = n.row; });
    for (var pass = 0; pass < (opts.passes || 4); pass++) {
      var next = {};
      nodes.forEach(function (n) {
        var neigh = edges.filter(function (e) { return e[0] === n.id || e[1] === n.id; }).map(function (e) { return rows[e[0] === n.id ? e[1] : e[0]]; });
        next[n.id] = neigh.length ? neigh.reduce(function (a, b) { return a + b; }, 0) / neigh.length : rows[n.id];
      });
      rows = next;
    }
    nodes.forEach(function (n) { n.row = Math.round(rows[n.id] * 1000) / 1000; });
    nodes.sort(function (a, b) {
      return a.column - b.column || a.row - b.row || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
    var cols = Math.max.apply(null, [0].concat(nodes.map(function (n) { return n.column + 1; })));
    var rowVals = nodes.map(function (n) { return n.row; });
    var rowsCount = rowVals.length ? Math.max.apply(null, rowVals) - Math.min.apply(null, rowVals) + 1 : 0;
    return {
      schema: "u3ve.xray/1.0", seed: opts.seed || (mat && U.Hash ? U.Hash.stateHash({ ir: mat.ir, interface: mat.interface, pins: mat.pins }) : null),
      nodes: nodes, edges: edges, columns: cols, rows: rowsCount,
      counts: {
        equations: eqs.length, symbols: symIds.length,
        matchedEquations: arr(structure.match && structure.match.matchEq).filter(function (x) { return x >= 0; }).length,
        matchedSymbols: arr(structure.match && structure.match.matchVar).filter(function (x) { return x >= 0; }).length,
        over: arr(structure.unmatchedEquations).length, under: arr(structure.unmatchedVariables).length,
        blocks: arr(structure.blocks).length
      },
      diff: diff.slice()
    };
  }

  function filter(layout, layer) {
    if (!layer) return layout;
    var keep = {};
    layout.nodes.forEach(function (n) { if (n.layer === layer) keep[n.id] = 1; });
    var nodes = layout.nodes.filter(function (n) { return keep[n.id]; });
    var edges = layout.edges.filter(function (e) { return keep[e[0]] && keep[e[1]]; });
    return Object.assign({}, layout, { nodes: nodes, edges: edges });
  }

  function counts(layout) { return layout && layout.counts || { equations: 0, symbols: 0, over: 0, under: 0, blocks: 0 }; }

  U.Xray = { layout: layout, positions: positions, filter: filter, counts: counts, nodeId: nodeId };
})(typeof window !== "undefined" ? window : globalThis);
