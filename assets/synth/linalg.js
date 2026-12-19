/* U3VE deterministic dense linear algebra.
   A small, dependency-free kernel used by the synthesis layers: LU with partial
   pivoting, Householder-free modified Gram-Schmidt QR, least squares, rank and
   condition estimates. No randomness, no network, no dynamic code. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function zeros(m, n) { var a = []; for (var i = 0; i < m; i++) { var r = new Array(n); for (var j = 0; j < n; j++) r[j] = 0; a.push(r); } return a; }
  function identity(n) { var a = zeros(n, n); for (var i = 0; i < n; i++) a[i][i] = 1; return a; }
  function clone(A) { return A.map(function (r) { return r.slice(); }); }
  function transpose(A) { var m = A.length, n = m ? A[0].length : 0, B = zeros(n, m); for (var i = 0; i < m; i++) for (var j = 0; j < n; j++) B[j][i] = A[i][j]; return B; }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function norm(a) { return Math.sqrt(dot(a, a)); }
  function matmul(A, B) { var m = A.length, n = m ? A[0].length : 0, p = B.length ? B[0].length : 0, C = zeros(m, p); for (var i = 0; i < m; i++) for (var j = 0; j < p; j++) { var s = 0; for (var k = 0; k < n; k++) s += A[i][k] * B[k][j]; C[i][j] = s; } return C; }
  function matvec(A, x) { return A.map(function (r) { return dot(r, x); }); }
  function axpy(a, x, y) { return x.map(function (v, i) { return v + a * y[i]; }); }

  function lu(A) {
    var n = A.length, M = clone(A), piv = [], sign = 1, singular = false;
    for (var i = 0; i < n; i++) piv.push(i);
    for (var k = 0; k < n; k++) {
      var best = Math.abs(M[k][k]), row = k;
      for (var r = k + 1; r < n; r++) { var v = Math.abs(M[r][k]); if (v > best) { best = v; row = r; } }
      if (!isNum(best) || best < 1e-14) { singular = true; continue; }
      if (row !== k) { var t = M[row]; M[row] = M[k]; M[k] = t; var p = piv[row]; piv[row] = piv[k]; piv[k] = p; sign = -sign; }
      for (var r2 = k + 1; r2 < n; r2++) {
        var f = M[r2][k] / M[k][k]; M[r2][k] = f;
        for (var c = k + 1; c < n; c++) M[r2][c] -= f * M[k][c];
      }
    }
    return { LU: M, piv: piv, sign: sign, singular: singular };
  }
  function solve(A, b) {
    var n = A.length; if (!n || b.length !== n) return null;
    var d = lu(A); if (d.singular) return null;
    var y = new Array(n);
    for (var i = 0; i < n; i++) {
      var s = b[d.piv[i]];
      for (var j = 0; j < i; j++) s -= d.LU[i][j] * y[j];
      y[i] = s;
    }
    var x = new Array(n);
    for (var i2 = n - 1; i2 >= 0; i2--) {
      var s2 = y[i2];
      for (var j2 = i2 + 1; j2 < n; j2++) s2 -= d.LU[i2][j2] * x[j2];
      if (Math.abs(d.LU[i2][i2]) < 1e-14) return null;
      x[i2] = s2 / d.LU[i2][i2];
    }
    return x.every(isNum) ? x : null;
  }
  function det(A) {
    var d = lu(A); if (d.singular) return 0;
    var p = d.sign; for (var i = 0; i < A.length; i++) p *= d.LU[i][i];
    return p;
  }
  function inverse(A) {
    var n = A.length, I = identity(n), cols = [];
    for (var j = 0; j < n; j++) {
      var e = new Array(n); for (var i = 0; i < n; i++) e[i] = I[i][j];
      var x = solve(A, e); if (!x) return null; cols.push(x);
    }
    var out = zeros(n, n);
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) out[r][c] = cols[c][r];
    return out;
  }

  /* Modified Gram-Schmidt QR for m>=n. Returns thin Q (m×n), R (n×n). */
  function qr(A) {
    var m = A.length, n = m ? A[0].length : 0;
    if (m < n) throw new Error("qr requires rows >= columns");
    var Q = zeros(m, n), R = zeros(n, n);
    for (var j = 0; j < n; j++) {
      var v = A.map(function (r) { return r[j]; });
      for (var i = 0; i < j; i++) {
        var q = Q.map(function (r) { return r[i]; });
        var rij = dot(q, v); R[i][j] = rij;
        v = v.map(function (x, k) { return x - rij * q[k]; });
      }
      var nv = norm(v);
      if (nv < 1e-14) { R[j][j] = 0; for (var k2 = 0; k2 < m; k2++) Q[k2][j] = 0; }
      else { R[j][j] = nv; for (var k3 = 0; k3 < m; k3++) Q[k3][j] = v[k3] / nv; }
    }
    return { Q: Q, R: R };
  }

  function rref(A, tol) {
    var M = clone(A), m = M.length, n = m ? M[0].length : 0, piv = [], t = tol == null ? 1e-10 : tol;
    var row = 0;
    for (var col = 0; col < n && row < m; col++) {
      var best = Math.abs(M[row][col]), p = row;
      for (var r = row + 1; r < m; r++) { var v = Math.abs(M[r][col]); if (v > best) { best = v; p = r; } }
      if (best < t) continue;
      var tmp = M[row]; M[row] = M[p]; M[p] = tmp;
      var pv = M[row][col];
      for (var c = col; c < n; c++) M[row][c] /= pv;
      for (var r2 = 0; r2 < m; r2++) {
        if (r2 === row) continue;
        var f = M[r2][col]; if (!f) continue;
        for (var c2 = col; c2 < n; c2++) M[r2][c2] -= f * M[row][c2];
      }
      piv.push(col); row++;
    }
    return { R: M, pivots: piv, rank: piv.length };
  }
  function rank(A, tol) { return rref(A, tol).rank; }
  function nullspace(A, tol) {
    var m = A.length, n = m ? A[0].length : 0, r = rref(A, tol), piv = r.pivots;
    var free = []; for (var j = 0; j < n; j++) if (piv.indexOf(j) < 0) free.push(j);
    return free.map(function (f) {
      var v = new Array(n); for (var i = 0; i < n; i++) v[i] = 0; v[f] = 1;
      for (var k = 0; k < piv.length; k++) v[piv[k]] = -r.R[k][f];
      return v;
    });
  }

  function leastSquares(A, b) {
    var m = A.length, n = m ? A[0].length : 0;
    if (!m || !n) return { ok: false, x: [], error: "empty system" };
    if (m >= n) {
      var q = qr(A), y = [];
      for (var j = 0; j < n; j++) {
        var col = q.Q.map(function (r) { return r[j]; });
        y.push(dot(col, b));
      }
      var x = solve(q.R, y);
      if (x) {
        var res = A.map(function (r, i) { return dot(r, x) - b[i]; });
        return { ok: true, x: x, residual: norm(res), rank: rank(A), method: "qr" };
      }
    }
    /* Rank-deficient or underdetermined: Tikhonov-regularized normal equations. */
    var AT = transpose(A), N = matmul(AT, A), rhs = matvec(AT, b);
    var lambda = 1e-12 * Math.max(1, norm(b));
    for (var d = 0; d < n; d++) N[d][d] += lambda;
    var xx = solve(N, rhs);
    if (!xx) return { ok: false, x: [], error: "singular normal equations" };
    return { ok: true, x: xx, residual: norm(A.map(function (r, i) { return dot(r, xx) - b[i]; })), rank: rank(A), method: "normal" };
  }

  function condition(A) {
    if (U.ModelGraph && typeof U.ModelGraph.svd === "function") {
      try {
        var s = U.ModelGraph.svd(clone(A)).s;
        if (s.length && s[0] > 0) return s[s.length - 1] / s[0];
      } catch (e) {}
    }
    var q = qr(A), lo = Infinity, hi = 0;
    for (var i = 0; i < q.R.length; i++) { var v = Math.abs(q.R[i][i]); if (v < lo) lo = v; if (v > hi) hi = v; }
    return hi > 0 ? lo / hi : 0;
  }

  U.SynthLinalg = {
    zeros: zeros, identity: identity, clone: clone, transpose: transpose, dot: dot, norm: norm,
    matmul: matmul, matvec: matvec, lu: lu, solve: solve, det: det, inverse: inverse,
    qr: qr, rref: rref, rank: rank, nullspace: nullspace, leastSquares: leastSquares,
    condition: condition, version: "u3ve.linalg/1.0"
  };
})(typeof window !== "undefined" ? window : globalThis);
