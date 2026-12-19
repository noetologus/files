/* U3VE Nexus provenance and conflict diagnosis.
   A conflict is never hidden: duplicate definitions, unit mismatches,
   missing datasets and structural over/under-determination each carry a
   minimal-ish conflict set and the provenance of every participant. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function targetOf(e) {
    if (e.kind === "connection" || e.kind === "reference" || e.kind === "balance") return "";
    var lhs = String(e.lhs || "").trim();
    return /^[A-Za-z_]\w*$/.test(lhs) ? lhs : "";
  }
  function byTarget(system, ids) {
    var set = Object.create(null); (ids || []).forEach(function (id) { set[id] = 1; });
    var groups = Object.create(null);
    (system.equations || []).forEach(function (e) {
      if (ids && !set[e.id]) return;
      var t = targetOf(e);
      if (!t) return;
      (groups[t] = groups[t] || []).push(e);
    });
    return groups;
  }
  function hasDuplicate(system, ids) {
    var groups = byTarget(system, ids);
    return Object.keys(groups).some(function (t) {
      var list = groups[t];
      return list.length > 1 && list.some(function (e) { return e.rhs !== list[0].rhs; });
    });
  }
  function minimal(system, ids, predicate) {
    var current = ids.slice();
    for (var i = 0; i < ids.length; i++) {
      var trial = current.filter(function (x) { return x !== ids[i]; });
      if (trial.length && predicate(system, trial)) current = trial;
    }
    return current;
  }
  function conflict(code, message, equationIds, system, extra) {
    return Object.assign({
      code: code, message: message, equations: equationIds,
      provenance: equationIds.map(function (id) {
        var e = (system.equations || []).filter(function (x) { return x.id === id; })[0];
        return e ? { id: id, source: e.provenance && e.provenance.source, ref: e.provenance && e.provenance.ref, expression: e.lhs + " = " + e.rhs } : { id: id };
      })
    }, extra || {});
  }
  function detect(system, structure) {
    var items = [];
    var groups = byTarget(system);
    Object.keys(groups).forEach(function (t) {
      var list = groups[t];
      if (list.length < 2) return;
      var differs = list.some(function (e) { return e.rhs !== list[0].rhs; });
      if (!differs) {
        items.push(conflict("conflict.redundant", "Target '" + t + "' is defined more than once with the same right-hand side.", list.map(function (e) { return e.id; }), system));
        return;
      }
      var ids = list.map(function (e) { return e.id; });
      var mus = minimal(system, ids, hasDuplicate);
      items.push(conflict("conflict.duplicate", "Target '" + t + "' has competing definitions.", mus.length ? mus : ids, system));
    });
    (system.diagnostics || []).forEach(function (d) {
      if (d.code === "unit.mismatch" && d.equation) items.push(conflict("conflict.unit", d.message, [d.equation], system, { diagnostic: d }));
      if (d.code === "dataset.missing") items.push(conflict("conflict.dataset", d.message, d.equation ? [d.equation] : [], system, { diagnostic: d }));
    });
    if (structure) {
      if (structure.unmatchedEquations && structure.unmatchedEquations.length) items.push(conflict("conflict.overdetermined", "Unmatched equations indicate an over-determined part.", structure.unmatchedEquations, system, { structure: "over" }));
      if (structure.unmatchedVariables && structure.unmatchedVariables.length) items.push(conflict("conflict.underdetermined", "Unmatched variables indicate an under-determined part.", [], system, { variables: structure.unmatchedVariables, structure: "under" }));
    }
    return { count: items.length, items: items };
  }
  function table(system) {
    return (system.equations || []).map(function (e) {
      return {
        id: e.id, expression: e.lhs + " = " + e.rhs, kind: e.kind,
        source: e.provenance && e.provenance.source || "unknown",
        ref: e.provenance && e.provenance.ref || "",
        confidence: e.provenance && e.provenance.confidence != null ? e.provenance.confidence : 1,
        assumptions: e.assumptions || [], validity: e.validity || ""
      };
    });
  }
  U.NexusConflicts = { detect: detect, table: table, targetOf: targetOf, minimal: minimal };
})(window);
