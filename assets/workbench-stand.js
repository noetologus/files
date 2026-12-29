/* Workbench → Stand projection (v32 §2.1, "graphs on the stand").
   The workbench holds a dispatch model; the stand renders explicit curves over
   time. This module turns the compiled bank into a stand model spec so the stand
   plots the user's numbers instead of a guessed demo scenario. Pure: no DOM, no
   clock, no network. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var SKIP_LHS = /^(bus_theta|d[A-Za-z0-9_]*\/dt|dt|t)$/;
  var SERIES_COLORS = ["#5ef2ff", "#3ddc97", "#ffb15c", "#ff6b9d", "#a78bfa", "#f6e05e", "#63b3ed", "#f687b3"];

  function idOf(title) {
    var slug = String(title || "workbench").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "workbench";
    return "wb-" + slug.slice(0, 40);
  }

  function freeSymbols(expr, symbols) {
    var out = [];
    String(expr || "").replace(/[A-Za-z_][A-Za-z0-9_]*/g, function (name) {
      if (symbols[name] && out.indexOf(name) < 0) out.push(name);
      return name;
    });
    return out;
  }

  function inlineOnce(expr, defs) {
    return String(expr || "").replace(/[A-Za-z_][A-Za-z0-9_]*/g, function (name) {
      return defs[name] != null ? "(" + defs[name] + ")" : name;
    });
  }

  /* Parameters become stand sliders only when they have a real range; a value
     without bounds would render as a dead control. */
  function paramsOf(symbols) {
    var params = {};
    Object.keys(symbols).sort().forEach(function (name) {
      var s = symbols[name] || {};
      if (s.role !== "parameter") return;
      var min = Number(s.min), max = Number(s.max);
      if (!isFinite(min) || !isFinite(max) || max <= min) return;
      params[name] = {
        label: s.label || name, min: min, max: max, step: (max - min) / 100,
        value: Number(s.value) || 0, unit: s.unit || "", group: "Model", priority: 0.5
      };
    });
    return params;
  }

  function toStandSpec(bank, opts) {
    opts = opts || {};
    if (!bank || !bank.symbols || !Array.isArray(bank.equations)) return null;
    var symbols = bank.symbols;
    var defs = {}, order = [];
    bank.equations.forEach(function (e) {
      var lhs = String(e.lhs || "");
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(lhs) || SKIP_LHS.test(lhs)) return;
      if (defs[lhs] == null) order.push(lhs);
      defs[lhs] = String(e.rhs || "0");
    });
    // Balance rows have several terms on the left; keep them as their own curve.
    bank.equations.forEach(function (e) {
      if (!/[+ ]/.test(String(e.lhs || ""))) return;
      var row = { id: "balance", lhs: e.lhs, rhs: e.rhs };
      if (row.rhs == null || defs.balance != null) return;
      defs.balance = "(" + row.lhs + ")-(" + row.rhs + ")";
      order.push("balance");
    });

    var exprs = {};
    order.forEach(function (name) {
      var expr = defs[name];
      // One substitution pass turns a definition into a curve the stand can
      // evaluate on its own; the stand has no cross-expression references.
      var inlined = inlineOnce(expr, (function () {
        var map = {};
        Object.keys(defs).forEach(function (k) { if (k !== name) map[k] = defs[k]; });
        return map;
      })());
      exprs[name] = inlined;
    });
    var names = Object.keys(exprs).filter(function (n) { return freeSymbols(exprs[n], symbols).length >= 0; });
    if (names.length < 3) return null;
    var params = paramsOf(symbols);
    var firstParam = Object.keys(params)[0] || null;

    var meta = bank.meta || {};
    var t0 = Number(meta.time && meta.time.t0) || 0;
    var t1 = Number(meta.time && meta.time.t1) || 24;
    if (!(t1 > t0)) t1 = t0 + 24;
    var chosen = names.slice(0, 8);
    var series = chosen.map(function (name, i) {
      var s = symbols[name] || {};
      return { id: name, label: s.label || name, unit: s.unit || "", color: SERIES_COLORS[i % SERIES_COLORS.length] };
    });
    /* v32.6 §2.3: a user layer (L1+) with a nonlinear expression means the
       engineer wants to SEE the response surface. Pick the last user symbol as
       the default Z and ask for the wire grid so the curvature is visible. */
    var users = (meta.userSymbols || []).filter(function (n) { return chosen.indexOf(n) >= 0; });
    var target = users.length ? users[users.length - 1] : null;
    var nonlinear = target && /[\^]|sin|cos|exp|sqrt|\*\s*\(/.test(String(exprs[target] || ""));
    return {
      schema: "u3ve.stand.model/1.0",
      id: idOf(opts.title),
      family: "sim",
      nodes: ["energy"],
      title: opts.title || "Workbench model",
      description: "Projection of the workbench model: " + chosen.length + " compiled quantities over t ∈ [" + t0 + ", " + t1 + "].",
      formulaText: chosen.map(function (n) { return n + "(t)"; }).join(" · "),
      exprs: exprs,
      domain: { t: [t0, t1] },
      params: params,
      sim: {
        duration: t1 - t0, steps: 121, cursor: Math.round((t1 - t0) / 2),
        series: series,
        stacked: chosen.filter(function (n) { return /^(wind|solar|gas|batt|ic)_p$/.test(n); }),
        radar: chosen.slice(0, 6)
      },
      fixtures: [
        { label: "load ≥ 0", expr: exprs.load_p || chosen[0], vars: { t: t0 }, mode: "min", expected: 0, tolerance: 1e-6 }
      ],
      presentation: target ? { metric: target, wire: nonlinear !== false, param: firstParam } : undefined,
      custom: true,
      transient: true,
      version: "32.0",
      provenance: {
        sourcePage: "workbench",
        projectId: opts.projectId || null,
        project: opts.title || null,
        branch: opts.branch || null,
        commit: opts.commit || null,
        stateHash: opts.stateHash || null,
        mode: meta.mode || null,
        createdAt: opts.at || null
      }
    };
  }

  U.WorkbenchStand = { toStandSpec: toStandSpec, idOf: idOf, SCHEMA: "u3ve.stand.model/1.0" };
})(typeof window !== "undefined" ? window : globalThis);
