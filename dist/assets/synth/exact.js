/* U3VE exact rational kernel.
   BigInt fractions for small linear systems. This is deliberately separate from
   the floating-point path: it proves algebraic consistency, produces exact
   pivots/rank, and gives the UI a trustworthy answer for small rational models.
   It is not a CAS and never pretends to differentiate or factor expressions. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function abs(x) { return x < 0n ? -x : x; }
  function gcd(a, b) { a = abs(a); b = abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1n; }
  function frac(n, d) {
    n = BigInt(n); d = BigInt(d == null ? 1 : d);
    if (d === 0n) throw new Error("zero denominator");
    if (d < 0n) { n = -n; d = -d; }
    var g = gcd(n, d); return { n: n / g, d: d / g };
  }
  function isFrac(x) { return x && typeof x === "object" && typeof x.n === "bigint" && typeof x.d === "bigint"; }
  function parse(v) {
    if (isFrac(v)) return v;
    if (typeof v === "bigint") return frac(v, 1n);
    if (typeof v === "number") {
      if (!isFinite(v)) throw new Error("non-finite number");
      var s = String(v);
      if (s.indexOf("e") >= 0 || s.indexOf("E") >= 0) return parse(String(Number(v).toFixed(12)));
      return parse(s);
    }
    var t = String(v == null ? "0" : v).trim().replace(/\s+/g, "");
    if (!t) return frac(0, 1);
    var m = /^([+-]?\d+)\/([+-]?\d+)$/.exec(t);
    if (m) return frac(BigInt(m[1]), BigInt(m[2]));
    m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(t);
    if (!m) throw new Error("not a rational: " + t);
    var sign = m[1] === "-" ? -1n : 1n, whole = m[2] || "0", dec = m[3] || "";
    var n = BigInt(whole + dec) * sign, d = 10n ** BigInt(dec.length);
    return frac(n, d);
  }
  function add(a, b) { a = parse(a); b = parse(b); return frac(a.n * b.d + b.n * a.d, a.d * b.d); }
  function sub(a, b) { a = parse(a); b = parse(b); return frac(a.n * b.d - b.n * a.d, a.d * b.d); }
  function mul(a, b) { a = parse(a); b = parse(b); return frac(a.n * b.n, a.d * b.d); }
  function div(a, b) { a = parse(a); b = parse(b); if (b.n === 0n) throw new Error("division by zero"); return frac(a.n * b.d, a.d * b.n); }
  function neg(a) { a = parse(a); return frac(-a.n, a.d); }
  function isZero(a) { return parse(a).n === 0n; }
  function eq(a, b) { a = parse(a); b = parse(b); return a.n === b.n && a.d === b.d; }
  function toNumber(a) { a = parse(a); return Number(a.n) / Number(a.d); }
  function toString(a) { a = parse(a); return a.d === 1n ? String(a.n) : a.n + "/" + a.d; }

  function rref(A) {
    var M = A.map(function (row) { return row.map(parse); });
    var m = M.length, n = m ? M[0].length : 0, piv = [], row = 0;
    for (var col = 0; col < n && row < m; col++) {
      var p = row;
      while (p < m && M[p][col].n === 0n) p++;
      if (p === m) continue;
      var t = M[p]; M[p] = M[row]; M[row] = t;
      var pv = M[row][col];
      for (var c = col; c < n; c++) M[row][c] = div(M[row][c], pv);
      for (var r = 0; r < m; r++) {
        if (r === row || M[r][col].n === 0n) continue;
        var f = M[r][col];
        for (var c2 = col; c2 < n; c2++) M[r][c2] = sub(M[r][c2], mul(f, M[row][c2]));
      }
      piv.push(col); row++;
    }
    return { R: M, pivots: piv, rank: piv.length };
  }
  function rank(A) { return rref(A).rank; }
  function det(A) {
    var M = A.map(function (row) { return row.map(parse); });
    var n = M.length, sign = 1n, out = frac(1, 1);
    for (var c = 0; c < n; c++) {
      var p = c; while (p < n && M[p][c].n === 0n) p++;
      if (p === n) return frac(0, 1);
      if (p !== c) { var t = M[p]; M[p] = M[c]; M[c] = t; sign = -sign; }
      out = mul(out, M[c][c]);
      for (var r = c + 1; r < n; r++) {
        var f = div(M[r][c], M[c][c]);
        for (var k = c; k < n; k++) M[r][k] = sub(M[r][k], mul(f, M[c][k]));
      }
    }
    return sign < 0n ? neg(out) : out;
  }
  function solve(A, b) {
    var n = A.length;
    if (!n || b.length !== n) return { ok: false, error: "shape" };
    var aug = A.map(function (row, i) { return row.concat([b[i]]); });
    var r = rref(aug), piv = r.pivots;
    for (var i = 0; i < n; i++) {
      var allZero = true;
      for (var j = 0; j < n; j++) if (r.R[i][j].n !== 0n) { allZero = false; break; }
      if (allZero && r.R[i][n].n !== 0n) return { ok: false, error: "inconsistent", rank: r.rank };
    }
    if (piv.indexOf(n) >= 0 || piv.length < n) return { ok: false, error: "singular", rank: r.rank };
    var x = new Array(n);
    for (var k = 0; k < n; k++) x[k] = r.R[k][n];
    return { ok: true, x: x, rank: r.rank, exact: true };
  }
  function nullspace(A) {
    var m = A.length, n = m ? A[0].length : 0, r = rref(A), piv = r.pivots;
    var free = []; for (var j = 0; j < n; j++) if (piv.indexOf(j) < 0) free.push(j);
    return free.map(function (f) {
      var v = new Array(n); for (var i = 0; i < n; i++) v[i] = frac(0, 1); v[f] = frac(1, 1);
      for (var k = 0; k < piv.length; k++) v[piv[k]] = neg(r.R[k][f]);
      return v;
    });
  }

  U.SynthExact = {
    frac: frac, parse: parse, add: add, sub: sub, mul: mul, div: div, neg: neg,
    isZero: isZero, eq: eq, toNumber: toNumber, toString: toString,
    rref: rref, rank: rank, det: det, solve: solve, nullspace: nullspace,
    version: "u3ve.exact/1.0"
  };
})(typeof window !== "undefined" ? window : globalThis);
