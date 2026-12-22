/* Canvas charts for the Solver Workbench. Dependency-free, DPR-aware and
   deliberately small: every chart is a projection of a solution envelope, not
   an independent source of truth. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var C = {
    bg: "rgba(4,8,12,.18)", grid: "rgba(94,242,255,.10)", axis: "rgba(138,162,179,.35)",
    ink: "#e6f4f8", muted: "#8aa2b3", dim: "#5d7284", cyan: "#5ef2ff", amber: "#ffb15c",
    green: "#3ddc97", pink: "#ff6b9d", violet: "#a78bfa"
  };
  function refreshColors() {
    if (typeof document === "undefined" || !document.documentElement) return;
    var cs = getComputedStyle(document.documentElement);
    function v(name, fallback) { var x = cs.getPropertyValue(name).trim(); return x || fallback; }
    C.bg = v("--bg2", C.bg); C.ink = v("--ink", C.ink); C.muted = v("--muted", C.muted);
    C.dim = v("--dim", C.dim); C.cyan = v("--cyan", C.cyan); C.amber = v("--amber", C.amber);
    C.green = v("--green", C.green); C.pink = v("--pink", C.pink); C.violet = v("--violet", C.violet);
    C.grid = v("--line", C.grid); C.axis = v("--line2", C.axis);
  }
  function setup(canvas) {
    if (!canvas) return null;
    refreshColors();
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(120, Math.round(rect.width || canvas.clientWidth || 320));
    var h = Math.max(90, Math.round(rect.height || canvas.clientHeight || 180));
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h };
  }
  function finite(v) { return typeof v === "number" && isFinite(v); }
  function fmt(v) {
    if (!finite(v)) return "—";
    var a = Math.abs(v);
    if (a === 0) return "0";
    if (a >= 1e4 || a < 1e-3) return v.toExponential(1);
    return String(Math.round(v * 1000) / 1000);
  }
  function nice(v) {
    if (!finite(v) || v === 0) return 1;
    var e = Math.floor(Math.log(Math.abs(v)) / Math.LN10);
    var f = Math.abs(v) / Math.pow(10, e);
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * Math.pow(10, e);
  }
  function frame(g, box, xmin, xmax, ymin, ymax, opts) {
    opts = opts || {};
    var ctx = g.ctx;
    ctx.fillStyle = C.bg; ctx.fillRect(box.x, box.y, box.w, box.h);
    var nx = 5, ny = 4;
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
    for (var i = 0; i <= nx; i++) {
      var x = box.x + box.w * i / nx;
      ctx.beginPath(); ctx.moveTo(x, box.y); ctx.lineTo(x, box.y + box.h); ctx.stroke();
    }
    for (var j = 0; j <= ny; j++) {
      var y = box.y + box.h * j / ny;
      ctx.beginPath(); ctx.moveTo(box.x, y); ctx.lineTo(box.x + box.w, y); ctx.stroke();
    }
    ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(box.x, box.y + box.h); ctx.lineTo(box.x + box.w, box.y + box.h); ctx.moveTo(box.x, box.y); ctx.lineTo(box.x, box.y + box.h); ctx.stroke();
    ctx.font = "9px 'IBM Plex Mono', monospace"; ctx.fillStyle = C.dim;
    for (var k = 0; k <= nx; k++) {
      var xv = xmin + (xmax - xmin) * k / nx;
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(fmt(xv), box.x + box.w * k / nx, box.y + box.h + 5);
    }
    for (var q = 0; q <= ny; q++) {
      var yv = ymax - (ymax - ymin) * q / ny;
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(fmt(opts.logY ? Math.pow(10, yv) : yv), box.x - 5, box.y + box.h * q / ny);
    }
    if (opts.title) {
      ctx.fillStyle = C.muted; ctx.font = "8px 'IBM Plex Mono', monospace"; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
      ctx.fillText(opts.title, box.x, box.y - 3);
    }
    return { x: function (v) { return box.x + (v - xmin) / (xmax - xmin || 1) * box.w; }, y: function (v) { return box.y + box.h - (v - ymin) / (ymax - ymin || 1) * box.h; } };
  }
  function bounds(points, logY) {
    var xs = [], ys = [];
    points.forEach(function (p) { if (finite(p.x)) xs.push(p.x); if (finite(p.y) && (!logY || p.y > 0)) ys.push(logY ? Math.log10(p.y) : p.y); });
    if (!xs.length) xs = [0, 1]; if (!ys.length) ys = [0, 1];
    var xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs);
    var ymin = Math.min.apply(null, ys), ymax = Math.max.apply(null, ys);
    if (xmin === xmax) { xmin -= 1; xmax += 1; }
    if (ymin === ymax) { ymin -= 1; ymax += 1; }
    var px = (xmax - xmin) * 0.06 || 1, py = (ymax - ymin) * 0.1 || 1;
    return { xmin: xmin - px, xmax: xmax + px, ymin: ymin - py, ymax: ymax + py };
  }
  function line(canvas, series, opts) {
    opts = opts || {};
    var g = setup(canvas); if (!g) return;
    var all = [];
    series.forEach(function (s) { (s.points || []).forEach(function (p) { all.push(p); }); });
    if (!all.length) { empty(g, opts.empty || "no data"); return; }
    var b = bounds(all, opts.logY);
    var box = { x: opts.left || 44, y: 18, w: g.w - (opts.left || 44) - 14, h: g.h - 50 };
    var m = frame(g, box, b.xmin, b.xmax, b.ymin, b.ymax, opts);
    series.forEach(function (s, si) {
      var pts = s.points || [];
      var drawable = function (p) { return finite(p.x) && finite(p.y) && (!opts.logY || p.y > 0); };
      if (!pts.some(drawable)) return;
      g.ctx.strokeStyle = s.color || [C.cyan, C.amber, C.green, C.pink, C.violet][si % 5];
      g.ctx.lineWidth = s.width || 1.8; g.ctx.setLineDash(s.dashed ? [4, 4] : []);
      g.ctx.beginPath();
      /* A point without a value is a gap, not a shortcut: filtering the nulls
         out and joining the survivors drew a straight line across a region
         where no solution exists. spanGaps opts back into that behaviour. */
      var pen = false;
      pts.forEach(function (p) {
        if (!drawable(p)) { if (!opts.spanGaps) pen = false; return; }
        var x = m.x(p.x), y = m.y(opts.logY ? Math.log10(p.y) : p.y);
        if (pen) g.ctx.lineTo(x, y); else g.ctx.moveTo(x, y);
        pen = true;
      });
      g.ctx.stroke(); g.ctx.setLineDash([]);
      if (s.dots) {
        g.ctx.fillStyle = s.color || C.cyan;
        pts.forEach(function (p) {
          if (!drawable(p)) return;
          g.ctx.beginPath(); g.ctx.arc(m.x(p.x), m.y(opts.logY ? Math.log10(p.y) : p.y), 2.4, 0, Math.PI * 2); g.ctx.fill();
        });
      }
    });
    legend(g, series, box);
  }
  function legend(g, series, box) {
    var x = box.x + 6, y = box.y + 8;
    g.ctx.font = "8px 'IBM Plex Mono', monospace"; g.ctx.textAlign = "left"; g.ctx.textBaseline = "middle";
    series.forEach(function (s, i) {
      if (!s.label) return;
      g.ctx.fillStyle = s.color || [C.cyan, C.amber, C.green, C.pink, C.violet][i % 5];
      g.ctx.fillRect(x, y - 2, 8, 2);
      g.ctx.fillStyle = C.muted; g.ctx.fillText(s.label, x + 12, y);
      y += 11;
    });
  }
  function empty(g, text) {
    g.ctx.fillStyle = C.dim; g.ctx.font = "10px 'IBM Plex Mono', monospace"; g.ctx.textAlign = "center"; g.ctx.textBaseline = "middle";
    g.ctx.fillText(text, g.w / 2, g.h / 2);
  }
  function bars(canvas, labels, values, opts) {
    opts = opts || {};
    var g = setup(canvas); if (!g) return;
    if (!values.length) { empty(g, opts.empty || "no data"); return; }
    var max = Math.max.apply(null, values.map(function (v) { return Math.abs(finite(v) ? v : 0); }).concat([1]));
    var box = { x: 54, y: 18, w: g.w - 68, h: g.h - 48 };
    var ctx = g.ctx;
    ctx.fillStyle = C.bg; ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(box.x, box.y + box.h); ctx.lineTo(box.x + box.w, box.y + box.h); ctx.stroke();
    var bw = box.w / values.length;
    values.forEach(function (v, i) {
      var h = Math.abs(finite(v) ? v : 0) / max * (box.h - 10);
      var x = box.x + i * bw + bw * .18, y = box.y + box.h - h;
      ctx.fillStyle = (v < 0 ? C.pink : (opts.color || C.cyan));
      ctx.globalAlpha = .8; ctx.fillRect(x, y, bw * .64, h); ctx.globalAlpha = 1;
      ctx.fillStyle = C.dim; ctx.font = "8px 'IBM Plex Mono', monospace"; ctx.textAlign = "center"; ctx.textBaseline = "top";
      if (labels[i]) ctx.fillText(String(labels[i]).slice(0, 12), x + bw * .32, box.y + box.h + 4);
    });
    ctx.fillStyle = C.muted; ctx.font = "8px 'IBM Plex Mono', monospace"; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
    if (opts.title) ctx.fillText(opts.title, box.x, box.y - 3);
  }
  function heatmap(canvas, grid, opts) {
    opts = opts || {};
    var g = setup(canvas); if (!g) return;
    if (!grid || !grid.length) { empty(g, opts.empty || "no grid"); return; }
    var rows = grid.length, cols = grid[0].length, box = { x: 46, y: 16, w: g.w - 60, h: g.h - 44 };
    var flat = []; grid.forEach(function (r) { r.forEach(function (v) { if (finite(v)) flat.push(v); }); });
    if (!flat.length) { empty(g, opts.empty || "no finite cells"); return; }
    var lo = Math.min.apply(null, flat), hi = Math.max.apply(null, flat);
    var ctx = g.ctx;
    for (var i = 0; i < rows; i++) for (var j = 0; j < cols; j++) {
      var v = grid[i][j];
      var t = finite(v) ? (v - lo) / (hi - lo || 1) : 0;
      ctx.fillStyle = "hsl(" + (190 - 150 * t) + ",75%," + (18 + 45 * t) + "%)";
      ctx.fillRect(box.x + j * box.w / cols, box.y + i * box.h / rows, box.w / cols + .5, box.h / rows + .5);
    }
    ctx.strokeStyle = C.axis; ctx.strokeRect(box.x, box.y, box.w, box.h);
    ctx.fillStyle = C.dim; ctx.font = "8px 'IBM Plex Mono', monospace"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
    ctx.fillText(fmt(hi), box.x - 5, box.y + 6); ctx.fillText(fmt(lo), box.x - 5, box.y + box.h - 6);
    if (opts.title) { ctx.textAlign = "left"; ctx.textBaseline = "bottom"; ctx.fillText(opts.title, box.x, box.y - 3); }
  }
  function phase(canvas, series, opts) {
    opts = opts || {};
    var g = setup(canvas); if (!g) return;
    if (!series || !series.length) { empty(g, opts.empty || "no trajectory"); return; }
    var pts = series.map(function (p) { return { x: p.x, y: p.y }; });
    var b = bounds(pts, false), box = { x: 44, y: 18, w: g.w - 58, h: g.h - 50 };
    var m = frame(g, box, b.xmin, b.xmax, b.ymin, b.ymax, opts);
    var ctx = g.ctx; ctx.strokeStyle = C.cyan; ctx.lineWidth = 1.8; ctx.beginPath();
    pts.forEach(function (p, i) { if (!finite(p.x) || !finite(p.y)) return; var x = m.x(p.x), y = m.y(p.y); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.stroke();
    if (pts.length) {
      ctx.fillStyle = C.green; ctx.beginPath(); ctx.arc(m.x(pts[0].x), m.y(pts[0].y), 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.pink; ctx.beginPath(); ctx.arc(m.x(pts[pts.length - 1].x), m.y(pts[pts.length - 1].y), 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  function scatter(canvas, points, opts) {
    opts = opts || {};
    var g = setup(canvas); if (!g) return;
    if (!points || !points.length) { empty(g, opts.empty || "no roots"); return; }
    var b = bounds(points, false), box = { x: 44, y: 18, w: g.w - 58, h: g.h - 50 };
    var m = frame(g, box, b.xmin, b.xmax, b.ymin, b.ymax, opts);
    points.forEach(function (p, i) {
      g.ctx.fillStyle = [C.cyan, C.amber, C.green, C.pink, C.violet][i % 5];
      g.ctx.beginPath(); g.ctx.arc(m.x(p.x), m.y(p.y), 4, 0, Math.PI * 2); g.ctx.fill();
      if (p.label) { g.ctx.fillStyle = C.muted; g.ctx.font = "8px 'IBM Plex Mono', monospace"; g.ctx.textAlign = "left"; g.ctx.textBaseline = "bottom"; g.ctx.fillText(p.label, m.x(p.x) + 6, m.y(p.y) - 3); }
    });
  }
  U.SolverCharts = { line: line, bars: bars, heatmap: heatmap, phase: phase, scatter: scatter, colors: C, version: "u3ve.solver.charts/1.0" };
})(typeof window !== "undefined" ? window : globalThis);
