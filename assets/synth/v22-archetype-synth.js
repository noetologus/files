/* V22 archetype synthesis core. It is loaded by synthesis.html and by the
   command-line wrapper; the page is the primary user path. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCHEMA = "u3ve.v22.archetype-synthesis/1.0";

  function finite(v) { return typeof v === "number" && isFinite(v); }
  function round(v, n) {
    if (!finite(v)) return null;
    var p = Math.pow(10, n == null ? 9 : n);
    return Math.round(v * p) / p;
  }
  function safeName(s) {
    return String(s || "series").replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "series";
  }
  function stats(series) {
    var points = (series.points || []).filter(function (p) { return p && finite(Number(p.v)); });
    var values = points.map(function (p) { return Number(p.v); });
    var n = values.length;
    if (!n) throw new Error("series " + (series.id || series.label) + " has no finite points");
    var sum = values.reduce(function (a, b) { return a + b; }, 0);
    var mean = sum / n;
    var variance = values.reduce(function (a, v) { return a + (v - mean) * (v - mean); }, 0) / n;
    var std = Math.sqrt(variance);
    var cv = mean === 0 ? null : std / Math.abs(mean);
    var xs = points.map(function (p) { return p.x; }).filter(function (x) { return x != null; });
    return {
      id: series.id,
      code: series.label || series.id,
      label: series.label || series.id,
      unit: series.unit || "",
      points: n,
      mean: round(mean),
      std: round(std),
      cv: round(cv),
      time: xs.length ? { start: xs[0], end: xs[xs.length - 1] } : null
    };
  }
  function unitOf(dataset) {
    var field = (dataset.fields || []).filter(function (f) { return f.role === "measure" || f.unit; })[0];
    return field ? (field.unit || "") : "";
  }
  function build(opts) {
    opts = opts || {};
    var data = opts.data || U.V22Data;
    if (!data) throw new Error("V22 data layer is not loaded");
    if (!U.Deriver || typeof U.Deriver.deriveFromBank !== "function") throw new Error("V22 requires Deriver");
    var registry = data.archetypes, bank = data.bank, bindingsFile = data.bindings;
    var archetypeId = opts.archetypeId || "A60";
    var nodeId = opts.nodeId || "G45G_FR_solar";
    var archetype = (registry.archetypes || []).filter(function (a) { return a.id === archetypeId; })[0];
    if (!archetype) throw new Error("archetype " + archetypeId + " is not in the registry");
    if ((archetype.node_ids || []).indexOf(nodeId) < 0) {
      throw new Error("node " + nodeId + " is not a member of " + archetypeId);
    }
    var bindings = (bindingsFile.bindings || []).filter(function (b) { return b.archetype === archetypeId; });
    var aggregate = bindings.filter(function (b) { return b.dataset && b.axis && b.op; })[0];
    if (!aggregate) throw new Error("archetype " + archetypeId + " has no aggregate binding");
    var dataset = (bank.datasets || []).filter(function (d) { return d.id === aggregate.dataset; })[0];
    if (!dataset) throw new Error("binding dataset " + aggregate.dataset + " is absent from the value-bank");
    var series = (dataset.series || []).map(stats);
    var units = series.map(function (s) { return s.unit; }).filter(function (u) { return !!u; });
    var uniqueUnits = units.filter(function (u, i) { return units.indexOf(u) === i; });
    var unitUnknown = series.filter(function (s) { return !s.unit; }).length;
    var expectedUnit = unitOf(dataset);
    var derived = U.Deriver.deriveFromBank([dataset], {});
    var identity = (derived.relations || []).filter(function (r) { return r.kind === "family-sum"; })[0];
    if (!identity) throw new Error("Deriver did not certify a family-sum identity for " + dataset.id);
    var equations = series.filter(function (s) { return s.code !== "TOTAL"; }).map(function (s) {
      return {
        id: "cv_" + safeName(s.code),
        lhs: "cv_" + safeName(s.code),
        rhs: "std_" + safeName(s.code) + " / abs(mean_" + safeName(s.code) + ")",
        value: s.cv,
        unit: "1",
        source: "A60 binding: " + aggregate.dataset + " axis=" + aggregate.axis + " op=" + aggregate.op
      };
    });
    var checks = {
      nodeInArchetype: true,
      bindingResolved: true,
      deriverIdentity: true,
      unitsKnown: unitUnknown === 0,
      unitsConsistent: uniqueUnits.length <= 1 && (uniqueUnits.length === 0 || uniqueUnits[0] === expectedUnit),
      allCvFinite: equations.every(function (e) { return finite(e.value); })
    };
    return {
      schema: SCHEMA,
      status: Object.keys(checks).every(function (k) { return checks[k]; }) ? "ok" : "blocked",
      archetype: {
        id: archetype.id,
        formulas: archetype.formulas,
        titles: archetype.titles,
        nodes: archetype.nodes,
        formula: archetype.formula_tex ? archetype.formula_tex[0] : ""
      },
      node: nodeId,
      binding: {
        archetype: aggregate.archetype,
        variable: aggregate.variable,
        dataset: aggregate.dataset,
        axis: aggregate.axis,
        op: aggregate.op,
        expected_dim: aggregate.expected_dim,
        why: aggregate.why,
        resolution: dataset.temporal && dataset.temporal.resolution || "",
        time: dataset.temporal || null
      },
      unit_provenance: {
        dataset: dataset.id,
        expected_unit: expectedUnit,
        series_units: uniqueUnits,
        unknown_units: unitUnknown,
        source: dataset.source || null
      },
      series: series,
      equations: equations,
      deriver: {
        status: derived.status,
        summary: derived.summary,
        identities: (derived.relations || []).map(function (r) {
          return { relation: r.relation, kind: r.kind, certified: r.certified, unit: r.unit, observations: r.observations, max_abs_residual: r.max_abs_residual };
        }),
        applied: true
      },
      checks: checks
    };
  }
  U.V22 = { build: build, SCHEMA: SCHEMA, defaultArchetype: "A60", defaultNode: "G45G_FR_solar" };
})(typeof window !== "undefined" ? window : globalThis);
