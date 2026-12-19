/* U3VE Solver Workbench core.
   Deterministic, dependency-free numerical layer for equation banks. It parses a
   small declarative problem language, solves algebraic systems, optimises with
   box bounds and penalties, integrates ODEs, fits parameters to data, analyses
   identifiability and explores parameter slices. No eval, no network, no random
   starts: every run is reproducible from the text and the options. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PROBLEM_SCHEMA = "u3ve.solver.problem/1.0";
  var SOLUTION_SCHEMA = "u3ve.solver.solution/1.1";
  var OPS = { "<": 1, ">": 1, "<=": 1, ">=": 1, "==": 1, "!=": 1 };

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function normInf(v) { var m = 0; for (var i = 0; i < v.length; i++) m = Math.max(m, Math.abs(v[i])); return m; }
  function norm2(v) { var s = 0; for (var i = 0; i < v.length; i++) s += v[i] * v[i]; return Math.sqrt(s); }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function uniq(a) { var seen = Object.create(null), out = []; a.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } }); return out; }
  function num(v, fallback) {
    if (typeof v === "number") return isFinite(v) ? v : fallback;
    if (typeof v !== "string" || !v.trim()) return fallback;
    var s = v.trim().replace(/\s+/g, "").replace(/[−–—]/g, "-");
    if (s.indexOf(",") >= 0 && s.indexOf(".") < 0) s = s.replace(",", ".");
    var n = Number(s);
    return isFinite(n) ? n : fallback;
  }
  function clean(s) {
    return String(s == null ? "" : s)
      .replace(/[−–—]/g, "-").replace(/[·×]/g, "*").replace(/÷/g, "/")
      .replace(/²/g, "^2").replace(/³/g, "^3").replace(/√/g, "sqrt")
      .replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/≠/g, "!=")
      .replace(/π/g, "pi").replace(/∈/g, "in").trim();
  }
  function expr(src) {
    if (!global.Expr) return { ok: false, error: "expression engine is not loaded" };
    return global.Expr.tryCompile(clean(src));
  }
  function evaluate(compiled, scope) {
    try { var v = compiled.fn(scope || {}); return isNum(v) ? v : NaN; }
    catch (e) { return NaN; }
  }
  function parseRange(src) {
    var m = /^\[\s*([^,\]]+)\s*,\s*([^\]]+)\s*\]$/.exec(String(src || "").trim());
    return m ? [num(m[1], NaN), num(m[2], NaN)] : [NaN, NaN];
  }
  function parseArray(src) {
    var s = String(src || "").replace(/^\[|\]$/g, "").trim();
    if (!s) return [];
    return s.split(/[;,\s]+/).map(function (x) { return num(x, NaN); }).filter(isNum);
  }
  function symbol(name, role, value, min, max, unit, kind) {
    var v = num(value, NaN), lo = num(min, NaN), hi = num(max, NaN);
    return {
      id: name, name: name, label: name, role: role || "unknown",
      value: isNum(v) ? v : (isNum(lo) && isNum(hi) ? (lo + hi) / 2 : 0),
      given: isNum(v), min: lo, max: hi, step: NaN, unit: unit || "",
      kind: kind || "continuous", integer: kind === "integer" || kind === "binary",
      source: "solver", node: "", tags: [], description: "", domain: null,
      range: true, locator: null, basis: "", lawType: ""
    };
  }
  function ensureSymbol(bank, name, role, value, min, max, unit, kind) {
    var s = bank.symbols[name];
    if (!s) { bank.symbols[name] = symbol(name, role, value, min, max, unit, kind); return bank.symbols[name]; }
    if (role) s.role = role;
    if (isNum(value)) { s.value = value; s.given = true; }
    if (isNum(min)) s.min = min;
    if (isNum(max)) s.max = max;
    if (unit) s.unit = unit;
    if (kind) { s.kind = kind; s.integer = kind === "integer" || kind === "binary"; }
    return s;
  }

  /* ---------------------------------------------------------------- parse */
  function parseProblem(text, opts) {
    opts = opts || {};
    var lines = String(text == null ? "" : text).replace(/^\uFEFF/, "").split(/\r?\n/);
    var algebraic = [], params = {}, data = {}, derivatives = {}, initial = {};
    var objective = null, objectiveSense = "min", time = null, sweep = null, output = null, dt = null;
    var model = null, modelLhs = null, diagnostics = [];
    var kinds = {};
    lines.forEach(function (raw) {
      var line = raw.replace(/(^|\s)(#|\/\/).*$/, "").trim();
      if (!line) return;
      var m;
      if ((m = /^@?(integer|binary)\s+([A-Za-z_]\w*)\s*(?:\[([^\]]*)\])?$/i.exec(line))) {
        var kr = parseRange(m[3] ? "[" + m[3] + "]" : "");
        kinds[m[2]] = { kind: m[1].toLowerCase(), min: kr[0], max: kr[1] };
        return;
      }
      if ((m = /^@?param\s+([A-Za-z_]\w*)\s*(?:=\s*([^\s\[]+))?\s*(?:\[([^\]]*)\])?\s*(?:unit\s*=\s*(\S+))?$/i.exec(line))) {
        var pr = parseRange(m[3] ? "[" + m[3] + "]" : "");
        params[m[1]] = { value: num(m[2], NaN), min: pr[0], max: pr[1], unit: m[4] || "" };
        return;
      }
      if ((m = /^@?data\s+([A-Za-z_]\w*)\s*(?:=|:)?\s*(.+)$/i.exec(line))) {
        data[m[1]] = parseArray(m[2]);
        return;
      }
      if ((m = /^(?:@?time|@?t)\s*(?:=|in)?\s*\[\s*([^,]+)\s*,\s*([^\]]+)\s*\]$/i.exec(line))) {
        time = { t0: num(m[1], 0), t1: num(m[2], 1) };
        return;
      }
      if ((m = /^@?dt\s*=\s*([0-9.eE+\-]+)$/i.exec(line))) { dt = num(m[1], NaN); return; }
      if ((m = /^@?sweep\s+([A-Za-z_]\w*)$/i.exec(line))) { sweep = m[1]; return; }
      if ((m = /^@?output\s+([A-Za-z_]\w*)$/i.exec(line))) { output = m[1]; return; }
      if ((m = /^(minimize|minimise|maximize|maximise|min|max|objective)\s+(.+)$/i.exec(line))) {
        objectiveSense = /^max/i.test(m[1]) ? "max" : "min";
        objective = clean(m[2]).replace(/^=\s*/, "");
        return;
      }
      if ((m = /^d\s*([A-Za-z_]\w*)\s*\/\s*d\s*[A-Za-z_]\w*\s*=\s*(.+)$/i.exec(line)) ||
          (m = /^d([A-Za-z_]\w*)\s*dt\s*=\s*(.+)$/i.exec(line)) ||
          (m = /^([A-Za-z_]\w*)\s*'\s*=\s*(.+)$/.exec(line))) {
        derivatives[m[1]] = clean(m[2]);
        return;
      }
      if ((m = /^([A-Za-z_]\w*)\s*\(\s*0\s*\)\s*=\s*(.+)$/.exec(line))) {
        initial[m[1]] = num(m[2], NaN);
        return;
      }
      if ((m = /^([A-Za-z_]\w*)\s*=\s*([^=].*)$/.exec(line)) && !/^constraint\s/i.test(line)) {
        if (!model) { modelLhs = m[1]; model = clean(m[2]); }
      }
      algebraic.push(line);
    });

    var bank = null;
    if (algebraic.length) {
      if (!U.SynthesisBank) diagnostics.push({ severity: "error", code: "bank.unavailable", message: "The equation bank module is not loaded." });
      else bank = U.SynthesisBank.fromText(algebraic.join("\n"), { id: opts.id || "solver-bank", title: opts.title || "Solver problem" });
    }
    if (!bank) bank = { schema: "u3ve.bank/1.2", id: "solver-empty", title: "Solver problem", symbols: Object.create(null), equations: [], constraints: [], datasets: [], diagnostics: [] };
    Object.keys(params).forEach(function (name) {
      var p = params[name];
      ensureSymbol(bank, name, "parameter", p.value, p.min, p.max, p.unit);
    });
    Object.keys(kinds).forEach(function (name) {
      var k = kinds[name];
      var s = ensureSymbol(bank, name, "parameter", NaN, k.min, k.max, "", k.kind);
      if (k.kind === "binary") { if (!isNum(s.min)) s.min = 0; if (!isNum(s.max)) s.max = 1; }
    });
    if (time) ensureSymbol(bank, "t", "independent", time.t0, time.t0, time.t1, "");
    Object.keys(data).forEach(function (name) {
      if (!bank.symbols[name]) ensureSymbol(bank, name, "data", NaN, NaN, NaN, "");
    });

    var mode = opts.mode || "auto";
    if (mode === "auto") {
      if (Object.keys(derivatives).length) mode = "simulate";
      else if (objective) mode = "optimize";
      else if (data.x && data.y && model) mode = "estimate";
      else if (sweep) mode = "explore";
      else mode = "solve";
    }
    if (mode === "simulate" && !Object.keys(derivatives).length) diagnostics.push({ severity: "error", code: "ode.empty", message: "No derivative lines such as dydt = ... were found." });
    if (mode === "optimize" && !objective) diagnostics.push({ severity: "error", code: "objective.empty", message: "No objective line such as maximize ... was found." });
    if (mode === "estimate" && (!data.x || !data.y || !model)) diagnostics.push({ severity: "error", code: "estimate.data", message: "Estimate needs @data x, @data y and a model equation y = ..." });
    if (mode === "estimate" && data.x && data.y && data.x.length !== data.y.length) diagnostics.push({ severity: "error", code: "estimate.length", message: "x has " + data.x.length + " points but y has " + data.y.length + "." });
    if (mode === "explore" && !sweep) {
      var axes = Object.keys(bank.symbols).filter(function (k) {
        var s = bank.symbols[k]; return isNum(s.min) && isNum(s.max) && s.max > s.min;
      });
      sweep = axes[0] || null;
    }

    return {
      schema: PROBLEM_SCHEMA, id: bank.id, title: bank.title, text: String(text || ""),
      mode: mode, bank: bank, params: params, data: data, objective: objective,
      objectiveSense: objectiveSense, ode: { derivatives: derivatives, initial: initial, time: time, dt: dt },
      sweep: sweep, output: output, model: model, modelLhs: modelLhs,
      diagnostics: diagnostics.concat((bank.diagnostics || []).filter(function (d) { return d.severity === "error"; })),
      options: opts
    };
  }

  /* ------------------------------------------------------------- helpers */
  function symbolScope(bank) {
    var scope = {};
    Object.keys(bank.symbols || {}).forEach(function (k) {
      var s = bank.symbols[k];
      if (isNum(s.value)) scope[k] = s.value;
      else if (isNum(s.min) && isNum(s.max)) scope[k] = (s.min + s.max) / 2;
      else if (s.role === "parameter" || s.role === "constant") scope[k] = 0;
    });
    return scope;
  }
  function boundsFor(bank, names) {
    return names.map(function (k) {
      var s = bank.symbols[k] || {};
      // An output's finite placeholder is a serialization value, never a bound.
      if (s.role === "output" || s.role === "unknown") return { lo: -Infinity, hi: Infinity };
      return { lo: isNum(s.min) ? s.min : -Infinity, hi: isNum(s.max) ? s.max : Infinity };
    });
  }
  function evalExplicit(analysis, scope) {
    var failed = [], count = 0;
    (analysis.explicitOrder || []).forEach(function (e) {
      var c = analysis.compiled[e.id];
      if (!c || !c.lhs || !c.rhs) { failed.push({ id: e.id, error: "not compiled" }); return; }
      try {
        var v = c.rhs(scope);
        if (!isNum(v)) { failed.push({ id: e.id, error: "non-finite result" }); return; }
        scope[e.target] = v; count++;
      } catch (err) { failed.push({ id: e.id, error: String(err && err.message || err) }); }
    });
    return { count: count, failed: failed };
  }
  function residualVector(analysis, scope) {
    var out = [];
    (analysis.implicit || []).forEach(function (e) {
      var c = analysis.compiled[e.id];
      if (!c || !c.lhs || !c.rhs) { out.push(NaN); return; }
      try { out.push(c.lhs(scope) - c.rhs(scope)); } catch (err) { out.push(NaN); }
    });
    if (!out.length) {
      (analysis.equations || []).forEach(function (e) {
        var c = analysis.compiled[e.id];
        if (!c || !c.lhs || !c.rhs) return;
        try { out.push(c.lhs(scope) - c.rhs(scope)); } catch (err) { out.push(NaN); }
      });
    }
    return out;
  }
  function jacobian(analysis, scope, unknowns, f0) {
    var n = unknowns.length, m = f0.length, J = [];
    for (var i = 0; i < m; i++) J.push(new Array(n));
    for (var j = 0; j < n; j++) {
      var a = scope[unknowns[j]];
      var h = 1e-6 * Math.max(1, Math.abs(a));
      scope[unknowns[j]] = a + h;
      var fp = residualVector(analysis, scope);
      scope[unknowns[j]] = a - h;
      var fm = residualVector(analysis, scope);
      scope[unknowns[j]] = a;
      for (var i2 = 0; i2 < m; i2++) {
        var d = (fp[i2] - fm[i2]) / (2 * h);
        J[i2][j] = isNum(d) ? d : ((fp[i2] - f0[i2]) / h);
      }
    }
    return J;
  }
  function equationResiduals(analysis, scope) {
    return (analysis.equations || []).map(function (e) {
      var c = analysis.compiled[e.id];
      if (!c || !c.lhs || !c.rhs) return { id: e.id, label: e.target || e.id, residual: NaN };
      try { return { id: e.id, label: e.target || e.id, lhs: c.lhs(scope), rhs: c.rhs(scope), residual: c.lhs(scope) - c.rhs(scope) }; }
      catch (err) { return { id: e.id, label: e.target || e.id, residual: NaN }; }
    });
  }
  function tolerance(l, r) { return 1e-9 + 1e-9 * Math.max(Math.abs(l), Math.abs(r)); }
  function checkConstraint(c, l, r) {
    var op = c.op === "=" ? "==" : String(c.op || "");
    if (!OPS[op]) return { ok: false, code: "E-OP", op: op, message: "unknown constraint operator '" + op + "'" };
    var tol = tolerance(l, r);
    var violation = 0, ok = false;
    if (op === "<=") { ok = l <= r + tol; violation = Math.max(0, l - r); }
    else if (op === ">=") { ok = l >= r - tol; violation = Math.max(0, r - l); }
    else if (op === "<") { ok = l < r; violation = Math.max(0, l - r); }
    else if (op === ">") { ok = l > r; violation = Math.max(0, r - l); }
    else if (op === "==") { ok = Math.abs(l - r) <= tol; violation = Math.abs(l - r); }
    else { ok = Math.abs(l - r) > tol; violation = 0; }
    return { ok: ok, violation: ok ? 0 : violation, tolerance: tol };
  }
  function constraintReport(bank, scope) {
    var out = [];
    (bank.constraints || []).forEach(function (c) {
      try {
        var l = global.Expr.compile(clean(c.lhs))(scope), r = global.Expr.compile(clean(c.rhs))(scope);
        var chk = checkConstraint(c, l, r);
        var row = { id: c.id, op: c.op === "=" ? "==" : String(c.op || ""), lhs: l, rhs: r, ok: !!chk.ok, violation: chk.violation, locator: c.locator || null };
        if (chk.code) { row.code = chk.code; row.message = chk.message; }
        if (c.quote) row.quote = c.quote;
        out.push(row);
      } catch (e) { out.push({ id: c.id, ok: false, code: "E-CONSTRAINT", error: String(e && e.message || e) }); }
    });
    (bank.qualia || []).forEach(function (q) {
      if (!q || !q.subject) return;
      if (q.kind === "monotone" && q.wrt) {
        try {
          var subj = global.Expr.compile(clean(q.subject));
          var wrt = global.Expr.compile(clean(q.wrt));
          var base = wrt(scope), step = 1e-5 * Math.max(1, Math.abs(base));
          var f0 = subj(scope);
          var plusScope = Object.assign({}, scope); plusScope[q.wrt] = base + step;
          var minusScope = Object.assign({}, scope); minusScope[q.wrt] = base - step;
          var slope = (subj(plusScope) - subj(minusScope)) / (2 * step);
          var direction = Number(q.direction || 1);
          var monoOk = direction > 0 ? slope >= -1e-7 : slope <= 1e-7;
          out.push({ id: q.id || ("qualia-" + out.length), kind: "monotone", op: direction > 0 ? ">=" : "<=",
            lhs: slope, rhs: 0, ok: monoOk, violation: monoOk ? 0 : Math.abs(slope),
            quote: q.fragment || q.quote || "", locator: q.locator || null, wrt: q.wrt });
        } catch (e3) { out.push({ id: q.id || "qualia", ok: false, code: "E-QUALIA", error: String(e3 && e3.message || e3) }); }
        return;
      }
      var op = q.op || (q.kind === "limit" ? "<=" : q.kind === "bounded" ? "<=" : null);
      if (!op) return;
      var rhs = q.bound != null ? q.bound : q.rhs;
      if (rhs == null) return;
      try {
        var lv = global.Expr.compile(clean(q.subject))(scope);
        var rv = typeof rhs === "number" ? rhs : global.Expr.compile(clean(rhs))(scope);
        var chk2 = checkConstraint({ op: op }, lv, rv);
        out.push({ id: q.id || ("qualia-" + out.length), kind: q.kind || "bounded", op: op, lhs: lv, rhs: rv,
          ok: !!chk2.ok, violation: chk2.violation, quote: q.fragment || q.quote || "", locator: q.locator || null });
      } catch (e2) { out.push({ id: q.id || "qualia", ok: false, code: "E-QUALIA", error: String(e2 && e2.message || e2) }); }
    });
    return out;
  }
  function uniqueRoots(list, tol) {
    var out = [];
    list.forEach(function (r) {
      if (!r || !r.ok) return;
      var same = out.some(function (q) {
        var keys = Object.keys(r.values);
        return keys.length === Object.keys(q.values).length && keys.every(function (k) { return Math.abs((r.values[k] || 0) - (q.values[k] || 0)) <= (tol || 1e-6) * (1 + Math.abs(q.values[k] || 0)); });
      });
      if (!same) out.push(r);
    });
    return out;
  }

  /* --------------------------------------------------------------- solve */
  function newtonFrom(analysis, startScope, unknowns, bounds, opts) {
    var scope = Object.assign({}, startScope);
    var x = unknowns.map(function (k, i) { return clamp(scope[k], bounds[i].lo, bounds[i].hi); });
    unknowns.forEach(function (k, i) { scope[k] = x[i]; });
    var f = residualVector(analysis, scope);
    var best = { x: x.slice(), norm: normInf(f), scope: Object.assign({}, scope), trace: [] };
    var maxIter = opts.maxIterations || 80, tol = opts.tolerance || 1e-9;
    for (var iter = 0; iter < maxIter; iter++) {
      var nrm = normInf(f);
      best.trace.push({ iteration: iter, residual: nrm, step: 0, alpha: 0 });
      if (!isNum(nrm)) break;
      if (nrm < tol) break;
      var J = jacobian(analysis, scope, unknowns, f);
      var rhs = f.map(function (v) { return -v; });
      var dx = null;
      if (U.SynthLinalg) {
        if (J.length === unknowns.length) dx = U.SynthLinalg.solve(J, rhs);
        if (!dx) { var ls = U.SynthLinalg.leastSquares(J, rhs); dx = ls && ls.ok ? ls.x : null; }
      }
      if (!dx) { best.trace.push({ iteration: iter, residual: nrm, step: 0, alpha: 0, note: "singular Jacobian" }); break; }
      var alpha = 1, accepted = false, trial = null, trialF = null;
      for (var lsIter = 0; lsIter < 16; lsIter++) {
        trial = x.map(function (v, i) { return clamp(v + alpha * dx[i], bounds[i].lo, bounds[i].hi); });
        unknowns.forEach(function (k, i) { scope[k] = trial[i]; });
        trialF = residualVector(analysis, scope);
        if (normInf(trialF) < nrm) { accepted = true; break; }
        alpha *= 0.5;
      }
      if (!accepted) { unknowns.forEach(function (k, i) { scope[k] = x[i]; }); break; }
      x = trial; f = trialF;
      best.trace.push({ iteration: iter, residual: normInf(f), step: norm2(dx) * alpha, alpha: alpha });
      if (normInf(f) < best.norm) best = { x: x.slice(), norm: normInf(f), scope: Object.assign({}, scope), trace: best.trace };
      if (norm2(dx) * alpha < tol * (1 + norm2(x))) break;
    }
    best.iterations = best.trace.length;
    best.ok = best.norm < tol;
    return best;
  }
  function startsFor(bank, unknowns, initialScope, opts) {
    var starts = [];
    function push(s) {
      var key = unknowns.map(function (k) { return Number(s[k] || 0).toPrecision(10); }).join("|");
      if (!starts.some(function (q) { return q.key === key; })) starts.push({ key: key, scope: s });
    }
    push(Object.assign({}, initialScope));
    var zero = Object.assign({}, initialScope); unknowns.forEach(function (k) { zero[k] = 0; }); push(zero);
    var mid = Object.assign({}, initialScope); unknowns.forEach(function (k) { var s = bank.symbols[k] || {}; mid[k] = isNum(s.min) && isNum(s.max) ? (s.min + s.max) / 2 : 0; }); push(mid);
    if (unknowns.length <= 3) {
      var levels = [-1, 0, 1], combos = [[]];
      for (var d = 0; d < unknowns.length; d++) {
        var next = [];
        combos.forEach(function (c) { levels.forEach(function (v) { next.push(c.concat([v])); }); });
        combos = next;
      }
      combos.forEach(function (c) {
        var s = Object.assign({}, initialScope);
        unknowns.forEach(function (k, i) {
          var sym = bank.symbols[k] || {};
          s[k] = isNum(sym.min) && isNum(sym.max) ? sym.min + (sym.max - sym.min) * (c[i] + 1) / 2 : c[i];
        });
        push(s);
      });
    }
    var maxStarts = opts.starts || 12;
    return starts.slice(0, maxStarts);
  }
  function dmStage(bank, analysis) {
    if (!U.DM || !U.DM.decompose) return null;
    var rows = (analysis.equations || []).map(function (e) {
      var vars = (e.vars || []).slice();
      if (e.target && vars.indexOf(e.target) < 0) vars.push(e.target);
      return { id: e.id, vars: vars, signature: e.lhs + "=" + e.rhs };
    });
    var dm = U.DM.decompose(rows, (analysis.unknowns || []).slice());
    return { blocks: dm.blocks || [], dof: dm.dof_total || 0, variables: dm.variables || (analysis.unknowns || []).length };
  }
  function provenanceMap(bank) {
    var out = {};
    Object.keys(bank.symbols || {}).forEach(function (k) {
      var s = bank.symbols[k] || {};
      if (s.locator) out[k] = { sourceId: s.locator.sourceId || "text", span: s.locator.span || null, quote: s.locator.quote || "" };
    });
    return out;
  }
  function engineStamp(bank) {
    var e = (bank.meta && bank.meta.engine) || {};
    return { id: e.id || "builtin", version: e.version || "28.0.0", sha256: e.sha256 || null, fallbackFrom: e.fallbackFrom || null };
  }
  function homogeneousGate(bank) {
    /* F1 is mandatory at the solver boundary.  An equation without an
       explicit homogeneous verdict is not solved: a missing flag is an error,
       never an invitation to guess dimensions. */
    var rows = bank.equations || [];
    var missing = rows.filter(function (e) { return e.homogeneous !== true && e.homogeneous !== false; });
    var bad = rows.filter(function (e) { return e.homogeneous === false; });
    if (missing.length) return { ok: false, code: "E-DIM-FLAG", message: "equation " + missing[0].id + " has no homogeneous flag" };
    if (bad.length) return { ok: false, code: "E-DIM", message: "non-homogeneous equation: " + bad[0].id };
    return { ok: true };
  }
  function solve(problem, opts) {
    opts = opts || {};
    var bank = problem.bank, diagnostics = [];
    if (!U.SynthesisBank || !U.SynthLinalg) return { schema: SOLUTION_SCHEMA, mode: "solve", ok: false, status: "unavailable", error: "bank or linear algebra module is not loaded", diagnostics: diagnostics };
    var analysis = U.SynthesisBank.analyze(bank);
    var scope = symbolScope(bank);
    var explicit = evalExplicit(analysis, scope);
    var unknowns = (analysis.unknowns || []).slice();
    var constraints = constraintReport(bank, scope);
    var dims = homogeneousGate(bank);
    var dm = dmStage(bank, analysis);
    var assumptions = [];
    var result = { schema: SOLUTION_SCHEMA, mode: "solve", ok: false, status: "not-run", values: {}, residual: null, iterations: 0, trace: [], constraints: constraints, diagnostics: diagnostics, method: "explicit", dm: dm, dof: dm ? dm.dof : unknowns.length, assumptions: assumptions, engine: engineStamp(bank), provenance: provenanceMap(bank) };
    if (!dims.ok) {
      result.status = "dimension-gate";
      result.ok = false;
      result.diagnostics.push({ severity: "error", code: dims.code, message: dims.message });
      return result;
    }
    if (dm && dm.blocks.some(function (b) { return b.kind === "under"; })) {
      assumptions.push({ statement: "system has unclosed degrees of freedom", basis: "DM", risk: "high", locator: null });
    }
    var shapeOnly = !analysis.ok && (analysis.unknowns || []).length > 0 && (analysis.implicit || []).length > 0 &&
      (analysis.diagnostics || []).every(function (d) { return d.code === "system.shape"; });
    if (!analysis.ok && !shapeOnly) { result.status = "invalid"; result.diagnostics = analysis.diagnostics || []; return result; }
    if (shapeOnly) diagnostics.push({ severity: "warn", code: "system.shape", message: "The system is not square; the solver returns a least-squares point, not a unique solution." });
    if (!unknowns.length) {
      var maxResidual = 0;
      (analysis.equations || []).forEach(function (e) {
        var c = analysis.compiled[e.id]; if (!c || !c.lhs || !c.rhs) return;
        try { maxResidual = Math.max(maxResidual, Math.abs(c.lhs(scope) - c.rhs(scope))); } catch (e) {}
      });
      result.ok = maxResidual < (opts.tolerance || 1e-9) && explicit.failed.length === 0 && constraints.every(function (c) { return c.ok; });
      result.status = result.ok ? "solved" : "inconsistent";
      result.values = scope; result.residual = maxResidual; result.explicit = explicit;
      result.valueDetails = Object.keys(scope).reduce(function (o, k) { o[k] = { value: scope[k], sourceId: (result.provenance[k] || {}).sourceId || null, span: (result.provenance[k] || {}).span || null }; return o; }, {});
      result.equationResiduals = equationResiduals(analysis, scope);
      return result;
    }
    unknowns.forEach(function (k) { if (!isNum(scope[k])) scope[k] = 0; });
    var bounds = boundsFor(bank, unknowns);
    var starts = startsFor(bank, unknowns, scope, opts);
    var runs = starts.map(function (s) { return newtonFrom(analysis, s.scope, unknowns, bounds, opts); });
    var best = runs.reduce(function (a, b) { return (!a || (b && b.norm < a.norm)) ? b : a; }, null);
    var allRoots = uniqueRoots(runs.map(function (r) {
      if (!r || !r.ok) return null;
      return { ok: true, values: Object.assign({}, r.scope), residual: r.norm };
    }), opts.rootTolerance || 1e-5);
    if (!best) { result.status = "failed"; return result; }
    var values = Object.assign({}, scope, best.scope);
    unknowns.forEach(function (k, i) { values[k] = best.x[i]; });
    var finalConstraints = constraintReport(bank, values);
    result.values = values; result.residual = best.norm; result.iterations = best.iterations || 0;
    result.trace = best.trace || []; result.constraints = finalConstraints; result.roots = allRoots;
    result.equationResiduals = equationResiduals(analysis, values);
    result.unknowns = unknowns; result.explicit = explicit;
    result.valueDetails = unknowns.reduce(function (o, k) { o[k] = { value: values[k], sourceId: (result.provenance[k] || {}).sourceId || null, span: (result.provenance[k] || {}).span || null }; return o; }, {});
    result.method = analysis.implicit && analysis.implicit.length ? "newton-multistart" : "explicit";
    result.ok = best.norm < (opts.tolerance || 1e-8) && explicit.failed.length === 0 && finalConstraints.every(function (c) { return c.ok; });
    result.status = result.ok ? (allRoots.length > 1 ? "solved-multiple" : "solved") : (best.norm < 1e-6 ? "constraints" : "not-converged");
    if (analysis.implicit && analysis.implicit.length && analysis.implicit.length !== unknowns.length) {
      result.diagnostics.push({ severity: "warn", code: "system.shape", message: "Implicit equations " + analysis.implicit.length + " vs unknowns " + unknowns.length + "; least-squares fallback was used." });
      result.status = "least-squares"; result.ok = best.norm < (opts.tolerance || 1e-6);
    }
    return result;
  }

  /* ------------------------------------------------------------- optimize */
  function objectiveScope(problem, x, names) {
    var scope = symbolScope(problem.bank);
    names.forEach(function (k, i) { scope[k] = x[i]; });
    evalExplicit(U.SynthesisBank.analyze(problem.bank), scope);
    return scope;
  }
  function constraintPenalty(bank, scope) {
    var list = constraintReport(bank, scope), total = 0;
    list.forEach(function (c) { if (!c.ok) { var v = Math.abs(c.violation || 0); total += v * v; } });
    return { penalty: total, constraints: list };
  }
  function linearize(fn, n) {
    var zero = new Array(n); for (var i = 0; i < n; i++) zero[i] = 0;
    var f0 = fn(zero);
    if (!isNum(f0)) return null;
    var c = new Array(n);
    for (var j = 0; j < n; j++) {
      var xp = zero.slice(); xp[j] = 1;
      var f1 = fn(xp);
      if (!isNum(f1)) return null;
      c[j] = f1 - f0;
      var x2 = zero.slice(); x2[j] = 2;
      if (Math.abs(fn(x2) - (f0 + 2 * c[j])) > 1e-7 * (1 + Math.abs(f0) + Math.abs(c[j]))) return null;
    }
    var probes = [];
    var ones = new Array(n); for (var q = 0; q < n; q++) ones[q] = 1; probes.push(ones);
    for (var p = 0; p < n; p++) { var pp = zero.slice(); pp[p] = 2; probes.push(pp); }
    for (var r = 0; r < probes.length; r++) {
      var pred = f0; for (var t = 0; t < n; t++) pred += c[t] * probes[r][t];
      var actual = fn(probes[r]);
      if (!isNum(actual) || Math.abs(actual - pred) > 1e-7 * (1 + Math.abs(actual) + Math.abs(pred))) return null;
    }
    return { c: c, constant: f0 };
  }
  function tryLinearProgram(problem, names, bounds, obj) {
    if (!U.SynthOptimize || !U.SynthOptimize.linprog) return null;
    var bank = problem.bank;
    function scopeAt(x) {
      var scope = symbolScope(bank); names.forEach(function (k, i) { scope[k] = x[i]; });
      evalExplicit(U.SynthesisBank.analyze(bank), scope); return scope;
    }
    var objFn = function (x) { return evaluate(obj, scopeAt(x)); };
    var objLin = linearize(objFn, names.length);
    if (!objLin) return null;
    var rows = [], rhs = [];
    var lo = [], hi = [];
    for (var i = 0; i < names.length; i++) {
      if (!isNum(bounds[i].lo) || !isNum(bounds[i].hi)) return null;
      lo.push(bounds[i].lo);
      hi.push(bounds[i].hi);
      if (hi[i] <= lo[i]) return null;
    }
    for (var ci = 0; ci < (bank.constraints || []).length; ci++) {
      var c = bank.constraints[ci];
      if (!/^(<=|>=|==)$/.test(c.op)) return null;
      var l = expr(c.lhs), r = expr(c.rhs);
      if (!l.ok || !r.ok) return null;
      var gFn = function (x) { var sc = scopeAt(x); return evaluate(l, sc) - evaluate(r, sc); };
      var gLin = linearize(gFn, names.length);
      if (!gLin) return null;
      var a = gLin.c.slice(), b = -gLin.constant;
      if (c.op === ">=") { a = a.map(function (v) { return -v; }); b = -b; }
      if (c.op === "==") { rows.push(a.slice()); rhs.push(b); rows.push(a.map(function (v) { return -v; })); rhs.push(-b); }
      else { rows.push(a); rhs.push(b); }
    }
    var shift = lo.slice(), cLP = objLin.c.slice();
    if (problem.objectiveSense !== "max") cLP = cLP.map(function (v) { return -v; });
    var bShift = rhs.map(function (b, k) { var a = rows[k], s = 0; for (var j = 0; j < names.length; j++) s += a[j] * shift[j]; return b - s; });
    for (var bi = 0; bi < names.length; bi++) {
      var row = new Array(names.length); for (var bj = 0; bj < names.length; bj++) row[bj] = 0;
      row[bi] = 1; rows.push(row); bShift.push(hi[bi] - lo[bi]);
    }
    var lp = U.SynthOptimize.linprog({ c: cLP, A: rows, b: bShift, maxIterations: 4000 });
    if (!lp || !lp.ok || lp.status !== "optimal" || !lp.x) return null;
    var x = lp.x.map(function (v, k) { return v + shift[k]; });
    var final = objFn(x);
    return { x: x, objective: final, lp: lp };
  }
  function repairConstraints(bank, x, names, bounds) {
    function scopeAt(xv) {
      var sc = symbolScope(bank); names.forEach(function (k, i) { sc[k] = xv[i]; });
      evalExplicit(U.SynthesisBank.analyze(bank), sc); return sc;
    }
    for (var pass = 0; pass < 8; pass++) {
      var moved = false;
      for (var ci = 0; ci < (bank.constraints || []).length; ci++) {
        var c = bank.constraints[ci];
        if (c.op === "!=") continue;
        var l = expr(c.lhs), r = expr(c.rhs); if (!l.ok || !r.ok) continue;
        var g = function (xv) { var sc = scopeAt(xv); return evaluate(l, sc) - evaluate(r, sc); };
        var val = g(x);
        var ok = c.op === "<=" ? val <= 0 : c.op === ">=" ? val >= 0 : Math.abs(val) <= 1e-8;
        if (ok) continue;
        var grad = new Array(names.length);
        for (var j = 0; j < names.length; j++) {
          var h = 1e-6 * Math.max(1, Math.abs(x[j]));
          var xp = x.slice(), xm = x.slice(); xp[j] += h; xm[j] -= h;
          grad[j] = (g(xp) - g(xm)) / (2 * h);
        }
        var gg = dot(grad, grad);
        if (!(gg > 1e-14)) continue;
        var direction = c.op === ">=" ? 1 : -1;
        var step = direction * val / gg;
        for (var k = 0; k < names.length; k++) x[k] = clamp(x[k] + step * grad[k], bounds[k].lo, bounds[k].hi);
        moved = true;
      }
      if (!moved) break;
    }
    return x;
  }
  function optimize(problem, opts) {
    opts = opts || {};
    var bank = problem.bank, diagnostics = [];
    var names = Object.keys(bank.symbols).filter(function (k) {
      var s = bank.symbols[k]; return (s.role === "independent" || s.role === "parameter") && s.role !== "constant";
    });
    if (!names.length) names = Object.keys(bank.symbols).filter(function (k) { return bank.symbols[k].role !== "output"; });
    if (!names.length) return { schema: SOLUTION_SCHEMA, mode: "optimize", ok: false, status: "no-variables", diagnostics: [{ severity: "error", code: "optimize.variables", message: "No decision variables with bounds were found." }] };
    var integer = names.filter(function (k) { var s = bank.symbols[k] || {}; return s.kind === "integer" || s.kind === "binary" || s.integer === true || s.binary === true; });
    if (integer.length) return {
      schema: SOLUTION_SCHEMA, mode: "optimize", ok: false, status: "unsupported",
      diagnostics: [{ severity: "error", code: "optimize.mip", message: "Integer/binary decisions need the HiGHS engine: " + integer.join(", ") + ". Select Engine → HiGHS." }]
    };
    var strict = (bank.constraints || []).filter(function (c) { return c.op === "<" || c.op === ">"; });
    if (strict.length) return {
      schema: SOLUTION_SCHEMA, mode: "optimize", ok: false, status: "unsupported_strict_inequality",
      diagnostics: [{ severity: "error", code: "E-STRICT", message: "Strict inequality is not supported by the selected method: " + strict[0].id }]
    };
    var bounds = boundsFor(bank, names), assumptions = [], unbounded = [];
    names.forEach(function (k, i) {
      if (!isNum(bounds[i].lo)) { unbounded.push(k + " lower"); bounds[i].lo = -Infinity; }
      if (!isNum(bounds[i].hi)) { unbounded.push(k + " upper"); bounds[i].hi = Infinity; }
    });
    if (unbounded.length) {
      unbounded.forEach(function (u) {
        assumptions.push({ statement: "bound is not declared: " + u, basis: "text", locator: null, risk: "high" });
      });
      return {
        schema: SOLUTION_SCHEMA, mode: "optimize", ok: false, status: "unbounded",
        assumptions: assumptions,
        diagnostics: [{ severity: "error", code: "E-UNBOUNDED", message: "No finite domain for: " + unbounded.join(", ") }]
      };
    }
    names.forEach(function (k, i) { if (bounds[i].lo === bounds[i].hi) { bounds[i].lo -= 1; bounds[i].hi += 1; } });
    var obj = expr(problem.objective);
    if (!obj.ok) return { schema: SOLUTION_SCHEMA, mode: "optimize", ok: false, status: "bad-objective", diagnostics: [{ severity: "error", code: "objective.parse", message: obj.error }] };
    var linear = tryLinearProgram(problem, names, bounds, obj);
    if (linear) {
      var lscope = symbolScope(bank); names.forEach(function (k, i) { lscope[k] = linear.x[i]; });
      evalExplicit(U.SynthesisBank.analyze(bank), lscope);
      var lconstraints = constraintReport(bank, lscope);
      var lfeasible = lconstraints.every(function (c) { return c.ok; });
      return {
        schema: SOLUTION_SCHEMA, mode: "optimize", ok: lfeasible, status: lfeasible ? "optimal-found" : "constraints",
        method: "simplex-lp", objective: linear.objective, sense: problem.objectiveSense,
        values: lscope, decisions: linear.x, names: names, constraints: lconstraints,
        iterations: linear.lp.iterations || 0, trace: [], diagnostics: diagnostics.concat(lfeasible ? [] : [{ severity: "warn", code: "constraints", message: "The linear optimum does not satisfy every constraint." }])
      };
    }
    var sign = problem.objectiveSense === "max" ? -1 : 1;
    function raw(x) {
      var scope = objectiveScope(problem, x, names);
      var value = evaluate(obj, scope);
      var pen = constraintPenalty(bank, scope);
      return { value: value, objective: sign * value, penalty: pen.penalty, scope: scope, constraints: pen.constraints };
    }
    var x = names.map(function (k, i) { var s = bank.symbols[k]; return clamp(isNum(s.value) ? s.value : (bounds[i].lo + bounds[i].hi) / 2, bounds[i].lo, bounds[i].hi); });
    var trace = [], best = null, penaltyWeight = opts.penaltyWeight || 1e6;
    var maxIter = opts.maxIterations || 400, tol = opts.tolerance || 1e-8;
    for (var it = 0; it < maxIter; it++) {
      var f0 = raw(x), fval = f0.objective + penaltyWeight * f0.penalty;
      if (!best || fval < best.fval) best = { x: x.slice(), fval: fval, value: f0.value, penalty: f0.penalty, scope: f0.scope, constraints: f0.constraints, iterations: it + 1 };
      trace.push({ iteration: it, objective: f0.value, penalty: f0.penalty, merit: fval, step: 0 });
      if (isNum(f0.penalty) && f0.penalty < 1e-12 && it > 0 && trace[trace.length - 2] && Math.abs(trace[trace.length - 2].merit - fval) < tol * (1 + Math.abs(fval))) break;
      var grad = new Array(names.length);
      for (var j = 0; j < names.length; j++) {
        var h = 1e-6 * Math.max(1, Math.abs(x[j]));
        var xp = x.slice(), xm = x.slice();
        xp[j] = clamp(x[j] + h, bounds[j].lo, bounds[j].hi);
        xm[j] = clamp(x[j] - h, bounds[j].lo, bounds[j].hi);
        var fp = raw(xp), fm = raw(xm);
        grad[j] = ((fp.objective + penaltyWeight * fp.penalty) - (fm.objective + penaltyWeight * fm.penalty)) / Math.max(1e-12, xp[j] - xm[j]);
      }
      var gnorm = norm2(grad);
      if (gnorm < tol) break;
      var alpha = opts.step || 0.5 / Math.max(1, gnorm), accepted = false, trial = null, trialF = null;
      for (var ls = 0; ls < 24; ls++) {
        trial = x.map(function (v, i) { return clamp(v - alpha * grad[i], bounds[i].lo, bounds[i].hi); });
        trialF = raw(trial);
        var merit = trialF.objective + penaltyWeight * trialF.penalty;
        if (merit < fval - 1e-4 * alpha * gnorm * gnorm) { accepted = true; break; }
        alpha *= 0.5;
      }
      if (!accepted) break;
      x = trial;
      trace.push({ iteration: it, objective: trialF.value, penalty: trialF.penalty, merit: trialF.objective + penaltyWeight * trialF.penalty, step: alpha * gnorm, alpha: alpha });
    }
    x = repairConstraints(bank, x, names, bounds);
    var final = raw(x), feasible = final.constraints.every(function (c) { return c.ok || Math.abs(c.violation || 0) <= 1e-6 * (1 + Math.abs(c.rhs || 0)); });
    return {
      schema: SOLUTION_SCHEMA, mode: "optimize", ok: isNum(final.value) && feasible,
      status: !isNum(final.value) ? "numerical" : (feasible ? "optimal-found" : "infeasible"),
      method: "projected-gradient-penalty", objective: final.value, sense: problem.objectiveSense,
      values: final.scope, decisions: x, names: names, constraints: final.constraints,
      iterations: trace.length, trace: trace, best: best,
      diagnostics: diagnostics.concat(feasible ? [] : [{ severity: "warn", code: "constraints", message: "No point satisfying every constraint was found; the returned point is the best penalised candidate." }])
    };
  }

  /* ------------------------------------------------------------- simulate */
  function simulate(problem, opts) {
    opts = opts || {};
    var ode = problem.ode || {}, states = Object.keys(ode.derivatives || {});
    if (!states.length) return { schema: SOLUTION_SCHEMA, mode: "simulate", ok: false, status: "no-ode", diagnostics: [{ severity: "error", code: "ode.empty", message: "No derivative lines were found." }] };
    if (!U.SynthODE) return { schema: SOLUTION_SCHEMA, mode: "simulate", ok: false, status: "unavailable", diagnostics: [{ severity: "error", code: "ode.module", message: "ODE kernel is not loaded." }] };
    var compiled = {}, diagnostics = [];
    states.forEach(function (s) { var c = expr(ode.derivatives[s]); if (!c.ok) diagnostics.push({ severity: "error", code: "ode.expr", message: s + ": " + c.error }); compiled[s] = c; });
    if (diagnostics.some(function (d) { return d.severity === "error"; })) return { schema: SOLUTION_SCHEMA, mode: "simulate", ok: false, status: "invalid", diagnostics: diagnostics };
    var time = ode.time || { t0: 0, t1: 10 };
    var y0 = states.map(function (s) { return isNum(ode.initial[s]) ? ode.initial[s] : 0; });
    var params = symbolScope(problem.bank);
    function f(t, y) {
      var scope = Object.assign({}, params); scope.t = t;
      states.forEach(function (s, i) { scope[s] = y[i]; });
      return states.map(function (s) { return evaluate(compiled[s], scope); });
    }
    var out = U.SynthODE.integrate({ f: f, y0: y0, t0: time.t0, t1: time.t1, dt: ode.dt || opts.dt || 0.05, method: opts.method === "rk4" ? "rk4" : "dopri5", tolerance: opts.tolerance || 1e-6, maxSteps: opts.maxSteps || 100000 });
    var series = {}; states.forEach(function (s, i) { series[s] = out.y.map(function (row) { return row[i]; }); });
    var derivatives = out.y.map(function (row, k) {
      var scope = Object.assign({}, params); scope.t = out.t[k]; states.forEach(function (s, i) { scope[s] = row[i]; });
      var d = {}; states.forEach(function (s) { d[s] = evaluate(compiled[s], scope); }); return d;
    });
    return { schema: SOLUTION_SCHEMA, mode: "simulate", ok: out.ok, status: out.ok ? "integrated" : "step-limit", method: out.method, times: out.t, series: series, derivatives: derivatives, states: states, steps: out.steps, rejected: out.rejected || 0, diagnostics: diagnostics };
  }

  /* ------------------------------------------------------------- estimate */
  function estimate(problem, opts) {
    opts = opts || {};
    var data = problem.data || {}, x = data.x || [], y = data.y || [];
    var params = Object.keys(problem.params || {});
    if (!x.length || x.length !== y.length) return { schema: SOLUTION_SCHEMA, mode: "estimate", ok: false, status: "data", diagnostics: [{ severity: "error", code: "estimate.data", message: "x and y must have the same non-zero length." }] };
    var model = expr(problem.model);
    if (!model.ok) return { schema: SOLUTION_SCHEMA, mode: "estimate", ok: false, status: "model", diagnostics: [{ severity: "error", code: "estimate.model", message: model.error }] };
    if (!params.length) {
      var vars = global.Expr.varsOf(model.ast);
      params = vars.filter(function (v) { return v !== "x" && v !== "y" && !global.Expr.CONSTS[v]; });
    }
    if (!params.length) return { schema: SOLUTION_SCHEMA, mode: "estimate", ok: false, status: "parameters", diagnostics: [{ severity: "error", code: "estimate.parameters", message: "No free parameters were found." }] };
    var p = params.map(function (q) { return isNum(problem.params[q] && problem.params[q].value) ? problem.params[q].value : 1; });
    var bounds = params.map(function (q) { var z = problem.params[q] || {}; return { lo: isNum(z.min) ? z.min : -Infinity, hi: isNum(z.max) ? z.max : Infinity }; });
    function residual(pv) {
      var scope = symbolScope(problem.bank); params.forEach(function (k, i) { scope[k] = pv[i]; });
      var r = [];
      for (var i = 0; i < x.length; i++) { scope.x = x[i]; r.push(evaluate(model, scope) - y[i]); }
      return r;
    }
    function sse(pv) { var r = residual(pv); return dot(r, r); }
    var lambda = 1e-3, trace = [], best = { p: p.slice(), sse: sse(p), iterations: 0 };
    var maxIter = opts.maxIterations || 120, tol = opts.tolerance || 1e-10;
    for (var it = 0; it < maxIter; it++) {
      var r = residual(p), J = [];
      for (var i = 0; i < x.length; i++) J.push(new Array(params.length));
      for (var j = 0; j < params.length; j++) {
        var h = 1e-6 * Math.max(1, Math.abs(p[j]));
        var pp = p.slice(), pm = p.slice(); pp[j] += h; pm[j] -= h;
        var rp = residual(pp), rm = residual(pm);
        for (var i2 = 0; i2 < x.length; i2++) J[i2][j] = (rp[i2] - rm[i2]) / (2 * h);
      }
      var JT = U.SynthLinalg.transpose(J), A = U.SynthLinalg.matmul(JT, J), g = U.SynthLinalg.matvec(JT, r);
      for (var d = 0; d < params.length; d++) A[d][d] += lambda * (1 + A[d][d]);
      var step = U.SynthLinalg.solve(A, g.map(function (v) { return -v; }));
      if (!step) { lambda *= 10; if (lambda > 1e12) break; continue; }
      var trial = p.map(function (v, k) { return clamp(v + step[k], bounds[k].lo, bounds[k].hi); });
      var trialSse = sse(trial);
      trace.push({ iteration: it, sse: trialSse, lambda: lambda, step: norm2(step) });
      if (trialSse < best.sse) best = { p: trial.slice(), sse: trialSse, iterations: it + 1 };
      if (trialSse < sse(p) && norm2(step) < tol) { p = trial; break; }
      if (trialSse < sse(p)) { p = trial; lambda = Math.max(1e-12, lambda * 0.3); }
      else lambda = Math.min(1e12, lambda * 10);
    }
    p = best.p;
    var finalR = residual(p), sseVal = dot(finalR, finalR), mean = y.reduce(function (a, b) { return a + b; }, 0) / y.length;
    var sst = y.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0);
    var r2 = sst > 0 ? 1 - sseVal / sst : 1;
    var Jf = [];
    for (var k = 0; k < x.length; k++) { Jf.push(new Array(params.length)); for (var q = 0; q < params.length; q++) Jf[k][q] = 0; }
    for (var j2 = 0; j2 < params.length; j2++) {
      var h2 = 1e-6 * Math.max(1, Math.abs(p[j2]));
      var pp2 = p.slice(), pm2 = p.slice(); pp2[j2] += h2; pm2[j2] -= h2;
      var rp2 = residual(pp2), rm2 = residual(pm2);
      for (var i3 = 0; i3 < x.length; i3++) Jf[i3][j2] = (rp2[i3] - rm2[i3]) / (2 * h2);
    }
    var A2 = U.SynthLinalg.matmul(U.SynthLinalg.transpose(Jf), Jf);
    var cov = U.SynthLinalg.inverse(A2);
    var sigma2 = x.length > params.length ? sseVal / (x.length - params.length) : NaN;
    var se = params.map(function (_, i) { return cov ? Math.sqrt(Math.max(0, cov[i][i] * sigma2)) : NaN; });
    var fit = x.map(function (xv) { var sc = symbolScope(problem.bank); params.forEach(function (k, j) { sc[k] = p[j]; }); sc.x = xv; return evaluate(model, sc); });
    return {
      schema: SOLUTION_SCHEMA, mode: "estimate", ok: isNum(sseVal) && isFinite(sseVal), status: "fitted",
      method: "levenberg-marquardt", params: p, names: params, se: se,
      ci95: se.map(function (s) { return isNum(s) ? 1.96 * s : NaN; }),
      residuals: finalR, fit: fit, x: x, y: y, sse: sseVal, rmse: Math.sqrt(sseVal / x.length),
      r2: r2, iterations: best.iterations, trace: trace, covariance: cov, diagnostics: []
    };
  }

  /* -------------------------------------------------------------- analyse */
  function analyze(problem, opts) {
    opts = opts || {};
    var solution = solve(problem, opts), bank = problem.bank, names = solution.unknowns || [], diagnostics = [];
    var metrics = { variables: names.length, equations: (bank.equations || []).length, constraints: (bank.constraints || []).length };
    if (names.length && U.SynthLinalg) {
      var analysis = U.SynthesisBank.analyze(bank);
      var scope = Object.assign({}, solution.values);
      var f0 = residualVector(analysis, scope);
      var J = jacobian(analysis, scope, names, f0);
      metrics.rank = U.SynthLinalg.rank(J);
      metrics.condition = U.SynthLinalg.condition(J);
      metrics.nullspace = U.SynthLinalg.nullspace(J);
      metrics.identifiable = metrics.rank === names.length;
      if (!metrics.identifiable) diagnostics.push({ severity: "warn", code: "identifiability", message: "The Jacobian rank is " + metrics.rank + " for " + names.length + " unknowns; the nullspace lists unconstrained directions." });
    }
    var sensitivity = [];
    if (solution.ok && names.length) {
      Object.keys(problem.params || {}).forEach(function (p) {
        var base = solution.values[p];
        if (!isNum(base)) return;
        var copy = clone(bank), old = copy.symbols[p].value;
        copy.symbols[p].value = old + 0.01 * Math.max(1, Math.abs(old));
        var alt = solve({ bank: copy, params: problem.params, data: problem.data, objective: problem.objective, objectiveSense: problem.objectiveSense, ode: problem.ode, mode: "solve" }, opts);
        var delta = 0;
        Object.keys(solution.values).forEach(function (k) { if (isNum(solution.values[k]) && isNum(alt.values[k])) delta = Math.max(delta, Math.abs(alt.values[k] - solution.values[k])); });
        sensitivity.push({ parameter: p, delta: delta, base: base });
      });
    }
    var kernel = null;
    if (U.SynthKernel && typeof U.SynthKernel.analyze === "function") {
      try { kernel = U.SynthKernel.analyze(bank, { values: solution.values, maxIterations: opts.maxIterations }); } catch (e) { diagnostics.push({ severity: "info", code: "kernel", message: String(e && e.message || e) }); }
    }
    return { schema: SOLUTION_SCHEMA, mode: "analyze", ok: solution.ok, status: solution.status, solution: solution, metrics: metrics, sensitivity: sensitivity, kernel: kernel, roots: solution.roots || [], diagnostics: diagnostics.concat(solution.diagnostics || []) };
  }

  /* -------------------------------------------------------------- explore */
  function explore(problem, opts) {
    opts = opts || {};
    var bank = problem.bank, varName = opts.variable || problem.sweep;
    if (!varName) return { schema: SOLUTION_SCHEMA, mode: "explore", ok: false, status: "no-variable", diagnostics: [{ severity: "error", code: "explore.variable", message: "Choose a variable with a finite range." }] };
    var sym = bank.symbols[varName];
    if (!sym || !isNum(sym.min) || !isNum(sym.max) || sym.max <= sym.min) return { schema: SOLUTION_SCHEMA, mode: "explore", ok: false, status: "no-range", diagnostics: [{ severity: "error", code: "explore.range", message: "Variable '" + varName + "' has no finite range." }] };
    var samples = Math.max(3, Math.min(80, opts.samples || 24)), output = opts.output || problem.output;
    var outputs = Object.keys(bank.symbols).filter(function (k) { return bank.symbols[k].role === "output"; });
    if (!output) output = outputs[0] || null;
    var series = [];
    for (var i = 0; i < samples; i++) {
      var v = sym.min + (sym.max - sym.min) * i / (samples - 1), copy = clone(bank);
      copy.symbols[varName].value = v; copy.symbols[varName].given = true;
      var s = solve({ bank: copy, params: problem.params, data: problem.data, objective: problem.objective, objectiveSense: problem.objectiveSense, ode: problem.ode, mode: "solve" }, opts);
      var out = output ? s.values[output] : null;
      series.push({ x: v, y: isNum(out) ? out : null, ok: s.ok, residual: s.residual });
    }
    return { schema: SOLUTION_SCHEMA, mode: "explore", ok: series.some(function (p) { return p.ok; }), status: "swept", variable: varName, output: output, series: series, diagnostics: [] };
  }

  function landscape(problem, opts) {
    opts = opts || {};
    var bank = problem.bank, names = opts.variables || [];
    if (names.length < 1) {
      names = Object.keys(bank.symbols).filter(function (k) {
        var s = bank.symbols[k]; return isNum(s.min) && isNum(s.max) && s.max > s.min;
      }).slice(0, 2);
    }
    if (!names.length) return { ok: false, status: "no-axes", diagnostics: [{ severity: "error", code: "landscape.axes", message: "No variable with a finite range." }] };
    var samples = Math.max(5, Math.min(60, opts.samples || 24));
    var analysis = U.SynthesisBank.analyze(bank), base = symbolScope(bank);
    var objective = problem.objective ? expr(problem.objective) : null;
    var outputName = opts.output || problem.output;
    if (!outputName) {
      var outs = Object.keys(bank.symbols).filter(function (k) { return bank.symbols[k].role === "output"; });
      outputName = outs[0] || null;
    }
    var outExpr = outputName ? expr(outputName) : null;
    function at(x, y) {
      var scope = Object.assign({}, base);
      scope[names[0]] = x;
      if (names[1]) scope[names[1]] = y;
      evalExplicit(analysis, scope);
      if (objective && objective.ok) return evaluate(objective, scope);
      if (outputName && isNum(scope[outputName])) return scope[outputName];
      if (outExpr && outExpr.ok) return evaluate(outExpr, scope);
      return NaN;
    }
    var xs = [], ys = [], grid = [];
    var s0 = bank.symbols[names[0]], s1 = names[1] ? bank.symbols[names[1]] : null;
    for (var i = 0; i < samples; i++) xs.push(s0.min + (s0.max - s0.min) * i / (samples - 1));
    if (s1) for (var j = 0; j < samples; j++) ys.push(s1.min + (s1.max - s1.min) * j / (samples - 1));
    for (var r = 0; r < (s1 ? samples : 1); r++) {
      var row = [];
      for (var c = 0; c < samples; c++) row.push(at(xs[c], s1 ? ys[r] : 0));
      grid.push(row);
    }
    return { ok: true, status: "landscape", x: names[0], y: names[1] || null, output: outputName || "objective", xs: xs, ys: ys, grid: grid, samples: samples, diagnostics: [] };
  }
  /* ---------------------------------------------------------- certificate */
  function fnv1a(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return ("00000000" + h.toString(16)).slice(-8);
  }
  function finiteValues(values) {
    return Object.keys(values || {}).every(function (k) { return isNum(values[k]); });
  }
  function certificate(problem, result) {
    result = result || {};
    var base = result.mode === "analyze" && result.solution ? result.solution : result;
    var values = base.values || {};
    var checks = [], warnings = [];
    function check(id, ok, detail, severity) {
      checks.push({ id: id, ok: !!ok, detail: detail == null ? "" : String(detail), severity: severity || "error" });
      if (!ok && severity === "warn") warnings.push(id);
    }
    if (Object.keys(values).length) check("finite-values", finiteValues(values), Object.keys(values).length + " value(s)");
    var eq = base.equationResiduals || result.equationResiduals || [];
    var maxEq = 0;
    if (eq.length) {
      eq.forEach(function (r) { if (isNum(r.residual)) maxEq = Math.max(maxEq, Math.abs(r.residual)); });
      check("equation-residuals", maxEq <= 1e-6, "max |lhs-rhs| = " + maxEq.toExponential(2));
    } else if (result.mode === "solve" || result.mode === "analyze") {
      check("equation-residuals", isNum(base.residual) ? base.residual <= 1e-6 : false, "reported residual " + fmtNum(base.residual));
    }
    var cons = base.constraints || result.constraints || [];
    var violated = cons.filter(function (c) { return !c.ok; });
    check("constraints", violated.length === 0, (cons.length - violated.length) + "/" + cons.length + " satisfied");
    if (result.mode === "optimize") {
      check("objective", isNum(result.objective), "objective " + fmtNum(result.objective));
      if (result.mip && isNum(result.mip.gap)) check("mip-gap", result.mip.gap <= 1e-6, "gap " + fmtNum(result.mip.gap), "warn");
    }
    if (result.mode === "simulate") {
      var seriesOk = (result.states || []).every(function (s) {
        return (result.series && result.series[s] || []).every(isNum);
      });
      check("trajectories", seriesOk, (result.steps || 0) + " accepted steps");
    }
    if (result.mode === "estimate") check("fit-quality", isNum(result.r2) && result.r2 >= 0, "R² " + fmtNum(result.r2, 4));
    if (result.mode === "explore") check("sweep-coverage", (result.series || []).some(function (p) { return p.ok; }), (result.series || []).length + " sample(s)");
    var roots = base.roots || result.roots || [];
    if (result.mode === "solve" || result.mode === "analyze") {
      check("uniqueness", roots.length <= 1, roots.length + " distinct root(s)", roots.length > 1 ? "warn" : "error");
      if (result.mode === "analyze" && result.metrics) {
        check("identifiability", result.metrics.identifiable !== false, "rank " + result.metrics.rank + " / " + result.metrics.variables, "warn");
      }
    }
    var ok = checks.every(function (c) { return c.ok || c.severity === "warn"; });
    var verdict = ok ? (warnings.length ? "verified-with-warnings" : "verified") : "rejected";
    var digestInput = JSON.stringify({ mode: result.mode, status: result.status, values: values,
      objective: result.objective, residual: base.residual, constraints: cons.length });
    return {
      schema: "u3ve.solver.certificate/1.0", verdict: verdict, ok: ok,
      mode: result.mode, status: result.status, method: result.method || "", engine: result.engine || null,
      checks: checks, warnings: warnings,
      maxEquationResidual: eq.length ? maxEq : (isNum(base.residual) ? base.residual : null),
      constraints: { total: cons.length, satisfied: cons.length - violated.length, violated: violated.length },
      roots: { count: roots.length, unique: roots.length <= 1 },
      digest: fnv1a(digestInput)
    };
  }
  function fmtNum(v, digits) {
    if (!isNum(v)) return "—";
    if (v !== 0 && (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-3)) return v.toExponential(2);
    return v.toFixed(digits == null ? 6 : digits).replace(/0+$/, "").replace(/\.$/, "");
  }
  function verify(problem, result) {
    var cert = certificate(problem, result);
    return { schema: "u3ve.solver.verification/1.0", ok: cert.verdict !== "rejected", certificate: cert };
  }
  function compare(a, b) {
    var va = (a && (a.values || (a.solution && a.solution.values))) || {};
    var vb = (b && (b.values || (b.solution && b.solution.values))) || {};
    var keys = uniq(Object.keys(va).concat(Object.keys(vb))).sort();
    var rows = keys.map(function (k) {
      var x = va[k], y = vb[k], d = isNum(x) && isNum(y) ? y - x : null;
      return { name: k, a: isNum(x) ? x : null, b: isNum(y) ? y : null, delta: d,
               relative: d != null && x !== 0 ? d / Math.abs(x) : null };
    });
    var maxAbs = rows.reduce(function (m, r) { return r.delta == null ? m : Math.max(m, Math.abs(r.delta)); }, 0);
    return { schema: "u3ve.solver.compare/1.0", a: { status: a && a.status, objective: a && a.objective, residual: a && a.residual },
             b: { status: b && b.status, objective: b && b.objective, residual: b && b.residual },
             rows: rows, maxAbsDelta: maxAbs, changed: rows.filter(function (r) { return r.delta != null && Math.abs(r.delta) > 1e-12; }).length };
  }

  function run(problem, opts) {
    opts = opts || {};
    var result;
    if (problem.mode === "optimize") result = optimize(problem, opts);
    else if (problem.mode === "simulate") result = simulate(problem, opts);
    else if (problem.mode === "estimate") result = estimate(problem, opts);
    else if (problem.mode === "analyze") result = analyze(problem, opts);
    else if (problem.mode === "explore") result = explore(problem, opts);
    else result = solve(problem, opts);
    if (result && typeof result === "object" && !result.engine) {
      result.engine = { id: "builtin", version: "v28", adapterVersion: "1.1.0", wasmSha256: "" };
    }
    if (result && typeof result === "object") result.certificate = certificate(problem, result);
    return result;
  }

  function runAsync(problem, opts) {
    opts = opts || {};
    var requested = opts.engine && opts.engine !== "builtin";
    if (requested && problem.mode === "optimize" && U.SolverEngines) {
      return U.SolverEngines.solve(problem, opts).then(function (result) {
        if (result && (result.status === "unsupported" || result.status === "unavailable") && opts.enginePolicy !== "require") {
          var fallback = run(problem, Object.assign({}, opts, { engine: "builtin" }));
          fallback.engine = Object.assign({}, fallback.engine || {}, { fallbackFrom: (result.engine && result.engine.id) || "highs" });
          fallback.diagnostics = (fallback.diagnostics || []).concat([{ severity: "warn", code: "engine.fallback", message: "HiGHS returned " + result.status + "; the built-in solver was used instead." }]);
          return fallback;
        }
        if (result && typeof result === "object") result.certificate = certificate(problem, result);
        return result;
      }).catch(function (err) {
        if (opts.enginePolicy === "require") throw err;
        var fallback = run(problem, Object.assign({}, opts, { engine: "builtin" }));
        fallback.engine = Object.assign({}, fallback.engine || {}, { fallbackFrom: opts.engine || "highs" });
        fallback.diagnostics = (fallback.diagnostics || []).concat([{ severity: "warn", code: "engine.fallback", message: "Engine unavailable: " + (err && err.message || err) + ". Built-in solver used." }]);
        return fallback;
      });
    }
    return Promise.resolve(run(problem, opts));
  }

  U.SolverCore = {
    PROBLEM_SCHEMA: PROBLEM_SCHEMA, SOLUTION_SCHEMA: SOLUTION_SCHEMA,
    parseProblem: parseProblem, run: run, runAsync: runAsync, solve: solve, optimize: optimize,
    simulate: simulate, estimate: estimate, analyze: analyze, explore: explore, landscape: landscape,
    certificate: certificate, verify: verify, compare: compare,
    constraintReport: constraintReport, version: "u3ve.solver/1.1"
  };
})(typeof window !== "undefined" ? window : globalThis);
