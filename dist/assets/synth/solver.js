/* Deterministic algebraic solver for U3VE equation banks.
   Explicit assignments are evaluated in dependency order. Remaining equations
   are solved as a square system with damped Newton and a numerical Jacobian.
   No eval, no Function, no external solver. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function fin(v) { return typeof v === "number" && isFinite(v); }
  function norm(v) { var s = 0; for (var i = 0; i < v.length; i++) s += v[i] * v[i]; return Math.sqrt(s); }
  function maxAbs(v) { var m = 0; for (var i = 0; i < v.length; i++) m = Math.max(m, Math.abs(v[i])); return m; }

  function solveLinear(A, b) {
    var n = b.length, m = A.map(function (r) { return r.slice(); });
    var x = b.slice();
    for (var col = 0; col < n; col++) {
      var piv = col, best = Math.abs(m[col][col]);
      for (var r = col + 1; r < n; r++) {
        var v = Math.abs(m[r][col]);
        if (v > best) { best = v; piv = r; }
      }
      if (!fin(best) || best < 1e-14) return null;
      if (piv !== col) { var tr = m[piv]; m[piv] = m[col]; m[col] = tr; var tx = x[piv]; x[piv] = x[col]; x[col] = tx; }
      for (var r2 = col + 1; r2 < n; r2++) {
        var f = m[r2][col] / m[col][col];
        if (!f) continue;
        for (var c = col; c < n; c++) m[r2][c] -= f * m[col][c];
        x[r2] -= f * x[col];
      }
    }
    var out = new Array(n);
    for (var i = n - 1; i >= 0; i--) {
      var s = x[i];
      for (var j = i + 1; j < n; j++) s -= m[i][j] * out[j];
      if (Math.abs(m[i][i]) < 1e-14) return null;
      out[i] = s / m[i][i];
    }
    return out;
  }

  function normalStep(J, f, lambda) {
    var n = f.length, A = [], b = [];
    for (var i = 0; i < n; i++) {
      var row = new Array(n), rhs = 0;
      for (var j = 0; j < n; j++) {
        var s = 0;
        for (var k = 0; k < n; k++) s += J[k][i] * J[k][j];
        row[j] = s + (i === j ? lambda : 0);
      }
      for (var k2 = 0; k2 < n; k2++) rhs -= J[k2][i] * f[k2];
      A.push(row); b.push(rhs);
    }
    return solveLinear(A, b);
  }

  function compileEquation(e) {
    var l = global.Expr.tryCompile(e.lhs), r = global.Expr.tryCompile(e.rhs);
    if (!l.ok || !r.ok) return null;
    return { lhs: l.fn, rhs: r.fn };
  }

  function residual(eq, scope) {
    var a = eq.lhs(scope), b = eq.rhs(scope);
    return a - b;
  }

  function evalExplicit(analysis, scope) {
    var out = { count: 0, failed: [] };
    analysis.explicitOrder.forEach(function (e) {
      var c = analysis.compiled[e.id];
      if (!c || !c.rhs) { out.failed.push(e.id); return; }
      try {
        var v = c.rhs(scope);
        if (fin(v)) { scope[e.target] = v; out.count++; }
        else out.failed.push(e.id);
      } catch (err) { out.failed.push(e.id); }
    });
    return out;
  }

  function solveImplicit(analysis, scope, opts) {
    opts = opts || {};
    var eqs = analysis.implicit.map(function (e) {
      var c = analysis.compiled[e.id];
      return c ? { e: e, lhs: c.lhs, rhs: c.rhs } : null;
    }).filter(Boolean);
    var unknowns = analysis.unknowns.slice();
    if (!eqs.length || !unknowns.length) return { ok: true, iterations: 0, residual: 0, values: {}, failures: [] };
    if (eqs.length !== unknowns.length) {
      return { ok: false, iterations: 0, residual: Infinity, values: {}, failures: ["system is not square"] };
    }
    var bankOpts = analysis.bank.options || {};
    var maxIter = opts.maxIterations || bankOpts.maxIterations || 40;
    var tol = opts.tolerance || bankOpts.tolerance || 1e-8;
    var target = Math.max(tol * 10, 1e-7);
    function apply(vec, paramScope) {
      var sc = Object.assign({}, paramScope || scope);
      unknowns.forEach(function (k, i) { sc[k] = vec[i]; });
      return sc;
    }
    function fvec(vec, paramScope) {
      var sc = apply(vec, paramScope), out = new Array(eqs.length);
      for (var i = 0; i < eqs.length; i++) {
        try { out[i] = residual(eqs[i], sc); }
        catch (e) { out[i] = NaN; }
      }
      return out;
    }
    function sym(k) { return analysis.bank.symbols[k] || {}; }
    function bounds(k) {
      var b = sym(k), lo = fin(b.min) ? b.min : -5, hi = fin(b.max) ? b.max : 5;
      if (lo > hi) { var t = lo; lo = hi; hi = t; }
      return [lo, hi];
    }
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function pushStart(out, seen, arr) {
      if (!arr || arr.length !== unknowns.length) return;
      for (var i = 0; i < arr.length; i++) if (!fin(arr[i])) return;
      var key = arr.map(function (v) { return v.toPrecision(12); }).join("|");
      if (seen[key]) return;
      seen[key] = 1;
      out.push(arr.slice());
    }
    var starts = [], seen = Object.create(null);
    var initial = unknowns.map(function (k) {
      if (opts.init && fin(opts.init[k])) return opts.init[k];
      if (fin(scope[k])) return scope[k];
      var s = sym(k);
      return s && fin(s.value) ? s.value : 1;
    });
    pushStart(starts, seen, initial);
    pushStart(starts, seen, unknowns.map(function (k) { var s = sym(k); return s && fin(s.value) ? s.value : 0; }));
    pushStart(starts, seen, unknowns.map(function () { return 0; }));
    pushStart(starts, seen, unknowns.map(function (k) {
      var b = bounds(k); return (b[0] + b[1]) / 2;
    }));
    /* Deterministic multi-start: neighbouring grid nodes normally supply `init`, and these
       offsets are only reached when the warm start stalls at a kink or an overflow. */
    var offsets = [0, -1, 1, -2, 2, -0.5, 0.5, 3, -3, 1.5, -1.5];
    var extra = Math.max(0, Math.min(24, opts.multiStarts == null ? 24 : opts.multiStarts));
    for (var sIx = 1; sIx <= extra; sIx++) {
      pushStart(starts, seen, unknowns.map(function (k, i) {
        var b = bounds(k), span = b[1] - b[0], base = (b[0] + b[1]) / 2;
        return clamp(base + offsets[(sIx + i) % offsets.length] * Math.max(span / 4, 0.25), b[0], b[1]);
      }));
    }
    /* Corners and the mid/low/high product matter for equations with two or more
       branches (exp(x)+y^2=a has a negative-x branch the centre start never sees). */
    if (unknowns.length <= 3) {
      var levels = unknowns.map(function (k) {
        var b = bounds(k);
        return [b[0], (b[0] + b[1]) / 2, b[1]];
      });
      var combos = [[]];
      levels.forEach(function (lv) {
        var next = [];
        combos.forEach(function (pre) { lv.forEach(function (v) { next.push(pre.concat([v])); }); });
        combos = next;
      });
      combos.forEach(function (c) { pushStart(starts, seen, c); });
    }
    function newtonFrom(start, paramScope) {
      var x = start.slice(), best = x.slice(), bestNorm = Infinity, iter = 0, lambda = 1e-6;
      function jacobian(xv, fv, fn) {
        var n = unknowns.length, J = [];
        for (var i = 0; i < n; i++) J.push(new Array(n));
        for (var j = 0; j < n; j++) {
          var h = 1e-5 * (1 + Math.abs(xv[j]));
          var xp = xv.slice(), xm = xv.slice();
          xp[j] += h; xm[j] -= h;
          var fp = fvec(xp, paramScope), fm = fvec(xm, paramScope);
          for (var k = 0; k < n; k++) {
            var dp = fin(fp[k]) ? (fp[k] - fv[k]) / h : NaN;
            var dm = fin(fm[k]) ? (fv[k] - fm[k]) / h : NaN;
            var dc = fin(fp[k]) && fin(fm[k]) ? (fp[k] - fm[k]) / (2 * h) : NaN;
            /* At max/min/abs kinks the two one-sided derivatives disagree. The central
               difference is their mean (a valid subgradient); prefer it when finite,
               otherwise use the smaller one-sided slope instead of a huge secant. */
            if (fin(dc)) J[k][j] = dc;
            else if (fin(dp) && fin(dm)) J[k][j] = Math.abs(dp) <= Math.abs(dm) ? dp : dm;
            else if (fin(dp)) J[k][j] = dp;
            else if (fin(dm)) J[k][j] = dm;
            else J[k][j] = 0;
          }
        }
        return J;
      }
      for (iter = 0; iter < maxIter; iter++) {
        var f = fvec(x, paramScope), fn = maxAbs(f);
        if (fn < bestNorm) { bestNorm = fn; best = x.slice(); }
        if (fn < tol) return { x: x.slice(), norm: fn, iterations: iter + 1 };
        if (!fin(fn)) break;
        var J = jacobian(x, f, fn);
        var rhs = f.map(function (v) { return -v; });
        var bases = [];
        var newton = solveLinear(J, rhs);
        if (newton) bases.push(newton);
        [lambda, lambda * 10, lambda * 100].forEach(function (lm) {
          var d = normalStep(J, f, lm);
          if (d) bases.push(d);
        });
        /* Steepest descent is a last-resort direction for a nearly singular Jacobian
           (flat max/min branches); it still accepts only a residual decrease. */
        var grad = new Array(unknowns.length);
        for (var gj = 0; gj < unknowns.length; gj++) {
          var gs = 0;
          for (var gi = 0; gi < unknowns.length; gi++) gs += J[gi][gj] * f[gi];
          grad[gj] = -gs;
        }
        var gn = maxAbs(grad);
        if (fin(gn) && gn > 1e-12) bases.push(grad.map(function (v) { return v / gn; }));
        if (!bases.length) { lambda *= 10; if (lambda > 1e6) break; continue; }
        var accepted = false, next = null, nextNorm = Infinity;
        for (var bi = 0; bi < bases.length; bi++) {
          var alpha = 1;
          for (var ls = 0; ls < 16; ls++) {
            var cand = x.map(function (v, idx) { return v + alpha * bases[bi][idx]; });
            var cf = fvec(cand, paramScope), cn = maxAbs(cf);
            if (fin(cn) && cn < fn) {
              if (!accepted || cn < nextNorm) { next = cand; nextNorm = cn; accepted = true; }
              break;
            }
            alpha *= 0.5;
          }
        }
        if (!accepted) { lambda *= 10; if (lambda > 1e6) break; continue; }
        x = next; lambda = Math.max(1e-10, lambda * 0.3);
        if (nextNorm < tol) return { x: x.slice(), norm: nextNorm, iterations: iter + 1 };
      }
      return { x: best, norm: bestNorm, iterations: iter + 1 };
    }
    var bestRun = null, totalIter = 0;
    /* Homotopy/continuation from the previous solved grid node: interpolate the known
       parameters and carry the solution forward. It is cheaper and more reliable than a
       blind restart when the previous node is adjacent. */
    if (opts.homotopy && opts.homotopy.base) {
      var base = opts.homotopy.base;
      var steps = Math.max(1, Math.min(12, opts.homotopy.steps || 6));
      var carried = initial.slice(), ps = Object.assign({}, scope);
      for (var hs = 1; hs <= steps; hs++) {
        var t = hs / steps;
        ps = Object.assign({}, scope);
        Object.keys(base).forEach(function (k) {
          if (fin(base[k]) && fin(scope[k])) ps[k] = base[k] + (scope[k] - base[k]) * t;
        });
        var hr = newtonFrom(carried, ps);
        totalIter += hr.iterations || 0;
        if (!bestRun || hr.norm < bestRun.norm) bestRun = hr;
        if (hr.norm < target) { bestRun = hr; break; }
        carried = hr.x;
      }
      if (bestRun && bestRun.norm < target) {
        var hsc = apply(bestRun.x, scope), hvalues = {};
        unknowns.forEach(function (k) { hvalues[k] = hsc[k]; });
        return { ok: true, iterations: totalIter, residual: bestRun.norm, values: hvalues, failures: [] };
      }
    }
    for (var si = 0; si < starts.length; si++) {
      var run = newtonFrom(starts[si], scope);
      totalIter += run.iterations || 0;
      if (!bestRun || run.norm < bestRun.norm) bestRun = run;
      if (run.norm < target) break;
    }
    var finalNorm = bestRun ? bestRun.norm : Infinity;
    var best = bestRun ? bestRun.x : initial;
    var sc = apply(best, scope);
    var values = {};
    unknowns.forEach(function (k) { values[k] = sc[k]; });
    return { ok: finalNorm < target, iterations: totalIter, residual: finalNorm, values: values, failures: [] };
  }

  function solve(analysis, scope, opts) {
    opts = opts || {};
    var sc = Object.assign({}, scope || {});
    var constants = analysis.bank.symbols;
    Object.keys(constants).forEach(function (k) {
      var s = constants[k];
      if (sc[k] == null && (s.role === "constant" || s.role === "parameter" || s.role === "independent") && fin(s.value)) sc[k] = s.value;
    });
    var ex = evalExplicit(analysis, sc);
    var im = solveImplicit(analysis, sc, opts);
    var values = Object.assign({}, sc, im.values || {});
    var constraints = [];
    (analysis.bank.constraints || []).forEach(function (c) {
      try {
        /* Constraints are checked on the solved point, including implicit
           unknowns; checking only the axis scope silently misreads x <= 0. */
        var l = global.Expr.compile(c.lhs)(values), r = global.Expr.compile(c.rhs)(values);
        var op = c.op === "=" ? "==" : c.op;
        var ok = op === "<=" ? l <= r : op === ">=" ? l >= r : op === "<" ? l < r : op === ">" ? l > r : op === "==" ? Math.abs(l - r) < 1e-9 : Math.abs(l - r) >= 1e-9;
        constraints.push({ id: c.id, ok: !!ok, lhs: l, rhs: r, op: op });
      } catch (e) { constraints.push({ id: c.id, ok: false, error: e.message }); }
    });
    return {
      ok: im.ok && ex.failed.length === 0 && constraints.every(function (c) { return c.ok; }),
      values: values, residual: im.residual, iterations: im.iterations,
      explicit: ex.count, explicitFailed: ex.failed, constraints: constraints,
      solverOk: im.ok, failures: im.failures
    };
  }

  U.SynthesisSolver = { solve: solve, solveLinear: solveLinear, residual: residual, maxAbs: maxAbs };
})(window);
