/* U3VE LaTeX canonicalizer (v14).
   Turns the LaTeX that actually lives in the atlas formula banks into canonical U3VE
   equations, plus an explicit record of what each equation still needs. This is a real
   parser (tokenizer + recursive-descent expression grammar), not a regex rewrite: the
   France corpus (2943 formulas, 7% pass rate of the old latexToText) proved that regex
   folding destroys structure — implicit products, nested \frac, index sets, cases, matrices.

   Contract
     U.IngestLatex.equations(tex) -> [{kind, op, lhs, rhs, status, vars, requirements,
                                       tex, diagnostics:[{code,message}]}, ...]
     U.IngestLatex.audit(items)   -> coverage metrics over a whole formula bank
     U.IngestLatex.toBankFragments(tex) -> fragments ready for u3ve.bank/1.0
     U.IngestLatex.matrix(tex)    -> numeric matrix structures extracted from LaTeX

   status is the honest verdict used by the product and by the atlas disposition gate:
     embedded             both sides compile and evaluate as pure scalars
     computable-with-data compiles, but contains sum()/prod() needing a bound count
     display-only         parsed, but a construct cannot enter the solver (matrix, ∫, ...)
     rejected             nothing usable came out

   Honesty rule: nothing is silently dropped. Every construct that cannot become a scalar
   expression produces a diagnostic code, and `tex` always survives for provenance. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var RANGE_RE = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s+in\s*\[\s*([-+0-9.]+)\s*[,;]\s*([-+0-9.]+)\s*\]\s*[A-Za-z%/°0-9^.-]*\s*$/;
  /* Captions in any source language are prose, not algebra. The words are data of the
     document corpus (FR/EN/RU sources all appear in the atlases), never UI text. */
  var CAPTION_RE = /(табл|table|рис|fig|см\.|see|Источник|source)/i;

  /* ------------------------------------------------------------- vocabulary */
  var GREEK = {
    alpha: "alpha", beta: "beta", gamma: "gamma", delta: "delta", Delta: "Delta",
    epsilon: "epsilon", varepsilon: "epsilon", zeta: "zeta", eta: "eta", theta: "theta",
    Theta: "Theta", iota: "iota", kappa: "kappa", lambda: "lambda", Lambda: "Lambda",
    mu: "mu", nu: "nu", xi: "xi", pi: "pi", Pi: "Pi", rho: "rho", sigma: "sigma",
    Sigma: "Sigma", tau: "tau", phi: "phi", varphi: "phi", Phi: "Phi", chi: "chi",
    psi: "psi", Psi: "Psi", omega: "omega", Omega: "Omega", Gamma: "Gamma", infty: "infty"
  };
  var FUNC = {
    sin: "sin", cos: "cos", tan: "tan", cot: "cot", sec: "sec", csc: "csc",
    arcsin: "asin", arccos: "acos", arctan: "atan", sinh: "sinh", cosh: "cosh",
    tanh: "tanh", exp: "exp", ln: "ln", log: "log", lg: "log10", abs: "abs",
    min: "min", max: "max", det: "det", trace: "trace"
  };
  var BIGOP = { sum: "sum", prod: "prod", int: "integral", iint: "integral", iiint: "integral", oint: "integral", lim: "limit" };
  var REL = {
    le: "<=", leq: "<=", ge: ">=", geq: ">=", ne: "!=", neq: "!=", ll: "<", gg: ">",
    approx: "=", simeq: "=", equiv: "=", cong: "=", coloneq: "=", Doteq: "="
  };
  var SKIP = {
    big: 1, Big: 1, bigg: 1, Bigg: 1, bigl: 1, bigm: 1, bigr: 1, left: 1, right: 1,
    middle: 1, displaystyle: 1, textstyle: 1, scriptstyle: 1, limits: 1, nolimits: 1,
    " ": 1, ",": 1, ";": 1, ":": 1, "!": 1, quad: 1, qquad: 1, cdots: 1, ldots: 1,
    dots: 1, ensuremath: 1, nowrap: 1, nonumber: 1, notag: 1, strut: 1, mathstrut: 1,
    "": 1, centering: 1
  };
  /* derivation arrows (⇒, →, ↔) and set-facts (∈, ⊂, ∪) are statement boundaries.
     Turning ⇒ into "=" would invent a semantics the source never claimed. */
  var ARROW = {
    Rightarrow: 1, rightarrow: 1, implies: 1, Longrightarrow: 1,longrightarrow: 1,
    Longleftrightarrow: 1, leftrightarrow: 1, Leftrightarrow: 1, mapsto: 1, sim: 1,
    "in": 1, notin: 1, mid: 1, colon: 1, subset: 1, subseteq: 1, supset: 1,
    cup: 1, cap: 1, bigcup: 1, setminus: 1, lvert: 1, rvert: 1, to: 1
  };
  var NAMEWRAP = { text: 1, textrm: 1, mathrm: 1, mathbf: 1, mathit: 1, mathsf: 1, mathtt: 1, operatorname: 1, mbox: 1, mathclap: 1, mathchoice: 1 };
  var SETWRAP = { mathcal: 1, mathbb: 1, mathfrak: 1 };
  var DECOR = { hat: "hat", widehat: "hat", bar: "bar", overline: "bar", underline: "under", vec: "vec", tilde: "tilde", utilde: "tilde", check: "check", acute: "acute", prime: "prime", widen: "wide", widetilde: "tilde", Overrightarrow: "arrow" };
  var ENV_MATRIX = { matrix: 1, pmatrix: 1, bmatrix: 1, vmatrix: 1, Vmatrix: 1, smallmatrix: 1, bordermatrix: 1 };
  var ENV_CASES = { cases: 1, dcases: 1, rcases: 1 };
  // \text{...} words that are prose, never variables
  var PROSE = {
    st: 1, when: 1, otherwise: 1, all: 1, and: 1, or: 1, where: 1, with: 1, given: 1,
    such: 1, that: 1, over: 1, the: 1, an: 1, of: 1, to: 1, is: 1, are: 1, for: 1,
    s: 1, if: 0, in: 0, else: 0, min: 0, max: 0, cost: 0, hours: 1, days: 1, years: 1
  };

  /* ------------------------------------------------------------------ lexer */
  function tokenize(src) {
    var out = [], i = 0, n = src.length;
    while (i < n) {
      var c = src.charAt(i);
      if (c === " " || c === "\n" || c === "\t" || c === "\r" || c === "$") { i++; continue; }
      if (c === "\\") {
        var m = /^\\([A-Za-z]+|.)/.exec(src.slice(i));
        if (!m) { i++; continue; }
        if (m[1] === "%" || m[1] === "^") { out.push({ k: m[1] === "%" ? "pct" : "deg", v: m[1] }); i += m[0].length; continue; }
        out.push({ k: "cmd", v: m[1] });
        i += m[0].length;
        continue;
      }
      if (c === "{" || c === "}" || c === "_" || c === "^" || c === "&" || c === "~") { out.push({ k: c, v: c }); i++; continue; }
      if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src.charAt(i + 1) || ""))) {
        var j = i;
        while (j < n && /[0-9.]/.test(src.charAt(j))) j++;
        out.push({ k: "num", v: src.slice(i, j) });
        i = j; continue;
      }
      if (/[A-Za-z]/.test(c)) { out.push({ k: "letter", v: c }); i++; continue; }
      if (c === "<" && src.charAt(i + 1) === "=") { out.push({ k: "rel", v: "<=" }); i += 2; continue; }
      if (c === ">" && src.charAt(i + 1) === "=") { out.push({ k: "rel", v: ">=" }); i += 2; continue; }
      if (c === "<" || c === ">" || c === "=") { out.push({ k: "rel", v: c }); i++; continue; }
      if ("+-*/(),".indexOf(c) >= 0) { out.push({ k: "op", v: c }); i++; continue; }
      if (c === "[" || c === "]") { out.push({ k: "brk", v: c }); i++; continue; }
      if (c === "|") { out.push({ k: "bar", v: c }); i++; continue; }
      if (c === "%") { out.push({ k: "pct", v: c }); i++; continue; }
      if (c === "\\" && src.slice(i, i + 2) === "\\%") { out.push({ k: "pct", v: "%" }); i += 2; continue; }
      out.push({ k: "junk", v: c }); i++;
    }
    return out;
  }

  var ROWSEP = "\\";
  var EOF = { k: "eof", v: "" };
  function Reader(toks) { this.t = toks || []; this.i = 0; this.n = this.t.length; }
  Reader.prototype.peek = function (k) { var i = this.i + (k || 0); return i < this.n ? this.t[i] : EOF; };
  Reader.prototype.take = function () { return this.i < this.n ? this.t[this.i++] : EOF; };
  Reader.prototype.atEnd = function () { return this.i >= this.n; };
  Reader.prototype.pos = function () { return this.i; };

  /* {...} or [...] or a single token -> raw token array */
  function grabGroup(rd) {
    var t = rd.peek();
    if (t.k === "{") {
      rd.take();
      var depth = 1, buf = [];
      while (!rd.atEnd()) {
        var x = rd.take();
        if (x.k === "{") depth++;
        else if (x.k === "}") { depth--; if (!depth) break; }
        buf.push(x);
      }
      return buf;
    }
    if (t.k === "brk" && t.v === "[") {
      rd.take();
      var d2 = 1, b2 = [];
      while (!rd.atEnd()) {
        var y = rd.take();
        if (y.k === "brk" && y.v === "[") d2++;
        else if (y.k === "brk" && y.v === "]") { d2--; if (!d2) break; }
        b2.push(y);
      }
      return b2;
    }
    if (t.k === "eof") return [];
    return [rd.take()];
  }

  /* ----------------------------------------------------- tokens -> plain text */
  function texInner(toks) {
    var rd = new Reader(toks), out = "";
    while (!rd.atEnd()) {
      var t = rd.take();
      if (t.k === "num" || t.k === "letter") { out += t.v; continue; }
      if (t.k === "cmd") {
        var nm = t.v;
        if (SKIP[nm]) { out += " "; continue; }
        if (nm === "infty") { out += "infty"; continue; }
        if (nm === "in") { out += " in "; continue; }
        if (GREEK[nm] && !NAMEWRAP[nm] && !SETWRAP[nm] && !DECOR[nm]) { out += GREEK[nm]; continue; }
        if (NAMEWRAP[nm] || SETWRAP[nm] || DECOR[nm]) { out += texInner(grabGroup(rd)); continue; }
        out += nm;
        continue;
      }
      if (t.k === "rel" || t.k === "op" || t.k === "bar" || t.k === "brk") { out += t.v; continue; }
      if (t.k === "_" || t.k === "^" || t.k === "&") { out += " "; continue; }
    }
    return out.replace(/\s+/g, " ").trim();
  }
  function plain(toks) { return texInner(toks); }
  function sanitize(s) {
    return String(s == null ? "" : s)
      .replace(/\\[A-Za-z]+/g, " ")
      .replace(/\^\{?[-+]?[0-9]+(\.[0-9]+)?\}?/g, "")
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "");
  }
  function isNumeric(s) { return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(String(s == null ? "" : s).trim()); }
  function uniq(a) { var s = Object.create(null), o = []; a.forEach(function (x) { if (x && !s[x]) { s[x] = 1; o.push(x); } }); return o; }

  /* ------------------------------------------------------------- context */
  function Ctx() {
    this.diag = [];
    this.sets = Object.create(null);
    this.needs = [];
    this.sums = 0;
    this.matrices = 0;
    this.derivatives = [];
    this.vars = Object.create(null);
    this.arrows = [];
  }
  Ctx.prototype.say = function (code, message) {
    for (var i = 0; i < this.diag.length; i++) if (this.diag[i].code === code && this.diag[i].message === message) return;
    if (this.diag.length < 20) this.diag.push({ code: code, message: String(message).slice(0, 170) });
  };
  Ctx.prototype.need = function (k) { if (this.needs.indexOf(k) < 0) this.needs.push(k); };

  /* ------------------------------------------------------------ parser */
  /* node kinds:
     num | sym(v,pow) | chain(items) | neg(a) | div(a,b) | app(f,args) | sum(op,idx,lo,hi,body)
     set(v) | mat(rows) | case(branches) | vec(items) | rel(r) | env(lines) | text | err */
  function P(rd, ctx) { this.rd = rd; this.ctx = ctx; }
  P.prototype.parseToks = function (toks) {
    var list = new P(new Reader(toks), this.ctx).exprUntil("eof");
    return list.length === 1 ? list[0] : { n: "chain", items: list };
  };

  /* additive layer; returns array of nodes (relations become {n:'rel'}) */
  P.prototype.exprUntil = function (stopKind) {
    var out = [];
    var first = this.mulPhase();
    if (first) out.push(first);
    while (!this.rd.atEnd()) {
      var t = this.rd.peek();
      if (stopKind === "eof" && (t.k === "}" || t.k === "&")) break;
      if (t.k === "rel") {
        this.rd.take();
        out.push({ n: "rel", r: t.v });
        var afterRel = this.mulPhase();
        if (afterRel) out.push(afterRel);
        continue;
      }
      if (t.k === "cmd" && REL[t.v]) {
        this.rd.take();
        out.push({ n: "rel", r: REL[t.v] });
        var after = this.mulPhase();
        if (after) out.push(after);
        continue;
      }
      if (t.k === "cmd" && t.v === "begin") {
        this.rd.take();
        var ev = this.env();
        if (ev) out.push(ev);
        continue;
      }
      if (t.k === "cmd" && ARROW[t.v]) {
        this.rd.take();
        this.ctx.arrows.push(t.v);
        out.push({ n: "sep" });
        continue;
      }
      if (t.k === "cmd" && (t.v === ROWSEP || t.v === "end")) break;
      if (t.k === "op" && (t.v === "+" || t.v === "-")) {
        this.rd.take();
        var rhs = this.mulPhase();
        if (!rhs) continue;
        out.push({ n: "add", op: t.v, a: rhs });
        continue;
      }
      if (t.k === "cmd" && (t.v === "cdot" || t.v === "times")) {
        this.rd.take();
        var cont = this.mulPhase();
        if (cont) out.push({ n: "mul", a: cont });
        continue;
      }
      break;
    }
    return out;
  };

  P.prototype.mulPhase = function () {
    var items = [];
    var guard = 0;
    while (guard++ < 300) {
      var t = this.rd.peek();
      if (t.k === "eof" || t.k === "}" || t.k === "&" || t.k === "rel") break;
      if (t.k === "cmd" && (REL[t.v] || t.v === ROWSEP || t.v === "end" || t.v === "begin")) break;
      if (t.k === "cmd" && ARROW[t.v]) break;
      if (t.k === "op" && (t.v === ")" || t.v === "," || t.v === "+" || t.v === "-")) break;
      if (t.k === "cmd" && (t.v === "quad" || t.v === "qquad")) { this.rd.take(); break; }
      if (t.k === "cmd" && (t.v === "text" || NAMEWRAP[t.v]) && this.looksLikeProse()) break;
      if (t.k === "op" && (t.v === "*" || t.v === "/")) {
        this.rd.take();
        var r = this.unaryPhase();
        if (!r) break;
        if (t.v === "*") { items.push(r); continue; }
        items.push({ n: "div", b: r });
        continue;
      }
      var a = this.unaryPhase();
      if (!a) {
        if (this.rd.peek() === t) this.rd.take();
        continue;
      }
      items.push(a);
    }
    items = mergeAcronyms(items);
    if (!items.length) return null;
    return normalizeMul(items);
  };

  /* fold mixed juxtaposition/division: [a,b,c/d,e] -> a*b*c/d*e semantics */
  /* engineering acronyms (LCOE, OPEX, NPV, CRF) are single identifiers, not products */
  function mergeAcronyms(items) {
    var out = [], i = 0;
    while (i < items.length) {
      var a = items[i];
      if (a && a.n === "sym" && a.letter && a.v.length === 1 && a.v === a.v.toUpperCase()) {
        var run = [a.v], j = i + 1;
        while (j < items.length) {
          var b = items[j];
          if (b && (b.explicitMul || b.n === "mul")) break;
          if (b && b.n === "sym" && b.letter && b.v.length === 1 && b.v === b.v.toUpperCase() && b.pow == null) { run.push(b.v); j++; }
          else break;
        }
        if (run.length >= 2) { out.push({ n: "sym", v: run.join("") }); i = j; continue; }
      }
      out.push(a); i++;
    }
    return out;
  }
  function normalizeMul(items) {
    var mul = [], div = [];
    items.forEach(function (it) {
      if (it && it.n === "div") { div.push(it.b); return; }
      (div.length ? div : mul).push(it);
    });
    var node = chainOf(mul);
    if (!div.length) return node;
    var den = chainOf(div);
    if (!node) return { n: "div", b: den };
    return { n: "frac2", a: node, b: den };
  }
  function chainOf(items) {
    items = (items || []).filter(Boolean);
    if (!items.length) return null;
    if (items.length === 1) return items[0];
    return { n: "chain", items: items };
  }

  P.prototype.unaryPhase = function () {
    var t = this.rd.peek();
    if (t.k === "op" && t.v === "-") { this.rd.take(); var a = this.unaryPhase(); return a ? { n: "neg", a: a } : null; }
    if (t.k === "op" && t.v === "+") { this.rd.take(); return this.unaryPhase(); }
    if (t.k === "cmd" && (t.v === "!")) { this.rd.take(); return this.unaryPhase(); }
    return this.postfixPhase();
  };

  P.prototype.postfixPhase = function () {
    var base = this.primary();
    if (!base) return null;
    // exponent scripts
    for (var g = 0; g < 3; g++) {
      var t = this.rd.peek();
      if (t.k !== "^") break;
      this.rd.take();
      /* Parse the script from its TOKENS, never from the flattened text.
         texInner("^{\varepsilon}") is the word "epsilon"; re-tokenizing that word reads it as
         six letters and emits the product e*p*s*i*l*o*n — a power of a product of letters instead
         of a power of one symbol. On the France atlas this invented six phantom unknowns per node
         and made every elasticity law numerically wrong. */
      var grp = grabGroup(this.rd);
      var label = texInner(grp);
      if (!label) break;
      if (isNumeric(label)) { base = { n: "pow", a: base, e: label }; continue; }
      if (label === "-1") { base = { n: "inv", a: base }; continue; }
      var word = /^[A-Za-z][A-Za-z0-9_]*$/.test(label.trim());
      // a symbolic exponent on a non-atomic base is a real power, not a name suffix
      if (base.n === "sym") { base.v = sanitize(String(base.v) + "_" + sanitize(label)); continue; }
      base = { n: "sympow", a: base,
               e: word ? { n: "sym", v: sanitize(label) } : this.subExpr(grp) };
    }
    return base;
  };

  P.prototype.primary = function () {
    var rd = this.rd, ctx = this.ctx, t = rd.peek();

    if (t.k === "num") {
      rd.take();
      var v = t.v;
      if (rd.peek().k === "pct") { rd.take(); return { n: "frac2", a: { n: "num", v: v }, b: { n: "num", v: "100" } }; }
      return { n: "num", v: v };
    }
    if (t.k === "letter") {
      rd.take();
      return this.withScripts({ n: "sym", v: t.v, letter: true });
    }
    if (t.k === "op" && t.v === "(") {
      rd.take();
      var group = ctxFrame(ctx, function (c2, p2) { return p2.exprUntil("eof"); }, rd);
      if (rd.peek().k === "op" && rd.peek().v === ")") rd.take();
      var merged = mergeChild(ctx, group.ctx);
      var list = group.out.filter(Boolean);
      if (!list.length) return null;
      return { n: "grp", a: chainOf2(list, ctx), wrapped: true };
    }
    if (t.k === "brk" && t.v === "[") {
      rd.take();
      var items = [], commas = 0;
      while (!rd.atEnd()) {
        var q = rd.peek();
        if (q.k === "brk" && q.v === "]") { rd.take(); break; }
        if (q.k === "eof") break;
        if (q.k === "op" && q.v === ",") { rd.take(); commas++; continue; }
        var n0 = this.exprUntil("brk").filter(function (x) { return x && x.n !== "rel"; });
        if (n0.length) items.push(chainOf2(n0, ctx));
        else rd.take();
      }
      if (!items.length) return null;
      if (commas || items.length > 1) return { n: "vec", items: items };
      return items[0];
    }
    if (t.k === "bar") {
      rd.take();
      var abs = this.exprUntil("bar").filter(function (x) { return x && x.n !== "rel"; });
      if (rd.peek().k === "bar") rd.take();
      return { n: "app", f: "abs", args: [chainOf2(abs, ctx)] };
    }
    if (t.k === "op" && t.v === ",") { rd.take(); return null; }
    if (t.k === "junk") { rd.take(); ctx.say("latex.char_dropped", "unparsed character '" + t.v + "'"); return null; }

    if (t.k === "_" || t.k === "^") {
      rd.take(); grabGroup(rd);
      ctx.say("latex.stray_script", "sub/superscript without a base was ignored");
      return null;
    }

    if (t.k === "cmd") {
      var name = t.v;
      rd.take();
      if (SKIP[name]) return null;
      if (name === "quad" || name === "qquad") return { n: "cut" };
      if (name === "%" ) { rd.take(); return { n: "frac2", a: { n: "num", v: "1" }, b: { n: "num", v: "100" } }; }
      if (name === "frac" || name === "dfrac" || name === "tfrac" || name === "cfrac") {
        return { n: "frac2", a: this.subExpr(grabGroup(rd)), b: this.subExpr(grabGroup(rd)) };
      }
      if (name === "sqrt") {
        if (rd.peek().k === "brk" && rd.peek().v === "[") { grabGroup(rd); ctx.say("latex.root_degree", "n-th root taken as a square root"); }
        return { n: "app", f: "sqrt", args: [this.subExpr(grabGroup(rd))] };
      }
      if (name === "text" || name === "mbox") return this.textAtom(grabGroup(rd));
      if (NAMEWRAP[name]) {
        var wtoks = grabGroup(rd);
        var wtxt = texInner(wtoks);
        if (/^[A-Za-z][A-Za-z0-9_]*$/.test(wtxt) && !PROSE[wtxt.toLowerCase()]) return this.withScripts({ n: "sym", v: wtxt });
        return this.textAtom(wtoks);
      }
      if (SETWRAP[name]) {
        var st = texInner(grabGroup(rd));
        var sid = "S_" + (sanitize(st) || "set");
        ctx.sets[sid] = st;
        return { n: "set", v: sid };
      }
      if (DECOR[name]) {
        var dn = sanitize(texInner(grabGroup(rd)));
        return { n: "sym", v: (dn || "x") + "_" + DECOR[name] };
      }
      if (name === "dot" || name === "ddot") {
        var dv = sanitize(texInner(grabGroup(rd)));
        ctx.derivatives.push(dv);
        ctx.need("derivative");
        ctx.say("latex.derivative", "dot over '" + dv + "' is a time derivative — needs the ODE/DAE channel");
        return { n: "sym", v: dv + (name === "ddot" ? "_ddt" : "_dt") };
      }
      if (name === "partial") {
        var pv = sanitize(texInner(grabGroup(rd)));
        ctx.derivatives.push(pv);
        ctx.need("derivative");
        ctx.say("latex.derivative", "partial by '" + pv + "' needs the DAE/ODE channel or a finite-difference scheme");
        return { n: "sym", v: "d_" + (pv || "x") };
      }
      if (name === "infty") return { n: "num", v: "1e9" };
      if (name === "cdot" || name === "times") {
        var nc = this.unaryPhase();
        if (!nc) return null;
        nc.explicitMul = true;
        return { n: "mul", a: nc };
      }
      if (name === "div") { var nd = this.unaryPhase(); return nd ? { n: "div", b: nd } : null; }
      if (REL[name]) return { n: "rel", r: REL[name] };
      if (BIGOP[name]) return this.bigop(BIGOP[name]);
      if (FUNC[name]) {
        if (name === "min" || name === "max") {
          var binder = null, body = null;
          if (rd.peek().k === "_") { rd.take(); binder = texInner(grabGroup(rd)); }
          body = this.argOperand();
          if (binder) ctx.say("latex." + name + "_binder", "operator " + name + " with argument '" + binder + "' taken as pointwise min/max (not an optimization problem)");
          ctx.need(name === "min" ? "argmin_semantics" : "argmax_semantics");
          return { n: "app", f: name, args: [body] };
        }
        return { n: "app", f: FUNC[name], args: [this.argOperand()] };
      }
      if (name === "arg") { this.argOperand(); ctx.say("latex.arg", "arg min/max: the arg-optimum was returned as the expression value itself"); return { n: "app", f: "arg", args: [this.argOperand()] }; }
      if (name === "begin") return this.env();
      if (name === "end") { grabGroup(rd); return null; }
      if (GREEK[name]) {
        var gnode = this.withScripts({ n: "sym", v: GREEK[name] });
        if (/^(Delta|nabla)$/.test(name)) {
          var nx = this.rd.peek();
          if (nx.k === "letter") {
            this.rd.take();
            var nxt = this.withScripts({ n: "sym", v: nx.v, letter: true });
            gnode.v = sanitize(gnode.v + "_" + String(nxt.v).replace(/[^A-Za-z0-9_]/g, ""));
            if (nxt.pow != null) gnode.pow = nxt.pow;
          }
        }
        return gnode;
      }
      ctx.say("latex.unknown_command", "\\" + name +  " was skipped");
      return null;
    }
    rd.take();
    ctx.say("latex.char_dropped", "unparsed character '" + t.v + "'");
    return null;
  };

  function chainOf2(list, ctx) {
    list = (list || []).filter(Boolean);
    if (!list.length) return null;
    if (list.length === 1) return list[0];
    return { n: "mix", items: list, ctx: ctx };
  }
  function mergeChild(parent, child) {
    child.diag.forEach(function (d) { parent.say(d.code, d.message); });
    Object.keys(child.sets).forEach(function (k) { parent.sets[k] = child.sets[k]; });
    child.needs.forEach(function (k) { parent.need(k); });
    parent.sums += child.sums;
    parent.matrices += child.matrices;
    child.derivatives.forEach(function (k) { parent.derivatives.push(k); });
  }
  function ctxFrame(ctx, fn, rd) {
    var child = new Ctx();
    var p = new P(rd, child);
    var out = fn(child, p);
    return { out: out, ctx: child };
  }

  P.prototype.withScripts = function (node) {
    var rd = this.rd;
    for (var guard = 0; guard < 6; guard++) {
      var nx = rd.peek();
      if (nx.k !== "_" && nx.k !== "^") break;
      rd.take();
      var label = texInner(grabGroup(rd));
      if (!label) continue;
      if (nx.k === "_") {
        /* A subscript that arrives AFTER a numeric superscript (q^{0}_t) used to be written onto
           the pow wrapper, which has no readable .v, and silently vanished: the atlas law for the
           reference profile q^{0}_t collapsed to q^{0} and every row of the series became one
           number. Attach it to the atom the power carries instead. */
        var host = node.n === "pow" && node.a && node.a.n === "sym" ? node.a : node;
        host.v = sanitize(String(host.v || "") + "_" + sanitize(label));
        continue;
      }
      if (isNumeric(label)) { node.pow = (node.pow || "") + label; node = { n: "pow", a: node, e: label }; continue; }
      node.v = sanitize(String(node.v || "") + "_" + sanitize(label));
    }
    return node;
  };

  P.prototype.subExpr = function (toks) {
    var list = new P(new Reader(toks), this.ctx).exprUntil("eof").filter(function (x) { return x && x.n !== "rel"; });
    return chainOf2(list, this.ctx);
  };

  /* \sin x  |  \sin(x)  |  \sin{x}  |  \cos 2\pi */
  P.prototype.argOperand = function () {
    var t = this.rd.peek();
    if (t.k === "{") return this.subExpr(grabGroup(this.rd));
    if (t.k === "op" && t.v === "(") {
      var mark = this.rd.pos();
      this.rd.take();
      var inner = this.exprUntil("eof").filter(function (x) { return x && x.n !== "rel"; });
      if (this.rd.peek().k === "op" && this.rd.peek().v === ")") this.rd.take();
      else this.rd.i = mark;
      if (inner.length) return chainOf2(inner, this.ctx);
    }
    var u = this.unaryPhase();
    return u || null;
  };

  P.prototype.bigop = function (fn) {
    var rd = this.rd, ctx = this.ctx;
    var lo = null, hi = null;
    for (var g = 0; g < 6; g++) {
      var t = rd.peek();
      if (t.k === "_") { rd.take(); lo = grabGroup(rd); continue; }
      if (t.k === "^") { rd.take(); hi = grabGroup(rd); continue; }
      if (t.k === "cmd" && (t.v === "limits" || t.v === "nolimits")) { rd.take(); continue; }
      if (t.k === "cmd" && (t.v === "quad" || t.v === "qquad")) { rd.take(); continue; }
      if (t.k === "op" && t.v === ",") { rd.take(); continue; }
      break;
    }
    var loTxt = texInner(lo || []), hiTxt = texInner(hi || []);
    var idx = null, loExpr = "", setv = null;
    var norm = function (s) { return String(s).replace(/\\in\b/g, " in ").replace(/\s+/g, " ").trim(); };
    loTxt = norm(loTxt); hiTxt = norm(hiTxt);
    var mIn = /^([A-Za-z])\s+in\s+(.+)$/.exec(loTxt);
    var mEq = /^([A-Za-z])\s*=\s*(.+)$/.exec(loTxt);
    if (mIn) { idx = mIn[1]; setv = "S_" + (sanitize(mIn[2]) || "set"); ctx.sets[setv] = mIn[2]; }
    else if (mEq) { idx = mEq[1]; loExpr = mEq[2]; }
    else if (/^[A-Za-z]$/.test(loTxt)) { idx = loTxt; }
    if (!idx) { idx = "i"; if (loTxt) ctx.say("latex.sum_index", "sum index not recognised from '" + loTxt.slice(0, 20) + "', used '" + idx + "'"); }

    var bodyNodes = this.sumBody();
    var body = chainOf2(bodyNodes, ctx);

    if (fn === "integral" || fn === "limit") {
      ctx.need(fn === "integral" ? "quadrature" : "discrete_limit");
      ctx.say("latex." + fn, fn === "integral" ? "integral over '" + idx + "' is not taken analytically — needs a numeric channel" : "limit: needs a limit transition, not a scalar");
      return { n: "app", f: fn, args: [{ n: "sym", v: idx }, { n: "lit", v: loExpr || "0" }, { n: "lit", v: hiTxt || "1" }, body] };
    }
    ctx.sums++;
    var loNode, hiNode;
    if (setv) {
      loNode = { n: "num", v: "1" };
      hiNode = { n: "sym", v: "n_" + setv };
      ctx.vars["n_" + setv] = 1;
      ctx.need("set:" + setv);
      ctx.say("latex.set_sum", "sum over the set " + setv + " (=" + ctx.sets[setv] + "): needs its size n_" + setv + " or explicit bounds");
    } else {
      loNode = boundNode(loExpr || (fn === "prod" ? "1" : "0"), "0", ctx);
      hiNode = boundNode(hiTxt || "24", "24", ctx);
    }
    return { n: "sum", op: fn, idx: idx, lo: loNode, hi: hiNode, body: body };
  };
  /* body of Σ/∫/lim: multiplicative+additive runs that stop BEFORE a relation */
  P.prototype.sumBody = function () {
    var items = [];
    while (!this.rd.atEnd()) {
      var t = this.rd.peek();
      if (t.k === "rel" || t.k === "}" || t.k === "&") break;
      if (t.k === "cmd" && (REL[t.v] || t.v === "quad" || t.v === "qquad" || t.v === "end" || t.v === ROWSEP)) break;
      if (t.k === "cmd" && (t.v === "text") && this.looksLikeProse()) break;
      if (t.k === "op" && (t.v === "+" || t.v === "-")) {
        this.rd.take();
        var s2 = this.mulPhase();
        if (s2) items.push({ n: "add", op: t.v, a: s2 });
        continue;
      }
      var m = this.mulPhase();
      if (!m) break;
      items.push(m);
    }
    return items;
  };
  function numericOr(s, dflt) { var v = String(s).trim(); return { n: "num", v: isNumeric(v) ? v : dflt }; }
  /* A summation bound may be a number ("24") or a symbol ("n", "T", "N-1").
     Keeping the symbol is honest: the equation then requires that parameter
     instead of silently inventing a default horizon. */
  function boundNode(raw, dflt, ctx) {
    var v = String(raw == null ? "" : raw).trim();
    if (!v) return { n: "num", v: dflt };
    if (isNumeric(v)) return { n: "num", v: v };
    var sym = sanitize(v.replace(/\[A-Za-z]+/g, " "));
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(sym)) {
      ctx.vars[sym] = 1;
      ctx.need("sum_bound:" + sym);
      ctx.say("latex.sum_bound_symbolic", "summation bound '" + sym + "' is a model parameter and still needs a value");
      return { n: "sym", v: sym };
    }
    ctx.say("latex.sum_bound_complex", "bound '" + v.slice(0, 20) + "' is not expressible as a symbol, used " + dflt);
    return { n: "num", v: dflt };
  }

  P.prototype.env = function () {
    var rd = this.rd, ctx = this.ctx;
    var envName = texInner(grabGroup(rd)) || "env";
    if (ENV_MATRIX[envName]) {
      var rows = [], row = [], cell = [];
      var flushCell = function () {
        var kept = cell.filter(function (x) { return x && x.n !== "rel"; });
        if (kept.length) row.push(chainOf2(kept, ctx));
        cell = [];
      };
      while (!rd.atEnd()) {
        var t = rd.peek();
        if (t.k === "cmd" && t.v === "end") { rd.take(); grabGroup(rd); flushCell(); if (row.length) rows.push(row); break; }
        if (t.k === "&") { rd.take(); flushCell(); continue; }
        if (t.k === "cmd" && t.v === ROWSEP) { rd.take(); flushCell(); if (row.length) rows.push(row); row = []; continue; }
        if (t.k === "cmd" && SKIP[t.v]) { rd.take(); continue; }
        var nrow = this.exprUntil("eof");
        if (nrow.length) cell = cell.concat(nrow);
        else rd.take();
      }
      rows = rows.filter(function (r) { return r.length; });
      ctx.matrices++;
      ctx.need("matrix");
      var cols = rows[0] ? rows[0].length : 0;
      var ragged = rows.some(function (r) { return r.length !== cols; });
      ctx.say("latex.matrix", "matrix " + envName + " (" + rows.length + "\u00d7" + cols + (ragged ? ", ragged" : "") + ") is not a scalar — kept as structure, excluded from the solver");
      return { n: "mat", env: envName, rows: rows };
    }
    if (ENV_CASES[envName]) {
      var branches = [];
      while (!rd.atEnd()) {
        var t2 = rd.peek();
        if (t2.k === "cmd" && t2.v === "end") { rd.take(); grabGroup(rd); break; }
        if ((t2.k === "cmd" && t2.v === ROWSEP) || (t2.k === "op" && t2.v === ",") || (t2.k === "cmd" && SKIP[t2.v])) { rd.take(); continue; }
        if (t2.k === "&") { rd.take(); continue; }
        var val = this.exprUntil("eof").filter(function (x) { return x && x.n !== "rel"; });
        while (rd.peek().k === "op" && rd.peek().v === ",") rd.take();
        var cond = [];
        if (rd.peek().k === "&") {
          rd.take();
          while (rd.peek().k === "cmd" && (rd.peek().v === ROWSEP || SKIP[rd.peek().v])) rd.take();
          cond = this.exprUntil("eof");
        }
        if (val.length && !cond.length) {
          // a bare trailing value with no condition = the default branch
          branches.push({ value: chainOf2(val, ctx), cond: null });
          continue;
        }
        if (val.length || cond.length) branches.push({ value: chainOf2(val, ctx), cond: chainOf2(cond, ctx) });
        else rd.take();
      }
      ctx.need("piecewise");
      ctx.say("latex.cases", "piecewise (" + branches.length + " branches) compiled through if(...); the first matching branch wins");
      return { n: "case", branches: branches };
    }
    var lines = [], cur = [];
    while (!rd.atEnd()) {
      var t3 = rd.peek();
      if (t3.k === "cmd" && t3.v === "end") { rd.take(); grabGroup(rd); break; }
      if (t3.k === "&") { rd.take(); continue; }
      if (t3.k === "cmd" && t3.v === "\\") { rd.take(); lines.push(cur); cur = []; continue; }
      if (t3.k === "cmd" && t3.v === ROWSEP) { rd.take(); lines.push(cur); cur = []; continue; }
      if (t3.k === "cmd" && SKIP[t3.v]) { rd.take(); continue; }
      var n3 = this.exprUntil("eof");
      if (n3.length) cur = cur.concat(n3);
      else rd.take();
    }
    if (cur.length) lines.push(cur);
    ctx.say("latex.environment", "environment " + envName + " expanded into " + lines.length + " block(s)");
    return { n: "env", env: envName, lines: lines };
  };

  P.prototype.textAtom = function (toks) {
    var txt = texInner(toks).trim(), ctx = this.ctx;
    if (!txt) return null;
    if (isNumeric(txt)) return { n: "num", v: txt };
    if (/^[A-Za-z][A-Za-z0-9_]*$/.test(txt) && !PROSE[txt.toLowerCase()]) return this.withScripts({ n: "sym", v: txt });
    var low = txt.toLowerCase();
    if (CAPTION_RE.test(low)) { ctx.say("latex.caption", "caption '" + txt.slice(0, 24) + "' is not part of an equation"); return null; }
    ctx.say("latex.text_dropped", "text '" + txt.slice(0, 30) + "' dropped (not a variable)");
    return { n: "cut" };
  };

  P.prototype.looksLikeProse = function () {
    var t = this.rd.peek(), t2 = this.rd.peek(1);
    if (t.k !== "cmd" || !NAMEWRAP[t.v]) return false;
    if (t2.k !== "{") return false;
    var depth = 0, i = this.rd.i + 1, txt = "";
    for (; i < this.rd.n; i++) {
      var x = this.rd.t[i];
      if (x.k === "{") depth++;
      else if (x.k === "}") { depth--; if (!depth) { i++; break; } }
      if (depth >= 1 && (x.k === "letter" || x.k === "num")) txt += x.v;
    }
    return txt.length > 3 && !/^[A-Za-z][A-Za-z0-9]*$/.test(txt);
  };

  /* ------------------------------------------------------- tree -> text */
  function emit(node, ctx) {
    if (!node) return "";
    switch (node.n) {
      case "num": return node.v;
      case "lit": return String(node.v);
      case "sym": {
        if (/^d_|_dt$|_ddt$/.test(node.v)) ctx.need("derivative");
        ctx.vars[node.v] = 1;
        return node.v;
      }
      case "chain": return joinMul(node.items, ctx);
      case "mix": return joinMul(node.items, ctx);
      case "grp": return "(" + emit(node.a, ctx) + ")";
      case "add": {
        var av = emit(node.a, ctx);
        if (!av) return "";
        return (node.op === "-" ? "-" : "+") + (isNumeric(av) || av.charAt(0) === "(" ? av : "(" + av + ")");
      }
      case "mul": return emit(node.a, ctx);
      case "neg": {
        var iv = emit(node.a, ctx);
        if (!iv) return "";
        return isNumeric(iv) ? iv : "-(" + iv + ")";
      }
      case "pow": {
        var bv = emit(node.a, ctx);
        if (!bv) return "";
        return "(" + bv + "^(" + node.e + "))";
      }
      case "inv": return "(1/(" + emit(node.a, ctx) + "))";
      case "sympow": {
        var sb = emit(node.a, ctx), se = emit(node.e, ctx);
        if (!sb) return "";
        return "(" + sb + "^(" + (se || "1") + "))";
      }
      case "frac2": {
        var na = emit(node.a, ctx), nb = emit(node.b, ctx);
        if (!na) return "/" + (nb || "1");
        if (!nb) return na;
        return "((" + na + ")/(" + nb + "))";
      }
      case "div": return "/" + (emit(node.b, ctx) || "1");
      case "app": {
        if (node.f === "integral" || node.f === "limit" || node.f === "arg") {
          ctx.need(node.f === "integral" ? "quadrature" : node.f);
          return node.f + "(" + node.args.map(function (a) { return emit(a, ctx); }).join(",") + ")";
        }
        var args = node.args.map(function (a) { return emit(a, ctx); }).filter(function (s) { return s !== ""; });
        if (!args.length) { ctx.say("latex.empty_arg", node.f + "() with no argument was replaced by 0"); return "0"; }
        return node.f + "(" + args.join(",") + ")";
      }
      case "sum": {
        var body = emit(node.body, ctx);
        if (!body) { ctx.say("latex.empty_sum", "sum with no body was replaced by 0"); return "0"; }
        ctx.need("sum_bounds");
        return node.op + "(" + node.idx + "," + emit(node.lo, ctx) + "," + emit(node.hi, ctx) + "," + body + ")";
      }
      case "set": { ctx.need("n_" + node.v); ctx.vars["n_" + node.v] = 1; return node.v; }
      case "vec": return "[" + node.items.map(function (x) { return emit(x, ctx); }).join(",") + "]";
      case "mat": return "[[" + node.rows.map(function (r) { return joinComma(r, ctx); }).join(";") + "]]";
      case "case": {
        var expr = "0";
        for (var i = node.branches.length - 1; i >= 0; i--) {
          var br = node.branches[i];
          var val = emit(br.value, ctx);
          var cond = emit(br.cond, ctx);
          if (!cond) { if (val) expr = val; continue; }
          expr = "if(" + cond + "," + (val || "0") + "," + expr + ")";
        }
        ctx.need("piecewise");
        return expr;
      }
      case "env": return node.lines.map(function (l) { return joinSeq(l, ctx); }).filter(Boolean).join(" ; ");
      case "cut": return "";
      case "rel": return " " + node.r + " ";
      default: return "";
    }
  }
  function joinMul(items, ctx) {
    var out = "";
    (items || []).forEach(function (x) {
      var p = emit(x, ctx);
      if (p === "" || p == null) return;
      if (!out) { out = p; return; }
      var c0 = p.charAt(0);
      if (c0 === "*" || c0 === "/") { out += p; return; }
      if (c0 === "+" || c0 === "-") { out += " " + p; return; }
      if (needsStar(out, p)) out += "*";
      out += p;
    });
    return out;
  }
  function joinComma(items, ctx) { return (items || []).map(function (x) { return emit(x, ctx); }).filter(Boolean).join(","); }
  function joinSeq(list, ctx) {
    var out = "";
    (list || []).forEach(function (x) {
      var p = emit(x, ctx);
      if (p === "") return;
      if (x && x.n === "rel") { out = out.replace(/\s*$/, "") + " " + p.trim() + " "; return; }
      if (!out) { out = p; return; }
      var c0 = p.charAt(0);
      if (c0 === "+" || c0 === "-") { out += " " + p; return; }
      if (c0 === "*" || c0 === "/") { out += p; return; }
      if (needsStar(out, p)) out += "*";
      out += p;
    });
    return out.trim();
  }
  function needsStar(prev, next) { return /[A-Za-z0-9_)\]]$/.test(prev) && /^[A-Za-z0-9_([]/.test(next); }

  /* ---------------------------------------- statement segmentation + build */
  function splitStatements(nodes) {
    /* cut on rel nodes; each statement = [lhs] rel [rhs] */
    var segs = [], cur = [];
    (nodes || []).forEach(function (n) {
      if (n && n.n === "rel") { segs.push({ nodes: cur, rel: n.r }); cur = []; return; }
      cur.push(n);
    });
    segs.push({ nodes: cur, rel: null });
    // attach a trailing tail to the last statement that had a relation
    if (segs.length > 1) {
      var last = segs[segs.length - 1];
      if (last.rel === null && last.nodes.length) {
        var prev = segs[segs.length - 2];
        if (prev.rel) { prev.nodes = prev.nodes.concat(last.nodes); segs.pop(); }
      }
    }
    return segs.filter(function (s) { return s.nodes.length || s.rel; });
  }

  function statementToEquation(seg, src) {
    var lhsCtx = new Ctx(), rhsCtx = new Ctx();
    var lhsText, rhsText;
    if (seg.rel) {
      var half = Math.ceil(seg._split || 0);
      lhsText = joinSeq(seg.nodes.slice(0, half), lhsCtx);
      rhsText = joinSeq(seg.nodes.slice(half), rhsCtx);
      // when the splitter did not precompute, fall back to first rel inside
    } else {
      lhsText = joinSeq(seg.nodes, lhsCtx);
      rhsText = "";
    }
    return { lhs: lhsText, rhs: rhsText, lhsCtx: lhsCtx, rhsCtx: rhsCtx };
  }

  /* Relation-aware split: seg0 rel0 seg1 rel1 seg2 ... -> equations (lhs,op,rhs). */
  function statements(nodes) {
    var groups = [], curG = [];
    (nodes || []).forEach(function (n) {
      if (n && n.n === "sep") { if (curG.length) groups.push(curG); curG = []; return; }
      curG.push(n);
    });
    if (curG.length) groups.push(curG);
    var out = [];
    groups.forEach(function (g) { out = out.concat(groupStatements(g)); });
    return out;
  }

  function groupStatements(nodes) {
    var segs = [], rels = [], cur = [];
    nodes.forEach(function (n) {
      if (n && n.n === "rel") { segs.push(cur); rels.push(n.r); cur = []; return; }
      cur.push(n);
    });
    segs.push(cur);
    var out = [];
    if (!rels.length) {
      if (segs[0] && segs[0].length) out.push({ lhsNodes: segs[0], op: "", rhsNodes: [] });
      return out;
    }
    for (var k = 0; k < rels.length; k++) {
      var lhsN = segs[k] || [], rhsN = segs[k + 1] || [];
      if (!lhsN.length && !rhsN.length) continue;
      out.push({ lhsNodes: lhsN, op: rels[k], rhsNodes: rhsN });
    }
    return out;
  }

  function nodeKind(nodes) {
    var has = function (name) {
      var found = false;
      (function walk(n) {
        if (!n || found) return;
        if (n.n === name) { found = true; return; }
        ["a", "b"].forEach(function (k) { if (n[k] && typeof n[k] === "object") walk(n[k]); });
        if (n.args) (Array.isArray(n.args) ? n.args : []).forEach(walk);
        if (n.items) n.items.forEach(walk);
        if (n.body) walk(n.body);
        if (n.rows) n.rows.forEach(function (r) { r.forEach(walk); });
        if (n.lines) n.lines.forEach(function (l) { l.forEach(walk); });
      })(nodes[0]);
      return found;
    };
    return { matrix: has("mat"), integral: has("app") };
  }

  function equations(tex, opts) {
    opts = opts || {};
    var src = String(tex == null ? "" : tex).replace(/^\uFEFF/, "");
    // 1{,}48 / 1{\,}48 — locale thousands mark, not a statement separator
    src = src.replace(/(\d)\s*\{\s*[,;]\s*\}\s*(\d)/g, "$1.$2");
    src = src.replace(/(\d)\s*\{\\,\s*\}\s*(\d)/g, "$1$2");
    if (!src.trim()) return [];
    /* Structural words are punctuation, not prose. "\quad\text{s.t.}\quad" used to collapse into an
       empty atom, so the objective of an optimisation statement and the constraint following it were
       parsed as ONE expression joined at the next "=" — `min_x f(x) s.t. g(x)=0` came out as the invented
       equation `min(...) = g(x)`, which is neither the goal nor the row. Rewriting the marker to a comma
       reuses the grammar's own statement separator, so each row is read on its own. Only these words are
       rewritten; a unit label such as \text{kW} must stay where it is. */
    src = src.replace(/\\(?:text|textrm|textit|textsf|mathrm|mbox|operatorname)\s*\{\s*(?:s\.?[\s\\]*t\.?|subject(?:[\s\\]+to)?|such[\s\\]+that)\s*\}/gi, ",");
    var rm = RANGE_RE.exec(src);
    if (rm) return [{ kind: "range", op: "in", lhs: rm[1], rhs: rm[2] + ".." + rm[3], lo: Number(rm[2]), hi: Number(rm[3]), tex: src, vars: [rm[1]], requirements: [], status: "embedded", source: "latex", diagnostics: [] }];
    var ctx = new Ctx();
    var nodes;
    try {
      var parser = new P(new Reader(tokenize(src)), ctx);
      nodes = [];
      var guard = 0;
      while (!parser.rd.atEnd() && guard++ < 400) {
        var before = parser.rd.pos();
        nodes = nodes.concat(parser.exprUntil("eof"));
        if (parser.rd.pos() !== before) continue;
        var tk = parser.rd.peek();
        if (tk.k === "eof") break;
        if (tk.k === "op" && tk.v === ",") { parser.rd.take(); nodes.push({ n: "sep" }); continue; }
        if (tk.k === "cmd" && ARROW[tk.v]) {
          parser.rd.take();
          ctx.arrows.push(tk.v);
          if (tk.v === "in" || tk.v === "mid" || tk.v === "colon") { parser.rd.take(); grabGroup(parser.rd); }
          nodes.push({ n: "sep" });
          continue;
        }
        if (tk.k === "cmd" && (tk.v === "quad" || tk.v === "qquad" || tk.v === ";" || tk.v === "&&")) { parser.rd.take(); nodes.push({ n: "sep" }); continue; }
        parser.rd.take();
      }
    } catch (err) {
      return [{ kind: "rejected", op: "", lhs: "", rhs: "", tex: src, vars: [], requirements: [], status: "rejected", source: "latex", diagnostics: [{ code: "latex.crash", message: "parse aborted: " + String(err && err.message || err).slice(0, 100) }] }];
    }
    nodes = nodes.filter(Boolean);
    if (!nodes.length) return [{ kind: "rejected", op: "", lhs: "", rhs: "", tex: src, vars: [], requirements: [], status: "rejected", source: "latex", diagnostics: [{ code: "latex.nothing", message: "the block contains no recognisable expression" }] }];

    var eqs = statements(nodes);
    if (ctx.arrows.length) ctx.say("latex.implication_split", "derivation arrow " + ctx.arrows[0] + " split into separate statements: implication direction is not expressed by the solver");
    var out = eqs.map(function (e) {
      var lc = new Ctx(), rc = new Ctx();
      var lhs = joinSeq(e.lhsNodes, lc);
      var rhs = joinSeq(e.rhsNodes, rc);
      var vars = uniq(Object.keys(lc.vars).concat(Object.keys(rc.vars))).sort();
      var needs = uniq(lc.needs.concat(rc.needs));
      Object.keys(lc.sets).forEach(function (k) { needs.push("n_" + k); });
      Object.keys(rc.sets).forEach(function (k) { needs.push("n_" + k); });
      var diag = lc.diag.concat(rc.diag).concat(ctx.diag);
      var kind = e.op && e.op !== "=" ? "constraint" : (e.op === "=" ? "equation" : "expression");
      var rec = { kind: kind, op: e.op || "=", lhs: lhs, rhs: rhs, tex: src, vars: vars, requirements: uniq(needs), diagnostics: dedupeDiag(diag), source: "latex" };
      grade(rec);
      return rec;
    }).filter(function (r) { return r.lhs || r.rhs; });

    if (!out.length) out.push({ kind: "rejected", op: "", lhs: "", rhs: "", tex: src, vars: [], requirements: [], status: "rejected", source: "latex", diagnostics: dedupeDiag(ctx.diag.concat([{ code: "latex.no_equation", message: "structure parsed but no equation produced" }])) });
    return out;
  }

  function dedupeDiag(list) {
    var seen = Object.create(null), out = [];
    (list || []).forEach(function (d) {
      if (!d || !d.code) return;
      var key = d.code + "|" + d.message;
      if (seen[key]) return;
      seen[key] = 1;
      out.push({ code: d.code, message: d.message });
    });
    return out.slice(0, 16);
  }

  function grade(e) {
    var E = global.Expr;
    if (!e.lhs || !e.rhs) {
      e.status = e.lhs ? "display-only" : "rejected";
      e.diagnostics = dedupeDiag(e.diagnostics.concat([{ code: "expr.incomplete", message: e.lhs ? "missing right-hand side - a fragment, not an equation" : "empty left-hand side" }]));
      return e;
    }
    if (!E || !E.tryCompile) {
      e.status = "display-only";
      e.diagnostics = dedupeDiag(e.diagnostics.concat([{ code: "expr.missing", message: "Expr is not loaded - the check cannot run" }]));
      return e;
    }
    var l = E.tryCompile(e.lhs), r = E.tryCompile(e.rhs);
    if (!l.ok || !r.ok) {
      e.status = "display-only";
      e.diagnostics = dedupeDiag(e.diagnostics.concat([{ code: "expr.compile", message: "Expr: " + String(!l.ok ? l.error : r.error).slice(0, 90) }]));
      return e;
    }
    if (/integral\(|\[\[|\blimit\(|\barg\(/.test(e.lhs + e.rhs) || e.requirements.some(function (k) { return k === "quadrature" || k === "matrix" || k === "argmin_semantics" || k === "argmax_semantics" || k === "discrete_limit"; })) {
      e.status = "display-only";
      e.diagnostics = dedupeDiag(e.diagnostics.concat([{ code: "expr.structural", message: "construct outside the solver scalar grammar - it displays but does not solve" }]));
      return e;
    }
    var hasBound = false;
    [l, r].forEach(function (c) { (E.funcsOf(c.ast) || []).forEach(function (f) { if (f === "sum" || f === "prod") hasBound = true; }); });
    e.status = hasBound ? "computable-with-data" : "embedded";
    return e;
  }

  /* ------------------------------------------------------------ audit */
  function audit(items) {
    var rank = { rejected: 0, "display-only": 1, "computable-with-data": 2, embedded: 3 };
    var out = {
      items: 0, equations: 0, embedded: 0, computable: 0, display_only: 0, rejected: 0,
      with_sum: 0, with_matrix: 0, with_derivative: 0, with_integral: 0, with_sets: 0,
      by_reason: {}, by_node: {}, structural: {}
    };
    (items || []).forEach(function (it) {
      var tex = typeof it === "string" ? it : it && it.tex;
      if (!tex) return;
      out.items++;
      var node = (it && typeof it === "object" && it.node) || "-";
      var eqs = equations(tex);
      out.equations += eqs.length;
      var best = "rejected";
      eqs.forEach(function (e) {
        if (rank[e.status] > rank[best]) best = e.status;
        out.by_reason[e.status] = (out.by_reason[e.status] || 0) + 1;
        (e.diagnostics || []).forEach(function (d) { out.by_reason[d.code] = (out.by_reason[d.code] || 0) + 1; });
        if (e.requirements.indexOf("sum_bounds") >= 0) out.with_sum++;
        if (e.requirements.indexOf("matrix") >= 0) out.with_matrix++;
        if (e.requirements.indexOf("derivative") >= 0) out.with_derivative++;
        if (e.requirements.indexOf("quadrature") >= 0) out.with_integral++;
        e.requirements.forEach(function (k) { if (k.indexOf("n_") === 0) { out.with_sets++; out.structural[k] = (out.structural[k] || 0) + 1; } });
      });
      if ((rank[out.by_node[node]] || -1) < rank[best]) out.by_node[node] = best;
      if (best === "embedded") out.embedded++;
      else if (best === "computable-with-data") out.computable++;
      else if (best === "display-only") out.display_only++;
      else out.rejected++;
    });
    out.computable_pct = out.items ? Math.round((out.embedded + out.computable) * 1000 / out.items) / 10 : 0;
    return out;
  }

  function toBankFragments(tex) {
    return equations(tex).filter(function (e) {
      return e.status === "embedded" || e.status === "computable-with-data";
    }).map(function (e) {
      return {
        kind: e.kind === "constraint" ? "constraint" : "equation",
        lhs: e.lhs, rhs: e.rhs, op: e.op, tex: e.tex, source: "latex",
        vars: e.vars, requirements: e.requirements, diagnostics: e.diagnostics
      };
    });
  }

  /* matrix extraction: keeps the numeric structure that the scalar engine cannot use,
     so a matrix equation is never silently mangled into a fake scalar. */
  function matrix(tex) {
    var ctx = new Ctx();
    var nodes;
    try { nodes = new P(new Reader(tokenize(String(tex || ""))), ctx).exprUntil("eof"); } catch (e) { return { matrices: [], error: String(e && e.message || e) }; }
    var found = [];
    (function walk(n) {
      if (!n || typeof n !== "object") return;
      if (n.n === "mat") found.push(n);
      ["a", "b", "body"].forEach(function (k) { if (n[k] && typeof n[k] === "object") walk(n[k]); });
      if (n.args) n.args.forEach(walk);
      if (n.items) n.items.forEach(walk);
      if (n.rows) n.rows.forEach(function (r) { r.forEach(walk); });
      if (n.lines) n.lines.forEach(function (l) { l.forEach(walk); });
    })(nodes[0]);
    return {
      matrices: found.map(function (m) {
        return {
          env: m.env,
          shape: [m.rows.length, m.rows[0] ? m.rows[0].length : 0],
          cells: m.rows.map(function (r) { return r.map(function (x) { return emit(x, ctx); }); })
        };
      }),
      diagnostics: ctx.diag
    };
  }

  U.IngestLatex = {
    tokenize: tokenize,
    plain: plain,
    sanitize: sanitize,
    equations: equations,
    audit: audit,
    matrix: matrix,
    toBankFragments: toBankFragments,
    version: "u3ve.latex/1.0"
  };
})(typeof window !== "undefined" ? window : globalThis);
