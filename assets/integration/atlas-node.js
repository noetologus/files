/* U3VE Atlas node import (atlas.node/1.0).
   The host sends a compact packet built from one Atlas node. This module is the
   only place that turns that packet into stand models: it reuses AtlasSynth,
   SynthesisBank, Synthesis and DataCore instead of carrying a second math
   engine. A packet with no usable formula and no series is reported as empty,
   never silently replaced by a demo model. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCHEMA = "atlas.node/1.0";
  var MAX_ITEMS = 50, MAX_SERIES = 50, MAX_POINTS = 500;

  function str(v) { return v == null ? "" : String(v); }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function slug(s) {
    return str(s).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "node";
  }
  function clone(v) { try { return JSON.parse(JSON.stringify(v)); } catch (e) { return null; } }
  function nodeIdOf(id) { return "atlas-" + slug(id); }
  function strList(v) { return Array.isArray(v) ? v.map(String) : []; }
  function objOr(v, fb) { return v && typeof v === "object" ? v : fb; }
  function diag(list, severity, code, message) {
    list.push({ severity: severity, code: code, message: str(message) });
  }

  function normalizeSeries(list) {
    var out = [];
    (Array.isArray(list) ? list : []).slice(0, MAX_SERIES).forEach(function (s) {
      if (!s || s.id == null) return;
      var vals = Array.isArray(s.values) ? s.values.slice(0, MAX_POINTS) : [];
      var xs = Array.isArray(s.years) ? s.years.slice(0, MAX_POINTS) : (Array.isArray(s.x) ? s.x.slice(0, MAX_POINTS) : []);
      if (!vals.length) return;
      var row = clone(s) || {};
      row.id = str(s.id); row.title = str(s.title || s.id);
      row.unit = str(s.unit || ""); row.kind = str(s.kind || "");
      row.years = xs; row.values = vals;
      if (vals.length < (Array.isArray(s.values) ? s.values.length : 0)) row.truncated = true;
      out.push(row);
    });
    return out;
  }

  function cleanMathItems(items) {
    var clean = [];
    items.forEach(function (it) {
      if (it && str(it.tex).trim()) clean.push({ title: str(it.title), tex: str(it.tex), tag: str(it.tag) });
    });
    return clean;
  }
  function mathSource(node) {
    var math = objOr(node.math, { items: [] });
    var items = Array.isArray(math.items) ? math.items.slice(0, MAX_ITEMS) : [];
    if (!items.length && typeof node.math === "string" && /[=<>]/.test(node.math)) {
      items = [{ title: "", tex: node.math, tag: "" }];
    }
    return { summary: str(math.summary || ""), items: items };
  }
  function normalizeMath(node) {
    var src = mathSource(node);
    return { summary: src.summary, items: cleanMathItems(src.items) };
  }
  function normalizedNode(p, id, label, node) {
    return {
      i: id, p: node.p != null ? str(node.p) : "", l: str(node.l || label),
      t: str(node.t || ""), d: isNum(node.d) ? node.d : 0,
      path: strList(node.path), math: normalizeMath(node), series: strList(node.series)
    };
  }

  function normalizePacket(input) {
    var p = objOr(input && input.schema ? input : (input && input.packet ? input.packet : input), {});
    if (p.schema && p.schema !== SCHEMA) {
      return { ok: false, code: "packet.schema", message: "Unsupported packet schema: " + p.schema };
    }
    var node = objOr(p.node, {});
    var id = str(p.id || node.i);
    if (!id) return { ok: false, code: "packet.id", message: "Atlas packet has no node id." };
    var label = str(p.label || p.title || node.l || id);
    var packet = {
      schema: SCHEMA, id: id, label: label,
      path: strList(p.path), lang: str(p.lang || ""),
      node: normalizedNode(p, id, label, node),
      series: normalizeSeries(p.series || []),
      provenance: objOr(p.provenance, {}),
      stats: objOr(p.stats, {})
    };
    return { ok: true, packet: packet };
  }

  function payloadOf(packet) {
    return {
      nodes: [packet.node],
      series: packet.series,
      meta: { title: packet.label, generated: packet.provenance && packet.provenance.generated || "" }
    };
  }

  function finiteOr(v, fb) { return isNum(v) && isFinite(v) ? v : fb; }
  function fixParam(p) {
    if (!p) return;
    var v = isNum(p.value) ? p.value : 0;
    var lo = finiteOr(p.min, NaN), hi = finiteOr(p.max, NaN);
    var span = Math.max(1, Math.abs(v));
    if (!isFinite(lo) || !isFinite(hi) || lo > hi) {
      var a = isFinite(lo) ? lo : v - span;
      var b = isFinite(hi) ? hi : v + span;
      lo = Math.min(a, b); hi = Math.max(a, b);
      if (hi <= lo) { lo = v - span; hi = v + span; }
    }
    p.min = lo; p.max = hi; p.value = Math.max(lo, Math.min(hi, v));
    p.step = isNum(p.step) && p.step > 0 ? p.step : ((hi - lo) / 100 || 0.01);
  }
  function fixRanges(model) {
    Object.keys(model && model.params || {}).forEach(function (k) { fixParam(model.params[k]); });
    return model;
  }

  function autoAxes(bank, analysis) {
    var outs = analysis.outputs || [];
    var candidates = [];
    Object.keys(bank.symbols || {}).forEach(function (k) {
      var s = bank.symbols[k];
      if (s && s.role !== "output" && outs.indexOf(k) < 0 && k !== "t") candidates.push(k);
    });
    if (!candidates.length) return false;
    var take = candidates.slice(0, 2);
    take.forEach(function (k) {
      var s = bank.symbols[k];
      s.role = "independent"; s.min = 0; s.max = 1; s.step = 0.01;
      s.value = 0.5; s.domain = [0, 1]; s.source = s.source || "atlas";
    });
    return { x: take[0], y: take[1] || take[0], count: take.length };
  }

  function bankFor(packet, diagnostics) {
    if (!U.AtlasSynth || !U.AtlasSynth.bankForNode) {
      diag(diagnostics, "error", "stand.atlas-synth", "AtlasSynth is not loaded.");
      return null;
    }
    try {
      return U.AtlasSynth.bankForNode(payloadOf(packet), packet.id, { selfOnly: true, series: packet.series });
    } catch (e) {
      diag(diagnostics, "error", "packet.node", e && e.message || "Atlas node could not be converted.");
      return null;
    }
  }
  function runAnalyze(bank, diagnostics) {
    try { return U.SynthesisBank.analyze(bank); }
    catch (e) {
      diag(diagnostics, "error", "bank.analyze", e && e.message || "Equation bank analysis failed.");
      return null;
    }
  }
  function ensureAxes(bank, analysis, diagnostics) {
    if (!analysis.ok || (analysis.axes && analysis.axes.length)) return { analysis: analysis, auto: null };
    var auto = autoAxes(bank, analysis);
    if (!auto) {
      diag(diagnostics, "error", "bank.axes", "No independent variable or parameter with a range can be used as an axis.");
      return { analysis: analysis, auto: null };
    }
    return { analysis: runAnalyze(bank, diagnostics) || analysis, auto: auto };
  }
  function analyzeBank(packet) {
    var diagnostics = [];
    var bank = bankFor(packet, diagnostics);
    if (!bank) return { bank: null, analysis: null, diagnostics: diagnostics, auto: null, counts: {} };
    (bank.diagnostics || []).forEach(function (d) {
      if (d && d.severity === "error") diag(diagnostics, "error", d.code || "bank.error", d.message || "Bank diagnostic.");
    });
    var analysis = runAnalyze(bank, diagnostics);
    if (!analysis) return { bank: bank, analysis: null, diagnostics: diagnostics, auto: null, counts: {} };
    var axes = ensureAxes(bank, analysis, diagnostics);
    analysis = axes.analysis;
    (analysis.errors || []).forEach(function (d) {
      diag(diagnostics, "error", d.code || "analysis.error", d.message || "Analysis error.");
    });
    if (!analysis.ok && !diagnostics.length) diag(diagnostics, "error", "analysis.failed", "The node equation bank is not solvable.");
    if (analysis.ok && (!analysis.outputs || !analysis.outputs.length)) diag(diagnostics, "error", "bank.outputs", "The node bank has no output symbol.");
    return { bank: bank, analysis: analysis, diagnostics: diagnostics, auto: axes.auto, counts: analysis.counts || {} };
  }

  function buildSynthesis(packet, nodeId, diagnostics) {
    var a = analyzeBank(packet);
    a.diagnostics.forEach(function (d) { diagnostics.push(d); });
    if (!a.analysis || !a.analysis.ok || !a.analysis.outputs || !a.analysis.outputs.length) return null;
    try {
      var model = U.Synthesis.toModel(a.bank, {
        id: "atlas-synth-" + slug(packet.id), title: packet.label, node: nodeId,
        description: "Synthesis model imported from atlas node " + packet.id + ".", resolution: 24
      });
      fixRanges(model);
      model.custom = true; model.transient = true; model.node = nodeId; model.nodes = [nodeId];
      model.provenance = Object.assign({}, packet.provenance || {}, {
        source: "atlas", nodeId: packet.id, schema: SCHEMA,
        equations: a.counts.equations || 0, symbols: a.counts.symbols || 0
      });
      model.sources = ["Atlas node " + packet.id + " (AtlasSynth -> Synthesis)"];
      return model;
    } catch (e) {
      diag(diagnostics, "error", "synthesis.toModel", e && e.message || "Synthesis model could not be built.");
      return null;
    }
  }

  function seriesDatasetInput(s, packet, nodeId) {
    return {
      x: s.years || s.x || [],
      series: [{ label: s.title || s.id, data: s.values || [], unit: s.unit || "" }],
      title: s.title || s.id
    };
  }
  function seriesDatasetMeta(s, packet, nodeId) {
    return {
      id: "atlas-series-" + slug(nodeId + "-" + s.id), title: s.title || s.id,
      description: "Series imported from atlas node " + packet.id + ".",
      source: { kind: "atlas", provider: s.source || "Atlas", mode: "series" },
      provenance: Object.assign({}, packet.provenance || {}, { source: "atlas", nodeId: packet.id, seriesId: s.id, unit: s.unit || "" })
    };
  }
  function decorateSeriesModel(model, ds, s, packet, nodeId) {
    model.custom = true; model.transient = true; model.node = nodeId; model.nodes = [nodeId];
    model.provenance = Object.assign({}, ds.provenance || {}, packet.provenance || {}, {
      source: "atlas", nodeId: packet.id, seriesId: s.id, schema: SCHEMA
    });
    model.sources = ["Atlas node " + packet.id + " | series " + s.id];
    return model;
  }
  function dataModelFor(packet, nodeId, s, diagnostics) {
    try {
      var ds = U.DataCore.fromSeries(seriesDatasetInput(s, packet, nodeId), seriesDatasetMeta(s, packet, nodeId));
      var model = U.DataCore.toModel(ds, { id: "atlas-data-" + slug(packet.id) + "-" + slug(s.id), node: nodeId, title: s.title || s.id });
      return { model: decorateSeriesModel(model, ds, s, packet, nodeId), seriesId: s.id };
    } catch (e) {
      diag(diagnostics, "warn", "series.skip", "Series " + s.id + " skipped: " + (e && e.message || "invalid row"));
      return null;
    }
  }
  function buildDataModels(packet, nodeId, diagnostics) {
    var out = [];
    if (packet.series.length && (!U.DataCore || !U.DataCore.fromSeries || !U.DataCore.toModel)) {
      diag(diagnostics, "error", "stand.datacore", "DataCore is not loaded.");
      return out;
    }
    packet.series.forEach(function (s) {
      var row = dataModelFor(packet, nodeId, s, diagnostics);
      if (row) out.push(row);
    });
    return out;
  }

  function prepare(packet, diagnostics) {
    var nodeId = nodeIdOf(packet.id);
    var mathItems = packet.node.math.items.length;
    var seriesRows = packet.series.length;
    if (!mathItems && !seriesRows) {
      diag(diagnostics, "info", "node.empty", "The node has no formulas and no numeric series.");
      return { nodeId: nodeId, mathItems: 0, seriesRows: 0, synth: null, data: [], status: "empty" };
    }
    var synth = mathItems ? buildSynthesis(packet, nodeId, diagnostics) : null;
    var data = seriesRows ? buildDataModels(packet, nodeId, diagnostics) : [];
    var status = synth ? "ok-synthesis" : (data.length ? "data-only" : (mathItems ? "analysis-failed" : "empty"));
    if (status === "analysis-failed") {
      diag(diagnostics, "error", "node.model", "Formulas are present but do not form a solvable model; no demo model was substituted.");
    }
    return { nodeId: nodeId, mathItems: mathItems, seriesRows: seriesRows, synth: synth, data: data, status: status };
  }

  function invalid(n) {
    return { ok: false, status: "invalid-packet", diagnostics: [{ severity: "error", code: n.code, message: n.message }], models: [] };
  }
  function resultOf(prep, diagnostics, models) {
    var ids = models.map(function (m) { return m.id; });
    return {
      ok: prep.status === "ok-synthesis" || prep.status === "data-only",
      status: prep.status, nodeId: prep.nodeId, modelId: ids[0] || null, models: ids,
      dataIds: prep.data.map(function (x) { return x.model.id; }),
      diagnostics: diagnostics,
      bankStats: { math_items: prep.mathItems, series: prep.seriesRows,
        equations: prep.synth && prep.synth.synth && prep.synth.synth.bank ? prep.synth.synth.bank.equations.length : 0 }
    };
  }
  function assess(packet) {
    var n = normalizePacket(packet);
    if (!n.ok) return invalid(n);
    var diagnostics = [];
    var prep = prepare(n.packet, diagnostics);
    var models = prep.synth ? [prep.synth].concat(prep.data.map(function (x) { return x.model; })) : prep.data.map(function (x) { return x.model; });
    return resultOf(prep, diagnostics, models);
  }

  function registerModel(model) {
    if (!model || !model.id) return null;
    if (U.Catalog && U.Catalog.register) {
      model.custom = true; model.transient = true;
      return U.Catalog.register(model);
    }
    if (U.App && U.App.addModel) return U.App.addModel(model, { persist: false });
    return null;
  }
  function registerNode(p, prep, models, opts) {
    if (!models.length) return;
    var ids = models.map(function (m) { return m.id; });
    if (U.Nodes && U.Nodes.add) {
      U.Nodes.add({
        id: prep.nodeId, title: p.label, short: str(p.label).slice(0, 16) || "Atlas", accent: "#5ef2ff",
        subtitle: "atlas node " + p.id, description: "Imported from Atlas node " + p.id + ".",
        models: ids, defaultModel: prep.synth ? prep.synth.id : ids[0],
        presentation: { context: p.label, source: "Atlas | " + p.id }
      });
    }
    if (opts.select === false || !U.App) return;
    if (U.App.selectNode && U.Nodes && U.Nodes.byId[prep.nodeId]) U.App.selectNode(prep.nodeId, { silent: true });
    else if (U.App.selectModel) U.App.selectModel(ids[0], { silent: true, node: prep.nodeId });
    if (U.App.state) {
      U.App.state.treeNode = p.id; U.App.state.atlasNodeId = p.id; U.App.state.context = p.label;
      if (U.App.renderAll) U.App.renderAll();
    }
  }
  function importPacket(input, opts) {
    opts = opts || {};
    var n = normalizePacket(input);
    if (!n.ok) return invalid(n);
    var diagnostics = [];
    var prep = prepare(n.packet, diagnostics);
    var models = [];
    if (prep.synth) { registerModel(prep.synth); models.push(prep.synth); }
    prep.data.forEach(function (x) { registerModel(x.model); models.push(x.model); });
    registerNode(n.packet, prep, models, opts);
    return resultOf(prep, diagnostics, models);
  }

  function importFromStorage(id) {
    try {
      var raw = id && global.localStorage && global.localStorage.getItem("u3ve.atlas.packet." + id);
      if (!raw) raw = global.localStorage && global.localStorage.getItem("u3ve.atlas.packet.latest");
      if (!raw) return { ok: false, status: "no-packet", diagnostics: [] };
      var packet = JSON.parse(raw);
      if (id && packet.id && String(packet.id) !== String(id)) return { ok: false, status: "no-packet", diagnostics: [] };
      return importPacket(packet, {});
    } catch (e) {
      return { ok: false, status: "invalid-packet", diagnostics: [{ severity: "error", code: "storage", message: e && e.message || "stored packet is invalid" }] };
    }
  }

  U.AtlasNode = {
    SCHEMA: SCHEMA, normalizePacket: normalizePacket, assess: assess,
    import: importPacket, importFromStorage: importFromStorage, nodeIdOf: nodeIdOf
  };
})(typeof window !== "undefined" ? window : globalThis);
