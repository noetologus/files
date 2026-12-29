/* U3VE SVG charts: line, bar, stacked, radar, heatmap, histogram, area. Dependency-free. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var W = 560, H = 250;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(v) {
    if (!isFinite(v)) return "—";
    var a = Math.abs(v);
    if (a >= 1e9) return (v / 1e9).toFixed(1) + "B";
    if (a >= 1e6) return (v / 1e6).toFixed(1) + "M";
    if (a >= 1e4) return (v / 1e3).toFixed(1) + "k";
    if (a !== 0 && a < 0.01) return v.toExponential(1);
    return (Math.round(v * 100) / 100).toString();
  }
  var COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]{3,20})$/i;
  function safeColor(c, fallback) { return typeof c === "string" && COLOR_RE.test(c.trim()) ? c.trim() : fallback; }
  function openSvg(view) {
    var label = esc(view.title || view.yLabel || "chart");
    return '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="xMidYMid meet" class="chart-svg" role="img" aria-label="' + label + '"><title>' + label + "</title>";
  }
  function nice(min, max) {
    if (!isFinite(min) || !isFinite(max)) return [0, 1];
    if (min === max) { min -= 1; max += 1; }
    var span = max - min, step = Math.pow(10, Math.floor(Math.log10(span / 4)));
    var err = span / 4 / step;
    if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
    return [Math.floor(min / step) * step, Math.ceil(max / step) * step];
  }
  function timeLabel(ms, span) {
    if (!isFinite(ms)) return "—";
    var d = new Date(ms);
    var iso = d.toISOString();
    if (span < 2 * 3600000) return iso.slice(11, 16);
    if (span < 3 * 86400000) return iso.slice(5, 10) + " " + iso.slice(11, 16);
    return iso.slice(5, 10);
  }
  function axes(w, h, pad, xmin, xmax, ymin, ymax, xLabel, yLabel, xLabels, xKind) {
    var s = "";
    for (var i = 0; i <= 4; i++) {
      var y = ymin + (ymax - ymin) * i / 4, py = h - pad.b - (h - pad.t - pad.b) * i / 4;
      s += '<line x1="' + pad.l + '" y1="' + py + '" x2="' + (w - pad.r) + '" y2="' + py + '" stroke="rgba(94,242,255,.09)"/>';
      s += '<text x="' + (pad.l - 7) + '" y="' + (py + 3) + '" text-anchor="end" class="chart-tick">' + fmt(y) + "</text>";
    }
    for (var j = 0; j <= 4; j++) {
      var x = xmin + (xmax - xmin) * j / 4, px = pad.l + (w - pad.l - pad.r) * j / 4;
      var tick = (xLabels && xLabels.length) ? xLabels[Math.round(j / 4 * (xLabels.length - 1))] : (xKind === "time" ? timeLabel(x, xmax - xmin) : fmt(x));
      s += '<line x1="' + px + '" y1="' + pad.t + '" x2="' + px + '" y2="' + (h - pad.b) + '" stroke="rgba(94,242,255,.06)"/>';
      s += '<text x="' + px + '" y="' + (h - pad.b + 13) + '" text-anchor="middle" class="chart-tick">' + esc(tick) + "</text>";
    }
    if (xLabel) s += '<text x="' + pad.l + '" y="' + (h - 6) + '" text-anchor="start" class="chart-axis">' + esc(xLabel) + "</text>";
    if (yLabel) s += '<text x="' + pad.l + '" y="' + (pad.t - 8) + '" text-anchor="start" class="chart-axis">' + esc(yLabel) + "</text>";
    return s;
  }

  function line(view) {
    var x = view.x || [], series = (view.series || []).filter(function (s) { return s && s.data; });
    var vals = [];
    series.forEach(function (s) { s.data.forEach(function (v) { if (isFinite(v)) vals.push(v); }); });
    if (!vals.length) vals = [0, 1];
    var x0 = view.domain && view.domain.x ? view.domain.x[0] : (x[0] != null ? x[0] : 0);
    var x1 = view.domain && view.domain.x ? view.domain.x[1] : (x[x.length - 1] != null ? x[x.length - 1] : 1);
    if (x0 === x1) { x0 -= 1; x1 += 1; }
    var ymin, ymax;
    if (view.domain && view.domain.y) { ymin = view.domain.y[0]; ymax = view.domain.y[1]; }
    else { var ny = nice(Math.min.apply(null, vals), Math.max.apply(null, vals)); ymin = ny[0]; ymax = ny[1]; }
    if (ymin === ymax) { ymin -= 1; ymax += 1; }
    var pad = { l: 46, r: 14, t: 22, b: 28 };
    var plotW = W - pad.l - pad.r;
    var sy = (H - pad.t - pad.b) / (ymax - ymin || 1);
    var s = openSvg(view);
    s += axes(W, H, pad, x0, x1, ymin, ymax, view.xLabel, view.yLabel, view.xLabels, view.xKind);
    series.forEach(function (ser, si) {
      var color = safeColor(ser.color, ["#5ef2ff", "#ffb15c", "#3ddc97"][si % 3]);
      var d = "", started = false, firstX = null, lastX = null;
      ser.data.forEach(function (v, i) {
        if (!isFinite(v)) { started = false; return; }
        var xv = x[i] != null ? x[i] : i;
        var px = pad.l + (xv - x0) / (x1 - x0 || 1) * plotW, py = H - pad.b - (v - ymin) * sy;
        if (px < pad.l - 1 || px > W - pad.r + 1) { started = false; return; }
        if (firstX == null) firstX = px;
        lastX = px;
        d += (started ? "L" : "M") + px.toFixed(1) + " " + py.toFixed(1) + " "; started = true;
      });
      if (ser.fill && d) {
        s += '<path d="' + d + "L" + lastX.toFixed(1) + " " + (H - pad.b) + " L" + firstX.toFixed(1) + " " + (H - pad.b) + ' Z" fill="' + color + '" opacity=".10"/>';
      }
      s += '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + (ser.observed ? 2.2 : 1.8) + '" stroke-linejoin="round"' + (ser.dashed ? ' stroke-dasharray="5 4"' : "") + '/>';
    });
    if (series.length > 1) {
      series.forEach(function (ser, si) {
        var color = safeColor(ser.color, ["#5ef2ff", "#ffb15c", "#3ddc97"][si % 3]);
        s += '<rect x="' + (pad.l + si * 92) + '" y="6" width="7" height="7" fill="' + color + '"/>';
        s += '<text x="' + (pad.l + si * 92 + 11) + '" y="13" class="chart-legend">' + esc(ser.label || "") + "</text>";
      });
    }
    if (view.cursor != null && x.length > 1) {
      var cxp = pad.l + (view.cursor - x0) / (x1 - x0 || 1) * plotW;
      if (cxp >= pad.l && cxp <= W - pad.r) {
        s += '<line x1="' + cxp.toFixed(1) + '" y1="' + pad.t + '" x2="' + cxp.toFixed(1) + '" y2="' + (H - pad.b) + '" stroke="#ffd9a0" stroke-width="1" stroke-dasharray="3 3" opacity=".8"/>';
        s += '<text x="' + (cxp + 4).toFixed(1) + '" y="' + (pad.t + 9) + '" class="chart-tick" fill="#ffd9a0">t=' + fmt(view.cursor) + "</text>";
      }
    }
    if (view.marker != null) {
      var mx = pad.l + ((view.marker.x || 0) - x0) / (x1 - x0 || 1) * plotW, my = H - pad.b - ((view.marker.y || 0) - ymin) * sy;
      s += '<circle cx="' + mx + '" cy="' + my + '" r="3" fill="#ffd9a0"/>';
    }
    return s + "</svg>";
  }

  function bar(view) {
    var labels = view.x || [], series = view.series || [];
    var data = (series[0] && series[0].data) || [];
    var max = 0; data.forEach(function (v) { if (isFinite(v)) max = Math.max(max, v); });
    var ny = nice(0, max || 1); max = ny[1];
    var pad = { l: 46, r: 14, t: 22, b: 34 };
    var plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
    var bw = plotW / Math.max(1, data.length);
    var s = openSvg(view);
    s += axes(W, H, pad, 0, data.length, 0, max, view.xLabel, view.yLabel);
    var every = Math.max(1, Math.ceil(data.length / 12));
    data.forEach(function (v, i) {
      if (!isFinite(v)) return;
      /* v32.6: a negative value made height negative and the browser dropped the
         rect with "attribute height: A negative value is not valid". Clamp to 0. */
      var hgt = Math.max(0, v / max * plotH), x = pad.l + i * bw + bw * 0.15, y = H - pad.b - hgt;
      var color = safeColor(series[0] && series[0].color, "#5ef2ff");
      s += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + (bw * 0.7).toFixed(1) + '" height="' + hgt.toFixed(1) + '" fill="' + color + '" opacity=".72"/>';
      if (i % every === 0) s += '<text x="' + (x + bw * 0.35).toFixed(1) + '" y="' + (H - pad.b + 13) + '" text-anchor="middle" class="chart-tick">' + esc(labels[i] != null ? labels[i] : i) + "</text>";
    });
    return s + "</svg>";
  }


  function stacked(view) {
    var x = view.x || [];
    var series = (view.series || []).filter(function (s) { return s && s.data; });
    var totals = x.map(function (_, i) {
      return series.reduce(function (a, s) { var v = s.data[i]; return a + (isFinite(v) && v > 0 ? v : 0); }, 0);
    });
    var max = Math.max.apply(null, totals.concat([1]));
    var ny = nice(0, max); max = ny[1];
    var pad = { l: 46, r: 14, t: 26, b: 28 };
    var plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
    var sx = plotW / Math.max(1, x.length - 1);
    var sy = plotH / (max || 1);
    var s = openSvg(view);
    s += axes(W, H, pad, x[0] != null ? x[0] : 0, x[x.length - 1] != null ? x[x.length - 1] : 1, 0, max, view.xLabel, view.yLabel);
    var cum = x.map(function () { return 0; });
    series.forEach(function (ser, si) {
      var color = safeColor(ser.color, ["#5ef2ff", "#ffb15c", "#3ddc97"][si % 3]);
      var top = x.map(function (_, i) { var v = ser.data[i]; return cum[i] + (isFinite(v) && v > 0 ? v : 0); });
      var d = "";
      top.forEach(function (v, i) { d += (i ? "L" : "M") + (pad.l + i * sx).toFixed(1) + " " + (H - pad.b - v * sy).toFixed(1) + " "; });
      for (var i = x.length - 1; i >= 0; i--) d += "L" + (pad.l + i * sx).toFixed(1) + " " + (H - pad.b - cum[i] * sy).toFixed(1) + " ";
      s += '<path d="' + d + 'Z" fill="' + color + '" opacity=".28" stroke="' + color + '" stroke-width="1.2"/>';
      cum = top;
    });
    if (view.cursor != null && x.length > 1) {
      var cxp = pad.l + (view.cursor - x[0]) / (x[x.length - 1] - x[0] || 1) * plotW;
      if (cxp >= pad.l && cxp <= W - pad.r) {
        s += '<line x1="' + cxp.toFixed(1) + '" y1="' + pad.t + '" x2="' + cxp.toFixed(1) + '" y2="' + (H - pad.b) + '" stroke="#ffd9a0" stroke-width="1" stroke-dasharray="3 3" opacity=".85"/>';
        s += '<text x="' + (cxp + 4).toFixed(1) + '" y="' + (pad.t + 9) + '" class="chart-tick" fill="#ffd9a0">t=' + fmt(view.cursor) + "</text>";
      }
    }
    series.forEach(function (ser, si) {
      var color = safeColor(ser.color, ["#5ef2ff", "#ffb15c", "#3ddc97"][si % 3]);
      s += '<rect x="' + (pad.l + si * 84) + '" y="7" width="7" height="7" fill="' + color + '"/>';
      s += '<text x="' + (pad.l + si * 84 + 11) + '" y="14" class="chart-legend">' + esc(ser.label || "") + "</text>";
    });
    return s + "</svg>";
  }

  function radar(view) {
    var axes = view.axes || [], series = view.series || [];
    var n = Math.max(3, axes.length);
    var cx = W / 2, cy = H / 2 + 8, R = Math.min(W, H) * 0.31;
    function pt(i, r) {
      var a = -Math.PI / 2 + i * Math.PI * 2 / n;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }
    var s = openSvg(view);
    for (var k = 1; k <= 4; k++) {
      var poly = [];
      for (var i = 0; i < n; i++) { var p = pt(i, R * k / 4); poly.push(p[0].toFixed(1) + "," + p[1].toFixed(1)); }
      s += '<polygon points="' + poly.join(" ") + '" fill="none" stroke="rgba(94,242,255,.10)" stroke-width="1"/>';
    }
    axes.forEach(function (a, i) {
      var e = pt(i, R);
      s += '<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0].toFixed(1) + '" y2="' + e[1].toFixed(1) + '" stroke="rgba(94,242,255,.14)" stroke-width="1"/>';
      var lp = pt(i, R + 22);
      var anchor = Math.abs(lp[0] - cx) < 8 ? "middle" : (lp[0] > cx ? "start" : "end");
      s += '<text x="' + lp[0].toFixed(1) + '" y="' + (lp[1] + 3).toFixed(1) + '" text-anchor="' + anchor + '" class="chart-tick">' + esc(a.label) + "</text>";
      if (a.unit) s += '<text x="' + lp[0].toFixed(1) + '" y="' + (lp[1] + 13).toFixed(1) + '" text-anchor="' + anchor + '" class="chart-tick" opacity=".55">' + esc(a.unit) + "</text>";
    });
    series.forEach(function (ser, si) {
      var color = safeColor(ser.color, ["#5ef2ff", "#ffb15c", "#3ddc97"][si % 3]);
      var poly = (ser.values || []).map(function (v, i) {
        var p = pt(i, R * Math.max(0, Math.min(1, v || 0)));
        return p[0].toFixed(1) + "," + p[1].toFixed(1);
      });
      s += '<polygon points="' + poly.join(" ") + '" fill="' + color + '" opacity=".12" stroke="' + color + '" stroke-width="1.8"/>';
      (ser.values || []).forEach(function (v, i) {
        var p = pt(i, R * Math.max(0, Math.min(1, v || 0)));
        s += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2.2" fill="' + color + '"/>';
      });
    });
    series.forEach(function (ser, si) {
      var color = safeColor(ser.color, ["#5ef2ff", "#ffb15c", "#3ddc97"][si % 3]);
      s += '<rect x="' + (14 + si * 88) + '" y="7" width="7" height="7" fill="' + color + '"/>';
      s += '<text x="' + (14 + si * 88 + 11) + '" y="14" class="chart-legend">' + esc(ser.label || "") + "</text>";
    });
    return s + "</svg>";
  }

  function heatmap(view) {
    var rows = view.rows || [], cols = view.cols || [], values = view.values || [];
    var pad = { l: 72, r: 14, t: 26, b: 30 };
    var plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
    var cw = plotW / Math.max(1, cols.length), ch = plotH / Math.max(1, rows.length);
    var s = openSvg(view);
    var cLow = [6, 46, 62], cHigh = [184, 251, 255];
    values.forEach(function (row, ri) {
      (row || []).forEach(function (v, ci) {
        var t = Math.max(0, Math.min(1, isFinite(v) ? v : 0));
        var col = "rgb(" + Math.round(cLow[0] + (cHigh[0] - cLow[0]) * t) + "," +
          Math.round(cLow[1] + (cHigh[1] - cLow[1]) * t) + "," +
          Math.round(cLow[2] + (cHigh[2] - cLow[2]) * t) + ")";
        s += '<rect x="' + (pad.l + ci * cw).toFixed(1) + '" y="' + (pad.t + ri * ch).toFixed(1) +
          '" width="' + Math.max(0, cw + 0.4).toFixed(1) + '" height="' + Math.max(0, ch + 0.4).toFixed(1) + '" fill="' + col + '"/>';
      });
      s += '<text x="' + (pad.l - 7) + '" y="' + (pad.t + ri * ch + ch * 0.6).toFixed(1) + '" text-anchor="end" class="chart-tick">' + esc(rows[ri]) + "</text>";
    });
    for (var i = 0; i <= 4; i++) {
      var x = pad.l + plotW * i / 4;
      s += '<text x="' + x.toFixed(1) + '" y="' + (H - pad.b + 13) + '" text-anchor="middle" class="chart-tick">' + fmt(cols[Math.round((cols.length - 1) * i / 4)] || 0) + "</text>";
    }
    if (view.xLabel) s += '<text x="' + pad.l + '" y="' + (H - 5) + '" class="chart-axis">' + esc(view.xLabel) + "</text>";
    if (view.yLabel) s += '<text x="' + (pad.l - 7) + '" y="' + (pad.t - 8) + '" text-anchor="end" class="chart-axis">' + esc(view.yLabel) + "</text>";
    return s + "</svg>";
  }

  function histogram(view) {
    var bins = view.bins || [];
    var max = 0; bins.forEach(function (b) { if (isFinite(b.count)) max = Math.max(max, b.count); });
    var ny = nice(0, max || 1); max = ny[1];
    var pad = { l: 46, r: 14, t: 24, b: 34 };
    var plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
    var bw = plotW / Math.max(1, bins.length);
    var s = openSvg(view);
    s += axes(W, H, pad, 0, bins.length, 0, max, view.xLabel, view.yLabel);
    bins.forEach(function (b, i) {
      var h = Math.max(0, (b.count || 0) / max * plotH);
      s += '<rect x="' + (pad.l + i * bw + bw * 0.12).toFixed(1) + '" y="' + (H - pad.b - h).toFixed(1) +
        '" width="' + (bw * 0.76).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + (view.color || "#5ef2ff") + '" opacity=".62"/>';
      if (i % Math.max(1, Math.ceil(bins.length / 8)) === 0) {
        s += '<text x="' + (pad.l + i * bw + bw / 2).toFixed(1) + '" y="' + (H - pad.b + 13) + '" text-anchor="middle" class="chart-tick">' + esc(b.label) + "</text>";
      }
    });
    return s + "</svg>";
  }

  function parallel(view) {
    var dims = view.dimensions || [], rows = view.rows || [];
    var s = openSvg(view);
    if (!dims.length || !rows.length) return s + '<text x="20" y="40" class="chart-tick">No parallel rows</text></svg>';
    var mins = dims.map(function (d) { return isFinite(d.min) ? d.min : 0; });
    var maxs = dims.map(function (d) { return isFinite(d.max) ? d.max : 1; });
    var pad = { l: 38, r: 18, t: 30, b: 30 };
    var step = (W - pad.l - pad.r) / Math.max(1, dims.length - 1);
    dims.forEach(function (d, i) {
      var x = pad.l + i * step;
      s += '<line x1="' + x.toFixed(1) + '" y1="' + pad.t + '" x2="' + x.toFixed(1) + '" y2="' + (H - pad.b) + '" stroke="rgba(94,242,255,.18)"/>';
      s += '<text x="' + x.toFixed(1) + '" y="' + (pad.t - 10) + '" text-anchor="middle" class="chart-axis">' + esc(d.label || d.id || "") + "</text>";
      s += '<text x="' + x.toFixed(1) + '" y="' + (H - pad.b + 14) + '" text-anchor="middle" class="chart-tick">' + fmt(mins[i]) + " … " + fmt(maxs[i]) + "</text>";
    });
    var color = safeColor(view.color, "#5ef2ff");
    rows.forEach(function (row, ri) {
      var pts = [], ok = true;
      dims.forEach(function (d, i) {
        var v = row[i];
        if (!isFinite(v)) { ok = false; return; }
        var t = (v - mins[i]) / (maxs[i] - mins[i] || 1);
        var y = H - pad.b - Math.max(0, Math.min(1, t)) * (H - pad.t - pad.b);
        pts.push((pad.l + i * step).toFixed(1) + "," + y.toFixed(1));
      });
      if (!ok || pts.length < 2) return;
      s += '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + color + '" stroke-width="1.15" opacity="' + (0.12 + 0.35 * (ri / Math.max(1, rows.length - 1))).toFixed(3) + '"/>';
    });
    return s + "</svg>";
  }

  function render(el, view) {
    if (view.type === "bar") el.innerHTML = bar(view);
    else if (view.type === "stacked") el.innerHTML = stacked(view);
    else if (view.type === "radar") el.innerHTML = radar(view);
    else if (view.type === "heatmap") el.innerHTML = heatmap(view);
    else if (view.type === "histogram") el.innerHTML = histogram(view);
    else if (view.type === "parallel") el.innerHTML = parallel(view);
    else if (view.type === "area") {
      (view.series || []).forEach(function (s) { s.fill = true; });
      el.innerHTML = line(view);
    } else el.innerHTML = line(view);
  }
  U.Charts = { line: line, bar: bar, stacked: stacked, radar: radar, heatmap: heatmap, histogram: histogram, parallel: parallel, render: render };
})(window);
