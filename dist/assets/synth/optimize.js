/* U3VE deterministic optimization kernel.
   Two small, auditable engines:
     · linprog  — two-phase simplex for max c·x, A x <= b, x >= 0 (general b sign)
     · qpBox    — projected gradient for 1/2 x'Hx + g'x with box bounds
   No randomness, no external solver, fixed iteration limits, explicit status. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

  function pivot(T, basis, row, col) {
    var pv = T[row][col]; if (Math.abs(pv) < 1e-12) return false;
    for (var j = 0; j < T[row].length; j++) T[row][j] /= pv;
    for (var i = 0; i < T.length; i++) {
      if (i === row) continue;
      var f = T[i][col]; if (!f) continue;
      for (var k = 0; k < T[i].length; k++) T[i][k] -= f * T[row][k];
    }
    basis[row] = col;
    return true;
  }

  function runSimplex(T, basis, cost, maxIter, enterLimit) {
    var m = T.length - 1, n = cost.length, iter = 0;
    /* enterLimit closes columns to entering. Phase II must never let an artificial variable come back
       into the basis: its reduced cost is positive precisely when re-admitting it "improves" the real
       objective, and that improvement is an illusion bought with infeasibility. Without this bound the
       solver returned x=[0,0], objective 0, status "optimal" for min 3x1+2x2 s.t. x1+x2>=10 — while the
       end of phase I had already found the feasible (4,6). */
    var nCols = typeof enterLimit === "number" ? Math.min(enterLimit, n) : n;
    for (; iter < maxIter; iter++) {
      var enter = -1, best = 1e-9;
      for (var j = 0; j < nCols; j++) {
        var rc = cost[j] - (function () { var s = 0; for (var i = 0; i < m; i++) s += cost[basis[i]] * T[i][j]; return s; })();
        /* A zero reduced cost is optimal. The old -1e-10 threshold let the
           solver pivot on zero-cost columns forever (phase-I iteration limit). */
        if (rc > best) { best = rc; enter = j; }
      }
      if (enter < 0) return { status: "optimal", iterations: iter };
      var leave = -1, ratio = Infinity;
      for (var i2 = 0; i2 < m; i2++) {
        var a = T[i2][enter];
        if (a > 1e-10) { var r = T[i2][n] / a; if (r < ratio - 1e-12) { ratio = r; leave = i2; } }
      }
      if (leave < 0) return { status: "unbounded", iterations: iter };
      if (!pivot(T, basis, leave, enter)) return { status: "numerical", iterations: iter };
    }
    return { status: "iteration-limit", iterations: iter };
  }

  function linprog(opts) {
    opts = opts || {};
    var c = (opts.c || []).map(Number), A = (opts.A || []).map(function (r) { return r.map(Number); }), b = (opts.b || []).map(Number);
    var n = c.length, m = A.length;
    if (!n) return { ok: false, status: "empty" };
    if (b.length !== m) return { ok: false, status: "shape" };
    /* Standard form: each row becomes an equality with slack (b>=0) or surplus
       and artificial (b<0). Phase I maximizes -sum(artificial). */
    var rows = [], rhs = [], types = [], art = [];
    for (var i = 0; i < m; i++) {
      var row = A[i].slice(), bb = b[i], type = "<=";
      if (bb < 0) { row = row.map(function (v) { return -v; }); bb = -bb; type = ">="; }
      rows.push(row); rhs.push(bb); types.push(type);
      art.push(type === ">=" ? 1 : 0);
    }
    var nSlack = m, nArt = art.reduce(function (a, x) { return a + x; }, 0);
    var total = n + nSlack + nArt;
    var T = [];
    for (var r = 0; r < m; r++) {
      var row2 = new Array(total).fill(0);
      for (var j = 0; j < n; j++) row2[j] = rows[r][j];
      if (types[r] === "<=") row2[n + r] = 1;
      else row2[n + r] = -1;
      if (types[r] === ">=") row2[n + nSlack + art.slice(0, r).reduce(function (a, x) { return a + x; }, 0)] = 1;
      row2.push(rhs[r]); T.push(row2);
    }
    var cost1 = new Array(total).fill(0);
    for (var k = 0; k < nArt; k++) cost1[n + nSlack + k] = -1;
    var basis = [];
    for (var r2 = 0; r2 < m; r2++) {
      if (types[r2] === "<=") basis.push(n + r2);
      else basis.push(n + nSlack + art.slice(0, r2).reduce(function (a, x) { return a + x; }, 0));
    }
    /* Phase I row: reduced cost is computed from the tableau; the objective row
       is appended so runSimplex can treat it uniformly.
       The row must be as wide as the constraint rows — total columns plus the rhs slot. It used to be
       cost1.slice() (length `total`) with the loop writing obj1[total] and only then .concat([0]): the
       rhs slot became NaN and the appended zero landed one column past it. phase1 = NaN made the
       infeasibility test on the next line permanently false, so `x >= 10, x <= 1` returned
       {ok:true, status:"optimal", x:[0]} — a solver that called an empty feasible set a solution. */
    var obj1 = cost1.slice();
    obj1.push(0);
    for (var i3 = 0; i3 < m; i3++) {
      if (basis[i3] >= n + nSlack) for (var j3 = 0; j3 < total + 1; j3++) obj1[j3] -= T[i3][j3];
    }
    T.push(obj1);
    var p1 = runSimplex(T, basis, cost1, opts.maxIterations || 200);
    if (p1.status !== "optimal") return { ok: false, status: "phase1-" + p1.status, iterations: p1.iterations };
    var phase1 = T[m][total];
    /* phase1 is the value of max(-Σ artificials) at the end of phase I, i.e. MINUS the leftover
       artificial mass. The old test read `phase1 < -1e-7` after negating once more, which is the wrong
       sign: an empty feasible set (x >= 10 with x <= 1) left 9 units of artificial basic variable and was
       still handed to phase II, which then reported x = [0] as optimal. Infeasibility is phase1 < 0. */
    if (phase1 < -1e-7) return { ok: false, status: "infeasible", phase1: -phase1 };
    /* Remove artificial columns from the basis; drive zero-valued artificials out. */
    for (var i4 = 0; i4 < m; i4++) {
      if (basis[i4] >= n + nSlack) {
        var found = false;
        for (var j4 = 0; j4 < n + nSlack; j4++) {
          if (Math.abs(T[i4][j4]) > 1e-10) { pivot(T, basis, i4, j4); found = true; break; }
        }
        if (!found) { /* redundant row: leave it, it cannot affect phase II */ }
      }
    }
    var cost2 = c.concat(new Array(nSlack).fill(0)).concat(new Array(nArt).fill(0));
    for (var j5 = 0; j5 < nArt; j5++) cost2[n + nSlack + j5] = 0;
    T[m] = cost2.concat([0]);
    for (var i5 = 0; i5 < m; i5++) {
      var cb = cost2[basis[i5]];
      if (cb) for (var j6 = 0; j6 < total + 1; j6++) T[m][j6] -= cb * T[i5][j6];
    }
    /* columns 0..n-1 are the real variables, n..n+nSlack-1 the slacks; artificial columns
       (n+nSlack .. total-1) are sealed off so they cannot re-enter the basis */
    var p2 = runSimplex(T, basis, cost2, opts.maxIterations || 200, n + nSlack);
    if (p2.status !== "optimal") return { ok: false, status: "phase2-" + p2.status, iterations: p1.iterations + p2.iterations };
    var x = new Array(n).fill(0);
    for (var i6 = 0; i6 < m; i6++) if (basis[i6] < n) x[basis[i6]] = T[i6][total];
    return { ok: true, status: "optimal", x: x, objective: dot(c, x), iterations: p1.iterations + p2.iterations, phase1: phase1 };
  }

  function qpBox(opts) {
    opts = opts || {};
    var H = opts.H || [], g = opts.g || [], lo = opts.lo || [], hi = opts.hi || [];
    var n = g.length; if (!n) return { ok: false, status: "empty" };
    var x = (opts.x0 || new Array(n).fill(0)).slice();
    for (var i = 0; i < n; i++) {
      if (!isNum(lo[i])) lo[i] = -Infinity;
      if (!isNum(hi[i])) hi[i] = Infinity;
      x[i] = Math.min(hi[i], Math.max(lo[i], x[i]));
    }
    var L = 1;
    for (var r = 0; r < n; r++) { var s = 0; for (var c = 0; c < n; c++) s += Math.abs(H[r][c] || 0); if (s > L) L = s; }
    var step = 1 / L, maxIter = opts.maxIterations || 500, tol = opts.tolerance || 1e-10;
    var prev = Infinity;
    for (var it = 0; it < maxIter; it++) {
      var grad = new Array(n);
      for (var i2 = 0; i2 < n; i2++) { var v = g[i2] || 0; for (var j = 0; j < n; j++) v += (H[i2][j] || 0) * x[j]; grad[i2] = v; }
      var nx = x.map(function (v, k) { return Math.min(hi[k], Math.max(lo[k], v - step * grad[k])); });
      var delta = 0; for (var k2 = 0; k2 < n; k2++) delta = Math.max(delta, Math.abs(nx[k2] - x[k2]));
      x = nx;
      var obj = 0; for (var i3 = 0; i3 < n; i3++) { obj += g[i3] * x[i3]; for (var j2 = 0; j2 < n; j2++) obj += 0.5 * x[i3] * (H[i3][j2] || 0) * x[j2]; }
      if (Math.abs(prev - obj) < tol || delta < tol) return { ok: true, status: "converged", x: x, objective: obj, iterations: it + 1 };
      prev = obj;
    }
    return { ok: true, status: "iteration-limit", x: x, objective: prev, iterations: maxIter };
  }

  U.SynthOptimize = { linprog: linprog, qpBox: qpBox, version: "u3ve.optimize/1.0" };
})(typeof window !== "undefined" ? window : globalThis);
