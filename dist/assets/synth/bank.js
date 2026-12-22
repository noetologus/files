/* U3VE equation bank.
   A bank is a deterministic, declarative bundle of symbols, equations,
   constraints and datasets. It is not a program: every expression is parsed
   by Expr and every value is produced by the solver. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCHEMA = "u3ve.bank/1.2";
  var INDEP = { x: 1, y: 1, z: 1, t: 1, u: 1, v: 1, w: 1 };
  var MAX_LINES = 1200, MAX_EQUATIONS = 160, MAX_SYMBOLS = 240;
  var RESERVED = Object.create(null);
  RESERVED["__proto__"] = 1; RESERVED.prototype = 1; RESERVED.constructor = 1;
  var DEFAULT_DOMAIN = {
    x: [-5, 5], y: [-5, 5], z: [-2, 2], t: [0, 24],
    u: [0, Math.PI * 2], v: [0, Math.PI * 2], w: [-1, 1]
  };

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function num(v, fb) {
    if (typeof v === "number") return isFinite(v) ? v : fb;
    if (typeof v !== "string" || !v.trim()) return fb;
    var s = v.trim().replace(/\s/g, "").replace(/[−–—]/g, "-");
    if (s.indexOf(",") >= 0 && s.indexOf(".") < 0) s = s.replace(",", ".");
    var n = Number(s);
    return isFinite(n) ? n : fb;
  }
  function clean(s) {
    return String(s == null ? "" : s)
      .replace(/[−–—]/g, "-").replace(/[·×]/g, "*").replace(/÷/g, "/")
      .replace(/²/g, "^2").replace(/³/g, "^3").replace(/√/g, "sqrt")
      .replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/≠/g, "!=")
      .replace(/π/g, "pi").replace(/∈/g, "in").trim();
  }
  function slug(s, fb) {
    var out = String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return out || (fb || "bank");
  }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function uniq(list) { var seen = {}, out = []; list.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } }); return out; }
  function splitEquation(raw) {
    var s = clean(raw);
    var m = /^([^=<>!]+?)\s*=\s*([^=].*)$/.exec(s);
    return m ? { lhs: m[1].trim(), rhs: m[2].trim() } : null;
  }
  function isIdentifier(s) { return /^[A-Za-z_]\w*$/.test(String(s || "").trim()); }

  function symbol(name, raw) {
    raw = raw || {};
    var role = raw.role || raw.kind || "";
    var value = num(raw.value != null ? raw.value : raw.default, NaN);
    /* `given` survives the defaults applied below: normalize() fills min/max/value for every
       role, so `value != null` can never tell a measurement from a placeholder. Anything that
       decides "is this symbol still unknown?" must read this flag, not the value. */
    /* `given` must survive a second normalize: re-deriving it from `value` would promote
       a defaulted 0 into a measurement and silently close the system. An explicit false
       is evidence that the value came from the defaults, not from the user. */
    var given = raw.given === false ? false : isNum(value);
    var min = num(raw.min, NaN), max = num(raw.max, NaN);
    if (Array.isArray(raw.domain)) { min = num(raw.domain[0], min); max = num(raw.domain[1], max); }
    if (Array.isArray(raw.range)) { min = num(raw.range[0], min); max = num(raw.range[1], max); }
    return {
      id: String(name), name: String(name), label: raw.label || raw.title || String(name),
      role: role, value: value, given: given, min: min, max: max,
      step: num(raw.step, NaN), unit: raw.unit || raw.units || "",
      source: raw.source || "", node: raw.node || "", tags: Array.isArray(raw.tags) ? raw.tags.slice() : [],
      description: raw.description || "", domain: Array.isArray(raw.domain) ? [min, max] : null,
      /* `range:false` is the export contract for an intermediate: its finite
         min/max are placeholders for canonical JSON, not a sweep interval. */
      range: raw.range !== false,
      locator: raw.locator || null, basis: raw.basis || "", lawType: raw.lawType || ""
    };
  }

  function fromText(text, opts) {
    opts = opts || {};
    var symbols = Object.create(null), equations = [], constraints = [], diagnostics = [];
    var lines = String(text == null ? "" : text).replace(/^\uFEFF/, "").split(/\r?\n/);
    if (lines.length > MAX_LINES) {
      lines = lines.slice(0, MAX_LINES);
      diagnostics.push({ severity: "error", code: "bank.too-long", message: "Only the first " + MAX_LINES + " lines were read." });
    }
    lines.forEach(function (line, i) {
      var raw = line;
      line = clean(line.replace(/(^|\s)(#|\/\/).*$/, "").trim());
      if (!line) return;
      var range = /^([A-Za-z_]\w*)\s*(?:\[([^\]]*)\])?\s*(?:in|∈)\s*\[\s*([^,\]]+)\s*,\s*([^\]]+)\s*\]\s*$/i.exec(line);
      if (range) {
        var name = range[1], unit = range[2] || "";
        var a = num(range[3], NaN), b = num(range[4], NaN);
        if (!isNum(a) || !isNum(b) || a === b) {
          diagnostics.push({ severity: "error", code: "range.bad", message: "Range for '" + name + "' is not finite or has zero width.", line: i + 1 });
          return;
        }
        symbols[name] = symbol(name, { role: "independent", min: Math.min(a, b), max: Math.max(a, b), value: (a + b) / 2, unit: unit, source: "text" });
        return;
      }
      /* `<name> [unit] = <expr>` is the same declaration as `<name> [unit] in [...]`
         with a value instead of a range. Without this branch the unit stayed on
         the left side, `splitEquation` saw "P_pv [kW]" as the target, the target
         became empty and the symbol lost its unit. */
      var typed = /^([A-Za-z_]\w*)\s*\[([^\]]*)\]\s*=\s*(.+)$/.exec(line);
      if (typed) {
        var tname = typed[1], tunit = typed[2].trim(), trhs = clean(typed[3]);
        if (isNum(num(trhs, NaN))) {
          symbols[tname] = symbol(tname, { role: "constant", value: num(trhs, 0), unit: tunit, source: "text" });
          return;
        }
        if (!symbols[tname]) symbols[tname] = symbol(tname, { role: "output", unit: tunit, source: "text" });
        else if (!symbols[tname].unit) symbols[tname].unit = tunit;
        equations.push({
          id: "eq" + (equations.length + 1), lhs: tname, rhs: trhs, target: tname,
          kind: "assignment", unit: tunit, source: "text", line: i + 1
        });
        return;
      }
      var constraint = /^constraint\s+(.+?)\s*(<=|>=|!=|==|=|<|>)\s*(.+)$/i.exec(line);
      if (constraint) {
        /* `constraint x + y = 4` is the natural spelling of an equality row.
           Keep the canonical `==` internally so the LP and penalty paths agree. */
        var cop = constraint[2] === "=" ? "==" : constraint[2];
        constraints.push({ id: "c" + (constraints.length + 1), lhs: clean(constraint[1]), op: cop, rhs: clean(constraint[3]), source: "text", line: i + 1 });
        return;
      }
      var sides = splitEquation(line);
      if (!sides) {
        diagnostics.push({ severity: "warn", code: "line.ignored", message: "Line is not an equation or range: " + raw.trim(), line: i + 1 });
        return;
      }
      var lhs = sides.lhs, rhs = sides.rhs;
      if (!lhs || !rhs) {
        diagnostics.push({ severity: "error", code: "equation.empty", message: "Equation has an empty side.", line: i + 1 });
        return;
      }
      if (isIdentifier(lhs) && isNum(num(rhs, NaN))) {
        symbols[lhs] = symbol(lhs, { role: "constant", value: num(rhs, 0), source: "text" });
        return;
      }
      equations.push({
        id: "eq" + (equations.length + 1), lhs: lhs, rhs: rhs,
        target: isIdentifier(lhs) ? lhs : "", kind: isIdentifier(lhs) ? "assignment" : "implicit",
        source: "text", line: i + 1
      });
    });
    return normalize({
      schema: SCHEMA, id: opts.id || ("bank-" + Date.now().toString(36)),
      title: opts.title || "Parsed fragment bank", description: opts.description || "Deterministic bank parsed from text fragments.",
      symbols: symbols, equations: equations, constraints: constraints, diagnostics: diagnostics,
      axes: opts.axes || {}, options: opts.options || {}
    });
  }

  function normalize(input) {
    input = input || {};
    var out = {
      schema: SCHEMA, id: input.id || "bank-" + Date.now().toString(36),
      title: input.title || "Equation bank", description: input.description || "",
      symbols: Object.create(null), equations: [], constraints: [], datasets: [],
      /* ADR-016, additive: decision problems are a different kind of record and must survive a
         normalize — otherwise the second normalize every consumer performs erases the very rows that
         left bank.equations, and the bank looks thinner than the atlas it came from. */
      problems: Array.isArray(input.problems) ? input.problems.slice() : [],
      /* Handoff 2.2, additive: the participant class and the rule behind it.
         Dropping it here would hide the answer on the second normalize. */
      entities: Array.isArray(input.entities) ? input.entities.slice() : [],
      axes: Object.assign({}, input.axes || {}), options: Object.assign({ resolution: 42, maxIterations: 40, tolerance: 1e-8 }, input.options || {}),
      diagnostics: Array.isArray(input.diagnostics) ? input.diagnostics.slice() : [],
      provenance: input.provenance || null,
      /* meta carries measurement counts, coverage and the atlas scope; dropping it here would
         silently erase the audit trail on the second normalize every consumer performs. */
      meta: (input.meta && typeof input.meta === "object") ? input.meta : null
    };
    var rawSymbols = input.symbols || {}, rawRoles = Object.create(null);
    if (Array.isArray(rawSymbols)) {
      rawSymbols.forEach(function (s) { if (s && s.id) { out.symbols[s.id] = symbol(s.id, s); rawRoles[s.id] = s.role || s.kind || ""; } });
    } else {
      Object.keys(rawSymbols).forEach(function (k) { out.symbols[k] = symbol(k, rawSymbols[k] || {}); rawRoles[k] = (rawSymbols[k] && (rawSymbols[k].role || rawSymbols[k].kind)) || ""; });
    }
    (input.equations || []).slice(0, MAX_EQUATIONS).forEach(function (e, i) {
      var lhs = "", rhs = "", target = "", kind = "implicit", source = "";
      if (typeof e === "string") {
        var sides = splitEquation(e); if (!sides) return;
        lhs = sides.lhs; rhs = sides.rhs; source = "equation";
      } else {
        lhs = clean(e.lhs || e.left || ""); rhs = clean(e.rhs || e.right || e.expr || e.expression || "");
        target = e.target || ""; kind = e.kind || ""; source = e.source || "";
        if (!lhs && e.formula) { var s2 = splitEquation(e.formula); if (s2) { lhs = s2.lhs; rhs = s2.rhs; } }
      }
      if (!lhs || !rhs) return;
      if (!target && isIdentifier(lhs)) target = lhs;
      if (!kind) kind = target ? "assignment" : "implicit";
      out.equations.push({
        id: e.id || ("eq" + (i + 1)), lhs: lhs, rhs: rhs, target: target,
        kind: kind, source: source, unit: e.unit || "", tags: e.tags || [], line: e.line || null,
        /* the original notation survives normalization: a bank row must be traceable
           back to the formula the user pasted, not only to its canonical form */
        tex: typeof e.tex === "string" && e.tex.trim() ? e.tex.trim().slice(0, 500) : "",
        /* `problem` marks a row lifted out of a decision statement: it is a constraint of the system AND a
           constraint of an optimisation problem, and a consumer that counts one kind must be able to tell.
           Dropped on normalize, the raw bank and the panel would disagree about what the model asserts. */
        projection: typeof e.projection === "string" && e.projection ? e.projection : "",
        lawType: e.lawType || "", basis: e.basis || "", locator: e.locator || null,
        homogeneous: e.homogeneous === false ? false : true, dimension: e.dimension || ""
      });
    });
    (input.constraints || []).forEach(function (c, i) {
      if (typeof c === "string") {
        var m = /^(.+?)\s*(<=|>=|!=|==|=|<|>)\s*(.+)$/.exec(clean(c));
        if (m) out.constraints.push({ id: "c" + (i + 1), lhs: m[1], op: m[2] === "=" ? "==" : m[2], rhs: m[3], source: "constraint" });
      } else if (c && c.lhs && c.rhs) {
        var cop = c.op === "=" ? "==" : (c.op || ">=");
        var row = { id: c.id || ("c" + (i + 1)), lhs: clean(c.lhs), op: cop, rhs: clean(c.rhs), source: c.source || "" };
        ["kind", "subject", "wrt", "direction", "bound", "fragment", "span", "confidence", "unit", "lawType", "basis", "locator"].forEach(function (k) {
          if (c[k] !== undefined) row[k] = c[k];
        });
        out.constraints.push(row);
      }
    });
    (input.datasets || []).forEach(function (d, i) {
      if (!d) return;
      var row = { id: d.id || ("data" + (i + 1)), title: d.title || d.id || ("Dataset " + (i + 1)), x: d.x || [], series: d.series || [], source: d.source || "" };
      /* keep the join evidence: which symbol this row feeds and on which index. Without it
         the binder falls back to name guessing and the structural layer cannot tell a
         data-fed symbol from an open unknown. */
      if (d.symbol) row.symbol = String(d.symbol);
      if (d.base) row.base = String(d.base);
      if (d.index) row.index = String(d.index);
      if (d.unit) row.unit = String(d.unit);
      if (d.provenance) row.provenance = d.provenance;
      out.datasets.push(row);
    });

    // A variable on the left side of a non-target equation is an unknown of
    // the implicit system, not an independent axis. This is what makes
    // "x + y = a" and "x^2 + y^2 = r^2" solvable instead of silently fixed.
    var unknownNames = Object.create(null);
    out.equations.forEach(function (e) {
      if (e.target) return;
      var l = global.Expr ? global.Expr.tryCompile(e.lhs) : null;
      if (l && l.ok) global.Expr.varsOf(l.ast).forEach(function (v) { unknownNames[v] = 1; });
    });
    // Constants and symbols implied by equation targets and right-hand sides.
    out.equations.forEach(function (e) {
      if (e.target && !out.symbols[e.target]) out.symbols[e.target] = symbol(e.target, { role: "output" });
    });
    if ((input.equations || []).length > MAX_EQUATIONS) out.diagnostics.push({ severity: "error", code: "bank.too-many-equations", message: "Only the first " + MAX_EQUATIONS + " equations were read." });
    var vars = [];
    out.equations.forEach(function (e) {
      var t = global.Expr ? global.Expr.tryCompile(e.rhs) : null;
      if (t && t.ok) vars = vars.concat(global.Expr.varsOf(t.ast));
      var l = global.Expr ? global.Expr.tryCompile(e.lhs) : null;
      if (l && l.ok && !e.target) vars = vars.concat(global.Expr.varsOf(l.ast));
    });
    vars = uniq(vars);
    vars.forEach(function (v) {
      if (out.symbols[v] || (global.Expr && (global.Expr.CONSTS[v] || global.Expr.isKnownFunction(v)))) return;
      out.symbols[v] = symbol(v, { role: unknownNames[v] ? "unknown" : (INDEP[v] ? "independent" : "parameter") });
    });
    Object.keys(unknownNames).forEach(function (k) {
      if (out.symbols[k] && !rawRoles[k]) out.symbols[k].role = "unknown";
    });

    /* Axis-vs-target conflict: the stand would offer the symbol as a sweep axis while an
       equation already defines it. Reported, not silently re-roled — re-defining a role here
       would change projections the user may have chosen deliberately. */
    var axisConflict = Object.create(null);
    out.equations.forEach(function (e) {
      var sym = e.target && out.symbols[e.target];
      if (!sym || sym.given) return;
      if (sym.role === "independent") axisConflict[e.target] = (axisConflict[e.target] || []).concat(e.id);
    });
    Object.keys(axisConflict).sort().forEach(function (k) {
      out.diagnostics.push({ severity: "warn", code: "symbol.axis-defined",
        message: "'" + k + "' is a sweep axis and is also defined by " + axisConflict[k].join(", "),
        fix: "declare '" + k + "' as an output, or remove the equation that defines it" });
    });

    var symbolNames = Object.keys(out.symbols);
    if (symbolNames.length > MAX_SYMBOLS) {
      out.diagnostics.push({ severity: "error", code: "bank.too-many-symbols", message: "The bank has more than " + MAX_SYMBOLS + " symbols." });
      symbolNames.slice(MAX_SYMBOLS).forEach(function (k) { delete out.symbols[k]; });
      symbolNames = symbolNames.slice(0, MAX_SYMBOLS);
    }
    symbolNames.forEach(function (k) {
      if (RESERVED[k]) {
        delete out.symbols[k];
        out.diagnostics.push({ severity: "error", code: "symbol.reserved", message: "Symbol name '" + k + "' is reserved." });
        return;
      }
      var s = out.symbols[k];
      if (!s.role) {
        if (out.equations.some(function (e) { return e.target === k; })) s.role = "output";
        else if (INDEP[k]) s.role = "independent";
        else if (isNum(s.value)) s.role = "constant";
        else s.role = "parameter";
      }
      if (s.role === "constant") {
        if (!isNum(s.value)) s.value = 0;
        s.min = s.max = s.value;
      } else if (s.role === "independent") {
        var d = DEFAULT_DOMAIN[k] || [-5, 5];
        if (!isNum(s.min)) s.min = d[0];
        if (!isNum(s.max)) s.max = d[1];
        if (s.min > s.max) { var tmp = s.min; s.min = s.max; s.max = tmp; }
        if (!isNum(s.value)) s.value = (s.min + s.max) / 2;
        s.value = Math.max(s.min, Math.min(s.max, s.value));
      } else if (s.role === "parameter") {
        if (!isNum(s.min) && !isNum(s.max)) {
          var v = isNum(s.value) ? s.value : 1;
          s.min = Math.min(-2, v - Math.abs(v || 1));
          s.max = Math.max(2, v + Math.abs(v || 1));
        }
        if (!isNum(s.min)) s.min = -2;
        if (!isNum(s.max)) s.max = 2;
        if (s.min > s.max) { var t2 = s.min; s.min = s.max; s.max = t2; }
        if (!isNum(s.value)) s.value = (s.min + s.max) / 2;
        s.value = Math.max(s.min, Math.min(s.max, s.value));
      }
      if (s.range === false) {
        if (!isNum(s.value)) s.value = 0;
        s.min = s.max = s.value;
      }
      if (!isNum(s.step)) s.step = s.role === "independent" ? (s.max - s.min) / 100 : Math.max((s.max - s.min) / 100, 0.001);
      s.domain = [s.min, s.max];
    });
    return out;
  }

  function analyze(input) {
    var bank = input && /^u3ve\.bank\/1\.[012]$/.test(String(input.schema || "")) && input.symbols && input.equations ? input : normalize(input);
    var diagnostics = (bank.diagnostics || []).slice();
    var compiled = Object.create(null);
    var known = Object.create(null);
    Object.keys(bank.symbols).forEach(function (k) {
      var s = bank.symbols[k];
      if (s.role === "independent" || s.role === "parameter" || s.role === "constant") known[k] = 1;
    });
    var eqs = bank.equations.map(function (e) {
      var l = global.Expr.tryCompile(e.lhs), r = global.Expr.tryCompile(e.rhs);
      if (!l.ok) diagnostics.push({ severity: "error", code: "expr.lhs", message: "Equation '" + e.id + "' left side: " + l.error, line: e.line });
      if (!r.ok) diagnostics.push({ severity: "error", code: "expr.rhs", message: "Equation '" + e.id + "' right side: " + r.error, line: e.line });
      compiled[e.id] = { lhs: l.ok ? l.fn : null, rhs: r.ok ? r.fn : null, lhsAst: l.ast, rhsAst: r.ast };
      var vars = [];
      if (r.ok) vars = vars.concat(global.Expr.varsOf(r.ast));
      if (l.ok && !e.target) vars = vars.concat(global.Expr.varsOf(l.ast));
      return Object.assign({}, e, { vars: uniq(vars), ok: !!(l.ok && r.ok), status: "pending" });
    });
    var targets = Object.create(null);
    eqs.forEach(function (e) { if (e.target) targets[e.target] = (targets[e.target] || []).concat(e); });
    var order = [], solved = Object.assign(Object.create(null), known), used = Object.create(null);
    var pending = eqs.filter(function (e) { return e.target && targets[e.target].length === 1 && !known[e.target]; });
    var changed = true;
    while (changed) {
      changed = false;
      pending.forEach(function (e) {
        if (used[e.id]) return;
        var deps = e.vars.filter(function (v) { return !solved[v] && !(global.Expr.CONSTS[v]); });
        if (deps.length || e.vars.indexOf(e.target) >= 0) return;
        used[e.id] = 1; solved[e.target] = 1; e.status = "explicit"; order.push(e); changed = true;
      });
    }
    var implicit = eqs.filter(function (e) {
      if (used[e.id]) return false;
      if (e.target && targets[e.target].length > 1) { e.status = "conflict"; return true; }
      e.status = "implicit"; return true;
    });
    var unknownSet = Object.create(null);
    implicit.forEach(function (e) {
      if (e.target) unknownSet[e.target] = 1;
      e.vars.forEach(function (v) { if (!known[v] && !solved[v]) unknownSet[v] = 1; });
    });
    var unknowns = Object.keys(unknownSet).sort();
    if (implicit.length && implicit.length !== unknowns.length) {
      diagnostics.push({
        severity: implicit.length < unknowns.length ? "error" : "warn",
        code: "system.shape",
        message: "Implicit system has " + implicit.length + " equation(s) and " + unknowns.length + " unknown(s); a square system is required for a unique point solution."
      });
    }
    if (!eqs.length) diagnostics.push({ severity: "error", code: "bank.empty", message: "The bank has no equations." });
    var outputs = [];
    Object.keys(targets).forEach(function (t) { outputs.push(t); });
    Object.keys(bank.symbols).forEach(function (k) { if (bank.symbols[k].role === "output" && outputs.indexOf(k) < 0) outputs.push(k); });
    var axes = [];
    Object.keys(bank.symbols).forEach(function (k) {
      var s = bank.symbols[k];
      if ((s.role === "independent" || s.role === "parameter") && isNum(s.min) && isNum(s.max) && s.max > s.min) axes.push(k);
    });
    var projections = projectionList(bank, { axes: axes, outputs: outputs });
    var suggested = {
      x: (bank.axes && bank.axes.x) || axes[0] || null,
      y: (bank.axes && bank.axes.y) || axes[1] || axes[0] || null,
      z: (bank.axes && bank.axes.z) || outputs[0] || null
    };
    if (suggested.x && suggested.x === suggested.y && axes.length > 1) suggested.y = axes[1];
    var errors = diagnostics.filter(function (d) { return d.severity === "error"; });
    return {
      schema: bank.schema, bank: bank, id: bank.id, title: bank.title,
      ok: errors.length === 0, diagnostics: diagnostics, errors: errors,
      equations: eqs, explicitOrder: order, implicit: implicit,
      known: Object.keys(known), solved: Object.keys(solved), unknowns: unknowns,
      outputs: outputs, axes: axes, suggested: suggested,
      square: !implicit.length || implicit.length === unknowns.length,
      method: implicit.length ? "newton" : "explicit",
      projections: projections, compiled: compiled,
      symbolCount: Object.keys(bank.symbols).length,
      counts: { symbols: Object.keys(bank.symbols).length, equations: eqs.length, explicit: order.length, implicit: implicit.length, unknowns: unknowns.length }
    };
  }

  function projectionList(bank, opts) {
    opts = opts || {};
    var axes = opts.axes || Object.keys(bank.symbols).filter(function (k) {
      var s = bank.symbols[k]; return (s.role === "independent" || s.role === "parameter") && s.max > s.min;
    });
    var outputs = opts.outputs || Object.keys(bank.symbols).filter(function (k) { return bank.symbols[k].role === "output"; });
    var views = opts.views || ["surface3d", "contour", "heatmap", "line", "parallel"];
    var maxOutputs = opts.maxOutputs || 3;
    var items = [], compact = [];
    for (var i = 0; i < axes.length; i++) for (var j = i + 1; j < axes.length; j++) {
      [[axes[i], axes[j]], [axes[j], axes[i]]].forEach(function (pair) {
        var zs = outputs.filter(function (z) { return z !== pair[0] && z !== pair[1]; }).slice(0, maxOutputs);
        if (!zs.length) zs = [null];
        zs.forEach(function (z) {
          views.forEach(function (view) {
            var score = 0;
            if (bank.symbols[pair[0]].role === "independent") score += 2;
            if (bank.symbols[pair[1]].role === "independent") score += 1;
            if (z && bank.symbols[z] && bank.symbols[z].role === "output") score += 1;
            if (view === "surface3d") score += 1;
            if (view === "parallel" && outputs.length >= 3) score += 0.5;
            items.push({
              id: pair[0] + "__" + pair[1] + "__" + (z || "none") + "__" + view,
              x: pair[0], y: pair[1], z: z, view: view, score: score,
              label: pair[0] + " × " + pair[1] + (z ? " → " + z : "") + " · " + view
            });
          });
        });
        if (zs[0]) compact.push({
          id: pair[0] + "__" + pair[1] + "__compact", x: pair[0], y: pair[1], z: zs[0], view: "surface3d", score: 3,
          label: pair[0] + " × " + pair[1] + " → " + zs[0]
        });
      });
    }
    items.sort(function (a, b) { return b.score - a.score || a.id.localeCompare(b.id); });
    compact.sort(function (a, b) { return b.score - a.score || a.id.localeCompare(b.id); });
    var pairs = axes.length * (axes.length - 1) / 2;
    return {
      items: items, compact: compact,
      counts: {
        axes: axes.length, outputs: outputs.length, views: views.length,
        pairs: pairs, orderedPairs: axes.length * (axes.length - 1),
        total: items.length, compact: compact.length,
        budget: Math.min(items.length, Math.max(axes.length * (axes.length - 1), 38))
      }
    };
  }

  U.SynthesisBank = {
    SCHEMA: SCHEMA, normalize: normalize, analyze: analyze, fromText: fromText,
    projections: projectionList, splitEquation: splitEquation, isIdentifier: isIdentifier
  };
  U.Bank = U.SynthesisBank;
})(typeof window !== "undefined" ? window : globalThis);
