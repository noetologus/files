/* Problem–Formal Structure Alignment Engine (PFSAE-0.1).
   Deterministic half of the dual-basis pipeline:
   PRB reconstruction -> 14-group structural signature -> formal patterns ->
   seven-fit alignment -> composition proposal -> gaps -> B->A feedback.
   It never calls eval, never calls a solver and never presents a candidate as a
   constructed or validated model. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  var VERSION = "PFSAE-0.1";
  var GROUPS = [
    ["objects", "Объекты"], ["relations", "Отношения"], ["hierarchy", "Иерархия"],
    ["flows", "Потоки"], ["states", "Состояния"], ["transitions", "Переходы"],
    ["time", "Время"], ["uncertainty", "Неопределённость"], ["causality", "Причинность"],
    ["constraints", "Ограничения"], ["objective", "Цель"], ["resources", "Ресурсы"],
    ["feedback", "Обратная связь"], ["spatial", "Пространство / геометрия"]
  ].map(function (x) { return { key: x[0], label: x[1] }; });
  var GROUP_BY_KEY = Object.create(null);
  GROUPS.forEach(function (g) { GROUP_BY_KEY[g.key] = g; });

  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function low(v) { return str(v).toLowerCase(); }
  function uniq(a) { var seen = Object.create(null), out = []; arr(a).forEach(function (x) { var k = str(x); if (k && !seen[k]) { seen[k] = 1; out.push(k); } }); return out; }
  function has(t, words) { return words.some(function (w) { return t.indexOf(w) >= 0; }); }
  function round(v, d) { var p = Math.pow(10, d == null ? 3 : d); return Math.round(num(v, 0) * p) / p; }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function pocsValues(pocs, key) {
    var c = pocs && pocs.coordinates && pocs.coordinates[key];
    return c && arr(c.values) ? c.values : [];
  }
  function pocsKnown(pocs, key) {
    var c = pocs && pocs.coordinates && pocs.coordinates[key];
    return !!(c && !c.unknown && arr(c.values).length);
  }

  function textOf(instance, node, pocs) {
    return low([PS.PRB ? PS.PRB.textOf(instance, node) : "",
      pocsValues(pocs, "phenomenon").join(" "), pocsValues(pocs, "causal").join(" "),
      pocsValues(pocs, "function").join(" "), pocsValues(pocs, "transform").join(" "),
      pocsValues(pocs, "dynamic").join(" ")].join(" "));
  }

  function group(key, present, strength, evidence) {
    return { key: key, label: (GROUP_BY_KEY[key] || {}).label || key, present: !!present,
      strength: round(Math.max(0, Math.min(1, num(strength, present ? 0.6 : 0)))), evidence: uniq(evidence) };
  }

  function buildSignature(prb, instance, node, pocs, opts) {
    opts = opts || {};
    var t = textOf(instance, node, pocs);
    var comps = prb.components || {};
    var objects = arr(node && node.inputs).length + arr(node && node.outputs).length + (node && node.title ? 1 : 0);
    var relations = (node && (arr(node.tags).length || arr(node.inputs).length)) || has(t, ["связ", "отношен", "зависит", "координац", "сеть", "сетев"]);
    var path = node && arr(node.path);
    var hierarchy = path.length > 2 || has(t, ["иерарх", "уровень", "подсистем", "надсистем"]);
    var flows = has(t, ["поток", "flow", "перегруз", "нагруз", "пропускн", "очеред", "throughput", "распределен"]);
    var states = !!(comps.actualState && comps.actualState.status !== "UNKNOWN") || pocsKnown(pocs, "ontic");
    var dyn = pocsValues(pocs, "dynamic").filter(function (v) { return !/STATIC/.test(v); });
    var transitions = dyn.length > 0 || has(t, ["переход", "цикл", "динамик", "событи", "изменен", "режим"]);
    var time = dyn.length > 0 && !/UNKNOWN/.test(dyn.join(" ")) || has(t, ["час", "сутк", "год", "месяц", "горизонт", "интервал"]);
    var uncertainty = has(t, ["неопределен", "прогноз", "риск", "вероятн", "случайн", "сценар", "ошибк", "пропуск"]);
    var causal = pocsValues(pocs, "causal").some(function (v) { return v !== "UNRESOLVED"; }) || arr(node && node.failureModes).length > 0 || has(t, ["причин", "из-за", "механизм", "влияет", "приводит"]);
    var constraints = arr(node && node.constraints).length > 0 || pocsKnown(pocs, "constraint") || has(t, ["ограничен", "лимит", "бюджет", "не более", "не менее", "пропускн"]);
    var objective = has(t, ["цель", "оптимиз", "минимиз", "максимиз", "наилуч", "баланс", "план", "расписан", "критери"]) || pocsValues(pocs, "transform").some(function (v) { return /OPTIMIZE|CONTROL|PREDICT/.test(v); });
    var resources = has(t, ["ресурс", "мощност", "батаре", "гибкост", "бюджет", "топлив", "генерир", "заявк"]) || pocsKnown(pocs, "value");
    var feedback = has(t, ["обратн связ", "контур", "управлен", "регулир", "feedback", "mpc"]);
    var spatial = has(t, ["сеть", "тополог", "локал", "регион", "географ", "граф", "расстоян", "пространств"]);
    var evidence = [];
    if (objects) evidence.push("объекты: " + objects);
    if (flows) evidence.push("потоки/перегрузка в тексте");
    if (states) evidence.push("есть состояние или отклонение");
    if (causal) evidence.push("есть причинная гипотеза");
    if (constraints) evidence.push("есть ограничения");
    if (uncertainty) evidence.push("есть неопределённость/прогноз");
    var groups = [
      group("objects", objects > 0, objects ? 0.7 : 0, evidence),
      group("relations", relations, relations ? 0.7 : 0, ["связи/зависимости"]),
      group("hierarchy", hierarchy, hierarchy ? 0.6 : 0, ["уровни или путь"]),
      group("flows", flows, flows ? 0.7 : 0, ["поток/перегрузка/очередь"]),
      group("states", states, states ? 0.75 : 0, ["состояние/отклонение"]),
      group("transitions", transitions, transitions ? 0.65 : 0, ["переход/динамика"]),
      group("time", time, time ? 0.65 : 0, ["временной масштаб"]),
      group("uncertainty", uncertainty, uncertainty ? 0.6 : 0, ["неопределённость"]),
      group("causality", causal, causal ? 0.65 : 0, ["причинная гипотеза"]),
      group("constraints", constraints, constraints ? 0.75 : 0, ["ограничения"]),
      group("objective", objective, objective ? 0.6 : 0, ["цель/оптимизация"]),
      group("resources", resources, resources ? 0.6 : 0, ["ресурсы"]),
      group("feedback", feedback, feedback ? 0.55 : 0, ["обратная связь"]),
      group("spatial", spatial, spatial ? 0.55 : 0, ["пространство/топология"])
    ];
    var by = Object.create(null);
    groups.forEach(function (g) { by[g.key] = g; });
    // Engineer correction: explicit presence/strength wins, but is recorded.
    var patch = instance && instance.pfsae && instance.pfsae.signature;
    if (patch && typeof patch === "object") {
      Object.keys(patch).forEach(function (k) {
        if (!by[k]) return;
        var p = patch[k] || {};
        by[k].present = p.present == null ? by[k].present : !!p.present;
        if (p.strength != null) by[k].strength = round(Math.max(0, Math.min(1, num(p.strength, by[k].strength))));
        by[k].source = "engineer";
      });
    }
    var observability = "UNKNOWN";
    var epi = pocsValues(pocs, "epistemic");
    if (has(t, ["наблюдаем", "телеметр", "scada", "pmu", "измерен"]) || epi.some(function (v) { return /OBSERVED|EVIDENCE_/.test(v); })) observability = "PARTIAL";
    if (has(t, ["полная наблюдаемость", "все состояния измеряются"])) observability = "FULL";
    return {
      schema: "u3ve.problem-structural-signature/1.0", version: VERSION,
      id: "PSS." + str((instance && instance.id) || "problem"), groups: groups, byKey: by,
      vector: groups.reduce(function (o, g) { o[g.key] = g.present ? 1 : 0; return o; }, {}),
      observability: observability, unknowns: groups.filter(function (g) { return !g.present; }).map(function (g) { return g.key; }),
      evidence: uniq(groups.reduce(function (a, g) { return a.concat(g.evidence); }, [])),
      note: "Сигнатура — структурная предпосылка модели, не модель."
    };
  }

  function gapList(prb, signature, alignment) {
    var out = [];
    (prb.unknowns || []).forEach(function (k) {
      var c = prb.components && prb.components[k];
      out.push({ code: "G-PRB-" + k, kind: "PRB", field: k, message: (c && c.question) || ("Не задано: " + k) });
    });
    (alignment.selected || []).forEach(function (c) {
      c.blockers.forEach(function (b) { out.push({ code: b.code, kind: "BLOCKER", field: b.key, patternId: c.patternId, message: b.message }); });
      c.missing.forEach(function (k) { out.push({ code: "G-SIG-" + k, kind: "SIGNATURE", field: k, patternId: c.patternId, message: "Для паттерна «" + c.patternLabel + "» не подтверждён структурный признак: " + k }); });
    });
    var seen = Object.create(null);
    return out.filter(function (g) { var k = g.code + "|" + g.field + "|" + (g.patternId || ""); if (seen[k]) return false; seen[k] = 1; return true; });
  }

  function feedback(prb, signature, alignment, gaps) {
    var target = { states: "actualState", time: "temporal", uncertainty: "evidence", causality: "causal",
      constraints: "norm", objective: "desiredState", resources: "actualState", relations: "boundary",
      flows: "actualState", transitions: "temporal", feedback: "causal", hierarchy: "boundary", spatial: "boundary" };
    var out = [];
    (gaps || []).forEach(function (g) {
      if (g.kind === "PRB") return;
      var comp = target[g.field] || "";
      out.push({ from: g.patternId || "B", to: comp || "PRB", component: comp,
        question: g.message + (comp ? " Уточните компонент " + comp + " в PRB." : ""),
        action: "REVISE_PRB" });
    });
    return { direction: "B_TO_A", questions: out,
      note: "Формальный базис возвращает онтологии вопросы, которые она не задала." };
  }

  function statusOf(prb, alignment) {
    if (!prb.grammar || !prb.grammar.ok) return "NEEDS_RECONSTRUCTION";
    if (!alignment.selected || !alignment.selected.length) return "NEEDS_RECONSTRUCTION";
    return "POSITIONED";
  }

  function validatePatch(patch) {
    var errors = [], warnings = [];
    if (patch == null) return { ok: true, errors: errors, warnings: warnings };
    if (typeof patch !== "object" || Array.isArray(patch)) return { ok: false, errors: ["pfsae must be an object"], warnings: warnings };
    if (patch.acceptedPatternId && !(PS.UFKB && PS.UFKB.PATTERN_BY_ID[patch.acceptedPatternId])) errors.push("unknown acceptedPatternId: " + patch.acceptedPatternId);
    arr(patch.rejectedPatternIds).forEach(function (id) { if (!(PS.UFKB && PS.UFKB.PATTERN_BY_ID[id])) errors.push("unknown rejected pattern: " + id); });
    if (patch.signature != null && (typeof patch.signature !== "object" || Array.isArray(patch.signature))) errors.push("signature patch must be an object");
    if (patch.components != null && (typeof patch.components !== "object" || Array.isArray(patch.components))) errors.push("components patch must be an object");
    if (patch.status && ["POTENTIAL_MATCH", "STRUCTURALLY_MATCHED", "ASSUMPTIONS_CHECKED", "DATA_READY", "MODEL_CONSTRUCTED", "MODEL_VALIDATED", "CONTEXT_VALIDATED", "BLOCKED"].indexOf(patch.status) < 0) warnings.push("unknown engineer status: " + patch.status);
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  function position(instance, node, opts) {
    opts = opts || {};
    var pocs = opts.pocs || (PS.POCS && PS.POCS.position ? PS.POCS.position(instance, node, opts) : null);
    var prb = opts.prb || (PS.PRB ? PS.PRB.position(instance, node, { pocs: pocs }) : null);
    if (!prb) throw new Error("PRB module is not loaded");
    var patch = instance && instance.pfsae || null;
    if (patch && patch.components && typeof patch.components === "object") {
      Object.keys(patch.components).forEach(function (k) {
        if (!prb.components[k]) return;
        var p = patch.components[k] || {};
        if (p.value != null) prb.components[k].value = str(p.value);
        if (p.status != null) prb.components[k].status = str(p.status);
        prb.components[k].source = "engineer";
        prb.components[k].confidence = Math.max(0, Math.min(1, num(p.confidence, prb.components[k].confidence)));
      });
      prb.unknowns = Object.keys(prb.components).filter(function (k) { return prb.components[k].status === "UNKNOWN"; });
    }
    var signature = buildSignature(prb, instance, node, pocs, opts);
    var alignment = PS.UFKB ? PS.UFKB.align(prb, signature, opts) : { selected: [], candidates: [], blocked: [] };
    if (patch && patch.acceptedPatternId) {
      alignment.candidates.forEach(function (c) { c.engineerAccepted = c.patternId === patch.acceptedPatternId; });
      alignment.selected.forEach(function (c) { c.engineerAccepted = c.patternId === patch.acceptedPatternId; });
    }
    if (patch && arr(patch.rejectedPatternIds).length) {
      var rej = patch.rejectedPatternIds;
      alignment.selected = alignment.selected.filter(function (c) { return rej.indexOf(c.patternId) < 0; });
    }
    var composition = PS.UFKB ? PS.UFKB.compose(alignment, prb, signature) : null;
    var gaps = gapList(prb, signature, alignment);
    var fb = feedback(prb, signature, alignment, gaps);
    var status = statusOf(prb, alignment);
    return {
      schema: "u3ve.pfsae-position/1.0", version: VERSION, problemId: str(instance && instance.id),
      title: str(instance && instance.title || node && node.title), prb: prb, pocs: pocs,
      signature: signature, alignment: alignment, composition: composition, gaps: gaps, feedback: fb,
      status: status, engineer: patch || null,
      readiness: {
        ontological: round(Object.keys(prb.components).filter(function (k) { return prb.components[k].status !== "UNKNOWN"; }).length / 9),
        structural: round(signature.groups.filter(function (g) { return g.present; }).length / 14),
        candidates: alignment.selected.length, blocked: alignment.blocked.length,
         unknowns: signature.unknowns.length
      },
      caveat: "PFSAE позиционирует структуру; он не строит и не валидирует модель."
    };
  }

  function registry(pf, index, opts) {
    var rows = portfolio(pf, index, opts).rows;
    var alignments = [];
    rows.forEach(function (r) {
      if (!r.alignment) return;
      r.alignment.candidates.forEach(function (c) {
        alignments.push({
          schema: "u3ve.formal-alignment/1.0",
          alignmentId: "FA." + r.problemId + "." + c.patternId,
          problemId: r.problemId,
          prbConstruct: { categories: (r.prb && r.prb.categories) || [], unknowns: (r.prb && r.prb.unknowns) || [] },
          formalPattern: { patternId: c.patternId, name: c.patternLabel },
          formalTheories: c.theories, operations: c.operations,
          assumptions: c.assumptions, missingInformation: c.missing,
          incompatibilities: c.blockers.map(function (b) { return b.code; }),
          applicability: { status: c.status, context: "ENTERPRISE_PROBLEM" },
          assessment: c.fits, score: c.score,
          validationStatus: c.status === "INCOMPATIBLE" ? "BLOCKED" : "PENDING",
          engineerAccepted: !!c.engineerAccepted
        });
      });
    });
    return { schema: "u3ve.alignment-registry/1.0", version: VERSION,
      count: alignments.length, alignments: alignments,
      note: "Alignment Registry хранит связи PRB ↔ Formal Pattern ↔ UFKB; это не модели." };
  }

  function portfolio(pf, index, opts) {
    opts = opts || {};
    var rows = arr(pf && pf.instances).filter(function (x) { return x.status !== "rejected"; }).map(function (x) {
      var node = index && index.byId && x.canonicalNodeIds && index.byId[x.canonicalNodeIds[0]] || null;
      try { return position(x, node, Object.assign({ portfolio: pf }, opts)); }
      catch (e) { return { schema: "u3ve.pfsae-position/1.0", problemId: x.id, title: x.title, error: e.message, status: "ERROR" }; }
    });
    return { schema: "u3ve.pfsae-portfolio/1.0", rows: rows,
      positioned: rows.filter(function (r) { return r.status === "POSITIONED"; }).length,
      needsReconstruction: rows.filter(function (r) { return r.status === "NEEDS_RECONSTRUCTION"; }).length,
      note: "Портфельный срез PFSAE; кандидаты не являются построенными моделями." };
  }

  PS.PFSAE = {
    VERSION: VERSION, GROUPS: GROUPS, buildSignature: buildSignature, position: position,
    portfolio: portfolio, registry: registry, gapList: gapList, feedback: feedback, validatePatch: validatePatch,
    statusOf: statusOf, clone: clone
  };
})(typeof window !== "undefined" ? window : globalThis);
