/* U3VE deterministic equation discovery.
   Orthogonal matching pursuit over a fixed dictionary of scalar terms. It is
   deliberately small and auditable: no random restarts, no symbolic search
   explosion, no hidden model. The output is a candidate with coefficients,
   residuals, rank and a trace; applying it is a user action, never automatic. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var DICT = {
    "1": function () { return 1; },
    "x": function (x) { return x; },
    "x^2": function (x) { return x * x; },
    "x^3": function (x) { return x * x * x; },
    "sin(x)": function (x) { return Math.sin(x); },
    "cos(x)": function (x) { return Math.cos(x); },
    "exp(x)": function (x) { return Math.exp(x); },
    "log(x)": function (x) { return x > 0 ? Math.log(x) : NaN; },
    "sqrt(x)": function (x) { return x >= 0 ? Math.sqrt(x) : NaN; },
    "1/x": function (x) { return x !== 0 ? 1 / x : NaN; }
  };
  var DEFAULT_TERMS = Object.keys(DICT);
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function norm(a) { return Math.sqrt(dot(a, a)); }
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }

  function design(x, terms) {
    var names = terms || DEFAULT_TERMS, cols = [], used = [];
    names.forEach(function (name) {
      var fn = DICT[name]; if (!fn) return;
      var col = x.map(function (v) { return fn(v); });
      if (col.every(isNum)) { cols.push(col); used.push(name); }
    });
    return { cols: cols, terms: used, rows: x.length };
  }
  function predict(x, terms, coef) {
    var out = new Array(x.length); for (var i = 0; i < x.length; i++) out[i] = 0;
    terms.forEach(function (name, j) { var fn = DICT[name]; if (!fn) return; for (var i2 = 0; i2 < x.length; i2++) out[i2] += coef[j] * fn(x[i2]); });
    return out;
  }
  function fitColumns(cols, y, idx) {
    var A = y.map(function (_, i) { return idx.map(function (j) { return cols[j][i]; }); });
    var r = U.SynthLinalg.leastSquares(A, y);
    if (!r.ok) return null;
    return { coef: r.x, residual: r.residual, rank: r.rank, method: r.method };
  }
  function forward(d, x, y, selected, maxTerms, tol) {
    var trace = [], best = null, residual = y.slice();
    function refit() {
      var f = fitColumns(d.cols, y, selected);
      if (!f) return false;
      var pred = predict(x, selected.map(function (j) { return d.terms[j]; }), f.coef);
      residual = y.map(function (v, i) { return v - pred[i]; });
      var rmse = Math.sqrt(dot(residual, residual) / y.length);
      best = { selected: selected.slice(), coef: f.coef.slice(), rmse: rmse, rank: f.rank, method: f.method, residual: residual.slice() };
      trace.push({ step: trace.length + 1, term: d.terms[selected[selected.length - 1]], rmse: rmse, rank: f.rank, method: f.method });
      return true;
    }
    if (selected.length && !refit()) return null;
    while (selected.length < maxTerms) {
      var pick = -1, bestFit = null, bestRmse = Infinity, bestResidual = null;
      for (var j = 0; j < d.cols.length; j++) {
        if (selected.indexOf(j) >= 0) continue;
        var trial = selected.concat([j]);
        var tf = fitColumns(d.cols, y, trial);
        if (!tf) continue;
        var tp = predict(x, trial.map(function (k) { return d.terms[k]; }), tf.coef);
        var tr = y.map(function (v, i) { return v - tp[i]; });
        var trmse = Math.sqrt(dot(tr, tr) / y.length);
        if (trmse < bestRmse - 1e-14) { bestRmse = trmse; pick = j; bestFit = tf; bestResidual = tr; }
      }
      if (pick < 0) break;
      selected.push(pick); residual = bestResidual;
      trace.push({ step: trace.length + 1, term: d.terms[pick], rmse: bestRmse, rank: bestFit.rank, method: bestFit.method });
      best = { selected: selected.slice(), coef: bestFit.coef.slice(), rmse: bestRmse, rank: bestFit.rank, method: bestFit.method, residual: residual.slice() };
      if (bestRmse < tol) break;
      if (trace.length > 1 && Math.abs(trace[trace.length - 2].rmse - bestRmse) < 1e-14) break;
    }
    return best;
  }
  function bic(ssRes, n, k) {
    if (!n) return Infinity;
    if (ssRes <= 1e-28) return -Infinity;
    return n * Math.log(ssRes / n) + k * Math.log(n);
  }
  function discover(opts) {
    opts = opts || {};
    var x = (opts.x || []).map(Number), y = (opts.y || []).map(Number);
    if (x.length !== y.length || x.length < 3) return { ok: false, error: "x and y need at least 3 aligned points" };
    if (!x.every(isNum) || !y.every(isNum)) return { ok: false, error: "x and y must be finite numbers" };
    var d = design(x, opts.terms || DEFAULT_TERMS);
    if (!d.cols.length) return { ok: false, error: "no evaluable terms" };
    var maxTerms = Math.min(opts.maxTerms || 4, d.cols.length);
    var tol = opts.tolerance == null ? 1e-10 : opts.tolerance;
    var intercept = d.terms.indexOf("1");
    var starts = [];
    if (intercept >= 0 && opts.intercept !== false) {
      starts.push([intercept]);
      for (var j = 0; j < d.cols.length; j++) if (j !== intercept) starts.push([intercept, j]);
    } else {
      for (var k = 0; k < d.cols.length; k++) starts.push([k]);
    }
    var candidates = [];
    starts.forEach(function (st) { var r = forward(d, x, y, st.slice(), maxTerms, tol); if (r) candidates.push(r); });
    if (!candidates.length) return { ok: false, error: "no term selected" };
    candidates.sort(function (a, b) {
      var sa = a.residual.reduce(function (q, v) { return q + v * v; }, 0), sb = b.residual.reduce(function (q, v) { return q + v * v; }, 0);
      var ba = bic(sa, y.length, a.selected.length), bb = bic(sb, y.length, b.selected.length);
      return (ba - bb) || (a.selected.length - b.selected.length) || a.selected.join(",").localeCompare(b.selected.join(","));
    });
    var best = candidates[0];
    var meanY = mean(y), ssTot = 0, ssRes = 0;
    for (var i = 0; i < y.length; i++) { ssTot += (y[i] - meanY) * (y[i] - meanY); ssRes += best.residual[i] * best.residual[i]; }
    var terms = best.selected.map(function (q) { return d.terms[q]; });
    var model = terms.map(function (t, q) { return { term: t, coefficient: best.coef[q] }; });
    var A = y.map(function (_, i2) { return best.selected.map(function (q2) { return d.cols[q2][i2]; }); });
    return {
      ok: true, schema: "u3ve.discovery/1.0", terms: terms, model: model,
      coefficients: best.coef, rmse: best.rmse, r2: ssTot ? 1 - ssRes / ssTot : 0,
      rank: best.rank, condition: U.SynthLinalg.condition(A),
      bic: bic(ssRes, y.length, best.selected.length), aic: y.length * Math.log(Math.max(ssRes / y.length, 1e-30)) + 2 * best.selected.length,
      trace: candidates.length ? candidates.map(function (c) { return { terms: c.selected.map(function (q3) { return d.terms[q3]; }), rmse: c.rmse, bic: bic(c.residual.reduce(function (s2, v) { return s2 + v * v; }, 0), y.length, c.selected.length) }; }) : [],
      selectedTrace: best.selected.map(function (q4, i3) { return { term: d.terms[q4], coefficient: best.coef[i3] }; }),
      points: y.length, candidates: d.terms.length, starts: starts.length,
      note: "candidate only: apply it to the bank explicitly"
    };
  }
  function discoverBank(bank, datasetId, opts) {
    opts = opts || {};
    var d = (bank.datasets || []).filter(function (x) { return x.id === datasetId; })[0];
    if (!d) return { ok: false, error: "dataset not found: " + datasetId };
    var xs = (d.x || []).map(Number), ys = ((d.series && d.series[0] && d.series[0].data) || []).map(Number);
    var n = Math.min(xs.length, ys.length);
    return discover({ x: xs.slice(0, n), y: ys.slice(0, n), terms: opts.terms, maxTerms: opts.maxTerms, tolerance: opts.tolerance });
  }
  /* Apply is an explicit user action. The discovered model is a candidate, so
     this function only writes the chosen formula into a copy of the bank; it
     never runs discovery or mutates the caller's object. */
  function expressionOf(model, axis) {
    return (model || []).map(function (m) {
      if (!m.coefficient) return "";
      var term = m.term === "1" ? "1" : String(m.term).replace(/\bx\b/g, axis || "t");
      return "(" + Number(m.coefficient).toPrecision(12) + "*" + term + ")";
    }).filter(Boolean).join(" + ");
  }
  function applyToBank(bank, datasetId, result) {
    if (!bank || !U.SynthesisBank) return null;
    var d = (bank.datasets || []).filter(function (x) { return x.id === datasetId; })[0];
    if (!d || !result || !result.ok) return null;
    var target = d.symbol || d.base || (/^obs_/.test(String(d.id || "")) ? String(d.id).slice(4) : "y");
    if (!/^[A-Za-z_]\w*$/.test(target)) target = "y";
    var axis = d.index || "t";
    var xs = (d.x || []).map(Number).filter(function (v) { return isFinite(v); });
    var rhs = expressionOf(result.model, axis);
    if (!rhs) return null;
    var b = U.SynthesisBank.normalize(bank);
    b.symbols[target] = { role: "output", unit: d.unit || (d.series && d.series[0] && d.series[0].unit) || "", label: target, given: false };
    b.symbols[axis] = { role: "independent", unit: "", value: xs.length ? xs[0] : 0, min: xs.length ? Math.min.apply(null, xs) : 0, max: xs.length ? Math.max.apply(null, xs) : 1, step: xs.length > 1 ? Math.abs(xs[1] - xs[0]) : 1, label: axis, given: false };
    b.equations = (b.equations || []).filter(function (e) { return e.target !== target; });
    b.equations.push({ id: "discovered-" + target, lhs: target, rhs: rhs, target: target, kind: "assignment", source: "discovery", lawType: "discovered", basis: "discover-from-data" });
    return b;
  }
  U.SynthDiscover = { discover: discover, discoverBank: discoverBank, applyToBank: applyToBank, expressionOf: expressionOf, predict: predict, terms: DEFAULT_TERMS, version: "u3ve.discover/1.0" };
})(typeof window !== "undefined" ? window : globalThis);
