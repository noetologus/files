/* Demo basis — three real Atlas nodes from three blocks, scored, ported,
   neighbour-closed and positioned by OPE. It is a starting point, not a
   fixture: every value below is an explicit engineer choice, and the UI lets
   the user change or delete it. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var D = {};

  var NODES = ["N2G04", "N3c26b4e76a6", "ND3010"];
  var SCORES = {
    similarity: 5, applicability: 4, importance: 5, consequences: 4,
    urgency: 3, frequency: 4, confidence: 3, dataCompleteness: 2
  };
  var BASIS = {
    similarity: "Экземпляр создан из этого узла Атласа.",
    applicability: "Есть доступ к процессу и владельцу решения.",
    importance: "Влияет на целевой показатель программы.",
    consequences: "Без решения растут потери и риск срыва сроков.",
    urgency: "Срок в текущем квартале.",
    frequency: "Проблема воспроизводится регулярно.",
    confidence: "Оценка опирается на паспорт и документы, не на измерения.",
    dataCompleteness: "Ряды есть частично; измерения не подтверждены."
  };
  var PORTS = {
    N2G04: [
      { direction: "in", name: "Спрос на гибкость", symbol: "P_demand", unit: "MW" },
      { direction: "out", name: "Доступная гибкость", symbol: "P_flex", unit: "MW" },
      { direction: "control", name: "Диспетчерское управление", symbol: "P_dispatch", unit: "MW", bounds: [0, 200] },
      { direction: "constraint", name: "Предел сети", symbol: "P_grid_limit", unit: "MW", op: "<=", value: 250 }
    ],
    N3c26b4e76a6: [
      { direction: "in", name: "Выдача оффшор-парка", symbol: "P_wind", unit: "MW" },
      { direction: "out", name: "Экспорт в сеть", symbol: "P_export", unit: "MW" },
      { direction: "control", name: "Ограничение выдачи", symbol: "P_curtail", unit: "MW", bounds: [0, 500] },
      { direction: "constraint", name: "Предел выдачи", symbol: "P_export_limit", unit: "MW", op: "<=", value: 500 }
    ],
    ND3010: [
      { direction: "in", name: "Объём потребления", symbol: "E_volume", unit: "MWh" },
      { direction: "out", name: "Сетевой тариф", symbol: "Tariff", unit: "EUR/MWh" },
      { direction: "control", name: "Тарифное предложение", symbol: "Tariff_offer", unit: "EUR/MWh", bounds: [0, 120] },
      { direction: "constraint", name: "Потолок тарифа", symbol: "Tariff_cap", unit: "EUR/MWh", op: "<=", value: 120 }
    ]
  };
  var REQS = [
    { id: "REQ-001", text: "Обеспечить управляемую гибкость не менее 200 МВт к 2028 году.", source: "TZ §4.1", priority: "must", node: "N2G04" },
    { id: "REQ-002", text: "Согласовать выдачу оффшор-парка без перегрузки сети.", source: "TZ §4.2", priority: "must", node: "N3c26b4e76a6" },
    { id: "REQ-003", text: "Оценить влияние сетевых тарифов на бизнес-кейс предприятия.", source: "TZ §4.3", priority: "should", node: "ND3010" }
  ];

  function pickTheory(pos) {
    var th = pos && pos.alignment && pos.alignment.theories || [];
    for (var i = 0; i < th.length; i++) {
      var t = th[i];
      if (t.status === "INCOMPATIBLE") continue;
      var hardFail = (t.hard || []).some(function (h) { return h.ok === false; });
      if (!hardFail && t.status === "STRUCTURALLY_MATCHED") return t.id;
    }
    for (var j = 0; j < th.length; j++) if (th[j].status !== "INCOMPATIBLE") return th[j].id;
    return null;
  }

  D.build = function (catalog, reg, opts) {
    opts = opts || {};
    var C = U.BasisCore, A = U.BasisOPE;
    if (!C || !A) return { ok: false, message: "Basis core or OPE adapter is not loaded" };
    var now = opts.now || new Date().toISOString();
    var basket = C.newBasket({
      id: "basis-eh3-demo", title: "Базис проблем EH3 · демо", org: "Energy Holland 3",
      purpose: "Показать онтологическую площадку: несколько узлов, восемь осей, соседи, гейты, МР.",
      lang: "ru", now: now,
      policy: {
        targetBlocks: ["Гибкость, стандарты, технологии", "Сети, активы и генерация", "Рынки, финансы, регулирование"],
        targetLayers: ["tech", "metric"],
        allowOpenFrontier: false, minInstances: 2
      }
    });
    var reqs = {};
    REQS.forEach(function (r) {
      var req = C.newRequirement({ id: r.id, text: r.text, source: r.source, priority: r.priority, status: "open", now: now });
      basket.requirements.push(req); reqs[r.id] = req;
    });

    NODES.forEach(function (nodeId, idx) {
      var node = null;
      (catalog || []).some(function (n) { if ((n.i || n.nodeId) === nodeId) { node = n; return true; } return false; });
      if (!node) return;
      var inst = C.newInstance(node, { now: now, id: "pi-" + String(idx + 1).padStart(3, "0") });
      basket.instances.push(inst);
      inst.title = node.l;
      inst.statement = node.prob || "";
      inst.owner = "Инженер-методолог";
      inst.stakeholders = ["Сетевой оператор", "Владелец актива"];
      inst.comment = "Демо-экземпляр: оценки и решения можно менять.";
      C.AXES.forEach(function (a) { C.setScore(inst, a, SCORES[a], BASIS[a], now, basket.policy); });
      (PORTS[nodeId] || []).forEach(function (p) { inst.ports.push(C.newPort(p)); });
      var req = REQS[idx];
      if (req) { inst.requirements.push(req.id); reqs[req.id].instanceIds.push(inst.id); }

      var res = A.positionNode(node, reg);
      if (res.ok) {
        inst.record = res.record;
        inst.unitEvidence = res.units ? { schema: res.units.schema, filled: res.units.filled, skipped: res.units.skipped } : null;
        var th = pickTheory(res.positioning);
        if (th && inst.record.confirmations && inst.record.confirmations.assumptions) {
          inst.record.confirmations.assumptions[th] = true;
          try {
            var raw = U.OPE.position(inst.record, reg);
            inst.positioning = A.compact(raw);
          } catch (e) { inst.positioning = res.positioning; }
        } else inst.positioning = res.positioning;
      }

      /* close the neighbour frontier with explicit decisions */
      var cands = C.neighbourCandidates(node, catalog, { limit: 8 });
      inst.neighbourCandidates = cands;
      inst.neighboursExploredAt = now;
      cands.forEach(function (c, i) {
        var state = i % 3 === 0 ? "reject" : i % 3 === 1 ? "defer" : "request-data";
        var reason = state === "reject" ? "Вне границ текущего базиса (демо)." : state === "defer" ? "Отложено до следующей ревизии (демо)." : "Нужны данные предприятия (демо).";
        C.setNeighbourDecision(basket, inst.id, c.nodeId, state, reason, { now: now, actor: "demo", nodeLabel: c.label });
      });

      /* accept the open questions explicitly so the demo can reach MR-2 */
      var qs = inst.positioning && inst.positioning.questions && inst.positioning.questions.questions || [];
      qs.forEach(function (q) {
        if (q.priority >= basket.policy.mr2GapPriority) C.setGapDecision(basket, inst.id, C.gapKey(q), "accepted", "Демо: вопрос принят как открытый; ответить до МР-3.", { now: now });
      });

      var ev = C.evaluateInstance(inst, basket, {});
      inst.gates = ev;
    });

    /* Two engineer-created bases show the difference between the general
       basis and a basis built from a company's own problem ensemble. */
    if (U.BasisPositions && U.BasisPositions.derive && basket.instances.length >= 2) {
      var b1 = U.BasisPositions.derive(basket, basket.instances.slice(0, 2).map(function (i) { return i.id; }), {
        name: "Гибкость и сеть", purpose: "Позиционировать ансамбль гибкости и сетевых ограничений.", origin: "demo", now: now
      });
      if (b1.ok) C.addCreatedBasis(basket, b1.basis, { now: now, actor: "demo" });
      var b2 = U.BasisPositions.derive(basket, [basket.instances[2].id], {
        name: "Рынок и регулирование", purpose: "Позиционировать рыночный контур отдельно от сетевого.", origin: "demo", now: now
      });
      if (b2.ok) C.addCreatedBasis(basket, b2.basis, { now: now, actor: "demo" });
    }

    var ev = C.evaluateBasket(basket, {});
    C.audit(basket, { at: now, actor: "demo", action: "build", target: basket.id, detail: "three-node demo basis" });
    return { ok: true, basket: basket, evaluation: ev };
  };

  U.BasisDemo = D;
  if (typeof module !== "undefined" && module.exports) module.exports = D;
})(typeof window !== "undefined" ? window : globalThis);
