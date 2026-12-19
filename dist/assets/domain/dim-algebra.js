/* Dimensional algebra (TZ v21 §5.4.3). Dimensions are rational exponents of
   eight bases: M, L, T, I, TH, N, J, CUR. Units are parsed locally, never
   fetched. Dimensionless is the empty vector, not null. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var BASES = ["M", "L", "T", "I", "TH", "N", "J", "CUR"];
  var ZERO = { M: 0, L: 0, T: 0, I: 0, TH: 0, N: 0, J: 0, CUR: 0 };

  function dim(vec) {
    var o = {};
    BASES.forEach(function (k) { o[k] = Number(vec && vec[k] || 0); });
    return {
      M: o.M, L: o.L, T: o.T, I: o.I, TH: o.TH, N: o.N, J: o.J, CUR: o.CUR,
      mul: function (b) { var r = {}; BASES.forEach(function (k) { r[k] = o[k] + b[k]; }); return dim(r); },
      div: function (b) { var r = {}; BASES.forEach(function (k) { r[k] = o[k] - b[k]; }); return dim(r); },
      pow: function (n) { var r = {}; BASES.forEach(function (k) { r[k] = o[k] * Number(n); }); return dim(r); },
      same: function (b) { return BASES.every(function (k) { return Math.abs(o[k] - b[k]) < 1e-9; }); },
      dimensionless: function () { return BASES.every(function (k) { return Math.abs(o[k]) < 1e-9; }); },
      format: function () { return formatDim(o); },
      vector: function () { return BASES.map(function (k) { return o[k]; }); }
    };
  }

  function formatDim(o) {
    var num = [], den = [];
    BASES.forEach(function (k) {
      var e = o[k];
      if (Math.abs(e) < 1e-9) return;
      var s = k + (Math.abs(e - 1) > 1e-9 ? "^" + (e > 0 ? e : -e) : "");
      (e > 0 ? num : den).push(s);
    });
    if (!num.length && !den.length) return "1";
    return (num.join("·") || "1") + (den.length ? "/" + den.join("·") : "");
  }

  var ALIASES = {
    "": "1", "1": "1", "-": "1", "%": "1", "‰": "1", "ppm": "1", "pct": "1",
    "m": "L", "km": "L", "cm": "L", "mm": "L", "nm": "L", "mile": "L", "mi": "L", "ft": "L",
    "s": "T", "sec": "T", "min": "T", "h": "T", "hr": "T", "hour": "T", "day": "T", "week": "T", "month": "T", "year": "T", "yr": "T",
    "kg": "M", "g": "M", "mg": "M", "t": "M", "tonne": "M", "ton": "M",
    "A": "I", "amp": "I",
    "K": "TH", "°C": "TH", "C": "TH", "kelvin": "TH",
    "mol": "N", "person": "N", "people": "N", "employee": "N", "unit": "N", "item": "N", "vehicle": "N",
    "cd": "J", "lm": "J", "lx": "J",
    "RUB": "CUR", "USD": "CUR", "EUR": "CUR", "CNY": "CUR", "GBP": "CUR", "руб": "CUR", "$": "CUR", "€": "CUR",
    "W": "M·L^2/T^3", "kW": "M·L^2/T^3", "MW": "M·L^2/T^3", "GW": "M·L^2/T^3",
    "Wh": "M·L^2/T^2", "kWh": "M·L^2/T^2", "MWh": "M·L^2/T^2", "GWh": "M·L^2/T^2", "TWh": "M·L^2/T^2",
    "J": "M·L^2/T^2", "kJ": "M·L^2/T^2", "MJ": "M·L^2/T^2", "GJ": "M·L^2/T^2",
    "N": "M·L/T^2", "Pa": "M/(L·T^2)", "bar": "M/(L·T^2)",
    "V": "M·L^2/(T^3·I)", "ohm": "M·L^2/(T^3·I^2)", "Ω": "M·L^2/(T^3·I^2)",
    "Hz": "1/T", "rpm": "1/T",
    "m2": "L^2", "m3": "L^3", "m²": "L^2", "m³": "L^3",
    "tCO2": "M", "tCO₂": "M", "kgCO2": "M",
    "unit/year": "1/T", "unit/yr": "1/T", "unit/month": "1/T",
    "person/year": "N/T", "person/yr": "N/T",
    "EUR/MWh": "CUR/(M·L^2/T^2)", "USD/MWh": "CUR/(M·L^2/T^2)", "RUB/MWh": "CUR/(M·L^2/T^2)",
    "EUR/kWh": "CUR/(M·L^2/T^2)", "EUR/t": "CUR/M", "EUR/unit": "CUR/N",
    "RUB/unit": "CUR/N", "RUB/year": "CUR/T", "RUB/шт": "CUR/N", "руб/шт": "CUR/N",
    "шт/год": "1/T", "unit/year": "1/T", "руб/год": "CUR/T", "тыс руб/год": "CUR/T", "млн руб": "CUR"
  };

  function normalizeUnit(unit) {
    var s = String(unit == null ? "" : unit).trim();
    s = s.replace(/[−–—]/g, "-").replace(/·/g, "*").replace(/×/g, "*").replace(/÷/g, "/");
    s = s.replace(/\s+/g, "");
    s = s.replace(/²/g, "^2").replace(/³/g, "^3").replace(/⁰/g, "^0").replace(/¹/g, "^1");
    return s;
  }

  function parseSimple(token) {
    var t = normalizeUnit(token);
    if (!t) return null;
    if (BASES.indexOf(t) >= 0) { var bv = {}; bv[t] = 1; return dim(bv); }
    if (ALIASES[t] != null) return ALIASES[t] === "1" ? dim(ZERO) : parse(ALIASES[t]);
    var m = /^(.+?)\^(-?\d+(?:\.\d+)?)$/.exec(t);
    if (m) {
      var base = parseSimple(m[1]);
      return base ? base.pow(Number(m[2])) : null;
    }
    var trailing = /^([A-Za-z°Ωµμ]+)([23])$/.exec(t);
    if (trailing) {
      var b2 = parseSimple(trailing[1]);
      return b2 ? b2.pow(Number(trailing[2])) : null;
    }
    /* A small set of scale words is dimensionally transparent. */
    if (/^(тыс|млн|млрд|million|billion|thousand)$/i.test(t)) return dim(ZERO);
    return null;
  }

  function parseExpr(expr) {
    var s = normalizeUnit(expr);
    if (!s) return dim(ZERO);
    if (s === "1" || s === "-") return dim(ZERO);
    var parts = s.split("/");
    var result = dim(ZERO);
    for (var p = 0; p < parts.length; p++) {
      var factors = parts[p].split("*").filter(Boolean);
      for (var i = 0; i < factors.length; i++) {
        var f = factors[i], exp = 1;
        var em = /^(.+?)\^(-?\d+(?:\.\d+)?)$/.exec(f);
        if (em) { f = em[1]; exp = Number(em[2]); }
        var d = parseSimple(f);
        if (!d) return null;
        d = d.pow(exp);
        result = p === 0 ? result.mul(d) : result.div(d);
      }
    }
    return result;
  }

  function parse(unit) {
    if (unit && typeof unit === "object" && typeof unit.vector === "function") return unit;
    if (unit && typeof unit === "object" && BASES.some(function (k) { return k in unit; })) return dim(unit);
    return parseExpr(unit);
  }

  function checkHomogeneity(lhs, rhs) {
    var a = parse(lhs), b = parse(rhs);
    if (!a || !b) return { ok: false, code: "H-DIM-UNIT", lhs: String(lhs), rhs: String(rhs), message: "Unknown unit: " + (!a ? lhs : rhs) };
    if (!a.same(b)) return { ok: false, code: "H-DIM", lhs: a.format(), rhs: b.format(), message: "Terms have different dimensions: " + a.format() + " vs " + b.format() };
    return { ok: true, lhs: a.format(), rhs: b.format() };
  }

  var UNITS = {};
  Object.keys(ALIASES).forEach(function (k) { var d = parse(k); if (d) UNITS[k] = d; });

  function rank(matrix) {
    var m = matrix.map(function (r) { return r.slice(); });
    var rows = m.length, cols = rows ? m[0].length : 0, r = 0;
    for (var c = 0; c < cols && r < rows; c++) {
      var pivot = -1;
      for (var i = r; i < rows; i++) if (Math.abs(m[i][c]) > 1e-10) { pivot = i; break; }
      if (pivot < 0) continue;
      var tmp = m[r]; m[r] = m[pivot]; m[pivot] = tmp;
      var pv = m[r][c];
      for (var j = c; j < cols; j++) m[r][j] /= pv;
      for (var i2 = 0; i2 < rows; i2++) {
        if (i2 === r || Math.abs(m[i2][c]) < 1e-12) continue;
        var f = m[i2][c];
        for (var j2 = c; j2 < cols; j2++) m[i2][j2] -= f * m[r][j2];
      }
      r++;
    }
    return r;
  }

  function buckingham(quantities) {
    var rows = [], names = [];
    (quantities || []).forEach(function (q) {
      var d = parse(q && q.unit ? q.unit : q && q.dim ? q.dim : q);
      if (!d) return;
      names.push(q.name || ("q" + names.length));
      rows.push(d.vector());
    });
    var n = rows.length, r = rank(rows);
    var groups = n - r;
    var pi = [];
    for (var i = r; i < n; i++) pi.push(names[i] || ("q" + i));
    return { groups: groups, pi: pi, rank: r, quantities: n, note: "number of independent relations ≤ " + groups };
  }

  U.Dim = { BASES: BASES, ZERO: ZERO, dim: dim, parse: parse, normalizeUnit: normalizeUnit, checkHomogeneity: checkHomogeneity, UNITS: UNITS, rank: rank, buckingham: buckingham };
})(typeof window !== "undefined" ? window : globalThis);
