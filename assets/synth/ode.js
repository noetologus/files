/* U3VE deterministic ODE kernel.
   Fixed-step RK4 and adaptive Dormand–Prince 5(4). Both operate on a plain
   f(t, y) -> array function; no expression language, no eval, no randomness.
   The caller owns the derivative model, so the kernel is reusable by the bank,
   the Nexus DAE layer and tests. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function add(a, b, h) { return a.map(function (v, i) { return v + h * b[i]; }); }
  function normInf(a) { var m = 0; for (var i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i])); return m; }

  function rk4(opts) {
    opts = opts || {};
    var f = opts.f, y = (opts.y0 || []).slice(), t = opts.t0 == null ? 0 : opts.t0, t1 = opts.t1;
    var dt = opts.dt || 0.01, maxSteps = opts.maxSteps || 100000;
    if (typeof f !== "function" || !y.length || !isNum(t1)) return { ok: false, error: "f, y0 and t1 are required" };
    if (!(dt > 0)) return { ok: false, error: "dt must be positive" };
    var ts = [t], ys = [y.slice()], steps = 0;
    while (t < t1 - 1e-12 && steps < maxSteps) {
      var h = Math.min(dt, t1 - t);
      var k1 = f(t, y);
      var k2 = f(t + h / 2, add(y, k1, h / 2));
      var k3 = f(t + h / 2, add(y, k2, h / 2));
      var k4 = f(t + h, add(y, k3, h));
      y = y.map(function (v, i) { return v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]); });
      t += h; steps++; ts.push(t); ys.push(y.slice());
      if (!y.every(isNum)) return { ok: false, error: "non-finite state", t: t, y: y, steps: steps };
    }
    return { ok: steps < maxSteps, method: "rk4", t: ts, y: ys, steps: steps, error: steps >= maxSteps ? "step limit" : null };
  }

  /* Dormand–Prince 5(4) coefficients. */
  var A = [
    [], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9],
    [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
    [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
    [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]
  ];
  var B5 = [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84, 0];
  var B4 = [5179 / 57600, 0, 7571 / 16695, 393 / 640, -92097 / 339200, 187 / 2100, 1 / 40];

  function dopri5(opts) {
    opts = opts || {};
    var f = opts.f, y = (opts.y0 || []).slice(), t = opts.t0 == null ? 0 : opts.t0, t1 = opts.t1;
    var h = opts.dt || 0.01, maxSteps = opts.maxSteps || 100000, tol = opts.tolerance || 1e-6;
    if (typeof f !== "function" || !y.length || !isNum(t1)) return { ok: false, error: "f, y0 and t1 are required" };
    var ts = [t], ys = [y.slice()], steps = 0, rejected = 0;
    while (t < t1 - 1e-12 && steps < maxSteps) {
      if (t + h > t1) h = t1 - t;
      var k = [f(t, y)];
      for (var s = 1; s < 7; s++) {
        var yy = y.slice();
        for (var j = 0; j < s; j++) for (var d = 0; d < y.length; d++) yy[d] += h * A[s][j] * k[j][d];
        k.push(f(t + (s === 6 ? 1 : [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1][s]) * h, yy));
      }
      var y5 = y.map(function (v, d) { var acc = v; for (var q = 0; q < 7; q++) acc += h * B5[q] * k[q][d]; return acc; });
      var y4 = y.map(function (v, d) { var acc = v; for (var q = 0; q < 7; q++) acc += h * B4[q] * k[q][d]; return acc; });
      var err = 0; for (var e = 0; e < y.length; e++) err = Math.max(err, Math.abs(y5[e] - y4[e]) / (tol + tol * Math.max(Math.abs(y[e]), Math.abs(y5[e]))));
      if (err <= 1 || h < 1e-12) {
        y = y5; t += h; steps++; ts.push(t); ys.push(y.slice());
        if (!y.every(isNum)) return { ok: false, error: "non-finite state", t: t, y: y, steps: steps, rejected: rejected };
      } else rejected++;
      var fac = err === 0 ? 5 : Math.min(5, Math.max(0.2, 0.9 * Math.pow(err, -0.2)));
      h *= fac;
      if (h > (opts.maxStep || Infinity)) h = opts.maxStep;
    }
    return { ok: steps < maxSteps, method: "dopri5", t: ts, y: ys, steps: steps, rejected: rejected, error: steps >= maxSteps ? "step limit" : null };
  }

  function integrate(opts) { return (opts && opts.method === "dopri5") ? dopri5(opts) : rk4(opts); }

  U.SynthODE = { rk4: rk4, dopri5: dopri5, integrate: integrate, version: "u3ve.ode/1.0" };
})(typeof window !== "undefined" ? window : globalThis);
