/* Validation Engine.
   Separates mathematical validity from visual appearance. Produces explicit
   pass / warn / fail checks with diagnostics. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function rng(seed) { var s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  function finiteSampling(model, analysis, params) {
    var keys = ["z", "F", "fx", "f", "pdf", "map", "x", "y"];
    var fns = {};
    keys.forEach(function (k) { var f = U.Runtime.utils.compiled(model, k); if (f) fns[k] = f; });
    var fk = Object.keys(fns);
    if (!fk.length) return { ratio: null, n: 0 };
    var sc = U.Runtime.utils.baseScope(analysis, params);
    var rand = rng(97);
    var indep = analysis.independents, state = analysis.state;
    var ok = 0, n = 240;
    for (var i = 0; i < n; i++) {
      var s = Object.assign({}, sc);
      indep.forEach(function (v) { s[v.id] = v.domain.min + (v.domain.max - v.domain.min) * rand(); });
      state.forEach(function (v) { s[v.id] = -3 + 6 * rand(); });
      var good = true;
      for (var k = 0; k < fk.length; k++) {
        var v = fns[fk[k]](s);
        if (!(typeof v === "number" && isFinite(v))) { good = false; break; }
      }
      if (good) ok++;
    }
    return { ratio: ok / n, n: n };
  }

  function validate(model, analysis, params, result) {
    var checks = [];
    function add(id, label, status, detail) { checks.push({ id: id, label: label, status: status, detail: detail }); }

    var parseWarnings = (analysis.warnings || []).filter(function (w) { return /failed to parse/.test(w); });
    add("parse", "Expressions parse", parseWarnings.length ? "fail" : "pass", parseWarnings.length ? parseWarnings.join(" ") : "All expressions were parsed by the safe parser.");

    var unresolved = analysis.expressions.reduce(function (a, e) { return a.concat(e.vars); }, []).filter(function (v, i, arr) {
      return arr.indexOf(v) === i && !analysis.variables.some(function (x) { return x.id === v; }) && !(analysis.outputs || []).some(function (o) { return o.id === v; }) && !(v in Expr.CONSTS);
    });
    add("variables", "Variables resolved", unresolved.length ? "fail" : "pass", unresolved.length ? "Unresolved: " + unresolved.join(", ") : "Every symbol maps to an independent variable, state, parameter or constant.");

    var badRange = analysis.parameters.filter(function (p) { return !(p.min <= p.max) || p.value < p.min - 1e-9 || p.value > p.max + 1e-9; });
    add("ranges", "Control ranges valid", badRange.length ? "fail" : "pass", badRange.length ? badRange.map(function (p) { return p.id; }).join(", ") : "All control ranges are ordered and contain their default values.");

    var fs = finiteSampling(model, analysis, params);
    if (fs.ratio == null) add("finite", "Finite numeric samples", "pass", "Not applicable: this family is data-driven or iterative, so scalar expression sampling is skipped.");
    else add("finite", "Finite numeric samples", fs.ratio > 0.98 ? "pass" : fs.ratio > 0.8 ? "warn" : "fail", (fs.ratio * 100).toFixed(1) + "% of " + fs.n + " random domain samples were finite.");

    var sampleFails = (result.samples || []).filter(function (s) {
      var a = s.actual, e = s.expected, tol = s.tolerance || 1e-6;
      if (s.mode === "max") return !(a <= e + tol);
      if (s.mode === "min") return !(a >= e - tol);
      return Math.abs((a || 0) - (e || 0)) > tol;
    });
    add("golden", "Reference / consistency samples", sampleFails.length ? "fail" : "pass", sampleFails.length ? sampleFails.map(function (s) { return s.label + " (expected " + (s.mode === "max" ? "≤ " : s.mode === "min" ? "≥ " : "") + s.expected + ", got " + (s.actual && s.actual.toFixed ? s.actual.toFixed(4) : s.actual) + ")"; }).join("; ") : ((result.samples || []).length ? (result.samples.length + " reference checks passed.") : "No reference checks were declared for this model."));

    var plan = analysis.plan || {};
    var primary = plan.primary ? plan.primary.type : null;
    var hasPrimary = false;
    if (primary) {
      if (result.scene && ["surface3d", "mesh3d", "curve3d", "isosurface3d", "trajectory3d", "landscape3d", "vector3d", "density3d"].indexOf(primary) >= 0) hasPrimary = true;
      if ((result.views || []).some(function (v) { return v.type === primary || primary.indexOf(v.type) >= 0; })) hasPrimary = true;
      if (primary === "phase2d" && (result.views || []).some(function (v) { return v.type === "phase"; })) hasPrimary = true;
      if (primary === "density2d" && (result.views || []).some(function (v) { return v.type === "line"; })) hasPrimary = true;
      if (primary === "scatter2d" && (result.views || []).some(function (v) { return v.type === "scatter"; })) hasPrimary = true;
      if (primary === "bifurcation2d" && (result.views || []).some(function (v) { return v.type === "bifurcation"; })) hasPrimary = true;
      if (primary === "transform2d" && (result.views || []).some(function (v) { return v.type === "transform"; })) hasPrimary = true;
      if (primary === "graph2d" && (result.views || []).some(function (v) { return v.type === "graph"; })) hasPrimary = true;
    }
    add("plan", "Visualization plan is satisfied", hasPrimary ? "pass" : "warn", hasPrimary ? "Primary adapter '" + primary + "' produced an output." : "Primary adapter '" + primary + "' did not produce a directly matching output; check the plan mapping.");

    var noUnits = analysis.parameters.filter(function (p) { return !p.unit; });
    add("units", "Units declared", "pass", noUnits.length ? (noUnits.length + " parameter(s) are dimensionless or have no declared unit. Full dimensional analysis is not claimed.") : "Every parameter declares a unit.");

    var ms = (result.meta && result.meta.computeMs) || 0;
    add("performance", "Compute budget", ms < 400 ? "pass" : ms < 900 ? "warn" : "fail", "Computation took " + ms + " ms (budget 400 ms for immediate mode).");

    if (analysis.family === "synthesis") {
      var sm = result.meta || {};
      var failsN = sm.failures || 0, pointsN = sm.points || 0;
      var residualN = sm.residual;
      var status = failsN > Math.max(4, pointsN * 0.05) ? "fail" : failsN ? "warn" : "pass";
      add("synthesis", "Equation bank solved", status,
        failsN ? (failsN + " of " + pointsN + " grid points did not converge; failed points are holes, not zeroes.")
          : ("All " + pointsN + " grid points converged; max residual " + (residualN != null ? residualN.toExponential(2) : "—") + "."));
    }

    var allWarnings = (analysis.warnings || []).concat(result.warnings || []);
    add("warnings", "Diagnostics", allWarnings.length ? "warn" : "pass", allWarnings.length ? allWarnings.join(" ") : "No warnings.");

    var weight = { pass: 1, warn: 0.5, fail: 0 };
    var score = checks.reduce(function (a, c) { return a + weight[c.status]; }, 0) / checks.length;
    var fails = checks.filter(function (c) { return c.status === "fail"; }).length;
    var warns = checks.filter(function (c) { return c.status === "warn"; }).length;
    return {
      score: score,
      checks: checks,
      summary: fails ? (fails + " failing check(s)") : warns ? (warns + " warning(s)") : "All checks passed",
      status: fails ? "fail" : warns ? "warn" : "pass"
    };
  }

  U.Validation = { validate: validate, finiteSampling: finiteSampling };
})(window);
