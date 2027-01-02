/* Problem composition — which selected problems may become one candidate model
   and which can only coexist. The rule is deliberately conservative:
   a typed strong relation (DEPENDS_ON, CAUSES, CONSTRAINS, FEEDBACK_TO)
   plus compatible ports makes a pair a candidate for one model. PART_OF and
   REALIZES describe a model topology, not one model, so they do not merge
   candidate units here. Similarity, co-occurrence and shared context are
   not enough. CONFLICTS_WITH and unit collisions force coexistence.

   The output is a structural candidate, not a mathematical proof. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var CP = {};

  CP.SCHEMA = "u3ve.basis.composition/1.0";
  CP.POLICY_SCHEMA = "u3ve.basis.composition.policy/1.0";
  CP.STRONG = { DEPENDS_ON: 1, CAUSES: 1, CONSTRAINS: 1, FEEDBACK_TO: 1 };
  CP.WEAK = { SIMILAR_TO: 1, CO_OCCURS: 1, SHARES_CONTEXT: 1 };
  CP.CONFLICT = { CONFLICTS_WITH: 1 };
  CP.MR_RANK = { "MR-0": 0, "MR-1": 1, "MR-2": 2, "MR-3": 3 };

  function str(x) { return x == null ? "" : String(x); }
  function norm(x) { return str(x).replace(/\s+/g, " ").trim(); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function uniq(a) { var s = Object.create(null), o = []; (a || []).forEach(function (x) { if (x != null && !s[x]) { s[x] = 1; o.push(x); } }); return o; }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }
  function digest(v) {
    if (U.BasisCore && U.BasisCore.digestOf) return U.BasisCore.digestOf(v);
    if (U.CanonicalJSON && U.FNV1a) return "fnv1a-64:" + U.FNV1a.hex64(U.CanonicalJSON.stringify(v));
    return "";
  }
  function contentForDigest(c) { var x = clone(c); delete x.digest; return x; }
  function selectedIds(basket, opts) {
    var C = U.BasisCore;
    if (C && C.selectEnsemble) return C.selectEnsemble(basket, opts && opts.policy || {}).selected;
    return ((basket && basket.instances) || []).filter(function (i) { return i.status === "in-basket"; }).map(function (i) { return i.id; });
  }
  function portConflicts(a, b) {
    var out = [];
    var portsA = (a.ports || []).filter(function (p) { return p && p.symbol; });
    var portsB = (b.ports || []).filter(function (p) { return p && p.symbol; });
    portsA.forEach(function (pa) {
      portsB.forEach(function (pb) {
        if (pa.symbol !== pb.symbol) return;
        var ua = norm(pa.unit), ub = norm(pb.unit);
        if (ua && ub && ua !== ub) out.push({ symbol: pa.symbol, kind: "unit", a: ua, b: ub });
        if (pa.direction && pb.direction && pa.direction === pb.direction) out.push({ symbol: pa.symbol, kind: "direction", a: pa.direction, b: pb.direction });
      });
    });
    return out;
  }
  function relationTypes(relations, aId, bId) {
    return (relations || []).filter(function (r) {
      return (r.sourceId === aId && r.targetId === bId) || (r.sourceId === bId && r.targetId === aId);
    }).map(function (r) { return { id: r.id, type: r.type, status: r.epistemicStatus, mechanism: r.mechanism || "", confidence: r.confidence == null ? null : r.confidence }; });
  }
  function mrOf(inst) { return inst && inst.gates && inst.gates.mr || "MR-0"; }
  function mrRank(inst) { return CP.MR_RANK[mrOf(inst)] == null ? 0 : CP.MR_RANK[mrOf(inst)]; }
  function maturityGate(a, b, min) {
    var floor = CP.MR_RANK[min] == null ? CP.MR_RANK["MR-2"] : CP.MR_RANK[min];
    var bad = [];
    if (mrRank(a) < floor) bad.push({ id: a.id, mr: mrOf(a), reason: "below-" + min });
    if (mrRank(b) < floor) bad.push({ id: b.id, mr: mrOf(b), reason: "below-" + min });
    if (a.modelable === false) bad.push({ id: a.id, mr: mrOf(a), reason: "not-modelable" });
    if (b.modelable === false) bad.push({ id: b.id, mr: mrOf(b), reason: "not-modelable" });
    return bad;
  }
  function pairStatus(a, b, relations, opts) {
    var rels = relationTypes(relations, a.id, b.id);
    var conflicts = rels.filter(function (r) { return CP.CONFLICT[r.type]; });
    var strong = rels.filter(function (r) { return CP.STRONG[r.type]; });
    var weak = rels.filter(function (r) { return CP.WEAK[r.type]; });
    var ports = portConflicts(a, b);
    if (conflicts.length) return { status: "conflict", reasons: ["CONFLICTS_WITH"], relations: rels, ports: ports };
    if (ports.length) return { status: "blocked", reasons: ports.map(function (p) { return p.kind + ":" + p.symbol; }), relations: rels, ports: ports };
    if (strong.length) {
      var gate = opts.enforceMaturity === false ? [] : maturityGate(a, b, opts.minMaturity || "MR-2");
      if (gate.length) return { status: "blocked", reasons: gate.map(function (g) { return g.reason + ":" + g.id; }), relations: rels, ports: ports, gates: gate };
      return { status: "composable", reasons: strong.map(function (r) { return r.type; }), relations: rels, ports: ports };
    }
    if (weak.length) return { status: "coexist", reasons: weak.map(function (r) { return r.type; }), relations: rels, ports: ports };
    return { status: "coexist", reasons: ["no-typed-composition-relation"], relations: rels, ports: ports };
  }
  function find(parent, x) {
    if (parent[x] !== x) parent[x] = find(parent, parent[x]);
    return parent[x];
  }
  function union(parent, a, b) {
    var ra = find(parent, a), rb = find(parent, b);
    if (ra !== rb) parent[rb] = ra;
  }

  CP.build = function (basket, opts) {
    opts = opts || {};
    var C = U.BasisCore;
    if (!basket || !C) return fail("E-COMPOSITION", "Базис не передан");
    var ids = selectedIds(basket, opts);
    var insts = (basket.instances || []).filter(function (i) { return ids.indexOf(i.id) >= 0; });
    if (!insts.length) return fail("E-COMPOSITION-EMPTY", "Выборка пуста");
    var eprp = C.eprpOf(basket);
    var rels = (eprp.relations || []).filter(function (r) {
      return ids.indexOf(r.sourceId) >= 0 && ids.indexOf(r.targetId) >= 0 && r.epistemicStatus !== "rejected" && r.epistemicStatus !== "unknown";
    });
    var pairs = [];
    var parent = Object.create(null);
    insts.forEach(function (i) { parent[i.id] = i.id; });
    for (var i = 0; i < insts.length; i++) {
      for (var j = i + 1; j < insts.length; j++) {
        var a = insts[i], b = insts[j], st = pairStatus(a, b, rels, opts);
        pairs.push({ a: a.id, b: b.id, status: st.status, reasons: st.reasons, relations: st.relations, ports: st.ports, gates: st.gates || [] });
        if (st.status === "composable") union(parent, a.id, b.id);
      }
    }
    var groups = Object.create(null);
    insts.forEach(function (i) {
      var root = find(parent, i.id);
      (groups[root] = groups[root] || []).push(i.id);
    });
    var components = [];
    Object.keys(groups).sort().forEach(function (root, idx) {
      var members = groups[root].slice().sort();
      if (members.length < 2) return;
      var inside = pairs.filter(function (p) { return p.status === "composable" && members.indexOf(p.a) >= 0 && members.indexOf(p.b) >= 0; });
      components.push({
        id: "mc-" + (idx + 1),
        status: "candidate-model",
        members: members,
        edges: inside,
        proof: "structural-only",
        note: "Кандидат на одну модель: есть типизированные сильные связи и нет конфликтов портов. Это не доказательство математической совместности."
      });
    });
    var inModel = Object.create(null);
    components.forEach(function (c) { c.members.forEach(function (m) { inModel[m] = 1; }); });
    var standalone = insts.map(function (i) { return i.id; }).filter(function (id) { return !inModel[id]; }).sort();
    var coexist = pairs.filter(function (p) { return p.status !== "composable"; });
    var conflicts = pairs.filter(function (p) { return p.status === "conflict"; });
    var blocked = pairs.filter(function (p) { return p.status === "blocked"; });
    var weights = opts.weights ? (opts.weights.weights ? opts.weights : { ok: true, weights: opts.weights }) : (U.BasisWeights && U.BasisWeights.build ? U.BasisWeights.build(basket, { instanceIds: ids }) : null);
    var w = weights && weights.ok ? weights.weights : null;
    var composition = {
      schema: CP.SCHEMA,
      policy: {
        schema: CP.POLICY_SCHEMA,
        strong: Object.keys(CP.STRONG),
        weak: Object.keys(CP.WEAK),
        conflict: Object.keys(CP.CONFLICT),
        conservative: true,
        minMaturity: opts.minMaturity || "MR-2",
        enforceMaturity: opts.enforceMaturity !== false,
        note: "Слабая связь не склеивает проблемы в одну модель; кандидат требует MR-2+ и modelable."
      },
      members: insts.map(function (inst) {
        return {
          id: inst.id, title: inst.title, status: inst.status,
          mr: mrOf(inst), modelable: inst.modelable !== false,
          weights: w && U.BasisWeights ? U.BasisWeights.vectorFor(w, inst.id) : null
        };
      }),
      components: components,
      standalone: standalone,
      pairs: pairs,
      coexist: coexist,
      conflicts: conflicts,
      blocked: blocked,
      summary: {
        selected: insts.length,
        modelComponents: components.length,
        inModel: Object.keys(inModel).length,
        standalone: standalone.length,
        coexistPairs: coexist.length,
        conflictPairs: conflicts.length,
        blockedPairs: blocked.length,
        belowMaturity: insts.filter(function (i) { return mrRank(i) < (CP.MR_RANK[opts.minMaturity || "MR-2"] || 0); }).length,
        notModelable: insts.filter(function (i) { return i.modelable === false; }).length
      },
      digest: ""
    };
    composition.digest = digest(contentForDigest(composition));
    return ok({ composition: composition });
  };

  CP.validate = function (composition) {
    var errors = [];
    if (!composition || typeof composition !== "object") return { ok: false, errors: ["composition is not an object"] };
    if (composition.schema !== CP.SCHEMA) errors.push("schema must be " + CP.SCHEMA);
    if (!composition.policy || composition.policy.schema !== CP.POLICY_SCHEMA) errors.push("policy is missing");
    if (!Array.isArray(composition.members)) errors.push("members must be an array");
    if (!Array.isArray(composition.components)) errors.push("components must be an array");
    (composition.components || []).forEach(function (c) {
      if (!c || !Array.isArray(c.members) || c.members.length < 2) errors.push("a model component needs at least two members");
      if (c && c.status !== "candidate-model") errors.push("component status must be candidate-model");
    });
    if (composition.digest && composition.digest !== digest(contentForDigest(composition))) errors.push("digest mismatch");
    return { ok: !errors.length, errors: errors };
  };

  CP.summary = function (composition) {
    if (!composition) return null;
    return {
      schema: composition.schema, digest: composition.digest,
      selected: composition.summary.selected,
      modelComponents: composition.summary.modelComponents,
      inModel: composition.summary.inModel,
      standalone: composition.summary.standalone,
      coexistPairs: composition.summary.coexistPairs,
      conflictPairs: composition.summary.conflictPairs,
      blockedPairs: composition.summary.blockedPairs,
      belowMaturity: composition.summary.belowMaturity,
      notModelable: composition.summary.notModelable,
      minMaturity: composition.policy && composition.policy.minMaturity
    };
  };

  CP.toMarkdown = function (composition) {
    if (!composition) return "";
    var L = ["# Композиция проблем", "", "- Схема: `" + composition.schema + "`", "- Дайджест: `" + composition.digest + "`", ""];
    L.push("## Кандидаты в одну модель");
    L.push("");
    (composition.components || []).forEach(function (c) {
      L.push("- **" + c.id + "**: " + c.members.join(", "));
      L.push("  - связи: " + uniq(c.edges.map(function (e) { return e.reasons.join("/"); })).join("; "));
    });
    if (!(composition.components || []).length) L.push("- Нет связных кандидатов.");
    L.push("");
    L.push("## Только сосуществование");
    L.push("");
    (composition.coexist || []).forEach(function (p) { L.push("- " + p.a + " ↔ " + p.b + ": " + p.reasons.join(", ")); });
    if (!(composition.coexist || []).length) L.push("- Нет пар.");
    L.push("");
    L.push("## Конфликты и блокировки");
    L.push("");
    (composition.conflicts || []).forEach(function (p) { L.push("- конфликт: " + p.a + " ↔ " + p.b); });
    (composition.blocked || []).forEach(function (p) { L.push("- блок: " + p.a + " ↔ " + p.b + " (" + p.reasons.join(", ") + ")"); });
    L.push("");
    return L.join("\n");
  };

  U.BasisComposition = CP;
  if (typeof module !== "undefined" && module.exports) module.exports = CP;
})(typeof window !== "undefined" ? window : globalThis);
