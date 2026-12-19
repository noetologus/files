/* U3VE data binding.
   Connects a canonical dataset to a model result without mutating the model:
   observed series become a first-class overlay, axes are merged from real
   values, and simple parameter calibration is explicit and reversible. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var O = U.Ontology;

  function core() { return U.DataCore; }
  function finite(v) { return isFinite(v); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function seriesOf(ds, id) {
    var list = (ds && ds.series) || [];
    if (!id) return list[0] || null;
    return list.filter(function (s) { return s.id === id || s.label === id; })[0] || list[0] || null;
  }
  function stat(values, how) {
    var v = values.filter(finite).slice();
    if (!v.length) return NaN;
    if (how === "last") return v[v.length - 1];
    if (how === "first") return v[0];
    if (how === "min") return Math.min.apply(null, v);
    if (how === "max") return Math.max.apply(null, v);
    if (how === "sum") return v.reduce(function (a, b) { return a + b; }, 0);
    return v.reduce(function (a, b) { return a + b; }, 0) / v.length;
  }
  function timeBase(ds) {
    var xs = [];
    ((ds && ds.series) || []).forEach(function (s) { (s.points || []).forEach(function (p) { if (finite(p.x)) xs.push(p.x); }); });
    return xs.length ? Math.min.apply(null, xs) : null;
  }
  function mapX(ds, mapping, model, analysis) {
    var base = timeBase(ds);
    var mode = mapping.timeMode || (analysis && analysis.family === "sim" ? "hours" : "native");
    if (mode === "native") return function (x) { return x; };
    if (mode === "hours" || mode === "relative") return function (x) { return base == null ? x : (x - base) / 3600000; };
    if (mode === "seconds") return function (x) { return base == null ? x : (x - base) / 1000; };
    if (mode === "index") return function (x, i) { return i; };
    return function (x) { return x; };
  }
  function unitOf(series) { return series && (series.unit || ""); }
  function targetSeries(view, mapping) {
    var list = (view && view.series) || [];
    if (!list.length) return null;
    if (mapping && mapping.target) {
      var t = String(mapping.target).replace(/^out:/, "");
      var hit = list.filter(function (s) { return s.id === t || s.label === t || String(s.label || "").toLowerCase() === t.toLowerCase(); })[0];
      if (hit) return hit;
    }
    return list[0];
  }
  function observedView(result, model, analysis, ds, mapping) {
    var views = result.views || [];
    var src = seriesOf(ds, mapping.series);
    var unit = unitOf(src);
    var targetUnit = unit;
    var candidates = views.filter(function (v) { return v.type === "line" || v.type === "stacked"; });
    var view = null;
    for (var i = 0; i < candidates.length; i++) {
      var target = targetSeries(candidates[i], mapping);
      if (!target) continue;
      if (!unit || !targetUnit || O.sameDimension(unit, target.unit || candidates[i].yLabel || "")) { view = candidates[i]; targetUnit = target.unit || candidates[i].yLabel || unit; break; }
    }
    if (!view) {
      view = { id: "observed", type: "line", title: "Observed vs model", x: [], series: [], xLabel: "t", yLabel: unit };
      views.push(view);
    }
    var xmap = mapX(ds, mapping, model, analysis);
    var points = (src.points || []).filter(function (p) { return finite(p.x) && finite(p.v); });
    var x = [], y = [];
    points.forEach(function (p, i) { x.push(xmap(p.x, i)); y.push(O.sameDimension(unit, targetUnit) ? O.convert(p.v, unit, targetUnit) : p.v); });
    var observed = { label: mapping.label || (src.label || "observed"), data: y, color: mapping.color || "#ffd166", observed: true, dashed: true, unit: targetUnit || unit };
    var existing = (view.series || []).slice();
    view.series = existing.concat([observed]);
    if (!view.x || !view.x.length) view.x = x;
    if (mapping.mode === "replace") view.series = [observed];
    var yValues = y.slice();
    if (mapping.mode !== "replace") existing.forEach(function (ser) { (ser.data || []).forEach(function (v) { if (finite(v)) yValues.push(v); }); });
    var dom = core() ? core().domain(yValues, mapping.axis || { mode: "auto" }) : [Math.min.apply(null, yValues), Math.max.apply(null, yValues)];
    var xValues = x.slice();
    if (mapping.mode !== "replace" && view.x && view.x.length) xValues = xValues.concat(view.x.filter(finite));
    view.domain = mergeDomain(view.domain, { x: [Math.min.apply(null, xValues), Math.max.apply(null, xValues)], y: dom });
    view.observedMeta = { source: ds.id, series: src.id, unit: unit, points: y.length, mode: mapping.mode || "overlay" };
    result.observed = view.observedMeta;
    return result;
  }
  function mergeDomain(a, b) {
    if (!a) return b;
    if (!b) return a;
    var out = { x: a.x ? a.x.slice() : null, y: a.y ? a.y.slice() : null };
    if (b.x) out.x = out.x ? [Math.min(out.x[0], b.x[0]), Math.max(out.x[1], b.x[1])] : b.x.slice();
    if (b.y) out.y = out.y ? [Math.min(out.y[0], b.y[0]), Math.max(out.y[1], b.y[1])] : b.y.slice();
    return out;
  }
  function overlay(result, dataset, mapping, model, analysis) {
    if (!result || !dataset || !dataset.series || !dataset.series.length) return result;
    mapping = Object.assign({ series: null, target: null, mode: "overlay", timeMode: analysis && analysis.family === "sim" ? "hours" : "native" }, mapping || {});
    observedView(result, model || {}, analysis || {}, dataset, mapping);
    if (core()) {
      var q = dataset.quality || core().quality(dataset);
      result.indicators = (result.indicators || []).concat([
        { label: "Observed", value: q.points, dec: 0, tone: "accent" },
        { label: "Data quality", value: q.score, dec: 0, tone: q.score >= 80 ? "green" : "warm" }
      ]);
      result.meta = result.meta || {};
      result.meta.observed = { dataset: dataset.id, quality: q.score, points: q.points, units: q.units };
    }
    return result;
  }
  function calibrate(model, dataset, mapping) {
    var out = {};
    mapping = mapping || {};
    var params = mapping.params || {};
    Object.keys(params).forEach(function (id) {
      var spec = typeof params[id] === "string" ? { stat: params[id] } : params[id];
      var s = seriesOf(dataset, spec.series);
      if (!s) return;
      var v = stat(s.points.map(function (p) { return p.v; }), spec.stat || "mean");
      if (!finite(v)) return;
      if (spec.scale != null) v *= Number(spec.scale);
      if (spec.offset != null) v += Number(spec.offset);
      var def = model && model.params && model.params[id];
      if (def) {
        if (def.min != null) v = Math.max(def.min, v);
        if (def.max != null) v = Math.min(def.max, v);
        if (def.step) v = Math.round(v / def.step) * def.step;
      }
      out[id] = v;
    });
    return out;
  }
  function datasetToModel(ds, opts) {
    if (!core()) throw new Error("U3VE.DataCore is required");
    return core().toModel(ds, opts || {});
  }
  function domainOf(ds, opts) { return core() ? core().datasetDomain(ds, opts || {}) : { x: [0, 1], y: [0, 1] }; }

  U.Binding = {
    version: "13.0",
    overlay: overlay,
    calibrate: calibrate,
    datasetToModel: datasetToModel,
    domain: domainOf,
    mergeDomain: mergeDomain,
    stat: stat
  };
})(typeof window !== "undefined" ? window : globalThis);
