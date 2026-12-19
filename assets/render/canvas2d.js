/* U3VE 2D view renderer. Canvas-based, dependency-free. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var STOPS = [[0, [9, 40, 58]], [0.3, [20, 120, 150]], [0.55, [46, 200, 220]], [0.78, [94, 242, 255]], [1, [255, 201, 143]]];
  function lerp(a, b, t) { return a + (b - a) * t; }
  function colorAt(t) {
    t = Math.max(0, Math.min(1, t));
    for (var i = 1; i < STOPS.length; i++) if (t <= STOPS[i][0]) { var a = STOPS[i - 1], b = STOPS[i], k = (t - a[0]) / (b[0] - a[0] || 1); return [Math.round(lerp(a[1][0], b[1][0], k)), Math.round(lerp(a[1][1], b[1][1], k)), Math.round(lerp(a[1][2], b[1][2], k))]; }
    return STOPS[STOPS.length - 1][1];
  }
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }
  function fmt(v, d) { if (!isFinite(v)) return "—"; var a = Math.abs(v); if (a !== 0 && (a < 0.01 || a >= 10000)) return v.toExponential(1); return v.toFixed(d == null ? 2 : d); }

  function setup(canvas) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), r = canvas.getBoundingClientRect();
    var w = Math.max(2, r.width), h = Math.max(2, r.height);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h };
  }
  function fitBox(w, h, b, pad, equal) {
    var rx = Math.max(1e-9, b.x[1] - b.x[0]), ry = Math.max(1e-9, b.y[1] - b.y[0]);
    if (equal) {
      var s = Math.min((w - pad * 2) / rx, (h - pad * 2) / ry);
      return { sx: s, sy: s, tx: (w - rx * s) / 2 - b.x[0] * s, ty: (h - ry * s) / 2 + b.y[1] * s };
    }
    var sx = (w - pad * 2) / rx, sy = (h - pad * 2) / ry;
    return { sx: sx, sy: sy, tx: pad - b.x[0] * sx, ty: h - pad + b.y[0] * sy };
  }
  function X(f, x) { return f.tx + x * f.sx; }
  function Y(f, y) { return f.ty - y * f.sy; }

  function axes(ctx, w, h, f, b, view, opts) {
    opts = opts || {};
    ctx.font = "9px 'IBM Plex Mono', monospace";
    ctx.strokeStyle = "rgba(94,242,255,.10)"; ctx.fillStyle = "rgba(138,162,179,.75)"; ctx.lineWidth = 1;
    var ticks = opts.ticks || 4;
    for (var i = 0; i <= ticks; i++) {
      var x = b.x[0] + (b.x[1] - b.x[0]) * i / ticks, sx = X(f, x);
      ctx.beginPath(); ctx.moveTo(sx, 8); ctx.lineTo(sx, h - 8); ctx.stroke();
      ctx.textAlign = "center"; ctx.fillText(fmt(x, Math.abs(b.x[1] - b.x[0]) < 5 ? 2 : 1), sx, h - 1);
      var y = b.y[0] + (b.y[1] - b.y[0]) * i / ticks, sy = Y(f, y);
      ctx.beginPath(); ctx.moveTo(8, sy); ctx.lineTo(w - 8, sy); ctx.stroke();
      ctx.textAlign = "right"; ctx.fillText(fmt(y, Math.abs(b.y[1] - b.y[0]) < 5 ? 2 : 1), 30, sy + 3);
    }
    ctx.textAlign = "left"; ctx.fillStyle = "rgba(94,242,255,.75)";
    if (view.xLabel) ctx.fillText(view.xLabel, 10, h - 12);
    if (view.yLabel) { ctx.save(); ctx.translate(10, 14); ctx.fillText(view.yLabel, 0, 0); ctx.restore(); }
    ctx.textAlign = "left";
  }
  function boundsOf(view) {
    if (view.type === "contour" || view.type === "heatmap") {
      if (typeof view.xs[0] === "string") return { x: [0, view.xs.length], y: [0, view.ys.length] };
      return { x: [view.xs[0], view.xs[view.xs.length - 1]], y: [view.ys[0], view.ys[view.ys.length - 1]] };
    }
    if (view.type === "field") {
      var xs = view.arrows.map(function (a) { return a.x; }), ys = view.arrows.map(function (a) { return a.y; });
      if (view.heatmap) { xs = view.heatmap.xs; ys = view.heatmap.ys; }
      return { x: [Math.min.apply(null, xs), Math.max.apply(null, xs)], y: [Math.min.apply(null, ys), Math.max.apply(null, ys)] };
    }
    if (view.type === "phase") {
      var tx = view.trajectory.map(function (p) { return p[0]; }), ty = view.trajectory.map(function (p) { return p[1]; });
      view.arrows.forEach(function (a) { tx.push(a.x); ty.push(a.y); });
      var x0 = Math.min.apply(null, tx), x1 = Math.max.apply(null, tx), y0 = Math.min.apply(null, ty), y1 = Math.max.apply(null, ty);
      var pad = Math.max((x1 - x0), (y1 - y0)) * 0.08 + 1e-6;
      return { x: [x0 - pad, x1 + pad], y: [y0 - pad, y1 + pad] };
    }
    if (view.type === "bifurcation") {
      var xv = view.points.map(function (p) { return p.x; });
      return { x: [view.rRange[0], view.rRange[1]], y: [Math.min.apply(null, xv), Math.max.apply(null, xv)] };
    }
    if (view.type === "cobweb") {
      var cv = view.curve.map(function (p) { return p.x; });
      var lo = Math.min.apply(null, cv), hi = Math.max.apply(null, cv);
      return { x: [lo, hi], y: [lo, hi] };
    }
    if (view.type === "graph") return { x: [-1.25, 1.25], y: [-1.25, 1.25] };
    if (view.type === "transform") return { x: [-2.4, 2.4], y: [-2.4, 2.4] };
    if (view.type === "spectrum") {
      var px = view.points.map(function (p) { return p.re; }), py = view.points.map(function (p) { return p.im; });
      var r = Math.max(1, Math.max.apply(null, px.map(Math.abs)), Math.max.apply(null, py.map(Math.abs))) * 1.35;
      return { x: [-r, r], y: [-r, r] };
    }
    if (view.type === "scatter") {
      var sx = view.points.map(function (p) { return p.x; }), sy = view.points.map(function (p) { return p.y; });
      if (!sx.length) return { x: [0, 1], y: [0, 1] };
      var xmin = Math.min.apply(null, sx), xmax = Math.max.apply(null, sx), ymin = Math.min.apply(null, sy), ymax = Math.max.apply(null, sy);
      var padx = (xmax - xmin) * 0.08 || 0.5, pady = (ymax - ymin) * 0.08 || 0.5;
      return { x: [xmin - padx, xmax + padx], y: [ymin - pady, ymax + pady] };
    }
    return { x: [0, 1], y: [0, 1] };
  }
  function heatImage(ctx, xs, ys, values, f, b, alpha) {
    var nx = xs.length, ny = ys.length, min = Infinity, max = -Infinity;
    values.forEach(function (r) { r.forEach(function (v) { if (isFinite(v)) { if (v < min) min = v; if (v > max) max = v; } }); });
    if (!isFinite(min)) return;
    var off = document.createElement("canvas"); off.width = nx; off.height = ny;
    var octx = off.getContext("2d"), img = octx.createImageData(nx, ny);
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var v = values[j][i], t = isFinite(v) ? (v - min) / (max - min || 1) : 0;
      var c = colorAt(t), k = ((ny - 1 - j) * nx + i) * 4;
      img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = isFinite(v) ? 255 : 0;
    }
    octx.putImageData(img, 0, 0);
    var x0 = X(f, b.x[0]), y0 = Y(f, b.y[1]), x1 = X(f, b.x[1]), y1 = Y(f, b.y[0]);
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha; ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, x0, y0, x1 - x0, y1 - y0); ctx.restore();
    return { min: min, max: max };
  }
  function colorbar(ctx, w, h, min, max) {
    if (!isFinite(min)) return;
    var x = w - 16, y = 18, hh = h - 40;
    for (var i = 0; i < hh; i++) { var t = 1 - i / hh; ctx.fillStyle = rgba(colorAt(t), 0.9); ctx.fillRect(x, y + i, 6, 1); }
    ctx.font = "8px 'IBM Plex Mono', monospace"; ctx.fillStyle = "rgba(138,162,179,.8)"; ctx.textAlign = "right";
    ctx.fillText(fmt(max, 2), x - 3, y + 7); ctx.fillText(fmt(min, 2), x - 3, y + hh);
  }
  function arrow(ctx, x0, y0, x1, y1, color, width) {
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width || 1;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    var a = Math.atan2(y1 - y0, x1 - x0), s = 4.5;
    ctx.beginPath(); ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - s * Math.cos(a - 0.4), y1 - s * Math.sin(a - 0.4));
    ctx.lineTo(x1 - s * Math.cos(a + 0.4), y1 - s * Math.sin(a + 0.4));
    ctx.closePath(); ctx.fill();
  }

  function draw(canvas, view) {
    var s = setup(canvas), ctx = s.ctx, w = s.w, h = s.h;
    var b = boundsOf(view);
    var equal = ["phase", "graph", "transform", "spectrum", "cobweb", "scatter"].indexOf(view.type) >= 0;
    var f = fitBox(w, h, b, 34, equal);
    if (view.type === "contour") {
      var rng = heatImage(ctx, view.xs, view.ys, view.values, f, b, 0.42);
      (view.levels || []).forEach(function (lv) {
        var t = rng ? (lv.level - rng.min) / (rng.max - rng.min || 1) : 0.5;
        ctx.strokeStyle = rgba(colorAt(t), 0.9); ctx.lineWidth = lv.level === 0 ? 1.8 : 1;
        (lv.segments || []).forEach(function (sg) {
          ctx.beginPath(); ctx.moveTo(X(f, sg[0]), Y(f, sg[1])); ctx.lineTo(X(f, sg[2]), Y(f, sg[3])); ctx.stroke();
        });
      });
      if (view.path) {
        ctx.strokeStyle = "#ffb15c"; ctx.lineWidth = 1.8; ctx.beginPath();
        view.path.forEach(function (p, i) { var x = X(f, p[0]), y = Y(f, p[1]); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
        view.path.forEach(function (p, i) { if (i % Math.max(1, Math.floor(view.path.length / 30)) === 0) { ctx.fillStyle = "#ffb15c"; ctx.beginPath(); ctx.arc(X(f, p[0]), Y(f, p[1]), 1.7, 0, Math.PI * 2); ctx.fill(); } });
      }
      axes(ctx, w, h, f, b, view);
      if (rng) colorbar(ctx, w, h, rng.min, rng.max);
    } else if (view.type === "heatmap") {
      if (typeof view.xs[0] === "string") {
        var nx = view.xs.length, ny = view.ys.length, cw = (w - 70) / nx, ch = (h - 50) / ny;
        var all = [].concat.apply([], view.values), mn = Math.min.apply(null, all), mx = Math.max.apply(null, all);
        for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
          var v = view.values[j][i], t = (v - mn) / (mx - mn || 1);
          ctx.fillStyle = rgba(colorAt(t), 0.85); ctx.fillRect(40 + i * cw, 20 + j * ch, cw - 2, ch - 2);
          ctx.fillStyle = "rgba(3,7,11,.9)"; ctx.font = "11px 'IBM Plex Mono', monospace"; ctx.textAlign = "center";
          ctx.fillText(fmt(v, 3), 40 + i * cw + cw / 2, 20 + j * ch + ch / 2 + 4);
        }
        ctx.fillStyle = "rgba(138,162,179,.8)"; ctx.font = "9px 'IBM Plex Mono', monospace"; ctx.textAlign = "center";
        view.xs.forEach(function (x, i) { ctx.fillText(x, 40 + i * cw + cw / 2, h - 12); });
        ctx.textAlign = "right"; view.ys.forEach(function (y, j) { ctx.fillText(y, 34, 20 + j * ch + ch / 2 + 3); });
      } else {
        var rng2 = heatImage(ctx, view.xs, view.ys, view.values, f, b, 0.92);
        axes(ctx, w, h, f, b, view);
        if (rng2) colorbar(ctx, w, h, rng2.min, rng2.max);
      }
    } else if (view.type === "field") {
      if (view.heatmap) { var hr = heatImage(ctx, view.heatmap.xs, view.heatmap.ys, view.heatmap.values, f, b, 0.22); if (hr) colorbar(ctx, w, h, hr.min, hr.max); }
      var maxM = 0; view.arrows.forEach(function (a) { maxM = Math.max(maxM, a.mag || Math.hypot(a.dx, a.dy)); });
      var cell = Math.min((w - 68) / 15, (h - 68) / 15) * 0.42;
      view.arrows.forEach(function (a) {
        var m = a.mag || Math.hypot(a.dx, a.dy); if (!m) return;
        var x0 = X(f, a.x), y0 = Y(f, a.y), ux = a.dx / (maxM || 1) * cell * 2.4, uy = a.dy / (maxM || 1) * cell * 2.4;
        arrow(ctx, x0 - ux / 2, y0 + uy / 2, x0 + ux / 2, y0 - uy / 2, "rgba(94,242,255,.65)", 1);
      });
      (view.streamlines || []).forEach(function (line) {
        ctx.strokeStyle = "rgba(255,177,92,.75)"; ctx.lineWidth = 1.2; ctx.beginPath();
        line.forEach(function (p, i) { var x = X(f, p[0]), y = Y(f, p[1]); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
      });
      axes(ctx, w, h, f, b, view);
    } else if (view.type === "phase") {
      var maxM2 = view.maxMag || 1;
      (view.arrows || []).forEach(function (a) {
        var x0 = X(f, a.x), y0 = Y(f, a.y), ux = a.dx / (maxM2 || 1) * 9, uy = a.dy / (maxM2 || 1) * 9;
        arrow(ctx, x0 - ux / 2, y0 + uy / 2, x0 + ux / 2, y0 - uy / 2, "rgba(94,242,255,.32)", 1);
      });
      ctx.strokeStyle = "#5ef2ff"; ctx.lineWidth = 1.6; ctx.beginPath();
      view.trajectory.forEach(function (p, i) { var x = X(f, p[0]), y = Y(f, p[1]); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
      [[view.start, "#3ddc97"], [view.end, "#ffb15c"]].forEach(function (q) { if (!q[0]) return; ctx.save(); ctx.shadowColor = q[1]; ctx.shadowBlur = 12; ctx.fillStyle = q[1]; ctx.beginPath(); ctx.arc(X(f, q[0][0]), Y(f, q[0][1]), 4, 0, Math.PI * 2); ctx.fill(); ctx.restore(); });
      axes(ctx, w, h, f, b, view);
    } else if (view.type === "bifurcation") {
      ctx.fillStyle = "rgba(94,242,255,.55)";
      view.points.forEach(function (p) { ctx.fillRect(X(f, p.r), Y(f, p.x), 1.1, 1.1); });
      axes(ctx, w, h, f, b, view);
    } else if (view.type === "cobweb") {
      ctx.strokeStyle = "rgba(138,162,179,.4)"; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(f, b.x[0]), Y(f, b.x[0])); ctx.lineTo(X(f, b.x[1]), Y(f, b.x[1])); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = "#5ef2ff"; ctx.lineWidth = 1.6; ctx.beginPath();
      view.curve.forEach(function (p, i) { var x = X(f, p.x), y = Y(f, p.y); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
      ctx.strokeStyle = "#ffb15c"; ctx.lineWidth = 1; ctx.beginPath();
      view.path.forEach(function (p, i) { var x = X(f, p[0]), y = Y(f, p[1]); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
      axes(ctx, w, h, f, b, view);
    } else if (view.type === "graph") {
      var nodes = view.nodes, edges = view.edges;
      edges.forEach(function (e) {
        var a = nodes[e.source], c = nodes[e.target]; if (!a || !c) return;
        var x0 = X(f, a.x), y0 = Y(f, a.y), x1 = X(f, c.x), y1 = Y(f, c.y);
        ctx.strokeStyle = "rgba(94,242,255," + (0.18 + Math.min(0.5, e.weight / 8)) + ")"; ctx.lineWidth = 0.8 + Math.min(2.4, e.weight / 2);
        if (view.directed) arrow(ctx, x0, y0, x1, y1, ctx.strokeStyle, ctx.lineWidth);
        else { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
      });
      nodes.forEach(function (n) {
        var x = X(f, n.x), y = Y(f, n.y), r = n.size || 5;
        ctx.save(); ctx.shadowColor = "rgba(94,242,255,.8)"; ctx.shadowBlur = 10; ctx.fillStyle = "rgba(8,42,56,.95)"; ctx.strokeStyle = "#5ef2ff"; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
        ctx.fillStyle = "rgba(230,244,248,.92)"; ctx.font = "9px 'IBM Plex Mono', monospace"; ctx.textAlign = "center"; ctx.fillText(n.label, x, y - r - 4);
      });
    } else if (view.type === "transform") {
      ctx.strokeStyle = "rgba(94,242,255,.14)"; ctx.lineWidth = 1;
      view.grid.forEach(function (line) { ctx.beginPath(); line.forEach(function (p, i) { var x = X(f, p[0]), y = Y(f, p[1]); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke(); });
      ctx.strokeStyle = "rgba(138,162,179,.45)"; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(X(f, 0), Y(f, 0), f.sx, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = "#ffb15c"; ctx.lineWidth = 2; ctx.beginPath();
      view.ellipse.forEach(function (p, i) { var x = X(f, p[0]), y = Y(f, p[1]); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.closePath(); ctx.stroke();
      view.eigenvectors.forEach(function (v, i) { arrow(ctx, X(f, 0), Y(f, 0), X(f, v[0] * 1.7), Y(f, v[1] * 1.7), i ? "#3ddc97" : "#ff6b9d", 1.6); });
      ctx.strokeStyle = "rgba(138,162,179,.6)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(f, b.x[0]), Y(f, 0)); ctx.lineTo(X(f, b.x[1]), Y(f, 0)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(X(f, 0), Y(f, b.y[0])); ctx.lineTo(X(f, 0), Y(f, b.y[1])); ctx.stroke();
      ctx.fillStyle = "rgba(138,162,179,.75)"; ctx.font = "9px 'IBM Plex Mono', monospace";
      ctx.fillText("unit circle", X(f, 0.7), Y(f, 0.8)); ctx.fillStyle = "#ffb15c"; ctx.fillText("A·circle", X(f, 0.8), Y(f, -0.9));
    } else if (view.type === "spectrum") {
      ctx.strokeStyle = "rgba(138,162,179,.5)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(f, b.x[0]), Y(f, 0)); ctx.lineTo(X(f, b.x[1]), Y(f, 0)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(X(f, 0), Y(f, b.y[0])); ctx.lineTo(X(f, 0), Y(f, b.y[1])); ctx.stroke();
      view.points.forEach(function (p) {
        var x = X(f, p.re), y = Y(f, p.im);
        ctx.save(); ctx.shadowColor = "#ffb15c"; ctx.shadowBlur = 14; ctx.fillStyle = "#ffb15c"; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.fillStyle = "rgba(230,244,248,.9)"; ctx.font = "9px 'IBM Plex Mono', monospace"; ctx.textAlign = "left";
        ctx.fillText("(" + fmt(p.re, 2) + (p.im ? (p.im > 0 ? "+" : "−") + fmt(Math.abs(p.im), 2) + "i" : "") + ")", x + 8, y - 6);
      });
      ctx.fillStyle = "rgba(138,162,179,.7)"; ctx.font = "9px 'IBM Plex Mono', monospace"; ctx.fillText("Re", w - 20, Y(f, 0) - 5); ctx.fillText("Im", X(f, 0) + 5, 16);
    } else if (view.type === "scatter") {
      if (view.colorBy) {
        var zs = view.points.map(function (p) { return p.z; }), mn2 = Math.min.apply(null, zs), mx2 = Math.max.apply(null, zs);
        view.points.forEach(function (p) { var t = (p.z - mn2) / (mx2 - mn2 || 1); ctx.fillStyle = rgba(colorAt(t), 0.7); ctx.fillRect(X(f, p.x) - 1, Y(f, p.y) - 1, 2, 2); });
      } else {
        ctx.fillStyle = "rgba(94,242,255,.65)";
        view.points.forEach(function (p) { ctx.beginPath(); ctx.arc(X(f, p.x), Y(f, p.y), 2.2, 0, Math.PI * 2); ctx.fill(); });
      }
      if (view.fit) {
        var x0 = b.x[0], x1 = b.x[1], y0 = view.fit.intercept + view.fit.slope * x0, y1 = view.fit.intercept + view.fit.slope * x1;
        ctx.strokeStyle = "#ffb15c"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(f, x0), Y(f, y0)); ctx.lineTo(X(f, x1), Y(f, y1)); ctx.stroke();
      }
      axes(ctx, w, h, f, b, view);
    }
  }
  U.Canvas2D = { draw: draw, colorAt: colorAt, fmt: fmt };
})(window);
