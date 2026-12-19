/* U3VE synthesis diagnosis (v14).
   One call, one honest answer to: "the bank is built — why does it not solve,
   and what exactly would make it solve?"

   It composes three independent layers and never mixes their verdicts:

     ingest layer   — what fraction of the formula source actually entered the bank (LaTeX coverage)
     structural     — Dulmage–Mendelsohn over equations vs unknowns: under/over/determined, and the
                      named list of unknowns that have no defining equation and no value
     numerical      — Jacobian rank over candidate parameters against the data in scope: which
                      parameters are identifiable, which are only weakly constrained, which are invisible

   Determinism: pure functions of (bank, data). No randomness, no network, no eval. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function uniq(a) { var o = Object.create(null), out = []; (a || []).forEach(function (x) { if (x != null && !o[x]) { o[x] = 1; out.push(x); } }); return out; }
  /* A Mathesis @data row arrives as obs_<symbol>. Synthesis must bind it to
     <symbol>, not to the synthetic id, or the target equation never sees it. */
  function datasetSymbol(row) {
    if (!row) return "";
    if (row.symbol) return String(row.symbol);
    if (row.target) return String(row.target);
    var id = String(row.id || "");
    return /^obs_/.test(id) ? id.slice(4) : "";
  }

  /* Candidates for estimation: declared parameters without a value, plus symbols that appear
     only on one side of one equation (a classic signature of a hidden coefficient). */
  /* A candidate is a symbol the model still needs an answer for: a declared parameter that
     was never GIVEN a value. Reading `value` instead of `given` re-introduces the v13 bug
     where defaults looked like measurements. */
  function parameterCandidates(bank, fed) {
    var out = [];
    Object.keys(bank.symbols || {}).forEach(function (k) {
      var s = bank.symbols[k];
      if (!s || s.given === true) return;
      if (s.role === "parameter" || s.role === "unknown") out.push(k);
    });
    return uniq(out);
  }

  /* Data in scope that can feed index↔series binding. A bank dataset arrives in the engine
     shape ({ id, title, x, series: [{ data }] }) or as a raw series row ({ symbol, values });
     both must reach the scope, otherwise identifiability judges a model with no data. */
  function seriesScope(bank, series) {
    var sc = Object.create(null);
    Object.keys(bank.symbols || {}).forEach(function (k) {
      var s = bank.symbols[k];
      if (s && s.given && s.value != null && isFinite(Number(s.value))) sc[k] = Number(s.value);
    });
    [].concat(series || [], bank.datasets || []).forEach(function (row) {
      if (!row) return;
      var vals = Array.isArray(row.values) ? row.values
        : (Array.isArray(row.series) && row.series[0] && Array.isArray(row.series[0].data) ? row.series[0].data : null);
      if (!vals) return;
      var dsym = datasetSymbol(row);
      var base = row.base || (dsym ? (U.Bindings && U.Bindings.baseOf ? U.Bindings.baseOf(dsym) : String(dsym).split("_")[0]) : "") ||
        (row.id ? String(row.id) : "");
      if (!base) return;
      var idx = row.index || "t";
      var sym = dsym || (base + "_" + idx);
      if (sc[sym] && sc[sym].__series) return;
      var start = row.start != null ? row.start : (Array.isArray(row.x) && row.x.length ? Number(row.x[0]) : 0);
      /* x carries the axis: without it a law y = f(x) cannot be unrolled row by row. */
      sc[sym] = { __series: true, base: base, index: idx, values: vals,
        x: Array.isArray(row.x) ? row.x.slice(0, vals.length) : null,
        start: isFinite(Number(start)) ? Number(start) : 0 };
    });
    return sc;
  }

  /* Symbols the data already supplies — they are inputs to the fit, not its unknowns. */
  function fedSymbols(bank) {
    var fed = Object.create(null);
    var B = U.Bindings;
    (bank.datasets || []).forEach(function (d) {
      if (!d) return;
      var vals = B && B.valuesOf ? B.valuesOf(d) : d.values;
      if (!Array.isArray(vals)) return;
      var idx = d.index || "t";
      var dsym = datasetSymbol(d);
      if (dsym) fed[dsym] = 1;
      var base = d.base || (dsym ? String(dsym).split("_")[0] : (d.id ? String(d.id) : ""));
      if (base) { fed[String(base) + "_" + idx] = 1; }
    });
    return fed;
  }

  function report(bank, opts) {
    opts = opts || {};
    var out = { schema: "u3ve.diagnose/1.0", ok: true, layers: {}, order: [] };
    if (!bank || !bank.equations) { out.ok = false; out.error = "bank required"; return out; }

    /* ---- 1. ingest layer -------------------------------------------------- */
    var latexItems = (opts.texItems || []).filter(function (x) { return x && x.tex; });
    if (latexItems.length && U.IngestLatex) {
      try { out.layers.ingest = U.IngestLatex.audit(latexItems); out.order.push("ingest"); }
      catch (e) { out.layers.ingest = { error: String(e.message || e).slice(0, 120) }; }
    }

    /* ---- 2. structural layer --------------------------------------------- */
    if (U.ModelGraph) {
      try {
        var g = U.ModelGraph.analyzeBank(bank, { values: opts.values });
        out.layers.structure = {
          equations: g.equations,
          unknowns: g.unknowns,
          matched: g.matched,
          square: g.square,
          verdict: g.gap.verdict,
          summary: g.gap.summary,
          missing: g.gap.unknownsWithoutValue,
          redundant: g.gap.redundantEquations,
          blocks: g.blocks.filter(function (b) { return b.size > 1; }).length,
          blocks_total: g.blocks.length
        };
        out.order.push("structure");
      } catch (e) {
        out.layers.structure = { error: String(e.message || e).slice(0, 160) };
      }
    }

    /* ---- 3. numerical layer ---------------------------------------------- */
    if (U.ModelGraph && U.ModelGraph.estimate) {
      var fed = fedSymbols(bank);
      var names = opts.parameters || parameterCandidates(bank, fed);
      if (names.length) {
        try {
          var sc = seriesScope(bank, opts.series);
          Object.keys(opts.scope || {}).forEach(function (k) { sc[k] = opts.scope[k]; });
          var id = U.ModelGraph.estimate(bank, { parameters: names, start: opts.start, scope: sc, jacobian: opts.jacobian, identifiability: opts.identifiability });
          out.layers.identifiability = id;
          out.order.push("identifiability");
        } catch (e) {
          out.layers.identifiability = { error: String(e.message || e).slice(0, 160) };
        }
      } else {
        out.layers.identifiability = { skipped: "no candidate parameters in scope", parameters: 0 };
      }
    }

    /* ---- 4. the solution itself ------------------------------------------
       "Build the system, then find the solution in it": the verdicts above are only useful
       once the numbers are produced too. The fit is reported with its identifiability gate,
       so an unidentifiable answer can never be displayed as if it were a solution. */
    if (U.ModelGraph && U.ModelGraph.leastSquares) {
      var fitNames = opts.parameters || parameterCandidates(bank, fed);
      var idl = out.layers.identifiability || {};
      /* A fit is a numeric service, not a proof: 179 free parameters over a whole-atlas
         bank is a computation the UI must not start synchronously. Refuse it by name
         instead of freezing the page, and let the caller narrow the scope. */
      var fitLimit = opts.maxFitParameters == null ? 24 : Math.max(1, opts.maxFitParameters | 0);
      if (fitNames.length > fitLimit) {
        out.layers.fit = { skipped: "parameter-budget", parameters: fitNames.length, limit: fitLimit,
          why: "a fit over " + fitNames.length + " candidate parameters would block the page; narrow the bank or pass maxFitParameters" };
        out.order.push("fit");
      } else if (fitNames.length && !idl.error && idl.verdict && idl.verdict !== "no-data") {
        try {
          var fitScope = seriesScope(bank, opts.series);
          Object.keys(opts.scope || {}).forEach(function (k) { fitScope[k] = opts.scope[k]; });
          var fit = U.ModelGraph.leastSquares(bank, { parameters: fitNames, start: opts.start, scope: fitScope, iterations: opts.iterations });
          /* leastSquares returns parameters as a map and parameterNames as the ordered list */
          var order = fit.parameterNames || Object.keys(fit.fit || {});
          var values = order.map(function (n) { return { symbol: n, value: fit.fit ? fit.fit[n] : null }; });
          out.layers.fit = {
            ok: !!fit.ok, converged: !!fit.converged, trusted: !!fit.trusted,
            rmse: fit.rmse, iterations: fit.iterations,
            parameters: order.slice(), values: values,
            residuals: fit.residuals || 0, rows_used: fit.rows_used || 0,
            coverage: fit.coverage == null ? null : fit.coverage,
            coverage_note: fit.coverage_note || null, summary: fit.summary || null,
            plan: fit.plan || null, verdict: idl.verdict, why: fit.why || null
          };
          out.order.push("fit");
        } catch (e) {
          out.layers.fit = { error: String(e.message || e).slice(0, 160) };
        }
      }
    }

    /* ---- 4b. are the measurements actually plugged into a formula? -------
       This is the most common atlas failure: the node has series, the node has
       equations, and the two never meet. A bank like that is silently unsolvable
       against its own data, and every other verdict stays green while it is. */
    try {
      var used = Object.create(null);
      (bank.equations || []).concat(bank.constraints || []).forEach(function (e) {
        (e.vars || []).forEach(function (v) { used[v] = 1; });
        if (e.target) used[e.target] = 1;
        if (e.lhs && /^[A-Za-z_]\w*$/.test(String(e.lhs).trim())) used[String(e.lhs).trim()] = 1;
      });
      var withData = 0, dangling = [];
      (bank.datasets || []).forEach(function (row) {
        if (!row) return;
        var vals = U.Bindings && U.Bindings.valuesOf ? U.Bindings.valuesOf(row) : row.values;
        if (!Array.isArray(vals) || !vals.some(function (v) { return v != null; })) return;
        withData++;
        var dsym = datasetSymbol(row);
        var syms = [dsym, row.symbol, row.base, row.base && row.index ? row.base + "_" + row.index : null];
        if (!syms.some(function (sym) { return sym && used[sym]; })) dangling.push(row.id);
      });
      out.layers.data = { datasets: (bank.datasets || []).length, with_values: withData,
                          unreferenced: dangling };
      out.order.push("data");
    } catch (e) {
      out.layers.data = { error: String(e.message || e).slice(0, 160) };
    }

    /* ---- 5. the determined part, actually computed ------------------------
       Structure says a system is solvable, identifiability says the parameters are pinned, the fit
       returns numbers for them — and none of that answers the school-task question "so what is d?".
       Propagation walks the equations that have exactly one open symbol, evaluates them and reports
       the values it could derive, the conflicts where two derivations disagree, and the symbols that
       are still open WITH THE REASON. A bank can be certified and still never produce an answer, and
       that was invisible: an atlas node declaring Q = m·c·ΔT with m, c, ΔT given used to show green
       verdicts and no number. */
    if (U.Propagation && U.Propagation.run) {
      try {
        /* Diagnose the bank at its declared operating point: axis/parameter
           defaults are inputs for the explicit pass, exactly as they are for
           the grid sampler. Without this an acyclic chain is mislabeled
           needs-inversion even though explicit evaluation needs no Newton. */
        var operating = Object.assign({}, opts.values || {});
        if (!opts.values) {
          Object.keys(bank.symbols || {}).forEach(function (k) {
            var sy = bank.symbols[k];
            if (sy && (sy.role === "parameter" || sy.role === "independent") && sy.value != null && isFinite(Number(sy.value))) operating[k] = Number(sy.value);
          });
        }
        var sol = U.Propagation.run(bank, { values: operating, maxRounds: opts.maxRounds });
        out.layers.solution = {
          ok: !!sol.ok, verdict: sol.verdict, values: sol.values,
          derived: sol.derived.length, derivations: sol.derived.slice(0, 40),
          conflicts: sol.conflicts.slice(0, 20), conflict_count: sol.conflicts.length,
          open: sol.open.slice(0, 40), open_count: sol.open.length, open_reasons: sol.open_reasons.slice(0, 20),
          /* Honest denominators: a sliced list must never be read as the whole truth. */
          values_count: Object.keys(sol.values || {}).length, tested: (sol.residuals || []).length,
          violated: (sol.violated || []).length, equations: sol.equations, blocked: Object.keys(sol.blocked || {}).length,
          needs_inversion: sol.needs_inversion, series: Object.keys(sol.series || {}),
          /* bounds are feasibility facts, never numeric conflicts: a bank may satisfy every equation
             and still sit outside its own stated limits. */
          bounds: (sol.bounds || []).slice(0, 20), bounds_checked: sol.bounds_checked,
          bounds_held: (sol.bounds || []).filter(function (b) { return b.holds; }).length,
          infeasible: (sol.infeasible || []).slice(0, 10),
          rounds: sol.rounds, headline: sol.headline
        };
        out.order.push("solution");
      } catch (e) {
        out.layers.solution = { error: String(e.message || e).slice(0, 160) };
      }
    }

    /* ---- combined, actionable verdict ------------------------------------ */
    out.actions = actions(out, bank, opts);
    return out;
  }

  function actions(rep, bank, opts) {
    var list = [];
    var st = rep.layers.structure || {}, id = rep.layers.identifiability || {}, ing = rep.layers.ingest || {};
    var dat = rep.layers.data || {}, sol = rep.layers.solution || {};
    /* The single most valuable atlas diagnostic: the node's own formulas disagree with the values it
       carries. Previously silent — an over-determined bank simply produced whichever number was
       written last. */
    if (sol.conflict_count) {
      list.push({
        severity: "error", code: "solution.conflict",
        message: sol.conflict_count + " derivation(s) contradict a held value: " +
          sol.conflicts.slice(0, 3).map(function (c) { return c.symbol + " (" + c.kept + " vs " + c.rejected + ")"; }).join(", "),
        fix: "the model and its data disagree — that is a test that failed, not a rounding issue: recheck the equations and the bound values for " +
            sol.conflicts.slice(0, 3).map(function (c) { return c.symbol; }).join(", ")
      });
    }
    if (sol.verdict === "needs-inversion") {
      /* Propagation only follows explicit assignments; a square implicit block is the
         Newton solver's job. Ask it before calling the bank unsolvable. */
      var direct = null;
      try {
        if (U.SynthesisSolver && U.SynthesisBank) {
          direct = U.SynthesisSolver.solve(U.SynthesisBank.analyze(bank), opts.scope || {}, {});
        }
      } catch (e) { direct = null; }
      if (direct && direct.ok) {
        sol.verdict = "solved";
        sol.values = direct.values;
        sol.values_count = Object.keys(direct.values || {}).length;
        sol.residual = direct.residual;
        sol.iterations = direct.iterations;
      } else {
        list.push({
          severity: "warn", code: "solution.needs-inversion",
          message: "no equation can be evaluated as written: every one still holds another open symbol (" +
            sol.needs_inversion.slice(0, 5).join(", ") + ")",
          fix: "write each unknown as its own assignment (x = …) or supply the missing value; the kernel refuses to guess a root"
        });
      }
    }
    if (dat.unreferenced && dat.unreferenced.length && dat.unreferenced.length === dat.with_values) {
      list.push({ severity: "error", code: "data.detached",
        message: dat.with_values + " measurement series is/are attached to this bank but no equation references it — the data cannot influence the answer",
        fix: "name the series symbol inside a formula (e.g. P_t in sum(t,0,N,P_t*dt)), or add the equation that consumes " + dat.unreferenced.slice(0, 3).join(", ") });
    } else if (dat.unreferenced && dat.unreferenced.length) {
      list.push({ severity: "warn", code: "data.partially-detached",
        message: dat.unreferenced.length + " of " + dat.with_values + " series are not referenced by any equation",
        fix: "wire " + dat.unreferenced.slice(0, 3).join(", ") + " into a formula or drop them from the bank scope" });
    }
    if (ing.items && ing.computable_pct != null && ing.computable_pct < 80) {
      list.push({ severity: "warn", code: "ingest.low-coverage", message: "LaTeX channel drops " + (100 - ing.computable_pct).toFixed(1) + "%: " + ing.display_only + " display-only, " + ing.rejected + " rejected", fix: "paste the formula in a supported notation or split it into assignments" });
    }
    if (st.verdict === "underdetermined") {
      var miss = (st.missing || []).slice(0, 8).map(function (m) { return m.symbol; }).join(", ");
      list.push({ severity: "error", code: "structure.underdetermined", message: (st.missing || []).length + " unknown(s) have neither an equation nor a value: " + miss, fix: "add a defining equation for each, or give it a measured value / declare it a parameter to estimate" });
    }
    if (st.verdict === "overdetermined") {
      list.push({ severity: "info", code: "structure.overdetermined", message: "more equations than unknowns (" + st.redundant + " redundant) — the model is testable against data", fix: "use the redundancy as a contradiction test before trusting the fit" });
    }
    if (id.verdict === "unidentifiable") {
      list.push({ severity: "error", code: "numeric.unidentifiable", message: "no combination of parameters is constrained by this data", fix: "no data direction constrains these parameters; excite them differently: " + (id.parameters_used || []).slice(0, 4).join(", ") });
    }
    if (id.verdict === "partially-identifiable") {
      var invis = (id.parameters_ranked || []).filter(function (p) { return p.status === "unidentifiable"; }).slice(0, 6).map(function (p) { return p.name; });
      list.push({
        severity: "warn", code: "numeric.partial",
        message: id.summary,
        fix: invis.length ? "fix or measure: " + invis.join(", ") : "widen the data variety over " + (id.parameters_used || []).join(", ")
      });
    }
    if (id.conditioned != null && id.conditioned > 0 && id.conditioned < 1e-6) {
      list.push({ severity: "warn", code: "numeric.ill-conditioned", message: "ill-conditioned estimate (σ_min/σ_max = " + id.conditioned.toExponential(2) + "): noise will move the answer", fix: "rescale parameters or drop the near-dependent one" });
    }
    /* INV-4: an action always carries its next step, including the good outcome — a consumer
       must never branch on "is this the ok case" to know what to do. */
    if (!list.length) list.push({ severity: "ok", code: "synthesis.ready",
      message: "System is structurally closed and identifiable — it can be solved",
      fix: "solve it, or open the bank in the stand to explore the solution surface" });
    return list;
  }

  /* Human/HTML-free text block: the panel that says "why not solvable". */
  function explain(rep) {
    if (!rep || !rep.ok) return "diagnosis unavailable: " + (rep && rep.error || "no bank");
    var lines = [];
    var st = rep.layers.structure, id = rep.layers.identifiability, ing = rep.layers.ingest;
    if (ing && ing.items) lines.push("formulas in bank: " + (ing.embedded + ing.computable) + " of " + ing.items + " (" + ing.computable_pct + "%)");
    if (st && !st.error) lines.push("structure: " + st.equations + " eq / " + (st.unknowns || []).length + " unknowns -> " + st.verdict + "; " + st.summary);
    if (id && id.verdict) lines.push("estimability: " + id.summary);
    (rep.actions || []).forEach(function (a) { if (a.severity !== "ok") lines.push("→ " + a.message + (a.fix ? " [" + a.fix + "]" : "")); });
    return lines.join("\n");
  }

  U.SynthDiagnose = { report: report, explain: explain, parameterCandidates: parameterCandidates, seriesScope: seriesScope, version: "u3ve.diagnose/1.0" };
})(typeof window !== "undefined" ? window : globalThis);
