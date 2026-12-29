/* Gate orchestration: normalize -> assemble -> units -> conflicts -> structure
   -> route. Every refusal carries {code, construct, why, unlock}; a BLOCK gate
   stops solve, a WARN gate lets it run with a certificate warning. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var SEVERITY = {
    "UNIT-CONFLICT": "BLOCK", "UNIT-MISMATCH": "BLOCK", "UNIT-SCALE-MISMATCH": "BLOCK",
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

  /* v32.5 §4.1: a literal may carry its own unit (`100 [MW]`). A sum of
     literals with incompatible units is a UNIT-MISMATCH regardless of any
     declared unit of the definition. Returns the first conflict, or null. */
  function literalUnitConflict(lits) {
    var list = Array.isArray(lits) ? lits : [];
    if (list.length < 2 || !U.NexusUnits) return null;
    var first = null;
    for (var i = 0; i < list.length; i++) {
      var u = String(list[i].unit || "").trim();
      if (!u) continue;
      if (!first) { first = list[i]; continue; }
      if (String(first.unit).trim() === u) continue;
      var ok = U.NexusUnits.compatible(first.unit, u);
      if (!ok) return refusal("UNIT-MISMATCH", first.term + "[" + first.unit + "] + " + list[i].term + "[" + u + "]",
        "a sum of literals must share one dimension: [" + first.unit + "] and [" + u + "] do not", "use one unit across the sum or split the terms",
        { equation: "" });
    }
    return null;
  }

  function unitsAudit(system) {
    var out = [];
    if (!U.NexusUnits || !system || !system.equations) return out;
    system.equations.forEach(function (e) {
      var clash = literalUnitConflict(e.literalUnits);
      if (clash) { out.push(Object.assign({}, clash, { construct: e.id, equation: e.id })); return; }
      var literalValue = /^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(String(e.rhs).trim());
      if (literalValue && e.unit) return;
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

  function problemOf(ir) {
    var frags = (ir && ir.fragments) || [];
    return {
      objectives: frags.filter(function (f) { return f.kind === "objective"; }),
      constraints: frags.filter(function (f) { return f.kind === "constraint"; }),
      declarations: frags.filter(function (f) { return f.kind === "declaration"; })
    };
  }
  function routeOf(system, structure, ir) {
    if (!structure) return { id: "refused", reason: "no structure" };
    var problem = problemOf(ir);
    if (structure.square) {
      if (system.states && system.states.length) return { id: "dae", reason: "state variables present" };
      return { id: "explicit", reason: "square explicit system" };
    }
    if (problem.objectives.length && problem.declarations.length) {
      var text = problem.objectives.map(function (f) { return (f.lhs || "") + "=" + (f.rhs || ""); }).join(" ");
      var integer = problem.declarations.some(function (d) { return /integer|binary|int\b/i.test(JSON.stringify(d)); });
      var quadratic = /\^\s*2|\*\s*[A-Za-z_][A-Za-z0-9_]*\s*\*/.test(text);
      return { id: integer ? "milp" : quadratic ? "qp" : "lp", reason: "underdetermined system with objective and declaration", problem: problem };
    }
    if (problem.objectives.length) return { id: "refused", reason: "objective without declaration", problem: problem };
    return { id: "refused", reason: "structure is not square" };
  }

  function capRefusals(ir) {
    var out = [];
    var caps = [["CAP-COMPONENTS", "components", 120], ["CAP-CONNECTIONS", "connections", 240], ["CAP-FRAGMENTS", "fragments", 400], ["CAP-DATASETS", "datasets", 80]];
    caps.forEach(function (c) {
      var n = (ir && ir[c[1]] || []).length;
      if (n > c[2]) out.push(refusal(c[0], c[1], n + " exceeds the limit " + c[2], "remove entries or move data to an external file"));
    });
    return out;
  }
  function indexSetRefusals(ir) {
    var out = [];
    ((ir && ir.fragments) || []).forEach(function (f) {
      var sets = f.indexSets || (f.provenance && f.provenance.indexSets);
      if (!sets) return;
      var product = 1;
      Object.keys(sets).forEach(function (k) { product *= Math.max(1, Number(sets[k]) || 1); });
      if (product > 64) out.push(refusal("INDEX-SET-CAP", "eq:" + f.id, "index product " + product + " exceeds 64", "narrow the fleet or split the problem"));
    });
    return out;
  }
  function timeGridRefusals(mat) {
    var steps = {};
    Object.keys(mat.bindings || {}).forEach(function (target) {
      var b = mat.bindings[target] || {};
      var step = b.agg && b.agg.step;
      if (step) steps[String(step)] = (steps[String(step)] || []).concat(target);
    });
    var keys = Object.keys(steps);
    if (keys.length <= 1) return [];
    return [refusal("TIME-GRID-MISMATCH", "bindings", "bindings use different steps: " + keys.join(", "), "choose one step and resample explicitly (GAPS D1)")];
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
    capRefusals(ir).forEach(function (r) { refusals.push(r); });
    indexSetRefusals(ir).forEach(function (r) { refusals.push(r); });
    timeGridRefusals(mat).forEach(function (r) { refusals.push(r); });
    var assemblyIr = JSON.parse(JSON.stringify(ir));
    assemblyIr.fragments = (assemblyIr.fragments || []).filter(function (f) { return !["objective","declaration"].includes(f.kind); });
    var system = U.NexusAssembler ? U.NexusAssembler.assemble(assemblyIr) : null;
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
    var route = routeOf(system, structure, ir);
    if (route.problem && route.problem.objectives.length && route.problem.declarations.length) {
      var declarations = route.problem.declarations;
      var missing = declarations.filter(function (d) { var sets = d.indexSets || (d.provenance && d.provenance.indexSets); return !sets || !Object.keys(sets).length; });
      if (missing.length) refusals.push(refusal("INDEX-SET-MISSING", "decl:" + (missing[0].id || "declaration"), "a declaration has no indexSets", "name t/s/i/ell explicitly"));
    }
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
