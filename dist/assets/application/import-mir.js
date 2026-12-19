/* ImportMIRFromS2M — the v27 bridge from the Python S2M artifact to the
   Synthesis bank. It consumes a sealed `mir` envelope, never a screenshot of
   the report. Missing dimensional verdicts are a refusal (E-DIM-FLAG), not a
   default true. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function fail(code, message, extra) {
    var out = { ok: false, code: code, message: message };
    if (extra) Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
    return out;
  }
  function locatorOf(l) {
    if (!l || typeof l !== "object") return null;
    var span = Array.isArray(l.span) ? l.span : [Number(l.start || 0), Number(l.end || 0)];
    return { span: span, sourceId: l.sourceId || "mir", quote: l.quote || "", page: l.page == null ? null : l.page, section_path: l.section_path || [] };
  }
  function normalize(mir) {
    if (!mir || mir.schema !== "u3ve.mir/1.0") return fail("E-MIR-SCHEMA", "expected u3ve.mir/1.0");
    var quantities = Array.isArray(mir.quantities) ? mir.quantities : [];
    var formulas = Array.isArray(mir.formulas) ? mir.formulas : [];
    var constraints = Array.isArray(mir.constraints) ? mir.constraints : [];
    var byId = Object.create(null);
    quantities.forEach(function (q) { var id = q.symbol || q.attribute; if (id) byId[id] = q; });
    var target = Object.create(null), constantBalance = Object.create(null), missing = [], bad = [];
    formulas.forEach(function (f) {
      if (f.homogeneous !== true && f.homogeneous !== false) { missing.push(f.lhs || f.id || "?"); return; }
      if (f.homogeneous === false) bad.push(f.lhs || f.id || "?");
      var q = byId[f.lhs];
      if (f.law_type === "balance" && q && q.value != null) constantBalance[f.lhs] = 1;
      else if (f.lhs) target[f.lhs] = 1;
    });
    if (missing.length) return fail("E-DIM-FLAG", "formula has no homogeneous verdict: " + missing[0]);
    if (bad.length) return fail("E-DIM", "formula is dimensionally non-homogeneous: " + bad[0]);

    var symbols = Object.create(null);
    quantities.forEach(function (q) {
      var id = q.symbol || q.attribute;
      if (!id) return;
      var isOutput = !!target[id];
      var isConstant = !isOutput && q.value != null;
      var s = {
        id: id, name: id, label: q.attribute || id,
        role: isOutput ? "output" : (isConstant ? "constant" : "independent"),
        value: isOutput ? null : (q.value == null ? null : Number(q.value)),
        given: !isOutput && q.value != null,
        unit: q.unit_norm || "", unit_raw: q.unit_raw || "",
        unit_known: !!q.unit_known, dimensionless_declared: !!q.dimensionless_declared,
        qualifiers: q.qualifiers || {}, grounded: !!q.grounded,
        locator: locatorOf(q.locator), source: "mir"
      };
      if (isOutput) { s.range = false; }
      else if (q.interval && q.interval.length === 2) { s.min = Number(q.interval[0]); s.max = Number(q.interval[1]); s.range = true; }
      else { s.range = false; }
      symbols[id] = s;
    });

    var equations = formulas.map(function (f, i) {
      var isConstantBalance = !!constantBalance[f.lhs];
      return {
        id: String(f.id || ("mir-eq-" + (i + 1))), lhs: f.lhs, rhs: f.rhs,
        target: isConstantBalance ? "" : (f.lhs || ""),
        kind: isConstantBalance ? "implicit" : "assignment",
        lawType: f.law_type || "closure", basis: f.basis || "mir",
        level: f.formalization_level || "M2", homogeneous: f.homogeneous,
        locator: locatorOf(f.locator), quote: f.quote || ""
      };
    });
    var bankConstraints = constraints.map(function (c, i) {
      var row = { id: String(c.id || ("mir-c" + (i + 1))), lhs: c.subject, op: c.op || "<=",
        rhs: c.bound == null ? "0" : String(c.bound), kind: c.kind || "bounded",
        unit: c.unit || "", wrt: c.wrt || null, direction: c.direction == null ? null : c.direction,
        strict: !!c.strict, quote: c.quote || "", locator: locatorOf(c.locator) };
      if (c.kind === "limit") { row.lhs = c.subject; row.op = c.op || "<="; row.rhs = c.bound == null ? "0" : String(c.bound); }
      return row;
    });
    var frames = (mir.frames || []).map(function (f, i) {
      return { id: String(f.id || ("mir-f" + (i + 1))), predicate: f.predicate || "relates",
        participants: f.participants || [], role_schema: f.role_schema || {}, arity: f.arity == null ? (f.participants || []).length : f.arity,
        projection_loss: f.projection_loss || null, locator: locatorOf(f.span) };
    });
    var conditions = (mir.conditions || []).map(function (c, i) {
      return { id: String(c.id || ("mir-cond" + (i + 1))), kind: c.kind, expr: c.expr || {}, polarity: c.polarity || "positive", locator: locatorOf(c.locator) };
    });
    var model = (mir.models || [])[0] || {};
    var tier = mir.tier || model.tier || "B";
    var bank = {
      schema: "u3ve.bank/1.2", id: "mir-" + (mir.project_id || "s2m"),
      title: "S2M MIR import", description: "Imported from the S2M artifact; no report scraping.",
      symbols: symbols, equations: equations, constraints: bankConstraints, datasets: [],
      qualia: conditions,
      meta: {
        mir: true, project: mir.project_id || null, tier: tier,
        requireHomogeneous: true, dimension_checked: true,
        frontier: model.ladder && model.ladder.frontier || null,
        index: model.ladder && model.ladder.index == null ? null : model.ladder.index,
        validation: model.ladder && model.ladder.validation || null,
        engine: { id: "s2m-mir", version: "28.0.0", sha256: mir.engine_sha256 || null }
      },
      provenance: { sourcePage: "s2m", compiler: "MIRAdapter/27.0" }
    };
    return {
      ok: true, bank: bank, frames: frames, conditions: conditions,
      evidence: { items: mir.evidences || [], located: (mir.evidences || []).filter(function (e) { return e.locator || (e.extraction && e.extraction.locator); }).length },
      stats: { symbols: Object.keys(symbols).length, equations: equations.length, constraints: bankConstraints.length, frames: frames.length, conditions: conditions.length },
      tier: tier
    };
  }

  function create(deps) {
    deps = deps || {};
    function error(code, message, extra) {
      var out = fail(code, message, extra);
      if (deps.onError) deps.onError(code, message, out);
      return out;
    }
    function run() {
      var transfer = deps.transfer;
      if (!transfer) return error("H-10", "Transfer channel is not configured");
      var read = transfer.read(deps.now ? deps.now() : undefined);
      if (!read.ok) return error(read.code, read.message, { retry: read.code !== "H-01" });
      var payload = read.payload || (read.envelope && read.envelope.payload);
      if (read.envelope && read.envelope.kind && read.envelope.kind !== "mir") return error("H-05", "expected a mir envelope, got " + read.envelope.kind);
      var norm = normalize(payload);
      if (!norm.ok) return error(norm.code, norm.message, norm);
      var id = read.envelope && read.envelope.envelopeId;
      if (deps.storage && deps.storage.setLastImported) deps.storage.setLastImported(id, deps.clock && deps.clock.now ? deps.clock.now() : 0);
      var consumed = transfer.consume();
      if (!consumed || !consumed.ok) return error(consumed && consumed.code || "H-10", consumed && consumed.message);
      if (deps.telemetry && deps.telemetry.event) deps.telemetry.event("MIRImported", { symbols: norm.stats.symbols, equations: norm.stats.equations, envelopeId: id });
      if (deps.onApplied) {
        try { deps.onApplied(norm.bank, read.envelope); }
        catch (e) { return error("H-05", "MIR applied but UI rejected it: " + String(e && e.message || e)); }
      }
      return { ok: true, bank: norm.bank, envelope: read.envelope, frames: norm.frames, evidence: norm.evidence };
    }
    return { run: run };
  }

  U.MIRAdapter = { normalize: normalize, create: create, schema: "u3ve.mir/1.0" };
})(typeof window !== "undefined" ? window : globalThis);
