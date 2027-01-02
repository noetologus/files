/* OPE adapter — the only place the basket calls the ontological processor.
   The engine is loaded as U3VE.OPE (browser) or by require() in Node tests.
   The adapter never edits the engine, never invents a type and never upgrades a
   status: it only normalises the Atlas node, calls OPE, and compacts the report
   for storage. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var A = {};

  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function str(x) { return x == null ? "" : String(x); }
  function engine() {
    if (U.OPE && typeof U.OPE.position === "function") return U.OPE;
    if (typeof process !== "undefined" && process.versions && process.versions.node && typeof require === "function") {
      try { U.OPE = require("../../ope_engine_v03.js"); return U.OPE; } catch (e) {}
    }
    return null;
  }
  A.registry = function (reg) { return reg || U.BasisRegistryData || null; };

  A.normalizeNode = function (node) {
    var n = JSON.parse(JSON.stringify(node || {}));
    if (!n.sub && n.t === "задача") n.sub = "задача";
    if (!Array.isArray(n.math)) n.math = [];
    if (!Array.isArray(n.series)) n.series = [];
    if (!Array.isArray(n.tags)) n.tags = [];
    return n;
  };

  A.compact = function (pos) {
    if (!pos) return null;
    var sig = pos.signature || {};
    var al = pos.alignment || {};
    var ddd = pos.ddd || {};
    var qs = pos.questions || {};
    return {
      schema: pos.schema || "ope.positioning/0.1",
      record_id: pos.record_id || null,
      title: pos.title || "",
      status: pos.status || null,
      errors: pos.errors || 0,
      engine: pos.engine || null,
      diagnostics: (pos.diagnostics || []).map(function (d) {
        return { code: d.code, rule: d.rule, severity: d.severity, ref: d.ref, msg: d.msg };
      }),
      signature: {
        dims: sig.dims || {}, klir: sig.klir == null ? null : sig.klir,
        time: sig.time || null, uncertainty: sig.uncertainty || null,
        features: sig.features || null
      },
      ddd: {
        objects: (ddd.objects || []).map(function (o) {
          return { id: o.id, rule: o.rule, type: o.type, name: o.name, participants: o.participants || [], mechanism: o.mechanism, status: o.status, reading: o.reading };
        }),
        loops: ddd.loops || null, by_type: ddd.by_type || null
      },
      alignment: {
        patterns: (al.patterns || []).map(function (p) {
          return { id: p.id, name: p.name, status: p.status, score: p.score, missing: p.missing || [], theories: p.theories || [], questions: p.questions || "" };
        }),
        theories: (al.theories || []).map(function (t) {
          return { id: t.id, name: t.name, families: t.families || "", status: t.status, score: t.score, hard: t.hard || [], answers: t.answers || "", assumptions: t.assumptions || "", limitations: t.limitations || "", requires: t.requires || [] };
        }),
        composition: al.composition || null
      },
      questions: {
        count: qs.count == null ? (qs.questions || []).length : qs.count,
        questions: (qs.questions || []).slice(0, 80).map(function (q) {
          return { id: q.id, trigger: q.trigger, text: q.text, target: q.target, unlocks: q.unlocks || [], priority: q.priority, rule: q.rule, dim: q.dim, ddd: q.ddd };
        })
      }
    };
  };

  A.positionNode = function (node, reg) {
    var OPE = engine();
    if (!OPE) return fail("E-OPE", "OPE engine is not loaded");
    var r = A.registry(reg);
    if (!r || !r.ufkb || !r.prb || !r.patterns) return fail("E-REG", "Dual-basis registry is not loaded");
    var n = A.normalizeNode(node);
    try {
      var rec = OPE.fromAtlasNode(n);
      var units = U.BasisUnits ? U.BasisUnits.enrichRecord(rec, n) : null;
      var pos = OPE.position(rec, r);
      return { ok: true, record: rec, positioning: A.compact(pos), units: units, raw: pos };
    } catch (e) {
      return fail("E-OPE", "OPE failed: " + str(e && e.message || e));
    }
  };

  A.applyToInstance = function (inst, node, reg) {
    var res = A.positionNode(node, reg);
    if (!res.ok) return res;
    inst.record = res.record;
    inst.positioning = res.positioning;
    inst.unitEvidence = res.units ? { schema: res.units.schema, filled: res.units.filled, skipped: res.units.skipped } : null;
    return { ok: true, record: res.record, positioning: res.positioning, units: res.units };
  };

  A.positionInstance = function (inst, catalog, reg) {
    var node = null;
    (catalog || []).some(function (x) { if ((x.i || x.nodeId) === inst.canonical.nodeId) { node = x; return true; } return false; });
    if (!node) return fail("E-NODE", "Node not found in catalog: " + inst.canonical.nodeId);
    return A.applyToInstance(inst, node, reg);
  };

  A.nodeIndex = function (catalog) {
    var map = Object.create(null);
    (catalog || []).forEach(function (n) { map[n.i || n.nodeId] = n; });
    return map;
  };

  A.diagnostics = function (pos) {
    var list = pos && pos.diagnostics || [];
    return {
      hard: list.filter(function (d) { return d.severity === "error" && d.rule !== "T6"; }),
      open: list.filter(function (d) { return d.severity === "error" && d.rule === "T6"; }),
      warnings: list.filter(function (d) { return d.severity === "warning"; }),
      info: list.filter(function (d) { return d.severity === "info"; })
    };
  };

  A.topTheories = function (pos, n) {
    var th = pos && pos.alignment && pos.alignment.theories || [];
    return th.filter(function (t) { return t.status !== "INCOMPATIBLE"; }).slice(0, n || 8);
  };
  A.topPatterns = function (pos, n) {
    var p = pos && pos.alignment && pos.alignment.patterns || [];
    return p.filter(function (x) { return x.status !== "EXCLUDED"; }).slice(0, n || 8);
  };

  U.BasisOPE = A;
  if (typeof module !== "undefined" && module.exports) module.exports = A;
})(typeof window !== "undefined" ? window : globalThis);
