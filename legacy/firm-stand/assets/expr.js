/* Safe mathematical expression engine.
   Compiles a restricted expression into a JS closure. No eval, no property access. */
(function (global) {
  "use strict";

  var CONSTS = { pi: Math.PI, e: Math.E, tau: Math.PI * 2 };
  var FUNCS = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    exp: Math.exp, ln: Math.log, log: Math.log, log10: Math.log10, log2: Math.log2,
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs,
    floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
    min: function () { return Math.min.apply(null, arguments); },
    max: function () { return Math.max.apply(null, arguments); },
    pow: Math.pow, mod: function (a, b) { return ((a % b) + b) % b; },
    clamp: function (x, a, b) { return Math.min(Math.max(x, a), b); }
  };

  function tokenize(src) {
    var tokens = [], i = 0, n = src.length;
    while (i < n) {
      var c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        var j = i, seenDot = false;
        while (j < n && /[0-9.]/.test(src[j])) { if (src[j] === ".") { if (seenDot) break; seenDot = true; } j++; }
        if (j < n && (src[j] === "e" || src[j] === "E")) {
          var k = j + 1;
          if (k < n && (src[k] === "+" || src[k] === "-")) k++;
          if (k < n && /[0-9]/.test(src[k])) { while (k < n && /[0-9]/.test(src[k])) k++; j = k; }
        }
        var num = parseFloat(src.slice(i, j));
        if (!isFinite(num)) throw new Error("Bad number at " + i + ": " + src.slice(i, j));
        tokens.push({ t: "num", v: num });
        i = j; continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        var m = i;
        while (m < n && /[A-Za-z0-9_]/.test(src[m])) m++;
        tokens.push({ t: "id", v: src.slice(i, m) });
        i = m; continue;
      }
      if ("+-*/^%(),".indexOf(c) >= 0) { tokens.push({ t: "op", v: c }); i++; continue; }
      throw new Error("Unexpected character '" + c + "' at " + i);
    }
    tokens.push({ t: "eof", v: null });
    return tokens;
  }

  function Parser(tokens) { this.toks = tokens; this.pos = 0; }
  Parser.prototype.peek = function () { return this.toks[this.pos]; };
  Parser.prototype.next = function () { return this.toks[this.pos++]; };
  Parser.prototype.expect = function (v) {
    var t = this.next();
    if (t.v !== v) throw new Error("Expected '" + v + "' but got '" + t.v + "'");
    return t;
  };
  Parser.prototype.parse = function () {
    var node = this.expr();
    if (this.peek().t !== "eof") throw new Error("Unexpected token '" + this.peek().v + "'");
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
    if (this.peek().t === "op" && (this.peek().v === "-" || this.peek().v === "+")) {
      var op = this.next().v;
      return { t: "un", op: op, a: this.unary() };
    }
    return this.power();
  };
  Parser.prototype.power = function () {
    var base = this.primary();
    if (this.peek().t === "op" && this.peek().v === "^") {
      this.next();
      return { t: "bin", op: "^", a: base, b: this.unary() };
    }
    return base;
  };
  Parser.prototype.primary = function () {
    var t = this.next();
    if (t.t === "num") return { t: "num", v: t.v };
    if (t.t === "id") {
      if (this.peek().t === "op" && this.peek().v === "(") {
        this.next();
        var args = [];
        if (!(this.peek().t === "op" && this.peek().v === ")")) {
          args.push(this.expr());
          while (this.peek().t === "op" && this.peek().v === ",") { this.next(); args.push(this.expr()); }
        }
        this.expect(")");
        return { t: "call", name: t.v, args: args };
      }
      return { t: "var", name: t.v };
    }
    if (t.t === "op" && t.v === "(") {
      var inner = this.expr();
      this.expect(")");
      return inner;
    }
    throw new Error("Unexpected token '" + (t.v == null ? t.t : t.v) + "'");
  };

  function evaluate(node, scope) {
    switch (node.t) {
      case "num": return node.v;
      case "var":
        if (Object.prototype.hasOwnProperty.call(scope, node.name)) return scope[node.name];
        if (Object.prototype.hasOwnProperty.call(CONSTS, node.name)) return CONSTS[node.name];
        throw new Error("Unknown variable '" + node.name + "'");
      case "un": {
        var v = evaluate(node.a, scope);
        return node.op === "-" ? -v : v;
      }
      case "bin": {
        var a = evaluate(node.a, scope), b = evaluate(node.b, scope);
        switch (node.op) {
          case "+": return a + b;
          case "-": return a - b;
          case "*": return a * b;
          case "/": return a / b;
          case "%": return ((a % b) + b) % b;
          case "^": return Math.pow(a, b);
        }
        break;
      }
      case "call": {
        var fn = FUNCS[node.name];
        if (!fn) throw new Error("Unknown function '" + node.name + "'");
        var args = node.args.map(function (x) { return evaluate(x, scope); });
        return fn.apply(null, args);
      }
    }
    throw new Error("Cannot evaluate node");
  }

  var cache = new Map();
  function compile(src) {
    if (cache.has(src)) return cache.get(src);
    var ast = new Parser(tokenize(String(src))).parse();
    var fn = function (scope) { return evaluate(ast, scope || {}); };
    cache.set(src, fn);
    return fn;
  }

  global.Expr = { compile: compile, evaluate: evaluate };
})(window);
