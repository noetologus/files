/* U3VE Nexus unit algebra.
   A small quantity calculus layer: parse unit strings, convert values, infer
   dimensions of expressions, and reject equations whose sides disagree.
   No eval, no external units database, no network. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var DIM_KEYS = ["M", "L", "T", "I", "Th", "N", "J", "Cur"];
  var UNITS = Object.create(null), CACHE = Object.create(null);

  function dim(o) {
    var d = {};
    DIM_KEYS.forEach(function (k) { d[k] = (o && o[k]) || 0; });
    return d;
  }
  function addDim(a, b, sign) {
    var d = {};
    DIM_KEYS.forEach(function (k) { d[k] = (a[k] || 0) + sign * (b[k] || 0); });
    return d;
  }
  function scaleDim(a, n) {
    var d = {};
    DIM_KEYS.forEach(function (k) { d[k] = (a[k] || 0) * n; });
    return d;
  }
  function sameDim(a, b) {
    if (!a || !b) return false;
    return DIM_KEYS.every(function (k) { return Math.abs((a[k] || 0) - (b[k] || 0)) < 1e-9; });
  }
  function dimText(d) {
    if (!d) return "?";
    var num = [], den = [];
    DIM_KEYS.forEach(function (k) {
      var e = d[k] || 0;
      if (Math.abs(e) < 1e-9) return;
      (e > 0 ? num : den).push(k + (Math.abs(e) === 1 ? "" : "^" + Math.abs(e)));
    });
    if (!num.length && !den.length) return "1";
    return (num.join("·") || "1") + (den.length ? "/" + den.join("·") : "");
  }
  function def(id, dims, factor, offset, aliases) {
    var unit = { id: id, symbol: id, dim: dim(dims), factor: factor == null ? 1 : factor, offset: offset || 0 };
    UNITS[id] = unit;
    (aliases || []).forEach(function (a) { UNITS[a] = unit; });
    return unit;
  }

  var D = {
    one: dim({}), m: dim({ L: 1 }), kg: dim({ M: 1 }), s: dim({ T: 1 }),
    A: dim({ I: 1 }), K: dim({ Th: 1 }), mol: dim({ N: 1 }), cd: dim({ J: 1 }),
    cur: dim({ Cur: 1 })
  };
  def("1", {}, 1, 0, ["", "each", "pu", "p.u.", "%"]);
  // The percent alias is special: it is a dimensionless unit with factor 0.01.
  UNITS["%"] = { id: "%", symbol: "%", dim: dim({}), factor: 0.01, offset: 0 };
  def("s", D.s, 1, 0, ["sec", "second", "seconds"]);
  def("min", D.s, 60, 0, ["minute", "minutes"]);
  def("h", D.s, 3600, 0, ["hr", "hour", "hours", "ч", "час", "часов"]);
  def("yr", D.s, 31557600, 0, ["year", "years", "a", "год", "года", "лет"]);
  def("day", D.s, 86400, 0, ["d", "days", "сут", "суток"]);
  def("m", D.m, 1, 0, ["meter", "metre", "meters", "м"]);
  def("km", D.m, 1000, 0, ["kilometer", "kilometre", "км"]);
  def("cm", D.m, 0.01, 0, []);
  def("mm", D.m, 0.001, 0, []);
  def("kg", D.kg, 1, 0, ["kilogram", "kilograms", "кг"]);
  def("g", D.kg, 0.001, 0, ["gram", "grams", "г"]);
  def("t", D.kg, 1000, 0, ["tonne", "tonnes"]);
  def("A", D.A, 1, 0, ["amp", "ampere", "amperes"]);
  def("K", D.K, 1, 0, ["kelvin"]);
  def("mol", D.mol, 1, 0, ["mole", "moles"]);
  def("cd", D.cd, 1, 0, ["candela"]);
  def("rad", dim({}), 1, 0, ["radian", "radians"]);
  def("Hz", dim({ T: -1 }), 1, 0, ["hz", "hertz"]);
  def("N", dim({ M: 1, L: 1, T: -2 }), 1, 0, ["newton", "newtons"]);
  def("W", dim({ M: 1, L: 2, T: -3 }), 1, 0, ["watt", "watts", "Вт"]);
  def("kW", dim({ M: 1, L: 2, T: -3 }), 1e3, 0, ["кВт"]);
  def("MW", dim({ M: 1, L: 2, T: -3 }), 1e6, 0, ["МВт"]);
  def("GW", dim({ M: 1, L: 2, T: -3 }), 1e9, 0, ["ГВт"]);
  def("TW", dim({ M: 1, L: 2, T: -3 }), 1e12, 0, ["ТВт"]);
  def("Wh", dim({ M: 1, L: 2, T: -2 }), 3600, 0, ["Вт·ч", "Вт*ч"]);
  def("kWh", dim({ M: 1, L: 2, T: -2 }), 3.6e6, 0, ["кВт·ч", "кВт*ч"]);
  def("MWh", dim({ M: 1, L: 2, T: -2 }), 3.6e9, 0, ["МВт·ч", "МВт*ч"]);
  def("GWh", dim({ M: 1, L: 2, T: -2 }), 3.6e12, 0, ["ГВт·ч", "ГВт*ч"]);
  def("TWh", dim({ M: 1, L: 2, T: -2 }), 3.6e15, 0, ["ТВт·ч", "ТВт*ч"]);
  /* Energy in joules, with the atlas' own Cyrillic spelling: NL publishes ТДж. */
  def("J", dim({ M: 1, L: 2, T: -2 }), 1, 0, ["joule", "joules", "Дж"]);
  def("TJ", dim({ M: 1, L: 2, T: -2 }), 1e12, 0, ["ТДж"]);
  def("V", dim({ M: 1, L: 2, T: -3, I: -1 }), 1, 0, ["volt", "volts"]);
  def("kV", dim({ M: 1, L: 2, T: -3, I: -1 }), 1000, 0, ["kilovolt", "kilovolts"]);
  def("ohm", dim({ M: 1, L: 2, T: -3, I: -2 }), 1, 0, ["Ω", "ohms"]);
  def("F", dim({ M: -1, L: -2, T: 4, I: 2 }), 1, 0, ["farad", "farads"]);
  def("C", dim({ I: 1, T: 1 }), 1, 0, ["coulomb", "coulombs"]);
  def("Pa", dim({ M: 1, L: -1, T: -2 }), 1, 0, ["pascal", "pascals"]);
  def("bar", dim({ M: 1, L: -1, T: -2 }), 1e5, 0, []);
  def("m2", dim({ L: 2 }), 1, 0, ["m^2"]);
  def("m3", dim({ L: 3 }), 1, 0, ["m^3"]);
  def("m/s", dim({ L: 1, T: -1 }), 1, 0, ["mps"]);
  def("kg/s", dim({ M: 1, T: -1 }), 1, 0, []);
  def("J/kg", dim({ L: 2, T: -2 }), 1, 0, []);
  def("J/(kg*K)", dim({ L: 2, T: -2, Th: -1 }), 1, 0, ["J/kg/K"]);
  def("W/m2", dim({ M: 1, T: -3 }), 1, 0, []);
  def("W/(m2*K)", dim({ M: 1, T: -3, Th: -1 }), 1, 0, ["W/m2/K"]);
  def("EUR", D.cur, 1, 0, ["€", "euro", "euros"]);
  def("USD", D.cur, 1, 0, ["$", "dollar", "dollars"]);
  def("EUR/MWh", dim({ Cur: 1, M: -1, L: -2, T: 2 }), 1, 0, ["€/MWh", "€/МВт·ч", "€/МВт*ч"]);
  def("EUR/tCO2", dim({ Cur: 1, M: -1 }), 1, 0, ["€/tCO2", "€/т CO₂", "€/т CO2"]);
  def("kgCO2", D.kg, 1, 0, ["kgCO2e"]);
  def("tCO2", D.kg, 1000, 0, ["tCO2e"]);
  def("kgCO2/MWh", dim({ M: 1, L: -2, T: 2 }), 1, 0, []);
  def("tCO2/MWh", dim({ L: -2, T: 2 }), 1, 0, []);
  def("degC", D.K, 1, 273.15, ["°C", "celsius"]);
  def("degF", D.K, 5 / 9, 255.3722222222, ["°F", "fahrenheit"]);

  /* ---- exact atlas labels (verified against NL payload series units) ----
     Each string below is a unit label that actually appears in the atlas data,
     with the row count from /root/projects/france/data/raw/nl-live.html →
     DATA.series (2045 rows). A multi-word label cannot be composed by the token
     grammar ("доля суток", "% от выбросов 1990"), so it is registered as a whole
     string instead of teaching the parser to read prose: an unmapped label stays
     an unknown unit rather than a silently invented dimension. */
  function label(name, d, factor, note) {
    var u = { id: name, symbol: name, dim: dim(d), factor: factor, offset: 0 };
    UNITS[name] = u;
    u.note = note;
    return u;
  }
  /* о.е. = относительные единицы, the Russian "p.u.": dimensionless, 182 rows. */
  label("о.е.", {}, 1, "per unit");
  /* counts and fractions: dimensionless, only the magnitude differs. */
  label("тыс.", {}, 1e3, "thousand items");
  label("тыс. систем", {}, 1e3, "thousand systems");
  label("событий", {}, 1, "event count");
  label("доля суток", {}, 1, "fraction of a day");
  /* r is the correlation coefficient on the wx_*_CORR rows: a bare number. */
  label("r", {}, 1, "correlation coefficient");
  /* indexed percent: 1990 = 100, still dimensionless. */
  label("% от выбросов 1990", {}, 0.01, "indexed percent");
  /* degree-days and градусо-дни: temperature difference × time (Th·T).
     degC carries an offset, and an offset does not survive a product: what is
     summed here is ΔT, so the unit is registered as a plain Th·T dimension. */
  label("°C·сут", { Th: 1, T: 1 }, 86400, "kelvin-day");
  label("градусо-дни", { Th: 1, T: 1 }, 86400, "kelvin-day");
  /* кг н.э. = kg of oil equivalent: an energy amount expressed as a mass.
     Taking the mass dimension is the honest reading — it is NOT joules, so an
     equation that mixes it with J is a real mismatch the atlas must see. */
  label("кг н.э.", { M: 1 }, 1, "kg oil equivalent (mass)");
  label("млрд м³/год", { L: 3, T: -1 }, 1e9 / 31557600, "billion cubic metres per year");
  label("млрд € / год", { Cur: 1, T: -1 }, 1e9 / 31557600, "billion euro per year");
  label("€/кВт·ч", { Cur: 1, M: -1, L: -2, T: 2 }, 1 / 3.6e6, "euro per kWh");
  label("€/м³", { Cur: 1, L: -3 }, 1, "euro per cubic metre");
  /* "ГВт электролиза" is a capacity label with its qualifier inside the string. */
  label("ГВт электролиза", { M: 1, L: 2, T: -3 }, 1e9, "GW of electrolysers");

  /* Cyrillic unit symbols are the atlas' own notation (NL publishes ГВт·ч, ТВт·ч,
     часов/год; the France datasets carry МВт, МВт·ч). They are tokens, not text: a
     parse failure here silently removes the row from every dimensional veto, so the
     alphabet is admitted and the atoms below decide whether the name is known. */
  var ID_CHAR = /[A-Za-z0-9_µ°€$А-Яа-яЁё]/;
  /* '·' and '×' are multiplication in both atlases' typography. */
  function canon(src) {
    return String(src == null ? "" : src)
      .replace(/[·×∙]/g, "*").replace(/²/g, "^2").replace(/³/g, "^3")
      .replace(/₀/g, "0").replace(/₂/g, "2").trim();
  }
  function tokenize(src) {
    var t = [], i = 0, s = canon(src);
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        var j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        t.push({ t: "num", v: parseFloat(s.slice(i, j)), pos: i });
        i = j; continue;
      }
      if (ID_CHAR.test(c)) {
        var k = i;
        while (k < s.length && ID_CHAR.test(s[k])) k++;
        t.push({ t: "id", v: s.slice(i, k), pos: i });
        i = k; continue;
      }
      if ("*/^()".indexOf(c) >= 0) { t.push({ t: "op", v: c, pos: i }); i++; continue; }
      throw new Error("Unexpected character '" + c + "' in unit at " + i);
    }
    t.push({ t: "eof", v: null, pos: s.length });
    return t;
  }
  function Parser(tokens, src) { this.toks = tokens; this.pos = 0; this.src = src; }
  Parser.prototype.peek = function () { return this.toks[this.pos]; };
  Parser.prototype.next = function () { return this.toks[this.pos++]; };
  Parser.prototype.isOp = function (v) { return this.peek().t === "op" && this.peek().v === v; };
  Parser.prototype.expect = function (v) {
    var t = this.next();
    if (t.v !== v) throw new Error("Expected '" + v + "' in unit at " + t.pos);
    return t;
  };
  Parser.prototype.parse = function () {
    var u = this.product();
    if (this.peek().t !== "eof") throw new Error("Unexpected unit token at " + this.peek().pos);
    return u;
  };
  Parser.prototype.product = function () {
    var u = this.power();
    for (;;) {
      var t = this.peek();
      var isMul = t.t === "op" && t.v === "*";
      /* juxtaposition is multiplication: 'млрд €', 'т CO2', 'ГВт электролиза' are
         written without an operator by both atlases. Only a token that can START a
         primary continues the product, so a stray '·'-style error still throws. */
      var juxtaposes = t.t === "id" || (t.t === "op" && t.v === "(");
      if (!isMul && t.v !== "/" && !juxtaposes) break;
      var op = "/";
      if (isMul || juxtaposes) { op = "*"; if (isMul) this.next(); } else this.next();
      var r = this.power();
      u = {
        dim: op === "*" ? addDim(u.dim, r.dim, 1) : addDim(u.dim, r.dim, -1),
        factor: op === "*" ? u.factor * r.factor : u.factor / r.factor,
        offset: 0
      };
    }
    return u;
  };
  Parser.prototype.power = function () {
    var u = this.primary();
    if (this.isOp("^")) {
      this.next();
      var n = this.next();
      if (n.t !== "num") throw new Error("Unit exponent must be a number");
      return { dim: scaleDim(u.dim, n.v), factor: Math.pow(u.factor, n.v), offset: 0 };
    }
    return u;
  };
  Parser.prototype.primary = function () {
    var t = this.next();
    if (t.t === "num") return { dim: dim({}), factor: t.v, offset: 0 };
    if (t.t === "id") {
      var u = UNITS[t.v];
      if (!u) throw new Error("Unknown unit '" + t.v + "'");
      return { dim: u.dim, factor: u.factor, offset: u.offset };
    }
    if (t.t === "op" && t.v === "(") {
      var inner = this.product();
      this.expect(")");
      return inner;
    }
    throw new Error("Unexpected unit token at " + t.pos);
  };

  function parse(src) {
    var key = String(src == null ? "" : src).trim();
    if (CACHE[key]) return CACHE[key];
    var out;
    if (UNITS[key]) {
      out = { ok: true, unit: { id: key, symbol: key, dim: UNITS[key].dim, factor: UNITS[key].factor, offset: UNITS[key].offset }, error: null };
    } else {
      try {
        var u = new Parser(tokenize(key), key).parse();
        out = { ok: true, unit: { id: key, symbol: key, dim: u.dim, factor: u.factor, offset: u.offset || 0 }, error: null };
      } catch (e) {
        out = { ok: false, unit: null, error: e.message };
      }
    }
    CACHE[key] = out;
    return out;
  }
  function compatible(a, b) {
    var x = parse(a), y = parse(b);
    return !!(x.ok && y.ok && sameDim(x.unit.dim, y.unit.dim));
  }
  function convert(value, from, to) {
    var a = parse(from), b = parse(to);
    if (!a.ok || !b.ok) return { ok: false, error: (a.error || b.error) };
    if (!sameDim(a.unit.dim, b.unit.dim)) return { ok: false, error: "incompatible units: " + from + " vs " + to };
    var si = value * a.unit.factor + a.unit.offset;
    return { ok: true, value: (si - b.unit.offset) / b.unit.factor };
  }
  function dimensionless(d) { return sameDim(d, dim({})); }
  function compatDim(a, b) {
    var ad = a && a.dim ? a.dim : a;
    var bd = b && b.dim ? b.dim : b;
    if (sameDim(ad, bd)) return true;
    // A numeric zero is a polymorphic zero: 0 MW, 0 K, 0 p.u. are all valid.
    if (a && a.zero && dimensionless(ad)) return true;
    if (b && b.zero && dimensionless(bd)) return true;
    return false;
  }
  function unitDim(unit) { var p = parse(unit); return p.ok ? p.unit.dim : null; }

  /* dimensionless-argument functions: sin/cos/... require a pure number */
  var PURE = ["sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "exp", "ln", "log", "log10", "log2", "fract", "sign", "floor", "ceil", "round"];
  /* functions whose arguments must all share one dimension */
  var SAME = ["abs", "min", "max", "clamp", "lerp", "step", "smoothstep"];

  function dimOfVar(node, ctx) {
    if (ctx.symbols && ctx.symbols[node.name]) {
      var u = ctx.symbols[node.name].unit;
      if (!u) return { ok: true, dim: dim({}), known: false };
      var p = parse(u);
      if (!p.ok) return { ok: false, reason: "unknown unit '" + u + "' for " + node.name };
      return { ok: true, dim: p.unit.dim, unit: u, factor: p.unit.factor };
    }
    if (ctx.consts && ctx.consts[node.name] != null) return { ok: true, dim: dim({}) };
    return { ok: false, reason: "unknown symbol '" + node.name + "'" };
  }

  /* one map for the product/quotient operators: sign is the dimension power */
  var PRODUCT_OPS = { "*": 1, "/": -1 };

  function dimOfBin(node, ctx) {
    var l = dimOf(node.a, ctx), r = dimOf(node.b, ctx);
    if (!l.ok) return l;
    if (!r.ok) return r;
    if (!l.dim || !r.dim) return { ok: true, dim: null, known: false };
    if (node.op === "+" || node.op === "-") return dimAddSub(node.op, l, r);
    if (PRODUCT_OPS[node.op]) return dimMulDiv(node.op, l, r);
    if (node.op === "^") return dimPow(l, r);
    if (node.op === "%") return dimModulo(l, r);
    return { ok: false, reason: "unsupported operator " + node.op };
  }

  function dimMulDiv(op, l, r) {
    var sign = PRODUCT_OPS[op];
    var unit = op === "*" ? (l.unit || r.unit) : l.unit;
    var factor;
    if (op === "*") factor = (isFinite(l.factor) ? l.factor : 1) * (isFinite(r.factor) ? r.factor : 1);
    else factor = isFinite(l.factor) && isFinite(r.factor) ? l.factor / r.factor : null;
    return { ok: true, dim: addDim(l.dim, r.dim, sign), unit: unit, factor: factor,
      scales: (l.scales || r.scales) ? (l.scales || []).concat(r.scales || []) : null };
  }
  function dimPow(l, r) {
    if (!r.constant || !dimensionless(r.dim)) return { ok: false, reason: "unit exponent must be a dimensionless constant" };
    return { ok: true, dim: scaleDim(l.dim, r.constant) };
  }
  function dimModulo(l, r) {
    if (!dimensionless(l.dim) || !dimensionless(r.dim)) return { ok: false, reason: "modulo requires dimensionless operands" };
    return { ok: true, dim: dim({}) };
  }

  /* MW + kW is dimensionally legal and numerically wrong: the same dimension in
     two scales adds raw numbers. Keep the conflict so the equation check can
     refuse instead of printing "units consistent". */
  function dimAddSub(op, l, r) {
    if (!compatDim(l, r)) return { ok: false, reason: "dimension mismatch: " + dimText(l.dim) + " " + op + " " + dimText(r.dim) };
    var carried = (l.scales || []).concat(r.scales || []);
    if (l.unit && r.unit && l.unit !== r.unit && isFinite(l.factor) && isFinite(r.factor) && Math.abs(l.factor - r.factor) > 1e-12 * Math.max(Math.abs(l.factor), Math.abs(r.factor))) {
      carried = carried.concat([{ left: l.unit, right: r.unit, factor: r.factor / l.factor }]);
    }
    return { ok: true, dim: l.dim, unit: l.unit || r.unit, factor: l.factor || r.factor, scales: carried.length ? carried : null };
  }

  function dimCallPure(name, args) {
    if (args.length && !dimensionless(args[0].dim) && name !== "floor" && name !== "ceil" && name !== "round" && name !== "sign") {
      return { ok: false, reason: name + " requires a dimensionless argument" };
    }
    return { ok: true, dim: dim({}) };
  }

  function dimCallSame(name, args) {
    var base = args[0];
    for (var b = 0; b < args.length; b++) { if (!args[b].zero) { base = args[b]; break; } }
    for (var i = 0; i < args.length; i++) {
      if (name === "lerp" && i === 2) { if (!dimensionless(args[i].dim)) return { ok: false, reason: "lerp t must be dimensionless" }; continue; }
      if (!compatDim(args[i], base)) return { ok: false, reason: name + " arguments must share a dimension" };
    }
    return { ok: true, dim: base.dim };
  }

  function dimCallIf(args) {
    if (args.length < 3) return { ok: false, reason: "if requires a condition and two branches" };
    if (!args[1].dim || !args[2].dim) return { ok: true, dim: null, known: false };
    if (!compatDim(args[1], args[2])) return { ok: false, reason: "if branches must share a dimension" };
    var branch = args[1].zero && !args[2].zero ? args[2] : args[1];
    return { ok: true, dim: branch.dim };
  }

  function dimCall(node, ctx) {
    var name = node.name;
    if (name === "interp") return { ok: true, dim: null, known: false };
    var args = node.args.map(function (x) { return dimOf(x, ctx); });
    var bad = args.filter(function (x) { return !x.ok; })[0];
    if (bad) return bad;
    if (PURE.indexOf(name) >= 0) return dimCallPure(name, args);
    if (name === "sqrt" || name === "cbrt") return { ok: true, dim: scaleDim(args[0].dim, name === "sqrt" ? 0.5 : 1 / 3) };
    if (name === "if" || name === "select") return dimCallIf(args);
    var unknownArg = args.filter(function (x) { return !x.dim; })[0];
    if (unknownArg) return { ok: true, dim: null, known: false };
    if (SAME.indexOf(name) >= 0) return dimCallSame(name, args);
    return dimCallNamed(name, args);
  }
  function dimCallNamed(name, args) {
    if (name === "atan2") {
      if (!sameDim(args[0].dim, args[1].dim)) return { ok: false, reason: "atan2 arguments must share a dimension" };
      return { ok: true, dim: dim({}) };
    }
    if (name === "pow") {
      if (!args[1].constant || !dimensionless(args[1].dim)) return { ok: false, reason: "pow exponent must be a dimensionless constant" };
      return { ok: true, dim: scaleDim(args[0].dim, args[1].constant) };
    }
    if (name === "hypot") {
      for (var j = 1; j < args.length; j++) if (!sameDim(args[j].dim, args[0].dim)) return { ok: false, reason: "hypot arguments must share a dimension" };
      return { ok: true, dim: args[0].dim };
    }
    return { ok: true, dim: null, known: false };
  }

  function dimOf(node, ctx) {
    ctx = ctx || {};
    if (!node) return { ok: false, reason: "empty expression" };
    if (node.t === "num") return { ok: true, dim: dim({}), constant: node.v, zero: node.v === 0 };
    if (node.t === "str") return { ok: false, reason: "string literal has no dimension" };
    if (node.t === "var") return dimOfVar(node, ctx);
    if (node.t === "un") {
      var a = dimOf(node.a, ctx);
      if (!a.ok) return a;
      return { ok: true, dim: a.dim, unit: a.unit, factor: a.factor, scales: a.scales };
    }
    if (node.t === "bin") return dimOfBin(node, ctx);
    if (node.t === "cmp" || node.t === "logic") return { ok: true, dim: dim({}) };
    if (node.t === "call") return dimCall(node, ctx);
    return { ok: false, reason: "unsupported AST node " + node.t };
  }

  function checkExpression(src, symbols) {
    if (!global.Expr) return { ok: false, reason: "Expr is not loaded" };
    var p = global.Expr.tryCompile(src);
    if (!p.ok) return { ok: false, reason: p.error };
    return dimOf(p.ast, { symbols: symbols || {} });
  }
  function checkEquation(lhs, rhs, symbols) {
    var l = checkExpression(lhs, symbols), r = checkExpression(rhs, symbols);
    if (!l.ok) return { ok: false, side: "lhs", reason: l.reason };
    if (!r.ok) return { ok: false, side: "rhs", reason: r.reason };
    if (!l.dim || !r.dim) return { ok: true, unknown: true, lhs: l, rhs: r };
    if (!compatDim(l, r)) return { ok: false, reason: "dimension mismatch: " + dimText(l.dim) + " ≠ " + dimText(r.dim), lhs: l, rhs: r };
    var le = global.Expr && global.Expr.tryCompile ? global.Expr.tryCompile(lhs) : null;
    var re = global.Expr && global.Expr.tryCompile ? global.Expr.tryCompile(rhs) : null;
    var simpleVariable = !!(le && le.ok && re && re.ok && le.ast && re.ast && le.ast.t === "var" && re.ast.t === "var");
    if (simpleVariable && l.unit && r.unit && l.unit !== r.unit && isFinite(l.factor) && isFinite(r.factor) &&
        Math.abs(l.factor - r.factor) > 1e-12 * Math.max(Math.abs(l.factor), Math.abs(r.factor))) {
      return { ok: false, code: "UNIT-SCALE-MISMATCH", lhs: l, rhs: r,
        reason: "Cannot equate [" + l.unit + "] and [" + r.unit + "] (apply " + fmtScale(r.factor / l.factor) + " factor to [" + r.unit + "] or normalize units)" };
    }
    var clash = (l.scales || [])[0] || (r.scales || [])[0];
    if (clash) {
      /* clash.factor converts the right operand's number into the left scale:
         a kW value times 1e-3 is the MW value. */
      return { ok: false, code: "UNIT-SCALE-MISMATCH", lhs: l, rhs: r,
        reason: "Cannot add [" + clash.left + "] and [" + clash.right + "] (apply " + fmtScale(clash.factor) + " factor to [" + clash.right + "] or normalize units)" };
    }
    return { ok: true, lhs: l, rhs: r };
  }
  function fmtScale(x) {
    var p = Math.round(Math.log10(x));
    return Math.abs(Math.pow(10, p) - x) < 1e-9 * x ? "1e" + p : String(Number(x.toPrecision(6)));
  }

  U.NexusUnits = {
    DIM_KEYS: DIM_KEYS, UNITS: UNITS, parse: parse, compatible: compatible, convert: convert,
    dim: dim, dimText: dimText, sameDim: sameDim, compatDim: compatDim, dimensionless: dimensionless,
    dimOf: dimOf, checkExpression: checkExpression, checkEquation: checkEquation,
    unitDim: unitDim
  };
})(window);
