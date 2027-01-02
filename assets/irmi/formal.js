/* IRMI P0.2 — evidence-based alignment against the formal registry.
   The registry is data (patterns, theories, features, rules). This module
   computes pattern predicates, six fit components, hard checks and the status
   ladder. No constant score and no manual status promotion. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var IRMI = U.IRMI = U.IRMI || {};
  var LADDER = ["POTENTIAL_MATCH", "STRUCTURALLY_MATCHED", "ASSUMPTIONS_CHECKED", "DATA_READY", "MODEL_CONSTRUCTED", "MODEL_VALIDATED", "CONTEXT_VALIDATED"];
  var TIME_LABEL = { unknown: "unknown", none: "no time", static: "static", discrete: "discrete", continuous: "continuous", hybrid: "hybrid" };
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function r2(v) { return Math.round(Number(v || 0) * 100) / 100; }
  function timeMatch(rt, tt) {
    if (tt === "none") return { v: 1, ok: true, note: "theory is time-independent" };
    if (rt === "unknown") return { v: 0.6, ok: null, note: "record time is unknown; H1 not evaluated" };
    if (rt === tt) return { v: 1, ok: true, note: "time classes match" };
    if (["static|discrete", "discrete|static", "discrete|hybrid", "hybrid|discrete", "continuous|hybrid", "hybrid|continuous"].indexOf(rt + "|" + tt) >= 0) return { v: 0.6, ok: null, note: "time classes are adjacent; an interface is required" };
    return { v: 0, ok: false, note: "H1: record " + TIME_LABEL[rt] + ", theory " + TIME_LABEL[tt] };
  }
  function align(rec, sig, registry) {
    registry = registry || {};
    var F = sig.features, D = sig.dims;
    var patterns = arr(registry.patterns).map(function (p) {
      var req = arr(p.predicates_v02 && p.predicates_v02.required || p.required).slice();
      var forb = arr(p.predicates_v02 && p.predicates_v02.forbidden || p.forbidden).slice();
      var missing = req.filter(function (f) { return !F[f] || !F[f].present; });
      var forbidden = forb.filter(function (f) { return F[f] && F[f].present; });
      var score = req.length ? (req.length - missing.length) / req.length : 0;
      return { id: p.id, name: p.name, status: forbidden.length ? "EXCLUDED" : missing.length ? "PARTIAL" : "MATCHED",
        score: r2(score), missing: missing, forbidden_hit: forbidden, theories: arr(p.theories), klir_min: p.klir_min || 0,
        questions: str(p.questions), atlas_share: p.atlas_share || 0 };
    });
    var EVAL = { DECISION: 1, GAME: 1, OPT: 1, ALLOC: 1 };
    var UNIT = { PHYS: 1, ECON: 1, CAPACITY: 1, EST: 1, IDENT: 1, FORECAST: 1, RISK: 1 };
    var unitless = rec.states.filter(function (s) { return s.scale === "numeric" && !s.unit; }).length;
    var theories = arr(registry.theories).map(function (t) {
      var pat = patterns.filter(function (x) { return x.id === t.pattern; })[0] || { status: "PARTIAL", score: 0, missing: [] };
      var onto = 0, missingDims = [];
      arr(t.requires).forEach(function (d) { onto += Math.min(1, (D[d] || 0) / 0.75); if (!(D[d] >= 0.3)) missingDims.push(d); });
      onto = t.requires.length ? onto / t.requires.length : 0;
      var tm = timeMatch(sig.time, t.time || "none");
      var unc = t.uncertainty === "det" ? 1 : (sig.uncertainty === t.uncertainty ? 1 : (sig.uncertainty === "det" ? 0.5 : 0.75));
      var kl = sig.klir >= (t.klir_min || 0) ? 1 : Math.max(0, sig.klir / Math.max(1, t.klir_min || 1));
      var dataLv = arr(t.requires).filter(function (d) { return d === "D8" || d === "D4"; }).map(function (d) { return D[d] || 0; });
      var data = dataLv.length ? Math.min.apply(null, dataLv) : (D.D8 || 0);
      var hard = [{ id: "H1", name: "time class mismatch", ok: tm.ok, detail: tm.note }];
      if (t.pattern === "CAUSAL" || t.id === "S.CAUSAL") hard.push({ id: "H2", name: "causal question without do-semantics", ok: !!F.interventions.present, detail: F.interventions.present ? "intervention evidence exists" : "no intervention evidence" });
      if (UNIT[t.pattern] && /[ATOMC]/.test(t.families)) hard.push({ id: "H3", name: "dimensional heterogeneity", ok: unitless === 0, detail: unitless ? unitless + " numeric states have no unit" : "all numeric states have units" });
      hard.push({ id: "H4", name: "insufficient Klir level", ok: sig.klir >= (t.klir_min || 0), detail: "record " + sig.klir + ", theory needs >= " + (t.klir_min || 0) });
      if (EVAL[t.pattern]) hard.push({ id: "H6", name: "unknown evaluator", ok: !!F.evaluator.present, detail: F.evaluator.present ? "goal has a stakeholder" : "no goal with a stakeholder" });
      if (t.pattern === "EST" || t.pattern === "IDENT") hard.push({ id: "H5", name: "identifiability", ok: null, detail: "checked by the synthesis kernel (Jacobian rank), not by this layer" });
      var failed = hard.filter(function (h) { return h.ok === false; });
      var fits = { onto: r2(onto), struct: r2(pat.score), time: r2(tm.v), unc: r2(unc), klir: r2(kl), data: r2(data) };
      var W = registry.fit_weights || { onto: 0.30, struct: 0.25, time: 0.15, unc: 0.10, klir: 0.10, data: 0.10 };
      var score = r2(W.onto * fits.onto + W.struct * fits.struct + W.time * fits.time + W.unc * fits.unc + W.klir * fits.klir + W.data * fits.data);
      var rank = 0;
      if (pat.status !== "EXCLUDED" && !failed.length) {
        if (pat.status === "MATCHED") rank = 1;
        if (rank === 1 && rec.confirmations && rec.confirmations.assumptions && rec.confirmations.assumptions[t.id] === true) rank = 2;
        if (rank === 2 && arr(t.requires).every(function (d) { return (D[d] || 0) >= 0.75; })) rank = 3;
        if (rank === 3 && rec.confirmations && rec.confirmations.models.built.indexOf(t.id) >= 0) rank = 4;
        if (rank === 4 && rec.confirmations.models.validated.indexOf(t.id) >= 0) rank = 5;
        if (rank === 5 && rec.confirmations.models.context.indexOf(t.id) >= 0) rank = 6;
      }
      return { id: t.id, name: t.name, pattern: t.pattern, families: t.families, time: t.time, uncertainty: t.uncertainty,
        klir_min: t.klir_min || 0, requires: t.requires, missing_dims: missingDims, fits: fits, score: score,
        hard: hard, status: failed.length || pat.status === "EXCLUDED" ? "INCOMPATIBLE" : LADDER[rank], rank: failed.length || pat.status === "EXCLUDED" ? -1 : rank,
        assumptions: str(t.assumptions), limitations: str(t.limitations), answers: str(t.answers), composable_with: arr(t.composable_with) };
    });
    var best = {};
    theories.forEach(function (t) { if (t.status === "INCOMPATIBLE") return; var b = best[t.pattern]; if (!b || t.rank > b.rank || (t.rank === b.rank && t.score > b.score)) best[t.pattern] = t; });
    var prior = {}; patterns.forEach(function (p) { prior[p.id] = (p.atlas_share || 0) / 100; });
    var selected = Object.keys(best).sort(function (a, b) { return (prior[b] || 0) - (prior[a] || 0) || best[b].score - best[a].score || a.localeCompare(b); }).slice(0, 5).map(function (k) { return best[k]; });
    var undeclared = [], reconciliations = [];
    for (var i = 0; i < selected.length; i++) for (var j = i + 1; j < selected.length; j++) {
      var a = selected[i], b = selected[j];
      if (arr(a.composable_with).indexOf(b.id) < 0 && arr(b.composable_with).indexOf(a.id) < 0) undeclared.push({ kind: "UNDECLARED", a: a.id, b: b.id, detail: "compatibility is not declared in either passport" });
      if (a.time !== b.time && a.time !== "none" && b.time !== "none") reconciliations.push({ kind: "TIME", a: a.id, b: b.id, detail: TIME_LABEL[a.time] + " vs " + TIME_LABEL[b.time] + ": an interface is required" });
      if (a.uncertainty !== b.uncertainty) reconciliations.push({ kind: "UNCERTAINTY", a: a.id, b: b.id, detail: a.uncertainty + " vs " + b.uncertainty + ": a transfer scheme is required" });
    }
    var maxRank = theories.reduce(function (m, t) { return Math.max(m, t.rank); }, -1);
    return { schema: "irmi.alignment/0.2", maxKlir: sig.klir, patterns: patterns.sort(function (a, b) { return b.score - a.score || a.id.localeCompare(b.id); }),
      theories: theories.sort(function (a, b) { return b.rank - a.rank || b.score - a.score || a.id.localeCompare(b.id); }),
      composition: { selected: selected.map(function (t) { return t.id; }), conflicts: [], reconciliations: reconciliations, undeclared: undeclared,
        status: selected.length ? "COMPOSED" : "NO_MODEL", note: reconciliations.length ? "composition proposed; " + reconciliations.length + " time/uncertainty reconciliations need justification" : "composition proposed without reconciliations" },
      ladder: { max: maxRank >= 0 ? LADDER[maxRank] : null, counts: LADDER.map(function (s) { return [s, theories.filter(function (t) { return t.status === s; }).length]; }) },
      summary: { incompatible: theories.filter(function (t) { return t.status === "INCOMPATIBLE"; }).length, candidates: theories.filter(function (t) { return t.status !== "INCOMPATIBLE"; }).length,
        patterns_matched: patterns.filter(function (p) { return p.status === "MATCHED"; }).length, patterns_partial: patterns.filter(function (p) { return p.status === "PARTIAL"; }).length } };
  }
  function questions(rec, sig, alignment, ddd, diagnostics, registry) {
    var out = [], seen = Object.create(null), FR = {};
    arr(registry && registry.features).forEach(function (f) { FR[f.id] = f; });
    function q(trigger, text, target, unlocks, extra) { var k = trigger + "|" + target + "|" + text.slice(0, 40); if (seen[k]) return; seen[k] = 1; out.push(Object.assign({ id: "q" + (out.length + 1), trigger: trigger, text: text, target: target, unlocks: arr(unlocks).slice().sort(), priority: 0 }, extra || {})); }
    function unlock(ids) { return ids.reduce(function (s, id) { var t = alignment.theories.filter(function (x) { return x.id === id; })[0]; return s + (t ? Math.max(0.2, t.score) : 0); }, 0); }
    alignment.patterns.filter(function (p) { return p.status === "PARTIAL" && p.score >= 0.5; }).forEach(function (p) {
      p.missing.forEach(function (f) { var fr = FR[f] || {}; q("predicate_missing", "Нет признака «" + (fr.name || f) + "» (" + (fr.rule || "") + "). Паттерн «" + p.name + "» откроет: " + p.theories.join(", ") + ". " + p.questions, f, p.theories, { rule: fr.rule, dim: fr.dim }); });
    });
    var gap = IRMI.reality.gapQuestions(rec, sig, ddd, diagnostics);
    gap.questions.forEach(function (x) { q(x.trigger, x.text, x.target, [], x); });
    alignment.theories.filter(function (t) { return t.status === "INCOMPATIBLE"; }).forEach(function (t) {
      t.hard.filter(function (h) { return h.ok === false; }).forEach(function (h) { q(h.id.toLowerCase() + "_blocked", "Проверка «" + h.name + "» блокирует " + t.id + ": " + h.detail + ".", h.id, [t.id], { rule: h.id }); });
    });
    alignment.theories.filter(function (t) { return t.rank === 1; }).forEach(function (t) { q("assumption", "Предпосылки " + t.id + ": " + t.assumptions + ". Подтверждаются ли они?", t.id, [t.id]); });
    ddd.objects.forEach(function (o) { q("ddd_confirm", "DDD «" + o.type + "»: " + o.name + ". Подтвердите, отвергните или уточните участников.", o.type, [], { ddd: o.id }); });
    diagnostics.filter(function (d) { return d.severity !== "info"; }).forEach(function (d) { q("validator", (d.fix ? d.fix + " " : "") + "(" + d.msg + ")", d.rule, [], { rule: d.rule }); });
    alignment.composition.reconciliations.concat(alignment.composition.undeclared).forEach(function (c) { q("composition_" + c.kind.toLowerCase(), "Теории " + c.a + " и " + c.b + ": " + c.detail + ". Как они соединяются?", c.kind, [c.a, c.b]); });
    out.forEach(function (x) { x.priority = r2(unlock(x.unlocks)); });
    out.sort(function (a, b) { return b.priority - a.priority || a.id.localeCompare(b.id); });
    return { schema: "irmi.questions/0.2", questions: out, count: out.length };
  }
  function fragment(rec, alignment, questions) {
    var L = [];
    L.push("# Фрагмент ТЗ · " + (rec.title || rec.id));
    L.push("");
    L.push("## Проблемное ядро");
    L.push("- запись: `" + rec.id + "`; источник: `" + (rec.source && rec.source.ref || "manual") + "`");
    L.push("- время: **" + rec.time.kind + "**; уровень Клира: **" + (alignment && alignment.maxKlir == null ? "—" : alignment.maxKlir) + "**");
    L.push("");
    L.push("## Кандидатные формальные теории");
    if (!alignment || !alignment.composition.selected.length) L.push("- нет допустимой композиции; сначала устраните blocking-вопросы.");
    else alignment.composition.selected.forEach(function (id) {
      var t = alignment.theories.filter(function (x) { return x.id === id; })[0];
      L.push("- **" + id + "** — " + (t && t.name || "") + "; score " + (t && t.score || 0) + "; " + (t && t.assumptions || ""));
    });
    L.push("");
    L.push("## Обязательные вопросы до модели");
    questions.questions.slice(0, 12).forEach(function (q, i) { L.push((i + 1) + ". [" + q.trigger + "] " + q.text + (q.unlocks && q.unlocks.length ? " → " + q.unlocks.join(", ") : "")); });
    L.push("");
    L.push("## Статус");
    L.push("Это фрагмент исследования, а не подтверждённая модель. Статус теории не выше `" + (alignment && alignment.ladder.max || "POTENTIAL_MATCH") + "`; неизвестное не заменяется нулём.");
    return L.join("\n");
  }
  function counterfactual(records, registry) {
    var recs = arr(records), out = {};
    IRMI.reality.DIMS.forEach(function (d) { out[d] = { dim: d, nodes: 0, opened: 0, mean_opened: 0, baseline: 0 }; });
    recs.forEach(function (rec) {
      var sig = IRMI.reality.signature(rec), base = align(rec, sig, registry);
      var baseCandidates = base.summary.candidates;
      IRMI.reality.DIMS.forEach(function (d) {
        if ((sig.dims[d] || 0) >= 0.3) return;
        var copy = JSON.parse(JSON.stringify(sig));
        copy.dims[d] = 0.75;
        var alt = align(rec, copy, registry);
        var delta = Math.max(0, alt.summary.candidates - baseCandidates);
        out[d].nodes++; out[d].opened += delta; out[d].baseline += baseCandidates;
      });
    });
    var rows = IRMI.reality.DIMS.map(function (d) {
      var x = out[d]; x.mean_opened = x.nodes ? r2(x.opened / x.nodes) : 0;
      x.mean_baseline = x.nodes ? r2(x.baseline / x.nodes) : 0;
      return x;
    }).sort(function (a, b) { return b.mean_opened - a.mean_opened || b.nodes - a.nodes || a.dim.localeCompare(b.dim); });
    return { schema: "irmi.counterfactual/0.2", dimensions: rows, note: "raising one empty dimension to 0.75 is a sensitivity test, not evidence" };
  }
  function auditRecords(records, registry) {
    var rows = arr(records).map(function (r) {
      var sig = IRMI.reality.signature(r), al = align(r, sig, registry);
      return { id: r.id, title: r.title, time: sig.time, klir: sig.klir, dims: sig.dims, ladder: al.ladder.max, selected: al.composition.selected, questions: questions(r, sig, al, { objects: [] }, [], registry).count };
    });
    return { schema: "irmi.audit/0.2", records: rows, count: rows.length };
  }
  IRMI.formal = { LADDER: LADDER, align: align, questions: questions, fragment: fragment, auditRecords: auditRecords, counterfactual: counterfactual, timeMatch: timeMatch };
})(typeof window !== "undefined" ? window : globalThis);
