/* U3VE Nexus DAE solver.
   Backward-Euler integration for index-1 semi-explicit systems plus damped
   Newton with a numerical Jacobian. No eval, no Function, no external solver.
   The solver is deterministic: same model, same parameters, same rows. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var MAX_STEPS = 5000;

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function norm(v) { var m = 0; for (var i = 0; i < v.length; i++) m = Math.max(m, Math.abs(v[i])); return m; }
  function solveLinear(A, b) {
    var n = b.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var piv = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (Math.abs(M[piv][c]) < 1e-14) return null;
      if (piv !== c) { var tmp = M[piv]; M[piv] = M[c]; M[c] = tmp; }
      var d = M[c][c];
      for (var k = c; k <= n; k++) M[c][k] /= d;
      for (var rr = 0; rr < n; rr++) {
        if (rr === c) continue;
        var f = M[rr][c];
        if (!f) continue;
        for (var kk = c; kk <= n; kk++) M[rr][kk] -= f * M[c][kk];
      }
    }
    return M.map(function (row) { return row[n]; });
  }
  function normalStep(J, F, lambda) {
    var n = F.length;
    var A = [], b = [];
    for (var i = 0; i < n; i++) {
      A.push(new Array(n).fill(0)); b.push(0);
    }
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        var s = 0;
        for (var k = 0; k < n; k++) s += J[k][r] * J[k][c];
        A[r][c] = s + (r === c ? lambda : 0);
      }
      var t = 0;
      for (var k2 = 0; k2 < n; k2++) t -= J[k2][r] * F[k2];
      b[r] = t;
    }
    return solveLinear(A, b);
  }

  function compileSystem(system) {
    var eqs = system.equations.map(function (e) {
      var l = e.lhsAst || (global.Expr.tryCompile(e.lhs).ast);
      var r = e.rhsAst || (global.Expr.tryCompile(e.rhs).ast);
      return { e: e, l: l, r: r };
    });
    var derivatives = Object.create(null);
    (system.states || []).forEach(function (s) { derivatives[s.derivative] = s.id; });
    return { eqs: eqs, derivatives: derivatives };
  }
  function baseScope(system, t, values) {
    var scope = Object.create(null);
    Object.keys(system.symbols).forEach(function (id) {
      var s = system.symbols[id];
      if (s.role === "parameter" || s.role === "constant") {
        scope[id] = isNum(s.value) ? s.value : 0;
      } else if (s.role === "time") {
        scope[id] = t;
      } else if (values && values[id] != null) {
        scope[id] = values[id];
      }
    });
    scope.t = t;
    scope.dt = isNum(system.options.dt) ? system.options.dt : 1;
    return scope;
  }
  function evalResiduals(compiled, scope, ids) {
    var out = [];
    for (var i = 0; i < compiled.eqs.length; i++) {
      var q = compiled.eqs[i];
      try {
        var a = global.Expr.evaluate(q.l, scope), b = global.Expr.evaluate(q.r, scope);
        var v = a - b;
        out.push(isFinite(v) ? v : NaN);
      } catch (e) {
        out.push(NaN);
      }
    }
    return out;
  }
  function residualFor(compiled, system, x, ids, base, prev, t, dt, includeDerivatives) {
    var scope = Object.assign(Object.create(null), base);
    ids.forEach(function (id, i) { scope[id] = x[i]; });
    if (includeDerivatives) {
      Object.keys(compiled.derivatives).forEach(function (d) {
        var state = compiled.derivatives[d];
        if (scope[state] != null && prev[state] != null) scope[d] = (scope[state] - prev[state]) / dt;
      });
    }
    var out = evalResiduals(compiled, scope, ids);
    return out;
  }
  function solveNonlinear(compiled, system, ids, base, prev, t, dt, opts, includeDerivatives) {
    opts = opts || {};
    var maxIter = opts.maxIterations || 40, tol = opts.tolerance || 1e-7;
    var x = ids.map(function (id) {
      if (base[id] != null && isNum(base[id])) return base[id];
      return 0;
    });
    var F = residualFor(compiled, system, x, ids, base, prev, t, dt, includeDerivatives);
    if (F.some(function (v) { return !isFinite(v); })) return { ok: false, x: x, residual: Infinity, iterations: 0, error: "non-finite residual at initial guess" };
    var best = { ok: true, x: x.slice(), residual: norm(F), iterations: 0 };
    for (var it = 0; it < maxIter; it++) {
      var n = norm(F);
      if (n < tol) return { ok: true, x: x, residual: n, iterations: it };
      var J = [];
      for (var i = 0; i < F.length; i++) J.push(new Array(x.length).fill(0));
      var okJac = true;
      for (var j = 0; j < x.length; j++) {
        var eps = 1e-6 * Math.max(1, Math.abs(x[j]));
        var xp = x.slice(); xp[j] += eps;
        var Fp = residualFor(compiled, system, xp, ids, base, prev, t, dt, includeDerivatives);
        if (Fp.some(function (v) { return !isFinite(v); })) { okJac = false; break; }
        for (var k = 0; k < F.length; k++) J[k][j] = (Fp[k] - F[k]) / eps;
      }
      if (!okJac) break;
      var dx = solveLinear(J, F.map(function (v) { return -v; }));
      if (!dx) dx = normalStep(J, F, 1e-6);
      if (!dx) dx = normalStep(J, F, 1e-2);
      if (!dx) break;
      var alpha = 1, accepted = false;
      for (var ls = 0; ls < 8; ls++) {
        var xn = x.map(function (v, idx) { return v + alpha * dx[idx]; });
        var Fn = residualFor(compiled, system, xn, ids, base, prev, t, dt, includeDerivatives);
        if (Fn.some(function (v) { return !isFinite(v); })) { alpha *= 0.5; continue; }
        if (norm(Fn) < n * (1 - 1e-4 * alpha) || norm(Fn) < tol) {
          x = xn; F = Fn; accepted = true;
          if (norm(Fn) < best.residual) best = { ok: true, x: x.slice(), residual: norm(Fn), iterations: it + 1 };
          break;
        }
        alpha *= 0.5;
      }
      if (!accepted) break;
    }
    var finalNorm = norm(F);
    if (finalNorm < tol) return { ok: true, x: x, residual: finalNorm, iterations: maxIter };
    return { ok: false, x: x, residual: finalNorm, iterations: maxIter, error: "Newton did not converge (residual " + finalNorm.toExponential(2) + ")" };
  }

  function initial(system, opts) {
    var compiled = compileSystem(system);
    var values = Object.create(null);
    (system.states || []).forEach(function (s) { values[s.id] = isNum(s.initial) ? s.initial : 0; });
    Object.keys(system.symbols).forEach(function (id) {
      var s = system.symbols[id];
      if (s.role === "state" && values[id] == null) values[id] = isNum(s.initial) ? s.initial : (isNum(s.value) ? s.value : 0);
      if (s.role === "algebraic" || s.role === "output") values[id] = isNum(s.value) ? s.value : 0;
    });
    var ids = Object.keys(system.symbols).filter(function (id) {
      var r = system.symbols[id].role;
      return r === "algebraic" || r === "output";
    });
    // Algebraic initialization: derivative equations are excluded; states are fixed.
    var full = compiled.eqs;
    var algebraicEqs = full.filter(function (q) {
      var e = q.e;
      if (e.kind === "differential" || e.derivative) return false;
      return !(e.vars || []).some(function (v) { return system.symbols[v] && system.symbols[v].role === "derivative"; });
    });
    if (algebraicEqs.length !== ids.length) {
      return { ok: false, values: values, residual: Infinity, error: "initialization is not square: " + algebraicEqs.length + " algebraic equations, " + ids.length + " algebraic unknowns" };
    }
    var saved = compiled.eqs; compiled.eqs = algebraicEqs;
    var res = solveNonlinear(compiled, system, ids, baseScope(system, system.options.t0, values), values, system.options.t0, 0, opts, false);
    compiled.eqs = saved;
    if (res.ok) { ids.forEach(function (id, i) { values[id] = res.x[i]; }); }
    return { ok: res.ok, values: values, residual: res.residual, iterations: res.iterations, error: res.error || null };
  }

  function checkConstraints(system, values, t) {
    var out = [];
    var scope = baseScope(system, t, values);
    (system.constraints || []).forEach(function (c) {
      var l = global.Expr.tryCompile(c.lhs), r = global.Expr.tryCompile(c.rhs);
      if (!l.ok || !r.ok) return;
      try {
        var a = global.Expr.evaluate(l.ast, scope), b = global.Expr.evaluate(r.ast, scope);
        var ok = c.op === "<=" ? a <= b + 1e-9 : c.op === ">=" ? a >= b - 1e-9 : c.op === "<" ? a < b : c.op === ">" ? a > b : c.op === "!=" ? a !== b : Math.abs(a - b) < 1e-9;
        if (!ok) out.push({ id: c.id, lhs: a, op: c.op, rhs: b, message: c.message || "", provenance: c.provenance });
      } catch (e) { out.push({ id: c.id, error: e.message, message: c.message || "" }); }
    });
    return out;
  }

  function solve(system, opts) {
    opts = opts || {};
    var structure = U.NexusStructure ? U.NexusStructure.analyze(system) : null;
    if (structure && !structure.square) {
      return { ok: false, error: "structural analysis: system is not square", structure: structure, rows: [], series: {}, diagnostics: structure.diagnostics };
    }
    if (structure && structure.pantelides && structure.pantelides.highIndex) {
      return { ok: false, error: "structural analysis: high-index DAE is outside the v13 index-1 solver", structure: structure, rows: [], series: {}, diagnostics: structure.diagnostics };
    }
    if (system.diagnostics && system.diagnostics.some(function (d) { return d.severity === "error"; }) && !opts.force) {
      return { ok: false, error: "system has assembly errors", rows: [], series: {}, diagnostics: system.diagnostics };
    }
    var compiled = compileSystem(system);
    var init = initial(system, opts);
    if (!init.ok) return { ok: false, error: "initialization failed: " + init.error, init: init, rows: [], series: {}, structure: structure };
    var t0 = isNum(system.options.t0) ? system.options.t0 : 0;
    var t1 = isNum(system.options.t1) ? system.options.t1 : 24;
    var dt = isNum(system.options.dt) && system.options.dt > 0 ? system.options.dt : 1;
    var values = Object.assign(Object.create(null), init.values);
    var rows = [], series = {}, maxResidual = init.residual, totalIterations = init.iterations || 0;
    var ids = Object.keys(system.symbols).filter(function (id) {
      var r = system.symbols[id].role;
      return r === "state" || r === "algebraic" || r === "output";
    });
    var maxSteps = Math.max(1, Math.ceil((t1 - t0) / dt));
    if (maxSteps > MAX_STEPS) {
      return { ok: false, error: "time horizon needs " + maxSteps + " steps; the limit is " + MAX_STEPS, rows: [], series: {}, structure: structure, maxResidual: Infinity, iterations: 0, constraintViolations: [], metrics: null, diagnostics: (structure ? structure.diagnostics : []).concat(system.diagnostics || []) };
    }
    function pushRow(t) {
      var row = { t: t, values: {} };
      ids.forEach(function (id) { row.values[id] = values[id]; });
      rows.push(row);
      Object.keys(row.values).forEach(function (id) { (series[id] = series[id] || []).push(row.values[id]); });
    }
    pushRow(t0);
    var step = 0;
    var failed = null;
    for (step = 1; step <= maxSteps; step++) {
      var t = t0 + step * dt;
      var prev = Object.assign(Object.create(null), values);
      var res = solveNonlinear(compiled, system, ids, baseScope(system, t, values), prev, t, dt, Object.assign({}, system.options, opts), true);
      if (!res.ok) { failed = { t: t, error: res.error, residual: res.residual }; break; }
      ids.forEach(function (id, i) { values[id] = res.x[i]; });
      maxResidual = Math.max(maxResidual, res.residual);
      totalIterations += res.iterations || 0;
      pushRow(t);
    }
    series.t = rows.map(function (r) { return r.t; });
    var violations = [];
    rows.forEach(function (r) { violations = violations.concat(checkConstraints(system, r.values, r.t)); });
    var summary = metrics(system, rows, violations);
    return {
      ok: !failed, error: failed ? failed.error : null, failedAt: failed,
      rows: rows, series: series, initial: init, structure: structure,
      maxResidual: maxResidual, iterations: totalIterations,
      constraintViolations: violations, metrics: summary,
      diagnostics: (structure ? structure.diagnostics : []).concat(system.diagnostics || [])
    };
  }

  function metrics(system, rows, violations) {
    var out = { cost: 0, co2: 0, unserved: 0, export: 0, maxLine: null, socMin: null, socMax: null, energy: 0 };
    // Backward Euler rows after t0 represent the intervals; the initial row is not an interval.
    var intervals = rows.slice(1);
    function sum(id) { return intervals.reduce(function (a, r) { var v = r.values[id]; return a + (isFinite(v) ? v : 0); }, 0); }
    function max(id) { return rows.reduce(function (a, r) { var v = r.values[id]; return isFinite(v) ? Math.max(a, v) : a; }, -Infinity); }
    function min(id) { return rows.reduce(function (a, r) { var v = r.values[id]; return isFinite(v) ? Math.min(a, v) : a; }, Infinity); }
    var dt = isNum(system.options.dt) ? system.options.dt : 1;
    var connected = system.connectedComponents || null;
    Object.keys(system.symbols).forEach(function (id) {
      var s = system.symbols[id];
      if (s.role === "parameter") return;
      if (s.quantity === "activePower" && s.component) {
        var c = system.componentMap[s.component] && system.componentMap[s.component].component;
        if (!c || (connected && !connected[s.component])) return;
        if (c.type === "Gas") out.cost += sum(id) * dt * (c.params.cost || 0);
        if (c.type === "Interconnector") {
          out.cost += intervals.reduce(function (a, r) { return a + Math.max(0, r.values[id] || 0); }, 0) * dt * (c.params.price || 0);
          out.co2 += intervals.reduce(function (a, r) { return a + Math.max(0, r.values[id] || 0); }, 0) * dt * (c.params.co2 || 0);
          var cap = c.params.capacity || 0;
          out.unserved += intervals.reduce(function (a, r) { return a + Math.max(0, (r.values[id] || 0) - cap); }, 0) * dt;
          out.export += intervals.reduce(function (a, r) { return a + Math.max(0, -(r.values[id] || 0) - cap); }, 0) * dt;
        }
      }
      if (s.quantity === "co2Rate" && (!s.component || !connected || connected[s.component])) out.co2 += sum(id) * dt;
      if (s.quantity === "stateOfCharge" && (!s.component || !connected || connected[s.component])) {
        var lo = min(id), hi = max(id);
        out.socMin = out.socMin == null ? lo : Math.min(out.socMin, lo);
        out.socMax = out.socMax == null ? hi : Math.max(out.socMax, hi);
      }
      if (s.quantity === "activePower" && s.label === "P A→B") {
        var lineMax = Math.max(Math.abs(max(id)), Math.abs(min(id)));
        out.maxLine = out.maxLine == null ? lineMax : Math.max(out.maxLine, lineMax);
      }
    });
    out.violations = violations.length;
    return out;
  }

  U.NexusDAE = { solve: solve, initial: initial, checkConstraints: checkConstraints, metrics: metrics, solveLinear: solveLinear };
})(window);
