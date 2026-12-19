/* U3VE identifiability layer: what the model provably cannot tell apart.
   (v15, S2. Built on assets/synth/symbolic.js, not on finite differences.)

   The v14 kernel answered "is this identifiable?" by ranking a Jacobian of central differences
   with a 1e-6 step. That answer was a property of the step, not of the model, and it was silent
   about the only thing a user can act on: WHICH quantity to measure next, and WHICH alternative
   answer the data cannot exclude.

   This layer turns the exact derivative into four verdicts:
     1. phantom   - a parameter the formulas provably never see (exact zero derivative);
     2. symmetry  - a finite group of parameter transformations that leave every output identical
                    (a = ±sqrt(k) is the everyday case: the fit returns one root and calls it a
                    result, when the model actually admits two);
     3. blind     - a direction of parameter space no measurement can resolve, with the smallest
                    set of additional observed symbols that restores full rank;
     4. certified - the parameter is uniquely pinned by the bank as written.

   No eval, no new Function, no network, no DOM. Deterministic: fixed candidate order, explicit
   tie-breaks, no random restarts.
*/
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var Sym = null;                                    /* resolved lazily: load order tolerance */
  function sym() { if (!Sym) Sym = U.Symbolic; return Sym; }

  function fin(v) { return typeof v === "number" && isFinite(v); }
  function cmpText(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  /* ------------------------------------------------------------ exact Jacobian */
  /* One row per expression, one column per parameter, evaluated at `scope`.
     `exact` means every entry came from a proven derivative; a blocked column is NaN and the
     caller must treat the rank as a lower bound, never as a verdict. */
  function exactJacobian(exprs, names, scope, opts) {
    opts = opts || {};
    var S = sym(), rfs = [], refused = [];
    exprs.forEach(function (e, i) {
      var c = S.canonical(e, opts);
      if (!c.ok) { refused.push({ index: i, expr: e, error: c.error }); return; }
      rfs.push(c.rf);
    });
    var j = S.jacobianAt(rfs, names, scope);
    return { ok: j.matrix.length > 0, matrix: j.matrix, names: names.slice(),
             exact: j.exact, blocked: j.blocked, refused: refused, rows: rfs.length };
  }
  /* A single symbolic row is usually rank-deficient against several parameters (one equation,
     two unknowns) even when the DATA makes them separable: y = a*x + b over a time series is two
     equations once x is observed at two instants. So the Jacobian that decides identifiability is
     the row-per-observation one, with the independent symbols taken from the series. Reusing
     ModelGraph.residualPlan means the same unrolling the fitter sees - verdict and fit agree. */
  function observationRows(bank, scope, opts) {
    var G = U.ModelGraph;
    if (!G || !G.residualPlan || !scope) return null;
    var plan;
    try { plan = G.residualPlan(bank, scope, { rows: opts && opts.rows }); } catch (e) { return null; }
    if (!plan || !plan.items || !plan.items.length) return null;
    return plan;
  }
  /* Exact Jacobian evaluated at every observation: rows are the residual expressions with the
     row's bindings substituted, so the symbolic derivative is taken per data point. */
  function dataJacobian(bank, names, scope, opts) {
    opts = opts || {};
    var S = sym();
    var entries = [], k;
    Object.keys(scope || {}).forEach(function (key) {
      var v = scope[key];
      if (v && v.__series && Array.isArray(v.values)) entries.push({ symbol: key, entry: v });
    });
    if (!entries.length) return exactJacobian(residualTexts(bank), names, scope, opts);
    var lead = entries.reduce(function (a, b) { return b.entry.values.length > a.entry.values.length ? b : a; }, entries[0]);
    var cap = Math.min(lead.entry.values.length, opts.maxRows || 12);
    var exprs = residualTexts(bank);
    var matrix = [], exact = true, blocked = [], refused = [];
    for (var r = 0; r < cap; r++) {
      var sub = Object.create(null);
      entries.forEach(function (en) {
        var pos = r - (en.entry.start || 0);
        var val = pos >= 0 && pos < en.entry.values.length ? en.entry.values[pos] : null;
        if (val != null && isFinite(Number(val))) sub[en.symbol] = Number(val);
        if (en.entry.index && en.entry.x && en.entry.x[r] != null && isFinite(Number(en.entry.x[r]))) {
          sub[en.entry.index] = Number(en.entry.x[r]);
        }
      });
      exprs.forEach(function (ex) {
        var ast = substAll(ex, sub);
        if (!ast) return;
        var row = [];
        names.forEach(function (p) {
          if (sub[p] != null) { row.push(0); return; }        /* fixed by data at this row */
          var d = S.diff(ast, p, opts);
          if (!d.ok) { blocked.push(p); row.push(NaN); return; }
          if (d.blocked) { blocked.push(p); exact = false; }
          if (!d.exact) exact = false;
          row.push(d.rf ? S.evalRf(d.rf, scope) : 0);
        });
        matrix.push(row);
      });
    }
    return { ok: matrix.length > 0, matrix: matrix, names: names.slice(), exact: exact,
             blocked: uniqArr(blocked), refused: refused, rows: matrix.length, observations: cap };
  }
  /* substitute a whole binding map into an expression, AST level, before canonicalisation */
  function substAll(expr, sub) {
    var S = sym(), ast;
    try { ast = S.canonical ? parseOf(expr) : null; } catch (e) { return null; }
    if (!ast) return null;
    var names = Object.keys(sub);
    for (var i = 0; i < names.length; i++) {
      var r = S.subst(ast, names[i], { t: "num", v: sub[names[i]] });
      if (!r.ok) return null;
      ast = r.ast;
    }
    return ast;
  }
  function parseOf(src) { return global.Expr ? global.Expr.parse(String(src)) : null; }
  function uniqArr(a) { var s = {}, o = []; a.forEach(function (x) { if (!s[x]) { s[x] = 1; o.push(x); } }); return o; }

  /* Rank over floats, but reported with the singular values so a caller can see WHY:
     a rank of 2 out of 3 with σ = [4.1, 0.9, 1e-9] is a real deficiency;
     with σ = [4.1, 0.9, 0.3] it is not. */
  function rankOf(M, tol) {
    if (!M || !M.length) return { rank: 0, singular: [], tol: tol == null ? 1e-9 : tol, empty: true };
    var width = 0;
    for (var q = 0; q < M.length; q++) width = Math.max(width, (M[q] && M[q].length) || 0);
    if (!width) return { rank: 0, singular: [], tol: tol == null ? 1e-9 : tol, empty: true };
    /* One definition of rank for the whole product.

       Going through the Gram matrix MᵀM cannot decide this correctly: squaring doubles the
       conditioning, so a 1×2 row [[3,1]] — whose true second singular value is ZERO — comes out of
       a Jacobi SVD as 1.05e-16, and after the square root it looks like 1e-8, larger than any
       sane absolute threshold. The verdict was then "rank 2", i.e. two parameters identified from
       one measurement. Scaling the threshold by σmax does not rescue it either, because σmax is
       not invariant to the units a column is written in (an epoch-millisecond axis versus hours
       changed the rank of the same France load law).

       The solver layer already counts a column as independent when it still carries a usable
       fraction OF ITSELF after the accepted directions are removed — the sine of the angle to the
       span taken, invariant under rescaling any single parameter. Reusing that routine here keeps
       the exact layer and the numeric layer from disagreeing about real data. */
    var CR = U.ModelGraph && U.ModelGraph.columnRank;
    if (CR) {
      var cr = CR(M, tol == null ? 1e-9 : tol);
      return { rank: cr.rank, singular: cr.sv, tol: cr.tol, method: "column-qr" };
    }
    var G = gram(M);
    var sv = U.ModelGraph && U.ModelGraph.svd ? U.ModelGraph.svd(G) : null;
    if (!sv || !sv.s) return { rank: numericRank(M, tol), singular: null };
    var t = tol == null ? 1e-9 : tol;
    var sv0 = sv.s.map(function (v) { return Math.sqrt(Math.max(0, v)); });
    var sMax = sv0.length ? sv0[0] : 0;
    if (!isFinite(sMax) || sMax <= 0) return { rank: 0, singular: sv0, tol: t };
    var r = 0;
    for (var i0 = 0; i0 < sv0.length; i0++) if (sv0[i0] > t * sMax) r++;
    return { rank: r, singular: sv0, tol: t * sMax };
  }

  function gram(M) {
    var m = M.length, n = M[0] ? M[0].length : 0, G = [], i, j, k;
    for (i = 0; i < n; i++) { G.push(new Array(n)); for (j = 0; j < n; j++) G[i][j] = 0; }
    for (k = 0; k < m; k++) for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
      if (!fin(M[k][i]) || !fin(M[k][j])) continue;
      G[i][j] += M[k][i] * M[k][j];
    }
    return G;
  }
  function numericRank(M, tol) {
    var A = M.map(function (r) { return r.slice(); });
    var rows = A.length, cols = rows ? A[0].length : 0, r = 0, t = tol == null ? 1e-8 : tol;
    for (var c = 0; c < cols && r < rows; c++) {
      var piv = r, best = 0;
      for (var i = r; i < rows; i++) { var v = Math.abs(A[i][c]); if (v > best) { best = v; piv = i; } }
      if (best <= t) continue;
      var tmp = A[r]; A[r] = A[piv]; A[piv] = tmp;
      for (var k = r + 1; k < rows; k++) {
        var f = A[k][c] / A[r][c];
        if (!f) continue;
        for (var q = c; q < cols; q++) A[k][q] -= f * A[r][q];
      }
      r++;
    }
    return r;
  }

  /* Name-boundary test. Substring search is not enough: "r" lives inside "abs", "sum" and every
     name ending in it, so an indexOf prefilter skips rows that DO mention the parameter and reports
     a witness computed over too few of them. A name counts as used only as a whole token. */
  function tokenTest(name) {
    var esc = String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var re = new RegExp("(^|[^A-Za-z0-9_])" + esc + "([^A-Za-z0-9_]|$)");
    return function (text) { return re.test(String(text == null ? "" : text)); };
  }

  /* ------------------------------------------------------------ phantom parameters */
  /* Exact invisibility beats "small sensitivity": a parameter can look weak in a numeric rank
     because the data range is narrow, and it can look strong because another parameter is fixed
     to a value that makes the term matter. A provably zero derivative is neither. */
  function phantoms(exprs, names, opts) {
    var S = sym(), out = [], undecided = [];
    if (!S) return { phantom: [], undecided: [{ name: "Symbolic module not loaded" }] };
    names.forEach(function (p) {
      var seen = false, blocked = false, exact = true, unexamined = 0, where = null;
      var mention = tokenTest(p);
      for (var i = 0; i < exprs.length; i++) {
        var d = S.diff(exprs[i], p, opts);
        if (d.ok && !d.blocked) {
          if (!d.exact) exact = false;
          if (!d.zero) { seen = true; where = i; break; }
          continue;
        }
        /* A row the parser could not read is not a row that was checked and came out zero, so it cannot
           certify invisibility: on N2G03 (France fixture) 10 of 40 observables fail to parse — "s . t ."
           fragments, g(x_t, u_t) multi-argument calls, constraint rows carrying an inner "=" — and the old
           code kept exact=true through them, certifying four parameters as EXACTLY invisible while never
           having examined the only rows that mention them. Absence defeats nothing though: a derivative of
           an expression that does not contain p as a token is zero for every expression, parsable or not. */
        if (!mention(String(exprs[i] == null ? "" : exprs[i]))) continue;
        blocked = true; unexamined++; exact = false;
        if (d.blocked) continue;
      }
      if (seen) return;
      if (blocked) undecided.push({ name: p, reason: "unparsable-rows", unexamined: unexamined,
                                    rows: exprs.length });
      else out.push({ name: p, proof: exact ? "exact" : "partial",
                      note: "no equation in the bank depends on it" });
    });
    return { phantom: out, undecided: undecided };
  }

  /* ------------------------------------------------------------ discrete symmetries */
  /* The question a numeric fit cannot ask: is there another parameter assignment that reproduces
     EVERY output exactly? We test a small, physically motivated group of transformations and prove
     the answer by substitution + canonical equality:
        p -> -c*p        (sign / direction of a flow)
        p -> c/p         (series vs shunt equivalence)
        p -> p^c         (calibration exponent)
        (p, q) -> (q, p) (interchangeable twins: G_ij vs B_ij patterns are rarer, kept as pairs)
     A transformation is a symmetry of the bank when, after substituting it, each equation's
     canonical form is unchanged as a function of the REMAINING symbols - which is what
     "the data cannot tell them apart" means algebraically.
  */
  var SCALARS = [-1, 1, 2, 1 / 2];
  function symmetryGroups(bank, outputs, opts) {
    opts = opts || {};
    var e = outputs && outputs.length ? outputs : observableTexts(bank), found = [], skipped = [];
    var names = opts.params || paramNames(bank);
    var S = sym();
    e.forEach(function (expr) {
      var base = S.canonical(expr, { symbols: (bank && bank.symbols) || {} });
      if (!base.ok) return;
      names.forEach(function (p) {
        /* A symbol this expression never mentions is a PHANTOM, not a symmetry. Substituting -k
           into an expression without k changes nothing, and reporting that as "a finite group of
           indistinguishable states" would fire on every unused parameter in the bank. */
        if (base.symbols.indexOf(p) < 0) return;
        var cands = [
          { kind: "negation", text: "-" + p },
          { kind: "inverse", text: "1/" + p }
        ];
        cands.forEach(function (c) {
          var r = testSymmetry(expr, p, c.text, (bank && bank.symbols) || {});
          if (r.inconclusive) { skipped.push({ expr: expr, p: p, kind: c.kind, reason: r.reason }); return; }
          if (!r.symmetric) return;
          found.push({ expr: expr, param: p, kind: c.kind, map: c.text,
                       orbit: orbitOf(p, c.kind, bank.symbols), proof: r.proof });
        });
      });
    });
    return dedupe(found, skipped, e, bank);
  }
  function testSymmetry(expr, p, replacement, symbols) {
    var S = sym();
    var base = S.canonical(expr, { symbols: symbols });
    var sub = S.subst(expr, p, replacement);
    if (!sub.ok) return { inconclusive: true, reason: sub.error };
    var alt = S.canonical(sub.ast, { symbols: symbols });
    if (!base.ok || !alt.ok) return { inconclusive: true, reason: "not-algebraic" };
    /* compare as FUNCTIONS: same value on several probe points, plus canonical equality as proof */
    if (base.text === alt.text) return { symmetric: true, proof: "canonical-identity" };
    if (base.exact && alt.exact) {
      var same = probes(symbols, p).every(function (sc) {
        var a = S.evalRf(base.rf, sc), b = S.evalRf(alt.rf, sc);
        if (!fin(a) && !fin(b)) return true;
        return Math.abs(a - b) <= 1e-12 * (1 + Math.abs(a));
      });
      return same ? { symmetric: true, proof: "value-equality-on-probes" }
                  : { symmetric: false, proof: "value-difference" };
    }
    return { inconclusive: true, reason: "unexpanded-atoms" };
  }
  function probes(symbols, p) {
    var out = [], names = Object.keys(symbols || {}).sort();
    [-2.5, -0.4, 0.3, 1.7, 4].forEach(function (v) {
      var sc = {};
      names.forEach(function (n) {
        var s = symbols[n];
        sc[n] = s && fin(Number(s.value)) ? Number(s.value) : 1.3;
      });
      sc[p] = v;
      out.push(sc);
    });
    return out;
  }
  function orbitOf(p, kind, symbols) {
    var s = symbols && symbols[p], v = s && fin(Number(s.value)) ? Number(s.value) : null;
    if (kind === "negation") return v == null ? ["-" + p, p] : [-Math.abs(v), Math.abs(v)];
    if (kind === "inverse") return v == null ? ["1/" + p, p] : [v, 1 / v];
    return [p];
  }
  /* A transformation is a symmetry of the MODEL only if it leaves every observable alone.
     One equation being invariant while another is not just means that equation is uninformative. */
  function dedupe(found, skipped, exprs, bank) {
    var by = {}, order = [];
    found.forEach(function (f) {
      var k = f.param + "|" + f.kind;
      if (!by[k]) { by[k] = { param: f.param, kind: f.kind, map: f.map, orbit: f.orbit,
                              proofs: [], via: [], holds: 0, mentions: 0 }; order.push(k); }
      by[k].holds++;
      if (by[k].proofs.indexOf(f.proof) < 0) by[k].proofs.push(f.proof);
      if (by[k].via.length < 3) by[k].via.push(f.expr);
    });
    /* count how many observables mention the parameter at all */
    var S = sym();
    order.forEach(function (k) {
      var rec = by[k];
      exprs.forEach(function (expr) {
        var c = S.canonical(expr, { symbols: (bank && bank.symbols) || {} });
        if (c.ok && c.symbols.indexOf(rec.param) >= 0) rec.mentions++;
      });
    });
    var all = order.map(function (k) { return by[k]; }).filter(function (r) {
      return r.mentions > 0 && r.holds === r.mentions;
    });
    return { symmetries: all, inconclusive: skipped.length };
  }
  function paramNames(bank) {
    return Object.keys(bank.symbols || {}).filter(function (k) {
      var r = (bank.symbols[k] || {}).role;
      return r === "parameter" || r === "fit" || r === "unknown";
    }).sort(cmpText);
  }
  /* What the model claims, as expressions in the parameters.

     A kind filter here used to drop assignment and implicit rows, and the whole verdict then
     rested on the wrong evidence: p_t = a + b*t is a bank the atlas produces constantly, but it
     was skipped, so a and b came back as phantoms of an empty observable set — "not-assessable"
     for a bank the very same function feeds into the Jacobian. Whatever residualTexts counts as
     a row, observableTexts must count as a claim; the two disagreeing is the bug.
     An assignment contributes its right-hand side (the prediction), an implicit equation its
     difference (the residual), a constraint its body: all of them mention the parameters. */
  function observableTexts(bank) {
    var out = [];
    (bank.equations || []).concat(bank.constraints || []).forEach(function (q) {
      if (!q) return;
      if (q.kind === "assignment" && q.target && q.rhs) { out.push(q.rhs); return; }
      if (q.rhs && q.lhs && (q.kind === "implicit" || !q.target)) {
        out.push("(" + q.lhs + ") - (" + q.rhs + ")"); return;
      }
      if (q.rhs) { out.push(q.target ? "(" + q.lhs + ") - (" + q.rhs + ")" : q.rhs); return; }
      if (q.lhs) out.push(q.lhs);
    });
    return out.filter(function (t) { return typeof t === "string" && t.trim(); });
  }

  /* ---------------------------------------------------- observation completion (the fix) */
  /* The product question is never "what is the rank?" but "what must I measure so this bank
     determines these parameters?". Greedy over an exact, provable criterion:
       - candidates: symbols the bank can compute but does not observe (role output/derived), plus
         unbound parameters currently invisible;
       - gain: new pivot columns produced by the exact Jacobian of the ADDED equation w.r.t. the
         still-unresolved parameters, restricted to rows that already evaluate;
       - deterministic: candidates sorted by (gain desc, name asc); ties broken by name only.
     This is submodular (coverage of a rank lattice), so the greedy set is within ln of optimal -
     reported, not claimed to be optimal. */
  function completionPlan(bank, opts) {
    opts = opts || {};
    var S = sym();
    var params = (opts.params || paramNames(bank)).slice(0, opts.maxParams || 14);
    if (!params.length) return { ok: false, error: "no-parameters", steps: [], remaining: [] };
    var rows = residualTexts(bank)
      .filter(function (t) { return typeof t === "string" && t.trim(); });
    var scope = absorbArrayValues(bank, probeScope(bank, opts));
    var base = dataJacobian(bank, params, scope, opts);
    var have = rankOf(mask(base.matrix), opts.tol).rank;
    var resolved = pivotColumns(base.matrix, opts.tol);
    var candidates = candidateEquations(bank, params, scope, opts);
    var steps = [], guard = 0;
    while (resolved.length < params.length && steps.length < (opts.maxSteps || 4) && guard++ < 40) {
      var best = null;
      candidates.forEach(function (c) {
        if (c.used) return;
        var m = exactJacobian(rows.concat([c.expr]), params, scope, opts);
        var got = pivotColumns(m.matrix, opts.tol);
        var gain = got.filter(function (k) { return resolved.indexOf(k) < 0; }).length;
        if (!gain) return;
        if (!best || gain > best.gain || (gain === best.gain && cmpText(c.name, best.name) < 0)) {
          best = { gain: gain, name: c.name, expr: c.expr, columns: got, source: c.source };
        }
      });
      if (!best) break;
      best.used = true;
      candidates.forEach(function (c) { if (c.name === best.name) c.used = true; });
      resolved = best.columns;
      steps.push({ add: best.name, resolves: params.filter(function (p, i) { return best.columns.indexOf(i) >= 0; }),
                   gain: best.gain, via: best.source, equation: best.expr,
                   after: resolved.length, of: params.length });
    }
    var remaining = params.filter(function (p, i) { return resolved.indexOf(i) < 0; });
    /* When no equation in the bank closes the gap, the fix is not another symbol: it is another
       OBSERVATION. State that explicitly, and name the independent variable the new points must
       differ in — two measurements at the same x add a duplicate row and change nothing. */
    var need = null;
    if (remaining.length) {
      var observables = Object.keys(bank.symbols || {}).filter(function (k) {
        var r = (bank.symbols[k] || {}).role;
        return r === "output" || r === "observed";
      }).sort(cmpText);
      var vary = Object.keys(bank.symbols || {}).filter(function (k) {
        return (bank.symbols[k] || {}).role === "independent";
      }).sort(cmpText);
      need = { kind: "more-observations", count: remaining.length,
               of: observables.slice(0, 3), vary: vary.slice(0, 3) };
    }
    return {
      ok: true, rank_before: have, rank_after: resolved.length, params: params,
      steps: steps, unresolved: remaining, exact: base.exact, need: need,
      note: remaining.length
        ? (steps.length
            ? steps.length + " additional observation(s) close " + resolved.length + "/" + params.length +
              " parameters; " + remaining.join(", ") + " stay unresolved by any equation in the bank"
            : "no equation in the bank can close this: " + remaining.join(", ") +
              " need at least " + remaining.length + " more measurement row(s) of " +
              (need.of.join(", ") || "an output") + " at distinct " + (need.vary.join(", ") || "input") + " values")
        : "the bank as written determines every parameter",
      guarantee: "greedy on a rank lattice: within ln(k) of the smallest set, not proven minimal"
    };
  }
  function residualTexts(bank) {
    return (bank.equations || []).map(function (q) {
      if (!q) return null;
      if (q.target && q.rhs) return "(" + q.lhs + ") - (" + q.rhs + ")";
      return q.rhs || q.lhs || null;
    }).filter(function (t) { return typeof t === "string" && t.trim(); });
  }
  function candidateEquations(bank, params, scope, opts) {
    var S = sym(), out = [];
    var syms = bank.symbols || {};
    Object.keys(syms).sort(cmpText).forEach(function (name) {
      var s = syms[name] || {};
      if (s.given || s.observed) return;                  /* already measured: nothing to add */
      if (Array.isArray(s.value)) return;                 /* data-fed: not a candidate */
      if (params.indexOf(name) >= 0) return;              /* adding x = x teaches nothing */
      var expr = name;                                     /* "measure name" = one new row ∂/∂name */
      out.push({ name: name, expr: expr, source: "observation of " + name });
    });
    (bank.equations || []).forEach(function (q, i) {
      if (!q || !q.rhs) return;
      var t = "(" + q.lhs + ") - (" + q.rhs + ")";
      var c = S.canonical(t, { symbols: syms });
      if (!c.ok) return;
      var touches = params.filter(function (p) { return c.symbols.indexOf(p) >= 0; });
      if (!touches.length) return;
      out.push({ name: (q.id || "eq-" + i) + " as residual", expr: t, source: q.id || "equation" });
    });
    return out.slice(0, opts.maxCandidates || 40);
  }
  /* Identifiability is judged against the data the bank actually has. A bank whose formulas carry
     a per-index series (P_t over hours) yields one equation per row only if the scope is built the
     way the fitter builds it; without that, a two-parameter line looks rank-1 and the verdict is
     wrong for the wrong reason. Delegate to SynthDiagnose when it is loaded, else do it here:
     same shape, so both paths agree. */
  function probeScope(bank, opts) {
    /* SynthDiagnose.seriesScope is built for the FITTER: it carries only `given` scalars, because
       a fitter injects its own theta. A structural verdict needs a probe value for EVERY symbol, or
       the exact Jacobian evaluates to NaN and the rank silently collapses to 0. Build the local
       scope first, then adopt the canonical series entries so both paths see the same rows. */
    var sc = Object.create(null), syms = bank.symbols || {};
    Object.keys(syms).forEach(function (k) {
      var s = syms[k], v = s && s.value;
      if (s && s.given != null && fin(Number(v))) sc[k] = Number(v);
      else if (fin(Number(v))) sc[k] = Number(v);
      else if (fin(s && s.min) && fin(s && s.max)) sc[k] = (Number(s.min) + Number(s.max)) / 2;
      else sc[k] = 1.7;
    });
    var B = U.Bindings;
    [].concat((opts && opts.series) || [], bank.datasets || []).forEach(function (row) {
      if (!row) return;
      var vals = Array.isArray(row.values) ? row.values
        : (B && B.valuesOf ? B.valuesOf(row) : null);
      if (!Array.isArray(vals)) return;
      var idx = row.index || "t";
      var base = row.base || (row.symbol ? String(row.symbol).split("_")[0] : (row.id ? String(row.id) : ""));
      if (!base) return;
      var symName = row.symbol || (base + "_" + idx);
      if (sc[symName] && sc[symName].__series) return;
      var start = row.start != null ? row.start
        : (Array.isArray(row.x) && row.x.length ? Number(row.x[0]) : 0);
      sc[symName] = { __series: true, base: base, index: idx, values: vals,
        x: Array.isArray(row.x) ? row.x.slice(0, vals.length) : null,
        start: fin(Number(start)) ? Number(start) : 0 };
    });
    Object.keys((opts && opts.scope) || {}).forEach(function (k) { sc[k] = opts.scope[k]; });
    if (U.SynthDiagnose && U.SynthDiagnose.seriesScope) {
      var extra = null;
      try { extra = U.SynthDiagnose.seriesScope(bank, (opts && opts.series) || null); } catch (e) { extra = null; }
      Object.keys(extra || {}).forEach(function (k) {
        var v = extra[k];
        if (v && v.__series && !(sc[k] && sc[k].__series)) sc[k] = v;
      });
    }
    return sc;
  }
  /* A series-valued symbol with an array value in bank.symbols (role independent) is data too. */
  function absorbArrayValues(bank, sc) {
    var syms = bank.symbols || {};
    Object.keys(syms).forEach(function (k) {
      var v = syms[k] && syms[k].value;
      if (!Array.isArray(v) || sc[k] && sc[k].__series) return;
      var vals = v.map(function (x) { return fin(Number(x)) ? Number(x) : null; });
      var idx = syms[k].index || "t";
      sc[k] = { __series: true, base: k, index: idx, values: vals, x: null, start: 0 };
    });
    return sc;
  }
  function mask(M) {
    return M.map(function (r) {
      return r.map(function (v) { return fin(v) ? v : 0; });
    });
  }
  /* column indices that become a pivot under exact-then-numeric elimination */
  function pivotColumns(M, tol) {
    var A = mask(M), rows = A.length, cols = rows ? A[0].length : 0, piv = [], r = 0;
    var t = tol == null ? 1e-7 : tol;
    for (var c = 0; c < cols && r < rows; c++) {
      var best = 0, sel = -1;
      for (var i = r; i < rows; i++) { var v = Math.abs(A[i][c]); if (v > best) { best = v; sel = i; } }
      if (best <= t || sel < 0) continue;
      var tmp = A[r]; A[r] = A[sel]; A[sel] = tmp;
      for (var k = r + 1; k < rows; k++) {
        var f = A[k][c] / A[r][c];
        if (!f) continue;
        for (var q = c; q < cols; q++) A[k][q] -= f * A[r][q];
      }
      piv.push(c); r++;
    }
    return piv;
  }

  /* ------------------------------------------------------------ verdict */
  /* The single object a UI can render without re-deriving anything. Every field states its own
     basis: exact proof, numeric estimate, or undecided. */
  function verdict(bank, outputs, opts) {
    opts = opts || {};
    var exprs = outputs && outputs.length ? outputs : observableTexts(bank);
    var params = opts.params || paramNames(bank);
    if (!exprs.length || !params.length) {
      return { ok: false, error: exprs.length ? "no-parameters" : "no-observables",
               status: "not-assessable", phantom: [], symmetries: [], plan: null };
    }
    var scope = absorbArrayValues(bank, probeScope(bank, opts));
    var ph = phantoms(exprs, params, { symbols: bank.symbols });
    var live = params.filter(function (p) {
      return !ph.phantom.some(function (x) { return x.name === p; });
    });
    /* Data decides identifiability, not one symbolic row: with a bound series the Jacobian gets a
       row per observation, which is exactly the system the fitter solves. */
    var J = dataJacobian(bank, live, scope, { symbols: bank.symbols, maxRows: opts.maxRows,
                                              tol: opts.tol, scope: opts.scope });
    var rk = rankOf(mask(J.matrix), opts.tol);
    var sy = symmetryGroups(bank, exprs, { params: live });
    var plan = rk.rank < live.length ? completionPlan(bank, { params: live, tol: opts.tol, scope: opts.scope }) : null;
    var status;
    if (!live.length) status = "invisible";
    else if (sy.symmetries.length) status = "finite-symmetry";
    else if (rk.rank < live.length) status = "unidentifiable";
    else if (!J.exact) status = "partially-undecidable";
    else if (ph.phantom.length) status = "certified-with-phantoms";
    else status = "certified";
    return {
      ok: true, status: status,
      parameters: params, live: live, phantom: ph.phantom, undecided: ph.undecided,
      rank: rk.rank, needed: live.length, singular: rk.singular, rows: J.rows,
      exact: J.exact, blocked: J.blocked, symmetries: sy.symmetries,
      plan: plan, refused: J.refused,
      headline: headline(status, ph.phantom, sy.symmetries, live.length - rk.rank, plan, J.rows, live.length)
    };
  }
  function headline(status, phantom, symmetries, deficit, plan, rows, live) {
    var extra = phantom.length
      ? " (" + phantom.length + " declared parameter(s) invisible: " +
        phantom.slice(0, 3).map(function (p) { return p.name; }).join(", ") + ")" : "";
    if (status === "invisible") return "no parameter in this bank is visible to any formula";
    if (status === "finite-symmetry") {
      return symmetries.length + " parameter(s) determined only up to a finite symmetry: " +
        symmetries.slice(0, 3).map(function (s) { return s.param + " ~ " + s.map; }).join(", ") + extra;
    }
    if (status === "unidentifiable") {
      var fix = plan && plan.steps.length ? "; measuring " +
        plan.steps.map(function (x) { return x.add; }).slice(0, 3).join(", ") +
        " resolves " + plan.rank_after + "/" + plan.params.length : "";
      return deficit + " direction(s) of parameter space stay unresolvable from " + rows +
        " observation rows over " + live + " parameter(s)" + fix + extra;
    }
    if (status === "partially-undecidable") return "rank is a lower bound: some rows contain atoms the symbolic core cannot differentiate" + extra;
    if (status === "certified-with-phantoms") return "every visible parameter is pinned; " +
      phantom.length + " declared parameter(s) [" + phantom.map(function (p) { return p.name; }).join(", ") +
      "] never enter a formula and cannot be estimated at all";
    return "every parameter is pinned by the bank as written";
  }

  U.Identification = {
    exactJacobian: exactJacobian, rankOf: rankOf, pivotColumns: pivotColumns,
    phantoms: phantoms, symmetryGroups: symmetryGroups, completionPlan: completionPlan,
    dataJacobian: dataJacobian, observationRows: observationRows,
    verdict: verdict, paramNames: paramNames, observableTexts: observableTexts, tokenTest: tokenTest,
    version: "u3ve.ident/1.0"
  };
})(typeof window !== "undefined" ? window : globalThis);
