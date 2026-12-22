/* U3VE synthesis runtime.
   Converts an equation bank into a standard ModelSpec and computes a sampled
   solution surface. The output is a normal U3VE scene + views contract, so the
   existing renderer, planner and validation layers stay in charge. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var LS_PENDING = "u3ve.synth.pending";
  var DATA = Object.create(null);

  function fin(v) { return typeof v === "number" && isFinite(v); }
  function installInterp() {
    if (!global.Expr || !global.Expr.FUNCS) return;
    global.Expr.FUNCS.interp = function (name, x) {
      var table = DATA[String(name)];
      if (!table || !table.x.length || !fin(x)) return NaN;
      var xs = table.x, ys = table.y;
      if (x < xs[0] || x > xs[xs.length - 1]) return NaN;
      var lo = 0, hi = xs.length - 1;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
      var span = xs[hi] - xs[lo];
      return span === 0 ? ys[lo] : ys[lo] + (ys[hi] - ys[lo]) * (x - xs[lo]) / span;
    };
  }
  function setData(bank) {
    DATA = Object.create(null);
    (bank.datasets || []).forEach(function (d) {
      var xs = (d.x || []).map(function (v) {
        if (typeof v === "number") return v;
        var n = Number(v);
        return v !== "" && isFinite(n) ? n : Date.parse(v);
      });
      var series = (d.series || [])[0];
      var ys = series && series.data ? series.data.map(function (v) { return typeof v === "number" ? v : Number(v); }) : [];
      var pairs = [];
      for (var i = 0; i < xs.length && i < ys.length; i++) if (fin(xs[i]) && fin(ys[i])) pairs.push([xs[i], ys[i]]);
      pairs.sort(function (a, b) { return a[0] - b[0]; });
      DATA[d.id] = { x: pairs.map(function (p) { return p[0]; }), y: pairs.map(function (p) { return p[1]; }) };
    });
  }
  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }
  function labelOf(bank, name) {
    var s = bank.symbols && bank.symbols[name];
    return s ? (s.label || name) : name;
  }
  function unitOf(bank, name) {
    var s = bank.symbols && bank.symbols[name];
    return s && s.unit ? s.unit : "";
  }
  function axisLabel(bank, name) {
    var s = bank.symbols && bank.symbols[name];
    return s ? ((s.label || name) + (s.unit ? " [" + s.unit + "]" : "")) : name;
  }
  function datasetRefs(bank) {
    var names = [], seen = Object.create(null);
    var texts = [];
    (bank.equations || []).forEach(function (e) { texts.push(e.lhs || "", e.rhs || ""); });
    (bank.constraints || []).forEach(function (c) { texts.push(c.lhs || "", c.rhs || ""); });
    texts.forEach(function (text) {
      var re = /interp\s*\(\s*["']([^"']+)["']/g, m;
      while ((m = re.exec(text))) if (!seen[m[1]]) { seen[m[1]] = 1; names.push(m[1]); }
    });
    return names;
  }
  function auditDatasets(analysis) {
    var bank = analysis.bank, have = Object.create(null);
    (bank.datasets || []).forEach(function (d) { if (d && d.id) have[d.id] = d; });
    datasetRefs(bank).forEach(function (name) {
      var d = have[name];
      if (!d) {
        analysis.diagnostics.push({ severity: "error", code: "dataset.missing", message: "interp(\"" + name + "\") has no dataset in the bank." });
      } else if (!d.x || !d.x.length || !d.series || !d.series.length) {
        analysis.diagnostics.push({ severity: "error", code: "dataset.empty", message: "Dataset \"" + name + "\" has no x/series rows." });
      }
    });
    analysis.errors = analysis.diagnostics.filter(function (d) { return d.severity === "error"; });
    analysis.ok = analysis.errors.length === 0;
  }
  function resolve(bank, opts) {
    var analysis = U.SynthesisBank.analyze(bank);
    auditDatasets(analysis);
    opts = opts || {};
    var x = opts.x || analysis.suggested.x;
    var y = opts.y || analysis.suggested.y;
    var z = opts.z || analysis.suggested.z;
    if (!x || !analysis.bank.symbols[x]) x = analysis.axes[0];
    if (!y || !analysis.bank.symbols[y]) y = analysis.axes.filter(function (a) { return a !== x; })[0] || x;
    if (!z || !analysis.bank.symbols[z]) z = analysis.outputs[0] || null;
    return { analysis: analysis, x: x, y: y, z: z };
  }
  function domainOf(sym) {
    if (!sym) return [0, 1];
    var a = fin(sym.min) ? sym.min : 0, b = fin(sym.max) ? sym.max : 1;
    return a === b ? [a - 0.5, a + 0.5] : [a, b];
  }
  function evalZ(bank, z, scope) {
    if (!z) return NaN;
    if (bank.symbols[z] && scope[z] != null) return scope[z];
    try { return global.Expr.compile(String(z))(scope); } catch (e) { return NaN; }
  }
  function baseScope(analysis, opts) {
    var bank = analysis.bank, sc = {};
    Object.keys(bank.symbols).forEach(function (k) {
      var s = bank.symbols[k];
      if (fin(s.value)) sc[k] = s.value;
    });
    var over = (opts && opts.params) || {};
    Object.keys(over).forEach(function (k) {
      if (fin(over[k])) sc[k] = over[k];
    });
    return sc;
  }

  function sample(bank, opts) {
    opts = opts || {};
    setData(bank);
    var r = resolve(bank, opts);
    var analysis = r.analysis, x = r.x, y = r.y, z = r.z;
    if (!x || !y) return { analysis: analysis, x: x, y: y, z: z, xs: [], ys: [], zs: [], valid: [], error: "No axis candidate with a finite domain." };
    var dx = domainOf(analysis.bank.symbols[x]), dy = domainOf(analysis.bank.symbols[y]);
    var n = clamp(Math.round(opts.resolution || analysis.bank.options.resolution || 42), 8, 96);
    var xs = [], ys = [], zs = [], valid = [], feasible = [], rows = [], maxResidual = 0, failures = 0, iterations = 0, constraintFails = 0;
    var single = x === y;
    var prev = null, prevScope = null;
    var prevRow = null, prevRowScope = null;
    for (var j = 0; j < n; j++) {
      ys.push(dy[0] + (dy[1] - dy[0]) * j / (n - 1));
    }
    for (var i = 0; i < n; i++) xs.push(dx[0] + (dx[1] - dx[0]) * i / (n - 1));
    for (var jj = 0; jj < n; jj++) {
      var row = [], vrow = [], frow = [], rowSolutions = [], rowScopes = [];
      for (var ii = 0; ii < n; ii++) {
        var sc = baseScope(analysis, opts);
        sc[x] = xs[ii];
        if (!single) sc[y] = ys[jj];
        var init = (prevRow && prevRow[ii]) || prev;
        var base = (prevRowScope && prevRowScope[ii]) || prevScope;
        var sol = U.SynthesisSolver.solve(analysis, sc, {
          init: init,
          homotopy: base ? { base: base, steps: 6 } : null,
          maxIterations: analysis.bank.options.maxIterations,
          tolerance: analysis.bank.options.tolerance
        });
        var value = sol.solverOk ? evalZ(analysis.bank, z, sol.values) : NaN;
        if (!fin(value)) value = NaN;
        if (fin(sol.residual)) maxResidual = Math.max(maxResidual, sol.residual);
        if (!sol.solverOk) failures++;
        iterations += sol.iterations || 0;
        var feasibleHere = !(sol.constraints && sol.constraints.some(function (c) { return !c.ok; }));
        if (!feasibleHere) constraintFails++;
        row.push(value); vrow.push(fin(value)); frow.push(feasibleHere && fin(value));
        if (sol.solverOk) { prev = sol.values; prevScope = sc; rowSolutions[ii] = sol.values; rowScopes[ii] = sc; }
        if (ii % Math.max(1, Math.floor(n / 6)) === 0 && jj % Math.max(1, Math.floor(n / 6)) === 0 && fin(value)) {
          var rr = [xs[ii], single ? 0 : ys[jj], value];
          analysis.outputs.forEach(function (o) { if (o !== z && rr.length < 9) rr.push(fin(sol.values[o]) ? sol.values[o] : NaN); });
          rows.push(rr);
        }
      }
      zs.push(row); valid.push(vrow); feasible.push(frow);
      prevRow = rowSolutions; prevRowScope = rowScopes;
    }
    /* Metrics are defined only over Number.isFinite grid values. NaN and ±Infinity
       are holes in the surface, never samples that may widen its output range. */
    var finite = [], feasibleCount = 0;
    zs.forEach(function (row) { row.forEach(function (v) { if (typeof v === "number" && Number.isFinite(v)) finite.push(v); }); });
    feasible.forEach(function (row) { row.forEach(function (v) { if (v) feasibleCount++; }); });
    var min = finite.length ? Math.min.apply(null, finite) : 0;
    var max = finite.length ? Math.max.apply(null, finite) : 1;
    if (min === max) { min -= 0.5; max += 0.5; }
    var total = n * n;
    return {
      analysis: analysis, x: x, y: y, z: z, xs: xs, ys: ys, zs: zs, valid: valid,
      feasible: feasible, constraintMask: feasible,
      domain: { x: dx, y: dy, z: [min, max] }, rows: rows,
      stats: {
        points: total, finite: finite.length, failures: failures, constraints: constraintFails,
        feasible: feasibleCount, feasibleRatio: total ? feasibleCount / total : 0,
        violations: constraintFails, nonFinite: total - finite.length,
        residual: maxResidual, iterations: iterations,
        min: min, max: max, mean: finite.length ? finite.reduce(function (a, b) { return a + b; }, 0) / finite.length : NaN
      },
      labels: { x: axisLabel(analysis.bank, x), y: axisLabel(analysis.bank, y), z: z ? axisLabel(analysis.bank, z) : "output" },
      error: null
    };
  }

  function scene(s, opts) {
    if (s.x === s.y) {
      return {
        meshes: [],
        lines: [{ points: s.xs.map(function (x, i) { return [x, 0, fin(s.zs[0][i]) ? s.zs[0][i] : s.domain.z[0]]; }), color: "#5ef2ff", width: 2 }],
        points: [],
        bounds: { x: s.domain.x, y: [0, 0], z: s.domain.z },
        axes: { x: s.labels.x, y: "sample", z: s.labels.z },
        autoRotate: false
      };
    }
    var n = s.xs.length, m = s.ys.length, vertices = [], faces = [], violationPoints = [];
    for (var j = 0; j < m; j++) for (var i = 0; i < n; i++) {
      vertices.push([s.xs[i], s.ys[j], fin(s.zs[j][i]) ? s.zs[j][i] : s.domain.z[0]]);
      if (s.feasible && s.feasible[j] && !s.feasible[j][i] && fin(s.zs[j][i]) && (i + j) % 2 === 0) {
        violationPoints.push([s.xs[i], s.ys[j], s.zs[j][i]]);
      }
    }
    function idx(j, i) { return j * n + i; }
    for (var jj = 0; jj < m - 1; jj++) for (var ii = 0; ii < n - 1; ii++) {
      if (!s.valid[jj][ii] || !s.valid[jj][ii + 1] || !s.valid[jj + 1][ii + 1] || !s.valid[jj + 1][ii]) continue;
      faces.push([idx(jj, ii), idx(jj, ii + 1), idx(jj + 1, ii + 1), idx(jj + 1, ii)]);
    }
    return {
      meshes: [{ vertices: vertices, faces: faces, colorMode: "height", opacity: 0.82 }],
      points: violationPoints.length ? [{ points: violationPoints, color: "#ff7a6b", size: 4 }] : [],
      bounds: { x: s.domain.x, y: s.domain.y, z: s.domain.z },
      axes: { x: s.labels.x, y: s.labels.y, z: s.labels.z },
      autoRotate: true
    };
  }

  function contourView(s) {
    var levels = [], lo = s.domain.z[0], hi = s.domain.z[1];
    for (var i = 0; i < 5; i++) {
      var level = lo + (hi - lo) * (i + 1) / 6;
      var segs = U.Runtime.utils.marchingSquares(s.zs, s.xs, s.ys, level);
      levels.push({ level: level, segments: segs });
    }
    return { id: "synth-contour", type: "contour", title: "Solution level sets", xs: s.xs, ys: s.ys, values: s.zs, levels: levels, xLabel: s.labels.x, yLabel: s.labels.y };
  }
  function heatmapView(s) {
    return { id: "synth-heatmap", type: "heatmap", title: "Solution heatmap", xs: s.xs, ys: s.ys, values: s.zs, xLabel: s.labels.x, yLabel: s.labels.y };
  }
  function lineView(s) {
    var j = Math.floor(s.ys.length / 2);
    return { id: "synth-line", type: "line", title: "Slice at " + s.y + " = " + s.ys[j].toFixed(3), x: s.xs, series: [{ label: s.labels.z, data: s.zs[j], color: "#5ef2ff" }], xLabel: s.labels.x, yLabel: s.labels.z };
  }
  function parallelView(s) {
    var dims = [{ id: s.x, label: s.labels.x }, { id: s.y, label: s.labels.y }, { id: s.z, label: s.labels.z }];
    (s.analysis.outputs || []).forEach(function (id) {
      if (id === s.z || dims.length >= 6) return;
      if (dims.some(function (d) { return d.id === id; })) return;
      dims.push({ id: id, label: axisLabel(s.analysis.bank, id) });
    });
    var rows = s.rows.slice(0, 80);
    var values = rows.map(function (r) { return r.slice(0, dims.length); });
    var mins = dims.map(function (_, i) { return Math.min.apply(null, values.map(function (r) { return r[i]; })); });
    var maxs = dims.map(function (_, i) { return Math.max.apply(null, values.map(function (r) { return r[i]; })); });
    return {
      id: "synth-parallel", type: "parallel", title: "Parallel coordinates · solved samples",
      dimensions: dims.map(function (d, i) { return { id: d.id, label: d.label, min: mins[i], max: maxs[i] }; }),
      rows: values, xLabel: "variables", yLabel: "normalised value"
    };
  }
  function views(s) {
    if (!s || s.error) return [];
    if (s.x === s.y) return [lineView(s)];
    return [heatmapView(s), contourView(s), lineView(s), parallelView(s)];
  }
  function indicators(s) {
    if (!s || s.error) return [];
    return [
      { label: "Grid", value: s.xs.length + " × " + s.ys.length, dec: 0, tone: "accent" },
      { label: "Finite points", value: s.stats.finite + " / " + s.stats.points, dec: 0, tone: s.stats.finite === s.stats.points ? "green" : "warm" },
      { label: "Solver failures", value: s.stats.failures, dec: 0, tone: s.stats.failures ? "warm" : "green" },
      { label: "Feasible", value: s.stats.feasible + " / " + s.stats.points, dec: 0, tone: s.stats.feasible === s.stats.points ? "green" : "warm" },
      { label: "Max residual", value: s.stats.residual, dec: 6, tone: s.stats.residual < 1e-6 ? "green" : "warm" },
      { label: "Iterations", value: s.stats.iterations, dec: 0 },
      { label: "Range", value: s.domain.z[0].toFixed(3) + " … " + s.domain.z[1].toFixed(3), dec: 0 }
    ];
  }

  function preview(bank, opts) {
    var s = sample(bank, opts);
    return { analysis: s.analysis, sample: s, scene: s.error ? null : scene(s, opts), views: views(s), indicators: indicators(s), warnings: s.error ? [s.error] : [] };
  }

  function toModel(bank, opts) {
    opts = opts || {};
    var r = resolve(bank, opts);
    var analysis = r.analysis, x = r.x, y = r.y, z = r.z;
    if (!analysis.ok) throw new Error(analysis.errors[0] ? analysis.errors[0].message : "The equation bank is not solvable.");
    if (!x || !y || !z) throw new Error("The bank needs two axis variables and one output.");
    var params = {};
    Object.keys(analysis.bank.symbols).forEach(function (k) {
      var s = analysis.bank.symbols[k];
      if (k === x || k === y) return;
      if (s.role !== "parameter" && s.role !== "independent") return;
      params[k] = {
        label: s.label || k, min: s.min, max: s.max, step: s.step,
        value: s.value, unit: s.unit || "", group: s.source === "atlas" ? "Atlas" : "Bank", priority: 0.7
      };
    });
    var id = opts.id || ("synth-" + slug(bank.id || bank.title));
    /* An implicit system is solved point by point. The stand has no Newton
       iteration of its own, so re-solving there produced an empty scene. The
       solved 36×36 grid travels with the model and is drawn as-is. */
    var grid = null;
    if (analysis.method === "newton") {
      var g = sample(analysis.bank, { resolution: 36, x: x, y: y, z: z });
      if (!g.error) {
        grid = {
          x: g.x, y: g.y, z: g.z, xs: g.xs, ys: g.ys,
          zs: g.zs.map(function (row) { return row.map(function (v) { return typeof v === "number" && isFinite(v) ? v : null; }); }),
          feasible: g.feasible, domain: g.domain, labels: g.labels, stats: g.stats,
          resolution: g.xs.length, method: "newton"
        };
      }
    }
    return {
      id: id, family: "synthesis", title: opts.title || bank.title || "Synthesized system",
      description: opts.description || bank.description || ("A solved system built from " + analysis.counts.equations + " bank equations."),
      formulaText: "bank · " + analysis.counts.symbols + " symbols · " + analysis.counts.equations + " equations · solve → " + z,
      independent: [x, y],
      domain: (function () { var d = {}; d[x] = domainOf(analysis.bank.symbols[x]); d[y] = domainOf(analysis.bank.symbols[y]); return d; })(),
      params: params,
      synth: {
        schema: "u3ve.synth/1.0", bank: analysis.bank,
        axes: { x: x, y: y, z: z }, inputs: analysis.axes.slice(), outputs: analysis.outputs.slice(),
        resolution: opts.resolution || analysis.bank.options.resolution || 42,
        method: analysis.method,
        grid: grid
      },
      units: (function () { var u = {}; u[x] = unitOf(analysis.bank, x); u[y] = unitOf(analysis.bank, y); u[z] = unitOf(analysis.bank, z); return u; })(),
      sources: ["U3VE equation bank synthesis"],
      custom: true, version: "13.0", node: opts.node || "lab"
    };
  }

  function slug(s) {
    return String(s || "system").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "system";
  }

  /* The stored grid is valid only for the parameter values it was solved with;
     a moved slider must fall back to a real solve. */
  function gridUsable(model, params) {
    var grid = model.synth && model.synth.grid;
    if (!grid || !grid.zs || !grid.xs || !grid.ys) return false;
    var defaults = model.params || {};
    return Object.keys(params || {}).every(function (k) {
      var p = defaults[k];
      if (!p || typeof p.value !== "number") return false;
      return Math.abs(Number(params[k]) - p.value) <= 1e-9 * (1 + Math.abs(p.value));
    });
  }
  function gridSample(model) {
    var grid = model.synth.grid;
    var zs = grid.zs.map(function (row) { return row.map(function (v) { return v == null ? NaN : Number(v); }); });
    var valid = zs.map(function (row) { return row.map(function (v) { return isFinite(v); }); });
    return {
      x: grid.x, y: grid.y, z: grid.z, xs: grid.xs, ys: grid.ys, zs: zs, valid: valid,
      feasible: grid.feasible || valid, domain: grid.domain, labels: grid.labels,
      rows: [], stats: grid.stats || {}, error: null, fromGrid: true,
      analysis: U.SynthesisBank ? U.SynthesisBank.analyze(model.synth.bank) : null
    };
  }
  function compute(model, analysis, params, simState) {
    var bank = model.synth && model.synth.bank;
    if (!bank) return { family: "synthesis", scene: null, views: [], indicators: [], samples: [], warnings: ["No synthesis bank attached to this model."], meta: {} };
    if (gridUsable(model, params) && !(simState && simState.basis && (simState.basis.x || simState.basis.y || simState.basis.z))) {
      var gs = gridSample(model);
      return {
        family: "synthesis", scene: scene(gs), views: views(gs), indicators: indicators(gs), samples: [],
        warnings: [],
        meta: { method: model.synth.method || "newton", equations: (model.synth.bank.equations || []).length,
          points: gs.stats.points, failures: gs.stats.failures || 0, residual: gs.stats.residual || 0, grid: true }
      };
    }
    var basis = simState && simState.basis || {};
    var bare = function (id) { return U.AxisBasis && U.AxisBasis.bare ? U.AxisBasis.bare(id) : String(id || "").replace(/^(param|out):/, ""); };
    var sx = bare(basis.x), sy = bare(basis.y), sz = bare(basis.z);
    var opts = {
      x: sx && bank.symbols[sx] ? sx : (model.synth.axes && model.synth.axes.x),
      y: sy && bank.symbols[sy] ? sy : (model.synth.axes && model.synth.axes.y),
      z: sz && bank.symbols[sz] ? sz : (model.synth.axes && model.synth.axes.z),
      resolution: model.synth.resolution, params: params || {}
    };
    var p = preview(bank, opts);
    var s = p.sample;
    var warnings = [];
    if (s.error) warnings.push(s.error);
    if (s.stats && s.stats.failures) warnings.push(s.stats.failures + " grid point(s) did not converge; the surface has holes.");
    if (s.stats && s.stats.constraints) warnings.push(s.stats.constraints + " grid point(s) violate a constraint; the surface stays complete and violations are marked.");
    return {
      family: "synthesis", scene: p.scene, views: p.views, indicators: p.indicators,
      samples: [], warnings: warnings,
      meta: { method: model.synth.method || "newton", equations: s.analysis.counts.equations, unknowns: s.analysis.counts.unknowns, failures: s.stats.failures, residual: s.stats.residual, points: s.stats.points }
    };
  }

  function openInStand(bank, opts) {
    var model = toModel(bank, opts);
    try { localStorage.setItem(LS_PENDING, JSON.stringify(model)); } catch (e) { throw new Error("Could not store the synthesized model in localStorage."); }
    location.href = "index.html#node=lab&model=" + encodeURIComponent(model.id);
    return model;
  }

  function install() {
    if (U.Runtime && U.Runtime.families) U.Runtime.families.synthesis = compute;
  }
  installInterp();
  install();

  U.Synthesis = {
    sample: sample, scene: scene, views: views, indicators: indicators, preview: preview,
    toModel: toModel, compute: compute, resolve: resolve, openInStand: openInStand,
    pendingKey: LS_PENDING, data: function () { return DATA; }
  };
})(window);
