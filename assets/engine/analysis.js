/* Automatic model analysis.
   Parses expressions, classifies variables, infers ranges, builds the dependency
   graph, synthesises controls and hands the result to the Visualization Planner. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var INDEPENDENT = {
    explicit: ["x", "y"], parametric: ["u", "v"], implicit2d: ["x", "y"], implicit3d: ["x", "y", "z"],
    vector: ["x", "y"], ode: ["t"], map: [], optimization: ["x", "y"],
    probability: ["x"], matrix: [], graph: [], regression: ["x"], data: ["x"], sim: ["t"]
  };

  var DEFAULT_DOMAIN = {
    explicit: { x: [-5, 5], y: [-5, 5] },
    parametric: { u: [0, Math.PI * 2], v: [0, Math.PI * 2] },
    implicit2d: { x: [-3, 3], y: [-3, 3] },
    implicit3d: { x: [-2, 2], y: [-2, 2], z: [-2, 2] },
    vector: { x: [-3, 3], y: [-3, 3] },
    ode: { t: [0, 20] },
    map: { n: [0, 100] },
    optimization: { x: [-3, 3], y: [-3, 3] },
    probability: { x: [-6, 6] },
    regression: { x: [0, 10] },
    data: { x: [0, 10] },
    sim: { t: [0, 24] }
  };

  function familyOf(model) {
    if (model.family) return model.family;
    var e = model.exprs || {};
    if (e.fx && e.fy) return "vector";
    if (e.dx || e.dy || e.dz) return "ode";
    if (e.map) return "map";
    if (e.F) return (model.domain && model.domain.z) || (model.dimension === 3) ? "implicit3d" : "implicit2d";
    if (e.x && e.y && e.z) return "parametric";
    if (e.z) return "explicit";
    if (e.f) return "optimization";
    return model.data ? "data" : "explicit";
  }

  function isIntName(s) { return /^(n|k|m|iter|iterations|steps|count|seed)$/i.test(s); }
  function isAngleName(s) { return /(theta|angle|phi|alpha|beta|gamma)/i.test(s); }

  function inferRange(sym, hint) {
    hint = hint || {};
    if (hint.min != null && hint.max != null) {
      return { min: hint.min, max: hint.max, step: hint.step != null ? hint.step : (hint.max - hint.min) / 100, value: hint.value != null ? hint.value : (hint.min + hint.max) / 2, integer: hint.dataType === "integer" };
    }
    if (hint.values) return { min: 0, max: hint.values.length - 1, step: 1, value: 0, integer: true, categorical: hint.values };
    var s = sym.toLowerCase(), r;
    if (isIntName(s)) r = [1, 50, 1, 10];
    else if (/(theta|angle|phi)/.test(s)) r = [0, Math.PI * 2, 0.01, Math.PI / 2];
    else if (/(sigma|std|scale|width|spread)/.test(s)) r = [0.05, 3, 0.01, 1];
    else if (/(mu|mean|center|offset)/.test(s)) r = [-5, 5, 0.1, 0];
    else if (/(rho|corr)/.test(s)) r = [-0.95, 0.95, 0.01, 0.5];
    else if (/^(x0|y0|z0)$/.test(s)) r = [-3, 3, 0.1, 1];
    else if (/(lr|learning|rate)/.test(s)) r = [0.001, 0.5, 0.001, 0.05];
    else if (/^(tmax|t_max|tend)$/.test(s)) r = [1, 100, 1, 20];
    else if (/^(dt|h)$/.test(s)) r = [0.001, 0.1, 0.001, 0.01];
    else if (/^(r|R)$/.test(s)) r = [0.1, 3, 0.01, 1];
    else if (/^[a-dA-D]$/.test(s)) r = [-2, 2, 0.01, 1];
    else r = [-2, 2, 0.01, 1];
    var integer = isIntName(s) || (/(count|steps|iterations|degree|order)/.test(s));
    return { min: r[0], max: r[1], step: integer ? 1 : r[2], value: integer ? Math.round(r[3]) : r[3], integer: integer };
  }

  function groupOf(sym, family, hint) {
    if (hint.group) return hint.group;
    var s = sym.toLowerCase();
    if (/^(x0|y0|z0)$/.test(s)) return "Initial state";
    if (/(tmax|dt|steps|iterations|seed)/.test(s)) return "Integration";
    if (family === "matrix") return "Matrix";
    if (family === "probability") return "Distribution";
    if (family === "optimization") return /^(x0|y0)$/.test(s) ? "Start" : "Algorithm";
    if (family === "ode") return "Dynamics";
    if (family === "graph") return "Network";
    if (family === "regression") return "Model";
    if (family === "sim") return "Scenario";
    if (family === "synthesis") return "Bank";
    return "Parameters";
  }

  function normDomain(family, model) {
    var src = model.domain || {};
    var def = DEFAULT_DOMAIN[family] || {};
    var out = {};
    Object.keys(def).concat(Object.keys(src)).forEach(function (k) {
      if (out[k]) return;
      var v = src[k] != null ? src[k] : def[k];
      if (Array.isArray(v)) out[k] = { min: v[0], max: v[1] };
      else if (v && typeof v === "object") out[k] = { min: v.min, max: v.max };
    });
    Object.keys(src).forEach(function (k) {
      if (out[k]) return;
      var v = src[k];
      out[k] = Array.isArray(v) ? { min: v[0], max: v[1] } : { min: v.min, max: v.max };
    });
    return out;
  }

  function baseScope(independents, params, state, model) {
    var scope = {};
    independents.forEach(function (v) { scope[v.symbol] = (v.domain.min + v.domain.max) / 2; });
    params.forEach(function (p) { scope[p.symbol] = p.value; });
    state.forEach(function (s) {
      var init = params.filter(function (p) { return p.symbol === s.symbol + "0"; })[0];
      scope[s.symbol] = init ? init.value : 1;
    });
    if (model.baseValues) Object.keys(model.baseValues).forEach(function (k) { scope[k] = model.baseValues[k]; });
    return scope;
  }

  function estimateSensitivity(primaryFn, independents, params, state, model) {
    if (!primaryFn || !params.length) return;
    // Probe several interior points. A single midpoint can be a zero of the
    // function and would wrongly classify every parameter as irrelevant.
    var points = [{}];
    if (independents.length === 1) {
      var d0 = independents[0];
      points = [0.15, 0.35, 0.5, 0.65, 0.85].map(function (f) { var o = {}; o[d0.symbol] = d0.domain.min + (d0.domain.max - d0.domain.min) * f; return o; });
    } else if (independents.length >= 2) {
      var a = independents[0], b = independents[1];
      points = [];
      [0.2, 0.5, 0.8].forEach(function (fa) { [0.2, 0.5, 0.8].forEach(function (fb) { var o = {}; o[a.symbol] = a.domain.min + (a.domain.max - a.domain.min) * fa; o[b.symbol] = b.domain.min + (b.domain.max - b.domain.min) * fb; points.push(o); }); });
    }
    var raw = params.map(function () { return 0; });
    points.forEach(function (pt) {
      var scope = baseScope(independents, params, state, model);
      Object.keys(pt).forEach(function (k) { scope[k] = pt[k]; });
      var base;
      try { base = primaryFn(scope); } catch (e) { return; }
      if (!isFinite(base)) return;
      params.forEach(function (p, i) {
        var d = Math.max(Math.abs(p.max - p.min) * 0.1, Math.abs(p.value) * 0.05, 1e-4);
        var a = Object.assign({}, scope), b = Object.assign({}, scope);
        a[p.symbol] = p.value + d; b[p.symbol] = p.value - d;
        var fa, fb;
        try { fa = primaryFn(a); } catch (e) { fa = NaN; }
        try { fb = primaryFn(b); } catch (e) { fb = NaN; }
        var s = (isFinite(fa) ? Math.abs(fa - base) : 0) + (isFinite(fb) ? Math.abs(fb - base) : 0);
        if (isFinite(s)) raw[i] += s;
      });
    });
    var max = Math.max.apply(null, raw);
    params.forEach(function (p, i) {
      if (max > 1e-9) {
        p.sensitivity = Math.min(1, raw[i] / max);
        p.priority = p.hintPriority != null ? p.hintPriority : Math.max(0.18, p.sensitivity);
        p.sensitivityEstimated = false;
      } else {
        // Inconclusive: keep the controls visible rather than hiding them.
        p.sensitivity = 0;
        p.priority = p.hintPriority != null ? p.hintPriority : 0.5;
        p.sensitivityEstimated = true;
      }
    });
  }

  function pickSurfaceParam(family, model, params) {
    if (family !== "sim") return null;
    var editable = params.filter(function (p) { return p.editable; });
    if (!editable.length) return null;
    var holo = (model.sim && model.sim.holo) || {};
    var wanted = holo.param || (model.presentation && model.presentation.param);
    var found = editable.filter(function (p) { return p.id === wanted; })[0];
    if (found) return found.id;
    return (editable[1] || editable[0]).id;
  }

  function pickDefaultMotion(family, model, params, surfaceParam) {
    var editable = params.filter(function (p) { return p.editable; });
    var out = {};
    if (!editable.length) return out;
    var holo = (model.sim && model.sim.holo) || {};
    var wanted = [];
    if (family === "sim") {
      if (Array.isArray(holo.motion)) wanted = holo.motion.slice();
      else if (holo.motion && typeof holo.motion === "object") {
        wanted = Object.keys(holo.motion).filter(function (k) { return holo.motion[k]; });
      }
    }
    if (family === "sim" && !wanted.length) {
      var candidates = editable.filter(function (p) {
        return p.id !== surfaceParam && isFinite(p.min) && isFinite(p.max) && p.max > p.min;
      });
      candidates.sort(function (a, b) {
        return (b.sensitivity || 0) - (a.sensitivity || 0) || (b.priority || 0) - (a.priority || 0);
      });
      wanted = [candidates.length ? candidates[0].id : editable[0].id];
    } else if (family !== "sim") {
      wanted = [editable[0].id];
    }
    wanted.forEach(function (id) {
      if (editable.some(function (p) { return p.id === id; })) out[id] = true;
    });
    return out;
  }

  function analyze(model) {
    var family = familyOf(model);
    var warnings = [], assumptions = [];
    var exprs = model.exprs || {};
    var exprList = [];
    var symbolSet = Object.create(null);

    Object.keys(exprs).forEach(function (key) {
      var src = exprs[key];
      if (!src || !String(src).trim()) return;
      var t = Expr.tryCompile(src);
      if (!t.ok) {
        warnings.push("Expression '" + key + "' failed to parse: " + t.error);
        return;
      }
      var vars = Expr.varsOf(t.ast);
      vars.forEach(function (v) { symbolSet[v] = 1; });
      exprList.push({ id: key, name: key, source: src, ast: t.ast, fn: t.fn, vars: vars, funcs: Expr.funcsOf(t.ast), target: key });
    });

    var independentsNames = (model.independent || INDEPENDENT[family] || ["x"]).slice();
    if (model.curve) independentsNames = ["t"];
    var stateNames = (model.state || (family === "ode" ? ["x", "y", "z"].filter(function (s) { return exprList.some(function (e) { return e.id === "d" + s; }); }) : family === "map" ? ["x"] : [])).slice();

    var domain = normDomain(family, model);
    var independents = independentsNames.map(function (s) {
      var d = domain[s] || { min: -5, max: 5 };
      return {
        id: s, symbol: s, name: s, dataType: "scalar",
        roles: [s === "t" ? "time_variable" : (s === "x" || s === "y" || s === "z" ? "spatial_coordinate" : "independent_variable")],
        domain: d, min: d.min, max: d.max, step: (d.max - d.min) / 100,
        unit: (model.units && model.units[s]) || "", editable: false, observable: true,
        source: "atlas", group: "Domain"
      };
    });

    var state = stateNames.map(function (s) {
      var init = (model.params && model.params[s + "0"]) || {};
      return {
        id: s, symbol: s, name: s, dataType: "scalar", roles: ["state_variable"],
        value: init.value != null ? init.value : 1, defaultValue: init.value != null ? init.value : 1,
        min: init.min != null ? init.min : -5, max: init.max != null ? init.max : 5,
        unit: (model.units && model.units[s]) || "", editable: false, observable: true,
        source: "derived", group: "State"
      };
    });

    var stateSet = Object.create(null); stateNames.forEach(function (s) { stateSet[s] = 1; });
    var indepSet = Object.create(null); independentsNames.forEach(function (s) { indepSet[s] = 1; });
    var constSet = Object.create(null); Object.keys(Expr.CONSTS).forEach(function (c) { constSet[c] = 1; });
    // A symbol defined by one of the model's own expressions is an output, not an input.
    var outputSet = Object.create(null); exprList.forEach(function (e) { outputSet[e.id] = 1; });

    var paramNames = Object.keys(symbolSet).filter(function (s) {
      return !indepSet[s] && !stateSet[s] && !constSet[s] && !Expr.isKnownFunction(s) && !outputSet[s];
    });
    // params that do not appear in expressions but are still controls (initial conditions, n, etc.)
    Object.keys(model.params || {}).forEach(function (s) {
      if (!indepSet[s] && !stateSet[s] && !outputSet[s] && paramNames.indexOf(s) < 0) paramNames.push(s);
    });
    paramNames = paramNames.filter(function (s) { return !indepSet[s] && !stateSet[s] && !outputSet[s]; });

    var params = paramNames.map(function (s) {
      var hint = (model.params && model.params[s]) || {};
      var r = inferRange(s, hint);
      var isInit = /^(x0|y0|z0)$/.test(s);
      var roles = hint.role ? [hint.role] : [isInit ? "initial_condition" : "parameter"];
      var dataType = hint.dataType || (r.categorical ? "categorical" : (r.integer ? "integer" : "scalar"));
      return {
        id: s, symbol: s, name: hint.label || s, dataType: dataType,
        roles: roles, value: r.value, defaultValue: hint.value != null ? hint.value : r.value,
        min: r.min, max: r.max, step: r.step, unit: hint.unit || "",
        scale: hint.scale || "linear", values: r.categorical || null,
        editable: true, observable: true, source: hint.label ? "atlas" : "inferred",
        group: groupOf(s, family, hint), priority: hint.priority != null ? hint.priority : 0.5,
        hintPriority: hint.priority, inferred: !hint.label && hint.min == null,
        controlType: dataType === "integer" ? "integer" : dataType === "categorical" ? "select" : dataType === "boolean" ? "toggle" : (hint.scale === "log" ? "slider-log" : "slider")
      };
    });

    // sensitivity from the primary expression
    var primary = exprList.filter(function (e) { return e.id === "z" || e.id === "f" || e.id === "F" || e.id === "pdf" || e.id === "map"; })[0] || exprList[0];
    if (family === "sim") {
      var simOut = (model.sim && model.sim.holo && model.sim.holo.output) || (model.presentation && model.presentation.metric);
      primary = exprList.filter(function (e) { return e.id === simOut; })[0] || exprList[0];
    }
    if (primary && ["explicit", "parametric", "implicit2d", "implicit3d", "vector", "optimization", "probability", "sim"].indexOf(family) >= 0) {
      estimateSensitivity(primary.fn, independents, params, state, model);
    } else {
      params.forEach(function (p) { p.priority = p.hintPriority != null ? p.hintPriority : 0.55; p.sensitivityEstimated = true; });
    }

    // outputs
    var outputs = [];
    if (family === "explicit") outputs.push({ id: "z", name: "z", roles: ["output"] });
    if (family === "parametric") ["x", "y", "z"].forEach(function (s) { if (exprs[s]) outputs.push({ id: s, name: s, roles: ["output"] }); });
    if (family === "implicit2d" || family === "implicit3d") outputs.push({ id: "F", name: "F", roles: ["output"] });
    if (family === "vector") ["fx", "fy"].forEach(function (s) { if (exprs[s]) outputs.push({ id: s, name: s, roles: ["output"] }); });
    if (family === "ode") stateNames.forEach(function (s) { outputs.push({ id: s, name: s, roles: ["state_variable", "output"] }); });
    if (family === "map") outputs.push({ id: "x", name: "x", roles: ["state_variable", "output"] });
    if (family === "optimization") outputs.push({ id: "f", name: "f", roles: ["output"] });
    if (family === "probability") outputs.push({ id: "pdf", name: "density", roles: ["output"] });
    if (family === "sim") exprList.forEach(function (e) { outputs.push({ id: e.id, name: e.id, roles: ["output"] }); });
    if (family === "synthesis") (model.synth && model.synth.outputs || []).forEach(function (id) { outputs.push({ id: id, name: id, roles: ["output"] }); });

    // dependency graph
    var nodes = [], edges = [];
    var seen = Object.create(null);
    function addNode(id, type, label) { if (!seen[id]) { seen[id] = 1; nodes.push({ id: id, type: type, label: label }); } }
    independents.forEach(function (v) { addNode(v.id, "variable", v.name); });
    state.forEach(function (v) { addNode(v.id, "state", v.name); });
    params.forEach(function (v) { addNode(v.id, "parameter", v.name); });
    exprList.forEach(function (e) {
      addNode("expr:" + e.id, "expression", e.id);
      e.vars.forEach(function (v) { if (seen[v]) edges.push({ from: v, to: "expr:" + e.id, kind: "uses" }); });
      var target = family === "ode" && /^d(.+)$/.test(e.id) ? RegExp.$1 : e.id;
      addNode("out:" + target, "output", target);
      edges.push({ from: "expr:" + e.id, to: "out:" + target, kind: "produces" });
    });
    if (family === "synthesis" && model.synth && model.synth.bank) {
      var bank = model.synth.bank;
      Object.keys(bank.symbols || {}).forEach(function (id) {
        var s = bank.symbols[id], type = s.role === "output" ? "output" : (s.role === "independent" ? "variable" : "parameter");
        addNode(id, type, s.label || id);
      });
      (bank.equations || []).forEach(function (eq) {
        var nid = "eq:" + eq.id;
        addNode(nid, "expression", eq.id);
        var ast = global.Expr && global.Expr.tryCompile(eq.rhs);
        (ast && ast.ok ? global.Expr.varsOf(ast.ast) : []).forEach(function (v) { if (seen[v]) edges.push({ from: v, to: nid, kind: "uses" }); });
        if (eq.target) { addNode("out:" + eq.target, "output", eq.target); edges.push({ from: nid, to: "out:" + eq.target, kind: "produces" }); }
      });
    }

    // warnings / assumptions
    var inferred = params.filter(function (p) { return p.inferred; });
    if (inferred.length) {
      warnings.push("Auto-suggested range for " + inferred.map(function (p) { return "'" + p.symbol + "'"; }).join(", ") + ". These are heuristics, not proven mathematical bounds.");
    }
    var noUnit = params.filter(function (p) { return !p.unit; });
    if (noUnit.length) {
      assumptions.push("Parameters without a declared unit are treated as dimensionless; full dimensional analysis is not claimed in this prototype.");
    }
    if (family === "implicit3d") assumptions.push("Implicit 3D surface is extracted by tetrahedral marching on a sampled grid; it is an approximation with a finite resolution.");
    if (family === "ode") assumptions.push("ODE integration uses fixed-step RK4; stiffness and adaptive error control are not implemented in this prototype.");
    if (family === "graph") assumptions.push("Graph layout is a deterministic force-directed heuristic; it is not a unique geometric embedding.");
    if (family === "map") assumptions.push("Bifurcation points are sampled on a finite parameter grid.");
    if (family === "sim") assumptions.push("Simulation is a precomputed scenario over a time cursor; it is not a state-space integrator unless the model says so.");
    if (family === "synthesis") assumptions.push("Synthesis solves the declared equation bank on a finite grid. Explicit assignments are topological; remaining equations use damped Newton with a numerical Jacobian.");
    if (!exprList.length && (model.expressions || []).length && ["explicit", "parametric", "implicit2d", "implicit3d", "vector", "ode", "map", "optimization", "probability"].indexOf(family) >= 0) {
      warnings.push("No valid mathematical expressions were found for this family.");
    }
    if (!exprList.length && ["probability", "graph"].indexOf(family) >= 0) {
      assumptions.push("This family is data-driven; symbolic expressions are not required.");
    }

    var confidence = 0.97;
    confidence -= Math.min(0.2, inferred.length * 0.04);
    confidence -= Math.min(0.1, noUnit.length * 0.015);
    if (family === "implicit3d") confidence -= 0.08;
    if (family === "graph") confidence -= 0.05;
    if (warnings.some(function (w) { return /failed to parse/.test(w); })) confidence -= 0.25;
    confidence = Math.max(0.3, Math.min(0.99, confidence));

    var surfaceParam = pickSurfaceParam(family, model, params);
    var defaultMotion = pickDefaultMotion(family, model, params, surfaceParam);

    var analysis = {
      modelId: model.id,
      version: model.version || "1.0",
      title: model.title,
      family: family,
      familyLabel: (U.Planner && U.Planner.FAMILY_LABEL[family]) || family,
      expressions: exprList.map(function (e) { return { id: e.id, source: e.source, vars: e.vars, funcs: e.funcs }; }),
      independents: independents,
      state: state,
      parameters: params,
      variables: independents.concat(state, params),
      outputs: outputs,
      surfaceParam: surfaceParam,
      defaultMotion: defaultMotion,
      simulationTargets: params.filter(function (p) { return p.editable; }).map(function (p) {
        return {
          id: p.id, name: p.name, unit: p.unit, min: p.min, max: p.max, step: p.step,
          dataType: p.dataType, value: p.value, defaultValue: p.defaultValue,
          isSurface: p.id === surfaceParam, sensitivity: p.sensitivity
        };
      }),
      controls: params.map(function (p) {
        return {
          controlId: "ctrl-" + p.id, variableId: p.id, type: p.controlType, label: p.name,
          group: p.group, defaultValue: p.defaultValue, value: p.value, min: p.min, max: p.max,
          step: p.step, unit: p.unit, scale: p.scale, updateMode: "debounced",
          priority: p.priority, visibility: (params.length <= 5 || p.priority >= 0.35) ? "primary" : "advanced",
          values: p.values, source: p.source
        };
      }),
      dependencyGraph: { nodes: nodes, edges: edges },
      simulation: model.sim || null,
      drivers: model.sim && model.sim.series ? model.sim.series.map(function (d) { return { id: d.id, label: d.label, unit: d.unit || "", color: d.color || "#5ef2ff", active: d.active !== false }; }) : [],
      warnings: warnings,
      assumptions: assumptions,
      confidence: confidence
    };

    if (U.Planner) analysis.plan = U.Planner.plan(model, analysis);
    return analysis;
  }

  U.Analysis = { analyze: analyze, familyOf: familyOf, inferRange: inferRange };
})(window);
