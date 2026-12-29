/* U3VE expression engine.
   Lexer -> Parser -> AST -> validated closure. No eval, no Function, no property access.
   The AST is exported for the analysis / dependency / planner layers. */
(function (global) {
  "use strict";

  var CONSTS = { pi: Math.PI, e: Math.E, tau: Math.PI * 2, phi: (1 + Math.sqrt(5)) / 2 };

  /* Binded operators: sum(i, lo, hi, body) and prod(i, lo, hi, body).
     The first argument is a variable name that binds only inside the body.
     They exist because energy-system formulas are full of Σ over hours, nodes
     and generations; without them the atlas LaTeX stays display-only. */
  var BINDER = { sum: 1, prod: 1 };
  var MAX_RANGE = 100000;

  var FUNCS = {
    sum: function () { return NaN; }, prod: function () { return NaN; },
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    exp: Math.exp, ln: Math.log, log: Math.log, log10: Math.log10, log2: Math.log2,
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs,
    floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
    min: function () { return Math.min.apply(null, arguments); },
    max: function () { return Math.max.apply(null, arguments); },
    pow: Math.pow, mod: function (a, b) { return ((a % b) + b) % b; },
    clamp: function (x, a, b) { return Math.min(Math.max(x, a), b); },
    lerp: function (a, b, t) { return a + (b - a) * t; },
    smoothstep: function (a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a || 1))); return t * t * (3 - 2 * t); },
    step: function (edge, x) { return x < edge ? 0 : 1; },
    fract: function (x) { return x - Math.floor(x); },
    hypot: function () { var s = 0; for (var i = 0; i < arguments.length; i++) s += arguments[i] * arguments[i]; return Math.sqrt(s); },
    if: function (c, a, b) { return c ? a : b; },
    select: function (c, a, b) { return c ? a : b; }
  };
  var LAZY = { if: 1, select: 1 };

  function tokenize(src) {
    var tokens = [], i = 0, n = src.length;
    while (i < n) {
      var c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        var j = i, dot = false;
        while (j < n && /[0-9.]/.test(src[j])) { if (src[j] === ".") { if (dot) break; dot = true; } j++; }
        if (j < n && (src[j] === "e" || src[j] === "E")) {
          var k = j + 1;
          if (k < n && (src[k] === "+" || src[k] === "-")) k++;
          if (k < n && /[0-9]/.test(src[k])) { while (k < n && /[0-9]/.test(src[k])) k++; j = k; }
        }
        var num = parseFloat(src.slice(i, j));
        if (!isFinite(num)) throw new Error("Bad number at " + i + ": " + src.slice(i, j));
        tokens.push({ t: "num", v: num, pos: i });
        i = j; continue;
      }
      if (["\"","'"].includes(c)) {
        var quote = c, m = i + 1, out = "";
        while (m < n && src[m] !== quote) {
          if (src[m] === "\\" && m + 1 < n) { out += src[m + 1]; m += 2; }
          else out += src[m++];
        }
        if (m >= n) throw new Error("Unterminated string at " + i);
        tokens.push({ t: "str", v: out, pos: i });
        i = m + 1; continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        var m = i;
        while (m < n && /[A-Za-z0-9_]/.test(src[m])) m++;
        tokens.push({ t: "id", v: src.slice(i, m), pos: i });
        i = m; continue;
      }
      var two = src.slice(i, i + 2);
      if (["<=", ">=", "==", "!=", "&&", "||"].indexOf(two) >= 0) { tokens.push({ t: "op", v: two, pos: i }); i += 2; continue; }
      if ("+-*/^%(),<>!".indexOf(c) >= 0) { tokens.push({ t: "op", v: c, pos: i }); i++; continue; }
      throw new Error("Unexpected character '" + c + "' at " + i);
    }
    tokens.push({ t: "eof", v: null, pos: n });
    return tokens;
  }

  function Parser(tokens, src) { this.toks = tokens; this.pos = 0; this.src = src || ""; }
  Parser.prototype.peek = function () { return this.toks[this.pos]; };
  Parser.prototype.next = function () { return this.toks[this.pos++]; };
  Parser.prototype.isOp = function (v) { var t = this.peek(); return t.t === "op" && t.v === v; };
  Parser.prototype.expect = function (v) {
    var t = this.next();
    if (t.v !== v) throw new Error("Expected '" + v + "' but got '" + (t.v == null ? t.t : t.v) + "' at " + t.pos);
    return t;
  };
  Parser.prototype.parse = function () {
    var node = this.logicOr();
    if (this.peek().t !== "eof") throw new Error("Unexpected token '" + this.peek().v + "' at " + this.peek().pos);
    return node;
  };
  Parser.prototype.logicOr = function () {
    var node = this.logicAnd();
    while (this.isOp("||")) { this.next(); node = { t: "logic", op: "||", a: node, b: this.logicAnd() }; }
    return node;
  };
  Parser.prototype.logicAnd = function () {
    var node = this.compare();
    while (this.isOp("&&")) { this.next(); node = { t: "logic", op: "&&", a: node, b: this.compare() }; }
    return node;
  };
  Parser.prototype.compare = function () {
    var node = this.expr();
    var ops = ["<=", ">=", "==", "!=", "<", ">"];
    while (this.peek().t === "op" && ops.indexOf(this.peek().v) >= 0) {
      var op = this.next().v;
      node = { t: "cmp", op: op, a: node, b: this.expr() };
    }
    return node;
  };
  Parser.prototype.expr = function () {
    var node = this.term();
    while (this.peek().t === "op" && (this.peek().v === "+" || this.peek().v === "-")) {
      var op = this.next().v;
      node = { t: "bin", op: op, a: node, b: this.term() };
    }
    return node;
  };
  Parser.prototype.term = function () {
    var node = this.unary();
    while (this.peek().t === "op" && "*/%".indexOf(this.peek().v) >= 0) {
      var op = this.next().v;
      node = { t: "bin", op: op, a: node, b: this.unary() };
    }
    return node;
  };
  Parser.prototype.unary = function () {
    if (this.peek().t === "op" && (this.peek().v === "-" || this.peek().v === "+" || this.peek().v === "!")) {
      var op = this.next().v;
      return { t: "un", op: op, a: this.unary() };
    }
    return this.power();
  };
  Parser.prototype.power = function () {
    var base = this.primary();
    if (this.isOp("^")) { this.next(); return { t: "bin", op: "^", a: base, b: this.unary() }; }
    return base;
  };
  Parser.prototype.primary = function () {
    var t = this.next();
    if (t.t === "num") return { t: "num", v: t.v };
    if (t.t === "str") return { t: "str", v: t.v };
    if (t.t === "id") {
      if (this.isOp("(")) {
        this.next();
        var args = [];
        if (!this.isOp(")")) {
          args.push(this.logicOr());
          while (this.isOp(",")) { this.next(); args.push(this.logicOr()); }
        }
        this.expect(")");
        return { t: "call", name: t.v, args: args };
      }
      return { t: "var", name: t.v };
    }
    if (t.t === "op" && t.v === "(") {
      var inner = this.logicOr();
      this.expect(")");
      return inner;
    }
    throw new Error("Unexpected token '" + (t.v == null ? t.t : t.v) + "' at " + t.pos);
  };

  function truthy(v) { return v !== 0 && v !== false && v != null && !Number.isNaN(v); }


  /* Binder calls (sum/prod over an index, incl. the nested-series carry): lifted
     out of evaluate() so the switch stays a dispatch. */
  function evalBinder(node, scope) {
          var bounds = binderBounds(node, scope);
          if (!bounds) return NaN;
          var lo = bounds.lo, hi = bounds.hi, name = bounds.name, step = bounds.step, count = bounds.count;
          /* Series scope: a scope entry { __series: true, base, values, start } feeds every
             variable named  <base>_<index>  from the array at position k. This is how an
             atlas dataset (P_t over hours) plugs into an atlas formula (Σ_t P_t·dt). */
          var seriesKeys = binderSeriesKeys(scope, name);
          /* Вложенный сумматор по той же оси. Наружный цикл подменяет CV_c числом, и
             ряд теряется: внутренний Σ_c CV_c больше не видит ряда, попадает в ветку
             «тело не зависит от индекса» и возвращает CV_c · count — то есть наружное
             значение, умноженное на число слагаемых. На формуле σ*_g это даёт 0 вместо
             настоящего разброса: выражение остаётся конечным числом, и ошибка невидима.
             Поэтому ряд наружного цикла носится в scope.__seriesOf и восстанавливается,
             когда внутренний сумматор ссылается на то же имя по той же оси. */
          var inherited = scope.__seriesOf || null;
          var bodyVars = varsOf(node.args[3]);
          var lateKeys = binderLateKeys(inherited, name, seriesKeys, bodyVars);
          if (!seriesKeys.length && !lateKeys.length && bodyVars.indexOf(name) < 0) {
            var constVal = evaluate(node.args[3], scope);
            return node.name === "sum" ? constVal * count : Math.pow(constVal, count);
          }
          var pool = seriesKeys.concat(lateKeys);
          /* Записи рядов — из области idenичного имени, а не «что там лежит в scope»:
             на итерации наружного цикла CV_c уже ЧИСЛО, и принять его за запись ряда
             значит получить pos = NaN и сложить нули (проверено: ΣCV_c давало 0). */
          var src = binderSeriesSrc(scope, inherited, seriesKeys, lateKeys);
          var acc = node.name === "sum" ? 0 : 1;
          for (var k = lo; step > 0 ? k <= hi : k >= hi; k += step) {
            var inner = binderInnerScope(scope, inherited, name, k, pool, src);
            var val = evaluate(node.args[3], inner);
            if (node.name === "sum") acc += val; else acc *= val;
          }
          return acc;
          }

  /* Index variable + numeric limits of a binder (sum/prod): the shape is
     (i, lo, hi, body); a range past MAX_RANGE would freeze the page. */
  function binderBounds(node, scope) {
    var idx = node.args && node.args[0];
    if (!idx || idx.t !== "var") throw new Error("'" + node.name + "' needs an index variable as first argument");
    if (!node.args || node.args.length !== 4) throw new Error("'" + node.name + "' needs (i, lo, hi, body)");
    var lo = Math.round(evaluate(node.args[1], scope)), hi = Math.round(evaluate(node.args[2], scope));
    if (!isFinite(lo) || !isFinite(hi)) return null;
    var count = Math.abs(hi - lo) + 1;
    if (count > MAX_RANGE) throw new Error("'" + node.name + "' range too large: " + count);
    return { lo: lo, hi: hi, name: idx.name, step: lo <= hi ? 1 : -1, count: count };
  }
  /* Series keys visible to this binder: a scope entry { __series } feeds
     variables named <base>_<index> from the array at position k. */
  function binderSeriesKeys(scope, name) {
    var keys = [];
    for (var sk in scope) {
      var sv = scope[sk];
      if (sv && sv.__series && (sv.index == null || sv.index === name)) keys.push(sk);
    }
    return keys;
  }
  /* A nested binder over the same axis: the outer loop replaced the series with
     a number, so the series map is carried in scope.__seriesOf and restored. */
  function binderLateKeys(inherited, name, seriesKeys, bodyVars) {
    if (!inherited) return [];
    var late = [];
    for (var ik in inherited) {
      var ie = inherited[ik];
      if (ie && (ie.index == null || ie.index === name) && seriesKeys.indexOf(ik) < 0) late.push(ik);
    }
    return late.filter(function (kk) { return bodyVars.indexOf(kk) >= 0; });
  }
  function binderSeriesSrc(scope, inherited, seriesKeys, lateKeys) {
    var src = Object.create(null);
    seriesKeys.forEach(function (kk) { src[kk] = scope[kk]; });
    lateKeys.forEach(function (kk) { if (!src[kk] || !src[kk].__series) src[kk] = (inherited || {})[kk]; });
    return src;
  }
  /* Inner scope for one iteration: scalar copy, carried map (a COPY, so a nested
     loop cannot corrupt the outer map), the index and the series values. */
  function binderInnerScope(scope, inherited, name, k, pool, src) {
    var inner = Object.create(null);
    for (var key in scope) if (!scope[key] || !scope[key].__series) inner[key] = scope[key];
    var carry = Object.create(null);
    if (inherited) for (var iq in inherited) carry[iq] = inherited[iq];
    inner.__seriesOf = carry;
    inner[name] = k;
    for (var q = 0; q < pool.length; q++) {
      var entry = src[pool[q]];
      if (!entry) continue;
      var pos = k - (entry.start || 0);
      inner[pool[q]] = pos >= 0 && pos < entry.values.length ? entry.values[pos] : (entry.missing == null ? 0 : entry.missing);
      carry[pool[q]] = entry;
    }
    return inner;
  }

  function evaluate(node, scope) {
    switch (node.t) {
      case "num": return node.v;
      case "str": return node.v;
      case "var":
        if (Object.prototype.hasOwnProperty.call(scope, node.name)) return scope[node.name];
        if (Object.prototype.hasOwnProperty.call(CONSTS, node.name)) return CONSTS[node.name];
        throw new Error("Unknown variable '" + node.name + "'");
      case "un": {
        var v = evaluate(node.a, scope);
        if (node.op === "-") return -v;
        if (node.op === "!") return truthy(v) ? 0 : 1;
        return v;
      }
      case "bin": {
        var a = evaluate(node.a, scope), b = evaluate(node.b, scope);
        switch (node.op) {
          case "+": return a + b; case "-": return a - b; case "*": return a * b;
          case "/": return a / b; case "%": return ((a % b) + b) % b; case "^": return Math.pow(a, b);
        }
        break;
      }
      case "cmp": {
        var x = evaluate(node.a, scope), y = evaluate(node.b, scope);
        switch (node.op) {
          case "<": return x < y ? 1 : 0; case "<=": return x <= y ? 1 : 0;
          case ">": return x > y ? 1 : 0; case ">=": return x >= y ? 1 : 0;
          case "==": return x === y ? 1 : 0; case "!=": return x !== y ? 1 : 0;
        }
        break;
      }
      case "logic": {
        var l = evaluate(node.a, scope), r = evaluate(node.b, scope);
        return node.op === "&&" ? (truthy(l) && truthy(r) ? 1 : 0) : (truthy(l) || truthy(r) ? 1 : 0);
      }
      case "call": {
        if (BINDER[node.name]) return evalBinder(node, scope);
        var fn = FUNCS[node.name];
        if (!fn) throw new Error("Unknown function '" + node.name + "'");
        if (LAZY[node.name]) {
          var c = evaluate(node.args[0], scope);
          return truthy(c) ? evaluate(node.args[1], scope) : evaluate(node.args[2], scope);
        }
        var args = [];
        for (var i = 0; i < node.args.length; i++) args.push(evaluate(node.args[i], scope));
        return fn.apply(null, args);
      }
    }
    throw new Error("Cannot evaluate node type " + node.t);
  }

  function walk(node, fn) {
    if (!node || typeof node !== "object") return;
    fn(node);
    if (node.a) walk(node.a, fn);
    if (node.b) walk(node.b, fn);
    if (node.args) node.args.forEach(function (x) { walk(x, fn); });
  }

  var cache = new Map();
  /* v32.6 §2.1: an engineer writes `... + 12 * sin(0.35 * x) * cos(0.35 * y) [MW]`.
     The bracketed unit is notation, not syntax; drop a bracket annotation that
     carries a letter (MW, degC, EUR/h, tCO2/h) before tokenizing. A bracket
     with only numbers (`a[1]`) is left alone, so a real syntax error stays one. */
  var UNIT_BRACKET = /\s*\[([^\]\d\s]*[A-Za-z\u00b0\u20ac$%][^\]]*)\]/g;
  function stripUnitAnnotations(src) { return String(src).replace(UNIT_BRACKET, ""); }
  function parse(src) {
    if (!src || !String(src).trim()) throw new Error("Empty expression");
    var clean = stripUnitAnnotations(src);
    return new Parser(tokenize(clean), clean).parse();
  }
  function compile(src) {
    if (cache.has(src)) return cache.get(src);
    var ast = parse(src);
    var fn = function (scope) { return evaluate(ast, scope || {}); };
    fn.ast = ast;
    cache.set(src, fn);
    return fn;
  }
  function varsOf(ast) {
    var set = Object.create(null);
    (function visit(node) {
      if (!node || typeof node !== "object") return;
      if (node.t === "call" && BINDER[node.name] && node.args && node.args.length === 4) {
        var idx = node.args[0];
        visit(node.args[1]); visit(node.args[2]);
        var bound = idx && idx.t === "var" ? idx.name : null;
        var inner = Object.create(null);
        (function deep(n) {
          if (!n || typeof n !== "object") return;
          if (n.t === "var") inner[n.name] = 1;
          if (n.a) deep(n.a);
          if (n.b) deep(n.b);
          if (n.args) n.args.forEach(deep);
        })(node.args[3]);
        Object.keys(inner).forEach(function (v) { if (v !== bound) set[v] = 1; });
        return;
      }
      if (node.t === "var") set[node.name] = 1;
      if (node.a) visit(node.a);
      if (node.b) visit(node.b);
      if (node.args) node.args.forEach(visit);
    })(ast);
    return Object.keys(set);
  }
  function funcsOf(ast) {
    var set = Object.create(null);
    walk(ast, function (n) { if (n.t === "call") set[n.name] = (set[n.name] || 0) + 1; });
    return Object.keys(set);
  }
  function tryCompile(src) {
    try { var fn = compile(src); return { ok: true, fn: fn, ast: fn.ast, error: null }; }
    catch (e) { return { ok: false, fn: null, ast: null, error: e.message }; }
  }
  function isKnownFunction(name) { return !!FUNCS[name]; }

  global.Expr = {
    compile: compile, tryCompile: tryCompile, parse: parse, evaluate: evaluate,
    stripUnitAnnotations: stripUnitAnnotations,
    varsOf: varsOf, funcsOf: funcsOf, isKnownFunction: isKnownFunction,
    CONSTS: CONSTS, FUNCS: FUNCS
  };
})(typeof window !== "undefined" ? window : globalThis);
