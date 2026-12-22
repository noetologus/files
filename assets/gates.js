/* Gate orchestration: normalize -> assemble -> units -> conflicts -> structure
   -> route. Every refusal carries {code, construct, why, unlock}; a BLOCK gate
   stops solve, a WARN gate lets it run with a certificate warning. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var SEVERITY = {
    "UNIT-CONFLICT": "BLOCK", "UNIT-SCALE-MISMATCH": "BLOCK",
    "SYMBOL-CONFLICT": "BLOCK", "TARGET-NOT-FOUND": "BLOCK",
    "DOMAIN-MISMATCH": "BLOCK", "CONNECTION-NO-BUS": "BLOCK",
    "DANGLING-CONNECTION": "WARN", "ALGEBRAIC-CYCLE": "BLOCK",
    "STRUCT-OVER": "BLOCK", "STRUCT-UNDER": "INFO",
    "TIME-GRID-MISMATCH": "BLOCK", "INDEX-SET-MISSING": "BLOCK",
    "INDEX-SET-CAP": "BLOCK", "DRAFT-LLM": "BLOCK",
    "CHILD-NOT-FOUND": "BLOCK", "PIN-STATE-MISMATCH": "BLOCK",
    "PIN-STALE": "INFO", "DATASET-NOT-FOUND": "BLOCK",
    "MAPS-TO-NOT-FOUND": "BLOCK", "FIT-QUALITY": "WARN",
    "CAP-COMPONENTS": "BLOCK", "CAP-CONNECTIONS": "BLOCK",
    "CAP-FRAGMENTS": "BLOCK", "CAP-DATASETS": "BLOCK",
    "IMPORT-INVALID": "BLOCK", "SCHEMA-VERSION": "BLOCK"
  };

  function refusal(code, construct, why, unlock, extra) {
    return Object.assign({ code: code, construct: construct || "", why: why || "", unlock: unlock || "",
      severity: SEVERITY[code] || "BLOCK" }, extra || {});
  }

  function fromDiagnostic(d) {
    var map = {
      "unit.mismatch": ["UNIT-CONFLICT", "normalize the units or add an explicit conversion"],
      "unit.unknown": ["UNIT-CONFLICT", "declare the unit or use a dimensionless value"],
      "component.duplicate": ["SYMBOL-CONFLICT", "rename the component"],
      "component.type": ["DOMAIN-MISMATCH", "choose an ontology type"],
      "connection.domain": ["DOMAIN-MISMATCH", "connect ports of the same domain"],
      "connection.bus": ["CONNECTION-NO-BUS", "insert a bus between the two buses"],
      "connection.port": ["MAPS-TO-NOT-FOUND", "choose an existing port"],
      "dataset.missing": ["DATASET-NOT-FOUND", "attach the dataset file"]
    };
    var pair = map[d.code];
    if (!pair) return null;
    return refusal(pair[0], d.equation || d.component || d.dataset || d.code, d.message || d.reason || d.code, pair[1], { diagnostic: d });
  }

  function unitsAudit(system) {
    var out = [];
    if (!U.NexusUnits || !system || !system.equations) return out;
    system.equations.forEach(function (e) {
      var r = U.NexusUnits.checkEquation(e.lhs, e.rhs, system.symbols);
      if (r && r.ok === false) {
        out.push(refusal(r.code || "UNIT-CONFLICT", e.id, r.reason || "equation sides are not dimensionally compatible",
          "apply the suggested conversion as a separate op", { equation: e.id }));
      }
    });
    return out;
  }

  function structureRefusals(structure) {
    var out = [];
    if (!structure) return out;
    if (!structure.square) {
      if (structure.unmatchedEquations && structure.unmatchedEquations.length) {
        out.push(refusal("STRUCT-OVER", structure.unmatchedEquations.join(","), "more equations than unknowns",
          "remove a redundant constraint or split the layer"));
      } else {
        out.push(refusal("STRUCT-UNDER", (structure.unmatchedVariables || []).join(","), "fewer equations than unknowns",
          "declare a parameter, an objective or an extra equation"));
      }
    }
    if (structure.pantelides && structure.pantelides.highIndex) {
      out.push(refusal("ALGEBRAIC-CYCLE", "structure", "high-index DAE or an algebraic loop",
        "close the loop with an integrator/delay or split the layer", { blocks: structure.blocks }));
    }
    return out;
  }

  function routeOf(system, structure) {
    if (!structure || !structure.square) return { id: "refused", reason: "structure is not square" };
    if (system.states && system.states.length) return { id: "dae", reason: "state variables present" };
    return { id: "explicit", reason: "square explicit system" };
  }

  function draftLayers(mat) {
    return Object.keys(mat.layers || {}).filter(function (id) {
      var l = mat.layers[id];
      return l.status === "draft" && mat.enabled[id];
    });
  }

  function run(project, opts) {
    opts = opts || {};
    var mat = U.Journal.materialize(project, opts.branch, opts.commit);
    var ir = mat.ir;
    var refusals = [];
    var warnings = [];
    draftLayers(mat).forEach(function (id) {
      refusals.push(refusal("DRAFT-LLM", "layer:" + id, "draft layer is enabled but not confirmed by a human",
        "confirm the draft layer before solving", { layer: id }));
    });
    (mat.diagnostics || []).forEach(function (d) {
      if (d.code === "DANGLING-CONNECTION") { warnings.push(refusal("DANGLING-CONNECTION", d.construct, d.why, d.unlock)); return; }
      var r = fromDiagnostic(d);
      if (!r && SEVERITY[d.code]) r = refusal(d.code, d.construct || d.equation || d.component, d.why || d.message || d.code, d.unlock || "inspect the operation");
      if (r) (r.severity === "WARN" ? warnings : refusals).push(r);
    });
    var system = U.NexusAssembler ? U.NexusAssembler.assemble(ir) : null;
    if (!system) {
      refusals.push(refusal("SCHEMA-VERSION", "ir", "Nexus assembler is not loaded", "load assets/nexus/assembler.js"));
      return { ok: false, refusals: refusals, warnings: warnings, materialized: mat, route: { id: "refused" } };
    }
    unitsAudit(system).forEach(function (r) { refusals.push(r); });
    var structure = U.NexusStructure ? U.NexusStructure.analyze(system) : null;
    var conflicts = U.NexusConflicts ? U.NexusConflicts.detect(system, structure) : { count: 0, items: [] };
    (conflicts.items || []).forEach(function (c) {
      var ids = Array.isArray(c.ids) ? c.ids.join(",") : (c.ids || c.target || c.construct || c.code);
      if (c.code === "conflict.overdetermined") refusals.push(refusal("STRUCT-OVER", ids, c.message, "remove a redundant equation"));
      else if (c.code === "conflict.underdetermined") refusals.push(refusal("STRUCT-UNDER", Array.isArray(c.variables) ? c.variables.join(",") : (c.variables || ids), c.message, "declare the missing inputs"));
      else if (c.code === "conflict.unit") refusals.push(refusal("UNIT-CONFLICT", ids, c.message, "normalize units"));
      else if (c.code === "conflict.dataset") refusals.push(refusal("DATASET-NOT-FOUND", ids, c.message, "attach the dataset"));
      else refusals.push(refusal("SYMBOL-CONFLICT", ids, c.message, "rename or namespace the definition"));
    });
    structureRefusals(structure).forEach(function (r) { refusals.push(r); });
    var route = routeOf(system, structure);
    var stateHash = U.Hash ? U.Hash.stateHash({ ir: ir, interface: mat.interface, pins: mat.pins }) : null;
    var seen = {};
    refusals = refusals.filter(function (r) {
      var key = r.code + "|" + r.construct;
      if (seen[key]) return false;
      seen[key] = 1;
      return true;
    });
    return {
      ok: !refusals.some(function (r) { return r.severity === "BLOCK"; }) && route.id !== "refused",
      refusals: refusals, warnings: warnings, materialized: mat, system: system, structure: structure,
      conflicts: conflicts, route: route, stateHash: stateHash,
      units: refusals.filter(function (r) { return /^UNIT-/.test(r.code); }).length ? "FAIL" : "OK"
    };
  }

  function assertNoRefusals(result) {
    var blocked = (result.refusals || []).filter(function (r) { return r.severity === "BLOCK"; });
    return blocked.length ? blocked : null;
  }

  U.Gates = { SEVERITY: SEVERITY, refusal: refusal, run: run, assertNoRefusals: assertNoRefusals,
    unitsAudit: unitsAudit, routeOf: routeOf };
})(typeof window !== "undefined" ? window : globalThis);
