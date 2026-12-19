/* U3VE Nexus analysis: local sensitivity, structural-ish identifiability and
   deterministic Monte Carlo uncertainty. All runs use the same solver; the
   PRNG is seeded so a report is reproducible. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var EXCLUDE = { slack: 1, v_nom: 1, b: 1, t_supply: 1, fixed: 1, share: 1, soc0: 1, dataset: 1 };
  function sampleable(system) {
    return Object.keys(system.symbols).filter(function (id) {
      var s = system.symbols[id];
      if (s.role !== "parameter") return false;
      if (!isNum(s.min) || !isNum(s.max) || !(s.max > s.min)) return false;
      if (s.unit === "text" || s.unit === "p.u." && EXCLUDE[s.quantity]) return false;
      if (EXCLUDE[s.quantity]) return false;
      return true;
    });
  }
  function withValues(system, values, fn) {
    var saved = {};
    Object.keys(values).forEach(function (id) {
      if (system.symbols[id]) { saved[id] = system.symbols[id].value; system.symbols[id].value = values[id]; }
    });
    var out;
    try { out = fn(); } finally {
      Object.keys(saved).forEach(function (id) { system.symbols[id].value = saved[id]; });
    }
    return out;
  }
  function outputIds(result) {
    var ids = [];
    Object.keys(result.series || {}).forEach(function (id) {
      if (id === "t") return;
      var arr = result.series[id];
      if (arr && arr.some(isNum)) ids.push(id);
    });
    return ids;
  }
  function relDiff(a, b) {
    var s = 0, n = 0;
    for (var i = 0; i < a.length; i++) {
      if (!isNum(a[i]) || !isNum(b[i])) continue;
      var d = (a[i] - b[i]) / Math.max(1e-9, Math.abs(b[i]));
      s += d * d; n++;
    }
    return n ? Math.sqrt(s / n) : 0;
  }
  function rank(matrix, tol) {
    if (!matrix.length) return 0;
    var A = matrix.map(function (r) { return r.slice(); });
    var rows = A.length, cols = A[0].length, r = 0;
    for (var c = 0; c < cols && r < rows; c++) {
      var piv = r;
      for (var i = r + 1; i < rows; i++) if (Math.abs(A[i][c]) > Math.abs(A[piv][c])) piv = i;
      if (Math.abs(A[piv][c]) < (tol || 1e-10)) continue;
      var tmp = A[piv]; A[piv] = A[r]; A[r] = tmp;
      var d = A[r][c];
      for (var k = c; k < cols; k++) A[r][k] /= d;
      for (var rr = 0; rr < rows; rr++) {
        if (rr === r) continue;
        var f = A[rr][c];
        for (var kk = c; kk < cols; kk++) A[rr][kk] -= f * A[r][kk];
      }
      r++;
    }
    return r;
  }
  function sensitivity(system, opts) {
    opts = opts || {};
    var base = U.NexusDAE.solve(system, Object.assign({}, system.options, opts.solve || {}));
    if (!base.ok) return { ok: false, error: base.error, base: base, params: [], outputs: [], matrix: [], rank: 0 };
    var outs = outputIds(base);
    var params = (opts.params || sampleable(system)).slice(0, opts.maxParams || 12);
    var matrix = [], rows = [];
    params.forEach(function (pid) {
      var s = system.symbols[pid], v = s.value;
      var delta = Math.max(Math.abs(v) * 0.05, (s.max - s.min) * 0.01);
      var plus = withValues(system, (function () { var o = {}; o[pid] = v + delta; return o; })(), function () { return U.NexusDAE.solve(system, Object.assign({}, system.options, opts.solve || {})); });
      var minus = withValues(system, (function () { var o = {}; o[pid] = v - delta; return o; })(), function () { return U.NexusDAE.solve(system, Object.assign({}, system.options, opts.solve || {})); });
      var row = [];
      outs.forEach(function (oid) {
        var a = plus.ok && plus.series[oid] || [], b = minus.ok && minus.series[oid] || [], ref = base.series[oid] || [];
        var g = relDiff(a, ref) + relDiff(b, ref);
        row.push(isFinite(g) ? g : 0);
      });
      matrix.push(row);
      rows.push({ id: pid, label: s.label || pid, unit: s.unit, value: v, sensitivity: Math.sqrt(row.reduce(function (a, x) { return a + x * x; }, 0)) });
    });
    var r = rank(matrix, 1e-8);
    rows.forEach(function (x) { x.status = x.sensitivity < 1e-9 ? "unidentifiable" : x.sensitivity < 1e-4 ? "weak" : "identifiable"; });
    return { ok: true, base: base, outputs: outs, params: params, matrix: matrix, rank: r, rows: rows, diagnostics: r < params.length ? [{ severity: "warn", code: "identifiability.rank", message: "Sensitivity rank " + r + " < " + params.length + " parameters; some parameters are weakly identifiable." }] : [] };
  }
  function quantile(arr, q) {
    var a = arr.filter(isNum).slice().sort(function (x, y) { return x - y; });
    if (!a.length) return NaN;
    var p = (a.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p);
    return lo === hi ? a[lo] : a[lo] + (a[hi] - a[lo]) * (p - lo);
  }
  function uncertainty(system, opts) {
    opts = opts || {};
    var samples = opts.samples || 24, seed = opts.seed || 20261211;
    var rnd = mulberry32(seed);
    var params = (opts.params || sampleable(system)).slice(0, opts.maxParams || 8);
    var runs = [], failures = 0;
    for (var i = 0; i < samples; i++) {
      var values = {};
      params.forEach(function (pid) {
        var s = system.symbols[pid], lo = s.min, hi = s.max;
        if (!(hi > lo)) return;
        values[pid] = lo + (hi - lo) * rnd();
      });
      var res = withValues(system, values, function () { return U.NexusDAE.solve(system, Object.assign({}, system.options, opts.solve || {})); });
      if (res.ok) runs.push(res); else failures++;
    }
    if (!runs.length) return { ok: false, error: "all Monte Carlo runs failed", samples: samples, failures: failures };
    var outs = outputIds(runs[0]);
    var result = { ok: true, samples: samples, failures: failures, params: params, outputs: {}, t: runs[0].series.t || [] };
    outs.forEach(function (id) {
      var series = runs.map(function (r) { return r.series[id] || []; });
      var mean = [], std = [], p05 = [], p95 = [];
      for (var j = 0; j < result.t.length; j++) {
        var vals = series.map(function (s) { return s[j]; }).filter(isNum);
        if (!vals.length) { mean.push(NaN); std.push(NaN); p05.push(NaN); p95.push(NaN); continue; }
        var m = vals.reduce(function (a, x) { return a + x; }, 0) / vals.length;
        var v = vals.reduce(function (a, x) { return a + (x - m) * (x - m); }, 0) / Math.max(1, vals.length - 1);
        mean.push(m); std.push(Math.sqrt(v)); p05.push(quantile(vals, 0.05)); p95.push(quantile(vals, 0.95));
      }
      result.outputs[id] = { mean: mean, std: std, p05: p05, p95: p95, series: series };
    });
    return result;
  }
  U.NexusAnalysis = { sensitivity: sensitivity, uncertainty: uncertainty, sampleable: sampleable, rank: rank, quantile: quantile };
})(window);
