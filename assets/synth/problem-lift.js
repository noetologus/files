/* U3VE problem lift — one atlas decision statement in, a problem SCHEMA out; schema + bindings
   in, a prepared system out; prepared system in, an engine answer out (or a named gap).
   ────────────────────────────────────────────────────────────────────────────────────────────
   Why this file exists. AtlasSystem.problems() (assets/synth/atlas-system.js) established that the
   France corpus is a bank of DECISION PROBLEMS rather than equations: on
   /root/projects/france/data/payload/payload.json it lifts 1477 relation records out of the equation
   graph into 8 problem templates spread over 236 nodes. What it does not produce is anything an
   optimiser can read: no decision vector with a length, no coefficient matrix, no domains. This
   module is that lift, and its product is honest about what it found:

   * The TeX reader lowers the redispatch objective (fragment P2) to `0*sum(g,0,24,c_g*Delta_P_g_t)`
     — the binder became a literal `min(...)`/`0*` prefix and the right-hand side is EMPTY
     (verdict spec_only, reason `latex.min_binder`). A row like that has structure and no numbers.
   * Its two-sided flow bound arrives as TWO one-sided records: `-(F_bar) <= Phi*Delta_P_g` and
     `Phi*Delta_P_g <= F_bar` (parts 2 and 3 of the same fragment).
   * The integrality row of the knapsack (P5, `\max_x \sum_i m_i x_i s.t. \sum_i b_i x_i \le B,
     x_i \in \{0,1\}`) arrives as three records that lost their braces: `x_i`, `0`, `1`. Those are
     fragments, not constraints: a lift that read them as "x_i <= 0" and "1 <= 0" would report a
     contradiction the source never stated.

   So a row is never classified by the class name of its problem. `linear` means: the difference
   lhs-rhs is a polynomial whose every monomial is one decision to the first power times an exact
   rational/parameter product. Anything with a bound index under a sum is `index-sum` (it stands for
   25 rows, not one), anything with a norm/power/opaque atom is `nonlinear`, anything that did not
   survive the reader is `unresolved`. Expanding an index-sum silently would invent the index space
   the atlas does not carry; this module names that gap instead.

   Contract (nothing throws on real data; every failure is a structured value):
     U.ProblemLift.lift(problem, opts)    -> schema | {ok:false, error}
     U.ProblemLift.bind(schema, bindings) -> prepared | {ok:false, error, missing}
     U.ProblemLift.run(prepared, opts)    -> {ok:true, value, x, active, residuals} | {ok:false, gap}
     U.ProblemLift.explain(schema)        -> compact text for the UI

   Exactness: coefficients are carried as U.Symbolic rationals and printed with S.rtext, so a bound
   coefficient of 1/3 stays "1/3" and never becomes 0.3333333333333333. Floats appear only in the
   arrays handed to SynthOptimize and in the residuals recomputed from the exact rows. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var VERSION = "u3ve.problemlift/1.0";

  /* ------------------------------------------------------------------ helpers */
  function S() { return U.Symbolic || null; }
  function str(x) { return x == null ? "" : String(x); }
  function norm(t) { return str(t).replace(/\s+/g, " ").trim(); }
  function cut(t, n) { t = norm(t); return t.length > n ? t.slice(0, n) + "…" : t; }
  function cmpText(a, b) { a = str(a); b = str(b); return a < b ? -1 : a > b ? 1 : 0; }
  function keys(o) { return Object.keys(o || {}).sort(cmpText); }
  function uniq(list) { var seen = Object.create(null), out = []; (list || []).forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } }); return out.sort(cmpText); }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function safe(fn) {
    try { return { ok: true, value: fn() }; } catch (e) { return { ok: false, error: str(e && e.message || e).slice(0, 160) }; }
  }
  function roundish(v) { return isNum(v) ? Math.round(v * 1e9) / 1e9 : null; }

  /* ---- exact rationals in, exact rationals out --------------------------------
     S.rat(n,d) refuses unsafe integers and normalises; S.fromNum keeps a decimal exactly
     as the IEEE value it is. A float coefficient must be REJECTED, not silently admitted:
     the brief says "reporting any non-rational or missing entry as missing instead of
     substituting a guess", and an irrational value has no exact pair to carry. */
  function ratFromValue(v) {
    var sy = S();
    if (!sy) return { ok: false, why: "U.Symbolic not loaded" };
    if (v == null || v === "") return { ok: false, why: "no value" };
    if (typeof v === "object" && v.n != null && v.d != null) return { ok: true, rat: v, text: sy.rtext(v) };
    if (isNum(v)) {
      /* an integer stays a ratio of integers; a non-terminating decimal has no exact pair */
      if (Math.floor(v) === v && Math.abs(v) < 9007199254740991) return { ok: true, rat: sy.rat(v, 1), text: sy.rtext(sy.rat(v, 1)) };
      return { ok: false, why: "not an exact rational: " + String(v) };
    }
    var t = norm(v);
    if (/^[-+]?\d+$/.test(t)) { var n = parseInt(t, 10); return { ok: true, rat: sy.rat(n, 1), text: sy.rtext(sy.rat(n, 1)) }; }
    var m = /^([-+]?\d+)\s*\/\s*(\d+)$/.exec(t);
    if (m) {
      var r = sy.rat(parseInt(m[1], 10), parseInt(m[2], 10));
      return r ? { ok: true, rat: r, text: sy.rtext(r) } : { ok: false, why: "unsafe fraction: " + t };
    }
    if (/^[-+]?(\d*\.\d+)([eE][-+]?\d+)?$/.test(t)) {
      var d = Number(t);
      return isNum(d) ? { ok: true, rat: sy.fromNum(d), text: sy.rtext(sy.fromNum(d)) } : { ok: false, why: "unreadable number: " + t };
    }
    return { ok: false, why: "not a number or a rational: " + cut(t, 40) };
  }
  function ratMul(a, b) { var sy = S(); if (!sy || !a || !b) return null; return sy.rat(a.n * b.n, a.d * b.d); }
  function ratAdd(a, b) { var sy = S(); if (!sy) return null; if (!a) return b; if (!b) return a; return sy.rfRat(sy.rfAdd(sy.rfRat ? ratToRf(a) : null, ratToRf(b))); }
  function ratToRf(r) { var sy = S(); return sy && r ? sy.rfRat(r) : null; }
  function ratNeg(a) { var sy = S(); return a ? sy.rat(-a.n, a.d) : null; }
  function ratNum(r) { if (!r) return NaN; return isNum(r.irr) ? r.irr : r.n / r.d; }

  /* ------------------------------------------------------------------ binder */
  /* Where is the decision vector declared? `\min_{\Delta P^g}` — the group after the binder.
     AtlasSystem.classifyProblem flattens that group into one token ("Pg"); the lift needs the
     list (a two-stage problem binds `\min_{x}` and `\min_{y_s}` in one fragment) and it needs to
     say when the group is EMPTY. P4 and P7 of the France corpus bind `\min_{\{p_{i,t}\}}` and
     `\min_{u_{0|T}}`: after the tokenizer's brace/pipe stripping the classifier reports
     "unnamed", so this reader keeps the raw group and the honest verdict that a set-brace or a
     conditional subscript is not a name. */
  function binderGroups(tex) {
    var out = [], t = str(tex);
    var re = /\\(?:min|max|sup|inf|arg\s*(?:min|max))(?:\s*\^\{[^{}]*\})?\s*(_\{[^{}]*\}|_[A-Za-z0-9])/g;
    var m;
    while ((m = re.exec(t))) out.push({ keyword: norm(m[0].split("_")[0]), raw: str(m[1]).replace(/^_|^\{|\}$/g, "") });
    return out;
  }
  var SPLIT_RE = /,|;|\\,|\\;|\\colon|\\quad|\\qquad|\\;|\\text\{and\}|\\mathrm\{and\}/g;
  function splitBinder(raw) {
    var out = [];
    norm(str(raw).replace(SPLIT_RE, "||")).split("||").forEach(function (part) {
      var t = norm(part);
      if (!t) return;
      /* "x \in \mathbb{R}^n" declares a DOMAIN for x, not a second decision */
      var dom = /^([A-Za-z][A-Za-z0-9_]*)\s*\\in\s*(.+)$/.exec(t);
      if (dom) { out.push({ name: dom[1], tex: cut(t, 60), domain_tex: cut(dom[2], 40) }); return; }
      /* strip commands to letters/digits: \Delta P^g -> DeltaPg-ish, but keep the separators the
         reader itself uses so a later name-match against row symbols is comparable */
      var name = t.replace(/\\\s*\{/g, "").replace(/\\/g, " ").replace(/[{}^$\s]/g, "");
      if (!name) return;
      out.push({ name: name, tex: cut(t, 60), domain_tex: "" });
    });
    return out;
  }

  /* Which row symbol belongs to which declared decision? Three tiers, recorded, never merged
     silently. France P2 proves the need: the binder says `\Delta P^g` (read as "Pg") while the
     rows say `Delta_P_g_t` and `Delta_P_g`. The t (time) index is in the rows and NOT in the
     binder — that is a real gap in the statement, and a lift that matched the two by prefix and
     stayed quiet would hide it. */
  function matchDecision(dec, symbol) {
    if (!dec || !symbol) return null;
    if (dec === symbol) return "exact";
    if (symbol.indexOf(dec + "_") === 0) return "prefixed";
    if (dec.indexOf(symbol + "_") === 0) return "shorter";
    var nd = norm(dec), ns = norm(symbol);
    var strip = function (x) { return x.replace(/[_^{}\\ ]/g, "").toLowerCase(); };
    var a = strip(nd), b = strip(ns);
    if (a.length >= 2 && b.length >= a.length && b.indexOf(a) >= 0) return "loose";
    return null;
  }
  function decisionOf(decList, symbol) {
    var best = null;
    (decList || []).forEach(function (d) {
      var tier = matchDecision(d.name, symbol);
      if (!tier) return;
      var rank = { exact: 4, prefixed: 3, shorter: 2, loose: 1 }[tier];
      if (!best || rank > best.rank) best = { name: d.name, tier: tier, rank: rank };
    });
    return best ? { name: best.name, tier: best.tier } : null;
  }

  /* ------------------------------------------------------- single-row analysis */
  /* A row is (lhs) op (rhs). Everything below works on d = lhs - rhs as an exact rational
     function, because "row is linear" is a property of that difference, not of either side:
     `-(F_bar) <= Phi*Delta_P_g` becomes `Phi*Delta_P_g + F_bar`, which is linear in the decision
     with an offset parameter — reading the two sides separately would call the left one
     "nonlinear in a decision" and lose the row. */
  function analyzeSide(txt) {
    var sy = S();
    if (!sy || typeof sy.canonical !== "function") return { ok: false, why: "U.Symbolic.canonical missing" };
    var t = norm(txt);
    if (!t) return { ok: false, why: "empty side" };
    var c = safe(function () { return sy.canonical(t); });
    if (!c.ok) return { ok: false, why: "canonicalise threw: " + c.error };
    var r = c.value;
    if (!r || !r.ok) return { ok: false, why: cut(str(r && r.error || "not algebraic"), 80) };
    return { ok: true, rf: r.rf, text: r.text, symbols: r.symbols || [], atoms: r.atoms || [], lossy: r.lossy || [] };
  }
  function atomsOf(rf) {
    var sums = [], other = [];
    var at = (rf && rf.atoms) || {};
    Object.keys(at).forEach(function (k) {
      var a = at[k];
      if (!a) return;
      if (a.k === "sum") sums.push({ key: k, index: str(a.index), lo: rfText(a.lo), hi: rfText(a.hi), body: rfText(a.body), bodyRf: a.body });
      else if (a.k !== "var" && a.k !== "const" && a.k !== "nconst") other.push({ key: k, kind: str(a.k), src: str(a.src || a.name || k) });
    });
    return { sums: sums, other: other };
  }
  function rfText(rf) { var sy = S(); return sy && rf ? str(sy.rfText(rf)) : ""; }
  function monomials(rf) { return (rf && rf.num) || []; }

  /* One monomial -> {dec, decExp, others:[names], numbers:[rats]} or {kind:"power", ...}.
     Decision factors are matched through the binder, so `Phi*Delta_P_g` is read as
     coefficient Φ on decision ΔP^g, and `c_g*Delta_P_g_t` as coefficient c_g on the g-th slot. */
  function monomialTerm(m, decList) {
    var sy = S();
    var out = { dec: null, decTier: null, decExp: 0, others: [], numbers: [], pure: true, degree: 0 };
    var p = (m && m.p) || {};
    Object.keys(p).forEach(function (key) {
      var e = p[key];
      var ev = (e && e.n != null) ? e.n / (e.d || 1) : NaN;
      var d = decisionOf(decList, key);
      /* Only the decision's own exponent counts toward the degree of the row. `Phi*Delta_P_g` is linear
         in the choice: Phi is a coefficient that happens to be a symbol, and including it made every
         two-sided flow bound of the France redispatch read as "quadratic or worse" — a degree-2 verdict
         on a problem whose statement is linear. */
      if (d) {
        if (ev === 1 && !out.dec) { out.dec = key; out.binder = d.name; out.decTier = d.tier; out.decExp = 1; out.pure = false; return; }
        out.decExp = Math.max(out.decExp || 0, isNum(ev) ? ev : 1);
        out.dec = out.dec || key;
        out.decDegree = Math.max(out.decDegree || 0, isNum(ev) ? ev : 1);
        if (isNum(ev) && ev !== 1) out.nonlinear = "decision " + key + " appears to the power " + ev;
        out.pure = false;
        return;
      }
      out.others.push(key);
      if (!/^[A-Za-z_]/.test(key)) out.weird = key;
      out.pure = false;
    });
    out.degree = out.decDegree || 0;
    if (m && m.c && sy) out.numbers.push(m.c);
    return out;
  }

  /* Turn (lhs - rhs) into a row descriptor. kind is decided here and nowhere else. */
  /* 216 of the 7609 bank rows France feeds us begin with `0*`. That is not a coefficient the author
     wrote: `\min_x\ 3x_1 + 2x_2` is tokenised as cmd(min), _, letter(x), then the escaped space `\ `
     which the reader does not consume as whitespace, so argOperand() sees a token it cannot use,
     `min()` gets "replaced by 0", and the whole objective becomes `0*(…)`. Canonicalising then drops
     the first term — `0*3*x_1 +(2*x_2)` reads as `2*x_2`. The result is an optimiser that returns 0 for
     every French objective and calls it "optimal".
     Fixing the tokenizer would change what v14 stored everywhere in the atlas; the layer instead undoes
     the wrapper and records the repair, so the reader's loss stays visible as evidence. */
  function unwrapObjective(lhs, role) {
    var s = norm(lhs);
    if (role !== "objective") return { lhs: s, repair: "" };
    var m = /^0\s*\*\s*(.+)$/.exec(s);
    if (m) return { lhs: m[1], repair: "objective-collapsed-by-reader: min_x became 0*, wrapper removed" };
    /* `\max_x \sum_i m_i x_i` with no escaped space: the reader takes the first token as the argument,
       so the objective arrives as max(sum(...)) — an opaque function of the whole sum. Same loss,
       different shape; the outer call is dropped and recorded rather than trusted. */
    var f = /^(min|max)\((.*)\)$/.exec(s);
    if (f && f[2]) return { lhs: f[2], repair: "objective-lowered-to-pointwise-" + f[1] + "(), call removed" };
    return { lhs: s, repair: "" };
  }

  function analyzeRow(rec, decList, role) {
    var sy = S();
    var unw = unwrapObjective(norm(rec.lhs), role);
    var lhs = unw.lhs, rhs = norm(rec.rhs);
    var op = norm(rec.op) || (str(rec.kind) === "constraint" ? "<=" : "=");
    var row = {
      role: role,                                  /* objective | constraint | equation */
      src: norm([lhs, op, rhs].filter(function (x) { return x; }).join(" ")),
      op: op, kind: "unresolved", linear: false, degree: 0,
      coeffs: Object.create(null),                 /* decision -> "3" | "Phi" | "2/3*F_bar" */
      coeff_src: Object.create(null),              /* decision -> {numbers, params, tier} */
      constant: null, constant_params: [],
      symbols: [], params: [], sums: [], structure: [], reason: "",
      node: str(rec.node), part: rec.part == null ? null : Number(rec.part),
      repair: unw.repair,
      verdict: str(rec.verdict), diagnostics: (rec.reasons || []).slice(0, 8),
      tex: cut(rec.tex, 220), record: str(rec.id), rhs_text: rhs
    };
    var l = analyzeSide(lhs || "0"), r = analyzeSide(rhs || "0");
    if (!l.ok || !r.ok) { row.reason = "unparsable (" + (l.ok ? "rhs" : "lhs") + ": " + (l.ok ? r.why : l.why) + ")"; return row; }
    var d = safe(function () { return sy.rfSub(l.rf, r.rf); });
    if (!d.ok || !d.value) { row.reason = "difference lhs-rhs could not be formed"; return row; }
    var diff = d.value;
    row.symbols = uniq(l.symbols.concat(r.symbols));

    var at = atomsOf(diff);
    var atL = atomsOf(l.rf), atR = atomsOf(r.rf);
    row.sums = at.sums.length ? at.sums : atL.sums.concat(atR.sums);
    row.structure = at.other.length ? at.other : atL.other.concat(atR.other);

    /* a denominator that is not a number is a ratio: not affine, no matter how the numerator looks */
    if (diff.den && !denIsConstant(diff.den)) { row.kind = "nonlinear"; row.reason = "a division by a symbol-bearing expression"; return row; }
    if (row.sums.length) {
      /* INDEX-SUM. The row stands for one term per index value; the atlas carries no index set,
         so nothing here may expand it. This is the France case P2/P3/P4/P5/P6: sum(g,0,24,...),
         sum(s,1,n_S_S,...), sum(i,1,n_S_f,...). */
      row.kind = "index-sum";
      row.sum_structures = row.sums.map(function (s) {
        var bs = safeSymbols(s.body);
        var dec = decideSumBase(decList, bs);
        return { index: s.index, from: s.lo, to: s.hi, body: cut(s.body, 90), symbols: bs,
          decision: dec.name || null, decision_tier: dec.tier || null, coefficient: dec.coefficients };
      });
      row.reason = "indexed sum over " + row.sum_structures.map(function (s) { return "'" + s.index + "=" + s.from + "…" + s.to + "'"; }).join(", ") +
        ": " + row.sum_structures.length + " term(s) hidden behind one symbol. Concrete only when the index space is bound" +
        " and the summand is linear per index — expanding it here would invent the index values the statement does not list";
      row.params = row.symbols.filter(function (x) { return !decisionOf(decList, x); });
      return row;
    }
    if (row.structure.length) {
      /* the reader keeps a norm as a fractional power atom: abs(u_t) -> "(u_t^2)^1/2"
         (measured in P6 `abs(u_t*abs(u_bar))` and in the `\Vert\cdot\Vert` fragments of P7) */
      row.kind = "nonlinear";
      row.nonlinear_atoms = row.structure.map(function (a) { return { kind: a.kind, text: cut(a.src || a.key, 60) }; });
      row.reason = "contains " + uniq(row.structure.map(function (a) { return a.kind; })).join("/") +
        " atom(s) — a norm, a fractional power or a construct the reader could not model; it is not linear, and no substitution for it is declared";
      row.params = row.symbols.filter(function (x) { return !decisionOf(decList, x); });
      return row;
    }

    /* polynomial over plain names: classify by degree and by the decision/parameter split */
    var maxDeg = 0, bad = "";
    var terms = [];
    monomials(diff).forEach(function (m) {
      var t = monomialTerm(m, decList);
      maxDeg = Math.max(maxDeg, t.degree);
      if (t.nonlinear) bad = t.nonlinear;
      terms.push(t);
    });
    return finishLinearRow(row, diff, terms, maxDeg, bad, decList);
  }


  /* ---------------------------------------------------------------- continuation
     The file arrived from the child session cut off in the middle of the polynomial branch of
     analyzeRow, with three helpers referenced and never defined (isConstantRf, safeSymbols,
     decideSumBase) and none of the four contract functions present. What follows is the completion,
     written against the same rules the first half set: exact rationals, a row classified by the
     shape of lhs-rhs and never by the class name of its problem, and a named gap instead of a guess.
  */
  /* rf.den is an ARRAY of monomials, not an rf: the first draft passed it to rfIsConst and P5 died
     inside polyVars(undefined) on the France payload. A denominator is numeric when every factor of
     every monomial in it is a constant — then division by it preserves linearity. */
  function denIsConstant(den) {
    if (!den) return true;
    var list = Array.isArray(den) ? den : (den.num || []);
    return list.every(function (m) { return !m || !m.p || Object.keys(m.p).length === 0; });
  }
  function isConstantRf(rf) {
    var sy = S();
    if (!rf) return true;
    return sy && sy.rfIsConst ? !!sy.rfIsConst(rf) : safeSymbols(rfText(rf)).length === 0;
  }
  function safeSymbols(txt) {
    var sy = S();
    if (!sy || typeof sy.canonical !== "function") return [];
    var c = safe(function () { return sy.canonical(str(txt)); });
    if (!c.ok) return [];
    var v = c.value;
    return v && v.ok ? (v.symbols || []) : [];
  }
  function decideSumBase(decList, symbols) {
    var dec = null, tier = null, coefficients = [];
    (symbols || []).forEach(function (k) {
      var d = decisionOf(decList, k);
      if (d && !dec) { dec = d.name; tier = d.tier; return; }
      if (!d) coefficients.push(k);
    });
    return { name: dec, tier: tier, coefficients: coefficients };
  }
  function ratAddRat(a, b) {
    var sy = S();
    if (!sy) return a || b;
    if (!a) return b;
    if (!b) return a;
    if (sy.radd) { var r = sy.radd(a, b); if (r) return r; }
    return sy.fromNum ? sy.fromNum(ratNum(a) + ratNum(b)) : { n: ratNum(a) + ratNum(b), d: 1 };
  }
  function renderCoeff(num, params) {
    var sy = S(), ps = uniq(params || []);
    var n = num ? str(sy && sy.rtext ? sy.rtext(num) : ratNum(num)) : "";
    if (!ps.length) return n || "0";
    var one = n === "1";
    return (one ? "" : (n && n !== "0" ? n + "*" : "")) + ps.join("*");
  }
  function finishLinearRow(row, diff, terms, maxDeg, bad, decList) {
    var sy = S();
    var constTerms = [], coeffByDec = Object.create(null);
    terms.forEach(function (t) {
      if (t.dec) {
        var e = coeffByDec[t.dec] || (coeffByDec[t.dec] = { numbers: [], params: [], tier: t.decTier, degree: t.decExp });
        e.numbers = e.numbers.concat(t.numbers || []);
        e.params = e.params.concat(t.others || []);
        e.degree = Math.max(e.degree, t.decExp || 0);
        return;
      }
      constTerms.push(t);
    });
    row.params = uniq((row.symbols || []).filter(function (x) { return !decisionOf(decList, x); }));
    var decNames = Object.keys(coeffByDec).sort(cmpText);
    if (bad) { row.kind = "nonlinear"; row.reason = bad; return row; }
    if (maxDeg > 1) {
      row.kind = "nonlinear";
      row.reason = "a monomial of degree " + maxDeg + " over the declared decisions — quadratic or worse, " +
        "so the LP reading of this problem is wrong wherever this row appears";
      return row;
    }
    /* A row whose whole algebra is one bare name, with nothing on the other side, is a piece of a
       domain statement the TeX reader split apart (`x_i`, then `0`, then `1` from `x_i \in \{0,1\}`).
       It asserts no relation; reading the three pieces as equations manufactured a contradiction
       (0 = 1) that the source never stated. */
    /* the coefficient lands in numbers as "1", so emptiness is the wrong test: a fragment is the whole
       expression being one symbol at unit weight with nothing asserted against it */
    function unitNumbers(list) {
      return !(list || []).length || list.every(function (r) { return Math.abs(ratNum(r) - 1) < 1e-12; });
    }
    var bareName = row.op === "=" && !norm(row.rhs_text) && (row.symbols || []).length === 1 &&
      terms.length === 1 && unitNumbers(terms[0].numbers) && !(terms[0].others || []).length && !terms[0].weird;
    if (bareName) {
      row.kind = "fragment";
      row.reason = "a bare symbol with an empty other side — a fragment of a domain statement the reader " +
        "split (x_i / 0 / 1 from x_i \u2208 {0,1}); it states no relation, so no row is emitted for it";
      return row;
    }
    if (!decNames.length) {
      /* no decision factor at all: the row bounds parameters, not the choice. Calling it a
         constraint would let a solver report infeasibility for a mis-typed coefficient. */
      row.kind = row.op === "=" ? "identity" : "parameter-bound";
      row.linear = true;
      row.reason = "mentions no declared decision — it defines or bounds parameters, so it is not part of a feasible set over that decision";
      return row;
    }
    row.kind = "linear";
    row.linear = true;
    row.decisions = decNames;
    decNames.forEach(function (d) {
      var e = coeffByDec[d], num = null;
      (e.numbers || []).forEach(function (r) { num = num ? ratAddRat(num, r) : r; });
      row.coeffs[d] = renderCoeff(num, e.params);
      row.coeff_src[d] = { numbers: num ? [str(sy && sy.rtext ? sy.rtext(num) : ratNum(num))] : [],
        params: uniq(e.params), tier: e.tier };
    });
    var cst = null;
    constTerms.forEach(function (t) { (t.numbers || []).forEach(function (r) { cst = cst ? ratAddRat(cst, r) : r; }); });
    if (cst) row.constant = str(sy && sy.rtext ? sy.rtext(cst) : ratNum(cst));
    row.constant_params = uniq(constTerms.reduce(function (a, t) { return a.concat(t.others || []); }, []));
    row.needs_params = uniq(decNames.reduce(function (a, d) { return a.concat(row.coeff_src[d].params); }, [])
      .concat(row.constant_params || []));
    return row;
  }

  /* `x_i \in \{0,1\}` reaches us as three rows: the bare symbol, then `0`, then `1` (see the fragment
     rule in finishLinearRow). A bare symbol that matches a decision slot, sitting next to numeric
     fragments in the same problem, is evidence of a discrete domain — enough to refuse a continuous
     solve, not enough to invent one. */
  function domainHint(rows, name) {
    var frag = rows.filter(function (r) { return r.kind === "fragment" && (r.symbols || [])[0] === name; });
    if (!frag.length) return "";
    var nums = rows.filter(function (r) { return r.kind === "identity" && r.constant && !r.decisions; });
    return nums.length ? "discrete" : "domain-split-by-reader";
  }

  /* ================================================================ statement reader
     The bank is not a safe source of rows for an optimiser, and the reason is a v14 contract rather
     than a bug: tools/latex-check.js:149 asserts that `\min_x f(x)` is lowered to a POINTWISE min with
     an `argmin_semantics` requirement. For a displayed formula that is correct; for a solver it is fatal,
     because the binder's body is multiplied by the collapsed operator — 216 of the 7609 France bank rows
     begin with `0*`, and every one of them is an objective that became zero before the layer saw it.

     Measured remedy: the corpus itself carries the cure. Each of the 8 France problem templates has
     exactly ONE distinct TeX statement (P0: `\min_{x}\ c^{\top}x+\sum_{s\in S}p_s Q(x,s),\quad
     Q(x,s)=\min_{y_s}\ q_s^{\top}y_s\ \text{s.t.}\ A_s y_s=b_s-G_s x,\ \ y_s\le\bar y_s`), repeated
     verbatim by the 392 records that copy it across nodes. So the lift re-reads that statement with the
     same reader the atlas uses, but with the binders lifted OUT first — a direction and an objective row
     instead of a silent `min()` — and keeps the bank rows as a cross-check. Where the two disagree the
     schema says so instead of picking one quietly. */

  function depth0Split(tex) {
    var out = [], buf = "", depth = 0, i = 0, t = str(tex);
    while (i < t.length) {
      var c = t.charAt(i);
      if (c === "{") { depth++; buf += c; i++; continue; }
      if (c === "}") { depth = Math.max(0, depth - 1); buf += c; i++; continue; }
      if (depth === 0) {
        /* a separator only ends a row when it is not inside an argument */
        /* \quad separates rows; \, \; \: \! are THIN SPACES, i.e. whitespace. Treating them as
           separators shattered `-\bar F \le \Phi\,\Delta P^g \le \bar F` into `-\bar F <= \Phi` and
           `\Delta P^g <= \bar F` — two rows that the author never wrote, each losing a factor. */
        var sp = /^\\[,;!:]/.exec(t.slice(i));
        if (sp) { buf += " "; i += sp[0].length; continue; }
        var sep = /^\\quad\b|^\\qquad\b/.exec(t.slice(i));
        if (sep) { if (buf.trim()) out.push(buf); buf = ""; i += sep[0].length; continue; }
        if (c === "," || c === ";") { if (buf.trim()) out.push(buf); buf = ""; i++; continue; }
        if (c === "&") { if (buf.trim()) out.push(buf); buf = ""; i++; continue; }
      }
      buf += c; i++;
    }
    if (buf.trim()) out.push(buf);
    return out;
  }

  /* `\sum_g`, `\sum_{t=0}^{T}`, `\sum_{s\in\mathcal S}` — four different claims about an index set,
     and only the fully numeric one is a finite object the layer may expand. Everything else is returned
     as a NAMED space, because the reader's own default (boundNode(..., "24")) invents 24 hours for a sum
     over generators: 697 of the 697 `\sum` occurrences in the France payload carry no lower bound at all,
     so an expansion driven by that default would optimise over a cardinality nobody wrote. */
  function indexSpaces(tex) {
    var out = [], t = str(tex), re = /\\(?:sum|prod)\s*(?:_\{([^{}]*)\}|_([A-Za-z0-9]))?\s*(?:\^\{([^{}]*)\}|\^([A-Za-z0-9]))?/g, m;
    while ((m = re.exec(t))) {
      var raw = norm(m[1] != null ? m[1] : (m[2] || ""));
      /* `\sum_{t=0}^{T}` puts the lower half in the subscript and the real upper bound in the SUPERSCRIPT.
         Reading only the subscript made every bounded France sum look unbounded; reading the reader's
         default made every unbounded one look like 0..24. Neither is what the author wrote. */
      var sup = norm(m[3] != null ? m[3] : (m[4] || ""));
      if (sup) {
        if (!raw) raw = sup;
        else if (/=/.test(raw) && !/\.\.|\\to|->/.test(raw)) raw = raw + ".." + sup;
      }
      var e = { raw: cut(raw, 40) };
      var rng = /^([A-Za-z0-9_]+)\s*=\s*([^,{}]+?)\s*(?:\\to|->|to)?\s*([^,{}]+?)$/
        .exec(raw.replace(/\\ldots|\\cdots/g, "to"));
      var setm = /^([A-Za-z0-9_]+)\s*\\in\s*(.+)$/.exec(raw);
      if (!raw) { e.index = ""; e.kind = "unbounded"; e.needs = "an explicit index set"; }
      else if (setm) { e.index = setm[1]; e.kind = "set"; e.set = norm(setm[2]); e.needs = "the size of " + norm(setm[2]); }
      else if (rng) {
        e.index = rng[1]; e.lo = norm(rng[2]); e.hi = norm(rng[3]);
        var ln = Number(e.lo), hn = Number(e.hi);
        e.kind = (isFinite(ln) && isFinite(hn)) ? "numeric" : "symbolic";
        if (e.kind === "symbolic") e.needs = "a value for " + (/^[A-Za-z0-9_]+$/.test(e.hi) ? e.hi : e.hi.slice(0, 20));
      } else if (/^[A-Za-z0-9_]+$/.test(raw)) { e.index = raw; e.kind = "unbounded"; e.needs = "the count of " + raw; }
      else { e.index = ""; e.kind = "unparsed"; e.needs = "an index bound readable as i=lo..hi or i\\in S"; }
      out.push(e);
    }
    return out;
  }

  /* Pull `\min_{...}` / `\max_{...}` / `\arg\min_{x}` out of the front of a stretch of TeX and report
     the direction they declared. The binder is a QUANTIFIER over an objective, not a function call, so
     removing it here is what lets the reader see `c^{\top}x` as an expression instead of `min(...)`. */
  var BINDER_HEAD = /^\s*\\(?:arg\s*)?(min|max)(?:\s*\^\{[^{}]*\})?\s*_\{([^{}]*)\}\s*|^\s*\\(?:arg\s*)?(min|max)\s*_([A-Za-z0-9])/;
  function liftBinder(chunk) {
    var t = str(chunk), m = BINDER_HEAD.exec(t);
    if (!m) return { rest: t, direction: "", binder: "" };
    var dir = (m[1] || m[3] || "").toLowerCase();
    var binder = norm(m[2] != null ? m[2] : (m[4] || ""));
    return { rest: t.slice(m[0].length), direction: dir, binder: binder };
  }

  function readStatement(tex) {
    var IL = U.IngestLatex;
    var t = str(tex).replace(/\s+/g, " ").trim();
    if (!t || !IL) return { ok: false, error: "empty statement or IngestLatex not loaded" };
    /* one marker per structural word, then a depth-aware split */
    t = t.replace(/\\(?:text|textrm|textit|textsf|mathrm|mbox|operatorname)\s*\{\s*(?:s\.?\s*t\.?|subject\s+to|such\s+that)\s*\}/gi, "@@ST@@");
    var halves = t.split("@@ST@@"), parts = halves.filter(function (x) { return x.trim(); });
    var directions = [], binders = [], rows = [], notes = [], nested = [], domains = [];
    function readStretch(seg, role) {
      var lf = liftBinder(seg);
      if (lf.direction) {
        directions.push(lf.direction);
        splitBinder(lf.binder).forEach(function (d) { binders.push(d); });
      } else if (/\\(?:min|max)\b/.test(seg)) {
        notes.push("a \\min/\\max that is not a leading binder was left inside the expression: " + cut(seg, 60));
      }
      depth0Split(lf.rest).forEach(function (piece) {
        /* `\ ` is an explicit-space command, not punctuation: France writes `\min_x\ 3x_1 ...`, so every
           chunk arrives wrapped in them. Leaving a leading `\ ` in place made the domain regex — which
           anchors on a letter — miss `x \in \mathbb{R}` entirely and report R as a parameter needing a value. */
        /* Strip only explicit spacing (`\ `, `~`, comma), never a command leading backslash: the old
   `[\\~,]` class turned `\sum_g` into the product `s*u*m_g` before the reader saw it. */
var pt = norm(piece).replace(/^(?:\\\s|~|,)+/g, "").replace(/(?:\\\s|~|,)+$/g, "").trim();
        if (!pt) return;
        /* `Q(x,s) = \min_{y_s} q_s^T y_s` is a NESTED problem: an optimisation living inside a definition.
           Its binder is not a top-level decision and its row is not a constraint — flattening it produced
           P0 with two "decisions" (x and y_s) and an optimum of 0 for a problem whose recourse term was
           never modelled. Kept aside and named. */
        /* `x \in \mathbb{R}` declares the DOMAIN of a decision; `0 \le x \le 4` is a row. Read as a row,
           \mathbb{R} becomes a parameter named R that bind() then demands a value for — a data gap
           invented out of a type annotation, and one that silently replaced the author's freedom with the
           engine's x >= 0. */
        var dm = /^([A-Za-z][A-Za-z0-9_]*)\s*\\in\s*(.+)$/.exec(pt);
        if (dm && !/[<>]/.test(dm[2])) {
          domains.push({ name: norm(dm[1]).replace(/[{}^$]/g, ""), tex: cut(pt, 70),
            domain_tex: norm(dm[2]).slice(0, 40) });
          return;
        }
        var nb = /=(?![=>])\s*\\(?:arg\s*)?(?:min|max)/.test(pt);
        if (nb) {
          nested.push({ tex: cut(pt, 140), binder: (/(?:min|max)\s*_\{?([A-Za-z0-9_{|\\}]+)/.exec(pt) || [])[1] || "" });
          notes.push("nested optimisation left unmodelled: " + cut(pt, 90));
          return;
        }
        rows.push({ tex: pt, role: role, eqs: IL.equations(pt, {}) });
      });
    }
    readStretch(parts[0] || "", "objective");
    for (var i = 1; i < parts.length; i++) readStretch(parts[i], "constraint");
    var dir = directions.length ? (directions.indexOf("max") >= 0 ? "maximise" : "minimise") : "";
    return { ok: true, directions: directions, binders: binders, rows: rows, notes: notes, nested: nested,
      domains: domains,
      direction: dir, index_spaces: indexSpaces(t) };
  }

  /* A row is handed to the same canonicaliser as before, but the row's own TeX is read with the binder
     already removed, so `0*` never appears. Where the bank still reports a collapsed objective, the
     disagreement is recorded rather than averaged away. */
  function bankCrossCheck(rows, records) {
    var bySrc = Object.create(null);
    (records || []).forEach(function (r) { if (r && r.lhs) bySrc[norm(r.lhs).slice(0, 60)] = r; });
    var collapsed = 0;
    (records || []).forEach(function (r) { if (/^0\s*\*/.test(norm(r.lhs))) collapsed++; });
    return { bank_records: (records || []).length, bank_collapsed_objectives: collapsed,
      note: collapsed
        ? collapsed + " bank row(s) carry a reader-collapsed `0*` objective; the schema uses the statement instead"
        : "bank rows and statement agree on the objective's shape" };
  }

  /* ------------------------------------------------------------------ lift */
  function lift(problem, opts) {
    opts = opts || {};
    var sy = S();
    if (!sy) return { ok: false, error: "U.Symbolic not loaded" };
    /* callers pass a count by mistake: problems.top carries `records: 12`, the merge carries the rows.
       A TypeError in a report layer is worse than an honest error string, because it kills the whole panel. */
    var rawRecs = Object.prototype.toString.call(opts.records) === "[object Array]" ? opts.records : [];
    var recs = rawRecs.filter(function (r) { return r && (r.lhs || r.rhs || r.tex); });
    if (!recs.length) return { ok: false, error: "no relation records to lift" };
    var decList = [], seenDec = Object.create(null);
    function addDec(d, where) {
      if (!d || !d.name || seenDec[d.name]) return;
      seenDec[d.name] = 1;
      decList.push({ name: d.name, declared_in: where, tex: d.tex, domain_tex: d.domain_tex || "" });
    }
    /* the statement is the source of rows; the bank records only supply provenance and a cross-check */
    var stmtTex = norm(str(opts.statement || ""));
    if (!stmtTex) {
      var byTex = Object.create(null);
      recs.forEach(function (r) { var t = norm(str(r.tex)); if (t) byTex[t] = (byTex[t] || 0) + 1; });
      var texes = Object.keys(byTex).sort(function (a, b) { return byTex[b] - byTex[a] || cmpText(a, b); });
      stmtTex = texes.length === 1 ? texes[0] : (texes[0] || "");
    }
    var st = stmtTex ? safe(function () { return readStatement(stmtTex); }) : { ok: false, value: null };
    var stmt = st.ok && st.value && st.value.ok ? st.value : null;
    var source = stmt && (stmt.rows || []).length ? "statement" : "bank";
    var stmtDomains = (stmt && stmt.domains) || [];
    /* A binder that stands behind `= \min_{...}` belongs to a NESTED program, not to this one. The bank's
       tex repeats the whole statement on every record, so scanning it for binders reported P0's recourse
       variable y_s as a top-level decision and let the master rows be solved as if the sub-problem
       implied nothing. The statement's own leading binder list is authoritative; bank binders are kept
       only when they are not nested. */
    var nestedNames = Object.create(null);
    ((stmt && stmt.nested) || []).forEach(function (n) {
      splitBinder(n.binder).forEach(function (d) { if (d.name) nestedNames[d.name] = 1; });
    });
    recs.forEach(function (r) {
      binderGroups(str(r.tex)).forEach(function (g) {
        splitBinder(g.raw).forEach(function (d) { if (!nestedNames[d.name]) addDec(d, str(r.id)); });
      });
      if (stmt) stmt.binders.forEach(function (b) { addDec(b, "statement"); });
    });
    /* One template is restated by every node that carries it (P0: 392 records over 152 nodes). Those are
       the SAME row, so the schema is built over distinct statements and keeps the copy count as evidence.
       Lifting all 392 would report a problem with 280 objective rows, which is an artefact of how the atlas
       duplicates a template, not a property of the problem. */
    var seenRow = Object.create(null), unique = [];
    function pushEntry(rec, role) {
      var key = norm(str(rec.lhs)) + " " + norm(str(rec.op)) + " " + norm(str(rec.rhs));
      var e = seenRow[key];
      if (e) { e.copies++; e.nodes[str(rec.node)] = 1; return; }
      e = { record: rec, role: role, copies: 1, nodes: Object.create(null) };
      e.nodes[str(rec.node)] = 1;
      seenRow[key] = e;
      unique.push(e);
    }
    if (source === "statement") {
      stmt.rows.forEach(function (row) {
        (row.eqs || []).forEach(function (eq) {
          pushEntry({ id: "stmt-" + unique.length, node: str(recs[0] && recs[0].node),
            lhs: eq.lhs, rhs: eq.rhs, op: eq.op, kind: eq.kind, tex: row.tex,
            model_role: row.role, verdict: (eq.diagnostics || []).length ? "reader_notes" : "",
            reasons: (eq.diagnostics || []).map(function (d) { return d.code; }), part: null },
            row.role === "objective" && /min|max/.test(str(row.tex)) ? "objective" : row.role);
        });
      });
    } else {
      recs.forEach(function (r) {
        pushEntry(r, /objective/.test(str(r.model_role).toLowerCase()) ? "objective" :
          /constraint/.test(str(r.model_role).toLowerCase()) ? "constraint" : "equation");
      });
    }
    var rows = [], unresolved = 0, indexSums = 0, nonlinear = 0, parameterOnly = 0,
        objectives = 0, fragments = 0;
    unique.forEach(function (entry) {
      var r = entry.record;
      /* measured over 1477 France problem records: model_role is only ever "problem objective" (791)
         or "problem constraint" (686). Matching the bare word would map "problem objective" to
         constraint via kind, so the role is read from the prefix and kind is only a fallback. */
      var role = entry.role || str(r.model_role) || "equation";
      if (role === "objective") objectives++;
      var row = analyzeRow(r, decList, role);
      row.copies = entry.copies;
      row.node_count = Object.keys(entry.nodes).length;
      if (row.kind === "unresolved") unresolved++;
      else if (row.kind === "fragment") fragments++;
      else if (row.kind === "index-sum") indexSums++;
      else if (row.kind === "nonlinear") nonlinear++;
      else if (row.kind === "identity" || row.kind === "parameter-bound") parameterOnly++;
      rows.push(row);
    });
    /* The binder names the decision conceptually (`\min_{\Delta P^g}` reads as "DeltaPg") but the engine
       needs a column per symbol the rows actually carry (`Delta_P_g`, or `x_1` and `x_2` where the
       statement writes min_x). Slots are therefore harvested from the rows and tagged with the binder
       they answer; a binder token with no row behind it stays visible as unreferenced_binders instead of
       silently becoming a decision variable with no coefficients. */
    var slots = Object.create(null);
    rows.forEach(function (r) {
      (r.decisions || []).forEach(function (d) {
        var e = slots[d] || (slots[d] = { name: d, rows: 0, binders: Object.create(null), tiers: Object.create(null), domains: [] });
        e.rows += r.copies || 1;
        var src = r.coeff_src && r.coeff_src[d];
        if (!src) return;
        if (src.binder) {
          e.binders[src.binder] = 1;
          var declared0 = null;
          decList.forEach(function (dd) { if (dd.name === src.binder) declared0 = dd; });
          if (declared0 && declared0.domain_tex) (e.domains || (e.domains = [])).push(declared0.domain_tex);
          /* `x \in \mathbb{R}` names the whole vector while every row says x_1, x_2 …: the prefix rule
             that matches a binder to a symbol carries the declared domain along with it. */
        }
        if (src.tier) e.tiers[src.tier] = 1;
      });
    });
    /* A domain written as its own line (`x \in \mathbb{R}`, `x_i \in \{0,1\}`) must reach the slot whether
       or not a binder also named it — a symbol that appears only through a prefix tier (`x_1` under `x`)
       is exactly the case where the annotation is the sole evidence of the domain. */
    Object.keys(slots).forEach(function (d) {
      var e = slots[d];
      (stmtDomains || []).forEach(function (dd) {
        if (!dd.domain_tex) return;
        if (dd.name === d || d.indexOf(dd.name + "_") === 0 || dd.name.indexOf(d + "_") === 0) {
          (e.domains || (e.domains = [])).push(dd.domain_tex);
        }
      });
    });
    var decisions = Object.keys(slots).sort(cmpText).map(function (k) {
      var e = slots[k];
      return { name: k, rows_touching: e.rows, binders: Object.keys(e.binders).sort(cmpText),
        tiers: Object.keys(e.tiers).sort(cmpText), domains: uniq(e.domains || []),
        domain_hint: domainHint(rows, k) };
    });
    /* the domain written in the binder group (`x \in \{0,1\}`, `\Delta P^g \in \R`) is the strongest
       evidence the statement carries; fragments of a split `x_i \in \{0,1\}` corroborate it */
    var fragSymbols = uniq(rows.filter(function (r) { return r.kind === "fragment"; })
      .map(function (r) { return (r.symbols || [])[0]; }));
    var declared = decList.map(function (d) { return d.name; });
    var unreferenced = declared.filter(function (n) {
      return !decisions.some(function (d) { return d.name === n || (d.binders || []).indexOf(n) >= 0; });
    });
    var params = uniq(rows.reduce(function (a, r) { return a.concat(r.params || []).concat(r.needs_params || []); }, []));
    var copies = rows.reduce(function (a, r) { return a + (r.copies || 1); }, 0);
    var sums = [];
    rows.forEach(function (r) { (r.sum_structures || []).forEach(function (s) { sums.push({ record: r.record, index: s.index, from: s.from, to: s.to, decision: s.decision }); }); });
    return {
      schema: "u3ve.problemlift/1.0", ok: true, copies: copies,
      problem: str(problem && problem.id || ""), class: str(problem && problem.class || ""),
      direction: (stmt && stmt.direction) || str(problem && problem.direction || "minimise"),
      decisions: decisions, rows: rows,
      declared_decisions: declared, unreferenced_binders: unreferenced,
      /* a domain written as its own line survives even when the decision it qualifies is hidden inside an
         unexpanded sum (`x_i \in \{0,1\}` with `\sum_i` over an unbounded index): drop it here and run()
         could offer a continuous relaxation of what the author declared to be an integer program */
      declared_domains: (stmtDomains || []).map(function (dd) {
        return { name: dd.name, domain: dd.domain_tex, tex: dd.tex };
      }),
      provenance: {
        source: source, statement: cut(stmtTex, 220),
        direction: (stmt && stmt.direction) || "",
        notes: (stmt && stmt.notes) || [],
        nested: (stmt && stmt.nested) || [],
        index_spaces: (stmt && stmt.index_spaces) || [],
        cross: bankCrossCheck(rows, recs)
      },
      counts: { records: rows.length, records_declared: recs.length, objectives: objectives,
        linear: rows.filter(function (r) { return r.kind === "linear"; }).length,
        index_sums: indexSums, nonlinear: nonlinear, unresolved: unresolved, parameter_only: parameterOnly,
        fragments: fragments },
      parameters: params, index_sums: sums, fragment_symbols: fragSymbols,
      blockers: (function () {
        var b = [];
        if (!decisions.length) b.push({ gap: "no-decision", why: "no binder reached the reader, so no variable is declared a choice" });
        if (!objectives) b.push({ gap: "no-objective", why: "rows bound a feasible set but nothing is being optimised" });
        if (indexSums) {
          var spaces = (stmt && stmt.index_spaces) || [];
          var named = spaces.filter(function (x) { return x.kind !== "numeric"; });
          b.push({ gap: "index-space",
            why: indexSums + " row(s) hide a sum over " + (named.length
              ? named.map(function (x) { return x.raw + " (" + x.needs + ")"; }).join(", ")
              : "an index set the atlas does not enumerate") +
              " — the reader's default bound of 24 is an invention, so the sum is not expanded",
            fix: named.length
              ? "declare the size of " + uniq(named.map(function (x) { return x.index || x.raw; })).join(", ") + " (a dataset length is enough)"
              : "give the sum explicit bounds" });
        }
        if (unresolved) b.push({ gap: "unparsable-rows", why: unresolved + " row(s) the reader could not turn into algebra (spec_only / lost braces)" });
        if (nonlinear) b.push({ gap: "nonlinear-rows", why: nonlinear + " row(s) carry a norm, a power or an opaque atom: not LP as stated" });
        if (params.length) b.push({ gap: "unbound-parameters", why: params.length + " parameter(s) named without a value", names: params.slice(0, 24) });
        return b;
      })(),
      structure_ready: !unresolved && !nonlinear && !indexSums && decisions.length > 0 && objectives > 0,
      explain: ""
    };
  }

  /* ------------------------------------------------------------------ bind */
  function bind(schema, bindings) {
    if (!schema || !schema.ok) return { ok: false, error: "no schema" };
    bindings = bindings || {};
    var sy = S(), missing = [], rejected = [], bound = Object.create(null);
    (schema.parameters || []).forEach(function (p) {
      if (!(p in bindings)) { missing.push(p); return; }
      var r = ratFromValue(bindings[p]);
      if (!r.ok) { rejected.push({ name: p, why: r.why }); return; }
      bound[p] = r.rat;
    });
    var holes = [];
    (schema.rows || []).forEach(function (row) {
      if (row.kind !== "linear") return;
      (row.decisions || []).forEach(function (d) {
        var src = row.coeff_src && row.coeff_src[d];
        if (!src) return;
        (src.params || []).forEach(function (p) { if (!(p in bound)) holes.push({ record: row.record, decision: d, parameter: p }); });
      });
      (row.constant_params || []).forEach(function (p) { if (!(p in bound)) holes.push({ record: row.record, decision: null, parameter: p }); });
    });
    var unresolvedCount = missing.length + rejected.length + holes.length;
    return {
      schema: "u3ve.problemlift.prepared/1.0", ok: unresolvedCount === 0,
      problem: schema.problem, direction: schema.direction, class: schema.class,
      decisions: schema.decisions, rows: schema.rows,
      declared_domains: schema.declared_domains || [],
      bound: Object.keys(bound).map(function (k) { return { name: k, value: sy && sy.rtext ? sy.rtext(bound[k]) : str(ratNum(bound[k])), exact: true }; }),
      missing: missing.sort(cmpText), rejected: rejected, holes: holes.slice(0, 24),
      counts: { parameters: (schema.parameters || []).length, bound: Object.keys(bound).length,
        missing: missing.length, rejected: rejected.length, holes: holes.length },
      note: unresolvedCount
        ? unresolvedCount + " parameter binding(s) unresolved — the problem cannot be evaluated, and no value was invented for it"
        : "every parameter named by a row carries an exact rational: the problem is ready for the engine"
    };
  }

  /* ------------------------------------------------------------------ run */
  /* ------------------------------------------------------------------ run
     Engine contract, measured rather than assumed: U.SynthOptimize.linprog({c,A,b}) computes
     max c·x subject to A x <= b with x >= 0 and returns {ok, status, x, objective}. Three consequences,
     each handled here instead of being papered over:
       · it MAXIMISES — a minimisation is solved as max(-c·x) and the value is negated back;
       · a free decision (\Delta P^g \in \R, the France redispatch) cannot be forced nonnegative:
         inventing x >= 0 adds a constraint the author never wrote, so such columns are split into
         x+ - x- with both halves nonnegative, which is exact for a linear program;
       · an equality row is two inequalities; treating "=" as "<=" widens the feasible set and returns
         a confidently wrong optimum.
  */
  function domainOf(slot) {
    var ds = (slot.domains || []).concat([]);
    var hint = slot.domain_hint || "";
    if (hint === "discrete" || ds.some(function (d) { return /\{\s*0\s*,\s*1\s*\}|\\in\s*\\?\{?\s*0\s*,\s*1/.test(d); })) return "discrete";
    if (ds.some(function (d) { return /\\mathbb\{?\s*R|^\s*R\s*$|\\in\s*R/.test(d); })) return "free";
    if (ds.some(function (d) { return /\\ge\s*0|\\in\s*\[\s*0/.test(d); })) return "nonnegative";
    /* Nothing was declared. Nonnegativity is what the engine assumes silently; "free" is the weaker
       claim and the assumption is reported in `assumed` instead of being hidden inside an answer. */
    return "free";
  }

  function run(prepared, opts) {
    opts = opts || {};
    var sy = S(), Opt = U.SynthOptimize;
    if (!sy || !Opt) return { ok: false, gap: { gap: "no-engine", why: "U.Symbolic or U.SynthOptimize not loaded" } };
    if (!prepared || !prepared.rows) return { ok: false, gap: { gap: "no-prepared-schema", why: "run() takes bind() output" } };
    /* The lift output ALSO carries rows and decisions, so the check above does not prove bind() ran.
       Measured on the live France payload 2026-12-14: PL.run(lift) — skipping bind() — returned
       ok:true, status:"optimal", value:0 for a problem with 15 unbound parameters. A caller that wires
       the stages in the wrong order therefore gets a confident zero instead of an error, which is exactly
       the failure this whole layer exists to make impossible. bind() stamps a distinct schema id; demand it. */
    if (prepared.schema !== "u3ve.problemlift.prepared/1.0") {
      return { ok: false, gap: { gap: "not-prepared", why:
        "run() takes bind() output, not lift() output: skipping bind() would silently optimise a problem " +
        "whose parameters were never given values", got: prepared.schema } };
    }
    if (!prepared.ok) return { ok: false, gap: { gap: "unbound-parameters", why: prepared.note, missing: prepared.missing, holes: (prepared.holes || []).slice(0, 8) } };
    if (!Opt.linprog) return { ok: false, gap: { gap: "no-engine", why: "U.SynthOptimize.linprog is not loaded" } };
    var slots = prepared.decisions || [];
    /* the statement said "finite": any continuous answer from here on is a relaxation of the problem that
       was written, and the refusal must carry that label rather than leave it implied */
    var discreteDeclared = (prepared.declared_domains || []).filter(function (d) {
      return /\{?\s*0\s*,\s*1|\\mathbb\{Z\}|\\mathbb\{N\}|binary|integer/.test(str(d.domain));
    });
    if (!slots.length) {
      /* "no decision" is the wrong accusation when the decision is real but sealed inside an index sum:
         France's knapsack declares max_x and then every x_i sits under \sum_i. The gap that has to be
         named is the index space, because that is the thing a human must supply before any column exists. */
      var sumRows = (prepared.rows || []).filter(function (r) { return r.kind === "index-sum"; });
      var idx = uniq(sumRows.reduce(function (a, r) {
        return a.concat((r.sum_structures || []).map(function (x) { return x.index; }));
      }, []));
      return { ok: false, gap: { gap: sumRows.length ? "index-space" : "no-decision",
        why: sumRows.length
          ? "the decision appears only inside indexed sum(s) over " + (idx.length ? idx.join(", ") : "an unnamed index") +
            " — no concrete column exists to optimise until the index set is bound to a count"
          : "the schema declares no decision variable",
        fix: (sumRows.length ? "bind the index set (a dataset length or an explicit 0..N)"
          : "declare \\min_x or \\max_x in the statement") +
          (discreteDeclared.length ? " \u2014 and note " + discreteDeclared.map(function (d) { return d.name + " in " + d.domain; }).join(", ") +
            ": the statement declares a finite set, so relaxing it to a continuous LP answers a different question" : "") } };
    }

    var linear = (prepared.rows || []).filter(function (r) { return r.kind === "linear"; });
    var dropped = (prepared.rows || []).filter(function (r) { return r.kind !== "linear"; });
    /* P6 and P7 of the France corpus resolve to zero linear rows: every statement is an index-sum or a
       lost-brace fragment. Solving an empty system returns a confident answer to a question nobody asked. */
    if (!linear.length) return { ok: false, gap: { gap: "no-linear-rows",
      why: "all " + (prepared.rows || []).length + " row(s) of the lifted problem are " +
        uniq(dropped.map(function (r) { return r.kind; })).join("/") + " — nothing a linear engine can act on",
      rows: dropped.slice(0, 6).map(function (r) { return { record: r.record, kind: r.kind, reason: cut(r.reason, 90) }; }) } };

    var discrete = slots.filter(function (d) { return domainOf(d) === "discrete"; });
    if (discrete.length) return { ok: false, gap: { gap: "discrete-domain",
      why: discrete.map(function (d) { return d.name; }).join(", ") + " declared over a finite set " +
        "({0,1} reached us as reader fragments) — linprog is continuous, and its fractional optimum " +
        "would answer a different question than the one stated",
      fix: "hand the lifted schema to a branch-and-bound engine, or relax the domain and say so" } };

    var bmap = Object.create(null);
    (prepared.bound || []).forEach(function (b) { bmap[b.name] = b.value; });
    function coef(row, name) {
      var src = row.coeff_src && row.coeff_src[name];
      if (!src) return 0;
      var v = src.numbers && src.numbers.length ? parseFloat(src.numbers[0]) : 1;
      if (!isFinite(v)) v = 1;
      (src.params || []).forEach(function (p) { var x = parseFloat(bmap[p]); if (isFinite(x)) v *= x; });
      return v;
    }
    function rowConst(row) {
      var c = row.constant != null && row.constant !== "" ? parseFloat(row.constant) : 0;
      if (!isFinite(c)) c = 0;
      (row.constant_params || []).forEach(function (p) { var x = parseFloat(bmap[p]); if (isFinite(x)) c *= x; });
      return c;
    }

    /* columns: one per nonnegative decision, two per free decision (x+ - x-, both >= 0) */
    var cols = [], colOf = Object.create(null);
    slots.forEach(function (d) {
      var dom = domainOf(d);
      if (dom === "free") {
        colOf[d.name] = { plus: cols.length, minus: cols.length + 1, free: true };
        cols.push({ name: d.name + "+", of: d.name, sign: 1 });
        cols.push({ name: d.name + "-", of: d.name, sign: -1 });
      } else {
        colOf[d.name] = { plus: cols.length, minus: null, free: false };
        cols.push({ name: d.name, of: d.name, sign: 1 });
      }
    });
    var assumed = slots.filter(function (d) { return !d.domains || !d.domains.length; })
      .map(function (d) { return { name: d.name, domain: "free (split into x+ - x-)",
        why: "the statement names no domain, and the engine's silent x>=0 would be an invented constraint" }; });

    var objective = linear.filter(function (r) { return r.role === "objective"; });
    var cons = linear.filter(function (r) { return r.role !== "objective"; });
    /* An earlier draft fell back to "optimise the first constraint" when no objective row survived.
       On the France redispatch that returned value -2 for a problem whose goal is a sum still hidden
       behind an index: an answer to a question nobody asked, labelled optimal. A missing objective is a
       property of the statement, so it is named instead of being filled in. */
    if (!objective.length) {
      var lostObj = (prepared.rows || []).filter(function (r) { return r.role === "objective" && r.kind !== "linear"; });
      return { ok: false, gap: { gap: "no-optimisable-objective",
        why: lostObj.length
          ? "the objective row is " + uniq(lostObj.map(function (r) { return r.kind; })).join("/") +
            " — " + cut(String((lostObj[0] || {}).reason || ""), 140)
          : "the lifted statement carries no row marked objective",
        fix: "bind the index space or supply the missing terms; a feasible set alone is not a decision" } };
    }

    var objConst = 0;
    objective.forEach(function (r) { objConst += rowConst(r); });
    var cvec = cols.map(function (col) {
      var s = 0;
      objective.forEach(function (r) {
        if (!r.decisions || r.decisions.indexOf(col.of) < 0) return;
        s += coef(r, col.of) * col.sign;
      });
      return s;
    });
    /* linprog maximises; a stated minimisation is solved as the max of the negated objective */
    var minimise = prepared.direction !== "maximise";
    var A = [], lh = [], rowMeta = [];
    cons.forEach(function (r) {
      var v = cols.map(function (col) {
        if (!r.decisions || r.decisions.indexOf(col.of) < 0) return 0;
        return coef(r, col.of) * col.sign;
      });
      /* the row was normalised to lhs-rhs, so it reads  Σ a·d + k  {<=,>=,=}  0. Handing linprog the
         wrong sign here is silent and confident: with `<=` mapped to b=+k the France bounds asked for
         x1+x2 <= -10 instead of >= 10, and the solver still returned "optimal". */
      var k = rowConst(r);
      if (r.op === "=") {
        A.push(v); lh.push(-k); rowMeta.push({ record: r.record, op: "=", side: "at-most" });
        A.push(v.map(function (x) { return -x; })); lh.push(k); rowMeta.push({ record: r.record, op: "=", side: "at-least" });
        return;
      }
      if (r.op === ">=" || r.op === ">") { A.push(v.map(function (x) { return -x; })); lh.push(k); }
      else { A.push(v); lh.push(-k); }
      rowMeta.push({ record: r.record, op: r.op, side: "single" });
    });

    var res = safe(function () { return Opt.linprog({ c: cvec.map(function (v) { return minimise ? -v : v; }), A: A, b: lh }); });
    if (!res.ok) return { ok: false, gap: { gap: "engine-threw", why: res.error } };
    var out = res.value || {};
    if (!out.ok) return { ok: false, gap: { gap: "engine-refused", why: "linprog returned status " + str(out.status),
      detail: { status: out.status, phase1: out.phase1, iterations: out.iterations },
      hint: /infeasible|phase1/.test(str(out.status))
        ? "the stated rows cannot all hold — the feasible set is empty as written, which is a finding about the model, not a numerical failure"
        : "the objective is unbounded over the rows as stated: a missing bound, not a solver fault" } };
    var x = out.x || [];
    var active = [], residuals = [];
    cons.forEach(function (r) {
      var lhs = 0;
      (r.decisions || []).forEach(function (d) { lhs += coef(r, d) * ((x[colOf[d].plus] || 0) - (colOf[d].minus != null ? (x[colOf[d].minus] || 0) : 0)); });
      var k = rowConst(r);
      var slack = lhs + k;
      residuals.push({ record: r.record, op: r.op, lhs: roundish(lhs), rhs: roundish(-k), slack: roundish(slack) });
      if (Math.abs(slack) < 1e-9) active.push(r.record);
    });
    var value = out.objective != null ? (minimise ? -out.objective : out.objective) : null;
    return {
      ok: true,
      status: out.status || "solved", iterations: out.iterations,
      direction: minimise ? "minimise" : "maximise",
      value: value == null ? null : roundish(value + objConst),
      objective_constant: roundish(objConst),
      x: slots.map(function (d) {
        var c = colOf[d.name];
        var val = (x[c.plus] || 0) - (c.minus != null ? (x[c.minus] || 0) : 0);
        return { name: d.name, value: roundish(val), split: c.minus != null };
      }),
      active: active, residuals: residuals.slice(0, 16),
      assumed: assumed, columns: cols.length,
      rows_used: linear.length, rows_dropped: dropped.length,
      dropped: dropped.slice(0, 8).map(function (r) { return { record: r.record, kind: r.kind, reason: cut(r.reason, 90) }; }),
      note: dropped.length
        ? "answer covers " + linear.length + " linear row(s); " + dropped.length + " row(s) are " +
          uniq(dropped.map(function (r) { return r.kind; })).join("/") + " and were left out rather than approximated"
        : "all rows of the lifted problem are linear and were solved together"
    };
  }

  function explain(schema) {
    if (!schema || !schema.ok) return "problem lift failed: " + str(schema && schema.error);
    var c = schema.counts;
    return "lifted " + schema.problem + " (" + (schema.class || "LP") + "): " +
      (schema.decisions || []).map(function (d) { return d.name; }).join(", ") + " — " +
      c.objectives + " objective row(s), " + c.linear + " linear, " + c.index_sums + " index-sum, " +
      c.nonlinear + " nonlinear, " + c.unresolved + " unparsable; " +
      (schema.parameters || []).length + " parameter(s) to bind" +
      (schema.structure_ready ? "; structure ready, waiting for numbers" : "; structure incomplete");
  }

  U.ProblemLift = {
    VERSION: VERSION, lift: lift, bind: bind, run: run, explain: explain,
    _internal: { binderGroups: binderGroups, splitBinder: splitBinder, matchDecision: matchDecision,
      analyzeRow: analyzeRow, ratFromValue: ratFromValue, readStatement: readStatement,
      liftBinder: liftBinder, depth0Split: depth0Split, indexSpaces: indexSpaces }
  };
})(typeof window !== "undefined" ? window : globalThis);
