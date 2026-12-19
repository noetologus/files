/* U3VE symbolic core: exact algebraic normal form with honest coverage flags.

   Why this file exists. Every structural verdict in the stand (which parameter a formula sees,
   which equation is redundant, whether a fit is identifiable) was computed from a Jacobian of
   CENTRAL DIFFERENCES with a 1e-6 step. That makes a verdict a property of the step size: a term
   of order 1e-6 in a parameter reads as zero, so `unidentifiable` can be an artefact of the
   numerical method and `identifiable` can be borrowed from round-off. Structure must be proven,
   not sampled. This module gives the canonical form, the exact derivative, and - the part that
   matters for honesty - a per-result declaration of what it refused to expand.

   No eval, no new Function, no dependency, no network, no DOM.

   Model. A value is a rational function num/den of ATOMS, where an atom is one of:
     {k:"var",  name}                        an ordinary symbol
     {k:"const",name}                        pi, e, tau, phi  (differentiates to 0)
     {k:"call", name, args:[rf]}              sin(x), exp(k*T), ... differentiable by rule
     {k:"pw",   base:rf, q:rat}               base^q that could NOT collapse to a monomial,
                                             kept as an atom so (u)^(3/2) still differentiates
     {k:"opaque", src, ast, deps:[names]}      anything we decline to model (min, if, %),
                                             differentiated only when it provably ignores
                                             the target, otherwise the result says so.
   A polynomial is a sorted list of monomials {c: rational, p: {atomKey: rational}}. Rational
   exponents are what let sqrt(x)*x become x^(3/2) instead of staying a nested call.

   Every function that can fail returns a flag; nothing returns a silently wrong number.
*/
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var Expr = global.Expr;

  var CTX = { nonnegative: null, assumptions: null };   /* set per canonical() call */
  var MAX_POW = 8;          /* (a+b)^q expands for integer q up to this bound */
  var MAX_TERMS = 6000;     /* runaway guard: an explosion is refused, not approximated */
  var MAX_UNROLL = 24;      /* sum(i,lo,hi,body) unrolls only within this many terms */

  /* ------------------------------------------------------------------ rationals
     Exponent arithmetic must be exact: a float rank decision silently changes which
     quantities count as dimensionally independent. */
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function isInt(v) { return typeof v === "number" && isFinite(v) && Math.floor(v) === v && Math.abs(v) < 1e15; }
  var SAFE = 9007199254740991;                       /* 2^53-1 */
  function safe(v) { return typeof v === "number" && isFinite(v) && Math.abs(v) <= SAFE && v === Math.round(v); }
  /* A coefficient is either an exact pair of safe integers or an honest IEEE double.
     Forcing 1.44 through integer arithmetic either overflows or silently changes the value the
     evaluator will produce, so decimals that cannot stay exact stay doubles instead: the ring is
     then "exact where it can be, bit-identical to Expr everywhere else". Exponents always stay
     exact rationals, because that is where a rank or dimensional decision is made. */
  function irr(v) { return v === 0 ? R0 : { irr: v }; }
  function rat(n, d) {
    d = d == null ? 1 : d;
    if (!isFinite(n) || !isFinite(d) || d === 0) return null;
    if (safe(n) && safe(d)) {
      if (d < 0) { n = -n; d = -d; }
      var g = gcd(n, d); n = n / g; d = d / g;
      if (n === 0) return R0;
      return { n: n, d: d };
    }
    var v = n / d;
    return isFinite(v) ? irr(v) : null;
  }
  function isIrr(r) { return !!r && typeof r.irr === "number"; }
  function asDouble(r) { return isIrr(r) ? r.irr : r.n / r.d; }
  function radd(a, b) {
    if (isIrr(a) || isIrr(b)) return irr(asDouble(a) + asDouble(b));
    var l = a.d / gcd(a.d, b.d) * b.d;                    /* lcm, product order keeps it smaller */
    var n = a.n * (l / a.d) + b.n * (l / b.d);
    return safe(n) && safe(l) ? rat(n, l) : irr(a.n / a.d + b.n / b.d);
  }
  function rsub(a, b) { return radd(a, rneg(b)); }
  function rmul(a, b) {
    if (isIrr(a) || isIrr(b)) return irr(asDouble(a) * asDouble(b));
    var g1 = gcd(Math.abs(a.n), b.d), g2 = gcd(Math.abs(b.n), a.d);
    var n = (a.n / g1) * (b.n / g2), d = (a.d / g2) * (b.d / g1);
    return safe(n) && safe(d) ? rat(n, d) : irr((a.n / a.d) * (b.n / b.d));
  }
  function rdiv(a, b) {
    if (!b || b.n === 0 && !isIrr(b) || isIrr(b) && !b.irr) return null;
    if (isIrr(a) || isIrr(b)) return irr(asDouble(a) / asDouble(b));
    var g1 = gcd(Math.abs(a.n), Math.abs(b.n)), g2 = gcd(a.d, b.d);
    var n = (a.n / g1) * (b.d / g2), d = (a.d / g2) * (b.n / g1);
    return safe(n) && safe(d) ? rat(n, d) : irr((a.n / a.d) / (b.n / b.d));
  }
  function rneg(a) { return isIrr(a) ? irr(-a.irr) : rat(-a.n, a.d); }
  function rzero(a) { return !a || (isIrr(a) ? a.irr === 0 : a.n === 0); }
  function req(a, b) { return asDouble(a) === asDouble(b); }
  function rnum(a) { return isIrr(a) ? a.irr : (a.d === 1 ? a.n : a.n / a.d); }
  function rtext(a) {
    if (isIrr(a)) return String(a.irr);
    return a.d === 1 ? String(a.n) : (a.n < 0 ? "-" : "") + Math.abs(a.n) + "/" + a.d;
  }
  var R0 = { n: 0, d: 1 }, R1 = { n: 1, d: 1 };
  /* Binary-exact decimal conversion: 0.1 has to become 3602879701896397/2^55, not 1/10, so the
     canonical form agrees with what the evaluator computes in floating point. */
  function fromNum(v) {
    if (v === 0) return R0;
    if (!isFinite(v)) return null;
    /* An integer coefficient is kept exact. A decimal is kept as the double itself: the doubling
       trick pretends that double(1.44) is 3242591731706757/2251799813685248, which is true of the
       bits and a lie about the intent — it prints as garbage and re-parses as a division. */
    if (safe(v) && Math.floor(v) === v) return rat(v, 1);
    return irr(v);
  }

  /* ------------------------------------------------------------------- atoms
     An atom key is the polynomial variable name. Two atoms with equal keys are the same
     variable, so key() must be canonical for the sub-expression. */
  /* A bare symbol's polynomial key is its own name; anything derived (@pi, sin(x), x^(1/2), ~min(..))
     is not, and must never be treated as a plain variable when a domain assumption is checked. */
  /* p := expr, at AST level, before canonicalisation: the substitution test for a symmetry. */
  function subst(src, name, replacement) {
    var ast;
    try { ast = parseAst(src); } catch (e) { return { ok: false, error: "parse: " + e.message }; }
    var rep = typeof replacement === "string" ? (function () { try { return Expr.parse(replacement); } catch (e) { return null; } })() : replacement;
    if (!rep) return { ok: false, error: "bad replacement" };
    return { ok: true, ast: substVar(ast, name, rep) };
  }
  function varName(key) {
    if (!key) return null;
    if (key.charAt(0) === "@" || key.charAt(0) === "~") return null;
    if (key.indexOf("(") >= 0 || key.indexOf("^") >= 0 || key.indexOf("*") >= 0) return null;
    return /^[A-Za-z_][A-Za-z_0-9.]*$/.test(key) ? key : null;
  }
  function atomKey(a) {
    if (!a) return "?";
    if (a.k === "var") return a.name;
    if (a.k === "nconst") return "@" + a.name;
    if (a.k === "const") return a.name;          /* scope-bound first, exactly like Expr */
    if (a.k === "call") return a.name + "(" + a.args.map(rfText).join(",") + ")";
    if (a.k === "pw") return "(" + rfText(a.base) + ")^" + (a.q ? rtext(a.q) : "?");   /* key: always bracketed, so it cannot collide with a flat text */
    if (a.k === "sum") return a.name + "[" + a.index + "=" + rfText(a.lo) + ".." + rfText(a.hi) + "](" + rfText(a.body) + ")";
    return "~" + a.src;
  }
  /* "a/b" and "a + b" are not single factors: raised to a power they must be bracketed, or the
     text is a different formula than the value it renders. */
  function isSingleFactor(t) {
    return t.indexOf(" ") < 0 && t.indexOf("/") < 0 && t.indexOf("+") < 0 && t.indexOf("*") < 0;
  }
  function expText2(e) { return (e.n < 0 || e.d !== 1 ? "(" + rtext(e) + ")" : rtext(e)); }
  function atomText(a) {
    if (a.k === "var") return a.name;
    if (a.k === "const") return a.name;
    if (a.k === "nconst") return a.name;
    if (a.k === "call") return a.name + "(" + a.args.map(rfText).join(", ") + ")";
    if (a.k === "sum") return a.name + "(" + a.index + "=" + rfText(a.lo) + "…" + rfText(a.hi) + ": " + rfText(a.body) + ")";
    if (a.k === "pw") {
      var b = rfText(a.base);
      return (isSingleFactor(b) ? b : "(" + b + ")") + "^" + (a.q ? expText2(a.q) : "?");
    }
    return a.src;
  }
  function atomVars(a, out) {
    out = out || [];
    if (a.k === "var") out.push(a.name);
    else if (a.k === "call") a.args.forEach(function (x) { rfVars(x, out); });
    else if (a.k === "pw") rfVars(a.base, out);
    else if (a.k === "sum") {
      rfVars(a.lo, out); rfVars(a.hi, out);
      /* the index is bound: Σ_i f(i) does not depend on a symbol called i */
      var inner = []; rfVars(a.body, inner);
      inner.forEach(function (v) { if (v !== a.index) out.push(v); });
    }
    else if (a.k === "opaque" && a.deps) a.deps.forEach(function (v) { out.push(v); });
    return out;
  }

  /* ------------------------------------------------------- polynomials and rfs
     rf = {num: poly, den: poly|null, atoms: {key: atom}}.  den === null means 1.
     poly = sorted list of {c: rational, p: {atomKey: rational}}; [] is zero. */
  function expText(e) { return req(e, R1) ? "" : (e.n < 0 || e.d !== 1 ? "(" + rtext(e) + ")" : rtext(e)); }
  function monKey(m) {
    var ks = Object.keys(m.p).sort();
    return ks.map(function (k) { var e = m.p[k]; return req(e, R1) ? k : k + "^" + expText(e); }).join("*");
  }
  function monText(m, atoms) {
    var num = [], den = [], ks = Object.keys(m.p).sort();
    ks.forEach(function (k) {
      var e = m.p[k], abs = e.n < 0 ? rneg(e) : e;
      var label = atoms && atoms[k] ? atomText(atoms[k]) : k;
      var pw = req(abs, R1) ? label : label + "^" + expText(abs);
      (e.n > 0 ? num : den).push(pw);
    });
    var c = m.c, negative = asDouble(c) < 0;
    var n = isIrr(c) ? Math.abs(c.irr) : Math.abs(c.n);
    var d = isIrr(c) ? 1 : c.d;
    if (n !== 1 || !num.length) num.unshift(String(n));
    if (d !== 1) den.unshift(String(d));
    if (!num.length) num.push("1");
    var top = num.join("*");
    var body = den.length ? top + "/" + wrapFactors(den) : top;
    return negative ? "-" + body : body;
  }
  /* a product of two or more factors has to be parenthesised when it sits in a denominator,
     otherwise 1/2*b is a different formula than 1/(2*b) to both a reader and the parser. */
  function wrapFactors(list) {
    var j = list.join("*");
    return list.length > 1 ? "(" + j + ")" : j;
  }

  function polyText(ps, atoms) {
    if (!ps || !ps.length) return "0";
    var out = "";
    for (var i = 0; i < ps.length; i++) {
      var t = monText(ps[i], atoms);
      if (!i) out = t;
      else if (t.charAt(0) === "-") out = out + " - " + t.slice(1);
      else out = out + " + " + t;
    }
    return out;
  }
  function merge(list) {
    var by = Object.create(null);
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (rzero(m.c)) continue;
      var k = monKey(m);
      if (by[k]) { by[k].c = radd(by[k].c, m.c); if (rzero(by[k].c)) delete by[k]; }
      else by[k] = { c: m.c, p: m.p };
    }
    var out = Object.keys(by).map(function (k) { return by[k]; });
    out.sort(compareMon);
    return out;
  }
  /* degree-first ordering: "(a+b)^3" reads as a^3 + 3*a^2*b + 3*a*b^2 + b^3 instead of an
     alphabetical jumble, and the tie-break is a total order, so the form stays canonical. */
  function totalDegree(m) {
    var t = 0;
    Object.keys(m.p).forEach(function (k) { t += Math.abs(asDouble(m.p[k])); });
    return t;
  }
  /* graded lexicographic: total degree first, then the exponent of the alphabetically first
     differing symbol, then the key. This is the order a polynomial is written in by hand
     (a^3 + 3*a^2*b + 3*a*b^2 + b^3), and it is a total order, so the form stays canonical. */
  function compareMon(x, y) {
    var dx = totalDegree(x), dy = totalDegree(y);
    if (dx !== dy) return dy - dx;
    var keys = {}, k;
    for (k in x.p) keys[k] = 1;
    for (k in y.p) keys[k] = 1;
    var names = Object.keys(keys).sort();
    for (var i = 0; i < names.length; i++) {
      var n = names[i];
      var ex = x.p[n] ? asDouble(x.p[n]) : 0, ey = y.p[n] ? asDouble(y.p[n]) : 0;
      if (ex !== ey) return ey - ex;
    }
    var a = monKey(x), b = monKey(y);
    return a < b ? -1 : a > b ? 1 : 0;
  }
  function constPoly(r) { return rzero(r) ? [] : [{ c: r, p: {} }]; }
  function atomPoly(a) { var p = {}; p[atomKey(a)] = R1; return [{ c: R1, p: p }]; }
  function polyAdd(a, b) { return merge(a.concat(b)); }
  function polyNeg(a) { return a.map(function (m) { return { c: rneg(m.c), p: m.p }; }); }
  function polyMul(a, b) {
    var out = [];
    if (!a.length || !b.length) return [];
    for (var i = 0; i < a.length; i++) for (var j = 0; j < b.length; j++) {
      var p = {}, k;
      for (k in a[i].p) p[k] = a[i].p[k];
      for (k in b[j].p) p[k] = p[k] ? radd(p[k], b[j].p[k]) : b[j].p[k];
      out.push({ c: rmul(a[i].c, b[j].c), p: p });
      if (out.length > MAX_TERMS) return null;
    }
    return merge(out);
  }
  function polyPow(p, q) {                       /* q integer >= 0 */
    if (q.d !== 1 || q.n > MAX_POW) return null;
    if (q.n === 0) return constPoly(R1);
    var acc = constPoly(R1);
    for (var i = 0; i < q.n; i++) { acc = polyMul(acc, p); if (acc === null) return null; }
    return acc;
  }
  /* p^(1/s) collapses only when the identity actually holds.
     (x^2)^(1/2) is |x|, not x, and (a/b)^(1/2) is not a^(1/2)/b^(1/2) for negative a:
     a root may be distributed over the factors of a monomial only when
       - every resulting exponent is an integer (a plain polynomial identity), or
       - the root degree is odd (a real odd root is unique and multiplicative), or
       - every symbol inside is declared non-negative by the bank.
     Otherwise the base stays one "pw" atom, which still evaluates correctly as Math.pow. */
  function polyRoot(p, s, ctx) {
    if (p.length !== 1) return null;
    var m = p[0], out = { c: powRational(m.c, s), p: {} };
    if (out.c === null) return null;
    var integerResult = true, needDomain = [];
    for (var k in m.p) {
      var e = rdiv(m.p[k], s);
      if (!e) return null;
      out.p[k] = e;
      if (e.d !== 1) {
        integerResult = false;
        var bare = varName(k);
        if (bare) needDomain.push(bare);
      }
    }
    /* the root degree is s.n: sqrt divides exponents by 2, so s = 2/1 and the degree is 2. */
    if (!integerResult && s.d !== 1) return null;
    if (s.n % 2 === 0) {
      /* (x^a)^(1/de) with an EVEN degree is not x^(a/de) for negative x: sqrt(x^2) = |x| and
         sqrt(x^6) = |x|^3. It is safe only when every resulting exponent is an EVEN integer
         (x^4 -> x^2 keeps the sign of nothing) or the symbol is declared non-negative. */
      var allowed = ctx && ctx.nonnegative, forced = false;
      for (var kk in out.p) {
        var ee = out.p[kk], bare = varName(kk);
        var evenInt = ee.d === 1 && ee.n % 2 === 0;
        if (evenInt) continue;
        if (bare && allowed && allowed.indexOf(bare) >= 0) continue;
        return null;
      }
      if (allowed && allowed.length && !forced) ctx.assumptions.push({ rule: "even-root-distribution", vars: allowed.slice() });
    }
    if (!integerResult && s.n % 2 === 0) {
      var allowed = ctx && ctx.nonnegative;
      for (var q = 0; q < needDomain.length; q++) {
        if (!allowed || allowed.indexOf(needDomain[q]) < 0) return null;
      }
      if (!needDomain.length && integerResult === false) {
        /* an atom we cannot name (a call/opaque) may not be assumed non-negative */
        for (var k2 in m.p) if (!varName(k2)) return null;
      }
      if (ctx && ctx.assumptions) ctx.assumptions.push({ rule: "root-over-factors", vars: needDomain.slice() });
    }
    return [out];
  }
  function powRational(c, s) {
    if (isIrr(c)) return null;
    if (c.n === 0) return R0;
    if (c.n < 0) return null;
    var n = nthRoot(c.n, s), d = nthRoot(c.d, s);
    return n === null || d === null ? null : rat(n, d);
  }
  function nthRoot(v, s) {
    if (s === 1) return v;
    if (v === 1) return 1;
    var r = Math.round(Math.pow(v, 1 / s));
    for (var i = Math.max(0, r - 2); i <= r + 2; i++) if (Math.pow(i, s) === v) return i;
    return null;
  }
  function polyVars(ps, out) {
    ps.forEach(function (m) {
      Object.keys(m.p).forEach(function (k) { out.push(k); });
    });
    return out;
  }

  /* Every rf constructor goes through here: a positive leading-coefficient denominator and a
     cancelled shared monomial factor, so x/x is literally 1 and -x/-y equals x/y byte for byte.
     No general polynomial gcd is attempted: cancelling a common monomial covers the power-law
     structure these banks have, and anything more is reported as an unexpanded atom rather than
     approximated. */
  function mkRf(num, den, atoms) {
    if (num === null || den === null) return null;
    atoms = atoms || {};
    if (!den.length) return { num: num, den: null, atoms: atoms };
    if (!num.length) return { num: [], den: null, atoms: atoms };   /* 0/den is 0, not 0/whatever */
    /* A denominator that is just a number belongs in the coefficients: leaving it as "den"
       makes every later sign flip cancel itself (that is how -(b^3) became +b^3). */
    if (den.length === 1 && !Object.keys(den[0].p).length) {
      var k = den[0].c, folded = [];
      for (var z = 0; z < num.length; z++) {
        var c = rdiv(num[z].c, k);
        if (!c) return null;
        folded.push({ c: c, p: num[z].p });
      }
      return { num: merge(folded), den: null, atoms: atoms };
    }
    if (den[0].c.n < 0) { num = polyNeg(num); den = polyNeg(den); }
    if (num.length === 1 && den.length === 1 && monKey(num[0]) === monKey(den[0])) {
      return { num: constPoly(rdiv(num[0].c, den[0].c)), den: null, atoms: atoms };
    }
    var shared = commonMonomial(num, den);
    if (shared) {
      num = divideBy(num, shared);
      den = divideBy(den, shared);
      if (!den.length) den = constPoly(R1);
      if (den[0].c.n < 0) { num = polyNeg(num); den = polyNeg(den); }
    }
    return { num: num, den: den, atoms: atoms };
  }
  /* largest monomial dividing every term of both polynomials (exact rational arithmetic) */
  function commonMonomial(a, b) {
    var p = null, i, k;
    /* exponent-wise minimum over ALL monomials: a monomial that omits a key holds it to the
       power 0, and 0 is the answer as soon as one term omits it. Forgetting that turns
       (a*x + b)/a into the wrong "b + x". */
    function fold(ps) {
      var e = {}, seen = {}, i2, k2;
      for (i2 = 0; i2 < ps.length; i2++) for (k2 in ps[i2].p) seen[k2] = 1;
      Object.keys(seen).sort().forEach(function (key) { e[key] = null; });
      for (i2 = 0; i2 < ps.length; i2++) {
        Object.keys(seen).forEach(function (key) {
          var v = key in ps[i2].p ? ps[i2].p[key] : R0;
          if (e[key] === null || cmpRat(e[key], v) > 0) e[key] = v;
        });
      }
      return e;
    }
    var ea = fold(a), eb = fold(b);
    p = {};
    for (k in ea) if (k in eb && ea[k].n > 0 && eb[k].n > 0) p[k] = rmin(ea[k], eb[k]);
    var c = polyContentRat(a), d = polyContentRat(b);
    if (!c || !d) return Object.keys(p).length ? { c: rat(1, 1), p: p } : (Object.keys(p).length ? { c: rat(1, 1), p: p } : null);
    var g = rgcd(c, d);
    if (!g || rzero(g)) return Object.keys(p).length ? { c: rat(1, 1), p: p } : null;
    if (!Object.keys(p).length && req(g, R1)) return null;
    return { c: g, p: p };
  }
  function cmpRat(x, y) { return x.n * y.d - y.n * x.d; }
  function rmin(x, y) { return cmpRat(x, y) <= 0 ? x : y; }
  function polyContentRat(ps) {
    var g = null;
    for (var i = 0; i < ps.length; i++) {
      if (!g) g = rat(Math.abs(ps[i].c.n), ps[i].c.d);
      else g = rat(gcd(g.n * ps[i].c.d, Math.abs(ps[i].c.n) * g.d), g.d * ps[i].c.d);
      if (!g || rzero(g)) return null;
    }
    return g;
  }
  function divideBy(ps, m) {
    var out = [];
    for (var i = 0; i < ps.length; i++) {
      var c = rdiv(ps[i].c, m.c), p = {};
      if (!c) return null;
      for (var k in ps[i].p) {
        var e = rsub(ps[i].p[k], m.p[k] || R0);
        if (!e) return null;
        if (!rzero(e)) p[k] = e;
      }
      out.push({ c: c, p: p });
    }
    return merge(out);
  }
  function rgcd(a, b) { return rat(gcd(Math.abs(a.n) * b.d, Math.abs(b.n) * a.d), a.d * b.d); }

  function rfC(r) { return { num: constPoly(r), den: null, atoms: {} }; }
  function rfAtom(a) {
    var atoms = {};
    atoms[atomKey(a)] = a;
    return { num: atomPoly(a), den: null, atoms: atoms };
  }
  function rfAdd(x, y) {
    if (!x || !y) return null;
    var num, den;
    if (!x.den && !y.den) {                       /* polynomial + polynomial: stay polynomial */
      num = polyAdd(x.num, y.num);
      if (num === null) return null;
      return { num: num, den: null, atoms: joinAtoms(x, y) };
    }
    var a = polyMul(x.num, y.den || constPoly(R1)), b = polyMul(y.num, x.den || constPoly(R1));
    if (a === null || b === null) return null;
    num = polyAdd(a, b);
    den = polyMul(x.den || constPoly(R1), y.den || constPoly(R1));
    if (num === null || den === null) return null;
    return mkRf(num, den, joinAtoms(x, y));
  }
  function rfSub(x, y) { return rfAdd(x, rfNeg(y)); }
  function rfMul(x, y) {
    if (!x || !y) return null;
    var num = polyMul(x.num, y.num);
    if (num === null) return null;
    if (!x.den && !y.den) return { num: num, den: null, atoms: joinAtoms(x, y) };
    var den = polyMul(x.den || constPoly(R1), y.den || constPoly(R1));
    if (den === null) return null;
    return mkRf(num, den, joinAtoms(x, y));
  }
  function rfDiv(x, y) {
    if (!x || !y || !y.num.length) return null;
    var num = polyMul(x.num, y.den || constPoly(R1));
    var den = polyMul(x.den || constPoly(R1), y.num);
    if (num === null || den === null) return null;
    return mkRf(num, den, joinAtoms(x, y));
  }
  function rfNeg(x) { return { num: polyNeg(x.num), den: x.den ? polyNeg(x.den) : null, atoms: x.atoms }; }
  function joinAtoms(x, y) {
    var out = {}, k;
    for (k in x.atoms) out[k] = x.atoms[k];
    if (y && y.atoms) for (k in y.atoms) out[k] = y.atoms[k];
    return out;
  }
  function rfIsZero(f) { return !f || !f.num.length; }
  function rfVars(f, out) {
    out = out || [];
    polyVars(f.num, out);
    if (f.den) polyVars(f.den, out);
    /* expand atom keys back into the variable names they contain */
    var names = [];
    for (var i = 0; i < out.length; i++) {
      var k = out[i], a = f.atoms[k];
      if (!a) { if (k.charAt(0) !== "@" && k.indexOf("(") < 0 && k.charAt(0) !== "~" && k.indexOf("^") < 0) names.push(k); continue; }
      atomVars(a, names);
    }
    return names;
  }
  function rfSymbols(f) { return Object.keys(namesToSet(rfVars(f))).sort(); }
  function namesToSet(list) { var s = {}; list.forEach(function (v) { s[v] = 1; }); return s; }
  function rfText(f) {
    if (!f) return "0";
    var n = polyText(f.num, f.atoms);
    if (!f.den) return n;
    var d = polyText(f.den, f.atoms);
    if (d === "1") return n;
    /* the denominator must be a single factor or be bracketed: "a/b*d" is not "a/(b*d)" */
    var safe = d.indexOf(" ") < 0 && d.indexOf("*") < 0;
    var top = (n.indexOf(" ") >= 0 || (n.charAt(0) === "-" && n.length > 1)) ? "(" + n + ")" : n;
    return top + "/" + (safe ? d : "(" + d + ")");
  }

  function rfIsConst(f) { return rfSymbols(f).length === 0; }
  function rfRat(f) {                                  /* f is a pure number -> rational */
    if (!rfIsConst(f)) return null;
    if (!f.num.length) return f.den ? null : R0;        /* 0 has no monomials: it is still a number */
    if (f.num.length !== 1) return null;
    var c = f.num[0].c;
    if (!f.den) return c;
    if (f.den.length !== 1) return null;
    return rdiv(c, f.den[0].c);
  }

  /* ---------------------------------------------------------------- AST -> rf
     CONSTS that Expr knows about. */
  var KNOWN_CONSTS = { pi: 1, e: 1, tau: 1, phi: 1 };
  /* sqrt/cbrt are powers, everything else with a derivative rule is an atom. */
  var AS_ROOT = { sqrt: 2, cbrt: 3 };
  var DERIV = {
    sin: function (a) { return rfAtom({ k: "call", name: "cos", args: [a] }); },
    cos: function (a) { return rfNeg(rfAtom({ k: "call", name: "sin", args: [a] })); },
    tan: function (a) { var c = rfAtom({ k: "call", name: "cos", args: [a] }); return rfDiv(rfC(R1), rfMul(c, c)); },
    sinh: function (a) { return rfAtom({ k: "call", name: "cosh", args: [a] }); },
    cosh: function (a) { return rfAtom({ k: "call", name: "sinh", args: [a] }); },
    tanh: function (a) { var t = rfAtom({ k: "call", name: "tanh", args: [a] }); return rfSub(rfC(R1), rfMul(t, t)); },
    exp: function (a) { return rfAtom({ k: "call", name: "exp", args: [a] }); },
    ln: function (a) { return rfDiv(rfC(R1), a); },
    log: function (a) { return rfDiv(rfC(R1), a); },
    log10: function (a) { return rfDiv(rfC(R1), rfMul(a, rfAtom({ k: "nconst", name: "ln10", v: Math.LN10 }))); },
    log2: function (a) { return rfDiv(rfC(R1), rfMul(a, rfAtom({ k: "nconst", name: "ln2", v: Math.LN2 }))); },
    asin: function (a) { return rfDiv(rfC(R1), rfAtom({ k: "pw", base: rfSub(rfC(R1), rfMul(a, a)), q: rat(1, 2) })); },
    acos: function (a) { return rfNeg(rfDiv(rfC(R1), rfAtom({ k: "pw", base: rfSub(rfC(R1), rfMul(a, a)), q: rat(1, 2) }))); },
    atan: function (a) { return rfDiv(rfC(R1), rfAdd(rfC(R1), rfMul(a, a))); }
  };

  function opaque(ast, flag) {
    var a = { k: "opaque", src: astText(ast), ast: ast, deps: Expr.varsOf(ast) };
    if (flag) flag.push({ src: a.src, vars: a.deps, reason: "not-expanded" });
    return rfAtom(a);
  }
  /* toRf returns null ONLY when the subtree has no algebraic value at all (a comparison, a string);
     unmodellable but numeric subtrees become opaque atoms so the rest still simplifies. */
  function toRf(ast, flag) {
    if (!ast) return null;
    switch (ast.t) {
      case "num": {
        var r = fromNum(ast.v);
        if (!r) { if (flag) flag.push({ src: String(ast.v), vars: [], reason: "number-not-exact" }); return null; }
        return rfC(r);
      }
      case "var":
        if (KNOWN_CONSTS[ast.name]) return rfAtom({ k: "const", name: ast.name });
        return rfAtom({ k: "var", name: ast.name });
      case "un":
        if (ast.op !== "-") return null;
        var inner = toRf(ast.a, flag);
        return inner && rfNeg(inner);
      case "bin": {
        if (ast.op === "%") return opaque(ast, flag);
        var x = toRf(ast.a, flag), y = toRf(ast.b, flag);
        if (!x || !y) return null;
        if (ast.op === "+") return rfAdd(x, y);
        if (ast.op === "-") return rfSub(x, y);
        if (ast.op === "*") return rfMul(x, y);
        if (ast.op === "/") return rfIsZero(y) ? null : rfDiv(x, y);
        if (ast.op === "^") return rfPowRf(x, y, ast, flag);
        return opaque(ast, flag);
      }
      case "call": {
        var n = ast.name, args = ast.args || [];
        if (!Expr.isKnownFunction(n)) return opaque(ast, flag);
        if (n === "abs" && args.length === 1) {          /* |u| = (u^2)^(1/2): exact and differentiable */
          var u = toRf(args[0], flag);
          return u ? rfAtom({ k: "pw", base: rfMul(u, u), q: rat(1, 2) }) : null;
        }
        if (AS_ROOT[n] && args.length === 1) {
          var v = toRf(args[0], flag);
          return v ? rfPowRf(v, rfC(rat(1, AS_ROOT[n])), ast, flag) : null;
        }
        if (DERIV[n] && args.length === 1) {
          var w = toRf(args[0], flag);
          return w ? rfAtom({ k: "call", name: n, args: [w] }) : null;
        }
        if ((n === "sum" || n === "prod") && args.length === 4) return binderRf(ast, flag);
        return opaque(ast, flag);
      }
      default: return null;                              /* cmp / logic: no algebraic value */
    }
  }
  /* x^q: collapse into monomial exponents when the base is a single monomial (or an integer
     power expands), otherwise keep a "pw" atom that still differentiates by the chain rule. */
  function rfPowRf(x, y, ast, flag) {
    /* a symbolic exponent is not algebraic in this ring: keep the whole subtree as an atom that
       still EVALUATES exactly like Expr, and refuse to differentiate it (reported, not guessed). */
    if (!rfIsConst(y)) {
      var o = { k: "opaque", src: astText(ast), ast: ast, deps: Expr.varsOf(ast) };
      if (flag) flag.push({ src: o.src, vars: o.deps, reason: "symbolic-exponent" });
      return rfAtom(o);
    }
    var q = rfRat(y);
    if (!q) return opaque(ast, flag);
    var whole = rfPowMon(x, q);
    if (whole) return whole;
    return rfAtom({ k: "pw", base: x, q: q });
  }
  function rfPowMon(x, q) {
    if (q.d === 1) {
      var num = q.n >= 0 ? polyPow(x.num, q) : polyPow(x.den || constPoly(R1), rneg(q));
      var den = q.n >= 0 ? polyPow(x.den || constPoly(R1), q) : polyPow(x.num, rneg(q));
      if (num === null || den === null) return null;
      return mkRf(num, den, joinAtoms(x, x));
    }
    var n = polyRoot(x.num, rat(q.d, 1), CTX), d = polyRoot(x.den || constPoly(R1), rat(q.d, 1), CTX);
    if (n === null || d === null) return null;
    if (q.n !== 1) { n = polyPow(n, rat(q.n, 1)); d = polyPow(d, rat(q.n, 1)); if (!n || !d) return null; }
    return mkRf(n, d, joinAtoms(x, x));
  }
  /* sum/prod over an integer index with constant bounds: expand exactly. This is where atlas
     content lives (E = sum(t,0,23,P_t*dt)); beyond MAX_UNROLL it becomes an opaque atom. */
  function binderRf(ast, flag) {
    var idx = ast.args[0];
    if (!idx || idx.t !== "var") return opaque(ast, flag);
    var rlo = toRf(ast.args[1], null), rhi = toRf(ast.args[2], null);
    var lo = rfRat(rlo), hi = rfRat(rhi);
    /* A symbolic limit (Σ_{j=1}^{n_S_N}) cannot be unrolled, but it must NOT stay opaque:
       its body is differentiable, and d/dp of Σ_{j=1..n} f(p,j) is Σ d f/dp. Keeping the sum as
       one atom with its body attached is what makes the AC power-flow row differentiable at all. */
    if (!lo || !hi || lo.d !== 1 || hi.d !== 1) {
      var body = toRf(ast.args[3], flag);
      if (!body) return opaque(ast, flag);
      if (!rlo || !rhi) return opaque(ast, flag);
      var bound = { k: "sum", name: ast.name, index: idx.name, lo: rlo, hi: rhi, body: body };
      if (flag) flag.push({ src: astText(ast), vars: rfSymbols(body).concat(rfSymbols(bound.lo), rfSymbols(bound.hi)), reason: "symbolic-limit" });
      return rfAtom(bound);
    }
    var a = lo.n, b = hi.n, n = Math.abs(b - a) + 1;
    if (n > MAX_UNROLL) {
      var bodyL = toRf(ast.args[3], flag);
      if (!bodyL) return opaque(ast, flag);
      var big = { k: "sum", name: ast.name, index: idx.name, lo: rlo, hi: rhi, body: bodyL };
      if (flag) flag.push({ src: astText(ast), vars: rfSymbols(bodyL), reason: "range-too-large" });
      return rfAtom(big);
    }
    var acc = ast.name === "sum" ? rfC(R0) : rfC(R1);
    for (var k = a; k <= b; k++) {
      var term = toRf(substVar(ast.args[3], idx.name, k), flag);
      if (!term) return opaque(ast, flag);
      acc = ast.name === "sum" ? rfAdd(acc, term) : rfMul(acc, term);
      if (!acc) return opaque(ast, flag);
    }
    return acc;
  }
  /* value may be a number (binder unrolling) or an AST node (explicit substitution). */
  function substVar(ast, name, value) {
    if (!ast || typeof ast !== "object") return ast;
    if (ast.t === "var" && ast.name === name) {
      return typeof value === "number" ? { t: "num", v: value } : value;
    }
    var out = {};
    Object.keys(ast).forEach(function (k) { out[k] = ast[k]; });
    if (ast.a) out.a = substVar(ast.a, name, value);
    if (ast.b) out.b = substVar(ast.b, name, value);
    if (ast.args) out.args = ast.args.map(function (x) { return substVar(x, name, value); });
    return out;
  }
  function astText(ast) {
    if (!ast) return "?";
    function w(n) { return (n && (n.t === "bin" || n.t === "cmp" || n.t === "logic")) ? "(" + astText(n) + ")" : astText(n); }
    switch (ast.t) {
      case "num": return String(ast.v);
      case "str": return JSON.stringify(ast.v);
      case "var": return ast.name;
      case "un": return (ast.op === "-" ? "-" : ast.op) + w(ast.a);
      case "bin": case "cmp": case "logic": return w(ast.a) + ast.op + w(ast.b);
      case "call": return ast.name + "(" + (ast.args || []).map(astText).join(",") + ")";
      default: return "?";
    }
  }

  /* ------------------------------------------------------------- derivative
     diffRf(f, key) = exact partial derivative with respect to the atom `key`.
     Rules applied: sum/product/quotient/power (constant exponent), chain rule through
     call and pw atoms. An opaque atom is NOT assumed independent: if its dependencies
     contain the target we cannot decide, and that is reported in `blocked` — a zero
     derivative then never claims to be a proof. */
  /* d(atom)/d(symbol): how one atom of the polynomial ring responds to a bank symbol.
     Returns null when the answer cannot be decided (an opaque atom that mentions the symbol);
     the caller records that as a blocked flag so a resulting zero is never called a proof. */
  function diffAtom(atom, name, flag) {
    if (!atom) return rfC(R0);
    if (atom.k === "var") return rfC(atom.name === name ? R1 : R0);
    if (atom.k === "nconst") return rfC(R0);
    if (atom.k === "const") return rfC(atom.name === name ? R1 : R0);
    if (atom.k === "sum") {
      /* d/dp Σ_index body = Σ_index d body/dp : the limits stay, only the body is differentiated.
         The index variable is shadowed, so a dependency on it alone is not a dependency on p. */
      if (name === atom.index) return rfC(R0);          /* bound: d/di of Σ_i f(i) is 0 */
      /* A symbol that sets the LIMIT changes the number of terms. Σ is a discrete operator, so
         d/dn Σ_{i=1..n} f(i) is a difference, not a sum of derivatives: passing 0 through would be
         a fabricated answer. Block it — the caller reports "cannot decide" instead. */
      if (rfSymbols(atom.lo).indexOf(name) >= 0 || rfSymbols(atom.hi).indexOf(name) >= 0) {
        if (flag) flag.push({ reason: "limit-dependency", atom: atomText(atom), needs: name });
        return null;
      }
      var db = diffRf(atom.body, name, flag);
      if (db === null) return null;
      if (rfIsZero(db)) return rfC(R0);        /* Σ 0 = 0: a sum of zeros must not read as a dependency */
      return rfAtom({ k: "sum", name: atom.name, index: atom.index, lo: atom.lo, hi: atom.hi, body: db });
    }
    if (atom.k === "opaque") {
      if (atom.deps && atom.deps.indexOf(name) >= 0) { if (flag) flag.push({ reason: "opaque-atom", atom: atom.src, needs: name }); return null; }
      return rfC(R0);
    }
    if (atom.k === "call") {
      var rule = DERIV[atom.name];
      if (!rule) { if (flag) flag.push({ reason: "no-derivative-rule", atom: atomText(atom) }); return null; }
      var outer = rule(atom.args[0]);
      var inner = diffRf(atom.args[0], name, flag);
      if (!outer || inner === null) return null;
      if (rfIsZero(inner)) return rfC(R0);
      return rfMul(outer, inner);
    }
    if (atom.k === "pw") {
      if (!atom.q) { if (flag) flag.push({ reason: "symbolic-exponent", atom: atomText(atom) }); return null; }
      var db = diffRf(atom.base, name, flag);
      if (db === null) return null;
      if (rfIsZero(db)) return rfC(R0);
      /* d(base^q) = q * base^q * dbase / base  — stays in the same atom, no re-expansion */
      var f = rfMul(rfAtom(atom), db);
      return rfDiv(rfMul(f, rfC(atom.q)), atom.base);
    }
    if (flag) flag.push({ reason: "unknown-atom", atom: atom.k });
    return null;
  }

  /* d(polynomial)/d(symbol): an rf, because a chain factor can carry a denominator
     (d(sqrt(u)) = du/(2*sqrt(u))). Accumulating in the rational-function ring keeps it exact. */
  function diffPoly(ps, atoms, name, flag) {
    var acc = rfC(R0);
    for (var i = 0; i < ps.length; i++) {
      var m = ps[i], ks = Object.keys(m.p).sort(), blocked = false;
      if (!ks.length) continue;                              /* numeric term: derivative 0 */
      for (var j = 0; j < ks.length; j++) {
        var key = ks[j], e = m.p[key];
        var d = diffAtom(atoms[key], name, flag);
        if (d === null) { blocked = true; continue; }
        if (rfIsZero(d) || rzero(e)) continue;
        var p = {};
        for (var q = 0; q < ks.length; q++) {
          var k2 = ks[q];
          var ex = k2 === key ? rsub(e, R1) : m.p[k2];
          if (ex && !rzero(ex)) p[k2] = ex;
        }
        var reduced = { num: [{ c: rmul(m.c, e), p: p }], den: null, atoms: atoms };
        var term = rfMul(reduced, d);
        if (!term) { blocked = true; continue; }
        acc = rfAdd(acc, term);
        if (!acc) { blocked = true; break; }
      }
      if (blocked && flag) flag.push({ reason: "blocked-monomial", monomial: polyText([m]), needs: name });
    }
    return acc;
  }

  /* Exact partial derivative of a rational function with respect to a bank symbol. */
  function diffRf(f, name, flag) {
    if (!f) return null;
    var dn = diffPoly(f.num, f.atoms, name, flag);
    if (!dn) return null;
    if (!f.den) return dn;
    var dd = diffPoly(f.den, f.atoms, name, flag);
    if (!dd) return null;
    /* (n/d)' = (n'd - n d')/d^2 */
    var num = rfSub(rfMul(dn, { num: f.den, den: null, atoms: f.atoms }),
                    rfMul({ num: f.num, den: null, atoms: f.atoms }, dd));
    var den = polyPow(f.den, rat(2, 1));
    if (!num || den === null) return null;
    return mkRf(num.num, den, num.atoms);
  }

  /* --------------------------------------------------------------- evaluation
     The canonical form must reproduce the evaluator, otherwise "exact" is decoration. */
  var ATOM_FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sinh: Math.sinh, cosh: Math.cosh,
    tanh: Math.tanh, exp: Math.exp, ln: Math.log, log: Math.log, asin: Math.asin, acos: Math.acos,
    atan: Math.atan, log10: Math.log10, log2: Math.log2 };
  function evalAtomValue(a, scope) {
    if (!a) return NaN;
    if (a.k === "var") { var v = scope && scope[a.name]; return typeof v === "number" ? v : (v == null ? NaN : Number(v)); }
    if (a.k === "const") {
      var bound = scope && scope[a.name];
      if (bound != null) return Number(bound);      /* a bank symbol called tau beats 2*pi */
      var c = Expr.CONSTS[a.name];
      return c == null ? NaN : c;
    }
    if (a.k === "nconst") return a.v;
    if (a.k === "call") {
      var fn = ATOM_FN[a.name];
      if (!fn) return NaN;
      return fn(evalRf(a.args[0], scope));
    }
    if (a.k === "pw") {
      if (!a.q) return NaN;
      return Math.pow(evalRf(a.base, scope), rnum(a.q));
    }
    if (a.k === "sum") {
      var lo = evalRf(a.lo, scope), hi = evalRf(a.hi, scope);
      if (!isFinite(lo) || !isFinite(hi)) return NaN;
      var n = Math.floor(hi) - Math.ceil(lo) + 1;
      if (n <= 0) return a.name === "sum" ? 0 : 1;
      if (n > MAX_UNROLL * 400) return NaN;             /* refuse an unbounded sweep, say so by NaN */
      var acc = a.name === "sum" ? 0 : 1;
      for (var k = Math.ceil(lo); k <= Math.floor(hi); k++) {
        var inner = Object.create(null);
        Object.keys(scope).forEach(function (key) { inner[key] = scope[key]; });
        inner[a.index] = k;
        var v = evalRf(a.body, inner);
        if (!isFinite(v)) return NaN;
        acc = a.name === "sum" ? acc + v : acc * v;
      }
      return acc;
    }
    try { return Expr.evaluate(a.ast, scope); } catch (err) { return NaN; }
  }
  function evalPoly(ps, atoms, scope) {
    var s = 0;
    for (var i = 0; i < ps.length; i++) {
      var v = rnum(ps[i].c), ks = Object.keys(ps[i].p).sort(), bad = false;
      for (var j = 0; j < ks.length; j++) {
        var a = atoms[ks[j]];
        var av = evalAtomValue(a, scope);
        var e = rnum(ps[i].p[ks[j]]);
        if (!isFinite(av) || !isFinite(e)) { bad = true; break; }
        v *= Math.pow(av, e);
      }
      if (bad) return NaN;
      s += v;
    }
    return s;
  }
  function evalRf(f, scope) {
    if (!f) return NaN;
    var n = evalPoly(f.num, f.atoms, scope);
    if (!f.den) return n;
    var d = evalPoly(f.den, f.atoms, scope);
    return d === 0 ? NaN : n / d;
  }
  function compileRf(f) {
    return function (scope) { return evalRf(f, scope || {}); };
  }

  /* ---------------------------------------------------------------- public API
     canonical(src|ast)  -> {ok, text, symbols, atoms:[keys], lossy:[...]}
     diff(src|ast, name) -> {ok, text, zero, exact, blocked, symbols, rf}
     dependsOn(src, name)-> {ok, depends, exact}   exact structural answer, no grid
     jacobian(bankRfs, names) -> matrix of {text, exact}
  */
  function parseAst(src) {
    if (src && typeof src === "object" && src.t) return src;
    return Expr.parse(String(src));
  }
  function collectNonnegative(symbols) {
    var list = [];
    Object.keys(symbols || {}).forEach(function (k) {
      var r = symbols[k];
      if (r && r.min != null && isFinite(Number(r.min)) && Number(r.min) >= 0) list.push(k);
    });
    return list.sort();
  }
  function canonical(src, opts) {
    opts = opts || {};
    var ast;
    try { ast = parseAst(src); } catch (e) { return { ok: false, error: "parse: " + e.message }; }
    var flag = [];
    var prev = CTX;
    CTX = { nonnegative: opts.nonnegative || null, assumptions: [] };
    if (opts.symbols) CTX.nonnegative = collectNonnegative(opts.symbols);
    var rf;
    try { rf = toRf(ast, flag); } finally {
      var assumptions = CTX.assumptions;
      CTX = prev;
      var out = finishCanonical(rf, flag, assumptions);
      return out;
    }
  }
  function finishCanonical(rf, flag, assumptions) {
    if (!rf) return { ok: false, error: "not-algebraic", lossy: flag };
    return { ok: true, rf: rf, text: rfText(rf), symbols: rfSymbols(rf),
             atoms: Object.keys(rf.atoms).sort(), lossy: flag, exact: flag.length === 0,
             assumptions: assumptions || [] };
  }
  function diff(src, name, opts) {
    var c = canonical(src, opts);
    if (!c.ok) return { ok: false, error: c.error };
    var flag = [];
    var d = diffRf(c.rf, name, flag);
    if (d === null) return { ok: false, error: "differentiation-blocked", lossy: c.lossy.concat(flag) };
    var blocked = flag.length > 0;
    /* An atom we refused to expand (min, 2^x, ...) invalidates the verdict only for a symbol it
       actually mentions: d/dc of "min(a,b)+c" is a proof, d/da of it is not. */
    var tainted = c.lossy.filter(function (l) { return !l.vars || l.vars.indexOf(name) >= 0; });
    return { ok: true, name: name, rf: d, text: rfText(d), zero: rfIsZero(d),
             symbols: rfSymbols(d), blocked: blocked,
             lossy: c.lossy.concat(flag), exact: !blocked && !tainted.length,
             untouched: c.lossy.filter(function (l) { return l.vars && l.vars.indexOf(name) < 0; }) };
  }
  function dependsOn(src, name) {
    var d = diff(src, name);
    if (!d.ok) return { ok: false, error: d.error };
    return { ok: true, depends: !d.zero, exact: d.exact, blocked: d.blocked, derivative: d.text };
  }
  /* Numerator-only derivative values: a rational function's dependency structure is decided by
     d(num*den)/den^2, and for identifiability we evaluate the exact Jacobian at a point instead
     of shipping symbolic matrices the UI cannot show. */
  function jacobianText(rfs, names) {
    var rows = [];
    for (var i = 0; i < rfs.length; i++) {
      var row = [];
      for (var j = 0; j < names.length; j++) {
        var flag = [];
        var d = diffRf(rfs[i], names[j], flag);
        row.push(d === null ? { text: "?", exact: false } : { text: rfText(d), exact: !flag.length, zero: rfIsZero(d) });
      }
      rows.push(row);
    }
    return rows;
  }
  /* Exact Jacobian evaluated at a scope. This is the drop-in replacement for central differences:
     same shape, but a zero means "the formula provably ignores this parameter". */
  function jacobianAt(rfs, names, scope) {
    var M = [], exact = true, blocked = [];
    for (var i = 0; i < rfs.length; i++) {
      var row = [];
      for (var j = 0; j < names.length; j++) {
        var flag = [];
        var d = diffRf(rfs[i], names[j], flag);
        if (d === null) { exact = false; blocked.push({ row: i, col: names[j], reason: "undecidable" }); row.push(NaN); continue; }
        if (flag.length) { exact = false; blocked.push({ row: i, col: names[j], reason: "opaque-atom" }); }
        row.push(evalRf(d, scope));
      }
      M.push(row);
    }
    return { ok: true, matrix: M, exact: exact, blocked: blocked };
  }

  U.Symbolic = {
    canonical: canonical, diff: diff, dependsOn: dependsOn, subst: subst,
    jacobianText: jacobianText, jacobianAt: jacobianAt,
    toRf: toRf, rfText: rfText, rfSymbols: rfSymbols, rfIsZero: rfIsZero, rfIsConst: rfIsConst,
    rfAdd: rfAdd, rfSub: rfSub, rfMul: rfMul, rfDiv: rfDiv, rfNeg: rfNeg, rfPowMon: rfPowMon,
    rfAtom: rfAtom, rfC: rfC, atomText: atomText, atomKey: atomKey, astText: astText,
    evalRf: evalRf, compileRf: compileRf, diffRf: diffRf,
    rat: rat, rtext: rtext, rnum: rnum, req: req, fromNum: fromNum, rfRat: rfRat,
    R0: R0, R1: R1,
    equals: function (a, b) {
      var x = canonical(a), y = canonical(b);
      if (!x.ok || !y.ok) return { ok: false, error: "not-algebraic" };
      return { ok: true, equal: x.text === y.text, a: x.text, b: y.text,
               exact: x.exact && y.exact };
    },
    /* Structural redundancy: two equations are candidates for the same statement when their
       canonical difference is exactly zero. */
    subtract: function (a, b) {
      var x = canonical(a), y = canonical(b);
      if (!x.ok || !y.ok) return { ok: false, error: "not-algebraic" };
      var d = rfSub(x.rf, y.rf);
      if (!d) return { ok: false, error: "subtraction-failed" };
      return { ok: true, zero: rfIsZero(d), text: rfText(d), exact: x.exact && y.exact };
    },
    version: "u3ve.symbolic/1.0"
  };
})(typeof window !== "undefined" ? window : globalThis);
