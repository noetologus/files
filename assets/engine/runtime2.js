/* U3VE numerical runtime — part 2: dynamic, probabilistic, algebraic, graph families + dispatcher. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var families = (U.Runtime = U.Runtime || { families: {} }).families;
  var utils = U.Runtime.utils;
  var linspace = utils.linspace, merge = utils.merge, fin = function (v) { return typeof v === "number" && isFinite(v); };

  function observables(model, sc) {
    return (model.observables || []).map(function (o) {
      var t = Expr.tryCompile(o.expr);
      var v = t.ok ? t.fn(sc) : NaN;
      return { label: o.label, value: v, unit: o.unit || "", dec: o.dec != null ? o.dec : 3, tone: o.tone };
    });
  }

  /* ---------------- ODE / dynamical system ---------------- */
  families.ode = function (model, analysis, params) {
    var sc = utils.baseScope(analysis, params);
    var state = analysis.state.map(function (s) { return s.symbol; });
    var deriv = {};
    state.forEach(function (s) { deriv[s] = utils.compiled(model, "d" + s); });
    if (!state.length || state.some(function (s) { return !deriv[s]; })) return utils.empty("ode", ["ODE system needs dx/dt, dy/dt (and optionally dz/dt)."]);
    var tmax = sc.tmax != null ? sc.tmax : (model.tmax || 20);
    var dt = sc.dt != null ? sc.dt : (model.dt || 0.01);
    var steps = Math.min(model.maxSteps || 6000, Math.max(2, Math.round(tmax / dt)));
    dt = tmax / steps;
    var init = state.map(function (s) { return sc[s + "0"] != null ? sc[s + "0"] : (sc[s] != null ? sc[s] : 1); });
    function at(vals, t) { var s = merge(sc, { t: t }); state.forEach(function (sn, i) { s[sn] = vals[i]; }); return state.map(function (sn) { return deriv[sn](s); }); }
    function integrate(n, h) {
      var vals = init.slice(), t = 0, pts = [{ t: 0, v: vals.slice() }], stride = Math.max(1, Math.floor(n / 1600));
      for (var i = 0; i < n; i++) {
        var k1 = at(vals, t);
        var k2 = at(vals.map(function (v, j) { return v + h / 2 * k1[j]; }), t + h / 2);
        var k3 = at(vals.map(function (v, j) { return v + h / 2 * k2[j]; }), t + h / 2);
        var k4 = at(vals.map(function (v, j) { return v + h * k3[j]; }), t + h);
        vals = vals.map(function (v, j) { return v + h / 6 * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]); });
        t += h;
        if (i % stride === 0 || i === n - 1) pts.push({ t: t, v: vals.slice() });
      }
      return { pts: pts, final: vals, t: t };
    }
    var run = integrate(steps, dt);
    var dim = state.length;
    var traj3 = run.pts.map(function (p) { return [p.v[0], p.v[1] || 0, dim >= 3 ? p.v[2] : p.t]; });
    var scene = null;
    if (dim >= 3) {
      scene = { meshes: [], lines: [{ points: run.pts.map(function (p) { return [p.v[0], p.v[1], p.v[2]]; }), color: "#5ef2ff", width: 1.6 }],
        points: [{ points: [[run.pts[0].v[0], run.pts[0].v[1], run.pts[0].v[2]]], color: "#3ddc97", size: 4 }, { points: [[run.final[0], run.final[1], run.final[2]]], color: "#ffb15c", size: 5 }],
        bounds: utils.bbox(run.pts.map(function (p) { return [p.v[0], p.v[1], p.v[2]]; })), axes: { x: state[0], y: state[1], z: state[2] }, autoRotate: true };
    }
    var arrows = [], maxM = 0;
    if (dim >= 2) {
      var gx = linspace(analysis.independents[0].domain.min, analysis.independents[0].domain.max, 13);
      // ODE independents is t; build a phase grid around the trajectory instead
      var b = utils.bbox(run.pts.map(function (p) { return [p.v[0], p.v[1]]; }));
      var padx = (b.x[1] - b.x[0]) * 0.12 + 1e-6, pady = (b.y[1] - b.y[0]) * 0.12 + 1e-6;
      gx = linspace(b.x[0] - padx, b.x[1] + padx, 13);
      var gy = linspace(b.y[0] - pady, b.y[1] + pady, 13);
      for (var j = 0; j < 13; j++) for (var i = 0; i < 13; i++) {
        var s = merge(sc, { t: 0 }); state.forEach(function (sn, k) { s[sn] = k === 0 ? gx[i] : k === 1 ? gy[j] : init[k]; });
        var vx = deriv[state[0]](s), vy = deriv[state[1]](s);
        if (!fin(vx) || !fin(vy)) continue;
        maxM = Math.max(maxM, Math.hypot(vx, vy));
        arrows.push({ x: gx[i], y: gy[j], dx: vx, dy: vy, mag: Math.hypot(vx, vy) });
      }
    }
    var views = [];
    if (dim >= 2) {
      views.push({ id: "phase", type: "phase", title: "Phase portrait", trajectory: run.pts.map(function (p) { return [p.v[0], p.v[1]]; }), arrows: arrows, maxMag: maxM, start: [run.pts[0].v[0], run.pts[0].v[1]], end: [run.final[0], run.final[1]], xLabel: state[0], yLabel: state[1] });
      views.push({ id: "field", type: "field", title: "Direction field", arrows: arrows, streamlines: [], xLabel: state[0], yLabel: state[1] });
    }
    views.push({ id: "timeseries", type: "line", title: "State vs time", x: run.pts.map(function (p) { return p.t; }), series: state.map(function (s, k) { return { label: s + "(t)", data: run.pts.map(function (p) { return p.v[k]; }), color: ["#5ef2ff", "#ffb15c", "#3ddc97"][k % 3] }; }), xLabel: "t", yLabel: "state" });
    // Chaotic systems diverge over a long horizon by definition. Validate the
    // integrator on a short window, where dt vs dt/2 must agree closely.
    var shortN = Math.min(steps, 240);
    var shortA = integrate(shortN, dt), shortB = integrate(shortN * 2, dt / 2);
    var samples = state.map(function (s, k) { return { label: "RK4 dt vs dt/2 (short window): " + s, expected: shortA.final[k], actual: shortB.final[k], tolerance: Math.max(1e-3, Math.abs(shortA.final[k]) * 2e-2) }; });
    var ind = state.map(function (s, k) { return { label: "Final " + s, value: run.final[k], dec: 4, tone: k === 0 ? "accent" : undefined }; });
    ind.push({ label: "Steps", value: steps, dec: 0 });
    ind.push({ label: "Integration time", value: run.t, dec: 2 });
    observables(model, merge(sc, (function () { var o = {}; state.forEach(function (s, k) { o[s] = run.final[k]; }); return o; })())).forEach(function (o) { ind.push(o); });
    return { family: "ode", scene: scene, views: views, indicators: ind, samples: samples, warnings: [], meta: { steps: steps, dt: dt, state: dim } };
  };

  /* ---------------- iterative map ---------------- */
  families.map = function (model, analysis, params) {
    var f = utils.compiled(model, "map");
    if (!f) return utils.empty("map", ["Iterative map needs an expression x_{n+1}=f(x_n,r)."]);
    var sc = utils.baseScope(analysis, params);
    var r = sc.r != null ? sc.r : 3.7, x0 = sc.x0 != null ? sc.x0 : 0.4, n = Math.max(1, Math.round(sc.n != null ? sc.n : 80));
    var seq = [x0];
    for (var i = 0; i < n; i++) { var v = f(merge(sc, { x: seq[i], n: i, r: r })); seq.push(fin(v) ? v : NaN); }
    var rRange = model.bifurcation || [2.4, 4];
    var points = [], RN = model.bifurcationSamples || 500, ITER = 700, KEEP = 90;
    for (var q = 0; q < RN; q++) {
      var rv = rRange[0] + (rRange[1] - rRange[0]) * q / (RN - 1), x = 0.5;
      for (var k = 0; k < ITER; k++) { x = f(merge(sc, { x: x, n: k, r: rv })); if (!fin(x)) break; }
      if (!fin(x)) continue;
      for (var k2 = 0; k2 < KEEP; k2 += 2) { x = f(merge(sc, { x: x, n: ITER + k2, r: rv })); if (fin(x)) points.push({ r: rv, x: x }); }
    }
    var xmin = model.domain && model.domain.x ? model.domain.x[0] : 0, xmax = model.domain && model.domain.x ? model.domain.x[1] : 1;
    var cx = linspace(xmin, xmax, 200), curve = cx.map(function (x) { return { x: x, y: f(merge(sc, { x: x, n: 0, r: r })) }; });
    var path = [], xp = x0;
    for (var p = 0; p < 40; p++) { var yp = f(merge(sc, { x: xp, n: p, r: r })); if (!fin(yp)) break; path.push([xp, yp]); path.push([yp, yp]); xp = yp; }
    var lyap = 0, cnt = 0, xl = x0;
    for (var m = 0; m < Math.min(n, 2000); m++) {
      var h = 1e-6; var d = (f(merge(sc, { x: xl + h, n: m, r: r })) - f(merge(sc, { x: xl - h, n: m, r: r }))) / (2 * h);
      if (fin(d) && Math.abs(d) > 1e-12) { lyap += Math.log(Math.abs(d)); cnt++; }
      xl = f(merge(sc, { x: xl, n: m, r: r })); if (!fin(xl)) break;
    }
    lyap = cnt ? lyap / cnt : NaN;
    var last = seq[seq.length - 1];
    var fixed = [];
    if (model.mapType === "logistic") { fixed.push(0); if (r !== 0) fixed.push(1 - 1 / r); }
    return {
      family: "map", scene: null, samples: [], warnings: [],
      views: [
        { id: "bifurcation", type: "bifurcation", title: "Bifurcation diagram", points: points, rRange: rRange, xLabel: "r", yLabel: "x" },
        { id: "cobweb", type: "cobweb", title: "Cobweb plot", curve: curve, path: path, xLabel: "x_n", yLabel: "x_{n+1}" },
        { id: "timeseries", type: "line", title: "Iterate sequence", x: seq.map(function (_, i) { return i; }), series: [{ label: "x_n", data: seq, color: "#5ef2ff" }], xLabel: "n", yLabel: "x_n" }
      ],
      indicators: [
        { label: "Last iterate", value: last, dec: 4, tone: "accent" },
        { label: "Lyapunov exponent", value: lyap, dec: 3, tone: lyap > 0 ? "warm" : "green" },
        { label: "Regime", value: lyap > 0 ? "chaotic" : "stable", dec: 0 },
        { label: "Fixed points", value: fixed.map(function (v) { return v.toFixed(3); }).join(", ") || "—", dec: 0 },
        { label: "Bifurcation points", value: points.length, dec: 0 }
      ],
      meta: { points: points.length, iterations: n }
    };
  };

  /* ---------------- optimization ---------------- */
  families.optimization = function (model, analysis, params) {
    var f = utils.compiled(model, "f");
    if (!f) return utils.empty("optimization", ["Optimization needs an objective f(x,y)."]);
    var g = utils.compiled(model, "constraint");
    var sc = utils.baseScope(analysis, params);
    var dx = analysis.independents[0].domain, dy = analysis.independents[1].domain;
    var N = model.resolution || 48;
    var xs = linspace(dx.min, dx.max, N), ys = linspace(dy.min, dy.max, N);
    var z = [], zmin = Infinity, zmax = -Infinity;
    for (var j = 0; j < N; j++) { var row = []; for (var i = 0; i < N; i++) { var v = f(merge(sc, { x: xs[i], y: ys[j] })); row.push(fin(v) ? v : NaN); if (fin(v)) { if (v < zmin) zmin = v; if (v > zmax) zmax = v; } } z.push(row); }
    var vertices = [], faces = [];
    for (var jj = 0; jj < N; jj++) for (var ii = 0; ii < N; ii++) vertices.push([xs[ii], ys[jj], fin(z[jj][ii]) ? z[jj][ii] : zmin]);
    function idx(j, i) { return j * N + i; }
    for (var j2 = 0; j2 < N - 1; j2++) for (var i2 = 0; i2 < N - 1; i2++) if ([z[j2][i2], z[j2][i2 + 1], z[j2 + 1][i2 + 1], z[j2 + 1][i2]].every(fin)) faces.push([idx(j2, i2), idx(j2, i2 + 1), idx(j2 + 1, i2 + 1), idx(j2 + 1, i2)]);
    var stepScale = sc.lr != null ? sc.lr : 1.0, iters = Math.max(1, Math.round(sc.iterations != null ? sc.iterations : 120));
    var x = sc.x0 != null ? sc.x0 : 0, y = sc.y0 != null ? sc.y0 : 0;
    var path = [{ x: x, y: y, f: f(merge(sc, { x: x, y: y })) }];
    var penalty = function (xx, yy) { if (!g) return 0; var gv = g(merge(sc, { x: xx, y: yy })); return fin(gv) ? 50 * Math.max(0, gv) * Math.max(0, gv) : 1e6; };
    for (var it = 0; it < iters; it++) {
      var gr = utils.grad2(f, x, y, sc);
      if (!fin(gr[0]) || !fin(gr[1])) break;
      // Damped Newton step: numerical Hessian, fall back to steepest descent when indefinite.
      var hh = 1e-4;
      var gxp = utils.grad2(f, x + hh, y, sc), gxm = utils.grad2(f, x - hh, y, sc);
      var gyp = utils.grad2(f, x, y + hh, sc), gym = utils.grad2(f, x, y - hh, sc);
      var Hxx = (gxp[0] - gxm[0]) / (2 * hh), Hyx = (gxp[1] - gxm[1]) / (2 * hh);
      var Hxy = (gyp[0] - gym[0]) / (2 * hh), Hyy = (gyp[1] - gym[1]) / (2 * hh);
      Hxy = (Hxy + Hyx) / 2; Hyx = Hxy;
      var det = Hxx * Hyy - Hxy * Hyx, dx, dy;
      if (Math.abs(det) > 1e-10) { dx = (-gr[0] * Hyy + gr[1] * Hxy) / det; dy = (-gr[1] * Hxx + gr[0] * Hyx) / det; }
      else { var gn = Math.hypot(gr[0], gr[1]) || 1; dx = -gr[0] / gn; dy = -gr[1] / gn; }
      if (!fin(dx) || !fin(dy)) break;
      if (gr[0] * dx + gr[1] * dy >= 0) { var gn2 = Math.hypot(gr[0], gr[1]) || 1; dx = -gr[0] / gn2; dy = -gr[1] / gn2; }
      var step = Math.max(0.05, Math.min(2, stepScale)), cv = f(merge(sc, { x: x, y: y }));
      while (step > 1e-8) {
        var nx = x + step * dx, ny = y + step * dy, nv = f(merge(sc, { x: nx, y: ny }));
        if (fin(nv) && nv + penalty(nx, ny) <= cv + penalty(x, y)) break;
        step *= 0.5;
      }
      if (step <= 1e-8) break;
      x += step * dx; y += step * dy;
      path.push({ x: x, y: y, f: f(merge(sc, { x: x, y: y })) });
      if (Math.hypot(gr[0], gr[1]) < 1e-8) break;
    }
    if (g) {
      // Restore feasibility: project the final point onto g(x,y) <= 0.
      for (var pr = 0; pr < 10; pr++) {
        var gv = g(merge(sc, { x: x, y: y }));
        if (!fin(gv) || gv <= 0) break;
        var gg = utils.grad2(g, x, y, sc), den = gg[0] * gg[0] + gg[1] * gg[1];
        if (den < 1e-12) break;
        x -= gv * gg[0] / den; y -= gv * gg[1] / den;
      }
      if (path.length) path.push({ x: x, y: y, f: f(merge(sc, { x: x, y: y })) });
    }
    var gf = utils.grad2(f, x, y, sc), gnorm = Math.hypot(gf[0], gf[1]);
    var feasible = g ? g(merge(sc, { x: x, y: y })) <= 1e-9 : true;
    var levels = linspace(zmin, zmax, 11).map(function (lv) { return { level: lv, segments: utils.marchingSquares(z, xs, ys, lv) }; });
    var scene = { meshes: [{ vertices: vertices, faces: faces, colorMode: "height", opacity: 0.62 }],
      lines: [{ points: path.map(function (p) { return [p.x, p.y, p.f]; }), color: "#ffb15c", width: 2.2 }],
      points: [{ points: [[path[0].x, path[0].y, path[0].f]], color: "#3ddc97", size: 4 }, { points: [[x, y, f(merge(sc, { x: x, y: y }))]], color: "#ff6b9d", size: 6 }],
      bounds: utils.bbox(vertices), axes: { x: "x", y: "y", z: "f" }, autoRotate: true };
    var contour = { id: "contour", type: "contour", title: "Contours + descent path", xs: xs, ys: ys, values: z, levels: levels, path: path.map(function (p) { return [p.x, p.y]; }), xLabel: "x", yLabel: "y" };
    var conv = { id: "convergence", type: "line", title: "Convergence", x: path.map(function (_, i) { return i; }), series: [{ label: "f(x_k)", data: path.map(function (p) { return p.f; }), color: "#ffb15c", fill: true }], xLabel: "iteration", yLabel: "f" };
    var gridMin = Infinity; z.forEach(function (r) { r.forEach(function (v) { if (fin(v) && v < gridMin) gridMin = v; }); });
    var finalF = f(merge(sc, { x: x, y: y })), initF = path[0].f;
    var optSamples = [
      { label: "Objective did not increase", expected: initF, actual: finalF, tolerance: 1e-9, mode: "max" },
      { label: "Constraint satisfied", expected: 0, actual: g ? g(merge(sc, { x: x, y: y })) : 0, tolerance: 1e-6, mode: "max" }
    ];
    return {
      family: "optimization", scene: scene, views: [contour, conv], samples: optSamples, warnings: [],
      indicators: [
        { label: "Final f", value: f(merge(sc, { x: x, y: y })), dec: 4, tone: "accent" },
        { label: "Final x, y", value: x.toFixed(3) + ", " + y.toFixed(3), dec: 0 },
        { label: "Iterations", value: path.length - 1, dec: 0 },
        { label: "Gradient norm", value: gnorm, dec: 4, tone: gnorm < 0.05 ? "green" : "warm" },
        { label: "Grid minimum", value: gridMin, dec: 4 },
        { label: "Constraint", value: g ? (feasible ? "feasible" : "violated") : "none", dec: 0, tone: feasible ? "green" : "warm" }
      ],
      meta: { iterations: path.length - 1, grid: N + "x" + N }
    };
  };

  /* ---------------- probability ---------------- */
  function normalPdf(x, mu, sigma) { var z = (x - mu) / sigma; return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI)); }
  function bivarPdf(x, y, mux, muy, sx, sy, rho) { var zx = (x - mux) / sx, zy = (y - muy) / sy, d = 1 - rho * rho; return Math.exp(-(zx * zx - 2 * rho * zx * zy + zy * zy) / (2 * d)) / (2 * Math.PI * sx * sy * Math.sqrt(d)); }
  function hist(values, bins, lo, hi) { var out = new Array(bins).fill(0), w = (hi - lo) / bins; values.forEach(function (v) { if (!fin(v)) return; var k = Math.floor((v - lo) / w); if (k >= 0 && k < bins) out[k]++; }); return out; }

  families.probability = function (model, analysis, params) {
    var sc = utils.baseScope(analysis, params);
    var dist = model.distribution || "normal";
    var rng = utils.seeded(model.seed || 12345);
    var xs = linspace((model.domain && model.domain.x ? model.domain.x[0] : -6), (model.domain && model.domain.x ? model.domain.x[1] : 6), 400);
    var pdf = null, mean = 0, variance = 0, samples = [];
    if (dist === "normal") {
      var mu = sc.mu != null ? sc.mu : 0, sigma = Math.max(1e-6, sc.sigma != null ? sc.sigma : 1);
      pdf = function (x) { return normalPdf(x, mu, sigma); };
      mean = mu; variance = sigma * sigma;
      for (var i = 0; i < 4000; i++) samples.push(mu + sigma * utils.gauss(rng));
    } else if (dist === "mixture") {
      var m1 = sc.mu1 != null ? sc.mu1 : -1.5, s1 = Math.max(1e-6, sc.sigma1 != null ? sc.sigma1 : 0.7);
      var m2 = sc.mu2 != null ? sc.mu2 : 1.5, s2 = Math.max(1e-6, sc.sigma2 != null ? sc.sigma2 : 1.1);
      var w = sc.w != null ? sc.w : 0.45;
      pdf = function (x) { return w * normalPdf(x, m1, s1) + (1 - w) * normalPdf(x, m2, s2); };
      mean = w * m1 + (1 - w) * m2; variance = w * (s1 * s1 + m1 * m1) + (1 - w) * (s2 * s2 + m2 * m2) - mean * mean;
      for (var i2 = 0; i2 < 4000; i2++) samples.push(rng() < w ? m1 + s1 * utils.gauss(rng) : m2 + s2 * utils.gauss(rng));
    } else if (dist === "bivariate") {
      var mux = sc.mux != null ? sc.mux : 0, muy = sc.muy != null ? sc.muy : 0;
      var sx = Math.max(1e-6, sc.sx != null ? sc.sx : 1), sy = Math.max(1e-6, sc.sy != null ? sc.sy : 1), rho = Math.max(-0.98, Math.min(0.98, sc.rho != null ? sc.rho : 0.5));
      pdf = function (x, y) { return bivarPdf(x, y, mux, muy, sx, sy, rho); };
      mean = mux; variance = sx * sx;
      var by = linspace((model.domain && model.domain.y ? model.domain.y[0] : -6), (model.domain && model.domain.y ? model.domain.y[1] : 6), 44);
      var bx = linspace(xs[0], xs[xs.length - 1], 120);
      var zz = [], zmin = Infinity, zmax = -Infinity;
      for (var j = 0; j < by.length; j++) { var row = []; for (var k = 0; k < bx.length; k++) { var v = pdf(bx[k], by[j]); row.push(v); if (v < zmin) zmin = v; if (v > zmax) zmax = v; } zz.push(row); }
      var vertices = [], faces = [];
      for (var jj = 0; jj < by.length; jj++) for (var ii = 0; ii < bx.length; ii++) vertices.push([bx[ii], by[jj], zz[jj][ii]]);
      function idx(j, i) { return j * bx.length + i; }
      for (var j2 = 0; j2 < by.length - 1; j2++) for (var i2 = 0; i2 < bx.length - 1; i2++) faces.push([idx(j2, i2), idx(j2, i2 + 1), idx(j2 + 1, i2 + 1), idx(j2 + 1, i2)]);
      for (var i3 = 0; i3 < 3000; i3++) { var z1 = utils.gauss(rng), z2 = utils.gauss(rng); samples.push([mux + sx * z1, muy + sy * (rho * z1 + Math.sqrt(1 - rho * rho) * z2)]); }
      return {
        family: "probability", warnings: [], samples: [{ label: "Numerical integral of density", expected: 1, actual: (function () { var s = 0; for (var j3 = 1; j3 < by.length; j3++) for (var i4 = 1; i4 < bx.length; i4++) s += (bx[i4] - bx[i4 - 1]) * (by[j3] - by[j3 - 1]) * zz[j3][i4]; return s; })(), tolerance: 0.05 }],
        scene: { meshes: [{ vertices: vertices, faces: faces, colorMode: "height", opacity: 0.8 }], bounds: utils.bbox(vertices), axes: { x: "x", y: "y", z: "density" }, autoRotate: true },
        views: [
          { id: "heat", type: "heatmap", title: "Joint density", xs: bx, ys: by, values: zz, xLabel: "x", yLabel: "y" },
          { id: "samples", type: "scatter", title: "Sample cloud", points: samples.map(function (p) { return { x: p[0], y: p[1] }; }), xLabel: "x", yLabel: "y" }
        ],
        indicators: [
          { label: "Mean x", value: mux, dec: 3, tone: "accent" }, { label: "Mean y", value: muy, dec: 3 },
          { label: "σx", value: sx, dec: 3 }, { label: "σy", value: sy, dec: 3 }, { label: "ρ", value: rho, dec: 3, tone: "warm" },
          { label: "Samples", value: samples.length, dec: 0 }
        ],
        meta: { grid: bx.length + "x" + by.length }
      };
    } else if (dist === "custom" && model.exprs && model.exprs.pdf) {
      var f = utils.compiled(model, "pdf");
      pdf = function (x) { return f(merge(sc, { x: x })); };
    } else {
      return utils.empty("probability", ["Unsupported distribution type: " + dist]);
    }
    var ysD = xs.map(pdf);
    var integral = utils.trapz(xs, ysD);
    var lo = xs[0], hi = xs[xs.length - 1], bins = 36;
    var counts = hist(samples, bins, lo, hi), centers = counts.map(function (_, i) { return lo + (hi - lo) * (i + 0.5) / bins; });
    var sampleMean = samples.reduce(function (a, b) { return a + b; }, 0) / (samples.length || 1);
    var sampleVar = samples.reduce(function (a, b) { return a + (b - sampleMean) * (b - sampleMean); }, 0) / (samples.length || 1);
    var mode = xs[ysD.indexOf(Math.max.apply(null, ysD))];
    return {
      family: "probability", scene: null, warnings: [],
      samples: [{ label: "Numerical integral of density", expected: 1, actual: integral, tolerance: 0.02 }],
      views: [
        { id: "density", type: "line", title: "Probability density", x: xs, series: [{ label: "pdf(x)", data: ysD, color: "#5ef2ff", fill: true }], xLabel: "x", yLabel: "density" },
        { id: "histogram", type: "bar", title: "Sample histogram", x: centers.map(function (c) { return c.toFixed(1); }), series: [{ label: "count", data: counts, color: "#ffb15c" }], xLabel: "x", yLabel: "count" },
        { id: "samples", type: "scatter", title: "Sample strip", points: samples.map(function (v, i) { return { x: v, y: (i % 100) / 100 }; }), xLabel: "x", yLabel: "jitter" }
      ],
      indicators: [
        { label: "Mean", value: mean, dec: 3, tone: "accent" }, { label: "Variance", value: variance, dec: 3 },
        { label: "Mode", value: mode, dec: 3 }, { label: "Sample mean", value: sampleMean, dec: 3 },
        { label: "Sample std", value: Math.sqrt(sampleVar), dec: 3 }, { label: "∫ pdf dx", value: integral, dec: 4, tone: Math.abs(integral - 1) < 0.02 ? "green" : "warm" }
      ],
      meta: { samples: samples.length, bins: bins }
    };
  };

  /* ---------------- matrix / linear operator ---------------- */
  families.matrix = function (model, analysis, params) {
    var sc = utils.baseScope(analysis, params);
    var a = sc.a != null ? sc.a : 1, b = sc.b != null ? sc.b : 0, c = sc.c != null ? sc.c : 0, d = sc.d != null ? sc.d : 1;
    var A = [[a, b], [c, d]];
    var tr = a + d, det = a * d - b * c, disc = tr * tr - 4 * det;
    var eig = disc >= 0 ? [(tr + Math.sqrt(disc)) / 2, (tr - Math.sqrt(disc)) / 2] : [{ re: tr / 2, im: Math.sqrt(-disc) / 2 }, { re: tr / 2, im: -Math.sqrt(-disc) / 2 }];
    var vecs = [];
    if (disc >= 0) eig.forEach(function (l) { var vx = b, vy = l - a; if (Math.abs(b) < 1e-9 && Math.abs(c) > 1e-9) { vx = l - d; vy = c; } var n = Math.hypot(vx, vy) || 1; vecs.push([vx / n, vy / n]); });
    var circle = linspace(0, Math.PI * 2, 96).map(function (t) { return [Math.cos(t), Math.sin(t)]; });
    var ellipse = circle.map(function (p) { return [a * p[0] + b * p[1], c * p[0] + d * p[1]]; });
    var grid = [];
    for (var k = -2; k <= 2; k++) { var line = []; for (var t2 = -2; t2 <= 2; t2 += 0.05) line.push([a * k + b * t2, c * k + d * t2]); grid.push(line); var line2 = []; for (var t3 = -2; t3 <= 2; t3 += 0.05) line2.push([a * t3 + b * k, c * t3 + d * k]); grid.push(line2); }
    var cond = Math.abs(det) < 1e-9 ? Infinity : (function () { var s1 = Math.hypot(a, c), s2 = Math.hypot(b, d); return Math.max(s1, s2) / Math.min(s1, s2); })();
    return {
      family: "matrix", scene: null, warnings: [], samples: [
        { label: "det(A) from eigenvalues", expected: det, actual: disc >= 0 ? eig[0] * eig[1] : eig[0].re * eig[0].re + eig[0].im * eig[0].im, tolerance: 1e-6 }
      ],
      views: [
        { id: "transform", type: "transform", title: "Action on the plane", matrix: A, circle: circle, ellipse: ellipse, grid: grid, eigenvectors: vecs, eigenvalues: eig, xLabel: "x", yLabel: "y" },
        { id: "heatmap", type: "heatmap", title: "Matrix entries", xs: ["col 1", "col 2"], ys: ["row 1", "row 2"], values: [[a, b], [c, d]], xLabel: "column", yLabel: "row" },
        { id: "spectrum", type: "spectrum", title: "Eigenvalue spectrum", points: eig.map(function (e) { return typeof e === "number" ? { re: e, im: 0 } : e; }), xLabel: "Re", yLabel: "Im" }
      ],
      indicators: [
        { label: "det(A)", value: det, dec: 3, tone: "accent" }, { label: "trace(A)", value: tr, dec: 3 },
        { label: "Eigenvalues", value: eig.map(function (e) { return typeof e === "number" ? e.toFixed(2) : e.re.toFixed(2) + "±" + Math.abs(e.im).toFixed(2) + "i"; }).join(", "), dec: 0 },
        { label: "Orientation", value: det >= 0 ? "preserved" : "flipped", dec: 0, tone: det >= 0 ? "green" : "warm" },
        { label: "Condition ≈", value: cond, dec: 2 }, { label: "Rank", value: Math.abs(det) < 1e-9 ? 1 : 2, dec: 0 }
      ],
      meta: { matrix: A }
    };
  };

  /* ---------------- graph / network ---------------- */
  function forceLayout(nodes, edges, iters) {
    var n = nodes.length, pos = nodes.map(function (_, i) { var a = i / n * Math.PI * 2; return { x: Math.cos(a), y: Math.sin(a) }; });
    var idx = {}; nodes.forEach(function (nd, i) { idx[nd.id] = i; });
    for (var it = 0; it < iters; it++) {
      var fx = new Array(n).fill(0), fy = new Array(n).fill(0);
      for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
        var dx = pos[i].x - pos[j].x, dy = pos[i].y - pos[j].y, d2 = dx * dx + dy * dy + 1e-4, d = Math.sqrt(d2), rep = 0.012 / d2;
        fx[i] += dx / d * rep; fy[i] += dy / d * rep; fx[j] -= dx / d * rep; fy[j] -= dy / d * rep;
      }
      edges.forEach(function (e) {
        var i = idx[e.source], j = idx[e.target]; if (i == null || j == null) return;
        var dx = pos[j].x - pos[i].x, dy = pos[j].y - pos[i].y, d = Math.hypot(dx, dy) + 1e-6, att = 0.012 * (d - 0.7);
        fx[i] += dx / d * att; fy[i] += dy / d * att; fx[j] -= dx / d * att; fy[j] -= dy / d * att;
      });
      for (var k = 0; k < n; k++) { fx[k] -= pos[k].x * 0.003; fy[k] -= pos[k].y * 0.003; pos[k].x += Math.max(-0.05, Math.min(0.05, fx[k])); pos[k].y += Math.max(-0.05, Math.min(0.05, fy[k])); }
    }
    var minx = Math.min.apply(null, pos.map(function (p) { return p.x; })), maxx = Math.max.apply(null, pos.map(function (p) { return p.x; }));
    var miny = Math.min.apply(null, pos.map(function (p) { return p.y; })), maxy = Math.max.apply(null, pos.map(function (p) { return p.y; }));
    pos.forEach(function (p) { p.x = (p.x - minx) / (maxx - minx || 1) * 2 - 1; p.y = (p.y - miny) / (maxy - miny || 1) * 2 - 1; });
    return pos;
  }
  function pagerank(nodes, edges, damping) {
    var n = nodes.length, idx = {}, rank = new Array(n).fill(1 / n), out = new Array(n).fill(0), inc = nodes.map(function () { return []; });
    nodes.forEach(function (nd, i) { idx[nd.id] = i; });
    edges.forEach(function (e) { var i = idx[e.source], j = idx[e.target]; if (i != null && j != null) { out[i]++; inc[j].push(i); } });
    for (var it = 0; it < 60; it++) {
      var next = new Array(n).fill((1 - damping) / n);
      for (var i = 0; i < n; i++) {
        if (!out[i]) { for (var k = 0; k < n; k++) next[k] += damping * rank[i] / n; }
        else inc.forEach(function (list, j) { if (list.indexOf(i) >= 0) next[j] += damping * rank[i] / out[i]; });
      }
      rank = next;
    }
    return rank;
  }

  families.graph = function (model, analysis, params) {
    var nodes = (model.data && model.data.nodes) || [], edges = (model.data && model.data.edges) || [];
    if (!nodes.length) return utils.empty("graph", ["Graph data is empty."]);
    var pos = forceLayout(nodes, edges, 260), pr = pagerank(nodes, edges, 0.85);
    var maxPr = Math.max.apply(null, pr) || 1;
    var idx = {}; nodes.forEach(function (n, i) { idx[n.id] = i; });
    var gNodes = nodes.map(function (n, i) { return { id: n.id, label: n.label || n.id, x: pos[i].x, y: pos[i].y, group: n.group || 0, size: 3 + 5 * pr[i] / maxPr, centrality: pr[i] }; });
    var gEdges = edges.map(function (e) { var i = idx[e.source], j = idx[e.target]; return i != null && j != null ? { source: i, target: j, weight: e.weight || 1, flow: e.flow } : null; }).filter(Boolean);
    var adj = nodes.map(function () { return new Array(nodes.length).fill(0); });
    gEdges.forEach(function (e) { adj[e.source][e.target] = e.weight; if (!model.directed) adj[e.target][e.source] = e.weight; });
    var degree = new Array(nodes.length).fill(0); gEdges.forEach(function (e) { degree[e.source]++; if (!model.directed) degree[e.target]++; });
    var density = nodes.length > 1 ? gEdges.length / (nodes.length * (nodes.length - 1) / (model.directed ? 1 : 2)) : 0;
    var top = gNodes.slice().sort(function (a, b) { return b.centrality - a.centrality; }).slice(0, 5);
    return {
      family: "graph", scene: null, warnings: [], samples: [{ label: "PageRank sum", expected: 1, actual: pr.reduce(function (a, b) { return a + b; }, 0), tolerance: 1e-4 }],
      views: [
        { id: "graph", type: "graph", title: "Force-directed network", nodes: gNodes, edges: gEdges, directed: !!model.directed, xLabel: "layout x", yLabel: "layout y" },
        { id: "heatmap", type: "heatmap", title: "Adjacency / weights", xs: nodes.map(function (n) { return n.id; }), ys: nodes.map(function (n) { return n.id; }), values: adj, xLabel: "target", yLabel: "source" },
        { id: "centrality", type: "bar", title: "PageRank centrality", x: gNodes.map(function (n) { return n.label; }), series: [{ label: "PageRank", data: gNodes.map(function (n) { return n.centrality; }), color: "#5ef2ff" }], xLabel: "node", yLabel: "rank" }
      ],
      indicators: [
        { label: "Nodes", value: nodes.length, dec: 0, tone: "accent" }, { label: "Edges", value: edges.length, dec: 0 },
        { label: "Density", value: density, dec: 3 }, { label: "Avg degree", value: degree.reduce(function (a, b) { return a + b; }, 0) / nodes.length, dec: 2 },
        { label: "Top node", value: top[0] ? top[0].label : "—", dec: 0, tone: "warm" }, { label: "Top PageRank", value: top[0] ? top[0].centrality : 0, dec: 3 }
      ],
      meta: { nodes: nodes.length, edges: edges.length }
    };
  };

  /* ---------------- regression ---------------- */
  families.regression = function (model, analysis, params) {
    var pts = (model.data && model.data.points) || [];
    if (pts.length < 2) return utils.empty("regression", ["Regression needs at least two observations."]);
    var n = pts.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    pts.forEach(function (p) { sx += p.x; sy += p.y; sxx += p.x * p.x; sxy += p.x * p.y; });
    var slope = (n * sxy - sx * sy) / (n * sxx - sx * sx), intercept = (sy - slope * sx) / n;
    var meanY = sy / n, ssTot = 0, ssRes = 0;
    var residuals = pts.map(function (p) { var pred = intercept + slope * p.x; ssRes += (p.y - pred) * (p.y - pred); ssTot += (p.y - meanY) * (p.y - meanY); return { x: p.x, y: p.y - pred }; });
    var r2 = 1 - ssRes / ssTot, rmse = Math.sqrt(ssRes / n);
    var smin = slope - 1.5, smax = slope + 1.5, imin = intercept - 2, imax = intercept + 2, G = 32;
    var ss = linspace(smin, smax, G), ii = linspace(imin, imax, G), loss = [], lmin = Infinity, lmax = -Infinity;
    for (var j = 0; j < G; j++) { var row = []; for (var i = 0; i < G; i++) { var s = 0; pts.forEach(function (p) { var e = p.y - (ii[i] + ss[j] * p.x); s += e * e; }); row.push(s); lmin = Math.min(lmin, s); lmax = Math.max(lmax, s); } loss.push(row); }
    var verts = [], faces = [];
    for (var jj = 0; jj < G; jj++) for (var k = 0; k < G; k++) verts.push([ss[k], ii[jj], loss[jj][k]]);
    function idx(j, i) { return j * G + i; }
    for (var j2 = 0; j2 < G - 1; j2++) for (var i2 = 0; i2 < G - 1; i2++) faces.push([idx(j2, i2), idx(j2, i2 + 1), idx(j2 + 1, i2 + 1), idx(j2 + 1, i2)]);
    return {
      family: "regression", warnings: [], samples: [{ label: "Normal equation residual", expected: 0, actual: Math.abs(n * sxy - sx * sy - slope * (n * sxx - sx * sx)), tolerance: 1e-6 }],
      scene: { meshes: [{ vertices: verts, faces: faces, colorMode: "height", opacity: 0.55 }], points: [{ points: [[slope, intercept, 0]], color: "#ff6b9d", size: 6 }], bounds: utils.bbox(verts), axes: { x: "slope", y: "intercept", z: "SSE" }, autoRotate: true },
      views: [
        { id: "fit", type: "scatter", title: "Observations + least-squares fit", points: pts, fit: { slope: slope, intercept: intercept }, xLabel: "x", yLabel: "y" },
        { id: "residuals", type: "line", title: "Residuals", x: residuals.map(function (r) { return r.x; }), series: [{ label: "residual", data: residuals.map(function (r) { return r.y; }), color: "#ffb15c", fill: true }], xLabel: "x", yLabel: "y − ŷ" }
      ],
      indicators: [
        { label: "Slope", value: slope, dec: 4, tone: "accent" }, { label: "Intercept", value: intercept, dec: 4 },
        { label: "R²", value: r2, dec: 4, tone: r2 > 0.8 ? "green" : "warm" }, { label: "RMSE", value: rmse, dec: 4 },
        { label: "Observations", value: n, dec: 0 }, { label: "SSE", value: ssRes, dec: 3 }
      ],
      meta: { n: n }
    };
  };

  /* ---------------- generic data ---------------- */
  families.data = function (model, analysis, params, simState) {
    var d = model.data || {};
    var x = d.x || [];
    var rawSeries = (d.series || []).map(function (s, i) {
      return {
        id: s.id || ("series-" + i), label: s.label || ("series " + (i + 1)),
        unit: s.unit || "", quantityKind: s.quantityKind || "",
        data: s.data || [], color: s.color || ["#5ef2ff", "#ffb15c", "#3ddc97", "#ff6b9d", "#a78bfa"][i % 5]
      };
    });
    var n = Math.max(x.length, 0);
    rawSeries.forEach(function (s) { n = Math.max(n, s.data.length); });
    var xVals = [];
    for (var i = 0; i < n; i++) xVals.push(typeof x[i] === "number" && isFinite(x[i]) ? x[i] : i);
    rawSeries.forEach(function (s) {
      var data = s.data.slice(0, n);
      while (data.length < n) data.push(NaN);
      s.data = data;
    });
    var spec = U.AxisBasis ? U.AxisBasis.info(analysis, null, model) : null;
    var basis = U.AxisBasis ? U.AxisBasis.normalize(simState && simState.basis, spec) : { x: "x", y: "series", z: "value" };
    var xIsSeries = basis.x === "series";
    var xMin = xVals.length ? Math.min.apply(null, xVals) : 0;
    var xMax = xVals.length ? Math.max.apply(null, xVals) : 1;
    if (xMin === xMax) { xMin -= 1; xMax += 1; }
    var units = [];
    rawSeries.forEach(function (s) { if (units.indexOf(s.unit) < 0) units.push(s.unit); });
    var sameUnit = units.length <= 1;
    var zmin = Infinity, zmax = -Infinity, verts = [];
    if (sameUnit) {
      rawSeries.forEach(function (s, j) {
        s.data.forEach(function (v, xi) {
          if (isFinite(v)) { if (v < zmin) zmin = v; if (v > zmax) zmax = v; }
          verts.push(xIsSeries ? [j, xVals[xi], v] : [xVals[xi], j, v]);
        });
      });
    }
    var scene = null;
    if (sameUnit && rawSeries.length >= 2 && n >= 2 && isFinite(zmin) && zmax - zmin > 1e-9) {
      var nx = n, ny = rawSeries.length, faces = [];
      for (var j2 = 0; j2 < ny - 1; j2++) for (var i2 = 0; i2 < nx - 1; i2++) {
        var a = verts[j2 * nx + i2], b = verts[j2 * nx + i2 + 1], c = verts[(j2 + 1) * nx + i2 + 1], e = verts[(j2 + 1) * nx + i2];
        if ([a, b, c, e].every(function (v) { return isFinite(v[2]); })) faces.push([j2 * nx + i2, j2 * nx + i2 + 1, (j2 + 1) * nx + i2 + 1, (j2 + 1) * nx + i2]);
      }
      var lines = rawSeries.map(function (s, j) {
        return {
          points: s.data.map(function (v, xi) { return xIsSeries ? [j, xVals[xi], v] : [xVals[xi], j, v]; }).filter(function (p) { return isFinite(p[2]); }),
          color: s.color, width: 1.2
        };
      });
      scene = {
        holo: true,
        bounds: xIsSeries
          ? { x: [0, rawSeries.length - 1], y: [xMin, xMax], z: [zmin, zmax] }
          : { x: [xMin, xMax], y: [0, rawSeries.length - 1], z: [zmin, zmax] },
        axes: xIsSeries
          ? { x: "series", y: d.xLabel || "x", z: d.yLabel || "y" }
          : { x: d.xLabel || "x", y: "series", z: d.yLabel || "y" },
        basis: { x: basis.x, y: basis.y, z: "value" },
        meshes: [{ vertices: verts, faces: faces, zbuffer: true, opacity: 0.82 }],
        lines: lines, points: []
      };
    }
    var views = [];
    var groups = [], groupMap = {};
    rawSeries.forEach(function (s) {
      var u = s.unit || "value";
      if (!groupMap[u]) { groupMap[u] = []; groups.push(u); }
      groupMap[u].push(s);
    });
    groups.forEach(function (unit, gi) {
      var list = groupMap[unit];
      var vals = [];
      list.forEach(function (s) { s.data.forEach(function (v) { if (isFinite(v)) vals.push(v); }); });
      var dom = U.DataCore ? U.DataCore.domain(vals, { mode: d.domainMode || "auto", includeZero: d.includeZero === true }) : [Math.min.apply(null, vals), Math.max.apply(null, vals)];
      views.push({
        id: groups.length === 1 ? "line" : "line-" + gi, type: "line",
        title: model.title + (unit && unit !== "value" ? " · " + unit : ""),
        x: xVals, series: list, xLabel: d.xLabel || "x", yLabel: unit === "value" ? (d.yLabel || "value") : unit,
        xLabels: d.xLabels || null, xKind: d.xKind || "number",
        domain: { x: [xMin, xMax], y: dom },
        cursor: simState && isFinite(simState.cursor) ? simState.cursor : null
      });
    });
    var q = d.quality || (U.DataCore && model.dataset ? U.DataCore.quality(model.dataset) : null);
    var indicators = [
      { label: "Points", value: n, dec: 0 },
      { label: "Series", value: rawSeries.length, dec: 0 }
    ];
    if (q) {
      indicators.push({ label: "Quality", value: q.score, dec: 0, tone: q.score >= 80 ? "green" : "warm" });
      indicators.push({ label: "Missing", value: q.missing, dec: 0, tone: q.missing ? "warm" : "green" });
      indicators.push({ label: "Gaps", value: q.gaps, dec: 0, tone: q.gaps ? "warm" : "green" });
    }
    if (d.temporal && d.temporal.start && d.temporal.end) {
      indicators.push({ label: "Span", value: (d.temporal.end - d.temporal.start) / 3600000, dec: 1, unit: "h" });
    }
    return {
      family: "data", scene: scene, warnings: [], samples: [],
      views: views, indicators: indicators,
      meta: { points: n, series: rawSeries.length, units: units, xKind: d.xKind || "number", quality: q ? q.score : null }
    };
  };

  /* ---------------- dispatcher ---------------- */
  U.Runtime.compute = function (model, analysis, params, simState) {
    var fn = families[analysis.family];
    if (!fn) return utils.empty(analysis.family, ["No runtime adapter for family '" + analysis.family + "'."]);
    var t0 = Date.now();
    var res = fn(model, analysis, params, simState);
    res.meta = res.meta || {};
    res.meta.computeMs = Date.now() - t0;
    res.family = analysis.family;
    return res;
  };
})(window);
