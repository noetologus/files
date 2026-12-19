/* Simulation scenario adapter.
   Evaluates named outputs over a time-like cursor, then builds line, stacked,
   radar, bar and scatter views. It is deliberately separate from the ODE
   integrator: a scenario is a precomputed family, not a state-space solver. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var utils = U.Runtime.utils;
  var families = U.Runtime.families;

  function evalAt(fn, scope, t) {
    try {
      var v = fn(utils.merge(scope, { t: t }));
      return isFinite(v) ? v : NaN;
    } catch (e) { return NaN; }
  }

  families.sim = function (model, analysis, params, simState) {
    var sim = model.sim || {};
    var exprs = model.exprs || {};
    var ids = Object.keys(exprs);
    if (!ids.length) return utils.empty("sim", ["No scenario expressions found."]);

    var tvar = analysis.independents.filter(function (v) { return v.symbol === "t"; })[0];
    var domain = tvar ? tvar.domain : { min: 0, max: 24 };
    var gridCfg = (simState && simState.grid) || {};
    var steps = Math.max(21, Math.min(401, Math.round(gridCfg.chart || sim.steps || 121)));
    var xs = utils.linspace(domain.min, domain.max, steps);
    var scope = utils.baseScope(analysis, params);
    var compiled = {};
    ids.forEach(function (id) { compiled[id] = utils.compiled(model, id); });

    // Outputs may depend on other outputs (gas depends on demand/solar/wind).
    // Evaluate in dependency order and publish each result into the scope.
    var deps = {};
    ids.forEach(function (id) {
      deps[id] = compiled[id] && compiled[id].ast ? global.Expr.varsOf(compiled[id].ast).filter(function (v) { return ids.indexOf(v) >= 0; }) : [];
    });
    var order = [], seen = {};
    function visit(id, stack) {
      if (seen[id] || stack[id]) return;
      stack[id] = 1;
      deps[id].forEach(function (d) { visit(d, stack); });
      seen[id] = 1;
      order.push(id);
    }
    ids.forEach(function (id) { visit(id, {}); });
    ids.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });

    function evalScope(fn, sc) {
      try { var v = fn(sc); return isFinite(v) ? v : NaN; } catch (e) { return NaN; }
    }
    function evalAll(base, t) {
      var sc = utils.merge(base, { t: t }), out = {};
      order.forEach(function (id) {
        var v = compiled[id] ? evalScope(compiled[id], sc) : NaN;
        sc[id] = v; out[id] = v;
      });
      return out;
    }

    var series = {};
    ids.forEach(function (id) { series[id] = []; });
    xs.forEach(function (t) {
      var values = evalAll(scope, t);
      ids.forEach(function (id) { series[id].push(values[id]); });
    });

    var defs = sim.series || ids.map(function (id, i) {
      return { id: id, label: id, unit: "", color: ["#5ef2ff", "#ffb15c", "#3ddc97", "#ff6b9d", "#a78bfa"][i % 5] };
    });
    var byId = {};
    defs.forEach(function (d) { byId[d.id] = d; });

    var active = (simState && simState.active) || {};
    function isActive(id) { return active[id] !== false; }
    var cursor = simState && isFinite(simState.cursor) ? simState.cursor : (sim.cursor != null ? sim.cursor : (domain.min + domain.max) / 2);
    cursor = utils.clamp(cursor, domain.min, domain.max);

    function at(id) {
      var arr = series[id];
      if (!arr || !arr.length) return NaN;
      var f = (cursor - domain.min) / (domain.max - domain.min || 1) * (arr.length - 1);
      var i = Math.floor(f), j = Math.min(arr.length - 1, i + 1), k = f - i;
      var a = arr[i], b = arr[j];
      if (!isFinite(a)) return b;
      if (!isFinite(b)) return a;
      return a + (b - a) * k;
    }

    var activeDefs = defs.filter(function (d) { return isActive(d.id) && series[d.id]; });
    var groups = [], groupMap = {};
    activeDefs.forEach(function (d) {
      var u = d.unit || "value";
      if (!groupMap[u]) { groupMap[u] = []; groups.push(u); }
      groupMap[u].push(d);
    });

    var views = [];
    groups.forEach(function (unit, gi) {
      var ds = groupMap[unit];
      views.push({
        id: "series-" + gi, type: "line",
        title: gi === 0 ? "Scenario over time" : ("Scenario · " + unit),
        x: xs,
        series: ds.map(function (d) { return { label: d.label, data: series[d.id], color: d.color, fill: false }; }),
        xLabel: "t", yLabel: unit, cursor: cursor
      });
    });

    var stackIds = (sim.stacked || []).filter(function (id) { return isActive(id) && series[id]; });
    if (stackIds.length) {
      var stackUnit = (byId[stackIds[0]] && byId[stackIds[0]].unit) || "value";
      views.push({
        id: "stacked", type: "stacked", title: "Composition",
        x: xs,
        series: stackIds.map(function (id) {
          var d = byId[id] || {};
          return { label: d.label || id, data: series[id], color: d.color || "#5ef2ff" };
        }),
        xLabel: "t", yLabel: stackUnit, cursor: cursor
      });
    }

    var radarIds = (sim.radar || []).filter(function (id) { return series[id]; });
    if (radarIds.length) {
      var defaults = {};
      analysis.parameters.forEach(function (p) { defaults[p.id] = p.defaultValue; });
      var baseScope = utils.baseScope(analysis, defaults);
      var baseValues = evalAll(baseScope, cursor);
      function atBase(id) { return baseValues[id]; }
      var axes = radarIds.map(function (id) {
        var d = byId[id] || {};
        var cur = Math.abs(at(id)), base = Math.abs(atBase(id));
        var max = Math.max(cur, base, 1e-9);
        return { id: id, label: d.label || id, unit: d.unit || "", max: max };
      });
      views.push({
        id: "radar", type: "radar", title: "Snapshot across scales",
        axes: axes.map(function (a) { return { label: a.label, unit: a.unit, max: a.max }; }),
        series: [
          { label: "Current", color: "#5ef2ff", values: axes.map(function (a) { return Math.abs(at(a.id)) / a.max; }), raw: axes.map(function (a) { return at(a.id); }) },
          { label: "Baseline", color: "#ffb15c", values: axes.map(function (a) { return Math.abs(atBase(a.id)) / a.max; }), raw: axes.map(function (a) { return atBase(a.id); }) }
        ],
        cursor: cursor
      });
    }

    if (activeDefs.length) {
      // A bar chart with mixed units is misleading. Use the largest unit group
      // (usually GW/MW) and leave the other units to their own line views.
      var barUnit = Object.keys(groupMap).sort(function (a, b) { return groupMap[b].length - groupMap[a].length; })[0];
      var barDefs = groupMap[barUnit] || activeDefs;
      views.push({
        id: "snapshot", type: "bar", title: "Current snapshot · " + barUnit,
        x: barDefs.map(function (d) { return d.label; }),
        series: [{ label: "now", data: barDefs.map(function (d) { return at(d.id); }), color: "#5ef2ff" }],
        xLabel: "", yLabel: barUnit
      });
    }

    if (series.price && series.demand) {
      views.push({
        id: "price-demand", type: "scatter", title: "Price vs demand",
        points: xs.map(function (t, i) { return { x: series.demand[i], y: series.price[i] }; }),
        xLabel: "demand", yLabel: "price", color: "#a78bfa"
      });
    }

    if (activeDefs.length) {
      var heatDefs = activeDefs.slice(0, 6), heatBins = 24, heatCols = [];
      for (var hb = 0; hb < heatBins; hb++) {
        var hi = Math.round(hb / (heatBins - 1) * (xs.length - 1));
        heatCols.push(xs[hi]);
      }
      var heatRows = [], heatValues = [];
      heatDefs.forEach(function (d) {
        var arr = series[d.id], lo = Infinity, hiV = -Infinity;
        arr.forEach(function (v) { if (isFinite(v)) { if (v < lo) lo = v; if (v > hiV) hiV = v; } });
        var span = hiV - lo || 1;
        heatRows.push(d.label || d.id);
        heatValues.push(heatCols.map(function (_, bi) {
          var i = Math.round(bi / (heatBins - 1) * (arr.length - 1));
          return isFinite(arr[i]) ? (arr[i] - lo) / span : 0;
        }));
      });
      views.push({
        id: "heatmap", type: "heatmap", title: "Output intensity matrix",
        rows: heatRows, cols: heatCols, values: heatValues,
        xLabel: "t", yLabel: "output", color: "#5ef2ff"
      });

      var histDef = activeDefs.filter(function (d) { return d.id === "gas"; })[0] || activeDefs[0];
      var histArr = (series[histDef.id] || []).filter(isFinite);
      if (histArr.length > 4) {
        var hMin = Math.min.apply(null, histArr), hMax = Math.max.apply(null, histArr);
        var hBins = 16, hStep = (hMax - hMin || 1) / hBins;
        var counts = [];
        for (var hh = 0; hh < hBins; hh++) counts.push(0);
        histArr.forEach(function (v) {
          var bi = Math.min(hBins - 1, Math.max(0, Math.floor((v - hMin) / hStep)));
          counts[bi]++;
        });
        views.push({
          id: "histogram", type: "histogram", title: "Distribution · " + (histDef.label || histDef.id),
          bins: counts.map(function (c, i) { return { label: (hMin + i * hStep).toFixed(2), count: c }; }),
          xLabel: (histDef.label || histDef.id) + (histDef.unit ? ", " + histDef.unit : ""), yLabel: "samples",
          color: histDef.color || "#5ef2ff"
        });
      }
    }

    function buildHolo() {
      var cfg = sim.holo || {};
      if (cfg === false) return null;
      var editable = analysis.parameters.filter(function (p) {
        return p.editable !== false && isFinite(p.min) && isFinite(p.max) && p.max > p.min;
      });
      if (!editable.length) return null;
      var presentation = model.presentation || {};
      var outputDefs = defs.filter(function (d) { return series[d.id]; });
      if (!outputDefs.length) return null;
      var wantedOut = cfg.output || presentation.metric;
      var defaultOut = outputDefs.filter(function (d) { return d.id === wantedOut; })[0] || outputDefs[0];
      var surfaceId = (simState && simState.surfaceParam) || analysis.surfaceParam || cfg.param || presentation.param;
      var surfaceParam = editable.filter(function (p) { return p.id === surfaceId; })[0] || editable[1] || editable[0];
      var motion = (simState && simState.motion) || {};

      var spec = U.AxisBasis ? U.AxisBasis.info(analysis, null, model) : null;
      var basis = U.AxisBasis ? U.AxisBasis.normalize(simState && simState.basis, spec) : {
        x: "time", y: "param:" + surfaceParam.id, z: "out:" + defaultOut.id
      };

      function dimOf(id) {
        if (id === "time") return { kind: "time", raw: "time", id: "time", label: "t", unit: "h", min: domain.min, max: domain.max };
        if (String(id).indexOf("param:") === 0) {
          var pid = String(id).slice(6);
          var p = editable.filter(function (x) { return x.id === pid; })[0];
          if (p) return { kind: "param", raw: id, id: p.id, label: p.name, unit: p.unit || "", min: p.min, max: p.max };
        }
        if (String(id).indexOf("out:") === 0) {
          var oid = String(id).slice(4);
          var d = outputDefs.filter(function (x) { return x.id === oid; })[0];
          if (d) return { kind: "output", raw: id, id: d.id, label: d.label, unit: d.unit || "" };
        }
        return null;
      }
      var xd = dimOf(basis.x), yd = dimOf(basis.y), zd = dimOf(basis.z);
      if (!xd || xd.kind === "output") xd = dimOf("time");
      if (!yd || yd.kind === "output" || yd.raw === xd.raw) {
        yd = editable.filter(function (p) { return p.id !== (xd.kind === "param" ? xd.id : null); }).map(function (p) { return dimOf("param:" + p.id); }).filter(Boolean)[0] || dimOf("time");
      }
      if (!zd || zd.kind !== "output") zd = dimOf("out:" + defaultOut.id);
      if (xd.raw === yd.raw) yd = dimOf("time");
      var outId = zd.id;
      var outDef = byId[outId] || { label: outId, unit: "" };
      var axisParams = [xd, yd].filter(function (d) { return d.kind === "param"; }).map(function (d) { return d.id; });
      var surfaceId2 = axisParams[0] || surfaceParam.id;
      var surfaceDef = editable.filter(function (p) { return p.id === surfaceId2; })[0] || surfaceParam;

      var nx = Math.max(9, Math.min(81, Math.round((simState && simState.grid && simState.grid.nx) || ((sim.steps || 121) / 3))));
      var ny = Math.max(5, Math.min(41, Math.round((simState && simState.grid && simState.grid.ny) || 11)));
      var xRange = xd.kind === "time" ? [domain.min, domain.max] : [xd.min, xd.max];
      var yRange = yd.kind === "time" ? [domain.min, domain.max] : [yd.min, yd.max];
      var xsH = utils.linspace(xRange[0], xRange[1], nx);
      var ysH = utils.linspace(yRange[0], yRange[1], ny);
      var zmin = Infinity, zmax = -Infinity;

      function applyDim(local, d, value) {
        if (!d || d.kind !== "param") return;
        local[d.id] = value;
      }
      function timeAt(xv, yv) {
        if (xd.kind === "time") return xv;
        if (yd.kind === "time") return yv;
        return cursor;
      }
      function surfaceFor(base) {
        var verts = [];
        for (var j = 0; j < ny; j++) {
          for (var i = 0; i < nx; i++) {
            var local = utils.merge(base, {});
            applyDim(local, xd, xsH[i]);
            applyDim(local, yd, ysH[j]);
            var vals = evalAll(local, timeAt(xsH[i], ysH[j]));
            var z = vals[outId];
            if (!isFinite(z)) z = NaN;
            else { if (z < zmin) zmin = z; if (z > zmax) zmax = z; }
            verts.push([xsH[i], ysH[j], z]);
          }
        }
        return verts;
      }
      var verts = surfaceFor(scope);
      if (!isFinite(zmin) || !isFinite(zmax) || zmax - zmin < 1e-9) return null;
      var defaults = {};
      analysis.parameters.forEach(function (p) { defaults[p.id] = p.defaultValue; });
      var differs = analysis.parameters.some(function (p) {
        if (!p.editable || axisParams.indexOf(p.id) >= 0) return false;
        var v = params[p.id] != null ? params[p.id] : p.defaultValue;
        return Math.abs(v - p.defaultValue) > 1e-9;
      });
      var compareBaseline = !simState || simState.compareBaseline !== false;
      var baseVerts = (differs && compareBaseline) ? surfaceFor(utils.baseScope(analysis, defaults)) : null;
      var faces = [];
      function idx(j, i) { return j * nx + i; }
      for (var jj = 0; jj < ny - 1; jj++) for (var ii = 0; ii < nx - 1; ii++) {
        var a = verts[idx(jj, ii)], b = verts[idx(jj, ii + 1)], c = verts[idx(jj + 1, ii + 1)], d = verts[idx(jj + 1, ii)];
        if ([a, b, c, d].every(function (v) { return isFinite(v[2]); })) faces.push([idx(jj, ii), idx(jj, ii + 1), idx(jj + 1, ii + 1), idx(jj + 1, ii)]);
      }
      var lines = [];
      var rowStep = Math.max(1, Math.floor(ny / 4));
      for (var r = 0; r < ny; r += rowStep) {
        var row = [];
        for (var ri = 0; ri < nx; ri++) { var rv = verts[idx(r, ri)]; if (isFinite(rv[2])) row.push(rv); }
        if (row.length > 1) lines.push({ points: row, color: "rgba(94,242,255,.18)", width: 0.8 });
      }
      var colStep = Math.max(1, Math.floor(nx / 10));
      for (var c = 0; c < nx; c += colStep) {
        var col = [];
        for (var cj = 0; cj < ny; cj++) { var cv = verts[idx(cj, c)]; if (isFinite(cv[2])) col.push(cv); }
        if (col.length > 1) lines.push({ points: col, color: "rgba(94,242,255,.13)", width: 0.7 });
      }
      if (baseVerts) {
        var bRows = 5, bRowStep = Math.max(1, Math.floor((ny - 1) / (bRows - 1)));
        for (var br = 0; br < ny; br += bRowStep) {
          var brow = [];
          for (var bri = 0; bri < nx; bri++) { var brv = baseVerts[idx(br, bri)]; if (isFinite(brv[2])) brow.push(brv); }
          if (brow.length > 1) lines.push({ points: brow, color: "rgba(255,177,92,.55)", width: 0.9, dash: [3, 3] });
        }
        var bCols = 8, bColStep = Math.max(1, Math.floor((nx - 1) / (bCols - 1)));
        for (var bc = 0; bc < nx; bc += bColStep) {
          var bcol = [];
          for (var bcj = 0; bcj < ny; bcj++) { var bcv = baseVerts[idx(bcj, bc)]; if (isFinite(bcv[2])) bcol.push(bcv); }
          if (bcol.length > 1) lines.push({ points: bcol, color: "rgba(255,177,92,.32)", width: 0.8, dash: [3, 3] });
        }
      }
      var curX = xd.kind === "time" ? cursor : (params[xd.id] != null ? params[xd.id] : xd.min);
      var curY = yd.kind === "time" ? cursor : (params[yd.id] != null ? params[yd.id] : yd.min);
      var ci = Math.max(0, Math.min(nx - 1, Math.round((curX - xRange[0]) / ((xRange[1] - xRange[0]) || 1) * (nx - 1))));
      var cj = Math.max(0, Math.min(ny - 1, Math.round((curY - yRange[0]) / ((yRange[1] - yRange[0]) || 1) * (ny - 1))));
      var cursorLine = [], paramLine = [];
      for (var k = 0; k < ny; k++) { var kl = verts[idx(k, ci)]; if (isFinite(kl[2])) cursorLine.push(kl); }
      for (var k2 = 0; k2 < nx; k2++) { var kl2 = verts[idx(cj, k2)]; if (isFinite(kl2[2])) paramLine.push(kl2); }
      if (cursorLine.length > 1) lines.push({ points: cursorLine, color: "#ffd9a0", width: 1.7, glow: true });
      if (paramLine.length > 1) lines.push({ points: paramLine, color: "#3ddc97", width: 1.3, glow: true });
      lines.push({ points: [[curX, yRange[0], zmin], [curX, yRange[0], zmax]], color: "rgba(255,217,160,.32)", width: 0.9, dash: [4, 4] });
      lines.push({ points: [[curX, yRange[1], zmin], [curX, yRange[1], zmax]], color: "rgba(255,217,160,.32)", width: 0.9, dash: [4, 4] });
      var point = verts[idx(cj, ci)];
      var points = isFinite(point[2]) ? [{ points: [point], color: "#ffd9a0", size: 5 }] : [];

      function affectsOutput(id) {
        var p = editable.filter(function (x) { return x.id === id; })[0];
        if (!p || axisParams.indexOf(id) >= 0) return false;
        var base = utils.baseScope(analysis, params);
        axisParams.forEach(function (pid) {
          var ap = editable.filter(function (x) { return x.id === pid; })[0];
          if (ap) base[pid] = (ap.min + ap.max) / 2;
        });
        var alt = utils.merge(base, {});
        alt[id] = alt[id] + Math.max((p.max - p.min) * 0.05, 1e-3);
        return [0.2, 0.35, 0.5, 0.65, 0.8].some(function (f) {
          var t = domain.min + (domain.max - domain.min) * f;
          var v0 = evalAll(utils.merge(base, {}), t)[outId];
          var v1 = evalAll(utils.merge(alt, {}), t)[outId];
          return isFinite(v0) && isFinite(v1) && Math.abs(v1 - v0) > 1e-9;
        });
      }
      var deforms = false;
      editable.forEach(function (p) {
        if (motion[p.id] === true && affectsOutput(p.id)) deforms = true;
      });
      var axisMeta = editable.map(function (p) {
        return {
          id: p.id, label: p.name, unit: p.unit || "",
          value: params[p.id] != null ? params[p.id] : p.value,
          min: p.min, max: p.max,
          active: motion[p.id] === true,
          surface: axisParams.indexOf(p.id) >= 0
        };
      });
      return {
        holo: true,
        bounds: { x: xRange, y: yRange, z: [zmin, zmax] },
        grid: { nx: nx, ny: ny },
        axes: {
          x: xd.label + (xd.unit ? ", " + xd.unit : ""),
          y: yd.label + (yd.unit ? ", " + yd.unit : ""),
          z: outDef.label + (outDef.unit ? ", " + outDef.unit : "")
        },
        meshes: [{ vertices: verts, faces: faces, zbuffer: true, opacity: 0.94 }],
        lines: lines, points: points,
        basis: { x: xd.raw, y: yd.raw, z: zd.raw },
        holoMeta: {
          cursor: cursor, timeValue: cursor,
          basis: { x: xd.raw, y: yd.raw, z: zd.raw },
          xDim: { id: xd.raw, label: xd.label, unit: xd.unit, kind: xd.kind },
          yDim: { id: yd.raw, label: yd.label, unit: yd.unit, kind: yd.kind },
          zDim: { id: zd.raw, label: zd.label, unit: zd.unit, kind: zd.kind },
          surfaceParam: surfaceDef.id, surfaceLabel: surfaceDef.name, surfaceUnit: surfaceDef.unit || "",
          output: outId, outputLabel: outDef.label, outputUnit: outDef.unit || "",
          motion: motion, deforms: deforms, baseline: !!baseVerts, compareBaseline: compareBaseline,
          axes: axisMeta,
          param: surfaceDef.id, paramValue: params[surfaceDef.id] != null ? params[surfaceDef.id] : surfaceDef.value,
          paramLabel: surfaceDef.name, paramUnit: surfaceDef.unit,
          outputValue: point[2]
        }
      };
    }
    var scene = buildHolo();
    var indicators = [{ label: "Time", value: cursor, dec: 1, unit: "h", tone: "accent" }];
    activeDefs.slice(0, 5).forEach(function (d) {
      indicators.push({ label: d.label, value: at(d.id), dec: 3, unit: d.unit || "" });
    });
    if (series.demand && series.solar && series.wind) {
      var demand = at("demand"), renewable = at("solar") + at("wind");
      indicators.push({ label: "Renewable share", value: demand > 1e-9 ? renewable / demand * 100 : 0, dec: 1, unit: "%", tone: "green" });
    }
    if (series.co2) indicators.push({ label: "CO₂", value: at("co2"), dec: 3, unit: "", tone: "warm" });

    var samples = [];
    (model.fixtures || []).forEach(function (f) {
      var id = f.expr || f.id;
      if (!compiled[id]) return;
      var vars = f.vars || {};
      var ft = vars.t != null ? vars.t : cursor;
      var fbase = utils.merge(scope, vars);
      var actual = evalAll(fbase, ft)[id];
      samples.push({
        label: f.label || (id + " at " + JSON.stringify(vars)),
        expected: f.expected, actual: actual, tolerance: f.tolerance || 1e-6, mode: f.mode
      });
    });

    return {
      family: "sim", scene: scene, views: views, indicators: indicators, samples: samples, warnings: [],
      meta: { steps: steps, duration: domain.max - domain.min, points: xs.length, series: ids.length, cursor: cursor, grid: scene ? (scene.grid.nx + "×" + scene.grid.ny) : (steps + " steps"), holo: scene ? scene.holoMeta : null },
      sim: { duration: domain.max - domain.min, cursor: cursor, drivers: activeDefs.map(function (d) { return { id: d.id, label: d.label, unit: d.unit, color: d.color }; }) }
    };
  };
})(window);
