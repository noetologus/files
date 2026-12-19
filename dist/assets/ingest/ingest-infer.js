/* Heuristic model inference.
   The parser produces equations and declarations; this module decides which
   U3VE family they describe and assembles a valid ModelSpec. Every heuristic
   leaves a diagnostic so the UI can show why a decision was made. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var S = U.IngestSyntax;

  var VERSION = "7.0";
  var CONSTS = { pi: 1, e: 1, tau: 1, phi: 1, Infinity: 1, NaN: 1 };
  var INDEP = { x: 1, y: 1, z: 1, t: 1, u: 1, v: 1 };
  var COLORS = ["#5ef2ff", "#ffb15c", "#3ddc97", "#ff6b9d", "#a78bfa", "#facc15"];

  function diag(list, severity, code, message, line) {
    list.push({ severity: severity, code: code, message: message, line: line || null });
  }
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }
  function uniq(list) { var seen = {}, out = []; list.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } }); return out; }
  function vars(expr) {
    var t = global.Expr && global.Expr.tryCompile(expr);
    return t && t.ok ? global.Expr.varsOf(t.ast) : [];
  }
  function valid(expr) { return global.Expr ? global.Expr.tryCompile(expr) : { ok: !!expr }; }
  function fmtRange(r) { return "[" + r.min + ", " + r.max + "]"; }

  function inferRange(name, hint) {
    hint = hint || {};
    if (U.Analysis && U.Analysis.inferRange) {
      var r = U.Analysis.inferRange(name, hint);
      if (hint.value != null && isFinite(hint.value)) r.value = hint.value;
      return r;
    }
    var v = hint.value != null && isFinite(hint.value) ? hint.value : 1;
    return { min: hint.min != null && isFinite(hint.min) ? hint.min : -2, max: hint.max != null && isFinite(hint.max) ? hint.max : 2, step: hint.step != null && isFinite(hint.step) ? hint.step : 0.01, value: v, integer: false };
  }

  function makeParam(name, hint, diags) {
    hint = hint || {};
    var hv = hint.value != null && isFinite(hint.value) ? hint.value : null;
    var hmin = hint.min != null && isFinite(hint.min) ? hint.min : null;
    var hmax = hint.max != null && isFinite(hint.max) ? hint.max : null;
    var hstep = hint.step != null && isFinite(hint.step) ? hint.step : null;
    var r = inferRange(name, hint);
    if (hv != null && hmin == null && hmax == null && Math.floor(hv) !== hv) {
      r.integer = false;
      r.step = 0.01;
      r.min = Math.min(-2, hv * 2);
      r.max = Math.max(2, hv * 2);
    }
    var p = {
      label: hint.label || name,
      min: hmin != null ? hmin : r.min,
      max: hmax != null ? hmax : r.max,
      step: hstep != null ? hstep : r.step,
      value: hv != null ? hv : r.value,
      unit: hint.unit || "",
      group: hint.group || "Parameters",
      priority: hint.priority != null ? hint.priority : 0.5
    };
    if (hint.dataType === "integer" || r.integer) p.dataType = "integer";
    if (p.min > p.max) { var tmp = p.min; p.min = p.max; p.max = tmp; }
    if (p.value < p.min) p.value = p.min;
    if (p.value > p.max) p.value = p.max;
    if (diags && hint.inferred) diag(diags, "info", "param.inferred", "Range for '" + name + "' was inferred as " + fmtRange(p) + ".");
    return p;
  }

  function declaredParams(doc) {
    var out = {};
    ((doc.declarations && doc.declarations.params) || []).forEach(function (p) {
      if (p && p.name) out[p.name] = p;
    });
    return out;
  }

  function paramHint(doc, name) {
    var d = declaredParams(doc)[name];
    var unit = (doc.declarations && doc.declarations.units && doc.declarations.units[name]) || "";
    if (!d) return unit ? { unit: unit } : null;
    return { label: d.label || name, value: d.value, min: d.min, max: d.max, step: d.step, unit: d.unit || unit };
  }

  function parseLhs(raw) {
    var s = String(raw || "").trim().replace(/\s+/g, "");
    var m;
    if ((m = /^d\s*([A-Za-z_]\w*)\s*\/\s*d\s*([A-Za-z_]\w*)$/.exec(s))) return { name: m[1], derivativeOf: m[1], time: m[2] };
    if ((m = /^d\s*([A-Za-z_]\w*)\s*\/\s*dt$/.exec(s))) return { name: m[1], derivativeOf: m[1], time: "t" };
    if ((m = /^d([A-Za-z_]\w*)\/dt$/.exec(s))) return { name: m[1], derivativeOf: m[1], time: "t" };
    if ((m = /^der\s*\(\s*([A-Za-z_]\w*)\s*\)$/.exec(s))) return { name: m[1], derivativeOf: m[1], time: "t" };
    if ((m = /^([A-Za-z_]\w*)\s*'$/.exec(s))) return { name: m[1], derivativeOf: m[1], time: "t" };
    if ((m = /^([A-Za-z]\w*?)\s*_?dot$/.exec(s))) return { name: m[1], derivativeOf: m[1], time: "t" };
    if ((m = /^D\s*\(\s*([A-Za-z_]\w*)\s*,\s*([A-Za-z_]\w*)\s*\)$/.exec(s))) return { name: m[1], derivativeOf: m[1], time: m[2] };
    if ((m = /^diff\s*\(\s*([A-Za-z_]\w*)\s*,\s*([A-Za-z_]\w*)\s*\)$/.exec(s))) return { name: m[1], derivativeOf: m[1], time: m[2] };
    if ((m = /^([A-Za-z_]\w*)\s*\[?\s*n\s*\+\s*1\s*\]?$/.exec(s))) return { name: m[1], map: true };
    if ((m = /^([A-Za-z]\w*?)\s*_\s*\{?\s*n\s*\+\s*1\s*\}?$/.exec(s))) return { name: m[1], map: true };
    if ((m = /^([A-Za-z_]\w*)\s*_?\{?n\+1\}?$/.exec(s))) return { name: m[1], map: true };
    if ((m = /^([A-Za-z_]\w*)\s*\(([^)]*)\)$/.exec(s))) {
      return { name: m[1], args: m[2].split(",").map(function (x) { return x.trim(); }).filter(Boolean) };
    }
    return { name: s };
  }

  function prepare(doc) {
    var eqs = (doc.equations || []).map(function (e, i) {
      var raw = e && typeof e === "string" ? e : (e.raw || e.equation || ((e.lhs || "") + " = " + (e.rhs || "")));
      var sides = S.splitEquationSides(raw) || { lhs: (e && e.lhs) || "", rhs: (e && e.rhs) || "" };
      var lhs = S.cleanExpression(sides.lhs || "");
      var rhs = S.cleanExpression(sides.rhs || "");
      var meta = parseLhs(sides.lhs || "");
      if (!meta.args && !meta.derivativeOf && !meta.map && lhs && lhs !== sides.lhs) {
        var cleanedMeta = parseLhs(lhs);
        if (cleanedMeta.args || cleanedMeta.derivativeOf || cleanedMeta.map) meta = cleanedMeta;
      }
      return { lhs: lhs, rhs: rhs, raw: raw, meta: meta, line: (e && e.line) || i + 1, optimization: !!(e && e.optimization) };
    });
    return eqs;
  }

  function allVars(eqs) {
    var out = [];
    eqs.forEach(function (e) { out = out.concat(vars(e.rhs)); });
    return uniq(out);
  }

  function outputNames(eqs) {
    return uniq(eqs.map(function (e) { return e.meta.name; }).filter(function (n) { return n && !INDEP[n] && n !== "F"; }));
  }

  function buildBase(doc, family, title, diags, confidence) {
    var model = {
      id: "ingest-" + S.slug(title, "model") + "-" + Date.now().toString(36),
      title: title || "Imported model",
      family: family,
      version: VERSION,
      description: "Imported from " + (doc.format || "text") + " by the U3VE intelligent ingestion pipeline.",
      exprs: {}, domain: {}, params: {}, units: {},
      sources: [(doc.format || "text") + " import"],
      ingest: {
        version: VERSION, format: doc.format || "text", parser: "deterministic",
        sourceName: doc.sourceName || "", confidence: confidence,
        needsReview: confidence < 0.8, diagnostics: diags,
        sourceHash: hash(doc.text || doc.sourceName || ""),
        declared: doc.declarations || {}
      }
    };
    return model;
  }

  function addDeclaredParams(model, doc, exclude, diags) {
    var decl = declaredParams(doc);
    Object.keys(decl).forEach(function (name) {
      if (exclude[name] || model.params[name]) return;
      var d = decl[name];
      model.params[name] = makeParam(name, { label: d.label, value: d.value, min: d.min, max: d.max, step: d.step, unit: d.unit, inferred: d.min == null || d.max == null }, diags);
    });
  }

  function addVarsAsParams(model, doc, names, exclude, diags) {
    names.forEach(function (name) {
      if (exclude[name] || model.params[name] || CONSTS[name] || (global.Expr && global.Expr.isKnownFunction(name))) return;
      var hint = paramHint(doc, name);
      model.params[name] = makeParam(name, hint || { inferred: true }, diags);
    });
  }

  function applyDomains(model, doc, names, diags) {
    var d = (doc.declarations && doc.declarations.domains) || {};
    names.forEach(function (name) {
      if (d[name]) model.domain[name] = d[name].slice();
      else {
        model.domain[name] = model.domain[name] || ({ x: [-5, 5], y: [-5, 5], z: [-2, 2], t: [0, 20], u: [0, Math.PI * 2], v: [0, Math.PI * 2], n: [0, 100] })[name] || [-5, 5];
        if (diags) diag(diags, "info", "domain.inferred", "Domain for '" + name + "' was inferred as " + fmtRange({ min: model.domain[name][0], max: model.domain[name][1] }) + ".");
      }
    });
  }

  function compileCheck(model, diags) {
    var bad = [];
    Object.keys(model.exprs || {}).forEach(function (k) {
      var expr = model.exprs[k];
      if (!expr || !String(expr).trim()) return;
      var t = valid(expr);
      if (!t.ok) {
        bad.push(k);
        diag(diags, "error", "expr.parse", "Expression '" + k + "' failed: " + t.error);
      }
    });
    return bad;
  }

  function finalize(model, doc, diags, confidence, title) {
    model.formulaText = (doc.equations || []).map(function (e) { return e.raw; }).slice(0, 6).join(" · ");
    if (model.formulaText.length > 240) model.formulaText = model.formulaText.slice(0, 237) + "…";
    model.ingest.confidence = confidence;
    model.ingest.needsReview = confidence < 0.8 || diags.some(function (d) { return d.severity === "error"; });
    model.ingest.diagnostics = diags;
    model.ingest.title = title || model.title;
    return model;
  }

  function baseConfidence(doc) {
    var f = doc.format;
    if (f === "json") return 0.97;
    if (f === "csv" || f === "tsv") return 0.96;
    if (f === "mathml" || f === "sbml" || f === "cellml") return 0.9;
    if (f === "modelica") return 0.82;
    if (f === "latex") return 0.84;
    if (f === "python" || f === "matlab" || f === "mathematica") return 0.78;
    return 0.72;
  }

  function inferODE(doc, eqs, diags) {
    var derivs = eqs.filter(function (e) { return e.meta.derivativeOf; });
    if (!derivs.length) return null;
    var states = uniq(derivs.map(function (e) { return e.meta.derivativeOf; }));
    var model = buildBase(doc, "ode", doc.meta.title || "Imported dynamical system", diags, baseConfidence(doc));
    var state = [];
    var tDomain = (doc.declarations.domains && doc.declarations.domains.t) || [0, 20];
    model.domain.t = tDomain.slice();
    derivs.forEach(function (e) {
      var s = e.meta.derivativeOf;
      model.exprs["d" + s] = e.rhs;
      state.push(s);
    });
    model.state = state;
    var exclude = { t: 1, x: 1, y: 1, z: 1 };
    states.forEach(function (s) { exclude[s] = 1; });
    var all = allVars(derivs);
    addVarsAsParams(model, doc, all, exclude, diags);
    addDeclaredParams(model, doc, exclude, diags);
    var initial = (doc.declarations && doc.declarations.initial) || {};
    states.forEach(function (s) {
      var iv = initial[s];
      if (iv == null && declaredParams(doc)[s + "0"]) iv = declaredParams(doc)[s + "0"].value;
      if (iv == null) iv = 1;
      model.params[s + "0"] = makeParam(s + "0", { label: "Initial " + s, value: iv, min: -5, max: 5, group: "Initial state", inferred: initial[s] == null });
    });
    var bad = compileCheck(model, diags);
    var conf = baseConfidence(doc) - (bad.length ? 0.25 : 0) - (initial && Object.keys(initial).length ? 0 : 0.04);
    return finalize(model, doc, diags, Math.max(0.3, conf), doc.meta.title || "Imported dynamical system");
  }

  function inferExplicit(doc, eqs, diags) {
    var usable = eqs.filter(function (e) { return !e.meta.derivativeOf && !e.meta.map; });
    if (!usable.length) return null;
    var out = [];
    usable.forEach(function (e, index) {
      var lhsName = e.meta.name || "z";
      if (lhsName === "t" || lhsName === "u" || lhsName === "v" || lhsName === "n") return;
      var rhsVars = vars(e.rhs);
      var hasXY = rhsVars.some(function (v) { return v === "x" || v === "y"; });
      if (!hasXY && rhsVars.indexOf("t") >= 0) return;
      var title = (doc.meta.title || "Imported surface") + (usable.length > 1 ? " · " + lhsName : "");
      var model = buildBase(doc, "explicit", title, diags, baseConfidence(doc));
      model.exprs.z = e.rhs;
      applyDomains(model, doc, ["x", "y"], diags);
      addVarsAsParams(model, doc, rhsVars, { x: 1, y: 1, z: 1, t: 1 }, diags);
      addDeclaredParams(model, doc, { x: 1, y: 1, z: 1, t: 1 }, diags);
      var bad = compileCheck(model, diags);
      var conf = baseConfidence(doc) - (bad.length ? 0.25 : 0) - (hasXY ? 0 : 0.08);
      out.push(finalize(model, doc, diags, Math.max(0.3, conf), title));
    });
    return out;
  }

  function inferParametric(doc, eqs, diags) {
    var map = {};
    eqs.forEach(function (e) { if (["x", "y", "z"].indexOf(e.meta.name) >= 0) map[e.meta.name] = e.rhs; });
    if (!map.x || !map.y || !map.z) return null;
    var all = allVars(eqs);
    if (all.indexOf("u") < 0 && all.indexOf("v") < 0) return null;
    var model = buildBase(doc, "parametric", doc.meta.title || "Imported parametric surface", diags, baseConfidence(doc));
    model.exprs = { x: map.x, y: map.y, z: map.z };
    applyDomains(model, doc, ["u", "v"], diags);
    addVarsAsParams(model, doc, all, { u: 1, v: 1 }, diags);
    addDeclaredParams(model, doc, { u: 1, v: 1 }, diags);
    var bad = compileCheck(model, diags);
    return finalize(model, doc, diags, Math.max(0.3, baseConfidence(doc) - (bad.length ? 0.25 : 0)), doc.meta.title || "Imported parametric surface");
  }

  function inferImplicit(doc, eqs, diags) {
    var e = eqs.filter(function (x) { return x.meta.name === "F" || x.rhs.trim() === "0"; })[0];
    if (!e) return null;
    var expr = e.rhs.trim() === "0" ? e.lhs : e.rhs;
    if (e.meta.name === "F" && e.rhs.trim() === "0") expr = e.lhs;
    var all = vars(expr);
    var dim = all.indexOf("z") >= 0 || (doc.declarations.domains && doc.declarations.domains.z) ? 3 : 2;
    var family = dim === 3 ? "implicit3d" : "implicit2d";
    var model = buildBase(doc, family, doc.meta.title || "Imported implicit " + (dim === 3 ? "surface" : "curve"), diags, baseConfidence(doc));
    model.exprs.F = expr;
    applyDomains(model, doc, dim === 3 ? ["x", "y", "z"] : ["x", "y"], diags);
    addVarsAsParams(model, doc, all, { x: 1, y: 1, z: 1 }, diags);
    addDeclaredParams(model, doc, { x: 1, y: 1, z: 1 }, diags);
    var bad = compileCheck(model, diags);
    return finalize(model, doc, diags, Math.max(0.3, baseConfidence(doc) - (bad.length ? 0.25 : 0)), doc.meta.title || "Imported implicit model");
  }

  function inferOptimization(doc, eqs, diags) {
    var opt = eqs.filter(function (e) { return e.optimization || /^(?:f|cost|objective)$/i.test(e.meta.name); })[0];
    if (!opt) return null;
    var model = buildBase(doc, "optimization", doc.meta.title || "Imported optimization problem", diags, baseConfidence(doc));
    model.exprs.f = opt.rhs;
    var constraint = eqs.filter(function (e) { return /^(?:g|constraint|subject)$/i.test(e.meta.name); })[0];
    if (constraint) model.exprs.constraint = constraint.rhs;
    applyDomains(model, doc, ["x", "y"], diags);
    var all = allVars(eqs);
    addVarsAsParams(model, doc, all, { x: 1, y: 1 }, diags);
    addDeclaredParams(model, doc, { x: 1, y: 1 }, diags);
    model.params.x0 = model.params.x0 || makeParam("x0", { label: "Start x", value: -1.8, min: -5, max: 5, group: "Start" });
    model.params.y0 = model.params.y0 || makeParam("y0", { label: "Start y", value: 1.8, min: -5, max: 5, group: "Start" });
    model.params.lr = model.params.lr || makeParam("lr", { label: "Step scale", value: 0.1, min: 0.0001, max: 1.5, group: "Algorithm" });
    model.params.iterations = model.params.iterations || makeParam("iterations", { label: "Iterations", value: 80, min: 5, max: 300, step: 1, dataType: "integer", group: "Algorithm" });
    var bad = compileCheck(model, diags);
    return finalize(model, doc, diags, Math.max(0.3, baseConfidence(doc) - (bad.length ? 0.25 : 0)), doc.meta.title || "Imported optimization problem");
  }

  function normalizeMapExpr(expr, name) {
    var safe = String(name || "x").replace(/[^A-Za-z0-9_]/g, "");
    return String(expr || "")
      .replace(new RegExp("\\b" + safe + "\\s*\\[\\s*n\\s*(?:\\+\\s*1)?\\s*\\]", "g"), safe)
      .replace(new RegExp("\\b" + safe + "\\s*_\\s*\\{?\\s*n\\s*(?:\\+\\s*1)?\\s*\\}?", "g"), safe)
      .replace(new RegExp("\\b" + safe + "\\s*\\(\\s*n\\s*(?:\\+\\s*1)?\\s*\\)", "g"), safe);
  }

  function inferMap(doc, eqs, diags) {
    var e = eqs.filter(function (x) { return x.meta.map; })[0];
    if (!e) return null;
    var model = buildBase(doc, "map", doc.meta.title || "Imported iterative map", diags, baseConfidence(doc));
    model.state = [e.meta.name || "x"];
    model.exprs.map = normalizeMapExpr(e.rhs, model.state[0]);
    model.domain = { x: [0, 1], n: [0, 200] };
    var all = allVars(eqs);
    addVarsAsParams(model, doc, all, { x: 1, n: 1 }, diags);
    addDeclaredParams(model, doc, { x: 1, n: 1 }, diags);
    model.params.r = makeParam("r", { label: "Control r", value: model.params.r ? model.params.r.value : 3.2, min: 2.4, max: 4, step: 0.001, group: "Map" });
    model.params.x0 = makeParam("x0", { label: "Initial x₀", value: model.params.x0 ? model.params.x0.value : 0.4, min: 0.01, max: 0.99, step: 0.01, group: "Initial state" });
    model.params.n = model.params.n || makeParam("n", { label: "Iterations", value: 80, min: 10, max: 300, step: 1, dataType: "integer", group: "Map" });
    var bad = compileCheck(model, diags);
    return finalize(model, doc, diags, Math.max(0.3, baseConfidence(doc) - (bad.length ? 0.25 : 0)), doc.meta.title || "Imported iterative map");
  }

  function inferSim(doc, eqs, diags) {
    var outputs = eqs.filter(function (e) { return !e.meta.derivativeOf && !e.meta.map; });
    if (!outputs.length) return null;
    var model = buildBase(doc, "sim", doc.meta.title || "Imported simulation scenario", diags, baseConfidence(doc));
    var outputSet = {};
    outputs.forEach(function (e) {
      var name = e.meta.name || ("out" + Object.keys(model.exprs).length);
      if (INDEP[name]) name = "out" + Object.keys(model.exprs).length;
      model.exprs[name] = e.rhs;
      outputSet[name] = 1;
    });
    var tDomain = (doc.declarations.domains && doc.declarations.domains.t) || [0, 24];
    model.domain.t = tDomain.slice();
    var all = allVars(eqs);
    addVarsAsParams(model, doc, all, Object.assign({ t: 1 }, outputSet), diags);
    addDeclaredParams(model, doc, Object.assign({ t: 1 }, outputSet), diags);
    var units = (doc.declarations && doc.declarations.units) || {};
    model.sim = {
      duration: tDomain[1] - tDomain[0], steps: 121, cursor: (tDomain[0] + tDomain[1]) / 2,
      series: Object.keys(model.exprs).map(function (id, i) {
        return { id: id, label: id, unit: units[id] || "", color: COLORS[i % COLORS.length] };
      }),
      stacked: Object.keys(model.exprs).slice(0, 3),
      radar: Object.keys(model.exprs).slice(0, 5),
      holo: { output: Object.keys(model.exprs)[0], param: Object.keys(model.params)[0], motion: Object.keys(model.params).slice(0, 1) }
    };
    var bad = compileCheck(model, diags);
    return finalize(model, doc, diags, Math.max(0.3, baseConfidence(doc) - (bad.length ? 0.25 : 0)), doc.meta.title || "Imported simulation scenario");
  }

  function inferData(doc, diags) {
    var model = buildBase(doc, "data", doc.meta.title || "Imported table", diags, baseConfidence(doc));
    model.data = doc.data;
    if (doc.data.x && doc.data.x.length) model.domain = { x: [Math.min.apply(null, doc.data.x), Math.max.apply(null, doc.data.x)] };
    if (diags) diag(diags, "info", "data.series", "Imported " + doc.data.series.length + " numeric series and " + doc.data.x.length + " points.");
    return finalize(model, doc, diags, baseConfidence(doc), doc.meta.title || "Imported table");
  }

  function inferMatrix(doc, diags) {
    var raw = doc.candidate || doc;
    var m = raw.matrix || raw.A;
    if (!Array.isArray(m) || !m.length) return null;
    var model = buildBase(doc, "matrix", doc.meta.title || "Imported matrix", diags, baseConfidence(doc));
    if (m.length !== 2 || !Array.isArray(m[0]) || m[0].length !== 2) {
      diag(diags, "warn", "matrix.size", "Only 2×2 matrices are supported; the first 2×2 block is used.");
    }
    model.params.a = makeParam("a", { label: "a", value: m[0] && m[0][0], min: -10, max: 10 });
    model.params.b = makeParam("b", { label: "b", value: m[0] && m[0][1], min: -10, max: 10 });
    model.params.c = makeParam("c", { label: "c", value: m[1] && m[1][0], min: -10, max: 10 });
    model.params.d = makeParam("d", { label: "d", value: m[1] && m[1][1], min: -10, max: 10 });
    return finalize(model, doc, diags, baseConfidence(doc) - (m.length !== 2 ? 0.08 : 0), doc.meta.title || "Imported matrix");
  }

  function inferGraph(doc, diags) {
    var model = buildBase(doc, "graph", doc.meta.title || "Imported network", diags, baseConfidence(doc));
    model.data = doc.candidate && doc.candidate.data ? doc.candidate.data : doc.data;
    if (!model.data || !Array.isArray(model.data.nodes) || !Array.isArray(model.data.edges)) return null;
    model.directed = !!doc.candidate.directed;
    return finalize(model, doc, diags, baseConfidence(doc), doc.meta.title || "Imported network");
  }

  function infer(doc, opts) {
    opts = opts || {};
    doc = doc || {};
    var diags = [];
    var candidates = [];
    if (doc.candidates && doc.candidates.length) {
      doc.candidates.forEach(function (raw, i) {
        var model = Object.assign({}, raw);
        if (!model.id) model.id = "ingest-json-" + Date.now().toString(36) + "-" + i;
        if (model.family === "matrix" && model.matrix) {
          var mx = model.matrix;
          model.params = Object.assign({}, model.params || {}, {
            a: makeParam("a", { label: "a", value: mx[0] && mx[0][0], min: -10, max: 10 }),
            b: makeParam("b", { label: "b", value: mx[0] && mx[0][1], min: -10, max: 10 }),
            c: makeParam("c", { label: "c", value: mx[1] && mx[1][0], min: -10, max: 10 }),
            d: makeParam("d", { label: "d", value: mx[1] && mx[1][1], min: -10, max: 10 })
          });
          delete model.matrix;
        }
        model.ingest = model.ingest || {
          version: VERSION, format: doc.format || "json",
          parser: (doc.format === "json" ? "json" : "deterministic"),
          confidence: 0.97, needsReview: false, diagnostics: [], sourceName: doc.sourceName || ""
        };
        model.sources = model.sources || [doc.format === "json" ? "JSON import" : (doc.format || "text") + " import"];
        candidates.push(model);
      });
      return { candidates: candidates, diagnostics: diags };
    }
    if (doc.data) {
      var dm = inferData(doc, diags);
      if (dm) candidates.push(dm);
      return { candidates: candidates, diagnostics: diags };
    }
    if (doc.candidate && (doc.candidate.matrix || doc.candidate.A)) {
      var mm = inferMatrix(doc, diags);
      if (mm) candidates.push(mm);
      return { candidates: candidates, diagnostics: diags };
    }
    if (doc.candidate && doc.candidate.data && doc.candidate.data.nodes) {
      var gm = inferGraph(doc, diags);
      if (gm) candidates.push(gm);
      return { candidates: candidates, diagnostics: diags };
    }
    var eqs = prepare(doc);
    if (!eqs.length) {
      diag(diags, "error", "equation.none", "No equation was found. Provide at least one line such as z = f(x,y), dx/dt = ..., or a data table.");
      return { candidates: [], diagnostics: diags };
    }
    var all = allVars(eqs);
    var hasT = all.indexOf("t") >= 0 || eqs.some(function (e) { return (e.meta.args || []).indexOf("t") >= 0; });
    var hasUV = all.indexOf("u") >= 0 || all.indexOf("v") >= 0;
    var names = uniq(eqs.map(function (e) { return e.meta.name; }));
    var opt = eqs.some(function (e) { return e.optimization; }) || /\b(?:minimize|maximize|min|max)\s+f\b/i.test(doc.text || "");
    var deriv = eqs.filter(function (e) { return e.meta.derivativeOf; });
    var maps = eqs.filter(function (e) { return e.meta.map; });
    var model = null;
    if (deriv.length) model = inferODE(doc, eqs, diags);
    else if (maps.length) model = inferMap(doc, eqs, diags);
    else if (opt) model = inferOptimization(doc, eqs, diags);
    else if (names.indexOf("x") >= 0 && names.indexOf("y") >= 0 && names.indexOf("z") >= 0 && hasUV) model = inferParametric(doc, eqs, diags);
    else if (names.indexOf("F") >= 0 || eqs.some(function (e) { return e.rhs.trim() === "0"; })) model = inferImplicit(doc, eqs, diags);
    else if (hasT && (eqs.length > 1 || all.indexOf("x") < 0 && all.indexOf("y") < 0 || eqs.some(function (e) { return (e.meta.args || []).indexOf("t") >= 0; }))) model = inferSim(doc, eqs, diags);
    else {
      var ex = inferExplicit(doc, eqs, diags);
      if (ex && ex.length) candidates = candidates.concat(ex);
    }
    if (model) candidates.push(model);
    if (!candidates.length) {
      diag(diags, "error", "model.none", "The document was parsed, but no supported model could be inferred.");
    }
    candidates.forEach(function (c) {
      c.ingest = c.ingest || {};
      c.ingest.diagnostics = diags;
      c.ingest.needsReview = c.ingest.needsReview || diags.some(function (d) { return d.severity === "error"; });
    });
    return { candidates: candidates, diagnostics: diags };
  }

  U.IngestInfer = { infer: infer, prepare: prepare, parseLhs: parseLhs, VERSION: VERSION };
})(typeof window !== "undefined" ? window : globalThis);
