/* U3VE model graph + identifiability (v14).
   Answers the question the whole product exists for: given a bank of equations and a
   window of real data, WHICH variables are determined, WHICH are free, and WHICH
   parameters can be estimated at all — with a number attached, not an opinion.

   Two complementary analyses:

   1) STRUCTURAL (exact, cheap): Dulmage–Mendelsohn decomposition of the equation/variable
      incidence graph. Tells us overdetermined / exactly determined / underdetermined blocks,
      and for each underdetermined block the minimal extra inputs or parameters needed to
      close it. This is graph theory, no numbers involved, so it works before any data exists.

   2) NUMERICAL (quantitative, honest): for a candidate parameter vector θ and a residual
      r(data, θ), the Jacobian J = ∂r/∂θ is formed numerically, reduced to its column space of
      the active block, and decomposed by one-sided Jacobi SVD. Singular values give:
        rank            — how many independent combinations of θ the data actually constrains
        identifiability — per parameter: identified / weak / unidentifiable (via V columns)
        sensitivity     — ‖∂r/∂θ_i‖, the ranking that says what to measure or fix first
      Curvature of the least-squares surface is σ², so the reported uncertainty scale
      is 1/σ — this is the standard linearized error propagation, nothing invented.

   Determinism: no RNG anywhere; the numerical Jacobian uses a fixed central-difference step
   derived from each parameter magnitude, and SVD is a deterministic sweep method. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function uniq(a) { var o = Object.create(null), out = []; (a || []).forEach(function (x) { if (x != null && !o[x]) { o[x] = 1; out.push(x); } }); return out; }

  /* ------------------------------------------------------------ incidence */
  /* equations: [{id, vars:[...], kind}], known: Set-like object of symbols with values */
  function incidence(equations, known) {
    var varNames = [], indexOf = Object.create(null);
    equations.forEach(function (e) {
      (e.vars || []).forEach(function (v) {
        if (known && known[v]) return;
        if (indexOf[v] == null) { indexOf[v] = varNames.length; varNames.push(v); }
      });
    });
    var rows = equations.map(function (e) {
      var cols = [];
      (e.vars || []).forEach(function (v) {
        if (known && known[v]) return;
        if (indexOf[v] != null && cols.indexOf(indexOf[v]) < 0) cols.push(indexOf[v]);
      });
      return cols;
    });
    return { vars: varNames, rows: rows, nEq: equations.length, nVar: varNames.length };
  }

  /* Hopcroft-Karp maximum bipartite matching (equations -> variables). */
  function match(inc) {
    var nEq = inc.nEq, nVar = inc.nVar;
    var pairEq = new Array(nEq).fill(-1), pairVar = new Array(nVar).fill(-1);
    var dist = new Array(nEq).fill(0);
    function bfs() {
      var q = [], found = false;
      for (var i = 0; i < nEq; i++) {
        if (pairEq[i] === -1) { dist[i] = 0; q.push(i); } else dist[i] = -1;
      }
      for (var h = 0; h < q.length; h++) {
        var u = q[h];
        for (var c = 0; c < inc.rows[u].length; c++) {
          var v = inc.rows[u][c], e = pairVar[v];
          if (e === -1) found = true;
          else if (dist[e] === -1) { dist[e] = dist[u] + 1; q.push(e); }
        }
      }
      return found;
    }
    function dfs(u) {
      for (var c = 0; c < inc.rows[u].length; c++) {
        var v = inc.rows[u][c], e = pairVar[v];
        if (e === -1 || (dist[e] === dist[u] + 1 && dfs(e))) { pairEq[u] = v; pairVar[v] = u; return true; }
      }
      dist[u] = -1;
      return false;
    }
    var size = 0;
    while (bfs()) {
      for (var i = 0; i < nEq; i++) if (pairEq[i] === -1 && dfs(i)) size++;
    }
    return { pairEq: pairEq, pairVar: pairVar, size: size };
  }

  /* Dulmage–Mendelsohn canonical split.
     Underdetermined (column-deficient) part = everything reachable from UNMATCHED VARIABLES
     — those variables have no equation that pins them.
     Overdetermined (row-deficient) part = everything reachable from UNMATCHED EQUATIONS —
     redundant constraints. The complement is the structurally determined core. */
  function dm(inc, m) {
    var nEq = inc.nEq, nVar = inc.nVar;
    var eqVars = inc.rows;
    var varEqs = [];
    for (var v = 0; v < nVar; v++) varEqs.push([]);
    for (var i = 0; i < nEq; i++) eqVars[i].forEach(function (v) { varEqs[v].push(i); });

    function reach(startEq, startVar) {
      var seenEq = new Array(nEq).fill(false), seenVar = new Array(nVar).fill(false);
      var qE = startEq.slice(), qV = startVar.slice();
      while (qE.length || qV.length) {
        while (qE.length) {
          var e = qE.pop();
          if (seenEq[e]) continue;
          seenEq[e] = true;
          eqVars[e].forEach(function (v) { if (!seenVar[v]) qV.push(v); });
        }
        while (qV.length) {
          var vv = qV.pop();
          if (seenVar[vv]) continue;
          seenVar[vv] = true;
          varEqs[vv].forEach(function (e) { if (!seenEq[e]) qE.push(e); });
        }
      }
      return { eq: seenEq, var: seenVar };
    }

    var unmatchedVars = [], unmatchedEqs = [];
    for (i = 0; i < nVar; i++) if (m.pairVar[i] === -1) unmatchedVars.push(i);
    for (i = 0; i < nEq; i++) if (m.pairEq[i] === -1) unmatchedEqs.push(i);

    var fromVars = reach([], unmatchedVars);
    var fromEqs = reach(unmatchedEqs, []);

    var underEq = [], underVar = [], overEq = [], overVar = [], detEq = [], detVar = [];
    for (i = 0; i < nEq; i++) {
      if (fromVars.eq[i]) underEq.push(i);
      else if (fromEqs.eq[i]) overEq.push(i);
      else detEq.push(i);
    }
    for (var j = 0; j < nVar; j++) {
      if (fromVars.var[j]) underVar.push(j);
      else if (fromEqs.var[j]) overVar.push(j);
      else detVar.push(j);
    }
    return {
      underdetermined: { eq: underEq, vars: underVar },
      overdetermined: { eq: overEq, vars: overVar },
      determined: { eq: detEq, vars: detVar },
      unmatchedVariables: unmatchedVars,
      unmatchedEquations: unmatchedEqs
    };
  }

  /* Tarjan SCC over equation->equation dependency (via matched variables). */
  function blocks(inc, m) {
    var nEq = inc.nEq;
    var adj = [];
    for (var i = 0; i < nEq; i++) adj.push([]);
    for (i = 0; i < nEq; i++) {
      var v = m.pairEq[i];
      if (v == null || v < 0) continue;
      for (var k = 0; k < nEq; k++) {
        if (k === i) continue;
        if (inc.rows[k].indexOf(v) >= 0) adj[i].push(k);
      }
    }
    var index = 0, idx = new Array(nEq).fill(-1), low = new Array(nEq).fill(0),
        onStack = new Array(nEq).fill(false), stack = [], out = [];
    function strongconnect(v) {
      var work = [[v, 0]];
      while (work.length) {
        var frame = work[work.length - 1], node = frame[0];
        if (frame[1] === 0) { idx[node] = index; low[node] = index; index++; stack.push(node); onStack[node] = true; }
        var advanced = false;
        while (frame[1] < adj[node].length) {
          var w = adj[node][frame[1]++];
          if (idx[w] === -1) { work.push([w, 0]); advanced = true; break; }
          else if (onStack[w] && idx[w] < low[node]) low[node] = idx[w];
        }
        if (advanced) continue;
        if (low[node] === idx[node]) {
          var comp = [], w2;
          do { w2 = stack.pop(); onStack[w2] = false; comp.push(w2); } while (w2 !== node);
          out.push(comp);
        }
        work.pop();
        if (work.length) {
          var parent = work[work.length - 1];
          if (low[node] < low[parent[0]]) low[parent[0]] = low[node];
        }
      }
    }
    for (i = 0; i < nEq; i++) if (idx[i] === -1) strongconnect(i);
    return out.reverse().map(function (c, i) { return { id: "b" + i, equations: c.slice().sort(function (a, b) { return a - b; }), size: c.length }; });
  }

  /* What is missing to close an underdetermined block, stated as an actionable list. */
  /* Surplus is a property of the overdetermined block alone: equations there exceed the
     unknowns they share. Summing matched blocks instead (the old m0) cancelled the surplus
     and reported an overdetermined system as "determined". */
  function surplusOf(decomposition) {
    var over = decomposition.overdetermined;
    return Math.max(0, over.eq.length - over.vars.length);
  }
  function gapReport(inc, decomposition, varLabels) {
    var needInputs = decomposition.underdetermined.vars.map(function (vi) {
      return { symbol: inc.vars[vi], label: (varLabels && varLabels[inc.vars[vi]]) || inc.vars[vi], fix: "give a value (measurement, parameter, or an extra equation)" };
    });
    var surplus = surplusOf(decomposition);
    var unknownCount = decomposition.underdetermined.vars.length + decomposition.determined.vars.length;
    return {
      verdict: decomposition.underdetermined.vars.length ? "underdetermined" : (surplus ? "overdetermined" : "determined"),
      unknowns: unknownCount,
      unknownsWithoutValue: needInputs,
      /* Two different facts, previously reported as one. `unmatchedVariables` is the EXACT free set —
         symbols with no equation able to pin them. The reachable underdetermined block is WIDER: it
         also holds symbols that do have an equation but share a block with a free one, so fixing the
         free symbol frees them. Collapsing them overstated how many inputs the user must supply. */
      freeVariables: (decomposition.unmatchedVariables || []).map(function (vi) {
        return { symbol: inc.vars[vi], label: (varLabels && varLabels[inc.vars[vi]]) || inc.vars[vi] };
      }),
      free: (decomposition.unmatchedVariables || []).length,
      reachable: needInputs.length,
      redundantEquations: decomposition.overdetermined.eq.length,
      unmatchedEquations: decomposition.overdetermined.eq.length,
      summary: needInputs.length
        ? ((decomposition.unmatchedVariables || []).length) + " variable(s) have no defining equation or value" +
          ((decomposition.unmatchedVariables || []).length !== needInputs.length
            ? "; " + (needInputs.length - (decomposition.unmatchedVariables || []).length) + " more are coupled to them" : "")
        : surplus ? surplus + " equation(s) more than unknowns — the model can be falsified by data" : "square system: each unknown has exactly one equation"
    };
  }

  /* Scope for fitting: values carried by the bank first, caller overrides second.
     Without this a measurement declared as symbol.value never reaches the residual. */
  function bankScope(bank, extra) {
    var sc = Object.create(null);
    Object.keys((bank && bank.symbols) || {}).forEach(function (k) {
      var sy = bank.symbols[k], v = sy && sy.value;
      if (v == null) return;
      if (Array.isArray(v)) sc[k] = v.slice();
      else if (typeof v === "object") sc[k] = v;
      else if (isFinite(Number(v))) sc[k] = Number(v);
    });
    Object.keys(extra || {}).forEach(function (k) { sc[k] = extra[k]; });
    return sc;
  }

  /* ------------------------------------------------------- numeric layer */
  /* one-sided Jacobi SVD of an m×n matrix (m>=n assumed; transposed otherwise).
     Returns { U, s, V } with s sorted descending. Deterministic sweeps. */
  function svd(A) {
    /* An empty or ragged input is a legitimate question — "which parameters does this bank
       observe?" can answer "none" — and it used to crash on A[0].length. Zero rows means zero
       rank, which is the honest verdict, not an error. */
    if (!A || !A.length) return { U: [], s: [], V: [], empty: true };
    var width = 0;
    for (var q = 0; q < A.length; q++) width = Math.max(width, (A[q] && A[q].length) || 0);
    if (!width) return { U: A.map(function () { return []; }), s: [], V: [], empty: true };
    A = A.map(function (r) { var o = r.slice(); while (o.length < width) o.push(0); return o; });
    var m = A.length, n = width, transposed = false;
    if (m < n) { A = transpose(A); var t = m; m = n; n = t; transposed = true; }
    var V = [];
    for (var j = 0; j < n; j++) { V.push(new Array(n).fill(0)); V[j][j] = 1; }
    var sweep = 0, maxSweep = 24;
    function colNorm(i) { var s = 0; for (var k = 0; k < m; k++) s += A[k][i] * A[k][i]; return Math.sqrt(s); }
    while (sweep++ < maxSweep) {
      var rotated = false;
      for (var p = 0; p < n; p++) {
        for (var q = p + 1; q < n; q++) {
          var alpha = 0, beta = 0, gamma = 0;
          for (var r = 0; r < m; r++) { alpha += A[r][p] * A[r][p]; beta += A[r][q] * A[r][q]; gamma += A[r][p] * A[r][q]; }
          if (Math.abs(gamma) <= 1e-14 * Math.sqrt(alpha * beta + 1e-300)) continue;
          rotated = true;
          var zeta = (beta - alpha) / (2 * gamma);
          var w = (zeta >= 0 ? 1 : -1) / (Math.abs(zeta) + Math.sqrt(1 + zeta * zeta));
          var c = 1 / Math.sqrt(1 + w * w), s = c * w;
          for (r = 0; r < m; r++) {
            var vp = A[r][p], vq = A[r][q];
            A[r][p] = c * vp - s * vq; A[r][q] = s * vp + c * vq;
          }
          for (r = 0; r < n; r++) {
            var xp = V[r][p], xq = V[r][q];
            V[r][p] = c * xp - s * xq; V[r][q] = s * xp + c * xq;
          }
        }
      }
      if (!rotated) break;
    }
    var sig = [];
    for (var i = 0; i < n; i++) { var nn = colNorm(i); sig.push(nn); for (var k2 = 0; k2 < m; k2++) A[k2][i] = nn > 0 ? A[k2][i] / nn : 0; }
    var order = sig.map(function (v, i) { return i; }).sort(function (a, b) { return sig[b] - sig[a]; });
    var sSorted = order.map(function (i) { return sig[i]; });
    var USorted = [];
    for (var r2 = 0; r2 < m; r2++) { USorted.push(order.map(function (i) { return A[r2][i]; })); }
    var VSorted = [];
    for (var r3 = 0; r3 < n; r3++) { VSorted.push(order.map(function (i) { return V[r3][i]; })); }
    if (transposed) return { U: VSorted, s: sSorted, V: transpose(USorted), singular: sSorted };
    return { U: USorted, s: sSorted, V: VSorted, singular: sSorted };
  }
  function transpose(A) {
    var m = A.length, n = A[0].length, out = [];
    for (var j = 0; j < n; j++) { out.push(new Array(m)); for (var i = 0; i < m; i++) out[j][i] = A[i][j]; }
    return out;
  }

  /* residuals: array of numbers. f: () => number[] */
  function numericJacobian(residuals, theta, opts) {
    opts = opts || {};
    var rel = opts.rel == null ? 1e-5 : opts.rel;
    var floor = opts.floor == null ? 1e-8 : opts.floor;
    var base = residuals();
    /* A row the model cannot evaluate (out of domain, missing point) constrains nothing:
       masking it to zero keeps one bad row from destroying the rank of the whole system.
       The count is reported so the caller can see how much of the data was actually used. */
    var dropped = 0;
    for (var q = 0; q < base.length; q++) if (!isFinite(base[q])) { base[q] = 0; dropped++; }
    var m = base.length, n = theta.length;
    var J = [];
    for (var i = 0; i < m; i++) J.push(new Array(n).fill(0));
    for (var k = 0; k < n; k++) {
      var h = Math.max(Math.abs(theta[k]) * rel, floor);
      var up = theta.slice(); up[k] = theta[k] + h;
      var dn = theta.slice(); dn[k] = theta[k] - h;
      var ru = residuals(up), rd = residuals(dn);
      for (var r = 0; r < m; r++) {
        var d = (ru[r] - rd[r]) / (2 * h);
        J[r][k] = isFinite(d) ? d : 0;
      }
    }
    return { J: J, base: base, h: n, dropped: dropped };
  }

  /* Classify identifiability from the Jacobian of residuals w.r.t. parameters. */
  function identifiability(J, names, opts) {
    opts = opts || {};
    var tol = opts.tol == null ? 1e-8 : opts.tol;
    var weak = opts.weak == null ? 1e-3 : opts.weak;
    var m = J.length, n = names.length;
    if (!m || !n) return { rank: 0, parameters: [], verdict: "no-data", summary: "cannot judge: no equations or parameters" };
    var decomp = svd(J.map(function (r) { return r.slice(); }));
    var s = decomp.s.filter(function (x) { return isFinite(x); });
    var sMax = s.length ? s[0] : 0;
    /* Rank counts directions the data separates, judged per column (see columnRank) rather than
       against σ_max: the same hourly load law written on a millisecond axis and on an hour axis
       has to get the same verdict, and σ_min/σ_max is not invariant to that choice of units.
       σ is still reported, so the scale gap stays visible to whoever reads the report. */
    var cr = columnRank(J, tol);
    var rank = cr.rank;
    /* column-wise participation: how much of parameter j lives inside the resolved subspace */
    var V = decomp.V, out = [];
    for (var j = 0; j < n; j++) {
      var norm = 0, inRange = 0;
      for (var r = 0; r < V.length; r++) {
        var w = V[r][j], sq = w * w;
        norm += sq;
        if (r < rank) inRange += sq;
      }
      var share = norm > 0 ? inRange / norm : 0;
      var grad = 0;
      for (var row = 0; row < m; row++) grad += J[row][j] * J[row][j];
      grad = Math.sqrt(grad);
      out.push({
        name: names[j],
        gradient: grad,
        constrained: share,
        uncertainty: rank > 0 && s[Math.min(rank - 1, s.length - 1)] > 0 ? 1 / s[Math.min(rank - 1, s.length - 1)] : null,
        status: share > 0.999 ? "identified" : (share > 0.02 ? "weak" : "unidentifiable")
      });
    }
    var counts = { identified: 0, weak: 0, unidentifiable: 0 };
    out.forEach(function (x) { counts[x.status]++; });
    var ratio = rank / n;
    return {
      rank: rank, parameters: names.length, observations: m,
      singular: s.map(function (x) { return Number(x.toPrecision(8)); }),
      conditioned: s.length > 1 && s[0] > 0 ? s[Math.min(rank - 1, s.length - 1)] / s[0] : 1,
      counts: counts,
      verdict: rank === n ? "identifiable" : (rank === 0 ? "unidentifiable" : "partially-identifiable"),
      ratio: ratio,
      summary: rank + " independent combination(s) of " + n + " parameter(s) are constrained by " + m + " observation(s)" +
        (rank < n ? "; " + (n - rank) + " direction(s) are invisible to this data — the fit is not unique" : "; the estimate is unique"),
      parameters_ranked: out.slice().sort(function (a, b) { return b.gradient - a.gradient; })
    };
  }

  /* Structural analysis entry point over a bank. */
  function analyzeBank(bank, opts) {
    opts = opts || {};
    /* A symbol is known only if it was GIVEN a value (measurement, constant, declared
       range midpoint by the user). normalize() defaults every role, so reading `value`
       alone would make the whole bank look solved and hide the gap entirely. */
    var known = Object.create(null);
    Object.keys(bank.symbols || {}).forEach(function (k) {
      var s = bank.symbols[k];
      /* A hand-built bank (not passed through normalize) has no `given` marker; there a
         finite value is the only evidence available, so it counts. */
      if (s && s.value != null && isFinite(Number(s.value)) && s.given !== false) known[k] = 1;
    });
    /* A symbol fed by a dataset is data, not an unknown to solve for: sum(t,0,N,P_t) is
       computable even though P_t carries no scalar value. Without this the structural verdict
       contradicts the binder that already resolved the row. */
    (bank.datasets || []).forEach(function (d) {
      if (!d) return;
      var vals = U.Bindings && U.Bindings.valuesOf ? U.Bindings.valuesOf(d) : d.values;
      if (!Array.isArray(vals) || !vals.some(function (v) { return v != null; })) return;
      var idx = d.index || "t";
      if (d.symbol) known[String(d.symbol)] = 1;
      var base = d.base || (d.symbol ? String(d.symbol).split("_")[0] : (d.id ? String(d.id) : ""));
      if (base) { known[String(base) + "_" + idx] = 1; if (!/_/.test(String(base))) known[String(base)] = 1; }
    });
    Object.keys(opts.values || {}).forEach(function (k) { known[k] = 1; });
    var allRelations = (bank.equations || []).concat(bank.constraints || []).map(function (e) {
      if (e.vars && e.vars.length) return e;
      var E = global.Expr, vars = [];
      /* Constraint view: BOTH sides are structural. An equation does not "own" its lhs —
         that is what makes identifiability questions answerable at all. */
      [e.lhs, e.rhs].forEach(function (side) {
        if (!side || !E || !E.tryCompile) return;
        var c = E.tryCompile(side);
        if (c.ok) vars = vars.concat(E.varsOf(c.ast));
      });
      return Object.assign({}, e, { vars: uniq(vars) });
    });
    /* A bound is not an equation. Counting "x <= cap" as a structural row made a
       correctly bounded model look overdetermined (and therefore not "determined")
       even when every output had exactly one defining equation. Bounds remain in
       the bank for the solver and conflict layer; only equalities enter the
       Dulmage–Mendelsohn incidence matrix. */
    var isBound = function (e) { return e && (e.kind === "constraint" || e.kind === "inequality" || e.op === "<=" || e.op === ">="); };
    var eqs = allRelations.filter(function (e) { return !isBound(e); });
    var bounds = allRelations.filter(isBound);
    /* A sum/prod binder, or the index a dataset declares, is a DIMENSION, not an unknown.
       E_i(t) asks for the value of a storage curve at instant t; t is the axis the data lives on,
       not something the solver owes you. Counting it as an unknown made every France node look
       hopeless (46 unknowns for 20 equations) when the real gap was two or three parameters.
       The list stays visible as `dims` so the claim is auditable, not silently dropped. */
    var dims = Object.create(null);
    var srcText = eqs.map(function (e) { return String((e.lhs || "") + " " + (e.rhs || "")); }).join(" ");
    if (U.Bindings && U.Bindings.bindersOf) {
      U.Bindings.bindersOf(srcText).forEach(function (b) { dims[b] = 1; });
    } else {
      String(srcText).replace(/\b(?:sum|prod)\(\s*([A-Za-z][A-Za-z0-9]*)\s*,/g, function (_m, b) { dims[b] = 1; return _m; });
    }
    (bank.datasets || []).forEach(function (d) { if (d && d.index) dims[String(d.index)] = 1; });
    Object.keys(dims).forEach(function (k) { if (!known[k]) known[k] = "dim"; });
    /* Names the evaluator already resolves are not unknowns: counting them made a bank carrying
       pi look underdetermined by one. Only the evaluator's own table decides, so this can never
       disagree with what Expr evaluates. */
    var KNOWN_CONST = (global.Expr && global.Expr.CONSTS) ? Object.keys(global.Expr.CONSTS) : [];
    KNOWN_CONST.forEach(function (k) { if (!known[k]) known[k] = "const"; });
    /* A relation over nothing but known values (budget <= cap, or Q = 900 once Q is given) carries
       no unknown to pin. Counting it as a structural ROW inflated nEq and made every bank holding a
       non-binding constraint look overdetermined — which then read as "the model is testable" when
       nothing was testable. It stays visible as `checkedRelations` so the claim is auditable. */
    var structural = eqs.filter(function (e) {
      return (e.vars || []).some(function (v) { return !known[v]; });
    });
    var checkedRelations = eqs.length - structural.length;
    var inc = incidence(structural, known);
    /* Bounds do not add rows, but their symbols are still unknowns until a
       dataset or a value pins them. Keeping them in `unknowns` lets the
       binding panel show a real drop when a user confirms a series; dropping
       them entirely made "confirm" look like a no-op. */
    bounds.forEach(function (e) {
      (e.vars || []).forEach(function (v) {
        if (known[v] || inc.vars.indexOf(v) >= 0) return;
        inc.vars.push(v);
      });
    });
    inc.nVar = inc.vars.length;
    var m = match(inc);
    var dec = dm(inc, m);
    var bl = blocks(inc, m);
    var gap = gapReport(inc, dec, Object.keys(bank.symbols || {}).reduce(function (a, k) { a[k] = bank.symbols[k].label; return a; }, {}));
    return {
      schema: "u3ve.graph/1.0",
      equations: eqs.length,
      bounds: bounds.length,
      /* rows fed to the structural analysis, and the relations left out because they hold no unknown */
      structuralEquations: structural.length, checkedRelations: checkedRelations,
      unknowns: inc.vars,
      dims: Object.keys(dims).sort(),
      consts: KNOWN_CONST.filter(function (k) { return String(srcText).indexOf(k) >= 0; }),
      matched: m.size,
      square: m.size === inc.nVar && inc.nEq === inc.nVar,
      decomposition: dec,
      blocks: bl,
      gap: gap,
      incidence: { vars: inc.vars, rows: inc.rows.map(function (r, i) { return { id: (eqs[i] && eqs[i].id) || ("eq" + i), vars: r.map(function (v) { return inc.vars[v]; }) }; }) }
    };
  }

// appended into graph.js by patch script
  /* ------------------------------------------------------- residual plan */
  /* A bank mixes two kinds of knowledge: a *law* that holds at every instant of a
     dataset (y = a*x + b) and an *aggregate* that holds once (E = sum(t,0,23, P_t*dt)).
     Fitting a law by evaluating it once over a whole series is meaningless — the series
     symbol collapses to undefined and the Jacobian becomes identically zero, so every
     atlas-driven fit reports "unidentifiable" no matter how much data exists. The plan
     below expands a law into one residual per data row and keeps aggregates as single
     residuals. This is what makes "solve the system against the data" actually work. */
  function seriesEntries(scope) {
    var list = [];
    Object.keys(scope || {}).forEach(function (k) {
      var v = scope[k];
      if (v && v.__series && Array.isArray(v.values)) list.push({ symbol: k, entry: v });
    });
    return list;
  }

  /* Does this equation involve any series symbol (directly or through an index name)? */
  function touchedSeries(vars, entries) {
    var hit = [];
    entries.forEach(function (en) {
      var base = en.entry.base || en.symbol, idx = en.entry.index;
      if (vars.indexOf(en.symbol) >= 0 || (idx && vars.indexOf(idx) >= 0) ||
          (base && vars.indexOf(base) >= 0)) hit.push(en);
    });
    return hit;
  }

  function hasAggregator(ast) {
    var found = false;
    (function walk(n) {
      if (!n || typeof n !== "object" || found) return;
      if (n.t === "call" && (n.name === "sum" || n.name === "prod")) found = true;
      Object.keys(n).forEach(function (k) { var c = n[k]; if (Array.isArray(c)) c.forEach(walk); else if (c && typeof c === "object") walk(c); });
    })(ast);
    return found;
  }

  /* Build the residual functions for a bank under a scope. Returns
     { items: [{ id, fn }], series: n, laws: n, aggregates: n } where fn(theta) -> number. */
  function residualPlan(bank, scope, opts) {
    opts = opts || {};
    var E = global.Expr;
    var entries = seriesEntries(scope);
    var items = [];
    var counts = { series: 0, laws: 0, aggregates: 0, skipped: 0 };
    var rowsOnly = opts.rows == null ? 4096 : opts.rows;
    function baseScope(extra) {
      var sc = Object.create(null);
      Object.keys(scope).forEach(function (k) { if (!scope[k] || !scope[k].__series) sc[k] = scope[k]; });
      entries.forEach(function (en) { sc[en.symbol] = en.entry.missing == null ? null : en.entry.missing; });
      Object.keys(extra || {}).forEach(function (k) { sc[k] = extra[k]; });
      return sc;
    }
    (bank.equations || []).concat(bank.constraints || []).forEach(function (e) {
      if (!e.lhs || !e.rhs) { counts.skipped++; return; }
      var l = E.tryCompile(e.lhs), r = E.tryCompile(e.rhs);
      if (!l.ok || !r.ok) { counts.skipped++; return; }
      var vars = [];
      try { vars = E.varsOf(l.ast).concat(E.varsOf(r.ast)); } catch (err) { vars = e.vars || []; }
      var hits = touchedSeries(vars, entries);
      var agg = hasAggregator(l.ast) || hasAggregator(r.ast);
      if (hits.length && !agg) {
        /* a law: one residual per row of the longest involved series */
        var lead = hits.reduce(function (a, b) { return b.entry.values.length > a.entry.values.length ? b : a; }, hits[0]);
        var n = Math.min(lead.entry.values.length, rowsOnly);
        for (var i = 0; i < n; i++) {
          (function (id, lhsFn, rhsFn, row, rowIndex) {
            var bindings = {};
            hits.forEach(function (en) {
              var pos = row - (en.entry.start || 0);
              bindings[en.symbol] = pos >= 0 && pos < en.entry.values.length ? en.entry.values[pos] : (en.entry.missing == null ? null : en.entry.missing);
            });
            /* bind the axis too: a law holds per observation, and the observation's
               abscissa is part of the data, not something the solver may choose */
            if (lead.entry.index && lead.entry.x && lead.entry.x[rowIndex] != null && isFinite(Number(lead.entry.x[rowIndex]))) {
              bindings[lead.entry.index] = Number(lead.entry.x[rowIndex]);
            }
            items.push({ id: id + "[" + row + "]", fn: function () {
              var sc = baseScope(bindings);
              var a = lhsFn(sc), b = rhsFn(sc);
              return isFinite(a) && isFinite(b) ? a - b : NaN;
            } });
          })(e.id, l.fn, r.fn, (lead.entry.start || 0) + i, i);
        }
        counts.laws += 1; counts.series += n;
        return;
      }
      items.push({ id: e.id, fn: function () {
        var sc = baseScope();
        var a = l.fn(sc), b = r.fn(sc);
        return isFinite(a) && isFinite(b) ? a - b : NaN;
      } });
      if (agg) counts.aggregates++; else counts.laws += 1;
    });
    return { items: items, series: entries.length, counts: counts };
  }

  /* Fit + identifiability in one call: the "is this model estimable from this data" answer. */
  function estimate(bank, opts) {
    opts = opts || {};
    var names = opts.parameters || [];
    var theta0 = names.map(function (n) { return opts.start && opts.start[n] != null ? Number(opts.start[n]) : 1; });
    var scope = bankScope(bank, opts.scope);
    var plan = residualPlan(bank, scope, { rows: opts.rows });
    if (!plan.items.length || !names.length) return { ok: false, why: "nothing-to-fit", residuals: plan.items.length, parameters: names.length, plan: plan.counts };
    function residuals(theta) {
      var vec = theta == null ? theta0 : theta;
      return plan.items.map(function (it) {
        names.forEach(function (nm, i) { scope[nm] = vec[i]; });
        var v;
        try { v = it.fn(); } catch (err) { return NaN; }
        return isFinite(v) ? v : NaN;
      });
    }
    var jac = numericJacobian(residuals, theta0, opts.jacobian);
    var id = identifiability(jac.J, names, opts.identifiability);
    id.residual0 = Math.sqrt(jac.base.reduce(function (s, x) { return isFinite(x) ? s + x * x : s; }, 0));
    id.parameters_used = names;
    id.residuals = plan.items.length;
    id.rows_evaluable = jac.base.filter(function (x) { return isFinite(x); }).length;
    id.plan = plan.counts;
    return id;
  }

  /* ------------------------------------------------------- linear algebra helpers */
  function colScales(J, rows) {
    var n = J.length ? J[0].length : 0, out = [];
    for (var i = 0; i < n; i++) {
      var cn = 0;
      for (var r = 0; r < rows; r++) { var v = J[r][i]; if (isFinite(v)) cn += v * v; }
      cn = Math.sqrt(cn);
      out.push(isFinite(cn) && cn > 1e-300 ? cn : 1);
    }
    return out;
  }

  /* Least squares by pivoted modified Gram–Schmidt on J itself.

     The normal equations are not usable here. On an hourly France load axis stored as epoch
     milliseconds, the columns [1, t] and [t] of ∂r/∂θ correlate to 1 − 6e-19: squaring them to
     form JᵀJ pushes that to 1 − 4e-37, which rounds to exactly 1 in double precision, so the
     Gram determinant is 0 and every linear solve through it either fails or returns garbage.
     QR works on J directly, so the worst case is the condition of J (√ of JᵀJ's) — and column
     pivoting picks the direction the data actually sees first. Returns { x, rank, sv, piv,
     centered } where x is in the ORIGINAL parameter order. */
  /* -------------------------------------------------- what "independent" means, once
     columnRank counts the parameter directions the data actually separates.

     The textbook test — σ_i > tol·σ_max — measures the wrong thing, because σ depends on the
     UNITS a column is written in. A France load law on an axis stored in epoch milliseconds has
     σ_min/σ_max ≈ 6e-19 and would be called rank 1; the identical law on an axis in hours has
     σ_min/σ_max ≈ 1.6e-1 and is called rank 2. Nothing about the model changed, only the choice
     of seconds versus milliseconds, so that verdict is a report on the units, not on the data.

     Here a column is independent when, after the directions already accepted are removed, it
     still carries a usable fraction OF ITSELF — the sine of the angle to the span already taken.
     That is invariant under scaling any column by any constant, which is exactly the property an
     identifiability verdict needs. A genuinely duplicated column survives as 0 and is rejected.
     The singular values are still returned, so a caller can see the scale gap and decide whether
     the axis should be renormalised for readability. */
  function columnRank(J, tol) {
    var t = tol == null ? 1e-9 : tol;
    var m = J.length, n = 0;
    for (var q = 0; q < m; q++) n = Math.max(n, (J[q] && J[q].length) || 0);
    if (!m || !n) return { rank: 0, order: [], tol: t, sv: [] };
    var cols = [];
    for (var c = 0; c < n; c++) {
      var v = new Array(m);
      for (var i = 0; i < m; i++) { var x = J[i] ? J[i][c] : 0; v[i] = isFinite(x) ? x : 0; }
      cols.push(v);
    }
    function nrm(u) { var a = 0; for (var i = 0; i < u.length; i++) a += u[i] * u[i]; return Math.sqrt(a); }
    var own = cols.map(nrm);
    var live = cols.map(function (v) { return v.slice(); });
    var taken = new Array(n).fill(false), basis = [], order = [], sv = [];
    for (var step = 0; step < n; step++) {
      var bestJ = -1, bestV = -1;
      for (var j = 0; j < n; j++) {
        if (taken[j] || !(own[j] > 0)) continue;
        var fr = nrm(live[j]) / own[j];
        if (fr > bestV) { bestV = fr; bestJ = j; }
      }
      if (bestJ < 0 || bestV <= t) break;
      taken[bestJ] = true;
      var w = live[bestJ].slice(), nw = nrm(w);
      if (!(nw > t * own[bestJ])) continue;
      basis.push(w); order.push(bestJ); sv.push(nw);
      for (var j2 = 0; j2 < n; j2++) {
        if (taken[j2] || !(own[j2] > 0)) continue;
        var dp = 0, dn = 0;
        for (var i6 = 0; i6 < m; i6++) { dp += live[j2][i6] * w[i6]; dn += w[i6] * w[i6]; }
        if (!(dn > 0)) continue;
        for (var i7 = 0; i7 < m; i7++) live[j2][i7] -= (dp / dn) * w[i7];
      }
    }
    return { rank: order.length, order: order, sv: sv, tol: t };
  }

  function lstsqQR(J, f, opts) {
    var m = f.length, n0 = 0;
    for (var q = 0; q < m; q++) n0 = Math.max(n0, (J[q] && J[q].length) || 0);
    if (!m || !n0) return null;
    var t = (opts && opts.tol) != null ? opts.tol : 1e-9;
    var rows = [], rhs = [];
    for (var r0 = 0; r0 < m; r0++) if (isFinite(f[r0])) {
      var rr = new Array(n0);
      for (var c0 = 0; c0 < n0; c0++) rr[c0] = isFinite(J[r0][c0]) ? J[r0][c0] : 0;
      rows.push(rr); rhs.push(f[r0]);
    }
    var mr = rows.length;
    if (!mr) return null;
    /* Pivoted modified Gram-Schmidt with the full R kept, so that x is recovered EXACTLY.

       Two choices matter here, and both come from data, not from taste.

       (1) Acceptance is sin(angle) against the column's own norm, not the ratio to the largest
           singular value. On a France load law the columns are [1] and [t] with t an epoch in
           milliseconds, so σmax/σmin is ~5e17 while the two directions are 3.5e-6 apart in
           RELATIVE terms — an ordinary, resolvable slope. Judging by σmax would call this rank 1
           and refuse to separate the intercept from the slope; judging by the surviving fraction
           of each column asks the actual question: does this parameter add information the ones
           already taken do not carry? A truly duplicated column survives as 0 and is rejected.

       (2) R is accumulated in pivot order and solved by back-substitution. Dropping the
           cross-terms (projecting the right-hand side without them) is what made an earlier
           version return a = 4.2e4 for a data set whose correct intercept is -6.1e8: the basis
           vectors are orthogonal, but the PARAMETERS live in the original columns, and the
           map between the two is exactly R. */
    var taken = new Array(n0).fill(false), order = [], basis = [], R = [];
    var cols = [];                       /* the ORIGINAL columns: R must be read from them */
    var live = [];                       /* deflated copies, used only to pick and measure */
    for (var c = 0; c < n0; c++) {
      var v = new Array(mr), w0 = new Array(mr);
      for (var i = 0; i < mr; i++) { v[i] = rows[i][c]; w0[i] = rows[i][c]; }
      cols.push(v); live.push(w0);
    }
    function norm2(u) { var s = 0; for (var i = 0; i < u.length; i++) s += u[i] * u[i]; return Math.sqrt(s); }
    var colNorm0 = cols.map(norm2);
    for (var step = 0; step < n0; step++) {
      /* pivot on the SURVIVING fraction of each column: the parameter whose direction the ones
         already taken explain least is the one the data can still separate */
      var bestJ = -1, bestV = -1;
      for (var j = 0; j < n0; j++) {
        if (taken[j] || !(colNorm0[j] > 0)) continue;
        var nv = norm2(live[j]) / colNorm0[j];
        if (nv > bestV) { bestV = nv; bestJ = j; }
      }
      if (bestJ < 0 || bestV <= t) break;
      taken[bestJ] = true;
      /* R[i][j] = q_i · a_j from the UNMODIFIED column. Deflating first and orthogonalising
         against the same basis twice is what made an earlier version return R[0][1] = 0 for a
         slope column that is 6e12 along the intercept direction — the back-substitution then
         produced an intercept of 4.2e4 for a system whose real answer is -6.1e8. */
      var w = cols[bestJ].slice();
      for (var k = 0; k < order.length; k++) {
        var bb = 0; for (var i2 = 0; i2 < mr; i2++) bb += basis[k][i2] * basis[k][i2];
        if (!(bb > 0)) { R[k][bestJ] = 0; continue; }
        var dot = 0; for (var i3 = 0; i3 < mr; i3++) dot += w[i3] * basis[k][i3];
        var rki = dot / Math.sqrt(bb);
        R[k][bestJ] = rki;
        var qsc = rki / Math.sqrt(bb);
        for (var i4 = 0; i4 < mr; i4++) w[i4] -= qsc * basis[k][i4];
      }
      var nw = norm2(w);
      if (!(nw > t * colNorm0[bestJ])) continue;
      var row = new Array(n0).fill(0); row[bestJ] = nw; R.push(row);
      basis.push(w); order.push(bestJ);
      for (var j2 = 0; j2 < n0; j2++) {
        if (taken[j2] || !(colNorm0[j2] > 0)) continue;
        var dp = 0, dn = 0;
        for (var i6 = 0; i6 < mr; i6++) { dp += live[j2][i6] * w[i6]; dn += w[i6] * w[i6]; }
        if (!(dn > 0)) continue;
        for (var i7 = 0; i7 < mr; i7++) live[j2][i7] -= (dp / dn) * w[i7];
      }
    }
    var rank = order.length;
    if (!rank) return { x: new Array(n0).fill(0), rank: 0, piv: [], rows: mr, rss: null, sv: [], cond: null };
    /* z = R⁻¹ (Qᵀ rhs), then x = P z */
    var qt = basis.map(function (bi) {
      var d = 0, nn = 0;
      for (var i = 0; i < mr; i++) { d += rhs[i] * bi[i]; nn += bi[i] * bi[i]; }
      return d / Math.sqrt(nn);
    });
    var z = new Array(rank).fill(0);
    for (var p0 = rank - 1; p0 >= 0; p0--) {
      var acc = qt[p0];
      for (var j3 = p0 + 1; j3 < rank; j3++) acc -= R[p0][order[j3]] * z[j3];
      z[p0] = acc / R[p0][order[p0]];
    }
    var x = new Array(n0).fill(0);
    for (var k2 = 0; k2 < rank; k2++) x[order[k2]] = z[k2];
    var rss = 0;
    for (var i8 = 0; i8 < mr; i8++) {
      var pred = 0;
      for (var j4 = 0; j4 < n0; j4++) pred += rows[i8][j4] * x[j4];
      var e = rhs[i8] - pred; rss += e * e;
    }
    var sv = R.map(function (rw, ix) { return rw[order[ix]]; });
    return { x: x, rank: rank, piv: order.slice(), rows: mr, rss: rss, sv: sv,
             cond: rank > 1 ? sv[0] / sv[rank - 1] : null };
  }

  /* ------------------------------------------------ the affine path (and why it exists)
     A residual that is LINEAR in the parameters has exactly one optimum, and that optimum is the
     solution of a linear system: no damping schedule, no starting point, no drift. On real atlas
     data this is not an optimisation but a requirement — an hourly France load axis is stored as
     epoch milliseconds, so ∂r/∂a and ∂r/∂b are columns [1] and [t] with correlation 1 − 6e-19.
     Gauss–Newton through the normal equations squares that to 1 − 4e-37, which is 1.0 in double
     precision: the Gram matrix is singular, the iterate wanders, and the bank ends up reporting an
     intercept of −5.8e8 for data around 4.1e4. Solved as an affine system on J itself, the same
     bank returns the textbook answer.
     Linearity is verified, not assumed: the residual is re-evaluated and compared with the linear
     prediction. A nonlinear bank fails that check and keeps the iterative path untouched. */
  /* ------------------------------------------------------ the affine path
     A residual that is LINEAR in the parameters has exactly one optimum, and it is the solution
     of a linear system — no damping schedule, no starting point, no drift.

     This is a requirement, not an optimisation. On real atlas data Gauss–Newton through the
     normal equations cannot work at all: an hourly France load axis is stored as epoch
     milliseconds, so the design columns are [1] and [t] with t ~ 1.79e12, their correlation is
     1 − 6e-19, and squaring them to form JᵀJ gives 1 − 4e-37, which IS 1.0 in double precision.
     The Gram determinant vanishes, the iterate wanders, and the bank reports an intercept of
     −5.8e8 for data around 4.1e4 while claiming the fit converged.

     The design matrix is therefore built WITHOUT finite differences. If r is affine in θ then
        r(θ) = r(0) + Σ_j θ_j · ( r(e_j) − r(0) ),
     so column j is one residual evaluation at the unit vector e_j — n + 1 passes, each exact:
     no h to choose, no quotient to lose digits through. (An earlier version estimated the
     Jacobian at two step sizes and called the model nonlinear when they disagreed; on an epoch
     axis the quotient error of ∂r/∂b = t is ulp(t)/2h ≈ 1e-4, so genuinely linear France load
     laws were rejected and handed back to the solver that cannot solve them.)

     Affineness is then VERIFIED, not assumed, at two interior probe points: a model that is
     nonlinear in the parameters (a·b, exp(c·t) with c free, θ² ) fails the identity by orders of
     magnitude and keeps the iterative path exactly as it was. */
  function affineModel(residual, n, opts) {
    if (!(n > 0)) return null;
    var zero = new Array(n).fill(0);
    var r0 = residual(zero);
    if (!r0.some(function (v) { return isFinite(v); })) return null;
    var cols = [];
    for (var j = 0; j < n; j++) {
      var ej = new Array(n).fill(0); ej[j] = 1;
      var fj = residual(ej), col = new Array(r0.length);
      for (var r = 0; r < r0.length; r++) {
        if (!isFinite(fj[r]) || !isFinite(r0[r])) { col[r] = NaN; continue; }
        col[r] = fj[r] - r0[r];
      }
      cols.push(col);
    }
    /* assemble row-major: rows[i][j] = coefficient of θ_j in residual i */
    var rows = [];
    for (var i = 0; i < r0.length; i++) rows.push(cols.map(function (c) { return c[i]; }));
    return { J: rows, base: r0, rhs: r0.map(function (v) { return isFinite(v) ? -v : NaN; }) };
  }

  /* r(θ) must equal r(0) + Cθ at points the construction never visited. */
  function affineHolds(residual, am, theta, n, opts) {
    var probes = [
      theta.map(function (v, i) { return v * 0.5 + (i % 3) - 1; }),
      theta.map(function (v, i) { return -v * 1.75 + (i % 2 ? 2 : -3); })
    ];
    var tolf = (opts && opts.affineTol != null) ? opts.affineTol : 1e-7;
    var worst = 0;
    for (var p = 0; p < probes.length; p++) {
      var th = probes[p], got = residual(th), sc = am.J[p % am.J.length];
      for (var r = 0; r < got.length; r++) {
        if (!isFinite(am.base[r]) || !isFinite(got[r])) continue;
        var pred = am.base[r], travel = Math.abs(am.base[r]);
        for (var k = 0; k < n; k++) { var dk = (am.J[r][k] || 0) * th[k]; pred += dk; travel += Math.abs(dk); }
        /* The yardstick is the scale the arithmetic travelled through, not 1: on an epoch axis the
           residual starts at ~1.8e12 and cancels to ~4e4, so rounding alone moves ~1e-4 absolute.
           Measuring against 1 reads true linearity as a violation; measuring against travel keeps
           a real nonlinearity visible, which misses by orders of magnitude instead of units. */
        var dev = Math.abs(got[r] - pred) / Math.max(travel, Math.abs(got[r]), 1e-30);
        if (dev > worst) worst = dev;
      }
    }
    return { holds: worst <= tolf, deviation: worst };
  }

  function affineSolve(residual, jacUnused, theta, names, opts) {
    var n = names.length;
    var am = affineModel(residual, n, opts);
    if (!am) return { affine: false };
    var sol = lstsqQR(am.J, am.rhs, opts);
    if (!sol || !sol.rows || !sol.rank) return { affine: false, rank: sol && sol.rank };
    var cand = sol.x.slice(0, n);
    while (cand.length < n) cand.push(0);
    for (var c = 0; c < n; c++) if (!isFinite(cand[c])) return { affine: false };
    /* A parameter direction the data does not separate is NOT solved for: QR will happily hand
       back some number along a dependent column, and showing it as a result is the failure mode
       this whole layer exists to prevent. */
    if (sol.rank < n) return { affine: false, rank: sol.rank, parameters: n, deficient: true };
    var hold = affineHolds(residual, am, cand, n, opts);
    if (!hold.holds) return { affine: false, deviation: hold.deviation };
    var f1 = residual(cand);
    var best = sumSq(f1), bestTheta = cand, passes = 0;
    /* Refinement in the SAME exact columns: the correction of an affine system is another affine
       solve, so no derivative estimate is involved and no conditioning is invented. */
    for (var p = 0; p < 2; p++) {
      var cur = residual(bestTheta);
      var am2 = { J: am.J, base: cur, rhs: cur.map(function (v) { return isFinite(v) ? -v : NaN; }) };
      var corr = lstsqQR(am2.J, am2.rhs, opts);
      if (!corr || !corr.rows || corr.rank < n) break;
      var next = bestTheta.map(function (v, k) { return v + corr.x[k]; });
      var rc = sumSq(residual(next));
      if (!(rc.cost < best.cost * (1 - 1e-14))) break;
      best = rc; bestTheta = next; passes++;
    }
    return { affine: true, theta: bestTheta, deviation: hold.deviation, passes: passes,
             rank: sol.rank, cond: sol.cond, cost: best.cost, design: am.J };
  }

  /* Solve the bank's parameters against the data — the last step of "build the system,
     then find the solution in it". Gauss–Newton with Levenberg damping on the normal
     equations, seeded at `start`, reported together with the identifiability verdict
     so a number is never shown without its trustworthiness. */
  function leastSquares(bank, opts) {
    opts = opts || {};
    var E = global.Expr;
    if (!E || !E.tryCompile) return { ok: false, why: "expr-missing" };
    var names = opts.parameters || [];
    if (!names.length) return { ok: false, why: "no-parameters" };
    var scope = bankScope(bank, opts.scope);
    var plan = residualPlan(bank, scope, { rows: opts.rows });
    if (!plan.items.length) return { ok: false, why: "nothing-to-fit", plan: plan.counts };
    var theta = names.map(function (n) { return opts.start && opts.start[n] != null ? Number(opts.start[n]) : 1; });
    /* numericJacobian asks for the baseline vector with no argument, so the iterate
       must be read from the closure when `th` is absent. Rows that do not involve a
       parameter contribute a zero derivative, which is exactly the honest answer. */
    function residual(th) {
      var vec = th == null ? theta : th;
      return plan.items.map(function (it) {
        names.forEach(function (nm, i) { scope[nm] = vec[i]; });
        var v;
        try { v = it.fn(); } catch (err) { return NaN; }
        return isFinite(v) ? v : NaN;
      });
    }
    var lam = opts.lambda == null ? 1e-3 : opts.lambda;
    var iters = opts.iterations == null ? 60 : opts.iterations;
    var best = sumSq(residual(theta));
    var cost = best.cost, used = best.used;
    var history = [cost], converged = false, jac = null, out_affine_note = null;
    /* Affine first. A residual linear in the parameters has its optimum as the solution of a
       linear system, so it is obtained directly and then refined — no damping schedule, no
       drift, no dependence on where the search started. Nonlinear banks are detected by the
       linearity check and continue into the iteration below unchanged. */
    if (opts.affine !== false) {
      var jac0 = numericJacobian(residual, theta, opts);
      var af = affineSolve(residual, jac0, theta, names, opts);
      if (af && !af.affine) out_affine_note = af;
      if (af && af.affine) {
        theta = af.theta;
        var after = sumSq(residual(theta));
        cost = after.cost; used = after.used;
        history.push(cost);
        converged = true;
        jac = null;   /* the reported Jacobian is rebuilt from the final theta below */
        var fitA = Object.create(null);
        names.forEach(function (nm, i) { fitA[nm] = theta[i]; });
        var jacFinalA = numericJacobian(residual, theta, opts);
        var idA = identifiability(jacFinalA.J, names, opts);
        var nothingA = used === 0 || !isFinite(cost) || idA.rank === 0;
        var covA = plan.items.length ? used / plan.items.length : 0;
        var outA = {
          ok: !nothingA, parameters: fitA, fit: fitA, cost: cost,
          rmse: used ? Math.sqrt(cost / used) : null,
          iterations: history.length - 1, converged: converged && !nothingA,
          residual: residual(theta), equations: plan.items.length, residuals: plan.items.length,
          plan: plan.counts, rows_used: used, rows_dropped: plan.items.length - used,
          coverage: Number(covA.toPrecision(4)), parameterNames: names.slice(),
          identifiability: idA, trace: history.slice(0, 40),
          method: "affine-lsq", deviation: af.deviation, refinement_passes: af.passes,
          conditioning: af.cond, design_columns: af.design ? af.design[0] ? af.design[0].length : 0 : 0
        };
        if (nothingA) outA.why = !isFinite(cost) ? "cost-not-finite"
          : (idA.rank === 0 ? "parameters-unconstrained" : "no-evaluable-rows");
        else if (covA < 1) outA.why = "partial-data";
        outA.trusted = !nothingA && idA.verdict === "identifiable" && covA === 1;
        outA.coverage_note = covA < 1 ? ("only " + used + " of " + plan.items.length + " residual row(s) could be evaluated") : null;
        outA.summary = nothingA ? "no solution: " + (outA.why || "unusable rows")
          : (idA.summary || "affine least-squares solution");
        return outA;
      }
    }
    for (var it = 0; it < iters; it++) {
      jac = numericJacobian(residual, theta, opts.jacobian);
      var J = jac.J, f = jac.base;
      var fCost = sumSqOnly(f);
      if (!isFinite(fCost) || !sumSq(f).used) break;
      var n = theta.length;
      /* Column preconditioning, because the parameters of a real model do not share a scale.
         On an hourly France load law, t is an epoch in milliseconds (~1.79e12) while a is in MW
         (~5e4): the Jacobian columns then differ by 11 orders of magnitude, one Levenberg–Marquardt
         lambda damps the small column to zero and the solver "converges" to a huge, useless a.
         Scaling each column to unit norm makes λ mean the same thing in every direction — a change
         of coordinates only: the objective, the residuals and the rank are untouched. */
      /* Damped solve by QR, not by the normal equations.
         min‖Jδ+f‖² + λ‖δ‖² is the same optimum as the least-squares problem with n extra rows
         √λ·e_i appended to J and zeros appended to f — solved on J directly. That matters because
         JᵀJ is unusable on real atlas axes: with t an epoch in milliseconds the columns of J
         correlate to 1 − 6e-19, JᵀJ to 1 − 4e-37, which IS 1.0 in double precision, so the Gram
         determinant vanishes and every step through it is arbitrary. The damping is applied in the
         column-normalised basis so one λ means the same relative trust in every parameter,
         whatever unit that parameter carries. */
      var scl = colScales(J, f.length);
      var Ja = [], fa = [];
      for (var r = 0; r < f.length; r++) {
        if (!isFinite(f[r])) continue;
        var rw = new Array(n);
        for (var i = 0; i < n; i++) rw[i] = J[r][i] / scl[i];
        Ja.push(rw); fa.push(f[r]);
      }
      var root = Math.sqrt(Math.max(lam, 1e-14));
      for (var d = 0; d < n; d++) {
        var er = new Array(n).fill(0); er[d] = root;
        Ja.push(er); fa.push(0);
      }
      var qs = lstsqQR(Ja, fa.map(function (v) { return -v; }), { tol: 1e-12 });
      if (!qs || !qs.rows) break;
      var step = qs.x;
      var next = theta.map(function (v, k) { return v + step[k] / scl[k]; });
      var tried = sumSq(residual(next)), cn = tried.cost;
      if (!isFinite(cn) || !tried.used) { lam *= 4; continue; }
      if (cn < cost) { used = tried.used; theta = next; var rel = (cost - cn) / Math.max(cost, 1e-12); cost = cn; history.push(cost); lam = Math.max(lam * 0.5, 1e-9); if (rel < 1e-10) { converged = true; break; } }
      else { lam *= 4; if (lam > 1e8) break; }
    }
    var fit = Object.create(null);
    names.forEach(function (nm, i) { fit[nm] = theta[i]; });
    var jacFinal = numericJacobian(residual, theta, opts.jacobian);
    var id = identifiability(jacFinal.J, names, opts.identifiability);
    /* INV-7: a fit that never evaluated a single real row has not solved anything —
       reporting cost 0 there would present a non-result as a solution. */
    /* Two ways a fit is not a fit: no row evaluated, or every evaluated row is blind to
       the parameters (rank 0). In both cases a zero cost is an artefact, not a solution. */
    var nothing = used === 0 || !isFinite(cost) || id.rank === 0;
    /* Rows the model could not evaluate are not evidence: a fit over 4 of 12 rows may be
       reported, but it may not be presented as the model fitting the data. */
    var coverage = plan.items.length ? used / plan.items.length : 0;
    var out = {
      /* `fit` is the same map under the name the UI and the gate read; keeping both
         avoids a rename silently breaking an existing consumer. */
      ok: !nothing, parameters: fit, fit: fit, cost: cost,
      rmse: used ? Math.sqrt(cost / used) : null,
      iterations: history.length - 1, converged: converged && !nothing, residual: residual(theta),
      equations: plan.items.length, residuals: plan.items.length, plan: plan.counts,
      rows_used: used, rows_dropped: plan.items.length - used, coverage: Number(coverage.toPrecision(4)),
      /* names in declaration order: consumers must not depend on key enumeration */
      parameterNames: names.slice(),
      identifiability: id, trace: history.slice(0, 40)
    };
    if (out_affine_note) out.affine_skipped = {
      rank: out_affine_note.rank, parameters: out_affine_note.parameters,
      deviation: out_affine_note.deviation, deficient: !!out_affine_note.deficient };
    if (nothing) out.why = !isFinite(cost) ? "cost-not-finite" : (id.rank === 0 ? "parameters-unconstrained" : "no-evaluable-rows");
    else if (coverage < 1) out.why = "partial-data";
    out.trusted = !nothing && converged && id.verdict === "identifiable" && coverage === 1;
    out.coverage_note = coverage < 1 ? ("only " + used + " of " + plan.items.length + " residual row(s) could be evaluated") : null;
    out.summary = nothing
      ? (id.rank === 0 && used
        ? "fit impossible: " + used + " of " + plan.items.length + " residual row(s) evaluated but none depends on the parameter(s) — the data does not see them"
        : "fit impossible: none of the " + plan.items.length + " residual row(s) could be evaluated from the bank")
      : (out.trusted ? "fit converged and is identifiable" : "fit reported but not trustworthy") +
        " · rmse " + (isFinite(out.rmse) ? Number(out.rmse.toPrecision(4)) : "—") + " · " + id.summary;
    return out;
  }
  /* Squared cost over the rows that evaluated, with the usable-row count returned
     alongside it. Shared mutable state would make the result depend on call order,
     so the counts travel with the value instead. */
  function sumSq(v) {
    var total = 0, used = 0;
    for (var i = 0; i < v.length; i++) {
      var x = v[i];
      if (!isFinite(x)) continue;
      total += x * x; used++;
    }
    return { cost: total, used: used, dropped: v.length - used };
  }
  function sumSqOnly(v) { return sumSq(v).cost; }
  /* (kept as a helper: the loop needs the scalar, the report needs the row counts) */
  /* Gaussian elimination with partial pivoting (self-contained: no solver dependency). */
  function solveLinear(A, b) {
    var n = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var piv = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (Math.abs(M[piv][c]) < 1e-14) return null;
      var t = M[c]; M[c] = M[piv]; M[piv] = t;
      for (var i = c + 1; i < n; i++) {
        var f = M[i][c] / M[c][c];
        if (!f) continue;
        for (var j = c; j <= n; j++) M[i][j] -= f * M[c][j];
      }
    }
    var x = new Array(n);
    for (var i2 = n - 1; i2 >= 0; i2--) {
      var s2 = M[i2][n];
      for (var j2 = i2 + 1; j2 < n; j2++) s2 -= M[i2][j2] * x[j2];
      x[i2] = s2 / M[i2][i2];
    }
    return x.every(isFinite) ? x : null;
  }

  U.ModelGraph = {
    incidence: incidence, match: match, dm: dm, blocks: blocks,
    analyzeBank: analyzeBank, estimate: estimate, leastSquares: leastSquares,
    residualPlan: residualPlan,
    /* internals exposed for the gates only: the affine path and the rank definition are the two
       places where a subtle numerical choice decides whether France data solves at all. */
    lstsqQR: lstsqQR, affineModel: affineModel, affineSolve: affineSolve, columnRank: columnRank, seriesEntries: seriesEntries,
    svd: svd, numericJacobian: numericJacobian, identifiability: identifiability,
    version: "u3ve.graph/1.0"
  };
})(typeof window !== "undefined" ? window : globalThis);
