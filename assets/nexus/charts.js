/* U3VE Nexus SVG charts. Dependency-free, deterministic, accessible. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var W = 640, H = 240;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(v) {
    if (!isFinite(v)) return "—";
    var a = Math.abs(v);
    if (a >= 1e9) return (v / 1e9).toFixed(1) + "G";
    if (a >= 1e6) return (v / 1e6).toFixed(1) + "M";
    if (a >= 1e3) return (v / 1e3).toFixed(1) + "k";
    if (a !== 0 && a < 0.01) return v.toExponential(1);
    return (Math.round(v * 100) / 100).toString();
  }
  function nice(min, max) {
    if (!isFinite(min) || !isFinite(max)) return [0, 1];
    if (min === max) { min -= 1; max += 1; }
    var span = max - min, step = Math.pow(10, Math.floor(Math.log10(span / 4)));
    var err = span / 4 / step;
    if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
    return [Math.floor(min / step) * step, Math.ceil(max / step) * step];
  }
  function color(c, i) { return c || ["#5ef2ff", "#ffb15c", "#3ddc97", "#c7a7ff", "#ff7aa2", "#ffd166"][i % 6]; }
  function path(x, y, x0, x1, ymin, ymax, pad) {
    var d = "", started = false;
    for (var i = 0; i < x.length; i++) {
      if (!isFinite(x[i]) || !isFinite(y[i])) { started = false; continue; }
      var px = pad.l + (x[i] - x0) / (x1 - x0 || 1) * (W - pad.l - pad.r);
      var py = H - pad.b - (y[i] - ymin) / (ymax - ymin || 1) * (H - pad.t - pad.b);
      d += (started ? "L" : "M") + px.toFixed(1) + " " + py.toFixed(1) + " "; started = true;
    }
    return d;
  }
  function render(host, spec) {
    if (!host) return;
    spec = spec || {};
    var x = spec.x || [], series = (spec.series || []).filter(function (s) { return s && s.data; });
    var vals = [];
    series.forEach(function (s) { s.data.forEach(function (v) { if (isFinite(v)) vals.push(v); }); });
    if (spec.band) { (spec.band.lo || []).concat(spec.band.hi || []).forEach(function (v) { if (isFinite(v)) vals.push(v); }); }
    if (!vals.length) { host.innerHTML = '<div class="nexus-empty">No series.</div>'; return; }
    var x0 = x.length ? x[0] : 0, x1 = x.length ? x[x.length - 1] : 1;
    if (x0 === x1) { x0 -= 1; x1 += 1; }
    var ny = nice(Math.min.apply(null, vals), Math.max.apply(null, vals)), ymin = ny[0], ymax = ny[1];
    if (ymin === ymax) { ymin -= 1; ymax += 1; }
    var pad = { l: 52, r: 16, t: 28, b: 30 };
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" class="nexus-chart-svg" role="img" aria-label="' + esc(spec.title || "chart") + '"><title>' + esc(spec.title || "chart") + "</title>";
    for (var i = 0; i <= 4; i++) {
      var yv = ymin + (ymax - ymin) * i / 4, py = H - pad.b - (H - pad.t - pad.b) * i / 4;
      s += '<line x1="' + pad.l + '" y1="' + py + '" x2="' + (W - pad.r) + '" y2="' + py + '" class="nexus-grid"/>';
      s += '<text x="' + (pad.l - 7) + '" y="' + (py + 3) + '" text-anchor="end" class="nexus-tick">' + fmt(yv) + "</text>";
    }
    for (var j = 0; j <= 4; j++) {
      var xv = x0 + (x1 - x0) * j / 4, px = pad.l + (W - pad.l - pad.r) * j / 4;
      s += '<line x1="' + px + '" y1="' + pad.t + '" x2="' + px + '" y2="' + (H - pad.b) + '" class="nexus-grid"/>';
      s += '<text x="' + px + '" y="' + (H - pad.b + 13) + '" text-anchor="middle" class="nexus-tick">' + esc(spec.xLabel === "t" ? "t=" + fmt(xv) : fmt(xv)) + "</text>";
    }
    if (spec.band && spec.band.lo && spec.band.hi) {
      var up = path(x, spec.band.hi, x0, x1, ymin, ymax, pad);
      var down = path(x, spec.band.lo, x0, x1, ymin, ymax, pad);
      if (up && down) s += '<path d="' + up + "L" + down.slice(1).split("L").reverse().join("L") + ' Z" fill="' + color(spec.band.color, 0) + '" opacity=".10"/>';
    }
    series.forEach(function (ser, si) {
      var c = color(ser.color, si);
      s += '<path d="' + path(x, ser.data, x0, x1, ymin, ymax, pad) + '" fill="none" stroke="' + c + '" stroke-width="' + (ser.observed ? 2.2 : 1.8) + '"' + (ser.dashed ? ' stroke-dasharray="5 4"' : "") + "/>";
    });
    if (series.length > 1) {
      series.forEach(function (ser, si) {
        var c = color(ser.color, si);
        s += '<rect x="' + (pad.l + si * 100) + '" y="8" width="7" height="7" fill="' + c + '"/>';
        s += '<text x="' + (pad.l + si * 100 + 11) + '" y="15" class="nexus-legend">' + esc(ser.label || ser.id || "") + "</text>";
      });
    }
    if (spec.yLabel) s += '<text x="' + pad.l + '" y="' + (pad.t - 8) + '" class="nexus-axis">' + esc(spec.yLabel) + "</text>";
    host.innerHTML = String(s) + "</svg>";
  }
  U.NexusCharts = { render: render, fmt: fmt };
})(window);
