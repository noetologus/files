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

  function runtimeVersion() { return (U.VERSION && U.VERSION.text) || "unknown"; }

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  /* A refusal must name the spelling that works: the parser accepts `min`,
     `subject to:` and `x >= 0`, but Optimize needs a finite domain for every
     decision, and the DSL says so in one line. */
  var GRAMMAR_HINT = "Optimize needs one objective line and a finite domain per decision: " +
    "`maximize 3*x + 2*y`, `constraint x + y <= 10`, `x in [0, 10]`. " +
    "`min`/`max` and `subject to:` are accepted; `x >= 0` sets only a lower bound, " +
    "so add an upper bound as `x <= 100` or `x in [0, 100]`.";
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
      kind: kind || "continuous", integer: ["integer","binary"].includes(kind),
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
    if (kind) { s.kind = kind; s.integer = ["integer","binary"].includes(kind); }
    return s;
  }

  /* ---------------------------------------------------------------- parse */
  /* `@param L=100 G=20` and `@data x=[0,1] y=[1,2]` are one directive carrying
     several declarations. A shared splitter would break ranges (`[0, 5]`) and
     comma lists (`0,1,2`), so each form gets its own scanner and the leftover
     text decides whether the line was understood at all. */
  function leftoverIsEmpty(rest, matches) {
    var rest2 = String(rest);
    matches.forEach(function (m) { rest2 = rest2.replace(m, " "); });
    return !/[A-Za-z0-9_\[\].,=]/.test(rest2);
  }
  function paramDecls(rest) {
    var re = /([A-Za-z_]\w*)\s*=\s*([^\s\[]+)\s*(?:\[\s*([^,\]]+)\s*,\s*([^\]]+)\s*\])?\s*(?:unit\s*=\s*(\S+))?/g;
    var out = [], hits = [], m;
    while ((m = re.exec(String(rest)))) {
      hits.push(m[0]);
      out.push({ name: m[1], value: num(m[2], NaN), min: num(m[3], NaN), max: num(m[4], NaN), unit: m[5] || "" });
    }
    return out.length && leftoverIsEmpty(rest, hits) ? out : null;
  }
  function dataDecls(rest) {
    var re = /([A-Za-z_]\w*)\s*(?:=|:)\s*(\[[^\]]*\]|.+?)(?=\s+[A-Za-z_]\w*\s*(?:=|:)\s*|\s*$)/g;
    var out = [], hits = [], m;
    while ((m = re.exec(String(rest)))) {
      hits.push(m[0]);
      out.push({ name: m[1], raw: m[2].trim() });
    }
    return out.length && leftoverIsEmpty(rest, hits) ? out : null;
  }

  /* `@data` names are user-chosen (`t`, `f`, `time`, `power`), so every place
     that used to ask for x/y asks for "the two series" instead. */
  function seriesNames(data) {
    return Object.keys(data || {}).filter(function (k) {
      return Array.isArray(data[k]) && data[k].length > 0;
    });
  }

  function parseProblem(text, opts) {
    opts = opts || {};
    var lines = String(text == null ? "" : text).replace(/^\uFEFF/, "").split(/\r?\n/);
    var algebraic = [], params = {}, data = {}, derivatives = {}, initial = {};
    var objective = null, objectiveSense = "min", time = null, sweep = null, output = null, dt = null;
    var model = null, modelLhs = null, diagnostics = [], assignments = [];
    var kinds = {}, bounds = {}, bareConstraints = [], sweepRange = null, sweepSteps = null;
    lines.forEach(function (raw, lineNo) {
      var line = raw.replace(/(^|\s)(#|\/\/).*$/, "").trim();
      if (!line) return;
      var m;
      if ((m = /^@?(integer|binary)\s+([A-Za-z_]\w*)\s*(?:\[([^\]]*)\])?$/i.exec(line))) {
        var kr = parseRange(m[3] ? "[" + m[3] + "]" : "");
        kinds[m[2]] = { kind: m[1].toLowerCase(), min: kr[0], max: kr[1] };
        return;
      }
      if ((m = /^@?param\b\s*(.+)$/i.exec(line))) {
        var pd = paramDecls(m[1]);
        if (!pd) {
          diagnostics.push({ severity: "error", code: "param.syntax", line: lineNo + 1,
            message: "line " + (lineNo + 1) + ": cannot read parameter declaration '" + line + "'. Expected `@param a = 1 [0, 5]` or `@param L = 100 G = 20`." });
          return;
        }
        pd.forEach(function (d) { params[d.name] = { value: d.value, min: d.min, max: d.max, unit: d.unit }; });
        return;
      }
      if ((m = /^@?data\b\s*(.+)$/i.exec(line))) {
        var dd = dataDecls(m[1]);
        if (!dd) {
          diagnostics.push({ severity: "error", code: "data.syntax", line: lineNo + 1,
            message: "line " + (lineNo + 1) + ": cannot read data declaration '" + line + "'. Expected `@data x = 0,1,2` or `@data x = [0,1,2] y = [1,2,3]`." });
          return;
        }
        dd.forEach(function (d) { data[d.name] = parseArray(d.raw); });
        return;
      }
      if ((m = /^(?:@?time|@?t)\s*(?:=|in)?\s*\[\s*([^,]+)\s*,\s*([^\]]+)\s*\]$/i.exec(line))) {
        time = { t0: num(m[1], 0), t1: num(m[2], 1) };
        return;
      }
      if ((m = /^@?dt\s*(?:=|\s)\s*([0-9.eE+\-]+)$/i.exec(line))) { dt = num(m[1], NaN); return; }
      if ((m = /^@?sweep\s+([A-Za-z_]\w*)\s*(?:in\s*\[\s*([^,\]]+)\s*,\s*([^\]]+)\s*\])?\s*(?:steps?\s*=\s*(\d+))?$/i.exec(line))) {
        sweep = m[1];
        if (m[2] != null && m[3] != null) sweepRange = { min: num(m[2], NaN), max: num(m[3], NaN) };
        if (m[4]) sweepSteps = Math.max(3, Math.min(80, parseInt(m[4], 10)));
        return;
      }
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
      /* `x in [0, 10] integer` is the natural spelling of a MIP decision; the
         bank reads only the range, so the modifier is lifted here. */
      if ((m = /^([A-Za-z_]\w*)\s*(?:in|∈)\s*\[\s*([^,\]]+)\s*,\s*([^\]]+)\s*\]\s+(integer|binary)\s*$/i.exec(line))) {
        kinds[m[1]] = { kind: m[4].toLowerCase(), min: num(m[2], NaN), max: num(m[3], NaN) };
        algebraic.push(m[1] + " in [" + m[2] + ", " + m[3] + "]");
        return;
      }
      /* Standard LP spelling: rows after `subject to:` and domains as `x >= 0`.
         Both used to fall through to the equation bank, which dropped them, so
         Optimize answered "no decision variables" to a correct problem. */
      if (/^(subject\s+to|s\.?\s?t\.?|such\s+that|where)\s*:?\s*$/i.test(line)) return;
      if (!/^constraint\s/i.test(line) && !/^[A-Za-z_]\w*\s*=/.test(line) && (m = /^(.+?)\s*(<=|>=|<|>)\s*(.+)$/.exec(line))) {
        var boundLhs = clean(m[1]), boundRhs = clean(m[3]), boundOp = m[2];
        if (/^[A-Za-z_]\w*$/.test(boundLhs) && isNum(num(boundRhs, NaN))) {
          var bd = bounds[boundLhs] = bounds[boundLhs] || { min: NaN, max: NaN };
          if ([">=",">"].includes(boundOp)) bd.min = num(boundRhs, NaN);
          else bd.max = num(boundRhs, NaN);
          return;
        }
        bareConstraints.push({ lhs: boundLhs, op: boundOp, rhs: boundRhs, line: lineNo + 1 });
        return;
      }
      if (/^@[A-Za-z]/.test(line)) {
        diagnostics.push({ severity: "error", code: "directive.unknown", line: lineNo + 1,
          message: "line " + (lineNo + 1) + ": unknown directive '" + line.split(/\s+/)[0] + "'. Accepted: @param, @data, @time, @dt, @sweep, @output, @integer, @binary." });
        return;
      }
      if ((m = /^([A-Za-z_]\w*)\s*=\s*([^=].*)$/.exec(line)) && !/^constraint\s/i.test(line)) {
        if (!model) { modelLhs = m[1]; model = clean(m[2]); }
        assignments.push({ name: m[1], rhs: clean(m[2]), line: lineNo + 1 });
      }
      algebraic.push(line);
    });

    var bank = null;
    if (algebraic.length) {
      if (!U.SynthesisBank) diagnostics.push({ severity: "error", code: "bank.unavailable", message: "The equation bank module is not loaded." });
      else bank = U.SynthesisBank.fromText(algebraic.join("\n"), { id: opts.id || "solver-bank", title: opts.title || "Solver problem" });
    }
    if (!bank) bank = { schema: "u3ve.bank/1.2", id: "solver-empty", title: "Solver problem", symbols: Object.create(null), equations: [], constraints: [], datasets: [], diagnostics: [] };
    /* Only Solve needs equations: Simulate runs on derivatives, Optimize on an
       objective, Estimate on data. */
    if (!bank.equations.length && mode === "solve") diagnostics.push({ severity: "error", code: "solver.empty",
      message: "No equation to work on. Add a line such as `x^2 = 4` or `x + y = 3`, or use Explore with a ranged variable like `x in [0, 10]`." });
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

    bareConstraints.forEach(function (c) {
      bank.constraints.push({ id: "c" + (bank.constraints.length + 1), lhs: c.lhs, op: c.op, rhs: c.rhs, source: "text", line: c.line });
    });
    Object.keys(bounds).forEach(function (name) {
      var b = bounds[name];
      var s = ensureSymbol(bank, name, "independent", NaN, b.min, b.max, "");
      if (isNum(b.min) && (!isNum(s.min) || b.min > s.min)) s.min = b.min;
      if (isNum(b.max) && (!isNum(s.max) || b.max < s.max)) s.max = b.max;
    });
    if (sweep && sweepRange) {
      var sw = ensureSymbol(bank, sweep, "parameter", NaN, sweepRange.min, sweepRange.max, "");
      sw.min = sweepRange.min; sw.max = sweepRange.max;
    }
    /* A bank error without its line number is unreadable next to the model
       text, so the solver lifts it and names the accepted spelling once. */
    (bank.diagnostics || []).forEach(function (d) {
      if (d.severity !== "error") return;
      diagnostics.push({ severity: "error", code: d.code, line: d.line || null,
        message: (d.line ? "line " + d.line + ": " : "") + d.message });
    });
    if (diagnostics.some(function (d) { return d.severity === "error"; })) {
      diagnostics.push({ severity: "info", code: "parse.grammar", message: GRAMMAR_HINT });
    }

    var mode = opts.mode || "auto";
    if (mode === "auto") {
      if (Object.keys(derivatives).length) mode = "simulate";
      else if (objective) mode = "optimize";
      else if (seriesNames(data).length >= 2 && model) mode = "estimate";
      else if (sweep) mode = "explore";
      else mode = "solve";
    }
    if (mode === "simulate" && !Object.keys(derivatives).length) diagnostics.push({ severity: "error", code: "ode.empty", message: "No derivative lines such as dydt = ... were found." });
    if (mode === "optimize" && !objective) diagnostics.push({ severity: "error", code: "objective.empty", message: "No objective line such as maximize ... was found." });
    if (mode === "estimate" && (seriesNames(data).length < 2 || !model)) diagnostics.push({ severity: "error", code: "estimate.data", message: "Estimate needs two data series and one model equation. Expected two `@data <name> = ...` lines (any names: `@data t = ...`, `@data f = ...`) plus one model line such as `f = a*t + b`." });
    if (mode === "estimate" && seriesNames(data).length >= 2) {
      var twoSeries = seriesNames(data);
      if (data[twoSeries[0]].length !== data[twoSeries[1]].length) diagnostics.push({ severity: "error", code: "estimate.length", message: twoSeries[0] + " has " + data[twoSeries[0]].length + " point(s) but " + twoSeries[1] + " has " + data[twoSeries[1]].length + ". Both series must be the same non-zero length." });
    }
    if (mode === "explore" && !sweep) {
      var axes = Object.keys(bank.symbols).filter(function (k) {
        var s = bank.symbols[k]; return isNum(s.min) && isNum(s.max) && s.max > s.min;
      });
      /* The swept parameter is a knob, not a result: with `P_load in [...]`,
         `V in [...]` and `@output V` the default must be P_load, never V. */
      var knobs = axes.filter(function (k) { return bank.symbols[k].role !== "output"; });
      sweep = knobs[0] || axes[0] || null;
    }

    return {
      schema: PROBLEM_SCHEMA, id: bank.id, title: bank.title, text: String(text || ""),
      mode: mode, bank: bank, params: params, data: data, objective: objective,
      objectiveSense: objectiveSense, ode: { derivatives: derivatives, initial: initial, time: time, dt: dt },
      sweep: sweep, sweepSteps: sweepSteps, output: output, model: model, modelLhs: modelLhs,
      assignments: assignments,
      diagnostics: diagnostics,
      entities: Array.isArray(opts.entities) ? opts.entities.slice(0, 40) : [],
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
      else if (["parameter","constant"].includes(s.role)) scope[k] = 0;
    });
    return scope;
  }
  function boundsFor(bank, names) {
    return names.map(function (k) {
      var s = bank.symbols[k] || {};
      // An output's finite placeholder is a serialization value, never a bound.
      if (["output","unknown"].includes(s.role)) return { lo: -Infinity, hi: Infinity };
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
    return { id: e.id || "builtin", version: e.version || runtimeVersion(), sha256: e.sha256 || null, fallbackFrom: e.fallbackFrom || null };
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
    /* A ranged leaf is an input for Synthesis but an unknown for Solve: the
       user wrote `x in [0.1, 10]` to bound the search, not to pin x. Without
       this the bank counts x as known, the system reports zero unknowns and
       Solve answers `inconsistent` at the midpoint of the range. */
    (analysis.implicit || []).forEach(function (e) {
      (e.vars || []).forEach(function (v) {
        var s = bank.symbols[v];
        if (!s || unknowns.indexOf(v) >= 0) return;
        if (s.role === "independent" && isNum(s.min) && isNum(s.max) && s.min < s.max) unknowns.push(v);
      });
    });
    unknowns.sort();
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
    var implicitRows = analysis.implicit || [];
    var shapeOnly = !analysis.ok && unknowns.length > 0 && implicitRows.length > 0 &&
      (analysis.diagnostics || []).every(function (d) { return d.code === "system.shape"; });
    if (!analysis.ok && !shapeOnly) { result.status = "invalid"; result.diagnostics = analysis.diagnostics || []; return result; }
    if (shapeOnly && implicitRows.length !== unknowns.length) diagnostics.push({ severity: "warn", code: "system.shape", message: "The system is not square; the solver returns a least-squares point, not a unique solution." });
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
    /* Assignment targets are outputs. Newton moves only the unknowns, so a
       target derived from the starting point (`z = y^2` at y = 3) kept that
       stale value: the returned point violated its own assignment while the
       implicit residual read zero. Recompute every target from the root and
       keep the root itself untouched. */
    try {
      var derived = Object.assign({}, values);
      evalExplicit(analysis, derived);
      Object.keys(derived).forEach(function (k) {
        if (unknowns.indexOf(k) < 0 && isNum(derived[k])) values[k] = derived[k];
      });
    } catch (e) {}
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
        /* The projection moves against the violation: a `>=` row with a
           negative residual needs a positive step along its gradient. The old
           ternary gave `>=` the opposite sign, so a point 239 outside
           `P - Export >= 140` was pushed further out and phase I could not
           repair it. */
        var step = -val / gg;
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
      var s = bank.symbols[k]; return (["independent","parameter"].includes(s.role)) && s.role !== "constant";
    });
    if (!names.length) names = Object.keys(bank.symbols).filter(function (k) { return bank.symbols[k].role !== "output"; });
    if (!names.length) return {
      schema: SOLUTION_SCHEMA, mode: "optimize", ok: false, status: "no-variables",
      diagnostics: [
        { severity: "error", code: "optimize.variables", message: "No decision variables with bounds were found." },
        { severity: "info", code: "optimize.grammar", message: GRAMMAR_HINT }
      ]
    };
    /* A Solve model dropped into Optimize has no objective; without this check
       the run reported a trivial "optimum" at a bound instead of refusing. The
       empty-text case keeps its `no-variables` contract above. */
    if (!problem.objective) return {
      schema: SOLUTION_SCHEMA, mode: "optimize", ok: false, status: "no-objective",
      diagnostics: [
        { severity: "error", code: "objective.empty", message: "Optimize needs an objective line: `maximize 3*x + 2*y` or `minimize cost`." },
        { severity: "info", code: "optimize.grammar", message: GRAMMAR_HINT }
      ]
    };
    var integer = names.filter(function (k) { var s = bank.symbols[k] || {}; return s.kind === "integer" || s.kind === "binary" || s.integer === true || s.binary === true; });
    if (integer.length) return {
      schema: SOLUTION_SCHEMA, mode: "optimize", ok: false, status: "unsupported",
      diagnostics: [{ severity: "error", code: "optimize.mip", message: "Integer/binary decisions need the HiGHS engine: " + integer.join(", ") + ". Select Engine → HiGHS." }]
    };
    var strict = (bank.constraints || []).filter(function (c) { return ["<",">"].includes(c.op); });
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
        diagnostics: [
          { severity: "error", code: "E-UNBOUNDED", message: "No finite domain for: " + unbounded.join(", ") + "." },
          { severity: "info", code: "optimize.grammar", message: GRAMMAR_HINT }
        ]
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
    var cons = bank.constraints || [];
    function at(x) {
      var scope = objectiveScope(problem, x, names);
      return { value: evaluate(obj, scope), scope: scope, constraints: constraintReport(bank, scope) };
    }
    function gradientOf(fn, x) {
      var g = new Array(names.length);
      for (var j = 0; j < names.length; j++) {
        var h = 1e-6 * Math.max(1, Math.abs(x[j]));
        var xp = x.slice(), xm = x.slice();
        xp[j] = clamp(x[j] + h, bounds[j].lo, bounds[j].hi);
        xm[j] = clamp(x[j] - h, bounds[j].lo, bounds[j].hi);
        var fp = fn(xp), fm = fn(xm);
        if (!isNum(fp) || !isNum(fm)) return null;
        g[j] = (fp - fm) / Math.max(1e-12, xp[j] - xm[j]);
      }
      return g;
    }
    function merit(xv, rho) {
      var a = at(xv);
      if (!isNum(a.value)) return null;
      var acc = sign * a.value, worst = 0;
      a.constraints.forEach(function (c) {
        if (c.ok) return;
        var v = Math.abs(c.violation || 0);
        acc += rho * v * v;
        worst = Math.max(worst, v);
      });
      return { merit: acc, value: a.value, constraints: a.constraints, scope: a.scope, maxViolation: worst };
    }
    var span = 0;
    for (var bi2 = 0; bi2 < names.length; bi2++) span = Math.max(span, bounds[bi2].hi - bounds[bi2].lo);
    function violationTotal(xv) {
      var a = at(xv), total = 0;
      a.constraints.forEach(function (c) { if (!c.ok) total += Math.abs(c.violation || 0); });
      return total;
    }
    /* Phase I: reuse the Newton projection that already repairs a point on an
       active row. A subgradient walk with a unit step overshot a violation of
       0.05 and stalled; the projection converges to the row in a few passes. */
    function restoreFeasibility(x0) {
      var xv = x0.slice();
      for (var pass = 0; pass < 20; pass++) {
        var total = violationTotal(xv);
        if (total <= 1e-9) break;
        var next = repairConstraints(bank, xv, names, bounds);
        if (violationTotal(next) >= total - 1e-12) { xv = next; break; }
        xv = next;
      }
      return xv;
    }
    /* A cos()/exp() objective or a non-linear one has local minima; one SLP run
       from the centre found objective 3.99 where the global minimum is 0. */
    function objectiveNeedsMultistart() {
      function hasCall(node) {
        if (!node || typeof node !== "object") return false;
        if (node.t === "call") return true;
        if (node.t === "un") return hasCall(node.a);
        return hasCall(node.a) || hasCall(node.b);
      }
      if (hasCall(obj.ast)) return true;
      var objFn = function (xr) { return evaluate(obj, objectiveScope(problem, xr, names)); };
      return !linearize(objFn, names.length);
    }
    function slpFrom(x0) {
      var x = x0.slice();
      var trace = [], rho = 1e3, delta = Math.max(1e-3, 0.25 * span), best = null, feas = null, repairs = 0;
      /* Sequential linear programming: each step solves the LP of the linearised
         objective over the linearised constraints inside a trust region, then
         backtracks on an exact-penalty merit function. */
      var maxIter = opts.maxIterations || 250;
      for (var it = 0; it < maxIter; it++) {
        var m0 = merit(x, rho);
        if (!m0) break;
        if (!best || m0.merit < best.merit) best = { x: x.slice(), merit: m0.merit, value: m0.value, scope: m0.scope, constraints: m0.constraints, iterations: it };
        /* An exact L2 penalty balances at violation |grad|/(2*rho): with rho
           1e3 and an objective gradient of 32 the point parks 0.016 outside the
           row and calls it an optimum. Raise rho while infeasible. */
        if (m0.maxViolation > 1e-3 && it > 0 && it % 12 === 0 && rho < 1e9) rho *= 10;
        /* The merit mixes the objective with the penalty, so the lowest merit
           can belong to a point that is still 0.015 outside a row while a
           feasible point with a slightly worse objective exists. Feasibility is
           recorded on its own. */
        if (m0.constraints.every(function (c) { return c.ok; }) && (!feas || m0.merit < feas.merit)) {
          feas = { x: x.slice(), merit: m0.merit, value: m0.value, scope: m0.scope, constraints: m0.constraints, iterations: it };
        }
        var gObj = gradientOf(function (xv) { return sign * at(xv).value; }, x);
        if (!gObj) break;
        var rows = [], rhs = [];
        for (var j3 = 0; j3 < names.length; j3++) {
          var up = new Array(names.length).fill(0), dn = new Array(names.length).fill(0);
          up[j3] = 1; dn[j3] = -1;
          rows.push(up); rhs.push(delta);
          rows.push(dn); rhs.push(delta);
        }
        var usable = !!U.SynthOptimize && !!U.SynthOptimize.linprog;
        for (var ci = 0; ci < cons.length && usable; ci++) {
          var c = cons[ci];
          var l = expr(c.lhs), r = expr(c.rhs);
          if (!l.ok || !r.ok) { usable = false; break; }
          var gFn = function (xv) { var sc = objectiveScope(problem, xv, names); return evaluate(l, sc) - evaluate(r, sc); };
          var g0 = gFn(x), gg = gradientOf(gFn, x);
          if (!isNum(g0) || !gg) { usable = false; break; }
          var a = gg.slice(), b = -g0;
          if (c.op === ">=") { a = a.map(function (v) { return -v; }); b = -b; }
          rows.push(a); rhs.push(b);
          if (c.op === "==") { rows.push(a.map(function (v) { return -v; })); rhs.push(-b); }
        }
        if (!usable) break;
        /* The LP works in w = d + delta (w >= 0), so every row moves by a*delta. */
        var shifted = rows.map(function (a, k) { var s3 = 0; for (var q = 0; q < a.length; q++) s3 += a[q] * delta; return rhs[k] + s3; });
        /* linprog maximises, so the descent direction is the negated gradient. */
        var lp = U.SynthOptimize.linprog({ c: gObj.map(function (v) { return -v; }), A: rows, b: shifted, maxIterations: 4000 });
        if (!lp || !lp.ok || lp.status !== "optimal" || !lp.x) {
          /* The LP asks for a step that repairs the current row violation within
             the trust region; when the point sits further outside a row than
             delta, that LP has no solution. Project back and reopen the region
             instead of abandoning the problem. */
          var redo = restoreFeasibility(x);
          if (repairs < 6 && violationTotal(redo) < violationTotal(x) - 1e-12) {
            repairs++; x = redo; delta = Math.max(1e-3, 0.25 * span); continue;
          }
          break;
        }
        var d = lp.x.map(function (w) { return w - delta; });
        var alpha = 1, accepted = false, cand = null, candM = null;
        for (var ls = 0; ls < 25; ls++) {
          cand = x.map(function (v, i) { return clamp(v + alpha * d[i], bounds[i].lo, bounds[i].hi); });
          candM = merit(cand, rho);
          /* The improvement test is relative: an absolute 1e-12 floor stopped a
             smooth convex QP at gradient 1.2e-6, just outside the KKT tolerance,
             and labelled an exact optimum suboptimal. */
          if (candM && candM.merit <= m0.merit - 1e-14 * (1 + Math.abs(m0.merit))) { accepted = true; break; }
          alpha *= 0.5;
        }
        if (!accepted) {
          if (delta >= 1e-12) { delta *= 0.5; continue; }
          /* A stalled step while the point is still infeasible is a penalty
             question, not a step-size question. Raising rho and projecting back
             to feasibility is what turns the false INFEASIBLE at violation 0.23
             into the feasible optimum. */
          if (m0.maxViolation > 1e-3 && rho < 1e9) {
            rho *= 10;
            delta = Math.max(1e-3, 0.05 * span);
            x = restoreFeasibility(x);
            continue;
          }
          break;
        }
        var moved = norm2(cand.map(function (v, i) { return v - x[i]; }));
        x = cand;
        trace.push({ iteration: it, objective: candM.value, penalty: candM.maxViolation, merit: candM.merit, step: moved, alpha: alpha });
        if (moved < 1e-12 * (1 + norm2(x))) {
          if (candM.maxViolation > 1e-3 && rho < 1e9) {
            rho *= 10; delta = Math.max(1e-3, 0.05 * span); x = restoreFeasibility(x); continue;
          }
          break;
        }
        /* Trust region by the ratio of actual to predicted decrease. Tying the
           width to alpha alone made it decay geometrically (moved ~ alpha*delta,
           delta_new ~ 1.2*moved = 0.6*delta at alpha 0.5), so the point crawled
           along the circle for hundreds of iterations and stopped 0.03 short. */
        var predicted = -dot(gObj, d);
        var ratio = predicted > 0 ? (m0.merit - candM.merit) / predicted : 1;
        if (ratio > 0.75) delta = Math.min(delta * 2, Math.max(1e-3, 0.5 * span));
        else if (ratio < 0.25) delta = Math.max(delta * 0.5, 1e-12);
      }
      var finalM = merit(x, rho);
      if (finalM && finalM.constraints.every(function (c) { return c.ok; }) && (!feas || finalM.merit < feas.merit)) {
        feas = { x: x.slice(), merit: finalM.merit, value: finalM.value, scope: finalM.scope, constraints: finalM.constraints, iterations: trace.length };
      }
      return { x: x, trace: trace, best: best, feas: feas };
    }
    function maxViolationOf(a) {
      var worst = 0;
      a.constraints.forEach(function (c) { if (!c.ok) worst = Math.max(worst, Math.abs(c.violation || 0)); });
      return worst;
    }
    /* Phase I and phase II alternate: optimise, and if the result is a hair
       outside a row, project back and optimise again from there. */
    function solveFrom(x0) {
      var x = restoreFeasibility(x0), run = null;
      for (var cycle = 0; cycle < 3; cycle++) {
        run = slpFrom(x);
        if (at(run.x).constraints.every(function (c) { return c.ok; })) return run;
        var fixed = restoreFeasibility(run.x);
        if (!at(fixed).constraints.every(function (c) { return c.ok; })) return run;
        x = fixed;
      }
      return run;
    }
    var x = names.map(function (k, i) { var s2 = bank.symbols[k]; return clamp(isNum(s2.value) ? s2.value : (bounds[i].lo + bounds[i].hi) / 2, bounds[i].lo, bounds[i].hi); });
    var starts = [x];
    var multistart = objectiveNeedsMultistart();
    if (multistart) {
      var pointAt = function (frac) { return names.map(function (k, i) { return clamp(bounds[i].lo + frac * (bounds[i].hi - bounds[i].lo), bounds[i].lo, bounds[i].hi); }); };
      if (names.length <= 3) {
        /* A cos() landscape has narrow basins; five starts missed the global
           minimum at (3.5, 2.5) and stopped at (4.5, 3.5). A 3^n grid reaches
           it in a fraction of a second for small problems. */
        var grid = [];
        (function build(prefix) {
          if (prefix.length === names.length) { grid.push(prefix.slice()); return; }
          [0.2, 0.5, 0.8].forEach(function (frac) { build(prefix.concat([frac])); });
        })([]);
        grid.forEach(function (fracs) {
          starts.push(names.map(function (k, i) { return clamp(bounds[i].lo + fracs[i] * (bounds[i].hi - bounds[i].lo), bounds[i].lo, bounds[i].hi); }));
        });
      } else {
        starts.push(pointAt(0.25)); starts.push(pointAt(0.75)); starts.push(pointAt(0)); starts.push(pointAt(1));
      }
    }
    var chosen = null;
    starts.forEach(function (s0) {
      var run = solveFrom(s0);
      var b = run.feas || run.best || { x: run.x };
      var a = at(b.x), total = 0;
      a.constraints.forEach(function (c) { if (!c.ok) total += Math.abs(c.violation || 0); });
      var cand = { x: b.x, trace: run.trace, best: run.best, value: a.value, total: total, feasible: total <= 1e-9 };
      if (!chosen) { chosen = cand; return; }
      if (cand.feasible !== chosen.feasible) { if (cand.feasible) chosen = cand; return; }
      if (cand.feasible ? sign * cand.value < sign * chosen.value : cand.total < chosen.total) chosen = cand;
    });
    x = chosen.x.slice();
    var trace = chosen.trace;
    var best = chosen.best;
    if (multistart) {
      diagnostics.push({ severity: "info", code: "optimize.multistart",
        message: "Nonconvex objective: " + starts.length + " start point(s) were compared and the best feasible one is reported." });
    }
    /* The SLP step stops a hair outside an active boundary (radius 100.000005
       for a 100-unit circle). One Newton projection puts the point back on the
       constraint; without it the certificate counts the optimum as violated. */
    /* The certificate counts a row as satisfied only at its own tolerance, so
       feasibility here uses the same test; a hair outside the circle is
       projected back instead of being reported as an optimum. */
    function feasibleAt(a) { return a.constraints.every(function (c) { return c.ok; }); }
    var finalAt = at(x);
    /* A point can satisfy a row at the row's relative tolerance (1e-6 of rhs)
       and still sit 1.5e-4 outside an absolute boundary; the stationarity test
       then sees a descent direction and the optimum is labelled suboptimal.
       Project onto the active rows before judging stationarity. */
    if (!feasibleAt(finalAt) || maxViolationOf(finalAt) > 1e-9) {
      var repaired = repairConstraints(bank, x.slice(), names, bounds);
      var repAt = at(repaired);
      var before = finalAt.constraints.reduce(function (m, c) { return Math.max(m, c.violation || 0); }, 0);
      var after = repAt.constraints.reduce(function (m, c) { return Math.max(m, c.violation || 0); }, 0);
      if (after < before || feasibleAt(repAt)) { x = repaired; finalAt = repAt; }
    }
    var gFin = gradientOf(function (xv) { return sign * at(xv).value; }, x);
    var active = finalAt.constraints.filter(function (c) {
      return !c.ok || Math.abs((c.lhs || 0) - (c.rhs || 0)) <= 1e-6 * (1 + Math.abs(c.rhs || 0));
    });
    var norms = [];
    active.forEach(function (c) {
      var l = expr(c.lhs == null ? "" : String(c.lhs)), r = expr(c.rhs == null ? "" : String(c.rhs));
      var bankRow = null;
      (bank.constraints || []).forEach(function (row) { if (row.id === c.id) bankRow = row; });
      if (!bankRow) return;
      var lx = expr(bankRow.lhs), rx = expr(bankRow.rhs);
      if (!lx.ok || !rx.ok) return;
      var gg = gradientOf(function (xv) { var sc = objectiveScope(problem, xv, names); return evaluate(lx, sc) - evaluate(rx, sc); }, x);
      if (gg) norms.push(gg);
    });
    function projectOut(g, list) {
      var v = g.slice();
      list.forEach(function (n) {
        var nn = dot(n, n);
        if (!(nn > 1e-12)) return;
        var k = dot(v, n) / nn;
        for (var i = 0; i < v.length; i++) v[i] -= k * n[i];
      });
      return v;
    }
    var atBound = x.some(function (v, i) { return Math.abs(v - bounds[i].lo) <= 1e-6 || Math.abs(v - bounds[i].hi) <= 1e-6; });
    var proj = 0;
    if (gFin) {
      for (var pj = 0; pj < names.length; pj++) {
        var comp = gFin[pj];
        if ((x[pj] <= bounds[pj].lo + 1e-9 && comp > 0) || (x[pj] >= bounds[pj].hi - 1e-9 && comp < 0)) comp = 0;
        proj += comp * comp;
      }
    }
    var interiorNorm = Math.sqrt(proj);
    var tangentialNorm = gFin ? norm2(projectOut(gFin, norms)) : NaN;
    /* KKT: an interior point with a large projected gradient is not an optimum,
       and a point on a boundary is only stationary when the objective gradient
       has no tangential component left. Both used to be "whatever the step
       size did". */
    /* The old test compared the raw gradient with 1e-3 in the interior and the
       tangential part with 1e-2 on a boundary, and it ignored how bounds couple
       with an active row: at (140, 0, 0) with P - Export = 140 and Export, Q at
       their lower bounds the only feasible directions are (t, t, 0), t >= 0, so
       the point is stationary, yet the test reported a projected gradient of 32
       and called a true optimum `suboptimal`. The stationarity test is now the
       LP that asks for the best feasible descent direction of the linearised
       problem: a positive gain means the point is not stationary. */
    var stationarity = null;
    if (gFin && U.SynthOptimize && U.SynthOptimize.linprog) {
      var nk = names.length, rowsK = [], rhsK = [], ones = [];
      for (var q1 = 0; q1 < nk; q1++) ones.push(1);
      for (var kj = 0; kj < nk; kj++) {
        var rowA = new Array(nk).fill(0); rowA[kj] = 1; rowsK.push(rowA); rhsK.push(2);
        if (x[kj] <= bounds[kj].lo + 1e-9) { var rowL = new Array(nk).fill(0); rowL[kj] = -1; rowsK.push(rowL); rhsK.push(-1); }
        if (x[kj] >= bounds[kj].hi - 1e-9) { var rowU = new Array(nk).fill(0); rowU[kj] = 1; rowsK.push(rowU); rhsK.push(1); }
      }
      norms.forEach(function (nn) {
        rowsK.push(nn.slice()); rhsK.push(dot(nn, ones));
        rowsK.push(nn.map(function (v) { return -v; })); rhsK.push(-dot(nn, ones));
      });
      var lpK = U.SynthOptimize.linprog({ c: gFin.map(function (v) { return -v; }), A: rowsK, b: rhsK, maxIterations: 2000 });
      if (lpK && lpK.ok && lpK.status === "optimal" && lpK.x) {
        var dK = lpK.x.map(function (v) { return v - 1; });
        stationarity = { gain: -dot(gFin, dK), direction: dK };
      }
    }
    var kktOk = !gFin ? false
      : stationarity ? stationarity.gain <= 1e-6 * (1 + Math.abs(finalAt.value || 0))
      : (active.length || atBound ? tangentialNorm <= 1e-2 : interiorNorm <= 1e-3);
    var kkt = { checked: !!gFin, ok: kktOk, projectedGradient: interiorNorm, tangentialGradient: tangentialNorm,
      activeConstraints: active.length, atBound: atBound,
      bestDescent: stationarity ? stationarity.gain : null, method: stationarity ? "lp-descent" : "projected-gradient" };
    var feasible = feasibleAt(finalAt);
    var status = !isNum(finalAt.value) ? "numerical" : (feasible ? (kktOk ? "optimal-found" : "suboptimal") : "infeasible");
    if (status === "suboptimal") diagnostics.push({ severity: "warn", code: "optimize.suboptimal",
      message: "The point is feasible but not stationary: projected gradient " + fmtNum(interiorNorm) +
        ", tangential gradient " + fmtNum(tangentialNorm) + " with " + active.length + " active constraint(s). Treat the value as an estimate, not as the optimum." });
    return {
      schema: SOLUTION_SCHEMA, mode: "optimize", ok: isNum(finalAt.value) && feasible,
      status: status,
      method: "slp-trust-region", objective: finalAt.value, sense: problem.objectiveSense,
      values: finalAt.scope, decisions: x, names: names, constraints: finalAt.constraints,
      kkt: kkt, iterations: trace.length, trace: trace, best: best,
      diagnostics: diagnostics.concat(feasible ? [] : [{ severity: "warn", code: "constraints", message: "No point satisfying every constraint was found; the returned point is the best penalised candidate." }])
    };
  }

  /* ------------------------------------------------------------- simulate */
  /* `Simulate` accepts index-0 DAEs: derivative lines plus plain
     `alias = expr` lines. The aliases are ordered by dependency and
     substituted into the derivative right-hand sides before compilation, so
     the integrator never meets a symbol it cannot evaluate. A cycle is refused
     with ALGEBRAIC-LOOP instead of being integrated as an undefined value —
     that path used to hang the page. */
  function cloneAst(node) {
    if (Array.isArray(node)) return node.map(cloneAst);
    if (!node || typeof node !== "object") return node;
    var out = {};
    Object.keys(node).forEach(function (k) { out[k] = cloneAst(node[k]); });
    return out;
  }
  function substituteAst(node, table) {
    if (Array.isArray(node)) return node.map(function (n) { return substituteAst(n, table); });
    if (!node || typeof node !== "object") return node;
    if (node.t === "var" && Object.prototype.hasOwnProperty.call(table, node.name)) return cloneAst(table[node.name]);
    var out = {};
    Object.keys(node).forEach(function (k) { out[k] = substituteAst(node[k], table); });
    return out;
  }
  function aliasPlan(problem, states) {
    var src = {}, ast = {}, bad = [];
    (problem.assignments || []).forEach(function (a) {
      if (states.indexOf(a.name) >= 0) return;
      if (Object.prototype.hasOwnProperty.call(problem.params || {}, a.name)) return;
      if (Object.prototype.hasOwnProperty.call(src, a.name)) return;
      src[a.name] = a.rhs;
    });
    Object.keys(src).forEach(function (name) {
      var c = global.Expr.tryCompile ? global.Expr.tryCompile(src[name]) : null;
      if (!c || !c.ok) { bad.push({ name: name, message: (c && c.error) || "cannot parse the alias" }); return; }
      ast[name] = c.ast;
    });
    var names = Object.keys(ast), deps = {}, state = Object.create(null), order = [];
    names.forEach(function (name) {
      deps[name] = global.Expr.varsOf(ast[name]).filter(function (v) {
        return v !== name && Object.prototype.hasOwnProperty.call(ast, v);
      });
    });
    function visit(name, stack) {
      if (state[name] === "done") return null;
      if (state[name] === "open") return stack.concat(name);
      state[name] = "open";
      for (var i = 0; i < deps[name].length; i++) {
        var cyc = visit(deps[name][i], stack.concat(name));
        if (cyc) return cyc;
      }
      state[name] = "done";
      order.push(name);
      return null;
    }
    for (var i = 0; i < names.length; i++) {
      var cyc = visit(names[i], []);
      if (cyc) return { ok: false, cycle: cyc, bad: bad };
    }
    var table = {};
    order.forEach(function (name) { table[name] = substituteAst(ast[name], table); });
    return { ok: true, table: table, names: order, bad: bad };
  }

  function simulate(problem, opts) {
    opts = opts || {};
    var ode = problem.ode || {}, states = Object.keys(ode.derivatives || {});
    if (!states.length) return { schema: SOLUTION_SCHEMA, mode: "simulate", ok: false, status: "no-ode", diagnostics: [{ severity: "error", code: "ode.empty", message: "No derivative lines were found." }] };
    if (!U.SynthODE) return { schema: SOLUTION_SCHEMA, mode: "simulate", ok: false, status: "unavailable", diagnostics: [{ severity: "error", code: "ode.module", message: "ODE kernel is not loaded." }] };
    var compiled = {}, diagnostics = [];
    var plan = aliasPlan(problem, states);
    if (!plan.ok) {
      return { schema: SOLUTION_SCHEMA, mode: "simulate", ok: false, status: "algebraic-loop",
        diagnostics: [{ severity: "error", code: "ALGEBRAIC-LOOP",
          message: "Algebraic aliases form a cycle: " + plan.cycle.join(" → ") + ". Give one of them a derivative or break the loop." }] };
    }
    plan.bad.forEach(function (b) {
      diagnostics.push({ severity: "error", code: "ALGEBRAIC-ALIAS", message: b.name + ": " + b.message });
    });
    states.forEach(function (s) {
      var c = expr(ode.derivatives[s]);
      if (!c.ok) { diagnostics.push({ severity: "error", code: "ode.expr", message: s + ": " + c.error }); compiled[s] = c; return; }
      var ast = substituteAst(c.ast, plan.table);
      compiled[s] = { ok: true, ast: ast, fn: function (scope) { return global.Expr.evaluate(ast, scope); } };
    });
    if (diagnostics.some(function (d) { return d.severity === "error"; })) return { schema: SOLUTION_SCHEMA, mode: "simulate", ok: false, status: "invalid", diagnostics: diagnostics };
    var time = ode.time || { t0: 0, t1: 10 };
    var y0 = states.map(function (s) { return isNum(ode.initial[s]) ? ode.initial[s] : 0; });
    var params = symbolScope(problem.bank);
    function f(t, y) {
      var scope = Object.assign({}, params); scope.t = t;
      states.forEach(function (s, i) { scope[s] = y[i]; });
      return states.map(function (s) { return evaluate(compiled[s], scope); });
    }
    var budgetMs = isNum(opts.budgetMs) ? opts.budgetMs : 2000;
    var clock = typeof opts.now === "function" ? opts.now : (typeof performance !== "undefined" && performance && typeof performance.now === "function" ? function () { return performance.now(); } : function () { return Date.now(); });
    var out = U.SynthODE.integrate({ f: f, y0: y0, t0: time.t0, t1: time.t1, dt: ode.dt || opts.dt || 0.05, method: opts.method === "rk4" ? "rk4" : "dopri5", tolerance: opts.tolerance || 1e-6, maxSteps: opts.maxSteps || 50000, budgetMs: budgetMs, now: clock });
    /* The kernel answers with arrays on success and, on a singularity, with the
       accepted history plus tStop. A scalar here used to reach the chart as
       `result.times.map` and crash the render. */
    var times = Array.isArray(out.t) ? out.t : [];
    var rows = Array.isArray(out.y) && Array.isArray(out.y[0]) ? out.y : [];
    var series = {}; states.forEach(function (s, i) { series[s] = rows.map(function (row) { return row[i]; }); });
    var derivatives = rows.map(function (row, k) {
      var scope = Object.assign({}, params); scope.t = times[k]; states.forEach(function (s, i) { scope[s] = row[i]; });
      var d = {}; states.forEach(function (s) { d[s] = evaluate(compiled[s], scope); }); return d;
    });
    if (out.blowUp) diagnostics.push({ severity: "error", code: "ode.blow-up",
      message: "state left the finite range at t = " + fmtNum(out.tStop, 4) + "; the trajectory stops after " + rows.length + " accepted step(s)." });
    if (out.timedOut) diagnostics.push({ severity: "error", code: "ode.timeout",
      message: "integration stopped at the " + fmtNum(budgetMs, 0) + " ms budget after " + rows.length + " accepted step(s) and " + (out.attempts || 0) + " attempt(s); the trajectory is truncated." });
    var status = out.blowUp ? "blow-up" : out.timedOut ? "timeout" : (out.ok ? "integrated" : "step-limit");
    return { schema: SOLUTION_SCHEMA, mode: "simulate", ok: !!out.ok, status: status, blowUp: !!out.blowUp, blowUpAt: out.tStop,
      timedOut: !!out.timedOut, budgetMs: budgetMs, attempts: out.attempts || 0, aliases: plan.names,
      method: out.method, times: times, series: series, derivatives: derivatives, states: states,
      steps: out.steps, rejected: out.rejected || 0, diagnostics: diagnostics };
  }

  /* ------------------------------------------------------------- estimate */
  /* The argument and the response are whatever the model calls them: `t`/`f`
     in `f = 50 + A*exp(-sigma*t)*cos(w*t)`, `x`/`y` in the classic form. The
     dependent name is the left-hand side of the model line, the independent
     one is the remaining series that actually appears in the right-hand side. */
  function estimateSeries(problem, series, model) {
    var data = problem.data || {};
    if (data.x && data.y && data.x.length && data.y.length) return { ok: true, independent: "x", dependent: "y" };
    if (series.length < 2) return { ok: false, reason: "only " + series.length + " series" };
    var lhs = problem.modelLhs, vars = model && model.ast ? global.Expr.varsOf(model.ast) : [];
    var dependent = null, independent = null;
    if (lhs && series.indexOf(lhs) >= 0) dependent = lhs;
    else {
      var lhsCandidates = series.filter(function (n) { return vars.indexOf(n) < 0; });
      dependent = lhsCandidates.length === 1 ? lhsCandidates[0] : null;
    }
    if (!dependent) return { ok: false, reason: "cannot tell which series is the response" };
    var rest = series.filter(function (n) { return n !== dependent; });
    var used = rest.filter(function (n) { return vars.indexOf(n) >= 0; });
    independent = used.length ? used[0] : rest[0];
    return { ok: true, independent: independent, dependent: dependent };
  }

  function estimate(problem, opts) {
    opts = opts || {};
    var data = problem.data || {};
    var model = expr(problem.model);
    if (!model.ok) return { schema: SOLUTION_SCHEMA, mode: "estimate", ok: false, status: "model", diagnostics: [{ severity: "error", code: "estimate.model", message: model.error }] };
    var pick = estimateSeries(problem, seriesNames(data), model);
    if (!pick.ok) return { schema: SOLUTION_SCHEMA, mode: "estimate", ok: false, status: "data", diagnostics: [{ severity: "error", code: "estimate.data", message: "Estimate needs two data series (" + (seriesNames(data).join(", ") || "none") + "): " + pick.reason + ". Name the response as the model's left-hand side and the argument as the series used on its right-hand side." }] };
    var indep = pick.independent, dep = pick.dependent;
    var x = data[indep] || [], y = data[dep] || [];
    var params = Object.keys(problem.params || {});
    if (!x.length || x.length !== y.length) return { schema: SOLUTION_SCHEMA, mode: "estimate", ok: false, status: "data", diagnostics: [{ severity: "error", code: "estimate.data", message: indep + " has " + x.length + " point(s) and " + dep + " has " + y.length + "; both series must be the same non-zero length." }] };
    if (!params.length) {
      var vars = global.Expr.varsOf(model.ast);
      params = vars.filter(function (v) { return v !== indep && v !== dep && !global.Expr.CONSTS[v]; });
    }
    if (!params.length) return { schema: SOLUTION_SCHEMA, mode: "estimate", ok: false, status: "parameters", diagnostics: [{ severity: "error", code: "estimate.parameters", message: "No free parameters were found." }] };
    var p = params.map(function (q) { return isNum(problem.params[q] && problem.params[q].value) ? problem.params[q].value : 1; });
    var bounds = params.map(function (q) { var z = problem.params[q] || {}; return { lo: isNum(z.min) ? z.min : -Infinity, hi: isNum(z.max) ? z.max : Infinity }; });
    function residual(pv) {
      var scope = symbolScope(problem.bank); params.forEach(function (k, i) { scope[k] = pv[i]; });
      var r = [];
      for (var i = 0; i < x.length; i++) { scope[indep] = x[i]; r.push(evaluate(model, scope) - y[i]); }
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
    var fit = x.map(function (xv) { var sc = symbolScope(problem.bank); params.forEach(function (k, j) { sc[k] = p[j]; }); sc[indep] = xv; return evaluate(model, sc); });
    return {
      schema: SOLUTION_SCHEMA, mode: "estimate", ok: isNum(sseVal) && isFinite(sseVal), status: "fitted",
      method: "levenberg-marquardt", params: p, names: params, se: se,
      ci95: se.map(function (s) { return isNum(s) ? 1.96 * s : NaN; }),
      residuals: finalR, fit: fit, x: x, y: y, independent: indep, dependent: dep,
      sse: sseVal, rmse: Math.sqrt(sseVal / x.length),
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
    if (!sym || !isNum(sym.min) || !isNum(sym.max) || sym.max <= sym.min) {
      var ranged = Object.keys(bank.symbols).filter(function (k) {
        var s2 = bank.symbols[k]; return isNum(s2.min) && isNum(s2.max) && s2.max > s2.min;
      });
      return { schema: SOLUTION_SCHEMA, mode: "explore", ok: false, status: "no-range",
        diagnostics: [{ severity: "error", code: "explore.range",
          message: "Variable '" + varName + "' has no finite range. Declare it as `" + varName + " in [min, max]`" +
            (ranged.length ? ", or sweep one of: " + ranged.join(", ") + "." : ".") }] };
    }
    /* `@sweep k in [1, 10] steps=10` is part of the model text and outranks
       the Samples field, which only fills the gap when the text is silent. */
    var samples = Math.max(3, Math.min(80, problem.sweepSteps || opts.samples || 24)), output = opts.output || problem.output;
    var outputs = Object.keys(bank.symbols).filter(function (k) { return bank.symbols[k].role === "output"; });
    if (!output) output = outputs[0] || null;
    /* Parameter continuation: the PV curve has two branches that meet at a
       saddle-node, and an independent multistart at every sample jumped between
       them (V = 0.87, 0.35, 0.78, 0.45 at neighbouring loads). The previous
       solution is the warm start, and among several roots the closest one wins. */
    function nearestRoot(roots, prev, keys) {
      var best = null, bestD = Infinity;
      (roots || []).forEach(function (r) {
        if (!r || !r.ok || !r.values) return;
        var d = 0, n = 0;
        keys.forEach(function (k) {
          if (isNum(prev[k]) && isNum(r.values[k])) { d += Math.pow(r.values[k] - prev[k], 2); n++; }
        });
        if (!n) return;
        d = Math.sqrt(d);
        if (d < bestD) { bestD = d; best = r; }
      });
      return best;
    }
    var series = [], previous = null;
    for (var i = 0; i < samples; i++) {
      var v = sym.min + (sym.max - sym.min) * i / (samples - 1), copy = clone(bank);
      /* Pin the sample by collapsing the range: a live range would make the
         swept symbol an unknown again and the sample would not be fixed. */
      copy.symbols[varName].value = v; copy.symbols[varName].min = v; copy.symbols[varName].max = v; copy.symbols[varName].given = true;
      if (previous) {
        Object.keys(previous).forEach(function (k) {
          var sym2 = copy.symbols[k];
          if (!sym2 || k === varName || !isNum(previous[k])) return;
          if (["output","parameter","constant"].includes(sym2.role)) return;
          sym2.value = previous[k];
        });
      }
      var s = solve({ bank: copy, params: problem.params, data: problem.data, objective: problem.objective, objectiveSense: problem.objectiveSense, ode: problem.ode, mode: "solve" }, opts);
      var out = output ? s.values[output] : null, chosen = s.values;
      if (isNum(out) && previous && Array.isArray(s.roots) && s.roots.length > 1) {
        var near = nearestRoot(s.roots, previous, s.unknowns || []);
        if (near) {
          var picked = Object.assign({}, s.values, near.values);
          try { evalExplicit(U.SynthesisBank.analyze(copy), picked); } catch (e) {}
          if (isNum(picked[output])) { out = picked[output]; chosen = picked; }
        }
      }
      /* The next warm start must be the branch that was drawn, not whichever
         root the multistart happened to rank first. */
      if (isNum(out) && s.ok) previous = Object.assign({}, chosen);
      /* A sample that did not converge has no value: keeping the last
         Newton iterate drew a plausible curve past a saddle-node bifurcation
         where no real root exists. `null` is the honest point — the chart
         breaks the line there (spanGaps: false). */
      var okSample = !!s.ok && isNum(out);
      series.push({ x: v, y: okSample ? out : null, ok: okSample, status: s.status, residual: s.residual });
    }
    var valid = series.filter(function (p) { return p.ok; }).length;
    var coverage = series.length ? valid / series.length : 0;
    /* "swept" with zero valid samples is a lie the certificate then has to
       contradict. The status says what happened, and the diagnostic says why. */
    var status = valid === series.length ? "swept" : valid ? "swept-partial" : "swept-none";
    var diagnostics = [];
    if (!valid) diagnostics.push({ severity: "error", code: "explore.samples",
      message: "0 of " + series.length + " samples solved (first status: " + ((series[0] && series[0].status) || "—") + "). Check the model text for the swept variable." });
    else if (valid < series.length) diagnostics.push({ severity: "warn", code: "explore.coverage",
      message: "PARTIAL-COVERAGE: " + valid + " of " + series.length + " samples solved. The curve breaks where no real root exists (bifurcation or infeasible region); the missing samples carry no value." });
    return {
      schema: SOLUTION_SCHEMA, mode: "explore", ok: valid > 0, status: status,
      variable: varName, output: output, series: series,
      validSamples: valid, totalSamples: series.length, coverage: coverage,
      diagnostics: diagnostics
    };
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
  /* Statuses that mean "no point was produced". `no-range` in Explore and an
     engine `unsupported` both reached the certificate with zero checks. */
  var NON_RUN_STATUS = { "no-range": 1, "not-run": 1, "unsupported": 1, "invalid": 1, "engine-error": 1, "error": 1, "invalid-integer": 1 };
  function objectiveFromSource(problem, values) {
    if (!problem || !problem.objective) return NaN;
    var compiled = expr(problem.objective);
    if (!compiled || !compiled.ok) return NaN;
    var scope = symbolScope(problem.bank || { symbols: {} });
    Object.keys(values || {}).forEach(function (k) { if (isNum(values[k])) scope[k] = values[k]; });
    try { evalExplicit(U.SynthesisBank.analyze(problem.bank), scope); } catch (e) { return NaN; }
    return evaluate(compiled, scope);
  }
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
    } else if (["solve","analyze"].includes(result.mode)) {
      check("equation-residuals", isNum(base.residual) ? base.residual <= 1e-6 : false, "reported residual " + fmtNum(base.residual));
    }
    var cons = base.constraints || result.constraints || [];
    var violated = cons.filter(function (c) { return !c.ok; });
    check("constraints", violated.length === 0, (cons.length - violated.length) + "/" + cons.length + " satisfied");
    /* A run that never produced a point must not pass: `no-range` used to come
       back with an empty check list, and an empty list is `verified`. */
    if (NON_RUN_STATUS[String(result.status || "")]) {
      check("run-completed", false, "the run ended with status '" + result.status + "'");
    }
    if (result.mode === "optimize") {
      check("objective", isNum(result.objective), "objective " + fmtNum(result.objective));
      /* The engine's objective is its own arithmetic on its own model. A
         quadratic classifier that silently dropped a cos() term reported 60
         for a point whose source expression is 2; recomputing the AST here is
         the only check that catches that. */
      var directObjective = objectiveFromSource(problem, values);
      if (isNum(directObjective) && isNum(result.objective)) {
        var objDiff = Math.abs(directObjective - result.objective);
        check("objective-source", objDiff <= 1e-6 * (1 + Math.abs(directObjective)),
          "source AST " + fmtNum(directObjective) + " vs reported " + fmtNum(result.objective));
      }
      if (result.mip && isNum(result.mip.gap)) check("mip-gap", result.mip.gap <= 1e-6, "gap " + fmtNum(result.mip.gap), "warn");
      /* A declared integer that comes back as 1.4 is not a rounding detail:
         the whole branch-and-bound contract is that the point is integral. */
      var declared = (result.integrality && result.integrality.declared) || (result.mip && result.mip.declared) || [];
      if (!declared.length && problem && problem.bank && problem.bank.symbols) {
        declared = Object.keys(problem.bank.symbols).filter(function (k) {
          var sym = problem.bank.symbols[k];
          return (sym.kind === "integer" || sym.kind === "binary" || sym.integer === true || sym.binary === true) && Object.prototype.hasOwnProperty.call(values, k);
        });
      }
      if (declared.length) {
        /* One tolerance, shared with the adapter. The certificate used 1e-5
           while the adapter flagged anything above 1e-6, so a point with seven
           5e-6 deviations was reported as INTEGRAL by the certificate and as
           7 violations by the engine — and the certificate said VERIFIED. */
        var intTol = (result.integrality && isNum(result.integrality.tolerance)) ? result.integrality.tolerance : 1e-6;
        var reportedViolations = (result.mip && isNum(result.mip.integerViolations)) ? result.mip.integerViolations : 0;
        var worst = 0, worstName = null, checked = 0;
        declared.forEach(function (k) {
          if (!Object.prototype.hasOwnProperty.call(values, k) || !isNum(values[k])) return;
          checked++;
          var dev = Math.abs(values[k] - Math.round(values[k]));
          if (dev > worst) { worst = dev; worstName = k; }
        });
        check("integer-integrality", checked === declared.length && worst <= intTol && reportedViolations === 0,
          (declared.length - checked) + " missing, max |x-round(x)| = " + worst.toExponential(2) +
          (worstName ? " at " + worstName : "") + ", engine reported " + reportedViolations + " violation(s), tolerance " + intTol.toExponential(0));
      }
      if (result.kkt && result.kkt.checked) {
        check("kkt-stationarity", result.kkt.ok,
          "projected gradient " + fmtNum(result.kkt.projectedGradient) + ", active constraints " + (result.kkt.activeConstraints || 0),
          result.status === "suboptimal" ? "warn" : "error");
      }
    }
    if (result.mode === "simulate") {
      var seriesOk = (result.states || []).every(function (s) {
        return (result.series && result.series[s] || []).every(isNum);
      });
      if (result.blowUp) check("finite-state", false, "non-finite state at t = " + fmtNum(result.blowUpAt, 4));
      if (result.status === "timeout") check("time-budget", false,
        "integration hit the " + fmtNum(result.budgetMs, 0) + " ms budget after " + (result.steps || 0) + " accepted step(s)");
      if (result.status === "algebraic-loop") check("algebraic-closure", false,
        "algebraic aliases form a cycle: " + ((result.diagnostics && result.diagnostics[0] && result.diagnostics[0].message) || ""));
      check("trajectories", seriesOk, (result.steps || 0) + " accepted steps");
    }
    if (result.mode === "estimate") check("fit-quality", isNum(result.r2) && result.r2 >= 0, "R² " + fmtNum(result.r2, 4));
    if (result.mode === "explore") {
      var sweep = result.series || [], valid = sweep.filter(function (p) { return p.ok; }).length;
      var partial = valid > 0 && valid < sweep.length;
      check("sweep-coverage", valid === sweep.length,
        valid + " of " + sweep.length + " sample(s) valid" + (partial ? " — PARTIAL-COVERAGE (bifurcation / infeasible region detected)" : ""),
        partial ? "warn" : "error");
    }
    var roots = base.roots || result.roots || [];
    if (["solve","analyze"].includes(result.mode)) {
      check("uniqueness", roots.length <= 1, roots.length + " distinct root(s)", roots.length > 1 ? "warn" : "error");
      if (result.mode === "analyze" && result.metrics) {
        check("identifiability", result.metrics.identifiable !== false, "rank " + result.metrics.rank + " / " + result.metrics.variables, "warn");
      }
    }
    var ok = checks.every(function (c) { return c.ok || c.severity === "warn"; });
    var verdict = ok ? (warnings.length ? "verified-with-warnings" : "verified") : "rejected";
    var entities = (problem && problem.entities || []).slice(0, 40);
    var digestInput = JSON.stringify({ mode: result.mode, status: result.status, values: values,
      objective: result.objective, residual: base.residual, constraints: cons.length,
      entities: entities.map(function (e) { return e.name + ":" + e["class"]; }) });
    return {
      schema: "u3ve.solver.certificate/1.0", verdict: verdict, ok: ok,
      mode: result.mode, status: result.status, method: result.method || "", engine: result.engine || null,
      checks: checks, warnings: warnings,
      maxEquationResidual: eq.length ? maxEq : (isNum(base.residual) ? base.residual : null),
      constraints: { total: cons.length, satisfied: cons.length - violated.length, violated: violated.length },
      roots: { count: roots.length, unique: roots.length <= 1 },
      entities: entities.map(function (e) { return { name: e.name, "class": e["class"], reason: e.reason || "" }; }),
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
    return { schema: "u3ve.solver.verification/1.0", ok: cert.verdict !== "rejected", verdict: cert.verdict, certificate: cert };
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

  /* A point with a fractional declared integer is inadmissible, whatever the
     engine called it. The adapter already downgrades its own status; this is
     the same rule for every producer — a built-in fallback, an imported
     result, or an engine that ignored integrality — so the header, the verdict
     block and the certificate can never disagree. */
  function enforceIntegrality(problem, result) {
    if (!result || typeof result !== "object" || result.mode !== "optimize") return result;
    var bank = problem && problem.bank || {}, symbols = bank.symbols || {}, values = result.values || {};
    var declared = Object.keys(symbols).filter(function (k) {
      var sym = symbols[k] || {};
      return (sym.kind === "integer" || sym.kind === "binary" || sym.integer === true || sym.binary === true) &&
        Object.prototype.hasOwnProperty.call(values, k) && isNum(values[k]);
    });
    if (!declared.length) return result;
    var tol = (result.integrality && isNum(result.integrality.tolerance)) ? result.integrality.tolerance : 1e-6;
    var count = 0, worst = 0, worstName = null;
    declared.forEach(function (k) {
      var dev = Math.abs(values[k] - Math.round(values[k]));
      if (dev > tol) count++;
      if (dev > worst) { worst = dev; worstName = k; }
    });
    if (!count) return result;
    result.status = "invalid-integer";
    result.ok = false;
    result.integrality = Object.assign({}, result.integrality || {}, {
      declared: declared, violations: count, ok: false, maxDeviation: worst, tolerance: tol
    });
    if (result.mip) result.mip.integerViolations = count;
    result.diagnostics = (result.diagnostics || []).concat([{
      severity: "error", code: "engine.integer",
      message: count + " of " + declared.length + " declared integer column(s) are fractional (max |x-round(x)| = " +
        worst.toExponential(2) + (worstName ? " at " + worstName : "") + "); the point is not admissible."
    }]);
    return result;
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
      result.engine = { id: "builtin", version: runtimeVersion(), adapterVersion: "1.1.0", wasmSha256: "" };
    }
    if (result && typeof result === "object") {
      enforceIntegrality(problem, result);
      result.certificate = certificate(problem, result);
    }
    return result;
  }

  function runAsync(problem, opts) {
    opts = opts || {};
    var requested = opts.engine && opts.engine !== "builtin";
    if (requested && problem.mode === "optimize" && U.SolverEngines) {
      return U.SolverEngines.solve(problem, opts).then(function (result) {
        if (result && (["unsupported","unavailable"].includes(result.status)) && opts.enginePolicy !== "require") {
          var fallback = run(problem, Object.assign({}, opts, { engine: "builtin" }));
          fallback.engine = Object.assign({}, fallback.engine || {}, { fallbackFrom: (result.engine && result.engine.id) || "highs" });
          fallback.diagnostics = (fallback.diagnostics || []).concat([{ severity: "warn", code: "engine.fallback", message: "HiGHS returned " + result.status + "; the built-in solver was used instead." }]);
          return fallback;
        }
        if (result && typeof result === "object") {
          enforceIntegrality(problem, result);
          result.certificate = certificate(problem, result);
        }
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

  /* v32.5 §2.1: the values a solution carries, for a return to Workbench.
     Solve/optimize/analyze already hold values/solutions; simulate holds the
     final row of the state series, so the algebraic outputs are derived here
     from the bank (explicit order) at that last point. */
  function valuesOf(problem, result) {
    if (!result) return {};
    if (result.values && Object.keys(result.values).length) return Object.assign({}, result.values);
    if (result.solution && result.solution.values) return Object.assign({}, result.solution.values);
    if (result.mode === "simulate" && result.states && result.series) {
      var scope = symbolScope(problem.bank);
      var states = result.states;
      states.forEach(function (st) {
        var arr = result.series[st];
        if (arr && arr.length) scope[st] = arr[arr.length - 1];
      });
      if (result.times && result.times.length) scope.t = result.times[result.times.length - 1];
      try {
        var analysis = U.SynthesisBank.analyze(problem.bank);
        evalExplicit(analysis, scope);
      } catch (e) { /* derived values stay partial rather than invented */ }
      return scope;
    }
    return {};
  }

  U.SolverCore = {
    PROBLEM_SCHEMA: PROBLEM_SCHEMA, SOLUTION_SCHEMA: SOLUTION_SCHEMA,
    parseProblem: parseProblem, run: run, runAsync: runAsync, solve: solve, optimize: optimize,
    simulate: simulate, estimate: estimate, analyze: analyze, explore: explore, landscape: landscape,
    certificate: certificate, verify: verify, compare: compare, enforceIntegrality: enforceIntegrality,
    constraintReport: constraintReport, valuesOf: valuesOf, version: "u3ve.solver/1.1"
  };
})(typeof window !== "undefined" ? window : globalThis);
