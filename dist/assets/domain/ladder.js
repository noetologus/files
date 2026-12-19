/* Mathematization ladder L0–L9 (TZ v21 §5.6). Every gate returns
   {pass, score, missing, action}; scores are clipped to [0,1]. The index is
   weighted, not an average of passes. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var WEIGHTS = [0.05, 0.05, 0.10, 0.10, 0.10, 0.15, 0.15, 0.15, 0.10, 0.05];
  var LABELS = ["Evidence", "Terms", "Sorts", "Semantic graph", "Polarities", "Dimensions", "Laws", "System", "Validation", "Twin"];

  function ratio(a, b) { return b > 0 ? Math.max(0, Math.min(1, a / b)) : 0; }
  function clip(x) { return Math.max(0, Math.min(1, isFinite(x) ? x : 0)); }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function num(x, fb) { var n = Number(x); return isFinite(n) ? n : (fb || 0); }

  function evaluate(artifacts) {
    artifacts = artifacts || {};
    var ev = artifacts.evidence || {}, terms = artifacts.terms || {}, sorts = artifacts.sorts || {};
    var graph = artifacts.graph || {}, signed = artifacts.signed || {}, q = artifacts.quantities || {};
    var eq = artifacts.equations || {}, laws = artifacts.laws || {}, sys = artifacts.system || {};
    var val = artifacts.validation || {}, twin = artifacts.twin || {};
    var levels = [];

    var facts = arr(ev.facts), sources = arr(ev.sources), located = num(ev.located, facts.filter(function (f) { return f && f.locator; }).length);
    levels.push({
      level: 0, label: LABELS[0],
      score: clip(0.5 * ratio(facts.length, 20) + 0.3 * ratio(sources.length, 3) + 0.2 * ratio(located, facts.length)),
      pass: facts.length >= 1 && sources.length >= 1 && located === facts.length,
      missing: facts.length ? (sources.length ? (located < facts.length ? ["locator on every fact"] : []) : ["at least one source"]) : ["at least one fact"],
      action: "collect documents/tables; give every fact a source and a span"
    });

    var termList = arr(terms.terms);
    var kinds = {}; termList.forEach(function (t) { if (t && t.pos) kinds[t.pos] = 1; });
    var kindCount = ["noun", "verb", "adj", "adv"].filter(function (k) { return kinds[k] || (k === "adj" && kinds.adjective) || (k === "adv" && kinds.adverb); }).length;
    var modelTerms = termList.filter(function (t) { return t && (t.pos === "noun" || t.pos === "verb" || t.pos === "adjective" || t.pos === "adverb"); });
    levels.push({
      level: 1, label: LABELS[1],
      score: clip(ratio(modelTerms.length, 30) * (0.4 + 0.15 * kindCount)),
      pass: !!(termList.length >= 5 && (kinds.noun || kinds.NOUN) && (kinds.verb || kinds.VERB)),
      missing: termList.length >= 5 ? (kinds.noun ? (kinds.verb ? [] : ["verb"]) : ["noun"]) : ["at least five terms"],
      action: "extend the text; not all parts of speech are represented"
    });

    var sortList = arr(sorts.sorts), violations = num(sorts.violations, 0), checks = num(sorts.checks, 1);
    levels.push({
      level: 2, label: LABELS[2],
      score: clip(0.6 * ratio(sortList.length, 3) + 0.4 * (1 - ratio(violations, checks))),
      pass: sortList.length >= 3 && violations === 0,
      missing: sortList.length < 3 ? ["at least three sorts"] : (violations ? ["taxonomy violations"] : []),
      action: "separate taxonomy and mereology; remove violations"
    });

    var gstats = graph.stats || {};
    var vertices = num(gstats.vertices, num(graph.vertices, Array.isArray(graph.vertices) ? graph.vertices.length : 0));
    var edges = num(gstats.edges, num(graph.edges, Array.isArray(graph.edges) ? graph.edges.length : 0));
    edges = Math.max(edges, arr(eq.equations).length);
    var isol = num(gstats.isol, num(graph.isol, Array.isArray(graph.isol) ? graph.isol.length : 0));
    levels.push({
      level: 3, label: LABELS[3],
      score: clip(0.5 * ratio(edges, 3) + 0.5 * (1 - ratio(isol, vertices) / 0.6)),
      pass: edges >= 3 && ratio(isol, vertices) < 0.6,
      missing: edges < 3 ? ["at least three edges"] : (ratio(isol, vertices) >= 0.6 ? ["too many isolated vertices"] : []),
      action: "find verb links between isolated entities"
    });

    var edgeList = arr(graph.hyperedges).length ? arr(graph.hyperedges) : arr(graph.relations);
    var signedCount = num(signed.signed, edgeList.filter(function (e) { return e && (e.polarity === 1 || e.polarity === -1 || e.polarity === "+" || e.polarity === "-"); }).length);
    levels.push({
      level: 4, label: LABELS[4],
      score: clip(ratio(signedCount, edgeList.length)),
      pass: signedCount >= 3,
      missing: signedCount >= 3 ? [] : ["at least three signed edges"],
      action: "assign signs: text → expert → data"
    });

    function unitKnown(x) {
      if (!x) return false;
      if (x.dimensionless_declared === true) return true;
      return !!(x.unit && x.unit !== "1" && x.unit_known !== false);
    }
    var quantities = arr(q.quantities), withUnit = num(q.withUnit, quantities.filter(unitKnown).length);
    var equations = arr(eq.equations), homogeneous = num(eq.homogeneous, equations.filter(function (e) { return e && e.homogeneous; }).length);
    levels.push({
      level: 5, label: LABELS[5],
      score: clip(0.5 * ratio(withUnit, quantities.length) + 0.5 * ratio(homogeneous, equations.length)),
      pass: quantities.length > 0 && withUnit === quantities.length && equations.length > 0 && homogeneous === equations.length,
      missing: withUnit < quantities.length ? ["unit on every quantity"] : (homogeneous < equations.length ? ["homogeneous equations"] : (equations.length ? [] : ["at least one equation"])),
      action: "add units; remove dimensional inhomogeneity"
    });

    var lawList = arr(laws.laws);
    levels.push({
      level: 6, label: LABELS[6],
      score: clip(ratio(lawList.length, 1)),
      pass: lawList.length >= 1,
      missing: lawList.length ? [] : ["at least one balance or closure law"],
      action: "check the candidate catalogue"
    });

    var dof = num(sys.dof, 0), overConflicts = num(sys.overConflicts, 0);
    var sysScore = overConflicts > 0 ? 0 : (dof > 0 ? 1 - dof / Math.max(1, num(sys.variables, 1)) : 1);
    levels.push({
      level: 7, label: LABELS[7],
      score: clip(sysScore),
      pass: dof === 0 && overConflicts === 0 && num(sys.variables, 0) > 0,
      missing: overConflicts ? ["over-determined conflict"] : (dof ? ["close " + dof + " degree(s) of freedom"] : (num(sys.variables, 0) ? [] : ["a system"])),
      action: "close under-blocks with planner suggestions"
    });

    var holdout = num(val.holdout, 0), method = String(val.method || "synthetic"), intervals = !!(val.intervals && (Array.isArray(val.intervals) ? val.intervals.length : true));
    levels.push({
      level: 8, label: LABELS[8],
      score: clip(0.5 * (holdout > 0 ? 1 : 0) + 0.3 * (method !== "synthetic" ? 1 : 0) + 0.2 * (intervals ? 1 : 0)),
      pass: method !== "synthetic" && holdout > 0 && intervals,
      missing: [holdout > 0 ? null : "holdout", method !== "synthetic" ? null : "calibration provenance", intervals ? null : "intervals"].filter(Boolean),
      action: "bind @data, split fit/holdout"
    });

    var observables = num(twin.observables, 0), estimator = !!twin.estimator, updates = num(twin.updates, 0);
    levels.push({
      level: 9, label: LABELS[9],
      score: clip(0.4 * (observables > 0 ? 1 : 0) + 0.3 * (estimator ? 1 : 0) + 0.3 * (updates > 0 ? 1 : 0)),
      pass: observables > 0 && estimator && updates > 0,
      missing: [observables ? null : "observables", estimator ? null : "estimator", updates ? null : "updates"].filter(Boolean),
      action: "assemble the state-estimation loop"
    });

    var index = levels.reduce(function (a, l, i) { return a + WEIGHTS[i] * l.score; }, 0);
    var frontier = 0;
    while (frontier < levels.length && levels[frontier].pass) frontier++;
    return {
      schema: "u3ve.ladder/1.0", levels: levels, index: Math.round(index * 1000) / 1000,
      frontier: frontier, level: frontier, label: frontier >= levels.length ? "digital twin" : levels[frontier].label,
      missing: frontier < levels.length ? levels[frontier].missing : [],
      action: frontier < levels.length ? levels[frontier].action : "validated twin; keep monitoring"
    };
  }

  U.Ladder = { WEIGHTS: WEIGHTS, LABELS: LABELS, evaluate: evaluate, ratio: ratio };
})(typeof window !== "undefined" ? window : globalThis);
