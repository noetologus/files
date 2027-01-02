/* AI Ontology Assistant contract.
   The assistant may propose alignments, questions, hypotheses and relations.
   It may never confirm them.  The offline adapter is deterministic and uses the
   engine's own diagnostics; a real LLM adapter can be injected by the host. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  function clean(s) { return String(s == null ? "" : s).trim(); }
  function uniq(a) { var seen = Object.create(null), out = []; (a || []).forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } }); return out; }

  function offline(input) {
    input = input || {};
    var a = input.alignment || {}, node = input.node || (a.best && a.best.node) || null;
    var q = clean(input.query || a.query);
    var questions = PS.Alignment.questions(a, node);
    var missing = [];
    if (node) {
      if (!node.inputs.length) missing.push("inputs");
      if (!node.outputs.length) missing.push("outputs");
      if (!node.constraints.length) missing.push("constraints");
      if (!node.metrics.length) missing.push("metrics");
      if (!node.evidence.length) missing.push("evidence");
    }
    var diagCodes = (a.diagnostics || []).map(function (d) { return d.code; });
    if (!missing.length && !diagCodes.length) missing.push("scope-specifics");
    var hypotheses = [];
    if (diagCodes.indexOf("A-02") >= 0) hypotheses.push("Описание допускает два разных узла; различающий признак пока не назван.");
    if (diagCodes.indexOf("A-05") >= 0) hypotheses.push("Направление «причина → следствие» может быть перевёрнуто.");
    if (diagCodes.indexOf("A-09") >= 0) hypotheses.push("Техническая проблема может быть симптомом информационного пробела.");
    var relationProposals = [];
    if (input.neighbors && node) {
      (input.neighbors.candidates || []).slice(0, 3).forEach(function (c) {
        relationProposals.push({
          source: input.instanceId || "", target: c.nodeId, type: "ASSOCIATED_WITH",
          weight: Math.max(0.2, Math.min(1, c.score)), confidence: 0.35,
          status: "proposed", origin: "ai",
          rationale: "Ближайший узел по навигационному сходству; тип связи требует подтверждения инженером."
        });
      });
    }
    return {
      schema: "u3ve.problem-ai.proposal/1.0", origin: "ai", model: "offline-rules",
      status: "proposed", query: q,
      summary: node ? "Лучший канонический кандидат: «" + node.title + "». " + (a.decision === "accept" ? "Сходство выше порога, но решение остаётся за инженером." : "Сходство ниже порога уверенного принятия; проверьте альтернативы и уровень узла.") : "Кандидат не найден.",
      questions: questions, missingFacets: uniq(missing), hypotheses: hypotheses,
      relationProposals: relationProposals,
      confidence: a.best ? Math.min(0.8, Math.max(0.1, Number(a.best.score || 0))) : 0.1,
      caveat: "Предложение ИИ не является истиной. Подтверждение, отклонение и причина сохраняются в журнале."
    };
  }

  function create(adapter) {
    var impl = adapter && typeof adapter.propose === "function" ? adapter : { propose: offline };
    return {
      propose: function (input) {
        var raw;
        try { raw = impl.propose(input || {}); }
        catch (e) { return { ok: false, error: String(e && e.message || e), proposal: offline(input || {}) }; }
        if (!raw || typeof raw !== "object") return { ok: false, error: "adapter returned no proposal", proposal: offline(input || {}) };
        var p = {
          schema: raw.schema || "u3ve.problem-ai.proposal/1.0",
          origin: "ai", model: clean(raw.model || "external"),
          status: "proposed",
          query: clean(raw.query || (input && input.query) || ""),
          summary: clean(raw.summary || ""),
          questions: uniq((raw.questions || []).map(clean)),
          missingFacets: uniq(raw.missingFacets || []),
          hypotheses: uniq(raw.hypotheses || []),
          relationProposals: [],
          confidence: Math.max(0, Math.min(1, Number(raw.confidence || 0))),
          caveat: "Предложение ИИ не является истиной. Подтверждение, отклонение и причина сохраняются в журнале."
        };
        (raw.relationProposals || []).forEach(function (r) {
          if (!r || !PS.Relations.TYPES[r.type]) return;
          p.relationProposals.push({
            source: clean(r.source), target: clean(r.target), type: r.type,
            weight: Math.max(0, Math.min(1, Number(r.weight == null ? 0.5 : r.weight))),
            confidence: Math.max(0, Math.min(1, Number(r.confidence == null ? 0.4 : r.confidence))),
            status: "proposed", origin: "ai", rationale: clean(r.rationale)
          });
        });
        return { ok: true, proposal: p };
      }
    };
  }

  function review(pf) {
    var out = [];
    var sum = PS.Portfolio.summary(pf);
    if (!sum.confirmed) out.push({ severity: "warning", code: "AI-01", message: "Нет подтверждённых проблем: портфель ещё не является основанием для ТЗ." });
    if (sum.confirmed && sum.relations === 0) out.push({ severity: "warning", code: "AI-02", message: "Подтверждённые проблемы не связаны: это список, а не модель проблемного пространства." });
    if (sum.confirmedRelations < sum.relations) out.push({ severity: "info", code: "AI-03", message: "Часть связей не подтверждена; они участвуют в расчёте с пониженным весом." });
    (pf.instances || []).forEach(function (x) {
      if (x.status === "confirmed" && !(x.evidence || []).length) out.push({ severity: "warning", code: "AI-04", message: "Подтверждено без доказательства: " + x.title, instanceId: x.id });
      if (x.status === "confirmed" && x.mathReadiness === "MR-0") out.push({ severity: "info", code: "AI-05", message: "Нет структурной модели: " + x.title, instanceId: x.id });
    });
    return out;
  }

  PS.AI = { offline: offline, create: create, review: review };
})(typeof window !== "undefined" ? window : globalThis);
