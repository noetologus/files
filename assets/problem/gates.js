/* Engineering gates and traceability.
   A stage is not unlocked because a button was pressed.  Each gate states the
   evidence it needs and returns pass / conditional / blocked.  "Conditional"
   is deliberate: a preliminary specification may proceed with named hypotheses
   and unknowns, but the uncertainty stays visible in the deliverable. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};
  var O = PS.Ontology;

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function confirmed(pf) { return (pf.instances || []).filter(function (x) { return x.status === "confirmed"; }); }
  function active(pf) { return (pf.instances || []).filter(function (x) { return x.status !== "rejected"; }); }
  function ids(list, key) { var m = Object.create(null); (list || []).forEach(function (x) { m[x.id] = 1; }); return m; }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function result(id, label, status, reasons, metrics) {
    return { id: id, label: label, status: status, reasons: reasons || [], metrics: metrics || {} };
  }
  function worst(a, b) {
    var order = { pass: 0, skip: 1, conditional: 2, blocked: 3 };
    return order[a] >= order[b] ? a : b;
  }

  function traceability(pf) {
    var tr = pf.trace || {};
    var models = arr(tr.models), reqs = arr(tr.requirements), comps = arr(tr.components), tests = arr(tr.tests), scenarios = arr(tr.scenarios);
    var reqIds = ids(reqs), compIds = ids(comps), testIds = ids(tests);
    var d = [];
    function add(code, severity, msg, id) { d.push({ code: code, severity: severity, message: msg, id: id || "" }); }
    reqs.forEach(function (r) {
      if (!arr(r.problemIds).length) add("T-01", "error", "Требование не связано ни с одной проблемой: " + (r.title || r.id), r.id);
      if (!arr(r.acceptance).length) add("T-05", "warning", "У требования нет критериев приёмки: " + (r.title || r.id), r.id);
      arr(r.problemIds).forEach(function (pid) {
        if (!(pf.instances || []).some(function (x) { return x.id === pid; })) add("T-01", "error", "Требование ссылается на несуществующую проблему: " + pid, r.id);
      });
    });
    comps.forEach(function (c) {
      if (!arr(c.requirementIds).length) add("T-02", "error", "Компонент не связан ни с одним требованием: " + (c.title || c.id), c.id);
      arr(c.requirementIds).forEach(function (rid) { if (!reqIds[rid]) add("T-02", "error", "Компонент ссылается на несуществующее требование: " + rid, c.id); });
    });
    tests.forEach(function (t) {
      if (!arr(t.requirementIds).length) add("T-03", "error", "Тест не связан ни с одним требованием: " + (t.title || t.id), t.id);
      arr(t.requirementIds).forEach(function (rid) { if (!reqIds[rid]) add("T-03", "error", "Тест ссылается на несуществующее требование: " + rid, t.id); });
      arr(t.componentIds).forEach(function (cid) { if (!compIds[cid]) add("T-03", "error", "Тест ссылается на несуществующий компонент: " + cid, t.id); });
    });
    confirmed(pf).forEach(function (x) {
      var has = reqs.some(function (r) { return arr(r.problemIds).indexOf(x.id) >= 0; });
      if (!has) add("T-04", "warning", "Подтверждённая проблема не имеет требования: " + (x.title || x.id), x.id);
    });
    comps.forEach(function (c) {
      var has = tests.some(function (t) { return arr(t.componentIds).indexOf(c.id) >= 0; });
      if (!has) add("T-06", "warning", "Компонент не имеет теста: " + (c.title || c.id), c.id);
    });
    (pf.instances || []).forEach(function (x) {
      if (x.mathReadiness === "MR-2" || x.mathReadiness === "MR-3") {
        var hasModel = models.some(function (m) { return arr(m.problemIds).indexOf(x.id) >= 0; });
        if (!hasModel) add("T-07", "warning", "Модель объявлена формализованной, но в трассировке нет модели: " + (x.title || x.id), x.id);
      }
    });
    models.forEach(function (m) {
      if (!arr(m.problemIds).length) add("T-07", "error", "Модель не связана с проблемой: " + (m.title || m.id), m.id);
      if (!m.units) add("T-08", "warning", "У модели не заявлен контракт единиц: " + (m.title || m.id), m.id);
      if (!m.time) add("T-08", "warning", "У модели не заявлен временной горизонт: " + (m.title || m.id), m.id);
    });
    var chains = confirmed(pf).map(function (x) {
      var rs = reqs.filter(function (r) { return arr(r.problemIds).indexOf(x.id) >= 0; });
      var cs = comps.filter(function (c) { return arr(c.requirementIds).some(function (rid) { return rs.some(function (r) { return r.id === rid; }); }); });
      var ts = tests.filter(function (t) { return arr(t.componentIds).some(function (cid) { return cs.some(function (c) { return c.id === cid; }); }); });
      return { problemId: x.id, title: x.title, requirements: rs.map(function (r) { return r.id; }),
        components: cs.map(function (c) { return c.id; }), tests: ts.map(function (t) { return t.id; }) };
    });
    return { diagnostics: d, chains: chains, counts: { models: models.length, requirements: reqs.length, components: comps.length, tests: tests.length, scenarios: scenarios.length } };
  }

  /* Draft skeleton: explicitly a template, not a requirement.  The spec gate
     refuses it until a human confirms the wording and the acceptance criteria. */
  function skeleton(pf, opts) {
    opts = opts || {};
    pf = clone(pf);
    pf.trace = pf.trace || { models: [], requirements: [], components: [], tests: [], scenarios: [] };
    var have = Object.create(null);
    arr(pf.trace.requirements).forEach(function (r) { arr(r.problemIds).forEach(function (pid) { have[pid] = 1; }); });
    confirmed(pf).forEach(function (x, i) {
      if (have[x.id]) return;
      pf.trace.requirements.push({
        id: "req-draft-" + (i + 1), problemIds: [x.id], title: "Черновик требования: " + x.title,
        statement: "Система должна устранить проблему «" + x.title + "» в границах: " + (x.scope || "не задано") + ".",
        acceptance: [], status: "draft", origin: "template", createdAt: O.nowIso(opts.clock)
      });
    });
    return pf;
  }

  function gatePortfolio(pf, atlas, opts) {
    var reasons = [], metrics = {};
    var v = O.validatePortfolio(pf, atlas);
    metrics.instances = (pf.instances || []).length;
    metrics.confirmed = confirmed(pf).length;
    var errs = v.diagnostics.filter(function (d) { return d.severity === "error"; });
    var warns = v.diagnostics.filter(function (d) { return d.severity === "warning"; });
    if (errs.length) reasons.push("Схема портфеля: " + errs.length + " ошибок.");
    if (!metrics.confirmed) reasons.push("Нет ни одной подтверждённой проблемы предприятия.");
    confirmed(pf).forEach(function (x) {
      if (!arr(x.canonicalNodeIds).length) reasons.push("Подтверждённая проблема без канонического узла: " + (x.title || x.id));
      var als = (pf.alignments || []).filter(function (a) { return a.instanceId === x.id; });
      if (!als.some(function (a) { return a.status === "confirmed"; })) reasons.push("Нет ни одного подтверждённого соответствия узел↔экземпляр: " + (x.title || x.id));
      if (!arr(x.evidence).length) reasons.push("Нет доказательства/факта по проблеме: " + (x.title || x.id));
      if (!x.statement) reasons.push("Не сформулирована проблема предприятия: " + (x.title || x.id));
    });
    var aDiag = [];
    (pf.alignments || []).forEach(function (a) { arr(a.diagnostics).forEach(function (d) { if (d.severity === "error") aDiag.push(d); }); });
    if (aDiag.length) reasons.push("Соответствия содержат " + aDiag.length + " ошибок.");
    metrics.warnings = warns.length;
    var status = errs.length || !metrics.confirmed ? "blocked" : warns.length || reasons.length ? "conditional" : "pass";
    return result("G-ATLAS-PORTFOLIO", "Atlas → Portfolio", status, reasons, metrics);
  }

  function gateEnsemble(pf, atlas, opts) {
    var st = PS.Ensemble.structure(pf), reasons = [];
    var critical = st.conflicts.filter(function (c) {
      var a = (pf.instances || []).filter(function (x) { return x.id === c.a; })[0];
      var b = (pf.instances || []).filter(function (x) { return x.id === c.b; })[0];
      return Number(c.weight) >= 0.7 && a && b && a.status === "confirmed" && b.status === "confirmed" && c.status === "confirmed";
    });
    if (critical.length) reasons.push("Неразрешённых критических противоречий: " + critical.length + ".");
    if (st.cycles.length) reasons.push("Причинных циклов: " + st.cycles.length + " (проверьте, не причина ли это следствия).");
    var conf = confirmed(pf), isolatedConf = conf.filter(function (x) { return st.isolated.indexOf(x.id) >= 0; });
    if (isolatedConf.length) reasons.push("Изолированных подтверждённых проблем: " + isolatedConf.length + ".");
    if (conf.length > 1 && st.density < 0.1) reasons.push("Плотность типизированного графа низкая: " + st.density + ".");
    var status = critical.length ? "blocked" : (st.cycles.length || isolatedConf.length || conf.length < 1) ? "conditional" : "pass";
    return result("G-PORTFOLIO-ENSEMBLE", "Portfolio → Ensemble", status, reasons,
      { clusters: st.clusterCount, density: st.density, structuralRelations: st.structuralRelations, conflicts: st.conflicts.length });
  }

  function gateMath(pf, atlas, opts) {
    var reasons = [], rank = PS.Ensemble.rank(pf, { stability: false });
    var top = rank.rows.slice(0, Math.max(1, opts.top || 3)).map(function (r) { return r.instanceId; });
    var conf = confirmed(pf);
    var mr1 = 0;
    conf.forEach(function (x) {
      var important = top.indexOf(x.id) >= 0 || Number(x.profile && x.profile.importance) >= 6;
      if (important && x.mathReadiness === "MR-0") reasons.push("Ключевая проблема без структурной модели (MR-0): " + (x.title || x.id));
      if (x.mathReadiness === "MR-1" || x.mathReadiness === "MR-2" || x.mathReadiness === "MR-3") mr1++;
      if (x.mathReadiness === "MR-1" && !arr(x.mathNeeds && x.mathNeeds.variables).length) reasons.push("MR-1 без списка переменных: " + (x.title || x.id));
      if ((x.mathReadiness === "MR-2" || x.mathReadiness === "MR-3") && !arr(x.mathNeeds && x.mathNeeds.data).length) reasons.push("MR-2+ без источника данных: " + (x.title || x.id));
    });
    if (!conf.length) reasons.push("Нет подтверждённых проблем для математизации.");
    var status = !conf.length ? "blocked" : reasons.length ? "conditional" : "pass";
    return result("G-ENSEMBLE-MATH", "Ensemble → Math", status, reasons, { confirmed: conf.length, mr1: mr1, ranked: rank.rows.length });
  }

  function gateIntegration(pf, atlas, opts) {
    var tr = pf.trace || {}, models = arr(tr.models), reasons = [];
    var problemsWithModel = Object.create(null);
    models.forEach(function (m) {
      arr(m.problemIds).forEach(function (pid) { problemsWithModel[pid] = 1; });
      if (!m.units) reasons.push("Модель без контракта единиц: " + (m.title || m.id));
      if (!m.time) reasons.push("Модель без временного горизонта: " + (m.title || m.id));
      if (m.status !== "confirmed") reasons.push("Модель не подтверждена: " + (m.title || m.id));
    });
    var mr2 = (pf.instances || []).filter(function (x) { return x.status === "confirmed" && (x.mathReadiness === "MR-2" || x.mathReadiness === "MR-3"); });
    mr2.forEach(function (x) { if (!problemsWithModel[x.id]) reasons.push("Нет интегрированной модели для MR-2+: " + (x.title || x.id)); });
    var status = !models.length ? "conditional" : reasons.length ? "conditional" : "pass";
    return result("G-MATH-INTEGRATION", "Math → Integration", status, reasons, { models: models.length, mr2: mr2.length });
  }

  function gateArchitecture(pf, atlas, opts) {
    var tr = pf.trace || {}, comps = arr(tr.components), reqs = arr(tr.requirements), reasons = [];
    comps.forEach(function (c) {
      if (!arr(c.requirementIds).length) reasons.push("Компонент без требования: " + (c.title || c.id));
    });
    confirmed(pf).forEach(function (x) {
      var has = reqs.some(function (r) { return arr(r.problemIds).indexOf(x.id) >= 0; });
      if (!has) reasons.push("Подтверждённая проблема без требования: " + (x.title || x.id));
    });
    var status = !comps.length ? "conditional" : reasons.length ? "blocked" : "pass";
    return result("G-INTEGRATION-ARCHITECTURE", "Integration → Architecture", status, reasons, { components: comps.length, requirements: reqs.length });
  }

  function gateSpec(pf, atlas, opts) {
    var tr = pf.trace || {}, reqs = arr(tr.requirements), reasons = [];
    reqs.forEach(function (r) {
      if (!arr(r.acceptance).length) reasons.push("Требование без критериев приёмки: " + (r.title || r.id));
      if (r.status !== "confirmed") reasons.push("Требование не подтверждено: " + (r.title || r.id));
      if (!arr(r.problemIds).length) reasons.push("Требование без происхождения: " + (r.title || r.id));
    });
    confirmed(pf).forEach(function (x) {
      var has = reqs.some(function (r) { return arr(r.problemIds).indexOf(x.id) >= 0; });
      if (!has) reasons.push("Проблема без требования: " + (x.title || x.id));
    });
    var status = !reqs.length ? "conditional" : reasons.length ? "blocked" : "pass";
    return result("G-ARCHITECTURE-SPEC", "Architecture → Specification", status, reasons, { requirements: reqs.length });
  }

  function gatePrototype(pf, atlas, opts) {
    var tr = pf.trace || {}, comps = arr(tr.components), tests = arr(tr.tests), reasons = [];
    comps.forEach(function (c) {
      var has = tests.some(function (t) { return arr(t.componentIds).indexOf(c.id) >= 0; });
      if (!has) reasons.push("Компонент без теста: " + (c.title || c.id));
    });
    tests.forEach(function (t) {
      if (t.status !== "passed") reasons.push("Тест не пройден: " + (t.title || t.id));
    });
    if (!comps.length) reasons.push("Нет компонентов прототипа.");
    var status = !comps.length ? "blocked" : reasons.length ? "blocked" : "pass";
    return result("G-SPEC-PROTOTYPE", "Specification → Prototype", status, reasons, { components: comps.length, tests: tests.length });
  }

  var ORDER = ["G-ATLAS-PORTFOLIO", "G-PORTFOLIO-ENSEMBLE", "G-ENSEMBLE-MATH", "G-MATH-INTEGRATION",
    "G-INTEGRATION-ARCHITECTURE", "G-ARCHITECTURE-SPEC", "G-SPEC-PROTOTYPE"];

  function runAll(pf, atlas, opts) {
    opts = opts || {};
    var gates = [gatePortfolio(pf, atlas, opts), gateEnsemble(pf, atlas, opts), gateMath(pf, atlas, opts),
      gateIntegration(pf, atlas, opts), gateArchitecture(pf, atlas, opts), gateSpec(pf, atlas, opts), gatePrototype(pf, atlas, opts)];
    var blocked = gates.filter(function (g) { return g.status === "blocked"; });
    var conditional = gates.filter(function (g) { return g.status === "conditional"; });
    var next = null;
    for (var i = 0; i < gates.length; i++) { if (gates[i].status !== "pass") { next = gates[i]; break; } }
    return { schema: "u3ve.problem-gates/1.0", gates: gates, blocked: blocked.length, conditional: conditional.length,
      passed: gates.filter(function (g) { return g.status === "pass"; }).length, next: next ? next.id : null,
      ok: blocked.length === 0, readyForSpec: !blocked.length && gates[1].status === "pass" && gates[2].status === "pass" };
  }

  PS.Gates = {
    ORDER: ORDER, traceability: traceability, skeleton: skeleton, runAll: runAll,
    gatePortfolio: gatePortfolio, gateEnsemble: gateEnsemble, gateMath: gateMath,
    gateIntegration: gateIntegration, gateArchitecture: gateArchitecture,
    gateSpec: gateSpec, gatePrototype: gatePrototype
  };
})(typeof window !== "undefined" ? window : globalThis);
