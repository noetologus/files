/* U3VE numerical runtime — part 1: utilities + formula-driven families. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var families = U.Runtime ? U.Runtime.families : (U.Runtime = { families: {} }).families;

  function linspace(a, b, n) { var o = [], d = (b - a) / (n - 1 || 1); for (var i = 0; i < n; i++) o.push(a + i * d); return o; }
  function clamp(x, a, b) { return Math.min(Math.max(x, a), b); }
  function fin(v) { return typeof v === "number" && isFinite(v); }
  function merge(a, b) { var o = {}; Object.keys(a || {}).forEach(function (k) { o[k] = a[k]; }); Object.keys(b || {}).forEach(function (k) { o[k] = b[k]; }); return o; }
  function compiled(model, key) {
    model._compiled = model._compiled || {};
    if (model._compiled[key] !== undefined) return model._compiled[key];
    var src = model.exprs && model.exprs[key];
    if (!src) { model._compiled[key] = null; return null; }
    var t = Expr.tryCompile(src);
    model._compiled[key] = t.ok ? t.fn : null;
    return model._compiled[key];
  }
  function baseScope(analysis, params) {
    var sc = {};
    analysis.parameters.forEach(function (p) { sc[p.id] = params[p.id] != null ? params[p.id] : p.defaultValue; });
    analysis.state.forEach(function (s) {
      var init = sc[s.id + "0"];
      sc[s.id] = init != null ? init : (s.defaultValue != null ? s.defaultValue : 1);
    });
    return sc;
  }
  function empty(family, warnings) {
    return { family: family, scene: null, views: [], indicators: [], samples: [], warnings: warnings || [], meta: {} };
  }
  function bbox(vertices) {
    var b = { x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: [Infinity, -Infinity] };
    vertices.forEach(function (p) {
      for (var i = 0; i < 3; i++) { var v = p[i]; if (fin(v)) { if (v < b["xyz"[i]][0]) b["xyz"[i]][0] = v; if (v > b["xyz"[i]][1]) b["xyz"[i]][1] = v; } }
    });
    ["x", "y", "z"].forEach(function (k) { if (!fin(b[k][0]) || b[k][0] === b[k][1]) { b[k][0] = fin(b[k][0]) ? b[k][0] - 0.5 : -1; b[k][1] = b[k][0] + 1; } });
    return b;
  }

  function marchingSquares(values, xs, ys, level) {
    var segs = [], nx = xs.length, ny = ys.length;
    function interp(x1, y1, v1, x2, y2, v2) { var d = v2 - v1; var t = Math.abs(d) < 1e-14 ? 0.5 : (level - v1) / d; return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]; }
    for (var j = 0; j < ny - 1; j++) for (var i = 0; i < nx - 1; i++) {
      var v00 = values[j][i], v10 = values[j][i + 1], v11 = values[j + 1][i + 1], v01 = values[j + 1][i];
      if (![v00, v10, v11, v01].every(fin)) continue;
      var x0 = xs[i], x1 = xs[i + 1], y0 = ys[j], y1 = ys[j + 1];
      var pts = [];
      if ((v00 - level) * (v10 - level) < 0) pts.push(interp(x0, y0, v00, x1, y0, v10));
      if ((v10 - level) * (v11 - level) < 0) pts.push(interp(x1, y0, v10, x1, y1, v11));
      if ((v11 - level) * (v01 - level) < 0) pts.push(interp(x1, y1, v11, x0, y1, v01));
      if ((v01 - level) * (v00 - level) < 0) pts.push(interp(x0, y1, v01, x0, y0, v00));
      if (pts.length === 2) segs.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]]);
      else if (pts.length === 4) {
        segs.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]]);
        segs.push([pts[2][0], pts[2][1], pts[3][0], pts[3][1]]);
      }
    }
    return segs;
  }

  function isosurfaceTetra(F, xs, ys, zs, level) {
    var vertices = [], faces = [], normals = [];
    var corners = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
    var tetras = [[0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6]];
    var edges = [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]];
    function addTri(a, b, c) {
      // Orient every triangle along grad F so closed isosurfaces can be culled.
      var cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3, h = 1e-4;
      var gx = F(cx + h, cy, cz) - F(cx - h, cy, cz), gy = F(cx, cy + h, cz) - F(cx, cy - h, cz), gz = F(cx, cy, cz + h) - F(cx, cy, cz - h);
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * gx + ny * gy + nz * gz < 0) { var tmp = b; b = c; c = tmp; }
      var gl = Math.hypot(gx, gy, gz) || 1;
      normals.push([gx / gl, gy / gl, gz / gl]);
      var i0 = vertices.length;
      vertices.push(a, b, c);
      faces.push([i0, i0 + 1, i0 + 2]);
    }
    for (var k = 0; k < zs.length - 1; k++) for (var j = 0; j < ys.length - 1; j++) for (var i = 0; i < xs.length - 1; i++) {
      var pts = corners.map(function (c) { return [xs[i + c[0]], ys[j + c[1]], zs[k + c[2]]]; });
      var vals = pts.map(function (p) { return F(p[0], p[1], p[2]); });
      if (!vals.every(fin)) continue;
      var sign = 0; vals.forEach(function (v) { sign += v > level ? 1 : -1; });
      if (Math.abs(sign) === 8) continue;
      for (var t = 0; t < tetras.length; t++) {
        var ids = tetras[t], cross = [];
        for (var e = 0; e < edges.length; e++) {
          var a = ids[edges[e][0]], b = ids[edges[e][1]];
          if ((vals[a] - level) * (vals[b] - level) < 0) {
            var tt = (level - vals[a]) / (vals[b] - vals[a]);
            cross.push([pts[a][0] + (pts[b][0] - pts[a][0]) * tt, pts[a][1] + (pts[b][1] - pts[a][1]) * tt, pts[a][2] + (pts[b][2] - pts[a][2]) * tt]);
          }
        }
        if (cross.length === 3) addTri(cross[0], cross[1], cross[2]);
        else if (cross.length === 4) {
          // A 2-2 split yields a planar quad; order it around the centroid before triangulating.
          var q0 = cross[0], q1 = cross[1], q2 = cross[2];
          var ux = q1[0] - q0[0], uy = q1[1] - q0[1], uz = q1[2] - q0[2];
          var vx = q2[0] - q0[0], vy = q2[1] - q0[1], vz = q2[2] - q0[2];
          var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          var nl = Math.hypot(nx, ny, nz), ul = Math.hypot(ux, uy, uz);
          if (nl > 1e-12 && ul > 1e-12) {
            nx /= nl; ny /= nl; nz /= nl; ux /= ul; uy /= ul; uz /= ul;
            var wx = ny * uz - nz * uy, wy = nz * ux - nx * uz, wz = nx * uy - ny * ux;
            var mx = 0, my = 0, mz = 0;
            cross.forEach(function (p) { mx += p[0] / 4; my += p[1] / 4; mz += p[2] / 4; });
            var ordered = cross.map(function (p) {
              var dx = p[0] - mx, dy = p[1] - my, dz = p[2] - mz;
              return { p: p, a: Math.atan2(dx * wx + dy * wy + dz * wz, dx * ux + dy * uy + dz * uz) };
            }).sort(function (a, b) { return a.a - b.a; });
            addTri(ordered[0].p, ordered[1].p, ordered[2].p);
            addTri(ordered[0].p, ordered[2].p, ordered[3].p);
          } else {
            addTri(cross[0], cross[1], cross[2]); addTri(cross[0], cross[2], cross[3]);
          }
        }
      }
    }
    return { vertices: vertices, faces: faces, normals: normals };
  }

  function seeded(seed) { var s = (seed >>> 0) || 123456789; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function gauss(rng) { var u = 1 - rng(), v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function trapz(xs, ys) { var s = 0; for (var i = 1; i < xs.length; i++) s += (xs[i] - xs[i - 1]) * (ys[i] + ys[i - 1]) / 2; return s; }
  function grad2(fn, x, y, extra) { var h = 1e-4; var a = merge(extra, { x: x + h, y: y }), b = merge(extra, { x: x - h, y: y }); var c = merge(extra, { x: x, y: y + h }), d = merge(extra, { x: x, y: y - h }); return [(fn(a) - fn(b)) / (2 * h), (fn(c) - fn(d)) / (2 * h)]; }

  /* ---------------- explicit z=f(x,y) ---------------- */
  families.explicit = function (model, analysis, params) {
    var fn = compiled(model, "z");
    if (!fn) return empty("explicit", ["No expression z=f(x,y) found."]);
    var sc = baseScope(analysis, params);
    var dx = analysis.independents.filter(function (v) { return v.symbol === "x"; })[0].domain;
    var dy = analysis.independents.filter(function (v) { return v.symbol === "y"; })[0].domain;
    var N = model.resolution || 56;
    var xs = linspace(dx.min, dx.max, N), ys = linspace(dy.min, dy.max, N);
    var z = [], zmin = Infinity, zmax = -Infinity, finite = 0;
    for (var j = 0; j < N; j++) {
      var row = [];
      for (var i = 0; i < N; i++) {
        var v = fn(merge(sc, { x: xs[i], y: ys[j] }));
        row.push(fin(v) ? v : NaN);
        if (fin(v)) { finite++; if (v < zmin) zmin = v; if (v > zmax) zmax = v; }
      }
      z.push(row);
    }
    if (!finite) return empty("explicit", ["The expression produced no finite values on the domain."]);
    if (zmin === zmax) { zmin -= 0.5; zmax += 0.5; }
    var vertices = [], faces = [];
    for (var jj = 0; jj < N; jj++) for (var ii = 0; ii < N; ii++) vertices.push([xs[ii], ys[jj], fin(z[jj][ii]) ? z[jj][ii] : zmin]);
    function idx(j, i) { return j * N + i; }
    for (var j2 = 0; j2 < N - 1; j2++) for (var i2 = 0; i2 < N - 1; i2++) {
      if ([z[j2][i2], z[j2][i2 + 1], z[j2 + 1][i2 + 1], z[j2 + 1][i2]].every(fin)) faces.push([idx(j2, i2), idx(j2, i2 + 1), idx(j2 + 1, i2 + 1), idx(j2 + 1, i2)]);
    }
    var scene = { meshes: [{ vertices: vertices, faces: faces, colorMode: "height", opacity: 0.84 }], bounds: bbox(vertices), axes: { x: "x", y: "y", z: "z" }, autoRotate: true };

    var levels = linspace(zmin, zmax, 9), contourSets = levels.map(function (lv) { return { level: lv, segments: marchingSquares(z, xs, ys, lv) }; });
    var views = [
      { id: "contour", type: "contour", title: "Level sets", xs: xs, ys: ys, values: z, levels: contourSets, xLabel: "x", yLabel: "y" }
    ];
    var mid = Math.floor(N / 2);
    views.push({ id: "slice", type: "line", title: "Slice y = " + ys[mid].toFixed(2), x: xs, series: [{ label: "z(x, y*)", data: z[mid], color: "#5ef2ff", fill: true }], xLabel: "x", yLabel: "z" });

    var mean = 0, cnt = 0; z.forEach(function (r) { r.forEach(function (v) { if (fin(v)) { mean += v; cnt++; } }); }); mean /= (cnt || 1);
    var gmax = 0;
    for (var gj = 1; gj < N - 1; gj++) for (var gi = 1; gi < N - 1; gi++) {
      if (![z[gj][gi + 1], z[gj][gi - 1], z[gj + 1][gi], z[gj - 1][gi]].every(fin)) continue;
      var gx = (z[gj][gi + 1] - z[gj][gi - 1]) / (xs[gi + 1] - xs[gi - 1]);
      var gy = (z[gj + 1][gi] - z[gj - 1][gi]) / (ys[gj + 1] - ys[gj - 1]);
      gmax = Math.max(gmax, Math.sqrt(gx * gx + gy * gy));
    }
    var samples = [];
    (model.fixtures || []).forEach(function (f) {
      var actual = fn(merge(sc, f.vars));
      samples.push({ label: f.label || ("f(" + Object.keys(f.vars).map(function (k) { return k + "=" + f.vars[k]; }).join(",") + ")"), expected: f.expected, actual: actual, tolerance: f.tolerance || 1e-6 });
    });
    return {
      family: "explicit", scene: scene, views: views, samples: samples, warnings: [],
      indicators: [
        { label: "Minimum", value: zmin, dec: 3, tone: "accent" },
        { label: "Maximum", value: zmax, dec: 3, tone: "warm" },
        { label: "Mean value", value: mean, dec: 3 },
        { label: "Range", value: zmax - zmin, dec: 3 },
        { label: "Max |gradient|", value: gmax, dec: 3 },
        { label: "Finite samples", value: finite / (N * N) * 100, unit: "%", dec: 1, tone: "green" }
      ],
      meta: { grid: N + "x" + N, levels: levels.length }
    };
  };

  /* ---------------- parametric surface / curve ---------------- */
  families.parametric = function (model, analysis, params) {
    var fx = compiled(model, "x"), fy = compiled(model, "y"), fz = compiled(model, "z");
    if (!fx || !fy || !fz) return empty("parametric", ["Parametric model needs x(u,v), y(u,v), z(u,v)."]);
    var sc = baseScope(analysis, params);
    var ind = analysis.independents;
    var u = ind[0].domain, v = ind[1] ? ind[1].domain : null;
    var N = model.resolution || 48;
    var vertices = [], faces = [], lines = [];
    if (model.curve || !v) {
      var ts = linspace(u.min, u.max, 500);
      var pts = ts.map(function (t) { var s = merge(sc, { t: t, u: t }); return [fx(s), fy(s), fz(s)]; });
      vertices = pts;
      lines.push({ points: pts, color: "#5ef2ff", width: 2 });
      var views = [{ id: "coords", type: "line", title: "Coordinates vs parameter", x: ts, series: [
        { label: "x(t)", data: pts.map(function (p) { return p[0]; }), color: "#5ef2ff" },
        { label: "y(t)", data: pts.map(function (p) { return p[1]; }), color: "#ffb15c" },
        { label: "z(t)", data: pts.map(function (p) { return p[2]; }), color: "#3ddc97" }
      ], xLabel: "t", yLabel: "value" }];
      var len = 0; for (var i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      return {
        family: "parametric", scene: { meshes: [], lines: lines, points: [{ points: [pts[0]], color: "#ffb15c", size: 5 }, { points: [pts[pts.length - 1]], color: "#3ddc97", size: 5 }], bounds: bbox(pts), axes: { x: "x", y: "y", z: "z" }, autoRotate: true },
        views: views, samples: [], warnings: [],
        indicators: [{ label: "Curve length", value: len, dec: 3, tone: "accent" }, { label: "Points", value: pts.length, dec: 0 }, { label: "Bounding box", value: "3D", dec: 0 }],
        meta: { points: pts.length }
      };
    }
    var us = linspace(u.min, u.max, N), vs = linspace(v.min, v.max, N);
    for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
      var s = merge(sc, { u: us[i], v: vs[j] });
      vertices.push([fx(s), fy(s), fz(s)]);
    }
    function idx(j, i) { return j * N + i; }
    for (var j2 = 0; j2 < N - 1; j2++) for (var i2 = 0; i2 < N - 1; i2++) faces.push([idx(j2, i2), idx(j2, i2 + 1), idx(j2 + 1, i2 + 1), idx(j2 + 1, i2)]);
    var area = 0;
    for (var a = 0; a < faces.length; a += 1) {
      var p = vertices[faces[a][0]], q = vertices[faces[a][1]], r = vertices[faces[a][3]];
      var e1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], e2 = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      area += Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2;
    }
    var proj = vertices.map(function (p, i) { return { x: p[0], y: p[1], z: p[2] }; });
    return {
      family: "parametric", scene: { meshes: [{ vertices: vertices, faces: faces, colorMode: "height", opacity: 0.78 }], bounds: bbox(vertices), axes: { x: "x", y: "y", z: "z" }, autoRotate: true },
      views: [{ id: "projection", type: "scatter", title: "XY projection", points: proj, colorBy: "z", xLabel: "x", yLabel: "y" }],
      samples: [], warnings: [],
      indicators: [{ label: "Surface area ≈", value: area, dec: 3, tone: "accent" }, { label: "Vertices", value: vertices.length, dec: 0 }, { label: "Faces", value: faces.length, dec: 0 }],
      meta: { grid: N + "x" + N }
    };
  };

  /* ---------------- implicit F(x,y)=0 ---------------- */
  families.implicit2d = function (model, analysis, params) {
    var F = compiled(model, "F");
    if (!F) return empty("implicit2d", ["No expression F(x,y) found."]);
    var sc = baseScope(analysis, params);
    var dx = analysis.independents[0].domain, dy = analysis.independents[1].domain;
    var N = model.resolution || 140;
    var xs = linspace(dx.min, dx.max, N), ys = linspace(dy.min, dy.max, N);
    var z = [], zmin = Infinity, zmax = -Infinity;
    for (var j = 0; j < N; j++) { var row = []; for (var i = 0; i < N; i++) { var v = F(merge(sc, { x: xs[i], y: ys[j] })); row.push(fin(v) ? v : NaN); if (fin(v)) { if (v < zmin) zmin = v; if (v > zmax) zmax = v; } } z.push(row); }
    if (!fin(zmin)) return empty("implicit2d", ["The implicit expression produced no finite values."]);
    var segs = marchingSquares(z, xs, ys, 0);
    // The contour grid is dense; the shaded context mesh is decimated for rendering.
    var step = Math.max(1, Math.floor(N / 64)), ids = [];
    for (var si = 0; si < N; si += step) ids.push(si);
    var vertices = [], faces = [], M = ids.length;
    for (var jj = 0; jj < M; jj++) for (var ii = 0; ii < M; ii++) { var gi = ids[ii], gj = ids[jj]; vertices.push([xs[gi], ys[gj], fin(z[gj][gi]) ? z[gj][gi] : zmin]); }
    function idx(j, i) { return j * M + i; }
    for (var j2 = 0; j2 < M - 1; j2++) for (var i2 = 0; i2 < M - 1; i2++) if ([z[ids[j2]][ids[i2]], z[ids[j2]][ids[i2 + 1]], z[ids[j2 + 1]][ids[i2 + 1]], z[ids[j2 + 1]][ids[i2]]].every(fin)) faces.push([idx(j2, i2), idx(j2, i2 + 1), idx(j2 + 1, i2 + 1), idx(j2 + 1, i2)]);
    var scene = { meshes: [{ vertices: vertices, faces: faces, colorMode: "height", opacity: 0.55 }], lines: segs.map(function (s) { return { points: [[s[0], s[1], 0], [s[2], s[3], 0]], color: "#ffb15c", width: 2 }; }), bounds: bbox(vertices), axes: { x: "x", y: "y", z: "F" }, autoRotate: true };
    var pos = 0, neg = 0; z.forEach(function (r) { r.forEach(function (v) { if (fin(v)) { if (v > 0) pos++; else neg++; } }); });
    var samples = segs.slice(0, 6).map(function (s, i) {
      var mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2;
      return { label: "F at contour midpoint " + (i + 1), expected: 0, actual: F(merge(sc, { x: mx, y: my })), tolerance: Math.max(0.02, (zmax - zmin) * 0.02) };
    });
    return {
      family: "implicit2d", scene: scene, samples: samples, warnings: [],
      views: [{ id: "contour", type: "contour", title: "Zero level set F(x,y)=0", xs: xs, ys: ys, values: z, levels: [{ level: 0, segments: segs }], xLabel: "x", yLabel: "y" }],
      indicators: [
        { label: "Contour segments", value: segs.length, dec: 0, tone: "accent" },
        { label: "Positive area", value: pos / (pos + neg) * 100, unit: "%", dec: 1 },
        { label: "Negative area", value: neg / (pos + neg) * 100, unit: "%", dec: 1 },
        { label: "F range", value: zmax - zmin, dec: 3 },
        { label: "Grid", value: N + "×" + N, dec: 0 }
      ],
      meta: { grid: N + "x" + N, segments: segs.length }
    };
  };

  /* ---------------- implicit F(x,y,z)=0 ---------------- */
  families.implicit3d = function (model, analysis, params) {
    var F = compiled(model, "F");
    if (!F) return empty("implicit3d", ["No expression F(x,y,z) found."]);
    var sc = baseScope(analysis, params);
    var d = analysis.independents;
    var N = model.resolution || 26;
    var xs = linspace(d[0].domain.min, d[0].domain.max, N);
    var ys = linspace(d[1].domain.min, d[1].domain.max, N);
    var zs = linspace(d[2].domain.min, d[2].domain.max, N);
    var Fv = function (x, y, z) { return F(merge(sc, { x: x, y: y, z: z })); };
    var t0 = Date.now();
    var iso = isosurfaceTetra(Fv, xs, ys, zs, 0);
    var ms = Date.now() - t0;
    if (!iso.faces.length) return empty("implicit3d", ["No zero crossing found on the sampled grid. Try a larger domain or a different level."]);
    var scene = { meshes: [{ vertices: iso.vertices, faces: iso.faces, normals: iso.normals, colorMode: "lit", opacity: 1.0, zbuffer: true }], bounds: bbox(iso.vertices), axes: { x: "x", y: "y", z: "z" }, autoRotate: true };
    var sliceZ = 0, vals = [], zmin = Infinity, zmax = -Infinity;
    for (var j = 0; j < N; j++) { var row = []; for (var i = 0; i < N; i++) { var v = Fv(xs[i], ys[j], sliceZ); row.push(fin(v) ? v : NaN); if (fin(v)) { if (v < zmin) zmin = v; if (v > zmax) zmax = v; } } vals.push(row); }
    var segs = fin(zmin) ? marchingSquares(vals, xs, ys, 0) : [];
    var samples = iso.faces.slice(0, 6).map(function (f, i) {
      var a = iso.vertices[f[0]], b = iso.vertices[f[1]], c = iso.vertices[f[2]];
      var cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
      return { label: "F at triangle centroid " + (i + 1), expected: 0, actual: Fv(cx, cy, cz), tolerance: 0.05 };
    });
    return {
      family: "implicit3d", scene: scene, samples: samples, warnings: [],
      views: [{ id: "slice", type: "contour", title: "Slice z = 0", xs: xs, ys: ys, values: vals, levels: [{ level: 0, segments: segs }], xLabel: "x", yLabel: "y" }],
      indicators: [
        { label: "Triangles", value: iso.faces.length, dec: 0, tone: "accent" },
        { label: "Vertices", value: iso.vertices.length, dec: 0 },
        { label: "Extraction time", value: ms, unit: "ms", dec: 1, tone: "green" },
        { label: "Grid", value: N + "³", dec: 0 },
        { label: "Slice contour segs", value: segs.length, dec: 0 }
      ],
      meta: { grid: N + "³", triangles: iso.faces.length, extractionMs: ms }
    };
  };

  /* ---------------- vector field ---------------- */
  families.vector = function (model, analysis, params) {
    var fx = compiled(model, "fx"), fy = compiled(model, "fy");
    if (!fx || !fy) return empty("vector", ["Vector field needs Fx(x,y) and Fy(x,y)."]);
    var sc = baseScope(analysis, params);
    var dx = analysis.independents[0].domain, dy = analysis.independents[1].domain;
    var NA = 15, NM = 44;
    var axs = linspace(dx.min, dx.max, NA), ays = linspace(dy.min, dy.max, NA);
    var arrows = [], maxMag = 0;
    for (var j = 0; j < NA; j++) for (var i = 0; i < NA; i++) {
      var s = merge(sc, { x: axs[i], y: ays[j] });
      var vx = fx(s), vy = fy(s);
      if (!fin(vx) || !fin(vy)) continue;
      var m = Math.hypot(vx, vy); if (m > maxMag) maxMag = m;
      arrows.push({ x: axs[i], y: ays[j], dx: vx, dy: vy, mag: m });
    }
    var mxs = linspace(dx.min, dx.max, NM), mys = linspace(dy.min, dy.max, NM);
    var mag = [], mmax = 0, mmin = Infinity;
    for (var jj = 0; jj < NM; jj++) { var row = []; for (var ii = 0; ii < NM; ii++) { var s2 = merge(sc, { x: mxs[ii], y: mys[jj] }); var v = Math.hypot(fx(s2), fy(s2)); row.push(fin(v) ? v : NaN); if (fin(v)) { mmax = Math.max(mmax, v); mmin = Math.min(mmin, v); } } mag.push(row); }
    var scale = maxMag > 0 ? (axs[1] - axs[0]) * 0.85 / maxMag : 1;
    var scaled = arrows.map(function (a) { return { from: [a.x, a.y, 0], to: [a.x + a.dx * scale, a.y + a.dy * scale, 0], color: "#5ef2ff" }; });
    var vertices = [], faces = [];
    for (var jm = 0; jm < NM; jm++) for (var im = 0; im < NM; im++) vertices.push([mxs[im], mys[jm], fin(mag[jm][im]) ? mag[jm][im] : 0]);
    function idx(j, i) { return j * NM + i; }
    for (var j3 = 0; j3 < NM - 1; j3++) for (var i3 = 0; i3 < NM - 1; i3++) faces.push([idx(j3, i3), idx(j3, i3 + 1), idx(j3 + 1, i3 + 1), idx(j3 + 1, i3)]);
    var streamlines = [];
    var seeds = linspace(dx.min + (dx.max - dx.min) * 0.1, dx.max - (dx.max - dx.min) * 0.1, 5);
    var seedsY = linspace(dy.min + (dy.max - dy.min) * 0.1, dy.max - (dy.max - dy.min) * 0.1, 5);
    seeds.forEach(function (sx) { seedsY.forEach(function (sy) {
      var pts = [], x = sx, y = sy;
      for (var k = 0; k < 80; k++) {
        pts.push([x, y]);
        var s3 = merge(sc, { x: x, y: y }); var vx = fx(s3), vy = fy(s3); var m = Math.hypot(vx, vy);
        if (!fin(vx) || !fin(vy) || m < 1e-9) break;
        var h = (dx.max - dx.min) / 120 / Math.max(1, m / Math.max(maxMag, 1e-9));
        x += vx / m * h * 1.2; y += vy / m * h * 1.2;
        if (x < dx.min || x > dx.max || y < dy.min || y > dy.max) break;
      }
      if (pts.length > 2) streamlines.push(pts);
    }); });
    var c = merge(sc, { x: (dx.min + dx.max) / 2, y: (dy.min + dy.max) / 2 });
    var h = 1e-3;
    var div = (fx(merge(c, { x: c.x + h })) - fx(merge(c, { x: c.x - h }))) / (2 * h) + (fy(merge(c, { y: c.y + h })) - fy(merge(c, { y: c.y - h }))) / (2 * h);
    var curl = (fy(merge(c, { x: c.x + h })) - fy(merge(c, { x: c.x - h }))) / (2 * h) - (fx(merge(c, { y: c.y + h })) - fx(merge(c, { y: c.y - h }))) / (2 * h);
    return {
      family: "vector", samples: [], warnings: [],
      scene: { meshes: [{ vertices: vertices, faces: faces, colorMode: "height", opacity: 0.42 }], arrows: scaled, bounds: { x: [dx.min, dx.max], y: [dy.min, dy.max], z: [0, Math.max(mmax, 1e-6)] }, axes: { x: "x", y: "y", z: "|F|" }, autoRotate: true },
      views: [
        { id: "field", type: "field", title: "Direction field & streamlines", arrows: arrows, streamlines: streamlines, heatmap: { xs: mxs, ys: mys, values: mag }, xLabel: "x", yLabel: "y" },
        { id: "magnitude", type: "heatmap", title: "Magnitude |F|", xs: mxs, ys: mys, values: mag, xLabel: "x", yLabel: "y" }
      ],
      indicators: [
        { label: "Max magnitude", value: mmax, dec: 3, tone: "accent" },
        { label: "Min magnitude", value: mmin, dec: 3 },
        { label: "Divergence (centre)", value: div, dec: 3 },
        { label: "Curl (centre)", value: curl, dec: 3, tone: "warm" },
        { label: "Streamlines", value: streamlines.length, dec: 0 },
        { label: "Arrows", value: arrows.length, dec: 0 }
      ],
      meta: { arrows: arrows.length, streamlines: streamlines.length }
    };
  };

  U.Runtime = U.Runtime || {};
  U.Runtime.families = families;
  U.Runtime.utils = { linspace: linspace, clamp: clamp, merge: merge, marchingSquares: marchingSquares, isosurfaceTetra: isosurfaceTetra, seeded: seeded, gauss: gauss, trapz: trapz, grad2: grad2, bbox: bbox, compiled: compiled, baseScope: baseScope, empty: empty };
})(window);
