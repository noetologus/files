/* Conceptual Aggregation Layer — registry, alignment, boundary ledger (v32 §3-§5).
   Pure: no DOM, no clock, no network, no eval. The layer answers one question
   before any structural compilation: do these models mean the same thing at the
   points where they are glued? It never mutates the IR; decisions are returned as
   journal ops (`align`, `assume`, `concept-map`) and replayed by the journal. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function registry() {
    return (U.CONCEPTS && Array.isArray(U.CONCEPTS.concepts)) ? U.CONCEPTS : { concepts: [], portMap: {} };
  }
  function byId(id) { return registry().concepts.filter(function (c) { return c.id === id; })[0] || null; }
  function diag(code, severity, target, why, unlock) {
    return { code: code, severity: severity || "WARN", target: target || "", why: why || "", unlock: unlock || "" };
  }

  /* Resolve the concept of a port. An explicit `concept` on the port wins; the
     registry's portMap is next; anything else is SEM-UNMAPPED rather than a guess. */
  function conceptOf(componentType, portId, port) {
    if (port && port.concept) return { id: port.concept, source: "explicit", confidence: 1 };
    var mapped = registry().portMap[String(componentType) + "." + String(portId)];
    if (mapped) return { id: mapped, source: "registry", confidence: 1 };
    if (port && port.domain) {
      var guess = registry().concepts.filter(function (c) { return c.domain === port.domain && c.quantityKind === (port.kind === "bus" ? "potential" : "power"); })[0];
      if (guess) return { id: guess.id, source: "inferred", confidence: 0.5 };
    }
    return { id: null, source: "unmapped", confidence: 0 };
  }

  /* Two ports may be glued only if the registry allows the pair, or if they carry
     the same concept. A sign flip is a declared transform, not a warning. */
  function couple(pa, pb) {
    var a = pa && pa.id ? byId(pa.id) : null, b = pb && pb.id ? byId(pb.id) : null;
    if (!pa || !pa.id || !pb || !pb.id) {
      return { ok: false, diagnostics: [diag("SEM-UNMAPPED", "BLOCK", (pa && pa.id) || (pb && pb.id) || "port", "one side has no canonical concept", "map the port in assets/data/concepts.json or declare concept on the interface")] };
    }
    if (!a || !b) {
      return { ok: false, diagnostics: [diag("SEM-UNMAPPED", "BLOCK", pa.id + "|" + pb.id, "concept is not in the registry", "add the concept to the registry and version it")] };
    }
    if (a.id === b.id) return { ok: true, transform: a.transform || "identity" };
    if ((a.couplesWith || []).indexOf(b.id) < 0 && (b.couplesWith || []).indexOf(a.id) < 0) {
      return { ok: false, diagnostics: [diag("SEM-CONCEPT-MISMATCH", "BLOCK", a.id + "|" + b.id,
        "'" + a.label + "' cannot meet '" + b.label + "' (" + a.domain + " vs " + b.domain + ")",
        "insert a converter that declares the transform, or align the model to the canonical concept")] };
    }
    var out = { ok: true, transform: "identity" };
    // A load draws, a generator injects: gluing either to a bus is a real sign
    // transform, not a warning about units.
    var bidirectional = function (c) { return c.signConvention === "bidirectional"; };
    if (a.signConvention !== b.signConvention && !bidirectional(a) && !bidirectional(b)) out.transform = "sign-flip";
    out.diagnostics = [];
    if (out.transform === "sign-flip") {
      out.diagnostics.push(diag("SEM-SIGN-TRANSFORM", "INFO", a.id + "|" + b.id, "sign conventions differ, so the glue flips the sign", "no action if the transform is declared"));
    }
    return out;
  }

  /* Alignment table: every interface (or every port when no interface exists) of
     every child, resolved against the canonical registry. */
  function align(children) {
    var rows = [], gates = [];
    (children || []).forEach(function (child) {
      var alias = child.alias || child.id || "child";
      var ports = child.interface && child.interface.length ? child.interface : collectPorts(child.model);
      (ports || []).forEach(function (port) {
        var concept = conceptOf(port.type || port.componentType, port.port || port.id, port);
        rows.push({ alias: alias, port: port.port || port.id, childConcept: concept.id, canonical: concept.id, confidence: concept.confidence, source: concept.source, transform: (concept.id && byId(concept.id) ? byId(concept.id).transform : null) || "identity" });
        if (!concept.id) {
          gates.push(diag("SEM-UNMAPPED", "BLOCK", alias + ":" + (port.port || port.id), "the port has no canonical concept, so its meaning cannot be checked", "declare concept on the interface or extend the registry"));
        }
      });
    });
    return { schema: "u3ve.alignment/1.0", rows: rows, gates: gates,
      unmapped: gates.filter(function (g) { return g.code === "SEM-UNMAPPED"; }).length,
      confidence: rows.length ? rows.reduce(function (s, r) { return s + r.confidence; }, 0) / rows.length : 0 };
  }

  function collectPorts(model) {
    var out = [];
    if (!model || !U.NexusOntology) return out;
    (model.components || []).forEach(function (c) {
      (U.NexusOntology.portsOf(c) || []).forEach(function (p) {
        out.push({ id: c.id + "." + p.id, port: p.id, componentType: c.type, type: c.type, domain: p.domain, kind: p.kind, unit: p.flow || p.unit || null, concept: p.concept });
      });
    });
    return out;
  }

  /* Boundary ledger: what a child claims is inside, outside and exogenous, plus
     the assumptions its model rests on. */
  function ledger(child) {
    var model = child.model || { components: [] };
    var inside = [], exogenous = [];
    (model.components || []).forEach(function (c) {
      (U.NexusOntology ? U.NexusOntology.portsOf(c) : []).forEach(function (p) {
        var concept = conceptOf(c.type, p.id, p).id;
        var entry = { component: c.id, port: p.id, concept: concept, domain: p.domain };
        var meta = concept && byId(concept);
        if (meta && meta.boundaryRole === "exogenous") exogenous.push(entry); else inside.push(entry);
      });
    });
    return { alias: child.alias || child.id || "child",
      boundary: { inside: inside, outside: child.outside || [], exogenous: exogenous },
      assumptions: (child.assumptions || []).slice() };
  }

  var ASSUMPTION_KINDS = { lossless: "efficiency", lossy: "efficiency", linear: "linearity", nonlinear: "linearity", dispatch: "timeScale", averaged: "timeScale", instantaneous: "timeScale" };

  /* Reconcile boundaries and assumptions across children. */
  function reconcile(children) {
    var gates = [], ledgers = (children || []).map(ledger);
    var byKind = {};
    ledgers.forEach(function (l) {
      l.assumptions.forEach(function (a) {
        var kind = ASSUMPTION_KINDS[a.kind] || a.kind;
        (byKind[kind] = byKind[kind] || []).push({ alias: l.alias, kind: a.kind, value: a.value, evidence: a.evidence || null });
      });
    });
    // Categorical assumptions (lossless vs lossy, dispatch vs averaged) conflict by
    // their kind; numeric ones conflict by value.
    var CATEGORICAL = { efficiency: 1, linearity: 1, timeScale: 1 };
    Object.keys(byKind).forEach(function (kind) {
      var values = {};
      byKind[kind].forEach(function (row) {
        var token = CATEGORICAL[kind] ? String(row.kind) : String(row.value);
        values[token] = row;
      });
      if (Object.keys(values).length > 1) {
        var code = kind === "timeScale" ? "TIME-SEMANTICS-MISMATCH" : "ASSUMPTION-CONFLICT";
        gates.push(diag(code, kind === "timeScale" ? "BLOCK" : "WARN", kind,
          "children disagree on " + kind + ": " + Object.keys(values).join(" vs "),
          kind === "timeScale" ? "resample explicitly and record the transform" : "choose one assumption or add a transform with evidence"));
      }
    });
    // Time semantics are compared inside one quantity kind: a bus potential is
    // instantaneous while the flow through it is a dispatch average, and that is
    // normal. Mixing dispatch and averaged *flows* in one aggregate is not.
    var timeByGroup = {};
    ledgers.forEach(function (l) {
      (l.boundary.inside || []).concat(l.boundary.exogenous || []).forEach(function (e) {
        var meta = e.concept && byId(e.concept);
        if (!meta) return;
        var group = meta.domain + "/" + meta.quantityKind;
        (timeByGroup[group] = timeByGroup[group] || {})[meta.timeSemantics] = 1;
      });
    });
    Object.keys(timeByGroup).forEach(function (group) {
      var semantics = Object.keys(timeByGroup[group]);
      if (semantics.length > 1) {
        gates.push(diag("TIME-SEMANTICS-MISMATCH", "BLOCK", group,
          group + " mixes " + semantics.join(" and ") + " semantics", "resample the slower model or declare a time transform"));
      }
    });
    var exo = {};
    ledgers.forEach(function (l) { l.boundary.exogenous.forEach(function (e) { (exo[e.concept] = exo[e.concept] || []).push(l.alias); }); });
    Object.keys(exo).forEach(function (concept) {
      if (exo[concept].length > 1) {
        // INFO, not WARN: two children importing the same external grid is normal
        // until the aggregate reclassifies that import as internal (M2).
        gates.push(diag("BOUNDARY-EXOGENOUS-SHARED", "INFO", concept,
          "the same exogenous concept is imported by " + exo[concept].join(", "), "make it internal to one child or split the import"));
      }
    });
    return { schema: "u3ve.ledger/1.0", ledgers: ledgers, gates: gates };
  }

  /* Journal ops for the decisions, so alignment is replayable and reviewable. */
  function opsFor(result, layer) {
    var ops = [];
    (result && result.rows || []).forEach(function (row) {
      ops.push({ op: "concept-map", layer: layer || "L1", target: "iface:" + row.alias + "." + row.port,
        payload: { alias: row.alias, port: row.port, concept: row.canonical, confidence: row.confidence, transform: row.transform },
        source: { module: "semantic", actor: "human" } });
    });
    return ops;
  }

  U.Semantic = {
    SCHEMA: "u3ve.alignment/1.0",
    registry: registry, byId: byId, conceptOf: conceptOf, couple: couple, align: align,
    ledger: ledger, reconcile: reconcile, opsFor: opsFor,
    GATES: ["SEM-UNMAPPED", "SEM-CONCEPT-MISMATCH", "SEM-SIGN-TRANSFORM", "ASSUMPTION-CONFLICT", "TIME-SEMANTICS-MISMATCH", "BOUNDARY-EXOGENOUS-SHARED"]
  };
})(typeof window !== "undefined" ? window : globalThis);
