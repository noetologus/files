/* Minimal dependency-free SVG charts tuned for the stand. */
(function (global) {
  "use strict";
  var uid = 0;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); }
  function isNum(v) { return typeof v === "number" && isFinite(v); }

  function niceNum(range, round) {
    var exp = Math.floor(Math.log10(range || 1));
    var frac = (range || 1) / Math.pow(10, exp);
    var nice;
    if (round) nice = frac < 1.5 ? 1 : frac < 3 ? 2 : frac < 7 ? 5 : 10;
    else nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10;
    return nice * Math.pow(10, exp);
  }
  function ticks(min, max, n) {
    if (!isFinite(min) || !isFinite(max)) return [0, 1];
    if (min === max) { min -= 1; max += 1; }
    var range = niceNum(max - min, false);
    var step = niceNum(range / (n - 1), true);
    var lo = Math.floor(min / step) * step;
    var hi = Math.ceil(max / step) * step;
    var out = [];
    for (var v = lo; v <= hi + step * 0.5; v += step) out.push(Math.abs(v) < 1e-9 ? 0 : v);
    return out;
  }
  function fmt(v) {
    if (!isFinite(v)) return "—";
    if (v === 0) return "0";
    var a = Math.abs(v);
    if (a >= 1000) return (v / 1000).toFixed(a >= 10000 ? 0 : 1) + "k";
    if (a >= 100) return v.toFixed(0);
    if (a >= 10) return v.toFixed(a % 1 ? 1 : 0);
    if (a >= 1) return v.toFixed(a % 1 ? 1 : 0);
    return v.toFixed(2);
  }

  function frame(o, body, legend) {
    var W = 640, H = 260, P = { l: 54, r: 16, t: 26, b: 36 };
    var iw = W - P.l - P.r, ih = H - P.t - P.b;
    var id = "c" + (++uid);
    var g = "";
    o.yTicks.forEach(function (t) {
      var y = P.t + ih - (t - o.y0) / (o.y1 - o.y0) * ih;
      g += '<line x1="' + P.l + '" y1="' + y.toFixed(1) + '" x2="' + (W - P.r) + '" y2="' + y.toFixed(1) + '" stroke="rgba(94,242,255,.08)" stroke-width="1"/>';
      g += '<text x="' + (P.l - 8) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" fill="#56707f" font-family="IBM Plex Mono,monospace" font-size="8.5">' + esc(fmt(t)) + "</text>";
    });
    o.xTicks.forEach(function (t) {
      var x = P.l + (t.v - o.x0) / (o.x1 - o.x0) * iw;
      g += '<line x1="' + x.toFixed(1) + '" y1="' + P.t + '" x2="' + x.toFixed(1) + '" y2="' + (P.t + ih) + '" stroke="rgba(94,242,255,.045)" stroke-width="1"/>';
      g += '<text x="' + x.toFixed(1) + '" y="' + (H - P.b + 15) + '" text-anchor="middle" fill="#56707f" font-family="IBM Plex Mono,monospace" font-size="8.5">' + esc(t.label) + "</text>";
    });
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><filter id="glow' + id + '" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '<linearGradient id="fill' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + (o.fillColor || "#5ef2ff") + '" stop-opacity=".28"/><stop offset="1" stop-color="' + (o.fillColor || "#5ef2ff") + '" stop-opacity="0"/></linearGradient></defs>' +
      '<rect x="' + P.l + '" y="' + P.t + '" width="' + iw + '" height="' + ih + '" fill="none" stroke="rgba(94,242,255,.12)"/>' +
      g + body +
      '<text x="' + P.l + '" y="14" fill="#8aa2b3" font-family="IBM Plex Mono,monospace" font-size="8.5" letter-spacing="1">' + esc(o.yLabel || "") + "</text>" +
      '<text x="' + (W - P.r) + '" y="' + (H - 4) + '" text-anchor="end" fill="#8aa2b3" font-family="IBM Plex Mono,monospace" font-size="8.5" letter-spacing="1">' + esc(o.xLabel || "") + "</text>" +
      (legend || "") +
      "</svg>";
    return svg;
  }

  function line(o) {
    var series = o.series || [];
    var xs = o.x || [];
    var all = [];
    series.forEach(function (s) { s.data.forEach(function (v) { if (isNum(v)) all.push(v); }); });
    if (!all.length) all = [0, 1];
    var yt = ticks(Math.min.apply(null, all), Math.max.apply(null, all), 5);
    var y0 = yt[0], y1 = yt[yt.length - 1];
    var xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs);
    if (xmin === xmax) { xmin -= 1; xmax += 1; }
    var W = 640, P = { l: 54, r: 16, t: 26, b: 36 }, iw = W - P.l - P.r, ih = 260 - P.t - P.b;
    function sx(v) { return P.l + (v - xmin) / (xmax - xmin) * iw; }
    function sy(v) { return P.t + ih - (v - y0) / (y1 - y0) * ih; }

    var body = "";
    var legend = "";
    var lx = W - P.r;
    series.slice().reverse().forEach(function (s, ri) {
      var color = s.color || "#5ef2ff";
      var d = "", fill = "";
      var pts = [];
      xs.forEach(function (x, i) {
        var v = s.data[i];
        if (!isNum(v)) return;
        pts.push([sx(x), sy(v)]);
      });
      if (!pts.length) return;
      if (s.step) {
        d = "M" + pts[0][0].toFixed(1) + "," + pts[0][1].toFixed(1);
        for (var i = 1; i < pts.length; i++) {
          d += "L" + pts[i][0].toFixed(1) + "," + pts[i - 1][1].toFixed(1) + "L" + pts[i][0].toFixed(1) + "," + pts[i][1].toFixed(1);
        }
      } else {
        d = pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1); }).join("");
      }
      if (s.fill) {
        fill = "M" + pts[0][0].toFixed(1) + "," + (P.t + ih) + "L" + d.slice(1) + "L" + pts[pts.length - 1][0].toFixed(1) + "," + (P.t + ih) + "Z";
        body += '<path d="' + fill + '" fill="url(#fillc' + uid + ')" opacity=".8"/>';
      }
      body += '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.6" stroke-linejoin="round" filter="url(#glowc' + uid + ')"/>';
      // legend (reverse order keeps left-to-right)
      var label = esc(s.label || "");
      var tw = label.length * 4.9 + 20;
      lx -= tw;
      legend += '<rect x="' + lx + '" y="8" width="8" height="2" fill="' + color + '"/>' +
        '<text x="' + (lx + 12) + '" y="12" fill="#8aa2b3" font-family="IBM Plex Mono,monospace" font-size="8.5">' + label + "</text>";
    });

    // marker
    if (o.marker && isNum(o.marker.x) && o.marker.x >= xmin && o.marker.x <= xmax) {
      var mx = sx(o.marker.x);
      body += '<line x1="' + mx.toFixed(1) + '" y1="' + P.t + '" x2="' + mx.toFixed(1) + '" y2="' + (P.t + ih) + '" stroke="' + (o.marker.color || "#ffb15c") + '" stroke-width="1" stroke-dasharray="3 3" opacity=".85"/>';
      body += '<text x="' + (mx + 4) + '" y="' + (P.t + 10) + '" fill="' + (o.marker.color || "#ffb15c") + '" font-family="IBM Plex Mono,monospace" font-size="8">' + esc(o.marker.label || "") + "</text>";
    }

    var xTicks = [];
    for (var k = 0; k < 6; k++) {
      var v = xmin + (xmax - xmin) * k / 5;
      xTicks.push({ v: v, label: fmt(v) });
    }
    var fillColor = (series[0] && series[0].color) || "#5ef2ff";
    var bodyWrapped = '<defs><filter id="glowc' + uid + '" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '<linearGradient id="fillc' + uid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + fillColor + '" stop-opacity=".30"/><stop offset="1" stop-color="' + fillColor + '" stop-opacity="0"/></linearGradient></defs>' + body;
    return frame({ yTicks: yt, y0: y0, y1: y1, xTicks: xTicks, x0: xmin, x1: xmax, xLabel: o.xLabel, yLabel: o.yLabel, fillColor: fillColor }, bodyWrapped, legend);
  }

  function bar(o) {
    var series = o.series || [];
    var cats = o.x || [];
    var all = [];
    series.forEach(function (s) { s.data.forEach(function (v) { if (isNum(v)) all.push(v); }); });
    if (!all.length) all = [0, 1];
    var yt = ticks(Math.min(0, Math.min.apply(null, all)), Math.max.apply(null, all), 5);
    var y0 = yt[0], y1 = yt[yt.length - 1];
    var W = 640, P = { l: 54, r: 16, t: 26, b: 36 }, iw = W - P.l - P.r, ih = 260 - P.t - P.b;
    var n = cats.length || 1;
    var band = iw / n;
    var body = "", legend = "", lx = W - P.r;
    series.slice().reverse().forEach(function (s) {
      var color = s.color || "#5ef2ff";
      var bw = band * 0.62 / series.length;
      cats.forEach(function (c, i) {
        var v = s.data[i];
        if (!isNum(v)) return;
        var x = P.l + band * i + band * 0.19 + (series.indexOf(s)) * bw;
        var y = P.t + ih - (Math.max(0, v) - y0) / (y1 - y0) * ih;
        var h = Math.abs((v - 0) / (y1 - y0) * ih);
        var yy = v >= 0 ? P.t + ih - (v - y0) / (y1 - y0) * ih : P.t + ih - (0 - y0) / (y1 - y0) * ih;
        body += '<rect x="' + x.toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, h).toFixed(1) + '" fill="' + color + '" opacity=".72"/>';
        body += '<rect x="' + x.toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="1.2" fill="' + color + '" filter="url(#glowc' + uid + ')"/>';
      });
      var label = esc(s.label || "");
      var tw = label.length * 4.9 + 20;
      lx -= tw;
      legend += '<rect x="' + lx + '" y="8" width="8" height="2" fill="' + color + '"/>' +
        '<text x="' + (lx + 12) + '" y="12" fill="#8aa2b3" font-family="IBM Plex Mono,monospace" font-size="8.5">' + label + "</text>";
    });
    var xTicks = cats.map(function (c, i) { return { v: i, label: c }; });
    var bodyWrapped = '<defs><filter id="glowc' + uid + '" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>' + body;
    return frame({ yTicks: yt, y0: y0, y1: y1, xTicks: xTicks, x0: -0.5, x1: n - 0.5, xLabel: o.xLabel, yLabel: o.yLabel, fillColor: (series[0] && series[0].color) || "#5ef2ff" }, bodyWrapped, legend);
  }

  global.Charts = { line: line, bar: bar };
})(window);
