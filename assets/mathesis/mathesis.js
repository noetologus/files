/* U3VE Mathesis · captain orchestrator.
   Phase 1: collect -> lexicon -> ontology -> sparse graph.
   Phase 2: causal graph -> candidate equations -> bank -> kernel -> ladder.
   The orchestrator is deterministic and never hides a failed gate: a thin
   ontology cannot be reported as a digital twin. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function safe(fn, fallback) {
    try { return fn(); } catch (e) { return { error: String(e && e.message || e).slice(0, 200), fallback: fallback }; }
  }
  function count(obj) { return obj ? Object.keys(obj).length : 0; }
  function parseDirectives(text) {
    var out = { params: [], data: [], notes: [] };
    String(text || "").split(/\r?\n/).forEach(function (line) {
      var m = /^\s*@param\s+([\p{L}_][\p{L}\p{N}_*-]*)\s*=\s*([-+]?[0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?)\s*(.*)$/u.exec(line);
      if (m) { out.params.push({ id: m[1], value: Number(m[2]), unit: (m[3] || "").trim() }); return; }
      var d = /^\s*@data\s+([\p{L}_][\p{L}\p{N}_]*)\s*=\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?(?:\s*[,;]\s*[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)*)\s*(.*)$/u.exec(line);
      if (d) {
        var vals = d[2].split(/[,;\s]+/).filter(Boolean).map(Number).filter(function (v) { return isFinite(v); });
        if (vals.length) out.data.push({ symbol: d[1], values: vals, unit: (d[3] || "").trim() });
        return;
      }
      var n = /^\s*@note\s+(.+)$/.exec(line);
      if (n) out.notes.push(n[1].trim());
    });
    return out;
  }
  function stripDirectives(text) {
    return String(text || "").split(/\r?\n/).filter(function (line) { return !/^\s*@(param|data|note)\b/.test(line); }).join("\n");
  }
  function directiveId(id) {
    var raw = String(id || "");
    /* Directive names must go through the same lemma + transliteration pipeline
       as prose terms; otherwise @param газа never finds the symbol gaz. */
    if (!/[\u0400-\u04FF]/.test(raw)) return raw;
    var star = raw.indexOf("*");
    var base = star >= 0 ? raw.slice(0, star) : raw;
    var canon = U.MathesisEquations && U.MathesisEquations.ident ? U.MathesisEquations.ident(base) : base;
    return star >= 0 ? canon + "*" : canon;
  }
  function applyDirectives(bank, directives) {
    if (!bank || !directives) return [];
    var diagnostics = [];
    directives.params.forEach(function (p) {
      var wanted = directiveId(p.id);
      var ids = Object.keys(bank.symbols || {});
      if (wanted.indexOf("*") >= 0) {
        var re = new RegExp("^" + wanted.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
        ids = ids.filter(function (id) { return re.test(id); });
      } else if (bank.symbols[wanted]) ids = [wanted];
      else ids = [];
      if (!ids.length) { diagnostics.push({ severity: "warn", code: "directive.param", message: "unknown parameter: " + p.id }); return; }
      ids.forEach(function (id) {
        var s = bank.symbols[id];
        s.value = p.value;
        s.given = true;
        s.source = "measurement";
        /* An @param value is a fixed input, even when the causal graph first
           called the symbol an output (e.g. demand). Keeping the output role
           makes Synthesis treat the value as an open unknown and report an
           implicit system with more unknowns than equations. */
        if (["output","unknown"].includes(s.role)) s.role = "constant";
        if (isFinite(Number(s.min))) s.min = Math.min(Number(s.min), p.value);
        if (isFinite(Number(s.max))) s.max = Math.max(Number(s.max), p.value);
        if (p.unit) {
          s.unit = p.unit;
          /* A declared unit on the regulated symbol must reach its cap, and a
             unit on a cap must reach the symbol it bounds; otherwise the
             constraint compares MW with a dimensionless side. */
          var cap = bank.symbols["cap_" + id];
          if (cap && !cap.unit) cap.unit = p.unit;
          if (/^cap_/.test(id)) {
            var base = bank.symbols[id.slice(4)];
            if (base && !base.unit) base.unit = p.unit;
          }
        }
      });
    });
    directives.data.forEach(function (d) {
      var wanted = directiveId(d.symbol);
      if (!bank.symbols[wanted]) { diagnostics.push({ severity: "warn", code: "directive.data", message: "unknown data symbol: " + d.symbol }); return; }
      bank.datasets = bank.datasets || [];
      bank.datasets.push({
        id: "obs_" + wanted, title: "User data: " + wanted,
        x: d.values.map(function (_, i) { return i; }),
        series: [{ label: wanted, data: d.values.slice(), unit: d.unit || "" }],
        symbol: wanted, base: wanted, target: wanted, index: "t", unit: d.unit || "", source: "measurement"
      });
    });
    return diagnostics;
  }

  function hasData(bank) {
    if (!bank) return false;
    if ((bank.datasets || []).length) return true;
    /* A defaulted parameter is not a measurement. Only an explicit data source
       or a symbol marked as measured counts toward the calibration gate. */
    return Object.keys(bank.symbols || {}).some(function (k) {
      var s = bank.symbols[k];
      return s && s.given === true && /measure|observ|sample|sensor|atlas|data/i.test(String(s.source || ""));
    });
  }
  function kernelOf(bank) {
    if (!U.SynthKernel || !bank) return null;
    return safe(function () { return U.SynthKernel.analyze(bank); }, null);
  }

  /* A gate must not be granted by the layer that is weakest about it. The v15 ladder
     closed "twin" on structure + data + units + conflicts, which let a bank with an
     UNIDENTIFIABLE parameter set (or no computed value at all) claim level 5.
     These helpers pull the real verdicts out of the kernel report; each returns null
     when the layer is absent, and an absent layer never opens a gate. */
  function layerOf(kernel, name) {
    var l = kernel && kernel.layers && kernel.layers[name];
    return l && !l.error ? l : null;
  }
  function identOf(kernel) {
    var d = layerOf(kernel, "diagnosis");
    var id = d && d.layers && d.layers.identifiability;
    return id && !id.error ? id : null;
  }
  function solutionOf(kernel) {
    var d = layerOf(kernel, "diagnosis");
    var sol = d && d.layers && d.layers.solution;
    return sol && !sol.error ? sol : null;
  }
  function identStatus(id) {
    if (!id) return "unknown";
    if (id.error) return "error";
    var ranked = id.parameters_ranked || [];
    if (!ranked.length) return "no-parameters";
    var pinned = ranked.filter(function (p) { return p.status === "identified"; }).length;
    if (pinned === ranked.length) return "identified";
    return pinned ? "partially-identified" : "not-identified";
  }
  function twinDetail(determined, data, idStatus, nParams, solTested, solClean) {
    if (!determined) return "structure not closed";
    if (!data) return "structure closed; no data bound";
    if (idStatus === "not-identified") return nParams + " parameter(s) bound to data but not identifiable";
    if (idStatus === "partially-identified") return "some parameters not identifiable";
    if (idStatus === "unknown") return "identifiability layer unavailable";
    if (idStatus === "no-parameters") {
      if (!solTested) return "nothing estimated and no over-determined relation to test the asserted numbers";
      return solClean ? "no free parameter; asserted values pass the closure test" : "closure test did not pass cleanly (" + (solTested ? "see verdict" : "untested") + ")";
    }
    return "structure closed + data bound + parameters identifiable";
  }
  function decisionDetail(objectives, solClean, solConflict, solution) {
    if (!objectives) return "no objective or constraint";
    if (solConflict) return "model contradicts its own data";
    var verdict = String((solution && solution.verdict) || "");
    if (verdict === "resolved-but-infeasible") return "values computed but a stated limit is broken";
    if (!solClean) return "objective present; the system yields no trusted value";
    return "objective/constraints present and the system yields values";
  }
  /* A layer can fail before it builds its counts (a thrown builder returns a
     diagnostic object). The ladder reports that failure; it must not throw a
     TypeError while doing so, and it must not print "undefined edges". */
  function layerCount(layer, key) {
    var counts = layer && layer.counts;
    var value = counts ? Number(counts[key]) : NaN;
    return isFinite(value) ? value : 0;
  }
  function assess(lexicon, ontology, graph, causal, equations, kernel, reasoning) {
    var terms = layerCount(lexicon, "terms"), relations = layerCount(lexicon, "relations");
    var eqCount = layerCount(equations, "equations");
    var analysis = safe(function () { return U.SynthesisBank.analyze(equations.bank); }, null);
    var structure = kernel && kernel.layers && kernel.layers.structure;
    var units = kernel && kernel.layers && kernel.layers.units;
    var conflicts = kernel && kernel.layers && kernel.layers.conflicts;
    var determined = !!(structure && structure.gap && structure.gap.verdict === "determined");
    var data = hasData(equations.bank);
    var goals = (causal.byRole && causal.byRole.goal || []).length;
    var constraints = (causal.byRole && causal.byRole.constraint || []).length;

    var ident = identOf(kernel);
    var idRanked = (ident && ident.parameters_ranked) || [];
    var idStatus = identStatus(ident);
    var solution = solutionOf(kernel);
    /* "closed" means the engine actually computed a value and every relation that
       became fully known was re-evaluated without contradiction. */
    var solVerdict = String((solution && solution.verdict) || "");
    var solValues = !!(solution && solution.ok && (solution.values_count != null ? solution.values_count : Object.keys(solution.values || {}).length) > 0);
    /* "resolved-but-infeasible" and "resolved-with-conflict" both start with "resolved" and both must
       NOT open a gate: the first breaks a stated limit, the second disagrees with its own numbers. */
    var solClean = solValues && (["resolved","resolved-and-tested"].includes(solVerdict));
    var solTested = !!(solution && (solution.tested > 0 || solution.bounds_checked > 0));
    var solConflict = !!(solution && (solution.conflicts || []).length);
    /* A twin is a model whose claims were CONFRONTED with data: either free
       parameters estimated from a series and found identifiable, or no free
       parameter left with an over-determined bank that re-checks its numbers.
       Neither route is satisfied by an asserted bank that nothing tests. */
    var twinReady = determined && data && !!(units && units.ok) && !!(conflicts && conflicts.ok)
      && !solConflict && (idStatus === "identified" || (idStatus === "no-parameters" && solTested && solClean));
    var gates = [
      { level: 0, id: "narrative", label: "Narrative", ok: layerCount(lexicon, "sentences") > 0, detail: layerCount(lexicon, "sentences") + " sentence(s)" },
      { level: 1, id: "lexicon", label: "Lexicon + hypergraph", ok: terms >= 3 && relations >= 1, detail: terms + " terms, " + relations + " relations" },
      { level: 2, id: "ontology", label: "Typed ontology", ok: !!ontology.ok, detail: Math.round(ontology.coverage.typed_ratio * 100) + "% typed, " + ontology.competencyQuestions.length + " CQs" },
      { level: 3, id: "causal", label: "Causal graph", ok: !!(causal && causal.ok), detail: causal && causal.ok
        ? layerCount(causal, "edges") + " edges, " + layerCount(causal, "loops") + " loop(s)"
        : (causal && causal.error ? String(causal.error) : "no causal edges") },
      { level: 4, id: "model", label: "Candidate model", ok: eqCount >= 1 && !!analysis && !!analysis.ok, detail: eqCount + " equation(s), " + layerCount(equations, "symbols") + " symbol(s)" },
      /* A twin is a model whose claims were CONFRONTED with data. Two legitimate routes:
         (a) free parameters estimated from a series and found identifiable;
         (b) no free parameter left, but the bank is over-determined so its own relations re-check the
             asserted numbers (a closure test, e.g. an energy balance).
         Neither route is satisfied by an asserted bank that nothing tests — that stays a candidate model. */
      { level: 5, id: "twin", label: "Calibrated twin", ok: twinReady, detail: twinDetail(determined, data, idStatus, idRanked.length, solTested, solClean) },
      { level: 6, id: "decision", label: "Decision twin", ok: twinReady && goals + constraints > 0 && layerCount(reasoning, "moves") > 0 && solClean, detail: decisionDetail(goals + constraints, solClean, solConflict, solution) }
    ];
    var level = 0;
    for (var i = 0; i < gates.length; i++) {
      if (gates[i].ok) level = gates[i].level;
      else break;
    }
    var firstFail = gates.filter(function (g) { return !g.ok; })[0] || null;
    var score = 0.15 * (gates[1].ok ? 1 : 0) + 0.2 * (gates[2].ok ? 1 : 0) + 0.2 * (gates[3].ok ? 1 : 0) + 0.2 * (gates[4].ok ? 1 : 0) + 0.15 * (gates[5].ok ? 1 : 0) + 0.1 * (gates[6].ok ? 1 : 0);
    return {
      level: level, label: gates[level].label, score: Math.round(score * 1000) / 1000,
      gates: gates, next: firstFail ? firstFail.label : "validated decision twin",
      twinReady: level >= 5, decisionReady: level >= 6,
      identifiability: { status: idStatus, ranked: idRanked.length, weak: (idRanked[0] && idRanked[0].status) ? idRanked.filter(function (p) { return p.status !== "identified"; }).map(function (p) { return p.name; }) : [] },
      solution: solution ? { verdict: solution.verdict, tested: solution.tested, bounds_checked: solution.bounds_checked, values: solution.valuesCount, conflicts: solution.conflict_count != null ? solution.conflict_count : (solution.conflicts || []).length, open: solution.open_count != null ? solution.open_count : (solution.open || []).length } : null,
      analysis: analysis, kernel: kernel, dataBound: data, determined: determined
    };
  }

  function plan(lexicon, ontology, causal, equations, kernel, reasoning, ladder) {
    var actions = [];
    function add(severity, code, message, fix, phase) { actions.push({ severity: severity, code: code, message: message, fix: fix, phase: phase || "collect" }); }
    if (!layerCount(lexicon, "relations")) add("error", "collect.relations", "No subject-verb-object relations were extracted.", "Add sentences such as 'A increases B' or 'A limits B'.", "collect");
    if (!ontology.ok) add("error", "ontology.thin", "Ontology is thin or untyped.", "Add explicit roles: agent, asset, flow, stock, quantity, goal, constraint.", "collect");
    if (!causal.ok) add("error", "causal.none", "No causal edges were found.", "Use causal verbs or declare a relation type.", "model");
    if (!layerCount(equations, "equations")) add("error", "model.equations", "No equation candidate was produced.", "Add a relation with a mechanism or a domain law.", "model");
    if (kernel && kernel.layers && kernel.layers.structure && kernel.layers.structure.gap) {
      var gap = kernel.layers.structure.gap;
      if (gap.verdict !== "determined") add("error", "structure." + gap.verdict, gap.summary || "Structure is not closed.", "Use the kernel plan: add equations, measurements or constraints.", "model");
      (gap.freeVariables || []).forEach(function (f) { add("warn", "structure.free", "Free variable: " + f.symbol, "Add an equation or a measurement for " + f.symbol + ".", "model"); });
    }
    if (!ladder.dataBound) add("warn", "twin.data", "No measurement or dataset is bound.", "Attach at least one measured value or time series before calling this a calibrated twin.", "calibrate");
    (reasoning.contradictions || []).slice(0, 4).forEach(function (c) { add("warn", "reason.contradiction", c.statement, "Name the trade-off and test a design that dissolves it.", "decide"); });
    if (!layerCount(reasoning, "moves")) add("warn", "reason.moves", "No reasoning moves were generated.", "Add goals/constraints and at least one leverage point.", "decide");
    if (ladder.level >= 4 && !ladder.dataBound) add("info", "twin.next", "Candidate model exists; calibration is the next gate.", "Bind data, estimate parameters, then re-run the kernel.", "calibrate");
    if (ladder.level >= 5) add("ok", "twin.ready", "A closed, data-bound model is available.", "Validate out of sample before using it for decisions.", "validate");
    var order = [];
    if (!layerCount(lexicon, "relations")) order.push("collect");
    if (!ontology.ok) order.push("type the ontology");
    if (!causal.ok) order.push("build causal graph");
    if (!layerCount(equations, "equations")) order.push("synthesize equations");
    if (kernel && kernel.layers && kernel.layers.structure && kernel.layers.structure.gap && kernel.layers.structure.gap.verdict !== "determined") order.push("close structure");
    if (!ladder.dataBound) order.push("bind data");
    if (ladder.level >= 5) order.push("validate out of sample");
    if (!order.length) order.push("validate out of sample");
    return { schema: "u3ve.mathgen.plan/1.0", order: order, actions: actions, summary: order.join(" → ") };
  }

  function analyze(input, opts) {
    opts = opts || {};
    var text = String(opts.text != null ? opts.text : (typeof input === "string" ? input : ""));
    var directives = parseDirectives(text);
    var cleanText = stripDirectives(text);
    var prepared = U.MathesisLexicon && U.MathesisLexicon.preprocess ? U.MathesisLexicon.preprocess(cleanText) : { text: cleanText, provenance: [] };
    cleanText = prepared.text;
    var lexicon = safe(function () { return U.MathesisLexicon.analyze(cleanText, opts); }, { counts: { terms: 0, relations: 0, sentences: 0 }, terms: {}, relations: [], diagnostics: [] });
    var ontology = safe(function () { return U.MathesisOntology.build(lexicon, opts); }, { classes: {}, relations: [], coverage: { entities: 0, typed: 0, typed_ratio: 0, cqs: 0 }, competencyQuestions: [], diagnostics: [], ok: false });
    var graph = safe(function () { return U.MathesisGraph.build(ontology, opts); }, { nodes: [], edges: [], counts: { nodes: 0, edges: 0 }, ok: false });
    var causal = safe(function () { return U.MathesisCausal.build(ontology, graph, opts); }, { edges: [], byRole: {}, counts: { edges: 0, loops: 0 }, loops: [], ok: false });
    var equations = safe(function () { return U.MathesisEquations.build(ontology, causal, opts); }, { candidates: [], equations: [], constraints: [], counts: { candidates: 0, equations: 0 }, bank: null, diagnostics: [] });
    var understanding = U.Understanding ? safe(function () { return U.Understanding.run(cleanText, opts); }, null) : null;
    /* The C1-C5 contour is the normative draft (TZ v21 §3). When it produces rows,
       the page shows them instead of the legacy candidate list, so the number in the
       KPI, the Equations tab and the bank sent to Synthesis are the same number. */
    var ubank = understanding && understanding.ok && understanding.bank;
    var eqView = equations;
    if (ubank && (ubank.equations || []).length) {
      /* C1-C5 supplies the normative balance law, while the legacy candidate
         builder supplies signed influences. Neither view is complete alone:
         merging keeps the law and all influence rows in one Draft bank. */
      /* The legacy candidate builder may name a nearby noun ("avtomobil")
         as an output of a number ("x_200"). Such a row is not a quantity the
         normative contour knows; keeping it would make the sent bank unsolvable.
         Prune legacy rows and symbols to the normative symbol table. */
      var legacy = U.MathesisEquations.sanitizeBank(equations && equations.bank);
      var allowed = Object.create(null);
      Object.keys(ubank.symbols || {}).forEach(function (k) { allowed[k] = 1; });
      /* Only the generated-number artifact is refused. A legitimate legacy
         influence ("power = gain_r1*turbine") must survive the merge. */
      var generated = /(^|[^A-Za-z0-9_])([A-Za-z]+_\d+|q\d+)(?=[^A-Za-z0-9_]|$)/;
      legacy.equations = (legacy.equations || []).filter(function (e) {
        return !generated.test(String((e && e.lhs) || "") + " " + String((e && e.rhs) || ""));
      });
      var referenced = Object.create(null);
      (legacy.equations || []).forEach(function (e) {
        var toks = (String((e && e.lhs) || "") + " " + String((e && e.rhs) || "")).match(/[A-Za-z_]\w*/g) || [];
        toks.forEach(function (t) { referenced[t] = 1; });
      });
      Object.keys(legacy.symbols || {}).forEach(function (k) { if (!allowed[k] && !referenced[k]) delete legacy.symbols[k]; });
      var merged = U.MathesisEquations.mergeBanks(legacy, U.MathesisEquations.sanitizeBank(ubank));
      var candidates = (equations.candidates || []).slice();
      (merged.equations || []).forEach(function (e) {
        var known = candidates.some(function (c) {
          return (c.equations || []).some(function (x) { return U.MathesisEquations.sameEquation(x, e); });
        });
        if (!known) candidates.push({
          id: e.id, mechanism: e.lawType || "law", equations: [e],
          constraints: [], assumptions: [], missing: [], confidence: 1,
          source: e.basis || "C1-C5", target: e.target || ""
        });
      });
      eqView = {
        counts: { candidates: candidates.length, equations: (merged.equations || []).length },
        candidates: candidates, equations: merged.equations || [],
        constraints: merged.constraints || [], bank: merged,
        dimensionlessGroups: [], diagnostics: []
      };
      understanding.bank = merged;
      if (understanding.draft) understanding.draft.bank = merged;
    }
    var directiveDiagnostics = applyDirectives(eqView.bank, directives);
    eqView.bank = U.MathesisEquations.sanitizeBank(eqView.bank);
    U.MathesisEquations.recomputeGainUnits(eqView.bank);
    eqView.bank = autoInferRanges(eqView.bank);
    var dataBound = hasData(eqView.bank);
    /* Re-evaluate the ladder after directives are attached. The evaluation
       itself decides whether @data is a calibration artifact. */
    if (understanding && understanding.artifacts && U.Ladder) {
      /* Data presence is not calibration. L8/L9 open only when the bank carries
         a measured holdout, estimator provenance and update count. */
      understanding.ladder = U.Ladder.evaluate(understanding.artifacts);
      if (U.Planner) understanding.plan = U.Planner.nextAction(understanding.ladder);
    }
    var kernel = kernelOf(eqView.bank);
    var reasoning = safe(function () { return U.MathesisReasoning.build(ontology, causal, eqView, opts); }, { counts: { moves: 0 }, moves: [], contradictions: [], archetypes: [] });
    var ladder = (understanding && understanding.ladder) || assess(lexicon, ontology, graph, causal, eqView, kernel, reasoning);
    ladder.dataBound = dataBound;
    var planOut = plan(lexicon, ontology, causal, eqView, kernel, reasoning, ladder);
    if (understanding && understanding.plan && understanding.plan.action) planOut.summary = understanding.plan.action.name;
    var diagnostics = [];
    diagnostics = diagnostics.concat(directiveDiagnostics);
    [lexicon, ontology, graph, causal, eqView, reasoning].forEach(function (layer) {
      (layer && layer.diagnostics || []).forEach(function (d) { diagnostics.push(d); });
    });
    if (kernel && kernel.error) diagnostics.push({ severity: "warn", code: "kernel.error", message: kernel.error });
    return {
      schema: "u3ve.mathgen/1.0", ok: ladder.level >= 4, text: text, directives: directives,
      phases: {
        collect: { lexicon: lexicon, ontology: ontology, graph: graph },
        model: { causal: causal, equations: eqView, kernel: kernel, reasoning: reasoning }
      },
      ladder: ladder, plan: planOut, diagnostics: diagnostics, understanding: understanding,
      provenance: prepared.provenance,
      counts: { sentences: layerCount(lexicon, "sentences"), terms: layerCount(lexicon, "terms"), relations: layerCount(lexicon, "relations"), classes: count(ontology.classes), edges: layerCount(causal, "edges"), equations: layerCount(eqView, "equations"), candidates: layerCount(eqView, "candidates"), moves: layerCount(reasoning, "moves") },
      version: "u3ve.mathgen/1.0"
    };
  }

  function finite(v, fallback) { return typeof v === "number" && isFinite(v) ? v : fallback; }
  function equationTargets(bank) {
    return U.MathesisEquations && U.MathesisEquations.equationTargets
      ? U.MathesisEquations.equationTargets(bank && bank.equations)
      : (bank && bank.equations || []).reduce(function (out, e) {
        if (!e) return out;
        var t = e.target;
        if (!t && e.lhs && /^[A-Za-z_]\w*$/.test(String(e.lhs).trim())) t = String(e.lhs).trim();
        if (t) out[t] = 1;
        return out;
      }, Object.create(null));
  }
  /* Every symbol a consumer must serialise needs finite numbers (the handoff
     envelope is canonical JSON). An open output therefore gets a finite
     placeholder, but its range is marked false and collapsed to that value:
     it must never be read as an `in [a, b]` declaration. */
  function closeOpenRanges(bank) {
    var targets = equationTargets(bank);
    Object.keys(bank.symbols || {}).forEach(function (k) {
      var s = bank.symbols[k];
      if (!s || typeof s !== "object") return;
      var open = (s.role === "output" || s.role === "unknown" || targets[k]) && s.given !== true;
      if (open) {
        if (targets[k]) s.role = "output";
        s.value = finite(s.value, 0);
        s.given = false;
        s.min = s.max = s.value;
        s.range = false;
        s.autoInferred = false;
      } else {
        s.value = finite(s.value, 0);
        if (s.role !== "variable") {
          var base = finite(s.value, 0);
          s.min = finite(s.min, base);
          s.max = finite(s.max, base);
          if (s.max < s.min) { var swap = s.min; s.min = s.max; s.max = swap; }
        }
      }
      s.step = finite(s.step, s.role === "independent" ? (s.max - s.min) / 100 : Math.max((s.max - s.min) / 100, 0.001));
      if (!isFinite(s.step)) s.step = 0.001;
      s.domain = [s.min, s.max];
    });
    return bank;
  }
  /* A clean prose bank has no @param ranges. Give every un-given LEAF input and
     coefficient an explicit default so Synthesis can draw a surface immediately.
     A symbol defined by any equation (including a feedback target that is also
     used as another row's input) is an intermediate: it stays an output with no
     range, otherwise `y in [...]` and `y = f(x)` become a held constant plus a
     derivation, and the kernel reports solution.conflict. */
  function autoInferRanges(bank) {
    if (!bank || !bank.symbols) return bank;
    var targets = equationTargets(bank);
    Object.keys(bank.symbols).forEach(function (k) {
      var s = bank.symbols[k];
      if (!s || typeof s !== "object") return;
      /* An explicit @param/@data value is a measurement or a fixed input, so it
         is not a sweep range. An auto-inferred leaf is also `given`, but its
         range is the default surface the author expects to explore. */
      if (s.given === true) {
        if (s.autoInferred !== true) s.range = false;
        return;
      }
      if (targets[k]) {
        s.role = "output";
        s.given = false;
        s.range = false;
        s.value = finite(s.value, 0);
        s.min = s.max = s.value;
        s.step = Math.max((s.max - s.min) / 100, 0.001);
        s.domain = [s.min, s.max];
        s.autoInferred = false;
        return;
      }
      if (s.role === "independent") return;
      if (s.role === "variable") {
        if (typeof s.min !== "number" || !isFinite(s.min) || typeof s.max !== "number" || !isFinite(s.max)) { s.min = -10; s.max = 10; s.range = true; s.autoInferred = true; }
        s.step = Math.max((s.max - s.min) / 100, 0.001);
        s.domain = [s.min, s.max];
        return;
      }
      if (["output","unknown"].includes(s.role)) s.role = "parameter";
      if (!["parameter","unknown"].includes(s.role)) return;
      var id = String(k), min, max, value;
      if (/^gain_/.test(id)) { min = 0.1; max = 2.0; value = 1; }
      else if (/^offset_/.test(id)) { min = 0; max = 5; value = 0; }
      else if (/^cap_/.test(id)) { min = 0; max = 10; value = 1; }
      else { min = 0; max = 10; value = 1; }
      var current = finite(s.value, value);
      s.min = min; s.max = max;
      s.value = Math.max(min, Math.min(max, current));
      s.given = true;
      s.source = "auto-inferred";
      s.autoInferred = true;
      s.range = true;
      s.step = Math.max((max - min) / 100, 0.001);
      s.domain = [min, max];
    });
    return bank;
  }
  /* Reverse handoff: turn a bank produced/calibrated by Synthesis back into a
     Mathesis report. The bank is the source of truth; lexicon/ontology/causal
     views are derived from it so every tab shows the same imported object. */
  function fromBank(input, meta) {
    meta = meta || {};
    var bank = U.SynthesisBank ? U.SynthesisBank.normalize(input) : input;
    if (!bank || !bank.symbols || !Array.isArray(bank.equations)) return null;
    var symbols = bank.symbols, eqs = bank.equations, cons = bank.constraints || [];
    var termMap = Object.create(null), termList = [], relations = [], graphEdges = [];
    Object.keys(symbols).sort().forEach(function (k) {
      var s = symbols[k];
      termMap[k] = { id: k, label: s.label || k, kind: s.role || "symbol", count: 1, attributes: Object.create(null), sentences: [] };
      termList.push({ lemma: k, pos: "noun", count: 1, spec: 1, label: s.label || k, unit: s.unit || "", role: s.role || "" });
    });
    /* The bank's equations are the imported "verb": without one explicit verb
       term the Terms gate would be undefined even though every relation was
       imported. */
    if (eqs.length) {
      termMap.defines = { id: "defines", label: "defines", kind: "verb", count: eqs.length, attributes: Object.create(null), sentences: [] };
      termList.push({ lemma: "defines", pos: "verb", count: eqs.length, spec: 1, label: "defines", unit: "", role: "relation" });
    }
    eqs.forEach(function (e, i) {
      var target = e.target || e.lhs;
      var vars = [];
      try { if (global.Expr && global.Expr.parse) vars = global.Expr.varsOf(global.Expr.parse(String(e.rhs || ""))); } catch (err) { vars = []; }
      vars.forEach(function (v) {
        if (!symbols[v] || v === target) return;
        var sign = /(^|[^A-Za-z0-9_])-/.test(String(e.rhs || "")) ? -1 : 1;
        relations.push({ id: "import-r" + (relations.length + 1), subject: target, object: v, verb: "defines", mechanism: "imported", polarity: sign, confidence: 1, evidence: (e.lhs || target) + " = " + (e.rhs || ""), sentence: i });
        graphEdges.push({ from: v, to: target, verb: "defines", weight: 1, polarity: sign });
      });
    });
    var classes = Object.create(null);
    termList.forEach(function (t) {
      var s = symbols[t.lemma];
      var type = s && s.role === "output" ? "Quantity" : s && s.role === "independent" ? "Flow" : s && s.role === "parameter" ? "Asset" : "Entity";
      classes[t.lemma] = { id: t.lemma, label: t.label, type: type, unit: t.unit || "", evidence: [1], aliases: [] };
    });
    var lexicon = {
      schema: "u3ve.lexicon/1.0", text: bank.description || "", sentences: eqs.map(function (e, i) { return { id: "s" + (i + 1), text: (e.lhs || "") + " = " + (e.rhs || "") }; }),
      terms: termMap, relations: relations, hyperedges: relations.map(function (r, i) { return { id: "h" + i, subject: r.subject, object: r.object, verb: r.verb, predicate: "imported", polarity: r.polarity, vertices: [r.subject, r.object], sentence: i }; }),
      counts: { sentences: eqs.length, terms: termList.length, relations: relations.length, hyperedges: relations.length, edges: graphEdges.length }
    };
    var ontology = {
      classes: classes, relations: relations, coverage: { entities: termList.length, typed: termList.length, typed_ratio: termList.length ? 1 : 0, cqs: 0 },
      competencyQuestions: [], ok: termList.length > 0
    };
    var graph = { nodes: Object.keys(symbols).sort(), edges: graphEdges, counts: { nodes: Object.keys(symbols).length, edges: graphEdges.length }, ok: graphEdges.length > 0 };
    var causal = {
      edges: relations.map(function (r, i) { return { id: r.id, from: r.subject, to: r.object, verb: r.verb, mechanism: r.mechanism, sign: r.polarity, confidence: 1, evidence: r.evidence, sentence: i }; }),
      loops: [], leverage: [], byRole: { stock: [], flow: [], constraint: [], goal: [], quantity: Object.keys(symbols).filter(function (k) { return symbols[k].role === "output"; }), agent: [], asset: [], entity: [] },
      counts: { nodes: Object.keys(symbols).length, edges: relations.length, positive: relations.filter(function (r) { return r.polarity > 0; }).length, negative: relations.filter(function (r) { return r.polarity < 0; }).length, unsigned: 0, loops: 0 }, ok: relations.length > 0
    };
    var candidates = eqs.map(function (e, i) {
      return { id: e.id || ("imported-" + (i + 1)), target: e.target || e.lhs, mechanism: e.lawType || "imported", equations: [{ id: e.id || ("imported-" + (i + 1)), lhs: e.lhs, rhs: e.rhs, target: e.target || e.lhs }], constraints: [], assumptions: ["Imported from Synthesis"], missing: [], confidence: 1, source: e.source || "synthesis", selected: true, alternative: false };
    });
    cons.forEach(function (c, i) {
      candidates.push({ id: c.id || ("import-c" + (i + 1)), target: c.lhs, mechanism: "constraint", equations: [], constraints: [{ id: c.id, lhs: c.lhs, op: c.op || "<=", rhs: c.rhs }], assumptions: [], missing: [], confidence: 1, source: c.source || "synthesis", selected: true, alternative: false });
    });
    var analysis = U.SynthesisBank ? U.SynthesisBank.analyze(bank) : null;
    var dataCount = (bank.datasets || []).length;
    var declaredValidation = bank.meta && bank.meta.validation;
    var validation = (declaredValidation && declaredValidation.holdout > 0 &&
      declaredValidation.method && declaredValidation.method !== "synthetic")
      ? declaredValidation
      : { holdout: 0, method: "synthetic", intervals: [] };
    var facts = eqs.map(function (e, i) { return { id: e.id || ("fact" + i), kind: "equation", name: e.lhs + " = " + e.rhs, locator: e.locator || { span: [0, 0], sourceId: "synthesis" } }; });
    var withUnit = termList.filter(function (t) { return !!t.unit; }).length;
    var artifacts = {
      evidence: { facts: facts.length ? facts : [{ id: "imported", kind: "bank", name: bank.id, locator: { span: [0, 0], sourceId: "synthesis" } }], sources: [{ id: "synthesis", method: "handoff" }], located: Math.max(1, facts.length) },
      terms: { terms: termList },
      sorts: { sorts: [{ id: "object" }, { id: "process" }, { id: "quantity" }], violations: 0, checks: 3 },
      graph: { vertices: Object.keys(symbols).length, edges: graphEdges.length, hyperedges: relations, isol: [] },
      signed: { signed: relations.filter(function (r) { return r.polarity === 1 || r.polarity === -1; }).length },
      quantities: { quantities: termList.filter(function (t) { return !!t.unit; }), withUnit: withUnit },
      equations: { equations: eqs.map(function (e) { return { id: e.id, homogeneous: e.homogeneous !== false }; }), homogeneous: eqs.length },
      laws: { laws: eqs.map(function (e) {
        if (e.lawType) return e.lawType;
        if (e.mechanism === "balance" || /balance|closure/.test(String(e.id || ""))) return /closure/.test(String(e.id || "")) ? "closure" : "balance";
        if (e.kind === "constraint") return "constraint";
        return "definition";
      }) },
      system: {
        dof: analysis ? Math.max(0, analysis.unknowns.length - ((analysis.implicit || []).length)) : 0,
        variables: Object.keys(symbols).length,
        overConflicts: analysis ? (analysis.diagnostics || []).filter(function (d) { return d.code === "system.shape" && d.severity === "error"; }).length : 0,
        blocks: analysis && analysis.implicit ? analysis.implicit.length : 0
      },
      validation: validation,
      twin: { observables: validation.holdout || 0, estimator: !!validation.estimator, updates: validation.updates || 0 }
    };
    var ladder = U.Ladder ? U.Ladder.evaluate(artifacts) : { levels: [], level: 0, label: "imported", index: 0, missing: [], action: "" };
    ladder.dataBound = dataCount > 0;
    var next = U.Planner ? U.Planner.nextAction(ladder) : null;
    var planOut = { schema: "u3ve.mathgen.plan/1.0", order: [], actions: [], summary: next && next.action ? next.action.name : "inspect imported bank" };
    if (next && next.missing && next.missing.length) planOut.actions.push({ severity: "warn", code: "handoff.next", message: "Next gate: " + next.label, fix: next.action ? next.action.name : next.missing.join(", "), phase: "calibrate" });
    var diagnostics = (bank.diagnostics || []).slice();
    diagnostics.push({ severity: "info", code: "handoff.accepted", message: "Bank accepted from " + ((meta.envelope && meta.envelope.origin && meta.envelope.origin.page) || "Synthesis") + " · " + Object.keys(symbols).length + " symbols · " + eqs.length + " equations" });
    var importedText = (bank.meta && bank.meta.taskText) || bank.description || ("Imported from Synthesis. " + eqs.map(function (e) { return (e.lhs || "") + " = " + (e.rhs || ""); }).join(". "));
    var report = {
      schema: "u3ve.mathgen/1.0", ok: true, text: importedText, directives: { params: [], data: [], notes: [] },
      phases: { collect: { lexicon: lexicon, ontology: ontology, graph: graph }, model: { causal: causal, equations: { counts: { candidates: candidates.length, equations: eqs.length, constraints: cons.length, symbols: Object.keys(symbols).length, groups: 0 }, candidates: candidates, equations: eqs, constraints: cons, bank: bank, dimensionlessGroups: [], diagnostics: [] }, kernel: null, reasoning: { counts: { moves: 0 }, moves: [], contradictions: [], archetypes: [], assumptions: [] } } },
      ladder: ladder, plan: planOut, diagnostics: diagnostics,
      understanding: { ok: true, bank: bank, ladder: ladder, plan: { action: next && next.action ? next.action : null }, artifacts: artifacts, qualia: { constraints: cons.map(function (c) { return { kind: "bounded", subject: c.lhs, op: c.op || "<=", bound: c.rhs, unit: "", fragment: (c.lhs || "") + " " + (c.op || "<=") + " " + (c.rhs || ""), confidence: 1 }; }) }, draft: { bank: bank, laws: eqs, rejected: [] }, quantities: { quantities: termList }, terms: termMap },
      imported: { envelopeId: meta.envelope && meta.envelope.envelopeId || null, origin: meta.envelope && meta.envelope.origin || null, at: meta.ts || null },
      counts: { sentences: eqs.length, terms: termList.length, relations: relations.length, classes: Object.keys(classes).length, edges: relations.length, equations: eqs.length, candidates: candidates.length, moves: 0 },
      version: "u3ve.mathgen/1.0"
    };
    return report;
  }

  function toBank(report) {
    var selected = null;
    if (report && report.understanding && report.understanding.ok && report.understanding.bank &&
        (report.understanding.bank.equations || []).length) selected = report.understanding.bank;
    else if (report && report.phases && report.phases.model && report.phases.model.equations) selected = report.phases.model.equations.bank;
    if (!selected) return null;
    /* The C1-C5 bank carries laws; its lexical `cand-*` rows are not
       model-bearing. The phase bank is the only source for a causal loop, so
       there an assignment row is the model. A `mir` or `llm` row is already a
       formal relation, not a lexical guess, and survives both banks. */
    var fromUnderstanding = !!(report.understanding && selected === report.understanding.bank);
    selected.equations = (selected.equations || []).filter(function (e) {
      return e && (e.lawType || e.basis || e.source === "mir" || e.source === "llm" ||
        (!fromUnderstanding && e.kind === "assignment" && e.target && e.rhs));
    });
    selected = U.MathesisEquations.sanitizeBank(selected);
    U.MathesisEquations.recomputeGainUnits(selected);
    /* Carry the question with the bank. A reverse handoff otherwise shows only
       the generic compiler description, and the operator loses the task they
       were working on. */
    selected.meta = selected.meta || {};
    if (report.text && !selected.meta.taskText) selected.meta.taskText = report.text;
    /* C1–C5 leaves bounds of output symbols open. Close only the non-finite
       numbers, in place, so the handoff is canonical JSON while the report
       keeps the same bank object and the solver still sees open unknowns. */
    var bank = autoInferRanges(closeOpenRanges(selected));
    /* Synthesis fills its Fragment Bank from this text. Sending only the JSON
       envelope left the textarea empty and the page reported a bank error, so
       the text travels with the bank and the receiver never has to guess. */
    bank.meta = bank.meta || {};
    bank.meta.fragmentsText = toFragments(bank);
    return bank;
  }
  /* `symbol [unit] = expr` keeps the target, its unit and its domain, which is
     what Synthesis parses; an intermediate stays an equation with no range. */
  function toFragments(bank) {
    var lines = [], symbols = bank && bank.symbols || {};
    function unitTag(k) {
      var u = symbols[k] && symbols[k].unit;
      return u ? " [" + u + "]" : "";
    }
    Object.keys(symbols).forEach(function (k) {
      var s = symbols[k] || {};
      if (s.role === "constant" && finite(s.value) != null) { lines.push(k + unitTag(k) + " = " + s.value); return; }
      if (s.range === false) return;
      if ((["independent","parameter"].includes(s.role)) && typeof s.min === "number" && typeof s.max === "number" && isFinite(s.min) && isFinite(s.max)) {
        lines.push(k + unitTag(k) + " in [" + s.min + ", " + s.max + "]");
      }
    });
    (bank && bank.equations || []).forEach(function (e) {
      if (e && e.lhs && e.rhs) lines.push(e.lhs + unitTag(String(e.lhs).trim()) + " = " + e.rhs);
    });
    (bank && bank.constraints || []).forEach(function (c) {
      if (c && c.lhs && c.rhs) lines.push("constraint " + c.lhs + " " + (c.op || "<=") + " " + c.rhs);
    });
    return lines.join("\n");
  }
  function toModelSpec(report) {
    var bank = toBank(report);
    if (!bank) return null;
    if (U.Synthesis && U.Synthesis.toModel) return safe(function () { return U.Synthesis.toModel(bank, { title: "Mathesis: " + (bank.title || "domain model") }); }, null);
    return { id: "mathesis-" + (bank.id || "draft"), family: "synthesis", title: bank.title || "Mathesis model", synth: { schema: "u3ve.synth/1.0", bank: bank }, custom: true, version: "27.0", provenance: { sourcePage: "mathesis", createdAt: new Date().toISOString() } };
  }
  function toSynthesis(report) {
    var bank = toBank(report);
    if (!bank) return { ok: false, error: "no bank" };
    /* An empty envelope is not a handoff: Synthesis would open with zero
       fragments and report a bank error, which reads as a lost model. */
    if (!(bank.equations || []).length) {
      return { ok: false, code: "E-BANK-EMPTY", error: "The draft has no equation to hand off. Add a relation or a formula, or run Deep parse · LLM." };
    }
    if (!U.Handoff || !U.TransferLocal) {
      try {
        global.localStorage.setItem("u3ve.mathgen.pending", JSON.stringify(bank));
        return { ok: true, key: "u3ve.mathgen.pending", bank: bank };
      } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
    }
    var sealed = U.Handoff.seal("bank", bank, {
      origin: { page: "mathesis", action: "send-bank" },
      appVersion: (U.VERSION && U.VERSION.text) || "unknown",
      clock: U.BrowserClock
    });
    if (!sealed.ok) return sealed;
    var channel = U.TransferLocal.create({ storage: global.localStorage, key: "u3ve.handoff.bank", clock: U.BrowserClock });
    var offered = channel.offer(sealed.envelope);
    if (!offered.ok) return offered;
    return { ok: true, key: "u3ve.handoff.bank", bank: bank, envelope: sealed.envelope };
  }
  function toMarkdown(report) {
    if (!report) return "No Mathesis report.";
    var l = report.ladder, lines = [];
    var gates = l.gates || (l.levels || []).map(function (g) { return { label: g.label, ok: !!g.pass, detail: "score " + g.score + (g.missing && g.missing.length ? " · " + g.missing.join(", ") : "") }; });
    lines.push("# Mathesis report");
    lines.push("");
    lines.push("Ladder: **" + l.level + " / " + (l.levels ? 9 : 6) + " · " + l.label + "** · score " + (l.index != null ? l.index : l.score));
    lines.push("");
    lines.push("| gate | status | detail |");
    lines.push("|---|---|---|");
    gates.forEach(function (g) { lines.push("| " + g.label + " | " + (g.ok ? "PASS" : "OPEN") + " | " + g.detail + " |"); });
    lines.push("");
    lines.push("Plan: " + report.plan.summary);
    lines.push("");
    (report.plan.actions || []).forEach(function (a) { lines.push("- **" + a.code + "** · " + a.message + " → " + a.fix); });
    lines.push("");
    lines.push("Entities: " + report.counts.classes + " · relations: " + report.counts.edges + " · equation candidates: " + report.counts.equations + " · moves: " + report.counts.moves);
    return lines.join("\n");
  }

  U.Mathesis = {
    analyze: analyze, fromBank: fromBank, toBank: toBank, toFragments: toFragments, toModelSpec: toModelSpec, toSynthesis: toSynthesis,
    autoInferRanges: autoInferRanges,
    toMarkdown: toMarkdown, version: "u3ve.mathgen/1.0"
  };
})(typeof window !== "undefined" ? window : globalThis);
