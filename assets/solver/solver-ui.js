/* Solver Workbench page controller. It owns presentation and orchestration only:
   parsing, numerics and chart primitives stay in solver-core.js and
   solver-charts.js. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var Core = U.SolverCore, Charts = U.SolverCharts;
  var state = { mode: "solve", problem: null, result: null, chart: "convergence", busy: false, engine: "builtin", pins: { A: null, B: null }, incoming: null };
  var tabsApi = null;

    /* v32.2 · the task tab shows what arrived from Synthesis or Mathesis before the
       run, including the envelope checksum, so the numbers can be traced back. */
    function refreshTask() {
      var box = $("solver-task-envelope"), source = $("solver-task-source");
      if (!box) return;
      var pending = state.incoming;
      if (!pending) {
        box.textContent = "No incoming envelope. Open Solver from Synthesis or Mathesis, or paste a model on the Solve tab.";
        if (source) source.textContent = "—";
        return;
      }
      var env = pending.envelope || {};
      var origin = env.origin || {};
      box.textContent = [
        "schema: " + (env.schema || pending.schema || "—"),
        "kind: " + (env.kind || "—"),
        "origin: " + (origin.page || "—") + " → " + (origin.action || "—"),
        "checksum: " + (env.checksum || "—"),
        "expiresAt: " + (env.expiresAt ? new Date(env.expiresAt * 1000).toISOString() : "—"),
        "mode: " + ((pending.meta && pending.meta.mode) || "solve"),
        "text: " + String(pending.text || "").length + " characters"
      ].join("\n");
      if (source) source.textContent = (origin.page || "handoff") + " · " + ((pending.meta && pending.meta.title) || "bank");
    }


  var MODES = {
    solve: { label: "Solve", hint: "Find x from equations and constraints. Linear, nonlinear, square and least-squares systems." },
    optimize: { label: "Optimize", hint: "Minimise or maximise an objective under bounds and constraints. HiGHS handles LP, MIP and convex QP; other objectives use a deterministic SLP trust-region method with a KKT check." },
    simulate: { label: "Simulate", hint: "Integrate d<state>/dt = ... with RK4 or Dormand–Prince 5(4); algebraic aliases are substituted first, and a watchdog bounds the run." },
    estimate: { label: "Estimate", hint: "Fit parameters to two @data series (any names) with Levenberg–Marquardt." },
    analyze: { label: "Analyze", hint: "Solve, then measure rank, conditioning, nullspace, identifiability, sensitivity and multiple roots." },
    explore: { label: "Explore", hint: "Sweep a bounded variable and project an output onto the solution path." }
  };
  var EXAMPLES = {
    solve: [
      { title: "Linear system", text: "x + y = 10\n2*x - y = 2" },
      { title: "Circle ∩ line", text: "x^2 + y^2 = 25\nx - y = 1" },
      { title: "Underdetermined", text: "x + y + z = 6\nx - y = 2" }
    ],
    optimize: [
      { title: "Linear program", text: "maximize 3*x + 2*y\nconstraint x + y <= 10\nx in [0,10]\ny in [0,10]" },
      { title: "Integer knapsack", text: "maximize 5*x + 4*y\nconstraint 6*x + 4*y <= 24\nconstraint x + 2*y <= 6\n@integer x [0,10]\n@integer y [0,10]" },
      { title: "Nonlinear objective", text: "maximize 3*x*y\nconstraint x + y <= 10\nx in [0,10]\ny in [0,10]" },
      { title: "Minimise cost", text: "minimize x^2 + y^2\nconstraint x + y >= 5\nx in [-10,10]\ny in [-10,10]" },
      { title: "Equality constraint", text: "minimize x + y\nconstraint x + y = 4\nx in [0,10]\ny in [0,10]" },
      { title: "Boundary optimum (circle)", text: "maximize 50*P + 22*Q\nconstraint P^2 + Q^2 <= 10000\nconstraint Q - 0.3*P >= 0\nP in [0,100]\nQ in [0,100]" }
    ],
    simulate: [
      { title: "Exponential decay", text: "dydt = -0.4*y\ny(0) = 10\nt in [0,20]\n@dt 0.1" },
      { title: "Logistic growth", text: "dPdt = 0.6*P*(1 - P/100)\nP(0) = 5\nt in [0,30]\n@dt 0.1" },
      { title: "Damped oscillator", text: "dxdt = v\ndvdt = -0.3*v - 2*x\nx(0) = 1\nv(0) = 0\nt in [0,20]\n@dt 0.05" },
      { title: "Swing with an algebraic link", text: "ddelta/dt = w\ndw/dt = (Pm - Pe) / 8.0\nPe = 0.85 + 0.35 * sin(delta)\n@param Pm = 1.0\ndelta(0) = 0.5\nw(0) = 0\nt in [0,10]" }
    ],
    estimate: [
      { title: "Linear fit", text: "y = a*x + b\n@param a = 1\n@param b = 0\n@data x = 0,1,2,3,4\n@data y = 1.1,2.9,5.2,6.8,9.1" },
      { title: "Exponential fit", text: "y = a*exp(-k*x)\n@param a = 5\n@param k = 0.5\n@data x = 0,1,2,3,4,5\n@data y = 5.2,3.1,1.9,1.1,0.7,0.4" },
      { title: "Damped PMU oscillation (t, f)", text: "f = 50 + A * exp(-sigma * t) * cos(w * t)\n@param A = 5\n@param sigma = 0.2\n@param w = 1.2\n@data t = 0,0.5,1,1.5,2,2.5,3\n@data f = 62.1,55.0,50.4,47.0,45.2,44.6,44.9" }
    ],
    analyze: [
      { title: "Two roots", text: "x^2 + y^2 = 25\nx - y = 1" },
      { title: "Rank deficiency", text: "x + y = 4\n2*x + 2*y = 8" }
    ],
    explore: [
      { title: "Linear response", text: "y = a*x\n@param a = 2\nx in [0,10]\n@output y" },
      { title: "Quadratic response", text: "y = a*x^2\n@param a = 0.5\nx in [-5,5]\n@output y" },
      { title: "PV curve with a bifurcation", text: "V * sin(delta) + 0.25 * P_load = 0\nV^2 - V * cos(delta) + 0.1 * P_load = 0\n@param P_load = 0.5\n@sweep P_load in [0.5, 3.2] steps=30\n@output V" }
    ]
  };

  /* A model written for another mode parses into an empty objective, no
     equations, no derivatives or no data series. Running it produced a trivial
     optimum at a bound, so these codes mean "wrong mode", not "bad line". */
  var MODE_MISMATCH = { "objective.empty": 1, "solver.empty": 1, "ode.empty": 1, "estimate.data": 1 };
  function modeMismatch(text, mode) {
    var problem;
    try { problem = Core.parseProblem(text, { mode: mode }); } catch (err) { return null; }
    var hit = (problem.diagnostics || []).filter(function (d) { return d.severity === "error" && MODE_MISMATCH[d.code]; });
    return hit.length ? hit[0] : null;
  }

  function $(id) { return document.getElementById(id); }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function timesOf(result) { return Array.isArray(result && result.times) ? result.times : []; }
  function fmt(v, digits) {
    if (typeof v !== "number" || !isFinite(v)) return "—";
    var a = Math.abs(v);
    if (a === 0) return "0";
    if (a >= 1e5 || a < 1e-3) return v.toExponential(2);
    return v.toFixed(digits == null ? 5 : digits).replace(/0+$/, "").replace(/\.$/, "");
  }
  function setStatus(text, kind) {
    var node = $("solver-status");
    if (!node) return;
    node.textContent = text;
    node.setAttribute("data-kind", kind || "muted");
  }
  function optNumber(id, fallback) {
    var n = Number($(id) && $(id).value);
    return isFinite(n) ? n : fallback;
  }
  function options() {
    return {
      mode: state.mode,
      tolerance: optNumber("solver-tolerance", 1e-8),
      maxIterations: Math.round(optNumber("solver-iterations", 120)),
      starts: Math.round(optNumber("solver-starts", 12)),
      samples: Math.round(optNumber("solver-samples", 24)),
      variable: $("solver-variable") && $("solver-variable").value || undefined,
      output: $("solver-output") && $("solver-output").value || undefined,
      engine: $("solver-engine") && $("solver-engine").value || "builtin",
      enginePolicy: "prefer",
      seed: 0,
      entities: state.entities || [],
      gapTolerance: 1e-6,
      nodeLimit: 100000
    };
  }
  function setEngineState(text, kind) {
    var node = $("solver-engine-state");
    if (!node) return;
    node.textContent = text;
    node.className = "solver-engine-state " + (kind || "");
  }
  function engineLabel(id) {
    if (!id || id === "builtin") return "built-in";
    return id;
  }
  function refreshEngineState() {
    var id = $("solver-engine") && $("solver-engine").value || "builtin";
    state.engine = id;
    /* With the built-in engine selected there is nothing to fetch, so the
       button used to be a silent no-op: a deploy check pressed "Load engine"
       and concluded HiGHS never initialised. Disable it and say why. */
    var loadBtn = $("solver-engine-load");
    if (loadBtn) {
      loadBtn.disabled = id === "builtin";
      loadBtn.title = id === "builtin" ? "The built-in engine needs no loading — choose HiGHS to fetch its payload." : "";
    }
    if (id === "builtin") {
      setEngineState("built-in", "ready");
      var idleHint = $("solver-engine-hint");
      if (idleHint) idleHint.textContent = "built-in engine · nothing to load";
      return;
    }
    var status = U.SolverEngines && U.SolverEngines.status(id);
    if (!status || status.status === "idle") setEngineState("not loaded · " + id, "");
    else if (status.status === "loading") setEngineState("loading · " + id, "busy");
    else if (status.status === "ready") setEngineState("ready · " + id, "ready");
    else setEngineState("unavailable · " + (status.error || id), "error");
  }
  function engineEvidence(id, engine, elapsedMs) {
    var spec = U.SolverEngines && U.SolverEngines.spec && U.SolverEngines.spec(id) || {};
    var hash = String(engine.wasmSha256 || spec.wasmSha256 || "").slice(0, 12);
    var parts = [id, engine.versionString || engine.version || spec.version || ""];
    if (spec.license) parts.push(spec.license);
    if (hash) parts.push("wasm " + hash + "…");
    if (engine.embedded) parts.push("embedded");
    if (elapsedMs >= 0) parts.push(elapsedMs + " ms");
    return parts.filter(Boolean).join(" · ");
  }
  function loadSelectedEngine() {
    var id = $("solver-engine") && $("solver-engine").value || "builtin";
    if (id === "builtin") { setEngineState("built-in", "ready"); return Promise.resolve(); }
    if (!U.SolverEngines) { setEngineState("engine layer not loaded", "error"); return Promise.reject(new Error("engine layer not loaded")); }
    var started = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
    setEngineState("loading · " + id, "busy");
    return U.SolverEngines.load(id).then(function (engine) {
      var elapsed = Math.max(0, Math.round((typeof performance !== "undefined" && performance.now ? performance.now() : Date.now()) - started));
      var evidence = engineEvidence(id, engine, elapsed);
      setEngineState("ready · " + id + " · " + (engine.versionString || engine.version || ""), "ready");
      var hint = $("solver-engine-hint");
      if (hint) hint.textContent = evidence;
      var stateNode = $("solver-engine-state");
      if (stateNode) stateNode.title = evidence;
      setStatus("engine ready · " + id, "ok");
      return engine;
    }).catch(function (err) {
      setEngineState("unavailable · " + (err && err.message || id), "error");
      setStatus("engine unavailable · " + (err && err.message || id), "error");
      throw err;
    });
  }

  function setMode(mode, loadExample) {
    if (!MODES[mode]) return;
    state.mode = mode;
    Array.prototype.forEach.call(document.querySelectorAll("[data-solver-mode]"), function (b) {
      var on = b.getAttribute("data-solver-mode") === mode;
      b.classList.toggle("active", on);
      /* L3 (R-5.6): the mode bar is a tablist — ARIA and roving tabindex follow the mode */
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.setAttribute("tabindex", on ? "0" : "-1");
    });
    var hint = $("solver-mode-hint"); if (hint) hint.textContent = MODES[mode].hint;
    if (!loadExample && state.ready) {
      var stale = $("solver-text") ? modeMismatch($("solver-text").value, mode) : null;
      var fallback = EXAMPLES[mode] || [];
      if (stale && fallback.length) {
        $("solver-text").value = fallback[0].text;
        renderExamples();
        setStatus("mode " + MODES[mode].label + " · example loaded (" + (stale.message || stale.code) + ")", "muted");
        run();
        return;
      }
    }
    if (loadExample) {
      var list = EXAMPLES[mode] || [];
      if (list.length) {
        $("solver-text").value = list[0].text;
        setStatus("example loaded", "muted");
        renderExamples();
        run();
      }
    }
  }
  function renderExamples() {
    var host = $("solver-examples"); if (!host) return;
    var list = EXAMPLES[state.mode] || [];
    host.innerHTML = list.map(function (ex, i) {
      return '<button type="button" class="solver-example" data-example="' + i + '">' + esc(ex.title) + "</button>";
    }).join("");
    Array.prototype.forEach.call(host.querySelectorAll("[data-example]"), function (b) {
      b.addEventListener("click", function () {
        var ex = list[Number(b.getAttribute("data-example"))];
        if (!ex) return;
        $("solver-text").value = ex.text;
        setStatus("example loaded", "muted");
        run();
      });
    });
  }

  function parseAndRun() {
    if (state.busy) return;
    state.busy = true;
    setStatus("parsing · " + state.mode, "busy");
    var runButton = $("solver-run"); if (runButton) runButton.disabled = true;
    var opts = options();
    if (opts.engine && opts.engine !== "builtin") setEngineState("running · " + opts.engine, "busy");
    setTimeout(function () {
      var text = $("solver-text").value;
      var problem;
      try {
        problem = Core.parseProblem(text, opts);
        state.problem = problem;
        populateSelectors(problem);
      } catch (err) {
        state.result = null; renderError(err); setStatus("error", "error");
        state.busy = false; if (runButton) runButton.disabled = false;
        return;
      }
      var wrongMode = (problem.diagnostics || []).filter(function (d) { return d.severity === "error" && MODE_MISMATCH[d.code]; })[0];
      if (wrongMode) {
        /* Leaving the previous numbers on screen next to an error read as if
           they belonged to the rejected model. */
        state.result = null;
        renderError({ message: wrongMode.message || wrongMode.code });
        renderDiagnostics(problem, {});
        setStatus("check diagnostics · " + wrongMode.code, "warn");
        state.busy = false; if (runButton) runButton.disabled = false;
        return;
      }
      var started = performance.now();
      Core.runAsync(problem, opts).then(function (result) {
        result.elapsedMs = Math.round((performance.now() - started) * 10) / 10;
        state.result = result;
        state.engine = result.engine && result.engine.id || opts.engine || "builtin";
        if (state.engine !== "builtin" && !(result.engine && result.engine.fallbackFrom)) {
          var evidence = engineEvidence(state.engine, result.engine || {}, -1);
          var hint = $("solver-engine-hint");
          if (hint) hint.textContent = evidence;
          var stateNode = $("solver-engine-state");
          if (stateNode) stateNode.title = evidence;
        }
        render(problem, result);
        setStatus(result.ok ? (result.status === "solved" ? "solved" : "solved · " + result.status) : "check diagnostics · " + result.status, result.ok ? "ok" : "warn");
        if (result.engine && result.engine.fallbackFrom) setEngineState("fallback · built-in", "busy");
        else if (state.engine === "highs") setEngineState("ready · highs", "ready");
      }).catch(function (err) {
        state.result = null;
        renderError(err);
        setStatus("error · " + (err && err.message || err), "error");
        if (opts.engine && opts.engine !== "builtin") setEngineState("error · " + (err && err.message || opts.engine), "error");
      }).finally(function () {
        state.busy = false;
        if (runButton) runButton.disabled = false;
      });
    }, 20);
  }

  function populateSelectors(problem) {
    var varSel = $("solver-variable"), outSel = $("solver-output");
    if (!varSel || !outSel) return;
    var symbols = (problem.bank && problem.bank.symbols) || {};
    var vars = Object.keys(symbols).filter(function (k) { var s = symbols[k]; return isFinite(s.min) && isFinite(s.max) && s.max > s.min; });
    var outs = Object.keys(symbols).filter(function (k) { return symbols[k].role === "output"; });
    if (!outs.length && state.result && state.result.values) outs = Object.keys(state.result.values).filter(function (k) { return !vars.includes(k); });
    var prevV = varSel.value, prevO = outSel.value;
    varSel.innerHTML = '<option value="">auto</option>' + vars.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + "</option>"; }).join("");
    outSel.innerHTML = '<option value="">auto</option>' + outs.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + "</option>"; }).join("");
    if (vars.includes(prevV)) varSel.value = prevV;
    if (outs.includes(prevO)) outSel.value = prevO;
    if (!varSel.value && problem.sweep && vars.includes(problem.sweep)) varSel.value = problem.sweep;
    if (!outSel.value && problem.output && outs.includes(problem.output)) outSel.value = problem.output;
  }

  function renderError(err) {
    var host = $("solver-verdict"); if (host) host.innerHTML = '<div class="solver-verdict warn"><b>Run failed</b><p>' + esc(err && err.message || err) + "</p></div>";
    ["solver-stats", "solver-solution", "solver-constraints", "solver-duals", "solver-trace", "solver-roots", "solver-metrics", "solver-diagnostics"].forEach(function (id) { var n = $(id); if (n) n.innerHTML = ""; });
    var tabs = $("solver-chart-tabs"); if (tabs) tabs.innerHTML = "";
    if (Charts) Charts.line($("solver-chart"), [], { empty: "no result" });
  }

  function summary(problem, result) {
    if (result.mode === "optimize") return "objective " + fmt(result.objective) + " · " + (result.sense || "min") + " · " + (result.method || "");
    if (result.mode === "simulate") return (result.states || []).length + " state(s) · " + (result.steps || 0) + " steps · " + (result.method || "");
    if (result.mode === "estimate") return "R² " + fmt(result.r2, 4) + " · RMSE " + fmt(result.rmse) + " · " + (result.method || "");
    if (result.mode === "analyze") return "rank " + fmt(result.metrics && result.metrics.rank, 0) + " · condition " + fmt(result.metrics && result.metrics.condition, 4) + " · " + ((result.roots || []).length) + " root(s)";
    if (result.mode === "explore") return (result.series || []).length + " samples · " + (result.variable || "") + " → " + (result.output || "");
    return "residual " + fmt(result.residual) + " · " + (result.unknowns || []).length + " unknown(s) · " + (result.method || "");
  }

  function render(problem, result) {
    var verdict = $("solver-verdict");
    if (verdict) {
      var cls = result.ok ? "ok" : "warn";
      var engine = result.engine && result.engine.id ? '<span class="solver-engine-badge' + (result.mip ? " mip" : "") + '">' + esc(result.engine.id) + " " + esc(result.engine.version || "") + "</span>" : "";
      verdict.innerHTML = '<div class="solver-verdict ' + cls + '"><div class="solver-verdict-head"><span class="solver-badge ' + cls + '">' + esc(result.status || "—") + "</span>" + engine + '<b>' + esc(MODES[result.mode] ? MODES[result.mode].label : result.mode) + '</b><span class="solver-elapsed">' + fmt(result.elapsedMs, 1) + " ms</span></div><p>" + esc(summary(problem, result)) + "</p></div>";
    }
    renderStats(problem, result);
    renderSolution(problem, result);
    renderConstraints(result);
    renderDuals(result);
    renderTrace(result);
    renderRoots(result);
    renderMetrics(problem, result);
    renderCertificate(result);
    renderDiagnostics(problem, result);
    renderMethod(result);
    renderChartTabs(result);
  }

  function certRows(cert) {
    if (!cert) return '<div class="solver-empty">no certificate</div>';
    var head = '<div class="solver-metrics"><dt>verdict</dt><dd>' + esc(cert.verdict) + '</dd><dt>digest</dt><dd class="mono">' + esc(cert.digest) + '</dd><dt>max residual</dt><dd class="mono">' + fmt(cert.maxEquationResidual) + '</dd><dt>constraints</dt><dd>' + esc(cert.constraints.satisfied + "/" + cert.constraints.total) + '</dd><dt>roots</dt><dd>' + esc(cert.roots.count + (cert.roots.unique ? " unique" : " multiple")) + '</dd></div>';
    var rows = (cert.checks || []).map(function (c) {
      return '<div class="solver-diag ' + (c.ok ? "info" : (c.severity === "warn" ? "warn" : "error")) + '"><b>' + esc(c.id) + '</b> ' + esc(c.detail) + '</div>';
    }).join("");
    /* The certificate names the participants it was built on, with the rule
       behind each class, so a reader can contest the class, not just the run. */
    var ents = (cert.entities || []);
    var table = ents.length
      ? '<table class="solver-table"><thead><tr><th>entity</th><th>class</th><th>reason</th></tr></thead><tbody>'
        + ents.map(function (e) {
            return '<tr><td>' + esc(e.name) + '</td><td>' + esc(e["class"]) + '</td><td class="mono">' + esc(e.reason || "—") + '</td></tr>';
          }).join("") + '</tbody></table>'
      : "";
    return head + rows + table;
  }
  function renderCertificate(result) {
    var host = $("solver-certificate"), badge = $("solver-cert-verdict");
    var cert = result && result.certificate;
    if (badge) { badge.textContent = cert ? cert.verdict : "—"; badge.className = "tag " + (cert && cert.ok ? "live" : "warn"); }
    if (host) host.innerHTML = certRows(cert);
  }
  function renderCompare() {
    var host = $("solver-compare"); if (!host) return;
    if (!state.pins.A || !state.pins.B) { host.innerHTML = '<div class="solver-empty">Pin run A and run B to compare values and objective.</div>'; return; }
    var cmp = Core.compare(state.pins.A, state.pins.B);
    var rows = (cmp.rows || []).slice(0, 40).map(function (r) {
      return '<tr><td class="mono">' + esc(r.name) + '</td><td class="mono">' + fmt(r.a) + '</td><td class="mono">' + fmt(r.b) + '</td><td class="mono">' + (r.delta == null ? "—" : (r.delta >= 0 ? "+" : "") + fmt(r.delta)) + '</td><td class="mono">' + (r.relative == null ? "—" : (r.relative * 100).toFixed(1) + "%") + '</td></tr>';
    }).join("");
    host.innerHTML = '<div class="solver-metrics"><dt>A</dt><dd>' + esc(cmp.a.status || "—") + '</dd><dt>B</dt><dd>' + esc(cmp.b.status || "—") + '</dd><dt>max |Δ|</dt><dd class="mono">' + fmt(cmp.maxAbsDelta) + '</dd><dt>changed</dt><dd>' + esc(cmp.changed) + '</dd></div><table class="solver-table"><thead><tr><th>value</th><th>A</th><th>B</th><th>Δ</th><th>Δ%</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  function reportMarkdown() {
    var r = state.result; if (!r) return "";
    var cert = r.certificate || {};
    var lines = ["# U3VE Solver report", "", "- mode: `" + state.mode + "`", "- status: `" + (r.status || "—") + "`", "- engine: `" + ((r.engine && r.engine.id) || "builtin") + " " + ((r.engine && r.engine.version) || "") + "`", "- certificate: `" + (cert.verdict || "—") + "` · digest `" + (cert.digest || "—") + "`", ""];
    if ((cert.entities || []).length) {
      lines.push("## Entities", "", "| entity | class | reason |", "| --- | --- | --- |");
      cert.entities.forEach(function (e) { lines.push("| " + e.name + " | " + e["class"] + " | " + (e.reason || "—") + " |"); });
      lines.push("");
    }
    if (r.mode === "optimize") lines.push("## Objective", "", "`" + fmt(r.objective) + "` (" + (r.sense || "min") + ")", "");
    if (r.values) {
      lines.push("## Values", "", "| name | value |", "|---|---:|");
      Object.keys(r.values).sort().forEach(function (k) { if (isFinite(r.values[k])) lines.push("| " + k + " | " + fmt(r.values[k]) + " |"); });
      lines.push("");
    }
    lines.push("## Certificate checks", "", "| check | ok | detail |", "|---|---|---|");
    (cert.checks || []).forEach(function (c) { lines.push("| " + c.id + " | " + (c.ok ? "yes" : "no") + " | " + String(c.detail || "").replace(/\|/g, "\\|") + " |"); });
    if ((r.diagnostics || []).length) {
      lines.push("", "## Diagnostics", "");
      r.diagnostics.forEach(function (d) { lines.push("- `" + (d.code || d.severity) + "` — " + (d.message || "")); });
    }
    lines.push("", "## Problem", "", "```", $("solver-text").value, "```", "");
    return lines.join("\n");
  }
  function renderMethod(result) {
    var engine = result.engine && result.engine.id || "built-in";
    var lp = $("method-lp"), nlp = $("method-nlp"), eng = $("method-engine");
    if (eng) eng.textContent = engine + (result.engine && result.engine.version ? " " + result.engine.version : "");
    if (lp) lp.textContent = engine === "highs" ? "HiGHS simplex / IPM" : "two-phase simplex";
    if (nlp) nlp.textContent = engine === "highs" ? "HiGHS active-set QP" : "projected penalty";
  }

  function stat(label, value, unit) {
    return '<div class="solver-stat"><span>' + esc(label) + '</span><b>' + esc(value) + (unit ? '<i> · ' + esc(unit) + "</i>" : "") + "</b></div>";
  }
  function renderStats(problem, result) {
    var host = $("solver-stats"); if (!host) return;
    var rows = [];
    if (result.mode === "optimize") {
      rows.push(stat("objective", fmt(result.objective), result.sense));
      rows.push(stat("decisions", (result.names || []).length));
      rows.push(stat("constraints", (result.constraints || []).length));
      rows.push(stat("iterations", result.iterations || 0));
      if (result.kkt) {
        rows.push(stat("active constraints", result.kkt.activeConstraints || 0));
        rows.push(stat("projected gradient", fmt(result.kkt.projectedGradient, 4)));
        rows.push(stat("tangential gradient", fmt(result.kkt.tangentialGradient, 4)));
      }
      if (result.integrality) rows.push(stat("integer violations", result.integrality.violations || 0));
      if (result.engine) rows.push(stat("engine", result.engine.id + " " + (result.engine.version || "")));
      if (result.mip) rows.push(stat("MIP gap", fmt(result.mip.gap), result.mip.nodes != null ? result.mip.nodes + " nodes" : ""));
    } else if (result.mode === "simulate") {
      rows.push(stat("states", (result.states || []).length));
      rows.push(stat("steps", result.steps || 0));
      rows.push(stat("method", result.method || "—"));
      rows.push(stat("rejected", result.rejected || 0));
      if (result.aliases && result.aliases.length) rows.push(stat("algebraic", result.aliases.join(", ")));
      if (result.attempts != null) rows.push(stat("attempts", result.attempts));
    } else if (result.mode === "estimate") {
      rows.push(stat("R²", fmt(result.r2, 4)));
      rows.push(stat("RMSE", fmt(result.rmse)));
      rows.push(stat("params", (result.names || []).length));
      rows.push(stat("iterations", result.iterations || 0));
    } else if (result.mode === "analyze") {
      rows.push(stat("rank", fmt(result.metrics && result.metrics.rank, 0)));
      rows.push(stat("condition", fmt(result.metrics && result.metrics.condition, 4)));
      rows.push(stat("identifiable", result.metrics && result.metrics.identifiable ? "yes" : "no"));
      rows.push(stat("roots", (result.roots || []).length));
    } else if (result.mode === "explore") {
      rows.push(stat("samples", (result.series || []).length));
      rows.push(stat("variable", result.variable || "—"));
      rows.push(stat("output", result.output || "—"));
      rows.push(stat("valid", (result.validSamples == null ? (result.series || []).filter(function (p) { return p.ok; }).length : result.validSamples) + " / " + (result.totalSamples || (result.series || []).length)));
      rows.push(stat("coverage", fmt((result.coverage == null ? 0 : result.coverage) * 100, 1) + "%"));
    } else {
      rows.push(stat("residual", fmt(result.residual)));
      rows.push(stat("unknowns", (result.unknowns || []).length));
      rows.push(stat("constraints", (result.constraints || []).length));
      rows.push(stat("iterations", result.iterations || 0));
    }
    host.innerHTML = rows.join("");
  }

  function renderSolution(problem, result) {
    var host = $("solver-solution"); if (!host) return;
    var rows = [], head = [];
    if (result.mode === "estimate") {
      head = ["parameter", "estimate", "std. error", "±95%"];
      rows = (result.names || []).map(function (k, i) { return [k, fmt(result.params[i], 6), fmt(result.se[i], 5), fmt(result.ci95[i], 5)]; });
    } else if (result.mode === "simulate") {
      head = ["state", "final value", "final derivative"];
      var last = result.series && result.states ? result.states.map(function (s) { return result.series[s][result.series[s].length - 1]; }) : [];
      var dlast = result.derivatives && result.derivatives.length ? result.derivatives[result.derivatives.length - 1] : {};
      rows = (result.states || []).map(function (s, i) { return [s, fmt(last[i]), fmt(dlast[s])]; });
    } else if (result.mode === "optimize") {
      head = ["decision", "value"];
      rows = (result.names || []).map(function (k, i) { return [k, fmt(result.decisions[i])]; });
      rows.push(["objective", fmt(result.objective)]);
    } else if (result.mode === "analyze") {
      var sol = result.solution || {};
      head = ["unknown", "value"];
      rows = (sol.unknowns || []).map(function (k) { return [k, fmt(sol.values[k])]; });
    } else if (result.mode === "explore") {
      head = [result.variable || "x", result.output || "y"];
      rows = (result.series || []).slice(0, 12).map(function (p) { return [fmt(p.x), fmt(p.y)]; });
    } else {
      head = ["symbol", "value"];
      var names = Object.keys(result.values || {}).slice(0, 40);
      if (!names.length) names = result.unknowns || [];
      rows = names.map(function (k) { return [k, fmt(result.values[k])]; });
    }
    if (!rows.length) { host.innerHTML = '<div class="solver-empty">no rows</div>'; return; }
    host.innerHTML = '<table class="solver-table"><thead><tr>' + head.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.map(function (r) { return "<tr>" + r.map(function (v, i) { return "<td" + (i ? ' class="mono"' : "") + ">" + esc(v) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>";
  }

  function renderConstraints(result) {
    var host = $("solver-constraints"); if (!host) return;
    var list = result.constraints || (result.solution && result.solution.constraints) || [];
    if (!list.length) { host.innerHTML = '<div class="solver-empty">no explicit constraints</div>'; return; }
    host.innerHTML = '<table class="solver-table"><thead><tr><th>constraint</th><th>lhs</th><th>rhs</th><th>status</th><th>violation</th></tr></thead><tbody>' + list.map(function (c) {
      return '<tr><td>' + esc(c.id || "—") + '</td><td class="mono">' + fmt(c.lhs) + '</td><td class="mono">' + fmt(c.rhs) + '</td><td><span class="solver-pill ' + (c.ok ? "ok" : "warn") + '">' + (c.ok ? "satisfied" : "violated") + "</span></td><td class=\"mono\">" + fmt(c.violation) + "</td></tr>";
    }).join("") + "</tbody></table>";
  }

  function renderDuals(result) {
    var host = $("solver-duals"); if (!host) return;
    var duals = result.duals, rc = result.reducedCosts, sens = result.sensitivity;
    if (!duals && !rc && !sens) { host.innerHTML = '<div class="solver-empty">duals and sensitivity appear for LP with a HiGHS engine</div>'; return; }
    var rows = [];
    Object.keys(duals || {}).forEach(function (id) { rows.push(["row dual", id, fmt(duals[id])]); });
    Object.keys(rc || {}).forEach(function (id) { rows.push(["reduced cost", id, fmt(rc[id])]); });
    if (sens) {
      (sens.rows || []).forEach(function (r) { rows.push(["row range", r.id, fmt(r.lower) + " … " + fmt(r.upper)]); });
      (sens.columns || []).forEach(function (c) { rows.push(["column range", c.id, fmt(c.lower) + " … " + fmt(c.upper)]); });
    }
    if (!rows.length) { host.innerHTML = '<div class="solver-empty">no dual data</div>'; return; }
    host.innerHTML = '<table class="solver-table"><thead><tr><th>kind</th><th>name</th><th>value</th></tr></thead><tbody>' + rows.slice(0, 60).map(function (r) {
      return "<tr><td>" + esc(r[0]) + '</td><td class="mono">' + esc(r[1]) + '</td><td class="mono">' + esc(r[2]) + "</td></tr>";
    }).join("") + "</tbody></table>";
  }

  function traceValue(t) {
    return t.residual != null ? t.residual : (t.objective != null ? t.objective : t.sse);
  }
  function renderTrace(result) {
    var host = $("solver-trace"); if (!host) return;
    var trace = result.trace || [];
    if (!trace.length) { host.innerHTML = '<div class="solver-empty">no iteration trace</div>'; return; }
    var tail = trace.slice(-18);
    host.innerHTML = '<table class="solver-table"><thead><tr><th>iter</th><th>residual / objective / SSE</th><th>step</th><th>alpha</th></tr></thead><tbody>' + tail.map(function (t) {
      return "<tr><td class=\"mono\">" + esc(t.iteration) + '</td><td class="mono">' + fmt(traceValue(t)) + '</td><td class="mono">' + fmt(t.step) + '</td><td class="mono">' + fmt(t.alpha) + "</td></tr>";
    }).join("") + "</tbody></table>";
  }

  function renderRoots(result) {
    var host = $("solver-roots"); if (!host) return;
    var roots = result.roots || (result.solution && result.solution.roots) || [];
    if (!roots.length) { host.innerHTML = '<div class="solver-empty">no distinct roots collected</div>'; return; }
    var names = Object.keys(roots[0].values || {});
    host.innerHTML = '<table class="solver-table"><thead><tr><th>#</th>' + names.map(function (k) { return "<th>" + esc(k) + "</th>"; }).join("") + '<th>residual</th></tr></thead><tbody>' + roots.map(function (r, i) {
      return "<tr><td>" + (i + 1) + "</td>" + names.map(function (k) { return '<td class="mono">' + fmt(r.values[k]) + "</td>"; }).join("") + '<td class="mono">' + fmt(r.residual) + "</td></tr>";
    }).join("") + "</tbody></table>";
  }

  function renderMetrics(problem, result) {
    var host = $("solver-metrics"); if (!host) return;
    var m = result.metrics || {};
    var rows = [
      ["mode", result.mode], ["status", result.status], ["method", result.method || (result.solution && result.solution.method) || "—"],
      ["engine", result.engine ? result.engine.id + " " + (result.engine.version || "") : "built-in"],
      ["elapsed", fmt(result.elapsedMs, 1) + " ms"]
    ];
    if (m.rank != null) rows.push(["rank", m.rank]);
    if (m.condition != null) rows.push(["condition", fmt(m.condition, 5)]);
    if (m.identifiable != null) rows.push(["identifiable", m.identifiable ? "yes" : "no"]);
    if (result.mip) { rows.push(["mip gap", fmt(result.mip.gap)]); rows.push(["mip bound", fmt(result.mip.bound)]); rows.push(["mip nodes", result.mip.nodes == null ? "—" : result.mip.nodes]); }
    if (result.integrality) rows.push(["integer violations", result.integrality.violations]);
    if (result.residual != null) rows.push(["residual", fmt(result.residual)]);
    if (result.solution && result.solution.residual != null) rows.push(["solution residual", fmt(result.solution.residual)]);
    host.innerHTML = '<dl class="solver-metrics">' + rows.map(function (r) { return "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd>"; }).join("") + "</dl>";
  }

  function renderDiagnostics(problem, result) {
    var host = $("solver-diagnostics"); if (!host) return;
    var list = (problem.diagnostics || []).concat(result.diagnostics || []);
    if (!list.length) { host.innerHTML = '<div class="solver-empty">no diagnostics</div>'; return; }
    host.innerHTML = list.map(function (d) { return '<div class="solver-diag ' + esc(d.severity || "info") + '"><b>' + esc(d.code || d.severity) + "</b> " + esc(d.message || "") + "</div>"; }).join("");
  }

  function chartTabsFor(result) {
    var tabs = [];
    if (result.trace && result.trace.length) tabs.push(["convergence", "Convergence"]);
    if (result.equationResiduals && result.equationResiduals.length) tabs.push(["residuals", "Residuals"]);
    if (["solve","analyze"].includes(result.mode)) {
      if ((result.roots || (result.solution && result.solution.roots) || []).length) tabs.push(["roots", "Root map"]);
      if ((result.sensitivity || []).length) tabs.push(["sensitivity", "Sensitivity"]);
    }
    if (result.mode === "optimize") tabs.push(["landscape", "Objective landscape"]);
    if (result.mode === "simulate") { tabs.push(["series", "Time series"]); tabs.push(["phase", "Phase portrait"]); tabs.push(["derivatives", "Derivatives"]); }
    if (result.mode === "estimate") { tabs.push(["fit", "Fit"]); tabs.push(["residuals", "Residuals"]); }
    if (result.mode === "explore") tabs.push(["sweep", "Sweep"]);
    if ((result.constraints || []).length) tabs.push(["constraints", "Constraint activity"]);
    if (result.duals || result.reducedCosts) tabs.push(["duals", "Duals"]);
    return tabs;
  }
  /* L3 (R-5.6): the chart tabs are rebuilt on every run, so the key handler lives on
     the host (which survives the innerHTML swap). */
  function bindChartTabKeys(host) {
    if (!host || host._keysBound) return;
    host._keysBound = true;
    host.addEventListener("keydown", function (ev) {
      var list = Array.prototype.slice.call(host.querySelectorAll("[data-chart]"));
      var at = list.indexOf(document.activeElement);
      if (at < 0) return;
      var next = null;
      if (ev.key === "ArrowRight") next = list[(at + 1) % list.length];
      else if (ev.key === "ArrowLeft") next = list[(at - 1 + list.length) % list.length];
      else if (ev.key === "Home") next = list[0];
      else if (ev.key === "End") next = list[list.length - 1];
      if (!next) return;
      ev.preventDefault();
      state.chart = next.getAttribute("data-chart");
      renderChartTabs(state.result);
      var again = host.querySelector('[data-chart="' + state.chart + '"]');
      if (again && again.focus) again.focus();
    });
  }

  function renderChartTabs(result) {
    var host = $("solver-chart-tabs"); if (!host) return;
    var tabs = chartTabsFor(result);
    if (!tabs.length) { host.innerHTML = ""; drawChart(); return; }
    if (!tabs.some(function (t) { return t[0] === state.chart; })) state.chart = tabs[0][0];
    host.innerHTML = tabs.map(function (t) {
      var on = state.chart === t[0];
      return '<button type="button" data-chart="' + t[0] + '" role="tab" aria-selected="' + (on ? "true" : "false") +
        '" tabindex="' + (on ? "0" : "-1") + '" class="' + (on ? "active" : "") + '">' + esc(t[1]) + "</button>";
    }).join("");
    Array.prototype.forEach.call(host.querySelectorAll("[data-chart]"), function (b) {
      b.addEventListener("click", function () { state.chart = b.getAttribute("data-chart"); renderChartTabs(result); drawChart(); });
    });
    bindChartTabKeys(host);
    drawChart();
  }

  function drawChart() {
    var canvas = $("solver-chart"), note = $("solver-chart-note");
    if (!canvas || !Charts) return;
    var result = state.result, problem = state.problem;
    if (!result) { Charts.line(canvas, [], { empty: "run a model" }); return; }
    var c = state.chart;
    if (c === "convergence") {
      var trace = result.trace || [];
      Charts.line(canvas, [{ label: "residual / merit / SSE", color: Charts.colors.cyan, points: trace.map(function (t) { return { x: t.iteration, y: traceValue(t) != null ? Math.abs(traceValue(t)) : Math.abs(t.merit || 0) }; }) }], { title: "convergence", logY: true });
      if (note) note.textContent = "Residual or merit against iteration. A flat line at the floor is convergence; a rising line is divergence.";
    } else if (c === "residuals") {
      var rs = result.equationResiduals || (result.residuals ? result.residuals.map(function (v, i) { return { label: "r" + (i + 1), residual: v }; }) : []);
      Charts.bars(canvas, rs.map(function (r) { return r.label || r.id; }), rs.map(function (r) { return r.residual; }), { title: "equation residuals", color: Charts.colors.amber });
      if (note) note.textContent = "Signed residual per equation. Bars near zero are satisfied; the largest bar is the next thing to fix.";
    } else if (c === "sensitivity") {
      Charts.bars(canvas, (result.sensitivity || []).map(function (s) { return s.parameter; }), (result.sensitivity || []).map(function (s) { return s.delta; }), { title: "max output change per 1% parameter change", color: Charts.colors.green });
      if (note) note.textContent = "A finite-difference sensitivity probe: larger bars mean the solution depends more strongly on that parameter.";
    } else if (c === "roots") {
      var roots = result.roots || (result.solution && result.solution.roots) || [];
      var names = roots.length ? Object.keys(roots[0].values) : [];
      var pts = roots.map(function (r, i) { return { x: r.values[names[0]], y: names[1] ? r.values[names[1]] : 0, label: "#" + (i + 1) }; });
      Charts.scatter(canvas, pts, { title: names.length > 1 ? names[0] + " × " + names[1] : "root", empty: "no roots" });
      if (note) note.textContent = "Distinct roots reached from deterministic starts. Multiple dots mean the model is not uniquely invertible.";
    } else if (c === "landscape") {
      var land = Core.landscape(problem, { samples: optNumber("solver-samples", 24) });
      if (land.ok) Charts.heatmap(canvas, land.grid, { title: (land.output || "objective") + " over " + land.x + (land.y ? " × " + land.y : "") });
      else Charts.line(canvas, [], { empty: land.diagnostics && land.diagnostics[0] ? land.diagnostics[0].message : "no landscape" });
      if (note) note.textContent = "Objective or output over two bounded variables. Bright cells are high values; the optimum should sit at the brightest or darkest corner depending on sense.";
    } else if (c === "fit") {
      var xs = result.x || [], ys = result.y || [], fit = result.fit || [];
      Charts.line(canvas, [
        { label: "data", color: Charts.colors.pink, points: xs.map(function (x, i) { return { x: x, y: ys[i] }; }), dots: true },
        { label: "fit", color: Charts.colors.cyan, points: xs.map(function (x, i) { return { x: x, y: fit[i] }; }) }
      ], { title: "observations and fitted model" });
      if (note) note.textContent = "Pink dots are observations; the cyan line is the fitted model. The residual plot shows what the fit misses.";
    } else if (c === "series") {
      var series = (result.states || []).map(function (s, i) {
        return { label: s, color: [Charts.colors.cyan, Charts.colors.amber, Charts.colors.green, Charts.colors.pink][i % 4], points: timesOf(result).map(function (t, j) { return { x: t, y: result.series[s][j] }; }) };
      });
      Charts.line(canvas, series, { title: "state trajectories" });
      if (note) note.textContent = "State trajectories over time. The integrator adapts its step; the series is sampled on the accepted grid.";
    } else if (c === "phase") {
      var st = result.states || [];
      var pts2 = timesOf(result).map(function (_, j) { return { x: result.series[st[0]][j], y: st[1] ? result.series[st[1]][j] : result.derivatives[j][st[0]] }; });
      Charts.phase(canvas, pts2, { title: (st[0] || "x") + " × " + (st[1] || "dx/dt"), });
      if (note) note.textContent = "Phase portrait: start is green, end is pink. Closed loops indicate oscillation; a spiral indicates damping.";
    } else if (c === "derivatives") {
      var ds = (result.states || []).map(function (s, i) {
        return { label: "d" + s + "/dt", color: [Charts.colors.amber, Charts.colors.violet, Charts.colors.green][i % 3], points: timesOf(result).map(function (t, j) { return { x: t, y: result.derivatives[j][s] }; }) };
      });
      Charts.line(canvas, ds, { title: "derivative field along the trajectory" });
      if (note) note.textContent = "The derivative that drives each state. Zero crossings are equilibria; sign changes show direction reversals.";
    } else if (c === "sweep") {
      Charts.line(canvas, [{ label: (result.output || "output") + " vs " + (result.variable || "x"), color: Charts.colors.cyan, points: (result.series || []).map(function (p) { return { x: p.x, y: p.y }; }), dots: true }], { title: "solution sweep", spanGaps: false });
      if (note) note.textContent = "Each point re-solves the bank at a fixed value of the swept variable. The line breaks where no real solution exists (" + (result.validSamples == null ? (result.series || []).filter(function (p) { return p.ok; }).length : result.validSamples) + " of " + (result.totalSamples || (result.series || []).length) + " samples valid).";
    } else if (c === "constraints") {
      var cs = result.constraints || [];
      Charts.bars(canvas, cs.map(function (x) { return x.id; }), cs.map(function (x) { return x.violation || 0; }), { title: "constraint violation", color: Charts.colors.pink });
      if (note) note.textContent = "Violation magnitude per constraint. Zero is satisfied; the active rows are the ones shaping the answer.";
    } else if (c === "duals") {
      var dk = Object.keys(result.duals || {});
      Charts.bars(canvas, dk, dk.map(function (k) { return result.duals[k]; }), { title: "row duals", color: Charts.colors.green });
      if (note) note.textContent = "Shadow prices from the HiGHS basis. A dual is the marginal objective change for one unit of the row's right-hand side.";
    }
  }

  function exportJson() {
    if (!state.result) return;
    var payload = { schema: "u3ve.solver.export/1.1", generated: new Date().toISOString(), mode: state.mode, text: $("solver-text").value, result: state.result, certificate: state.result.certificate || null };
    var text = JSON.stringify(payload, function (k, v) { return typeof v === "number" && !isFinite(v) ? null : v; }, 2);
    var blob = new Blob([text], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "u3ve-solver-" + state.mode + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function copyJson() {
    if (!state.result) return;
    var text = JSON.stringify({ mode: state.mode, result: state.result }, function (k, v) { return typeof v === "number" && !isFinite(v) ? null : v; }, 2);
    U.copyText(text).then(function (ok) {
      setStatus(ok ? "result copied" : "clipboard unavailable — use Export result JSON",
                ok ? "ok" : "warn");
    });
  }

  function bankToText(bank) {
    var lines = [];
    Object.keys(bank.symbols || {}).forEach(function (k) {
      var s = bank.symbols[k];
      if (s.kind === "binary") lines.push("@binary " + k + (isFinite(s.min) && isFinite(s.max) ? " [" + s.min + ", " + s.max + "]" : ""));
      else if (s.kind === "integer") lines.push("@integer " + k + (isFinite(s.min) && isFinite(s.max) ? " [" + s.min + ", " + s.max + "]" : ""));
      else if (s.role === "independent" && isFinite(s.min) && isFinite(s.max)) lines.push(k + " in [" + s.min + ", " + s.max + "]");
      else if (s.role === "parameter") lines.push("@param " + k + " = " + (isFinite(s.value) ? s.value : 1) + (isFinite(s.min) && isFinite(s.max) ? " [" + s.min + ", " + s.max + "]" : ""));
      else if (s.role === "constant" && isFinite(s.value)) lines.push(k + " = " + s.value);
    });
    (bank.equations || []).forEach(function (e) { if (e.lhs && e.rhs) lines.push(e.lhs + " = " + e.rhs); });
    (bank.constraints || []).forEach(function (c) { if (c.lhs && c.rhs) lines.push("constraint " + c.lhs + " " + c.op + " " + c.rhs); });
    return lines.join("\n");
  }
  function importFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var obj = JSON.parse(String(reader.result || ""));
        var bank = obj.bank || obj;
        if (obj.phases && obj.phases.model && obj.phases.model.equations) bank = obj.phases.model.equations.bank;
        if (!bank || !bank.symbols || !bank.equations) throw new Error("No u3ve bank found in this JSON.");
        $("solver-text").value = bankToText(bank);
        setMode("solve", false);
        setStatus("bank imported", "ok");
        run();
      } catch (err) { setStatus("import failed · " + (err.message || err), "error"); }
    };
    reader.readAsText(file);
  }

  function bind() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-solver-mode]"), function (b) {
      b.addEventListener("click", function () { setMode(b.getAttribute("data-solver-mode"), false); });
    });
    /* L3 (R-5.6): the mode bar is a tablist, so arrows move the selection like click */
    var modesBar = $("solver-modes");
    if (modesBar) modesBar.addEventListener("keydown", function (ev) {
      var list = Array.prototype.slice.call(modesBar.querySelectorAll("[data-solver-mode]"));
      var at = list.indexOf(document.activeElement);
      if (at < 0) return;
      var next = null;
      if (ev.key === "ArrowRight") next = list[(at + 1) % list.length];
      else if (ev.key === "ArrowLeft") next = list[(at - 1 + list.length) % list.length];
      else if (ev.key === "Home") next = list[0];
      else if (ev.key === "End") next = list[list.length - 1];
      if (!next) return;
      ev.preventDefault();
      setMode(next.getAttribute("data-solver-mode"), false);
      if (next.focus) next.focus();
    });
    $("solver-run").addEventListener("click", parseAndRun);
    $("solver-example").addEventListener("click", function () {
      var list = EXAMPLES[state.mode] || [];
      if (list.length) { $("solver-text").value = list[0].text; run(); }
    });
    $("solver-clear").addEventListener("click", function () { $("solver-text").value = ""; state.result = null; state.problem = null; renderError(new Error("cleared")); setStatus("cleared", "muted"); });
    $("solver-export").addEventListener("click", exportJson);
    $("solver-copy").addEventListener("click", copyJson);
    if ($("solver-verify")) $("solver-verify").addEventListener("click", function () {
      if (!state.result || !state.problem) { setStatus("run a model first", "warn"); return; }
      var check = Core.verify(state.problem, state.result);
      state.result.certificate = check.certificate;
      renderCertificate(state.result);
      setStatus(check.ok ? "certificate verified · " + check.certificate.digest : "certificate rejected", check.ok ? "ok" : "error");
    });
    if ($("solver-pin-a")) $("solver-pin-a").addEventListener("click", function () { if (state.result) { state.pins.A = state.result; renderCompare(); setStatus("pinned A", "ok"); } });
    if ($("solver-pin-b")) $("solver-pin-b").addEventListener("click", function () { if (state.result) { state.pins.B = state.result; renderCompare(); setStatus("pinned B", "ok"); } });
    if ($("solver-report")) $("solver-report").addEventListener("click", function () {
      var text = reportMarkdown(); if (!text) return;
      var blob = new Blob([text], { type: "text/markdown" }); var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "u3ve-solver-report.md"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
    if ($("solver-return-workbench")) $("solver-return-workbench").addEventListener("click", returnToWorkbench);
    if ($("solver-return")) $("solver-return").addEventListener("click", function () {
      if (!state.result) { setStatus("run the solver before returning a result", "warn"); return; }
      if (!U.Handoff) { setStatus("handoff layer is not loaded", "error"); return; }
      var payload = { schema: "u3ve.solver.report/1.0", text: $("solver-text").value,
                      result: state.result, journal: [], meta: { source: "solver", mode: state.mode } };
      var sealed = U.Handoff.seal("report", payload, {
        origin: { page: "solver", action: "return-to-mathesis" }, tier: "B"
      });
      if (!sealed.ok) { setStatus(sealed.message || sealed.code, "error"); return; }
      try { localStorage.setItem("u3ve.handoff.evidence", JSON.stringify(sealed.envelope)); }
      catch (e) { setStatus("localStorage is unavailable", "error"); return; }
      location.href = "mathesis.html?from=solver";
    });
    $("solver-import").addEventListener("click", function () { $("solver-file").click(); });
    $("solver-file").addEventListener("change", function (e) { importFile(e.target.files && e.target.files[0]); e.target.value = ""; });
    $("solver-text").addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); parseAndRun(); } });
    ["solver-variable", "solver-output"].forEach(function (id) { var n = $(id); if (n) n.addEventListener("change", function () { if (state.problem) run(); }); });
    if ($("solver-engine")) $("solver-engine").addEventListener("change", function () { refreshEngineState(); });
    if ($("solver-engine-load")) $("solver-engine-load").addEventListener("click", function () { loadSelectedEngine().catch(function () {}); });
    if ($("solver-task-accept")) $("solver-task-accept").addEventListener("click", function () {
      if (tabsApi) tabsApi.show("run");
      run();
    });
    if ($("solver-task-import")) $("solver-task-import").addEventListener("click", function () {
      var source = $("solver-import");
      if (source) source.click();
    });
    if ($("solver-task-clear")) $("solver-task-clear").addEventListener("click", function () {
      state.incoming = null;
      refreshTask();
    });
    global.addEventListener("resize", function () { if (state.result) drawChart(); });
  }

  /* v32.5 §2.1 (SOLV-OUT-01): push the solved flows back to the Workbench so
     the graph can paint the Netcongestie overlay. Same local slot pattern as
     every other handoff; the project id comes from the envelope Workbench
     offered (meta.projectId) or from the last workbench handoff journal. */
  function returnUrl(meta) {
    return "workbench.html?from=solver&return=1" + (meta.projectId ? "&project=" + encodeURIComponent(meta.projectId) : "");
  }
  function returnToWorkbench() {
    if (!state.result || !state.problem) { setStatus("run the solver before returning a result", "warn"); return; }
    if (!U.SolverReturn || !U.SolverCore || !U.SolverCore.valuesOf) { setStatus("return channel is not loaded", "error"); return; }
    var values = U.SolverCore.valuesOf(state.problem, state.result);
    if (!Object.keys(values).length) { setStatus("the result carries no values to return", "warn"); return; }
    var meta = (state.incoming && state.incoming.meta) || {};
    var offered = U.SolverReturn.offer({
      projectId: meta.projectId || null, project: meta.project || meta.title || null,
      values: values, mode: state.mode, status: state.result.status,
      text: $("solver-text") ? $("solver-text").value : ""
    });
    if (!offered.ok) { setStatus("return refused: " + (offered.message || "storage"), "error"); return; }
    setStatus("solution returned to Workbench · " + Object.keys(values).length + " value(s)", "ok");
    location.href = returnUrl(meta);
  }

  function run() { parseAndRun(); }

  function init() {
    if (!Core || !Charts) { setStatus("solver modules failed to load", "error"); return; }
    bind();
    if (U.Tabs) {
      tabsApi = U.Tabs.init({
        bar: $("solver-tabs"),
        panels: Array.prototype.slice.call(document.querySelectorAll("[data-tab-panel]")),
        key: "u3ve.solver.tab",
        storage: localStorage,
        onChange: function (id) { if (id === "task") refreshTask(); }
      });
      if (state.incoming && tabsApi) tabsApi.show("task");
    }
    refreshTask();
    var qp = null;
    try { qp = new URLSearchParams(location.search); } catch (e) {}
    var pending = U.SolverHandoff ? U.SolverHandoff.consume() : null;
    state.incoming = pending || null;
    var wantedMode = pending && pending.meta && pending.meta.mode || (qp && qp.get("mode"));
    if (wantedMode && MODES[wantedMode]) {
      setMode(wantedMode, false);
      $("solver-text").value = (pending && pending.text) || (EXAMPLES[wantedMode] && EXAMPLES[wantedMode][0] && EXAMPLES[wantedMode][0].text) || "";
    } else {
      setMode("solve", false);
      $("solver-text").value = (pending && pending.text) || EXAMPLES.solve[0].text;
    }
    if (pending) {
      if (pending.meta && Array.isArray(pending.meta.entities)) state.entities = pending.meta.entities;
      var nodeLabel = pending.meta && pending.meta.node ? " · node " + pending.meta.node : "";
      setStatus("model received · " + ((pending.meta && pending.meta.title) || "handoff") + nodeLabel + " · review and press Run", "ok");
    }
    var wanted = pending && pending.meta && pending.meta.engine || (qp && qp.get("engine"));
    if (wanted && $("solver-engine") && document.querySelector('#solver-engine option[value="' + wanted + '"]')) $("solver-engine").value = wanted;
    renderExamples();
    refreshEngineState();
    if (U.SolverEngines) {
      U.SolverEngines.loadRegistry().then(function () {
        var spec = U.SolverEngines.spec("highs");
        if (spec) {
          var opt = document.querySelector('#solver-engine option[value="highs"]');
          if (opt) opt.textContent = "HiGHS " + spec.version + " · " + Math.round(spec.sizeBytes / 1048576) + " MiB · LP/MIP/QP";
        }
        refreshEngineState();
      }).catch(function () {});
    }
    state.ready = true;
    if (!pending) run();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(typeof window !== "undefined" ? window : globalThis);
