/* U3VE v16 kernel · propagation engine (the school-task step nobody implemented)
   assets/synth/propagate.js

   The task was stated as: read the text, collect the bank of variables, values and every
   dependency-equation that can be extracted, then SOLVE THE SYSTEM. Everything else in this
   kernel — matching, identifiability, binding — decides whether a system CAN be solved. This
   module does the solving of the determined part: it repeatedly finds an equation with exactly
   one symbol not yet known, evaluates it, and publishes the result as a new known value, until
   nothing more can be derived. That loop is the fixed point, and it is what turns
   `d = v*t`, `v = 2`, `t = 3` into `d = 6` without anyone declaring d.

   Design rules, each one a defect this kernel had:

   1 · Priority, not order. A value can arrive from a user-given number, from a bound dataset,
       or from a derived equation. Whichever wrote last used to win, so a re-evaluation could
       silently overwrite a measurement with a computed guess. Sources are ranked
       (given > dataset > derived) and a lower-rank source cannot overwrite a higher one.
   2 · Conflicts are reported, not resolved. When two derivations give different numbers for the
       same symbol, that is the model contradicting its own data — the most valuable diagnostic
       an atlas node can produce, and previously invisible. The lower-priority value is kept in
       `conflicts` with both provenances.
   3 · Nothing invented. A symbol that never becomes known stays open and is listed with the
       reason it is stuck (needs an equation, needs a value, needs a measurement).
   4 · Determinism. Rounds and candidate order are sorted by text, never by insertion order or
       clock, so two runs on the same bank return byte-identical output.
   5 · Cycles are detected, not looped. An equation set like `a = b + 1`, `b = a + 1` has no
       starting point; the engine says so and names the members.

   Pure: no DOM, no network, no Date/Math.random. Loaded after expr.js, bank.js, graph.js.
*/
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var Expr = global.Expr;

  var PRIORITY = { given: 0, dataset: 1, constant: 2, derived: 3, estimated: 4 };
  var PRIORITY_NAMES = PRIORITY;   /* exported for the UI: label a value by how it was obtained */

  function fin(v) { return typeof v === "number" && isFinite(v); }
  /* Ties must break by text: iterating object keys or a Set's insertion order would make the
     derived value depend on how the bank was assembled, which is exactly the nondeterminism this
     kernel has been audited for. */
  function cmpText(a, b) { a = String(a); b = String(b); return a < b ? -1 : a > b ? 1 : 0; }

  function sourceRank(src) {
    if (src === "given") return PRIORITY.given;
    if (src === "dataset" || src === "series") return PRIORITY.dataset;
    if (src === "constant") return PRIORITY.constant;
    if (src === "derived" || src === "equation") return PRIORITY.derived;
    return PRIORITY.estimated;
  }

  /* Seed the known map from what is already a fact: given symbol values, and the datasets the
     bank carries (a bound series is data, and its scalar rows are usable values). */
  function seed(bank, opts) {
    var known = Object.create(null), syms = (bank && bank.symbols) || {};
    function put(name, value, src, detail) {
      if (!fin(value)) return false;
      var cur = known[name];
      if (cur) {
        var cr = sourceRank(cur.source), nr = sourceRank(src);
        if (nr > cr) return false;                     /* facts outrank guesses */
        if (nr === cr) {
          if (Math.abs(cur.value - value) > 1e-12 * (1 + Math.abs(value))) {
            (cur.alternatives = cur.alternatives || []).push({ value: value, source: src, via: detail });
          }
          return false;
        }
      }
      known[name] = { value: value, source: src, via: detail || null, alternatives: [] };
      return true;
    }
    Object.keys(syms).sort(cmpText).forEach(function (k) {
      var s = syms[k];
      if (!s || s.given === false) return;
      if (fin(s.value)) put(k, s.value, "given", s.unit ? "unit " + s.unit : null);
    });
    (bank && bank.datasets ? bank.datasets : []).forEach(function (d) {
      if (!d) return;
      var vals = U.Bindings && U.Bindings.valuesOf ? U.Bindings.valuesOf(d) : d.values;
      if (!Array.isArray(vals)) return;
      var named = d.symbol || (d.base ? String(d.base) + "_" + (d.index || "t") : d.id);
      if (!named) return;
      /* A series is not one value, so it is not published as a scalar: it is recorded as the
         evidence that the symbol IS fed, which the equation step needs to decide whether the
         symbol is still unknown. Summarising it would be the silent-number defect again. */
      if (!known[named]) known[named] = { series: true, length: vals.length, source: "dataset",
                                          via: d.id || named, value: null, alternatives: [] };
    });
    Object.keys((opts && opts.values) || {}).sort(cmpText).forEach(function (k) {
      var v = Number(opts.values[k]);
      if (fin(v)) put(k, v, "given", "supplied at call site");
    });
    return known;
  }

  /* Which symbols an equation mentions, and which of them are still open. */
  function varsOfEquation(eq) {
    if (!eq) return [];
    if (Array.isArray(eq.vars) && eq.vars.length) return eq.vars.slice();
    var out = [];
    [eq.lhs, eq.rhs].forEach(function (txt) {
      if (!txt) return;
      try { Expr.varsOf(Expr.parse(String(txt))).forEach(function (v) { out.push(v); }); }
      catch (e) { String(txt).split(/[^A-Za-z_][A-Za-z_0-9]*/).forEach(function (t) { if (/^[A-Za-z_]/.test(t)) out.push(t); }); }
    });
    return out.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(cmpText);
  }
  function isScalarKnown(known, v) {
    var e = known[v];
    return !!e && !e.series && fin(e.value);
  }

  /* The single-unknown step. For an assignment `y = f(x…)` the open symbol is y and the value is
     f evaluated on known symbols. For an implicit `l = r` the open symbol must appear on one side
     alone, i.e. the equation is still a definition, or the step is refused: guessing a root of an
     arbitrary relation is not propagation, and reporting a number obtained that way would be the
     same overreach the identifiability layer was built to prevent. */
  function stepFor(eq, known) {
    var vars = varsOfEquation(eq);
    var open = vars.filter(function (v) { return !isScalarKnown(known, v); });
    if (open.length !== 1) return null;
    var name = open[0];
    var rhs = eq.rhs, lhs = eq.lhs;
    if (!rhs) return null;
    if (eq.kind === "assignment" && eq.target === name) {
      /* target alone on the left: the right-hand side is the definition */
      if (rhsHas(known, rhs)) return null;
      return evaluate(name, rhs, known, eq);
    }
    if (eq.kind === "constraint" || eq.kind === "inequality") return null;
    /* lhs may itself be an expression containing name (e.g. `2*x = 6`): refused, not inverted.
       Isolation would need the symbolic solver and would silently pick a branch for x². */
    if (lhs && lhsVarsHasName(lhs, name) && !isPlainName(lhs, name)) return null;
    if (!isPlainName(lhs, name)) return null;
    if (rhsHas(known, rhs)) return null;
    return evaluate(name, rhs, known, eq);
  }
  function lhsVarsHasName(lhs, name) {
    try { return Expr.varsOf(Expr.parse(String(lhs))).indexOf(name) >= 0; } catch (e) { return false; }
  }
  function isPlainName(txt, name) { return String(txt || "").trim() === String(name); }
  /* A symbol carrying a series cannot be substituted as a scalar. Using the whole array as if it
     were a number is exactly how a bank ends up evaluating three different quantities on the same
     row of data. */
  function rhsHas(known, rhs) {
    try {
      var vs = Expr.varsOf(Expr.parse(String(rhs)));
      return vs.some(function (v) { return known[v] && known[v].series; });
    } catch (e) { return false; }
  }
  /* ------------------------------------------------ solving one equation for one symbol
     When no equation is written as `x = …` — the normal case for a bank ingested from a text, where
     laws arrive as `U - I*R = 0` or `0 = P - U*I` — direct propagation stops and nothing is computed,
     however determined the system is. This step closes that gap WITHOUT guessing a root:

       a relation is linear in x  ⟺  r(1) + r(-1) = 2·r(0),
     in which case r(x) = a + b·x with a = r(0) and b = (r(1) − r(−1)) / 2 from three exact
     evaluations, so x = −a/b is the unique solution. A quadratic or transcendental occurrence fails
     the identity and is REFUSED — solving x² = 4 by picking +2, or reaching past a branch of sin(x),
     would invent a value the bank does not license. The recovered x is then re-substituted and the
     residual re-checked, so a round-off survivor cannot pass. */
  function invertLinear(eq, name, known) {
    var expr = "(" + eq.lhs + ") - (" + eq.rhs + ")";
    var vs;
    try { vs = Expr.varsOf(Expr.parse(expr)); } catch (e) { return null; }
    if (vs.some(function (v) { return known[v] && known[v].series; })) return null;   /* no scalar to place */
    function at(x) {
      var sc = Object.create(null);
      var okIn = true;
      vs.forEach(function (v) {
        if (v === name) { sc[v] = x; return; }
        if (Expr.CONSTS && Object.prototype.hasOwnProperty.call(Expr.CONSTS, v)) { sc[v] = Expr.CONSTS[v]; return; }
        var e = known[v];
        if (e && fin(e.value)) sc[v] = e.value; else okIn = false;
      });
      if (!okIn) return NaN;
      try { var v = Expr.compile(expr)(sc); return fin(v) ? v : NaN; } catch (err) { return NaN; }
    }
    var r0 = at(0), r1 = at(1), rm = at(-1);
    if (!fin(r0) || !fin(r1) || !fin(rm)) return null;
    var curve = Math.abs(r1 + rm - 2 * r0);
    var scale = Math.max(1, Math.abs(r1), Math.abs(rm), Math.abs(r0));
    if (curve > 1e-7 * scale) return null;                     /* not linear in this symbol */
    var b = (r1 - rm) / 2, a = r0;
    if (!isFinite(b) || Math.abs(b) <= 1e-15 * scale) return null;   /* flat: no unique solution */
    var x = -a / b;
    if (!fin(x)) return null;
    var check = at(x);
    if (!fin(check) || Math.abs(check) > 1e-6 * scale) return null;
    return { name: name, value: x, via: "(" + eq.lhs + ") = (" + eq.rhs + ") solved for " + name,
             inputs: vs.slice().sort(cmpText), inverted: true };
  }

  function evaluate(name, rhs, known, eq) {
    var scope = Object.create(null), missing = [];
    var vs;
    try { vs = Expr.varsOf(Expr.parse(String(rhs))); }
    catch (e) { return { error: "unparseable: " + String(e.message || e).slice(0, 60) }; }
    vs.forEach(function (v) {
      var e2 = known[v];
      if (e2 && fin(e2.value)) scope[v] = e2.value;
      else if (Expr.CONSTS && Object.prototype.hasOwnProperty.call(Expr.CONSTS, v)) scope[v] = Expr.CONSTS[v];
      else missing.push(v);
    });
    if (missing.length) return { error: "unknown inputs: " + missing.slice(0, 4).join(", ") };
    var value;
    try { value = Expr.compile(String(rhs))(scope); }
    catch (e) { return { error: "eval failed: " + String(e.message || e).slice(0, 60) }; }
    if (!fin(value)) return { error: "not a number: " + String(value) };
    return { name: name, value: value, via: (eq.id || eq.lhs || "?") + " = " + rhs,
             inputs: vs.slice().sort(cmpText) };
  }

  /* An ORDERED relation is not an equation. "constraint <= cap_emission" states membership in the
     feasible set; treating it as an equality made a perfectly consistent bank look self-contradictory
     the moment both sides had values (constraint=1, cap_emission=10 reported as a 90% "conflict").
     kind alone is not enough: bank constraints carry op and no kind, exactly like atlas banks do. */
  var ORDER = { "<=": 1, ">=": 1, "<": 1, ">": 1 };
  function opOf(eq) { return eq && eq.op ? String(eq.op).trim() : ""; }
  function isBound(eq) {
    return !!eq && (eq.kind === "constraint" || eq.kind === "inequality" || ORDER[opOf(eq)] === 1);
  }
  function boundHolds(op, lv, rv) {
    if (op === "<=" || op === "<") return lv <= rv;
    if (op === ">=" || op === ">") return lv >= rv;
    return lv === rv;
  }
  /* A bound is never inverted for a value: solving "x <= c" for x has no unique answer, and inventing
     one would put a number into the twin that the bank does not license. */
  function scope_put(scope, v, value) { scope[v] = value; }
  function run(bank, opts) {
    opts = opts || {};
    var known = seed(bank, opts);
    var equations = (bank && bank.equations || []).concat(bank && bank.constraints || [])
      .filter(function (e) { return e && (e.rhs || e.lhs); });
    var maxRounds = opts.maxRounds == null ? 64 : opts.maxRounds;
    var derivations = [], conflicts = [], blocked = {}, round = 0;
    while (round < maxRounds) {
      var progressed = false, picks = [];
      equations.slice().sort(function (a, b) { return cmpText(a.id || a.lhs, b.id || b.lhs); })
        .forEach(function (eq) {
          if (isBound(eq)) return;
          var st = stepFor(eq, known);
          if (!st) return;
          if (st.error) { blocked[eq.id || eq.lhs] = st.error; return; }
          picks.push(st);
        });
      if (!picks.length) {
        /* Nothing is directly evaluable. Try the one-symbol inversion, which is exact for a relation
           linear in that symbol and refused otherwise. It runs AFTER direct steps so a written
           definition always wins over a solved one. */
        if (opts.invert === false) break;
        equations.slice().sort(function (a, b) { return cmpText(a.id || a.lhs, b.id || b.lhs); })
          .forEach(function (eq) {
            /* A bound is not an equality: x >= 0.95 and x <= 1.05 describe an
               interval, and inverting them as two assignments manufactured a
               false conflict (0.95 vs 1.05). Only real equalities are solved. */
            if (!eq || isBound(eq) || eq.kind === "constraint" || eq.kind === "inequality") return;
            var vars = varsOfEquation(eq);
            var open = vars.filter(function (v) { return !isScalarKnown(known, v); });
            if (open.length !== 1) return;
            var iv = invertLinear(eq, open[0], known);
            if (iv) picks.push(iv);
            else if (!blocked[eq.id || eq.lhs]) blocked[eq.id || eq.lhs] =
              "not linear in " + open[0] + " — solving it would mean picking a root the bank does not specify";
          });
      }
      for (var p = 0; p < picks.length; p++) {
        var st = picks[p], cur = known[st.name];
        if (cur && fin(cur.value)) {
          if (Math.abs(cur.value - st.value) > 1e-9 * (1 + Math.abs(cur.value))) {
            conflicts.push({ symbol: st.name, kept: cur.value, kept_source: cur.source,
                             kept_via: cur.via || null, rejected: st.value, rejected_source: "derived",
                             rejected_via: st.via, relative_gap: Math.abs(cur.value - st.value) / (1 + Math.abs(cur.value)) });
          }
          continue;
        }
        known[st.name] = { value: st.value, source: "derived", via: st.via, inputs: st.inputs,
                           inverted: !!st.inverted, alternatives: [] };
        derivations.push({ symbol: st.name, value: st.value, via: st.via, round: round + 1, inverted: !!st.inverted });
        progressed = true;
      }
      if (!progressed) break;
      round++;
    }
    /* Consistency check — the payoff of an over-determined bank.

       Propagation stops as soon as a symbol has a value, so the SECOND equation that also defines
       it is never evaluated: `Q = m·c·ΔT` alongside a given `Q = 900` resolves Q from the trivial
       row and quietly drops the physical law. That is precisely the contradiction an atlas needs to
       SEE — it means the node's own formula disagrees with the number it carries. So after the loop,
       every equation whose symbols have ALL become known is evaluated and compared with zero, and
       the mismatch is reported with its relative size.

       This is the redundancy the structure layer calls "testable against data", turned into the
       test itself: previously overdetermined banks reported a count and nothing else. */
    var residuals = [], violated = [];
    var relTol = opts.relTol == null ? 1e-6 : opts.relTol;
    var bounds = [], infeasible = [];
    equations.forEach(function (eq) {
      if (!eq || !eq.lhs || !eq.rhs) return;
      if (isBound(eq)) {
        /* Feasibility check: report satisfaction, never a numeric conflict. */
        var bv = varsOfEquation(eq);
        if (!bv.every(function (v) { return isScalarKnown(known, v) || (Expr.CONSTS && Object.prototype.hasOwnProperty.call(Expr.CONSTS, v)); })) return;
        var bscope = Object.create(null);
        bv.forEach(function (v) { var e = known[v]; if (e && fin(e.value)) scope_put(bscope, v, e.value); });
        var blv, brv;
        try { blv = Expr.compile(String(eq.lhs))(bscope); brv = Expr.compile(String(eq.rhs))(bscope); }
        catch (e) { return; }
        if (!fin(blv) || (!fin(brv) && !/^(sum|prod|max|min)\s*\(/.test(String(eq.rhs)))) return;
        var holds = boundHolds(opOf(eq) || "<=", blv, brv);
        bounds.push({ id: eq.id || eq.lhs, lhs: eq.lhs, op: opOf(eq) || "<=", rhs: eq.rhs, left: blv, right: brv, holds: holds });
        if (!holds) infeasible.push({ id: eq.id || eq.lhs, message: (eq.lhs || "") + " " + (opOf(eq) || "<=") + " " + (eq.rhs || "") + " is violated (" + blv + " vs " + brv + ")", fix: "the values break the stated bound: change the input or relax the constraint" });
        return;
      }
      var vs = varsOfEquation(eq);
      if (!vs.every(function (v) { return isScalarKnown(known, v) || (Expr.CONSTS && Object.prototype.hasOwnProperty.call(Expr.CONSTS, v)); })) return;
      var scope = Object.create(null);
      vs.forEach(function (v) { var e = known[v]; if (e && fin(e.value)) scope[v] = e.value; });
      var lv, rv;
      try { lv = Expr.compile(String(eq.lhs))(scope); rv = Expr.compile(String(eq.rhs))(scope); }
      catch (e) { return; }
      if (!fin(lv) || !fin(rv)) return;
      var gap = Math.abs(lv - rv) / Math.max(1, Math.abs(lv), Math.abs(rv));
      residuals.push({ id: eq.id || eq.lhs, lhs: eq.lhs, rhs: eq.rhs, left: lv, right: rv, gap: gap, satisfied: gap <= relTol });
      if (gap > relTol) violated.push({ id: eq.id || eq.lhs, lhs: eq.lhs, rhs: eq.rhs, left: lv, right: rv,
        gap: gap, note: eq.id === undefined ? eq.lhs : eq.id });
    });

    /* what is still open, and why */
    var allVars = Object.create(null);
    equations.forEach(function (eq) { varsOfEquation(eq).forEach(function (v) { allVars[v] = 1; }); });
    var open = Object.keys(allVars).filter(function (v) { return !isScalarKnown(known, v); }).sort(cmpText);
    var reasons = open.map(function (v) {
      var inEq = equations.filter(function (eq) { return varsOfEquation(eq).indexOf(v) >= 0; });
      var e = known[v];
      if (e && e.series) return { symbol: v, why: "fed by a series, not a scalar value", equations: inEq.length };
      if (!inEq.length) return { symbol: v, why: "no equation mentions it — needs a value or a law", equations: 0 };
      var stuck = inEq.filter(function (eq) { return (eq.vars || varsOfEquation(eq)).length > 1; }).length;
      if (inEq.length > 1 && !stuck) return { symbol: v, why: inEq.length + " equations mention it: over-determined, may conflict", equations: inEq.length };
      if (stuck === inEq.length) return { symbol: v, why: "every equation containing it also holds another open symbol: propagation needs a value, or the equation solved for it", equations: inEq.length, needs: "inversion" };
      var bl = blocked[inEq[0].id || inEq[0].lhs];
      return { symbol: v, why: bl || "its equation has another open symbol — the system is not determined yet", equations: 1 };
    });
    var cyclic = reasons.filter(function (r) { return /not determined yet/.test(r.why); }).map(function (r) { return r.symbol; });
    var needsInversion = reasons.filter(function (r) { return r.needs === "inversion"; }).map(function (r) { return r.symbol; });
    var values = Object.create(null), series = Object.create(null);
    Object.keys(known).sort(cmpText).forEach(function (k) {
      if (known[k].series) series[k] = { length: known[k].length, via: known[k].via };
      else if (fin(known[k].value)) values[k] = known[k].value;
    });
    var resolved = Object.keys(values).length;
    var ok = open.length === 0;
    /* A satisfied-but-uncomputed equation is fine; a violated one means the bank contradicts itself
       and no answer from it can be trusted, even when every symbol happens to have a value. */
    if (violated.length) conflicts = conflicts.concat(violated.map(function (v) {
      return { symbol: v.lhs, kept: v.left, kept_source: "equation " + v.id, rejected: v.right,
               rejected_source: "equation " + v.id + " rhs", relative_gap: v.gap, via: v.lhs + " = " + v.rhs };
    }));
    var verdict = ok
      ? (conflicts.length ? "resolved-with-conflict"
        : infeasible.length ? "resolved-but-infeasible"
        : (residuals.length || bounds.length ? "resolved-and-tested" : "resolved"))
      : (needsInversion.length ? "needs-inversion" : cyclic.length ? "cyclic-or-underdetermined" : "open");
    return {
      ok: ok, verdict: verdict, rounds: round, values: values, derived: derivations,
      conflicts: conflicts, open: open, open_reasons: reasons, cyclic: cyclic,
      series: series, equations: equations.length, blocked: blocked, needs_inversion: needsInversion,
      residuals: residuals, violated: violated, tested: residuals.length,
      bounds: bounds, bounds_checked: bounds.length, infeasible: infeasible,
      headline: ok
        ? (conflicts.length
          ? "all " + resolved + " symbols computed, but " + conflicts.length + " derivation(s) disagree with a held value"
          : "all " + resolved + " symbol(s) determined by the bank as written")
        : (resolved + " of " + (resolved + open.length) + " symbol(s) determined; " + open.length +
           " still open (" + (needsInversion.length ? needsInversion.length + " would need its equation solved for the symbol, which this engine refuses to guess"
             : cyclic.length ? "cycle or missing equation" : "missing input") + ")"),
      version: "u3ve.propagate/1.0"
    };
  }

  U.Propagation = {
    run: run, seed: seed, stepFor: stepFor, varsOfEquation: varsOfEquation,
    PRIORITY: PRIORITY, PRIORITY_NAMES: PRIORITY_NAMES, sourceRank: sourceRank, invertLinear: invertLinear, version: "u3ve.propagate/1.0"
  };
})(typeof window !== "undefined" ? window : globalThis);
