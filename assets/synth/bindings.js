/* U3VE index↔series binding (v14).
   The missing link between a formula bank and a data bank.

   An atlas formula says  E = sum(t, 0, 23, P_t * dt)  and the atlas dataset says
   P_t = [12, 14, 9, …]. Nothing in the existing pipeline joins them: the sum needs a
   bound, the indexed symbol needs a value per index. This module performs that join
   deterministically and reports exactly which symbols were fed by data.

   Rules (all explicit, nothing invented):
   - A dataset row length defines a natural index range for that dataset.
   - An indexed symbol  P_t  binds to a dataset whose id/title matches P (fuzzy, recorded).
   - A sum bound  t  is taken from (in order): explicit numeric bound, bound symbol already
     in scope, the length of the widest dataset referenced inside the body.
   - If a binding cannot be resolved, it is listed as unresolved — never guessed. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function norm(s) {
    return String(s == null ? "" : s)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }
  /* base name of an indexed symbol: "P_t" -> "P", "eta_rt" -> "eta" */
  function baseOf(sym) {
    var i = String(sym).indexOf("_");
    return i > 0 ? String(sym).slice(0, i) : String(sym);
  }

  /* Which index letters appear in a source string as suffixes of variables? */
  function indicesOf(src) {
    var found = Object.create(null), out = [];
    String(src || "").replace(/([A-Za-z][A-Za-z0-9]*)_([A-Za-z][A-Za-z0-9]*)/g, function (_m, base, idx) {
      if (idx.length <= 2 && !found[idx]) { found[idx] = 1; out.push(idx); }
      return _m;
    });
    return out;
  }

  /* Build the index -> dataset candidates map from a payload's series list. */
  function valuesOf(s) {
    if (Array.isArray(s.values)) return s.values;
    /* atlas dataset shape: { id, title, x: [...], series: [{ data: [...] }] } */
    if (Array.isArray(s.series) && s.series.length) {
      var first = s.series[0] || {};
      if (Array.isArray(first.data)) return first.data;
      if (Array.isArray(first.points)) return first.points.map(function (pt) { return pt && pt.v; });
    }
    if (Array.isArray(s.y) && Array.isArray(s.x) && !s.values) return s.y;
    return null;
  }

  function catalog(series) {
    var list = [];
    (series || []).forEach(function (s) {
      if (!s) return;
      var raw = valuesOf(s);
      if (!Array.isArray(raw)) return;
      var vals = raw.map(function (v) { return typeof v === "number" && isFinite(v) ? v : null; });
      if (!vals.some(function (v) { return v != null; })) return;
      list.push({
        id: String(s.id || ""),
        title: String(s.title || ""),
        /* an explicit symbol wins over name matching: the atlas already knows what a series is */
        symbol: s.symbol ? String(s.symbol) : "",
        base: s.base ? String(s.base) : (s.symbol ? baseOf(String(s.symbol)) : ""),
        index: s.index ? String(s.index) : "",
        unit: String(s.unit || (Array.isArray(s.series) && s.series[0] && s.series[0].unit) || ""),
        x: Array.isArray(s.x) ? s.x.slice() : (Array.isArray(s.years) ? s.years.slice() : null),
        values: vals,
        n: vals.length,
        key: norm((s.symbol || "") + " " + s.id + " " + s.title),
        /* whole words of that key. Matching a base name against a substring is not a match:
           "P" occurs inside "per", inside "power", inside any French region name, so a
           substring test binds every one-letter symbol to every dataset and the residual
           silently evaluates consumption against a temperature series. Tokens are the unit
           of evidence a name actually carries. */
        tokens: norm((s.symbol || "") + " " + s.id + " " + s.title).split(" ").filter(Boolean),
        declared: !!(s.symbol || s.base)
      });
    });
    return list;
  }

  /* Dimensional veto: only ever applied to an inferred (not declared) match, and only when BOTH
     sides state a unit. Refusing is cheaper than a plausible wrong number. */
  function unitVeto(sym, symbolTable, dataset, opts) {
    var NU = global.U3VE && global.U3VE.NexusUnits;
    if (!NU || !NU.dim || !dataset.unit) return null;
    var rec = symbolTable && (symbolTable[sym] || symbolTable[global.U3VE.Base ? global.U3VE.Base(sym) : sym.split("_")[0]]);
    var su = rec && rec.unit;
    if (!su) return null;
    var a = NU.parse(su), b = NU.parse(dataset.unit);
    if (!a || !a.ok || !b || !b.ok) return null;
    var da = a.unit.dim, db = b.unit.dim;
    var same = Object.keys(da).every(function (k) { return (da[k] || 0) === (db[k] || 0); });
    return same ? null : "unit-mismatch:" + su + " vs " + dataset.unit;
  }

  /* Bind indexed symbols of an expression to datasets. */
  function bind(src, cat, opts) {
    opts = opts || {};
    var idxs = indicesOf(src);
    var used = [], unresolved = [];
    var unitRejected = [];
    var scopeSeed = Object.create(null);
    var syms = opts.symbols || null;

    /* every symbol referenced */
    var syms = [];
    String(src).replace(/[A-Za-z][A-Za-z0-9_]*/g, function (m) {
      if (syms.indexOf(m) < 0) syms.push(m);
      return m;
    });

    syms.forEach(function (sym) {
      if (!/_/.test(sym)) return;               // plain parameter, not an indexed series
      var base = baseOf(sym), idx = sym.slice(base.length + 1);
      if (base.length < 1) return;
      var lb = base.toLowerCase();
      var best = null, bestScore = 0, how = "";
      cat.forEach(function (d) {
        var score = 0, via = "";
        /* exact declared symbol is the strongest possible evidence — no fuzzy guessing needed */
        if (d.symbol && String(d.symbol) === String(sym)) { score = 5; via = "declared-symbol"; }
        else if (d.base && String(d.base).toLowerCase() === lb) { score = 4; via = "declared-base"; }
        else if (d.tokens.indexOf(lb) >= 0) { score = 3; via = "name-token"; }
        if (score > bestScore) { bestScore = score; best = d; how = via; }
      });
      /* A name token is only evidence when the name is long enough to be a name. One letter is
         an index-quality token: any base of length 1 must be declared, never inferred, or the
         bank silently evaluates the wrong series. */
      if (how === "name-token" && lb.length < (opts.minTokenLength || 2)) { best = null; bestScore = 0; }
      if (best && bestScore >= (opts.minScore || 2)) {
        /* units are checked last: a declared symbol outranks them, a mismatched unit vetoes a guess */
        var um = unitVeto(sym, syms, best, opts);
        if (um && bestScore < 4) { unresolved.push(sym); unitRejected.push({ symbol: sym, dataset: best.id, reason: um }); return; }
        used.push({ symbol: sym, index: idx, dataset: best.id, n: best.n, score: bestScore, unit: best.unit, how: how });
        scopeSeed[sym] = { dataset: best.id, index: idx, values: best.values };
      } else {
        unresolved.push(sym);
      }
    });
    return { bindings: used, unresolved: uniq(unresolved), lengths: uniq(used.map(function (u) { return u.n; })),
      seed: scopeSeed, vetoes: unitRejected };
  }

  /* Resolve summation ranges: sum(i, lo, hi, body) where lo/hi may be symbols. */
  function ranges(src, bound, params) {
    var out = [];
    var re = /\b(sum|prod)\((\w+),([^,]+),([^,]+),/g, m;
    while ((m = re.exec(String(src)))) {
      var idx = m[2], lo = m[3].trim(), hi = m[4].trim();
      var res = { fn: m[1], index: idx, loRaw: lo, hiRaw: hi, lo: null, hi: null, how: "" };
      var numLo = isFinite(Number(lo)) ? Number(lo) : null;
      var numHi = isFinite(Number(hi)) ? Number(hi) : null;
      var widths = bound.lengths || [];
      var maxN = widths.length ? Math.max.apply(null, widths) : null;
      if (numLo !== null && numHi !== null) { res.lo = numLo; res.hi = numHi; res.how = "explicit"; }
      else if (numLo !== null && maxN !== null) { res.lo = numLo; res.hi = numLo + maxN - 1; res.how = "series-length"; }
      else if (params && params[hi] != null) { res.lo = numLo == null ? 0 : numLo; res.hi = Number(params[hi]); res.how = "parameter"; }
      else if (maxN !== null) { res.lo = numLo == null ? 0 : numLo; res.hi = res.lo + maxN - 1; res.how = "series-length"; }
      else { res.how = "unresolved"; }
      out.push(res);
    }
    return out;
  }

  /* Produce a scope builder: given an index value, returns the variable scope.
     For each bound symbol x_idx we set scope["x_idx"] = values[i] (0-based against the
     dataset), so a canonical sum(i,0,N-1,f_i) reads the series exactly. */
  function makeScoper(bound, opts) {
    opts = opts || {};
    var start = opts.indexStart == null ? 0 : opts.indexStart;
    return function (i, base) {
      var sc = Object.create(null);
      Object.keys(base || {}).forEach(function (k) { sc[k] = base[k]; });
      Object.keys(bound.seed).forEach(function (sym) {
        var b = bound.seed[sym];
        var pos = (i - start) | 0;
        var v = pos >= 0 && pos < b.values.length ? b.values[pos] : null;
        sc[sym] = v == null ? 0 : v;
      });
      if (Object.keys(bound.seed).length) sc[bound.index || "i"] = i;
      return sc;
    };
  }

  /* Evaluate one canonical equation over a dataset window and compare both sides.
     Returns the honest residual report — the point of the whole layer. */
  function checkEquation(lhs, rhs, cat, params) {
    var src = lhs + "||" + rhs;
    var E = global.Expr;
    if (!E || !E.tryCompile) return { ok: false, why: "expr-missing" };
    var l = E.tryCompile(lhs), r = E.tryCompile(rhs);
    if (!l.ok || !r.ok) return { ok: false, why: "compile", err: String(!l.ok ? l.error : r.error).slice(0, 90) };
    var b = bind(lhs + " " + rhs, cat);
    var rg = ranges(lhs + " " + rhs, b, params || {});
    var unresolvedRange = rg.filter(function (x) { return x.how === "unresolved"; });
    var base = params || {};
    var n = b.lengths.length ? Math.max.apply(null, b.lengths) : 0;
    if (rg.length) {
      var resolved = rg.filter(function (x) { return x.how !== "unresolved"; });
      if (resolved.length) n = Math.max(n, resolved[0].hi - resolved[0].lo + 1);
    }
    if (!n) {
      /* no series at all: evaluate once with parameters only (scalar check) */
      var v1 = l.fn(base), v2 = r.fn(base);
      if (!isFinite(v1) || !isFinite(v2)) return { ok: false, why: "not-finite", bindings: b.bindings };
      return { ok: Math.abs(v1 - v2) <= 1e-9 + 1e-6 * Math.abs(v2), lhs: v1, rhs: v2, n: 1, mode: "scalar", bindings: [], unresolved: b.unresolved };
    }
    var scoper = makeScoper({ seed: b.seed, lengths: b.lengths, index: (rg[0] && rg[0].index) || "i" }, { indexStart: rg[0] ? rg[0].lo : 0 });
    var worst = 0, evaluated = 0, skipped = 0;
    for (var i = 0; i < n; i++) {
      var sc = scoper(i + (rg[0] ? rg[0].lo : 0), base);
      var a, c;
      try { a = l.fn(sc); c = r.fn(sc); } catch (e) { skipped++; continue; }
      if (!isFinite(a) || !isFinite(c)) { skipped++; continue; }
      evaluated++;
      var rel = Math.abs(a - c) / (Math.abs(c) + 1e-9);
      if (rel > worst) worst = rel;
    }
    return {
      ok: evaluated > 0 && worst <= (params && params.tolerance != null ? params.tolerance : 1e-6),
      worstRel: worst, evaluated: evaluated, skipped: skipped, n: n,
      mode: "series", bindings: b.bindings, unresolved: b.unresolved,
      unresolvedRange: unresolvedRange.length
    };
  }

  /* Rewrite symbolic summation bounds into numbers taken from the bound series.
     Returns the rewritten source plus the audit trail of every substitution. */
  function resolveBounds(src, cat, opts) {
    opts = opts || {};
    var bound = cat && cat.bindings ? cat : bind(String(src), cat || [], opts);
    var rs = ranges(String(src), bound, opts.params);
    var text = String(src), notes = [];
    rs.forEach(function (r) {
      if (r.lo == null || r.hi == null) { notes.push({ index: r.index, how: "unresolved", loRaw: r.loRaw, hiRaw: r.hiRaw }); return; }
      var re = new RegExp("\\b(" + r.fn + ")\\(" + r.index + ",\\s*" + escapeRe(r.loRaw) + ",\\s*" + escapeRe(r.hiRaw) + ",");
      var before = text;
      text = text.replace(re, "$1(" + r.index + "," + r.lo + "," + r.hi + ",");
      notes.push({ index: r.index, fn: r.fn, from: r.loRaw + ".." + r.hiRaw, to: r.lo + ".." + r.hi, how: r.how, applied: text !== before });
    });
    return { expr: text, ranges: rs, notes: notes, bindings: bound.bindings, unresolved: bound.unresolved };
  }
  function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  /* strict numeric agreement used by every cross-check in this layer */
  function matches(a, b, tol) {
    if (typeof a !== "number" || typeof b !== "number" || !isFinite(a) || !isFinite(b)) return false;
    var t = tol == null ? 1e-6 : tol;
    return Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
  }

  function uniq(a) { var s = Object.create(null), o = []; (a || []).forEach(function (x) { if (x != null && !s[x]) { s[x] = 1; o.push(x); } }); return o; }

  /* Is  name_suffix  an indexed component or a decorated scalar?

     The atlas notation overloads the underscore: P_i means "component i of P", while p_bar is p̄,
     V_under is V̲ and Delta_E is ΔE — a bound, a floor, a difference, none of which is a series.
     Asking the user to confirm a dataset for every one of them buries the real question.
     Decidable evidence: an index letter is one that a sum/prod actually binds, or that a dataset
     declares. A suffix whose letters are all binders (ij, t, g) is an index; anything else (bar,
     under, tau, E) is a decoration. No dictionary of human names is needed, so it cannot drift. */
  function bindersOf(src) {
    var out = [];
    String(src || "").replace(/\b(?:sum|prod)\(\s*([A-Za-z][A-Za-z0-9]*)\s*,/g, function (_m, i) {
      if (out.indexOf(i) < 0) out.push(i); return _m;
    });
    return out;
  }
  /* The letters the source itself uses as indices: sum/prod binders plus every lowercase
     single-letter suffix. Lowercase matters: in power-system notation i, j, k, t, g, l, n, m
     number the components, while an uppercase suffix is a quantity (Delta_E, n_S_N). */
  function indexLetters(src, binders) {
    var out = (binders || []).slice();
    String(src || "").replace(/([A-Za-z][A-Za-z0-9]*)_([a-z])\b/g, function (_m, base, c) {
      if (out.indexOf(c) < 0) out.push(c); return _m;
    });
    return out;
  }
  function isIndexed(sym, binders, letters) {
    var name = String(sym), base = baseOf(name);
    if (base === name) return false;                      /* no underscore: a plain scalar */
    var suf = name.slice(base.length + 1);
    if (!suf) return false;
    /* an operator head means the underscore joins a compound quantity name, not an index */
    if (/^(Delta|Nabla|Phi|Psi|Theta|Omega|Gamma|Lambda|Sigma|Pi|Epsilon|alpha|beta|gamma|epsilon|lambda|mu|pi|phi|psi|omega|theta|rho|tau|sigma|eta|kappa|nu)$/i.test(base)) return false;
    var pool = letters && letters.length ? letters : (binders || []);
    if (suf.length === 1) return /^[a-z]$/.test(suf) && pool.indexOf(suf) >= 0;
    /* multi-index (P_ij) only when every letter is itself an index in this source */
    return /^[a-z]+$/.test(suf) && suf.split("").every(function (c) { return pool.indexOf(c) >= 0; });
  }
  /* Ranked binding proposals — evidence shown, decision left explicit.

     bind() only commits when the evidence is decisive (a declared symbol or base). Most atlas
     rows carry no symbol declaration, so the useful product is not a silent guess but a ranked
     list of candidates with the reason for each score: the user confirms one, and the confirmation
     becomes declared evidence for every later run. Nothing here estimates a value, so a wrong
     proposal costs a click, while a wrong silent binding costs a believable wrong number. */
  function propose(sym, cat, opts) {
    opts = opts || {};
    var base = baseOf(String(sym)), idx = String(sym).slice(base.length + 1);
    var lb = base.toLowerCase(), out = [];
    var symUnit = opts.units && opts.units[sym] || "";
    var symKind = opts.kinds && opts.kinds[sym] || "";
    (cat || []).forEach(function (d) {
      /* A series measures one quantity. Offering a MW row to a MWh, °C or €/MWh
         symbol is not a weak candidate, it is the wrong quantity: the panel then
         asked the reader to confirm seventeen bindings for one row. Dimension
         compatibility decides, and a discrete symbol takes no continuous row. */
      if (symKind === "binary" || symKind === "integer") return;
      if (symUnit && d.unit && !unitFits(d.unit, symUnit)) return;
      var score = 0, why = [];
      if (d.symbol && String(d.symbol) === String(sym)) { score += 6; why.push("declared symbol"); }
      if (d.base && String(d.base).toLowerCase() === lb) { score += 4; why.push("declared base"); }
      if (d.tokens && d.tokens.indexOf(lb) >= 0) { score += 3; why.push("name token"); }
      if (idx && d.index && String(d.index) === String(idx)) { score += 1; why.push("same index " + idx); }
      if (opts.series && d.id && opts.series.indexOf(d.id) >= 0) { score += 4; why.push("declared by node ds"); }
      if (opts.unit && d.unit && String(opts.unit) === String(d.unit)) { score += 2; why.push("unit " + d.unit); }
      else if (symUnit && d.unit && String(symUnit) === String(d.unit)) { score += 2; why.push("unit " + d.unit); }
      if (!score) return;
      out.push({ dataset: d.id, n: d.n, unit: d.unit, score: score, reasons: why,
                 lengthAgrees: opts.n == null ? null : (d.n === opts.n) });
    });
    out.sort(function (a, b) { return b.score - a.score || (a.dataset < b.dataset ? -1 : a.dataset > b.dataset ? 1 : 0); });
    return out;
  }

  function unitFits(a, b) {
    if (U.NexusUnits && U.NexusUnits.compatible) {
      try { return U.NexusUnits.compatible(a, b); } catch (e) {}
    }
    return String(a).toLowerCase() === String(b).toLowerCase();
  }

  /* Decide from proposals.

     "The node references this dataset" is scope evidence, not identity evidence: an OPF node points
     at one consumption row while its formulas mention p_t, q_t, s_i, E_i. Letting the single ds
     answer all four binds a storage symbol to a load series and produces a believable wrong number.
     So a row is committed only when it names itself (declared symbol/base, or a name token, or an
     agreeing unit); node scope only ranks candidates and is reported as needs_confirmation.
     A user confirmation turns needs_confirmation into a declared symbol — evidence becomes data once,
     and every later run is exact. */
  function decide(sym, cat, opts) {
    opts = opts || {};
    var list = propose(sym, cat, opts);
    if (!list.length) return { symbol: sym, bound: null, ambiguous: false, needs_confirmation: false, candidates: list };
    var top = list[0], tied = list.filter(function (x) { return x.score === top.score; });
    var identity = top.reasons.some(function (r) {
      return r === "declared symbol" || r === "declared base" || r === "name token" || /^unit /.test(r);
    });
    var scoped = top.reasons.indexOf("declared by node ds") >= 0;
    var commit = tied.length === 1 && (identity || (opts.allowScope && scoped));
    return { symbol: sym, bound: commit ? top.dataset : null,
             ambiguous: tied.length > 1,
             needs_confirmation: !commit && (tied.length > 1 || scoped),
             candidates: list.slice(0, 4) };
  }

  /* Confirmation ledger: the one place where a judgement becomes evidence.

     A proposal the user accepts must never be re-guessed on the next run. The ledger is a plain
     map  symbol -> dataset id; applying it rewrites the catalog rows to carry a declared symbol,
     so the ordinary declared path (score 5) commits the binding from then on, deterministically,
     with no fuzzy matching left in the loop. It is data, not code: it can be shipped, reviewed,
     and versioned with the atlas. */
  function applyLedger(cat, ledger) {
    if (!ledger) return cat || [];
    var out = [];
    (cat || []).forEach(function (d) {
      var hit = null;
      Object.keys(ledger).forEach(function (sym) {
        if (String(ledger[sym]) !== String(d.id)) return;
        if (!hit) hit = sym;
      });
      if (!hit) { out.push(d); return; }
      var copy = Object.assign({}, d);
      copy.symbol = copy.symbol || hit;
      copy.base = copy.base || baseOf(hit);
      copy.index = copy.index || String(hit).slice(copy.base.length + 1);
      copy.declared = true;
      copy.confirmed = true;
      copy.tokens = norm((copy.symbol || "") + " " + d.id + " " + (d.title || "")).split(" ").filter(Boolean);
      out.push(copy);
    });
    return out;
  }
  /* Turn a confirmed decision into a ledger entry the atlas can persist. */
  function confirm(ledger, sym, datasetId) {
    var out = Object.assign({}, ledger || {});
    out[String(sym)] = String(datasetId);
    return out;
  }

  /* Bind a whole bank at once: this is a matching problem, not N independent argmaxes.

     Asked per symbol, every one of p_t, q_t, u_t, x_t picks the single row the node declared,
     and the bank ends up evaluating consumption, price and outage on one identical series — the
     same wrong-number failure as substring matching, only better dressed. A row answers for one
     indexed family. So: rank every (symbol, dataset) pair by evidence, take the best pairs first,
     let a dataset serve one symbol per index, and report what is left as a question.
     Deterministic: scores break ties by dataset id, never by insertion order. */
  function plan(symbols, cat, opts) {
    opts = opts || {};
    var per = (symbols || []).map(function (sym) { return { symbol: sym, d: decide(sym, cat, opts) }; });
    var pairs = [];
    per.forEach(function (r) {
      (r.d.candidates || []).forEach(function (c) {
        pairs.push({ symbol: r.symbol, dataset: c.dataset, score: c.score, reasons: c.reasons });
      });
    });
    pairs.sort(function (a, b) { return b.score - a.score || cmpText(a.symbol, b.symbol) || cmpText(a.dataset, b.dataset); });
    var usedSym = Object.create(null), usedDs = Object.create(null), bound = [];
    pairs.forEach(function (pr) {
      if (usedSym[pr.symbol]) return;
      /* one dataset may serve one family per index; a genuinely different index is a different family */
      var key = pr.dataset;
      if (usedDs[key] && !opts.allowReuse) return;
      var self = per.filter(function (r) { return r.symbol === pr.symbol; })[0];
      if (self && self.d.bound && self.d.bound !== pr.dataset) return;   /* declared evidence wins */
      /* Ambiguity is NOT a licence to commit. The clause this replaces read `!self.d.ambiguous`, which
         let any tied pair through — and a tie is exactly the case decide() refused, so node scope reached
         the ledger by the back door: measured on France 2026-12-14, plan() silently bound A_s, C_i and
         DeltaP_under to climate/consumption rows whose only reason was "declared by node ds", while
         decide(..., allowScope:false) correctly returned bound=null for every one of them.
         Global matching may break a tie that per-symbol matching cannot see, but only when the pair
         carries identity evidence (declared symbol/base, a name token, a unit) or the caller explicitly
         asked for scope-based binding. */
      if (self && !self.d.bound) {
        var identity = pr.reasons.some(function (r) {
          return r === "declared symbol" || r === "declared base" || r === "name token" || /^unit /.test(r);
        });
        var scoped = opts.allowScope && pr.reasons.indexOf("declared by node ds") >= 0;
        if (!identity && !scoped) return;
      }
      usedSym[pr.symbol] = 1; usedDs[key] = 1;
      bound.push({ symbol: pr.symbol, dataset: pr.dataset, score: pr.score, reasons: pr.reasons });
    });
    bound.sort(function (a, b) { return cmpText(a.symbol, b.symbol); });
    var open = per.filter(function (r) { return !usedSym[r.symbol]; }).map(function (r) {
      return { symbol: r.symbol, ambiguous: r.d.ambiguous,
               needs_confirmation: true, candidates: (r.d.candidates || []).slice(0, 3) };
    });
    return { bound: bound, unresolved: open };
  }
  function cmpText(a, b) { return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0; }

  U3VE_Bindings();
  function U3VE_Bindings() {
    U.Bindings = { catalog: catalog, bind: bind, propose: propose, decide: decide, bindersOf: bindersOf, isIndexed: isIndexed, indexLetters: indexLetters, applyLedger: applyLedger, confirm: confirm, plan: plan, ranges: ranges, indicesOf: indicesOf, baseOf: baseOf, makeScoper: makeScoper, checkEquation: checkEquation, resolveBounds: resolveBounds, matches: matches, valuesOf: valuesOf, version: "u3ve.bind/1.0" };
  }
})(typeof window !== "undefined" ? window : globalThis);
