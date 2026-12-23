/* Incremental recomputation by BLT block.

   A value-only edit touches the symbols it names; those symbols map to the
   equations that read them, and those equations map to BLT blocks. Blocks with
   an unchanged content hash are reused. A topology edit forces a fresh
   structural analysis but still reuses blocks whose hash survived. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function arr(v) { return Array.isArray(v) ? v : []; }
  function key(x) { return U.Hash ? U.Hash.canonical(x) : JSON.stringify(x); }

  function systemDiff(prev, next) {
    prev = prev || { equations: [], symbols: {} };
    next = next || { equations: [], symbols: {} };
    var a = prev.symbols || {}, b = next.symbols || {};
    var changed = [], added = [], removed = [];
    Object.keys(b).forEach(function (id) {
      if (!a[id]) added.push(id);
      else if (key(a[id]) !== key(b[id])) changed.push(id);
    });
    Object.keys(a).forEach(function (id) { if (!b[id]) removed.push(id); });
    var ae = {}, be = {};
    arr(prev.equations).forEach(function (e) { ae[e.id] = e; });
    arr(next.equations).forEach(function (e) { be[e.id] = e; });
    var eqChanged = [], eqAdded = [], eqRemoved = [];
    Object.keys(be).forEach(function (id) {
      if (!ae[id]) eqAdded.push(id);
      else if (key(ae[id]) !== key(be[id])) eqChanged.push(id);
    });
    Object.keys(ae).forEach(function (id) { if (!be[id]) eqRemoved.push(id); });
    return {
      changedSymbols: changed.sort(), addedSymbols: added.sort(), removedSymbols: removed.sort(),
      changedEquations: eqChanged.sort(), addedEquations: eqAdded.sort(), removedEquations: eqRemoved.sort(),
      topologyChanged: added.length > 0 || removed.length > 0 || eqAdded.length > 0 || eqRemoved.length > 0
    };
  }

  function blockMap(structure) {
    var map = Object.create(null);
    arr(structure && structure.blocks).forEach(function (b, i) {
      arr(b.equations).forEach(function (id) { map[id] = i; });
    });
    return map;
  }

  function affectedBlocks(structure, symbols, equations) {
    var byId = blockMap(structure);
    var out = Object.create(null);
    var symSet = Object.create(null);
    arr(symbols).forEach(function (s) { symSet[s] = 1; });
    arr(structure && structure.blocks).forEach(function (b) {
      arr(b.equations).forEach(function (id) { if (arr(equations).indexOf(id) >= 0) out[byId[id]] = 1; });
    });
    arr(structure && structure.equations ? structure.equations : []).forEach(function () {});
    return Object.keys(out).map(Number).sort(function (a, b) { return a - b; });
  }

  /* Symbols are not stored in structure.blocks; map them through the equation
     variables, which is exactly the dependency edge the assembler exposes. */
  function affectedFromSystem(structure, system, symbols, equations) {
    var eqs = arr(system && system.equations);
    var eqIds = Object.create(null);
    arr(equations).forEach(function (id) { eqIds[id] = 1; });
    var symSet = Object.create(null);
    arr(symbols).forEach(function (s) { symSet[s] = 1; });
    eqs.forEach(function (e) { if (arr(e.vars).some(function (v) { return symSet[v]; })) eqIds[e.id] = 1; });
    return affectedBlocks(structure, [], Object.keys(eqIds));
  }

  function blockHash(block, system) {
    var eqs = {};
    arr(system && system.equations).forEach(function (e) { eqs[e.id] = e; });
    var body = arr(block && block.equations).map(function (id) { return eqs[id] || { id: id }; });
    var inputs = {};
    body.forEach(function (e) {
      arr(e.vars).forEach(function (v) {
        if (system && system.symbols && system.symbols[v]) inputs[v] = system.symbols[v];
      });
    });
    return U.Hash ? U.Hash.digest({ block: block.id, equations: body, inputs: inputs }) : key({ body: body, inputs: inputs });
  }

  function plan(prevSystem, nextSystem, prevStructure, nextStructure) {
    var diff = systemDiff(prevSystem, nextSystem);
    if (!prevStructure || !nextStructure) {
      return { diff: diff, topologyChanged: true, blocks: arr(nextStructure && nextStructure.blocks), reuse: [], recompute: arr(nextStructure && nextStructure.blocks).map(function (b) { return b.id; }), hashes: {} };
    }
    var affected = affectedFromSystem(nextStructure, nextSystem, diff.changedSymbols.concat(diff.addedSymbols), diff.changedEquations.concat(diff.addedEquations));
    var hashes = {}, reuse = [], recompute = [];
    arr(nextStructure.blocks).forEach(function (b, i) {
      hashes[b.id] = blockHash(b, nextSystem);
      if (!diff.topologyChanged && affected.indexOf(i) < 0) reuse.push(b.id);
      else recompute.push(b.id);
    });
    return { diff: diff, topologyChanged: diff.topologyChanged, blocks: arr(nextStructure.blocks), affected: affected, reuse: reuse, recompute: recompute, hashes: hashes };
  }

  U.Reactive = { systemDiff: systemDiff, affectedBlocks: affectedBlocks, affectedFromSystem: affectedFromSystem, blockHash: blockHash, plan: plan };
})(typeof window !== "undefined" ? window : globalThis);
