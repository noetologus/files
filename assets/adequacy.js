/* Adequacy certificate (v32 §6–§9): conservation, fidelity, identifiability,
   loops, verdict. Pure: no DOM, no clock (the caller passes `at`), no network.
   It reads the same compiled `system` the workbench gate produces and never
   invents evidence: where a proof needs data it reports `insufficient` instead of
   a fake pass. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var SCHEMA = "u3ve.adequacy/1.0";
  var MAX_PASSES = 60;
  var TOL = 1e-7;

  function arr(x) { return Array.isArray(x) ? x : []; }
  function num(x) { var n = Number(x); return isFinite(n) ? n : 0; }

  function fnv(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ("00000000" + h.toString(16)).slice(-8);
  }

  function canonical(value) {
    if (value == null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
    return "{" + Object.keys(value).sort().map(function (k) {
      return JSON.stringify(k) + ":" + canonical(value[k]);
    }).join(",") + "}";
  }

  function datasetsOf(system) {
    var list = system && system.datasets;
    if (!list) return [];
    return Array.isArray(list) ? list : Object.keys(list).map(function (k) { return list[k]; });
  }

  /* Linear interpolation over a dataset's x axis; the system's own `interp(name, t)`
     uses the same rule, so adequacy sees the numbers the model actually simulates. */
  function makeInterp(system) {
    var byId = Object.create(null);
    datasetsOf(system).forEach(function (d) { if (d && d.id) byId[d.id] = d; });
    return function (name, t) {
      var d = byId[name];
      if (!d || !arr(d.x).length || !arr(d.series).length) return 0;
      var xs = d.x, ys = arr(arr(d.series)[0].data);
      if (xs.length === 1) return num(ys[0]);
      if (t <= xs[0]) return num(ys[0]);
      if (t >= xs[xs.length - 1]) return num(ys[ys.length - 1]);
      for (var i = 1; i < xs.length; i++) {
        if (t <= xs[i]) {
          var span = xs[i] - xs[i - 1] || 1;
          var w = (t - xs[i - 1]) / span;
          return num(ys[i - 1]) * (1 - w) + num(ys[i]) * w;
        }
      }
      return num(ys[ys.length - 1]);
    };
  }

  function baseScope(system, opts) {
    opts = opts || {};
    var scope = Object.create(null);
    var symbols = (system && system.symbols) || {};
    Object.keys(symbols).forEach(function (name) {
      var s = symbols[name] || {};
      if (s.role === "constant" || s.role === "parameter") scope[name] = num(s.value);
    });
    arr(system && system.states).forEach(function (st) {
      var override = opts.state && opts.state[st.id];
      scope[st.id] = override != null ? num(override) : num(st.initial);
    });
    scope.t = num(opts.at);
    scope.dt = num((system && system.symbols && system.symbols.dt && system.symbols.dt.value) || 1);
    scope.pi = Math.PI;
    scope.interp = makeInterp(system);
    Object.keys(opts.scope || {}).forEach(function (k) { scope[k] = opts.scope[k]; });
    return scope;
  }

  /* expr.js publishes itself as the global `Expr` (the pages use that name); the
     loader keeps it there too, so read it through one accessor. */
  function exprApi() {
    if (typeof Expr !== "undefined" && Expr && Expr.compile) return Expr;
    return U.Expr || null;
  }

  function evalExpr(expr, scope) {
    if (expr == null || expr === "") return NaN;
    if (typeof expr === "number") return expr;
    var api = exprApi();
    if (!api) return NaN;
    try { return Number(api.compile(String(expr))(scope)); } catch (e) { return NaN; }
  }

  /* Gauss–Seidel over the equations. Dispatch models contain an algebraic loop
     (battery power depends on the state of charge it drives), so a single forward
     substitution is not enough; the loop is iterated to a fixed point and the
     residual after convergence is what conservation is checked against. */
  function resolve(system, opts) {
    var scope = baseScope(system, opts);
    var eqs = arr(system && system.equations).filter(function (e) {
      return /^[A-Za-z_][A-Za-z0-9_]*$/.test(String(e.lhs || ""));
    });
    var passes = 0, converged = false, unresolved = [];
    while (passes < MAX_PASSES) {
      var changed = 0;
      eqs.forEach(function (e) {
        var value = evalExpr(e.rhs, scope);
        if (!isFinite(value)) return;
        var before = scope[e.lhs];
        if (before === undefined || Math.abs(before - value) > TOL) changed++;
        scope[e.lhs] = value;
      });
      passes++;
      if (!changed) { converged = true; break; }
    }
    eqs.forEach(function (e) { if (scope[e.lhs] === undefined) unresolved.push(e.lhs); });
    return { scope: scope, passes: passes, converged: converged, unresolved: unresolved };
  }

  function check(id, section, status, detail, evidence) {
    return { id: id, section: section, status: status, detail: detail || "", evidence: evidence || null };
  }

  /* §6 Conservation: every `balance` equation must close at every sampled time. */
  function conservation(system, opts) {
    opts = opts || {};
    var times = arr(opts.times).slice();
    if (!times.length) {
      var t0 = num(system && system.options && system.options.t0);
      var t1 = num(system && system.options && system.options.t1) || t0 + 12;
      var dt = num(system && system.options && system.options.dt) || 1;
      for (var t = t0; t <= t1 + 1e-9; t += dt) times.push(Math.round(t * 1e6) / 1e6);
    }
    var laws = arr(system && system.equations).filter(function (e) { return e.kind === "balance"; });
    if (!laws.length) {
      return [check("ADEQ-CONSERVATION-ABSENT", "conservation", "warn",
        "the model declares no balance equation, so no conservation law can be proven", null)];
    }
    var checks = [];
    laws.forEach(function (law) {
      var worst = 0, worstAt = null, scale = 0, free = [], evaluated = 0;
      times.forEach(function (time) {
        var run = resolve(system, { at: time, state: opts.state, scope: opts.scope });
        if (!free.length) {
          // A term with no defining relation is a slack, not a measured quantity:
          // the law cannot be proven from the model alone.
          String(law.lhs + " " + law.rhs).replace(/[A-Za-z_][A-Za-z0-9_]*/g, function (name) {
            if (run.scope[name] === undefined && !(exprApi() && exprApi().isKnownFunction(name)) && free.indexOf(name) < 0) free.push(name);
            return name;
          });
        }
        var lhs = evalExpr(law.lhs, run.scope);
        var rhs = evalExpr(law.rhs, run.scope);
        if (!isFinite(lhs) || !isFinite(rhs)) return;
        evaluated++;
        var residual = Math.abs(lhs - rhs);
        scale = Math.max(scale, Math.abs(lhs), Math.abs(rhs), 1e-9);
        if (residual > worst) { worst = residual; worstAt = time; }
      });
      if (free.length) {
        checks.push(check("ADEQ-CONSERVATION-" + String(law.id || "law").toUpperCase(), "conservation", "warn",
          "the balance closes only through " + free.join(", ") + ", which the model never defines (slack term)",
          { law: law.id, freeTerms: free, samples: times.length }));
        return;
      }
      if (!evaluated) {
        checks.push(check("ADEQ-CONSERVATION-" + String(law.id || "law").toUpperCase(), "conservation", "insufficient",
          "the balance could not be evaluated at any sampled time", { law: law.id }));
        return;
      }
      var tolerance = Math.max(TOL, (opts.relTolerance || 1e-6) * scale);
      var holds = isFinite(worst) && worst <= tolerance;
      checks.push(check("ADEQ-CONSERVATION-" + String(law.id || "law").toUpperCase(), "conservation",
        holds ? "pass" : "fail",
        holds ? "residual " + worst.toExponential(2) + " <= " + tolerance.toExponential(2) + " over " + evaluated + " points"
              : "residual " + worst.toExponential(2) + " exceeds " + tolerance.toExponential(2) + " at t=" + worstAt,
        { law: law.id, worst: worst, at: worstAt, tolerance: tolerance, samples: times.length }));
    });
    return checks;
  }

  /* §7 Fidelity: needs observed data. No data means insufficient, never a pass. */
  function fidelity(system, opts) {
    opts = opts || {};
    var observed = opts.observed || null;
    if (!observed) {
      return [check("ADEQ-FIDELITY-NODATA", "fidelity", "insufficient",
        "no observed series were supplied, so the model is not fitted to anything", null)];
    }
    var checks = [];
    Object.keys(observed).forEach(function (symbol) {
      var row = observed[symbol] || {};
      var xs = arr(row.x), ys = arr(row.y);
      if (!xs.length || xs.length !== ys.length) {
        checks.push(check("ADEQ-FIDELITY-" + symbol.toUpperCase(), "fidelity", "fail",
          "the observed series for " + symbol + " is empty or ragged", null));
        return;
      }
      var sse = 0, sum = 0, lo = Infinity, hi = -Infinity, n = 0;
      xs.forEach(function (x, i) {
        var run = resolve(system, { at: x, state: opts.state, scope: opts.scope });
        var predicted = run.scope[symbol];
        if (predicted === undefined || !isFinite(predicted)) return;
        var d = predicted - ys[i];
        sse += d * d; sum += ys[i]; n++;
        lo = Math.min(lo, ys[i]); hi = Math.max(hi, ys[i]);
      });
      if (!n) {
        checks.push(check("ADEQ-FIDELITY-" + symbol.toUpperCase(), "fidelity", "insufficient",
          "the model does not evaluate " + symbol, null));
        return;
      }
      var rmse = Math.sqrt(sse / n);
      var span = (hi - lo) || (Math.abs(sum / n) || 1);
      var nrmse = rmse / span;
      var status = nrmse <= 0.1 ? "pass" : nrmse <= 0.3 ? "warn" : "fail";
      checks.push(check("ADEQ-FIDELITY-" + symbol.toUpperCase(), "fidelity", status,
        "NRMSE " + nrmse.toFixed(3) + " over " + n + " points (RMSE " + rmse.toFixed(4) + ")",
        { symbol: symbol, rmse: rmse, nrmse: nrmse, points: n }));
    });
    return checks;
  }

  function sensitivityTimes(system, at) {
    var t0 = num(system && system.options && system.options.t0);
    var t1 = num(system && system.options && system.options.t1) || t0 + 12;
    var mid = t0 + (t1 - t0) / 2;
    var out = [];
    [at, mid, t1].forEach(function (t) {
      var v = Math.round(num(t) * 1e6) / 1e6;
      if (out.indexOf(v) < 0) out.push(v);
    });
    return out;
  }

  /* §8 Identifiability: an unused parameter, an unbounded one, or one that moves
     no output cannot be pinned by any data. */
  function identifiability(system, opts) {
    opts = opts || {};
    var symbols = (system && system.symbols) || {};
    var eqs = arr(system && system.equations);
    var outputs = arr(system && system.outputs).filter(function (o) { return o !== "bus_theta"; });
    var at = opts.at != null ? opts.at : (num(system && system.options && system.options.t0) || 0);
    var checks = [], unused = [], insensitive = [], unbounded = [];
    Object.keys(symbols).sort().forEach(function (name) {
      var s = symbols[name] || {};
      if (s.role !== "parameter") return;
      var used = eqs.filter(function (e) { return arr(e.vars).indexOf(name) >= 0; }).length;
      if (!used) {
        used = arr(system.states).filter(function (st) { return st.initialSymbol === name; }).length;
      }
      if (!used) { unused.push(name); return; }
      var bounded = isFinite(Number(s.min)) && isFinite(Number(s.max)) && Number(s.max) > Number(s.min);
      // 1% central difference: dispatch policies are piecewise, and a 0.1% probe
      // can sit inside one linear piece where the slope is exactly zero.
      var step = Math.max(1e-6, Math.abs(num(s.value)) * 0.01);
      var bumped = Object.create(null);
      bumped[name] = num(s.value) + step;
      // A parameter can be dead at t0 and decisive later (battery power is limited
      // by SOC headroom at the start of the day), so sensitivity is sampled across
      // the horizon, not at a single instant.
      var samples = sensitivityTimes(system, at);
      var finiteSeen = false, sensitive = false;
      samples.forEach(function (time) {
        var base = resolve(system, { at: time, state: opts.state, scope: opts.scope });
        var moved = resolve(system, { at: time, state: opts.state, scope: Object.assign({}, opts.scope || {}, bumped) });
        var finite = outputs.filter(function (o) { return isFinite(base.scope[o]) && isFinite(moved.scope[o]); });
        if (!finite.length) return;
        finiteSeen = true;
        if (finite.some(function (o) { return Math.abs(moved.scope[o] - base.scope[o]) > 1e-9; })) sensitive = true;
      });
      if (!finiteSeen) {
        checks.push(check("ADEQ-UNEVALUATED", "identifiability", "insufficient",
          "no output evaluates at the nominal point, so sensitivity cannot be measured", { at: at }));
        return;
      }
      if (!sensitive) insensitive.push(name);
      else if (!bounded) unbounded.push(name);
    });
    if (unused.length) {
      checks.push(check("ADEQ-PARAM-UNUSED", "identifiability", "warn",
        unused.length + " parameter(s) are declared but no equation uses them: " + unused.join(", "),
        { symbols: unused }));
    }
    if (insensitive.length) {
      checks.push(check("ADEQ-PARAM-INSENSITIVE", "identifiability", "warn",
        insensitive.length + " parameter(s) move no output over the horizon: " + insensitive.join(", "),
        { symbols: insensitive }));
    }
    if (unbounded.length) {
      checks.push(check("ADEQ-PARAM-UNBOUNDED", "identifiability", "warn",
        unbounded.length + " parameter(s) have no finite range, so a fit could run away: " + unbounded.join(", "),
        { symbols: unbounded }));
    }
    if (!checks.length) {
      checks.push(check("ADEQ-IDENTIFIABLE", "identifiability", "pass",
        "every parameter is used, bounded and moves an output", null));
    }
    return checks;
  }

  /* §9 Loops: an algebraic cycle is simultaneity and must be declared; a cycle
     through a state is ordinary feedback. */
  function loops(system, opts) {
    opts = opts || {};
    var states = arr(system && system.states);
    var eqs = arr(system && system.equations).filter(function (e) {
      return /^[A-Za-z_][A-Za-z0-9_]*$/.test(String(e.lhs || ""));
    });
    var deps = Object.create(null);
    // A derivative row is the edge that closes feedback: dX/dt depends on X.
    arr(system && system.equations).forEach(function (e) {
      var stateId = e.kind === "differential" ? (e.state || null) : null;
      if (!stateId) {
        var m = /^d([A-Za-z_][A-Za-z0-9_]*)\/dt$/.exec(String(e.lhs || ""));
        if (!m) return;
        stateId = m[1];
      }
      deps[stateId] = {
        vars: arr(e.vars).filter(function (v) { return v !== stateId && v !== e.lhs; }),
        kind: "differential"
      };
    });
    // Register every node first: a cycle is invisible if a neighbour is not in the
    // graph yet when its own edges are filtered.
    eqs.forEach(function (e) {
      if (!deps[e.lhs]) deps[e.lhs] = { kind: e.kind || "constitutive", vars: [] };
    });
    eqs.forEach(function (e) {
      var entry = deps[e.lhs];
      if (entry.kind !== "differential") entry.kind = e.kind || "constitutive";
      entry.vars = arr(e.vars).filter(function (v) {
        return v !== e.lhs && (deps[v] !== undefined || states.some(function (s) { return s.id === v; }));
      });
    });
    var found = [], seen = Object.create(null);
    function walk(start, node, path) {
      var d = deps[node];
      if (!d || path.length > 12) return;
      d.vars.forEach(function (v) {
        if (v === start) {
          var cycle = path.concat([node]);
          var key = cycle.slice().sort().join(">");
          if (!seen[key]) { seen[key] = 1; found.push({ cycle: cycle, key: key }); }
          return;
        }
        if (path.indexOf(v) >= 0) return;
        walk(start, v, path.concat([node]));
      });
    }
    Object.keys(deps).sort().forEach(function (k) { walk(k, k, []); });
    var declared = arr(opts.declaredLoops).concat(arr(system && system.assumptions));
    var checks = [];
    found.forEach(function (item) {
      var kinds = item.cycle.map(function (sym) { return deps[sym] ? deps[sym].kind : "constitutive"; });
      var dynamic = kinds.some(function (k) { return k === "differential"; }) || item.cycle.some(function (sym) {
        return states.some(function (st) { return st.id === sym || st.derivative === sym; });
      });
      var policy = kinds.indexOf("policy") >= 0;
      var isDeclared = declared.some(function (d) {
        return String(d).indexOf(item.key) >= 0 || String(d).indexOf(item.cycle.join(">")) >= 0;
      });
      var status = dynamic ? "pass" : (isDeclared ? "pass" : "warn");
      checks.push(check("ADEQ-LOOP-" + item.cycle.join("-").toUpperCase(), "loops", status,
        (dynamic ? "feedback through a state" : policy ? "controlled loop" : "algebraic simultaneity") +
        " over " + item.cycle.join(", ") + (isDeclared ? " (declared)" : " — not declared"),
        { cycle: item.cycle, dynamic: dynamic, policy: policy, declared: isDeclared }));
    });
    if (!found.length) checks.push(check("ADEQ-LOOP-FREE", "loops", "pass", "the dependency graph is acyclic", null));
    return checks;
  }

  function scoreOf(checks) {
    var weight = { pass: 1, warn: 0.5, insufficient: 0.5, fail: 0 };
    var total = 0, got = 0;
    checks.forEach(function (c) {
      total += 1;
      got += weight[c.status] != null ? weight[c.status] : 0;
    });
    return total ? Math.round((got / total) * 1000) / 1000 : 0;
  }

  function verdictOf(checks) {
    if (checks.some(function (c) { return c.status === "fail"; })) return "unsound";
    if (checks.some(function (c) { return c.status === "warn"; })) return "conditional";
    if (checks.some(function (c) { return c.status === "insufficient"; })) return "insufficient-data";
    return "sound";
  }

  function analyze(system, opts) {
    opts = opts || {};
    if (!system || !system.symbols) return { ok: false, code: "ADEQ-NO-SYSTEM", error: "analyze needs a compiled system" };
    var checks = [].concat(conservation(system, opts), fidelity(system, opts), identifiability(system, opts), loops(system, opts));
    var sections = { conservation: [], fidelity: [], identifiability: [], loops: [] };
    checks.forEach(function (c) { (sections[c.section] = sections[c.section] || []).push(c); });
    var certificate = {
      schema: SCHEMA,
      subject: {
        modelId: system.modelId || null,
        title: system.title || null,
        stateHash: system.provenance && system.provenance.stateHash || null,
        equations: arr(system.equations).length,
        parameters: Object.keys(system.symbols).filter(function (k) { return system.symbols[k].role === "parameter"; }).length,
        at: opts.at != null ? opts.at : null
      },
      sections: sections,
      checks: checks,
      score: scoreOf(checks),
      verdict: verdictOf(checks),
      generatedAt: opts.at || null
    };
    certificate.digest = fnv(canonical({
      subject: certificate.subject, checks: certificate.checks,
      score: certificate.score, verdict: certificate.verdict
    }));
    return { ok: true, certificate: certificate };
  }

  /* Independent re-check: recompute the certificate from the system and compare.
     A digest alone only proves the file was not edited; comparing the checks proves
     the claim still holds. */
  function verify(certificate, system, opts) {
    if (!certificate || !certificate.schema) return { ok: false, code: "ADEQ-NO-CERTIFICATE" };
    var digestOk = certificate.digest === fnv(canonical({
      subject: certificate.subject, checks: certificate.checks,
      score: certificate.score, verdict: certificate.verdict
    }));
    if (!system) return { ok: digestOk, code: digestOk ? null : "ADEQ-DIGEST", digest: digestOk };
    var fresh = analyze(system, opts || {});
    if (!fresh.ok) return { ok: false, code: fresh.code };
    var same = canonical(certificate.checks) === canonical(fresh.certificate.checks) &&
      certificate.score === fresh.certificate.score && certificate.verdict === fresh.certificate.verdict;
    return {
      ok: digestOk && same,
      code: digestOk ? (same ? null : "ADEQ-DRIFT") : "ADEQ-DIGEST",
      digest: digestOk, replay: same, fresh: fresh.certificate
    };
  }

  U.Adequacy = {
    schema: SCHEMA, analyze: analyze, verify: verify,
    conservation: conservation, fidelity: fidelity, identifiability: identifiability, loops: loops,
    resolve: resolve, scoreOf: scoreOf, verdictOf: verdictOf, canonical: canonical, fnv: fnv
  };
})(typeof window !== "undefined" ? window : globalThis);
