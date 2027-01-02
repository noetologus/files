/* Model topology — the map of models over the problem basis.
   A firm twin is not one model. It is a set of local models plus explicit
   interfaces, coupling edges, groups and gaps. This module builds that map from
   the composition and the candidate package. It never builds equations, never
   calls Solver and never mutates the basket. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var T = {};

  T.SCHEMA = "u3ve.model.topology/1.0";
  T.POLICY_SCHEMA = "u3ve.model.topology.policy/1.0";
  T.MR_RANK = { "MR-0": 0, "MR-1": 1, "MR-2": 2, "MR-3": 3 };
  T.COUPLING = { DEPENDS_ON: 1, CAUSES: 1, CONSTRAINS: 1, FEEDBACK_TO: 1, PRECEDES: 1 };
  T.HIERARCHY = { PART_OF: 1, REALIZES: 1 };
  T.INFLUENCE = { AMPLIFIES: 1, MITIGATES: 1 };
  T.PORTFOLIO = { SIMILAR_TO: 1, CO_OCCURS: 1, SHARES_CONTEXT: 1 };
  T.CONFLICT = { CONFLICTS_WITH: 1 };
  T.EDGE_STATUS = { active: 1, blocked: 1, conflict: 1, portfolio: 1, influence: 1 };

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
  function contentForDigest(t) { var x = clone(t); delete x.digest; delete x.summary; return x; }
  function mrOf(inst) { return inst && inst.gates && inst.gates.mr || "MR-0"; }
  function mrRank(inst) { return T.MR_RANK[mrOf(inst)] == null ? 0 : T.MR_RANK[mrOf(inst)]; }
  function timeOf(inst) {
    var s = inst && inst.positioning && inst.positioning.signature;
    return s && s.time ? str(s.time) : "unknown";
  }
  function modeOf(type) {
    if (T.CONFLICT[type]) return "conflict";
    if (T.PORTFOLIO[type]) return "portfolio";
    if (T.HIERARCHY[type]) return "hierarchy";
    if (T.COUPLING[type]) return "coupling";
    if (T.INFLUENCE[type]) return "influence";
    return "unknown";
  }
  function portRows(ports) {
    var out = [];
    (ports.inputs || []).forEach(function (p) { out.push({ role: "input", port: p }); });
    (ports.outputs || []).forEach(function (p) { out.push({ role: "output", port: p }); });
    return out;
  }
  function interfaceFor(a, b, relationIds) {
    var rows = [];
    var aa = portRows(a.ports), bb = portRows(b.ports);
    aa.forEach(function (x) {
      bb.forEach(function (y) {
        if (!x.port.symbol || x.port.symbol !== y.port.symbol) return;
        var conflict = [];
        if (norm(x.port.unit) !== norm(y.port.unit)) conflict.push({ kind: "unit", a: x.port.unit || "", b: y.port.unit || "" });
        if (norm(x.port.scale) !== norm(y.port.scale)) conflict.push({ kind: "scale", a: x.port.scale || "", b: y.port.scale || "" });
        if (!x.port.direction || !y.port.direction) conflict.push({ kind: "direction", a: x.port.direction || "", b: y.port.direction || "" });
        else if (x.port.direction === y.port.direction) conflict.push({ kind: "direction", a: x.port.direction, b: y.port.direction });
        var from = x, to = y;
        if (x.port.direction === "in" && y.port.direction === "out") { from = y; to = x; }
        rows.push({
          fromModelId: from === x ? a.id : b.id,
          toModelId: to === y ? b.id : a.id,
          fromPort: from.port.symbol,
          toPort: to.port.symbol,
          symbol: x.port.symbol,
          unit: { from: from.port.unit || "", to: to.port.unit || "" },
          scale: { from: from.port.scale || "", to: to.port.scale || "" },
          direction: { from: from.port.direction || "", to: to.port.direction || "" },
          status: conflict.length ? "conflict" : "compatible",
          adapter: null,
          conflicts: conflict,
          relationIds: relationIds.slice()
        });
      });
    });
    return rows;
  }
  function find(parent, x) {
    if (parent[x] !== x) parent[x] = find(parent, parent[x]);
    return parent[x];
  }
  function union(parent, a, b) {
    var ra = find(parent, a), rb = find(parent, b);
    if (ra !== rb) parent[rb] = ra;
  }

  T.build = function (basket, opts) {
    opts = opts || {};
    var C = U.BasisCore, CP = U.BasisComposition, CD = U.BasisCandidate;
    if (!basket || !C || !CP || !CD) return fail("E-TOPOLOGY", "Нужны BasisCore, BasisComposition и BasisCandidate");
    var compositionR = opts.composition ? (opts.composition.composition ? opts.composition : { ok: true, composition: opts.composition }) : CP.build(basket, opts);
    if (!compositionR.ok) return compositionR;
    var composition = compositionR.composition;
    var candidateR = opts.candidates ? (opts.candidates.candidates ? opts.candidates : { ok: true, candidates: opts.candidates }) : CD.build(basket, { composition: composition });
    if (!candidateR.ok) return candidateR;
    var candidates = candidateR.candidates;
    var twin = opts.twin ? (opts.twin.twin ? opts.twin.twin : opts.twin) : null;
    var instById = Object.create(null);
    (basket.instances || []).forEach(function (i) { instById[i.id] = i; });
    var modelByInstance = Object.create(null);
    var models = (candidates.candidates || []).map(function (c) {
      var modelId = "mu-" + c.id;
      var memberIds = c.members.map(function (m) { return m.id; });
      memberIds.forEach(function (id) { modelByInstance[id] = modelId; });
      var nodeIds = uniq(c.members.map(function (m) { return m.nodeId; }).filter(Boolean));
      var reqIds = uniq(c.members.reduce(function (a, m) { return a.concat((m.requirements || []).map(function (r) { return r.id; })); }, []).filter(Boolean));
      var times = uniq(c.members.map(function (m) { return timeOf(instById[m.id]); }).filter(Boolean));
      var model = {
        id: modelId,
        candidateId: c.id,
        status: "candidate",
        proof: c.proof,
        members: memberIds.slice(),
        atlasNodeIds: nodeIds,
        requirementIds: reqIds,
        mr: c.members.reduce(function (min, m) { return T.MR_RANK[m.mr] < T.MR_RANK[min] ? m.mr : min; }, "MR-3"),
        modelable: c.members.every(function (m) { return m.modelable !== false; }),
        times: times,
        ports: clone(c.ports),
        edges: clone(c.edges),
        blockers: clone(c.blockers || []),
        note: c.note,
        digest: ""
      };
      model.digest = digest((function () { var x = clone(model); delete x.digest; return x; })());
      return model;
    });
    var modelById = Object.create(null);
    models.forEach(function (m) { modelById[m.id] = m; });

    var relations = (C.eprpOf(basket).relations || []).filter(function (r) {
      return r && r.epistemicStatus !== "rejected" && r.epistemicStatus !== "unknown";
    });
    var edgeMap = Object.create(null);
    var interfaces = [];
    var conflicts = [];
    relations.forEach(function (r) {
      var fromModelId = modelByInstance[r.sourceId], toModelId = modelByInstance[r.targetId];
      if (!fromModelId || !toModelId || fromModelId === toModelId) return;
      var mode = modeOf(r.type);
      if (mode === "unknown") return;
      var key = [fromModelId, toModelId, r.type].join("|");
      var a = modelById[fromModelId], b = modelById[toModelId];
      if (!a || !b) return;
      var ints = (mode === "portfolio" || mode === "conflict") ? [] : interfaceFor(a, b, [r.id]);
      ints.forEach(function (x) {
        x.id = "if-" + C.hashText([x.fromModelId, x.toModelId, x.symbol, x.fromPort, x.toPort].join("|")).slice(0, 10);
        x.edgeType = r.type;
        var existing = interfaces.filter(function (y) { return y.id === x.id; })[0];
        if (existing) existing.relationIds = uniq(existing.relationIds.concat(x.relationIds));
        else interfaces.push(x);
      });
      var edge = edgeMap[key];
      if (!edge) {
        edge = edgeMap[key] = {
          id: "me-" + C.hashText(key).slice(0, 10),
          fromModelId: fromModelId, toModelId: toModelId,
          type: r.type, mode: mode,
          relationIds: [], interfaceIds: [],
          status: "portfolio", reasons: [], note: ""
        };
      }
      edge.relationIds = uniq(edge.relationIds.concat([r.id]));
      edge.interfaceIds = uniq(edge.interfaceIds.concat(ints.map(function (x) { return x.id; })));
    });
    var edges = Object.keys(edgeMap).sort().map(function (k) { return edgeMap[k]; });
    edges.forEach(function (e) {
      var ints = interfaces.filter(function (x) { return e.interfaceIds.indexOf(x.id) >= 0; });
      var bad = ints.filter(function (x) { return x.status === "conflict"; });
      if (e.mode === "conflict") { e.status = "conflict"; e.reasons.push("CONFLICTS_WITH"); }
      else if (e.mode === "portfolio") { e.status = "portfolio"; e.reasons.push("weak-relation"); }
      else if (e.mode === "influence") { e.status = "influence"; e.reasons.push("influence-without-coupling"); }
      else if (bad.length) { e.status = "conflict"; e.reasons = e.reasons.concat(bad.map(function (x) { return x.conflicts.map(function (c) { return c.kind; }).join("/"); })); }
      else if (ints.length) { e.status = "active"; e.reasons.push("interface-matched"); }
      else { e.status = "blocked"; e.reasons.push("interface-missing"); }
      e.note = e.status === "active" ? "Интерфейс совместим; это ещё не доказательство совместности." : "Связь не даёт права на совместную модель.";
    });

    var parent = Object.create(null);
    models.forEach(function (m) { parent[m.id] = m.id; });
    edges.forEach(function (e) {
      if (e.mode === "coupling" || e.mode === "hierarchy" || e.mode === "conflict") union(parent, e.fromModelId, e.toModelId);
    });
    var groupsRaw = Object.create(null);
    models.forEach(function (m) {
      var root = find(parent, m.id);
      (groupsRaw[root] = groupsRaw[root] || []).push(m.id);
    });
    var groups = [];
    Object.keys(groupsRaw).sort().forEach(function (root, idx) {
      var modelIds = groupsRaw[root].slice().sort();
      if (modelIds.length < 2) return;
      var inside = edges.filter(function (e) { return modelIds.indexOf(e.fromModelId) >= 0 && modelIds.indexOf(e.toModelId) >= 0; });
      var kind = inside.some(function (e) { return e.mode === "hierarchy"; }) ? "hierarchical" : "coupled";
      var status = inside.some(function (e) { return e.status === "conflict"; }) ? "conflict" : inside.some(function (e) { return e.status === "blocked"; }) ? "blocked" : "coupled";
      var modelNodes = uniq(modelIds.reduce(function (a, id) { return a.concat(modelById[id].atlasNodeIds); }, []));
      var modelReqs = uniq(modelIds.reduce(function (a, id) { return a.concat(modelById[id].requirementIds); }, []));
      var group = {
        id: "mg-" + (idx + 1),
        kind: kind,
        status: status,
        modelIds: modelIds,
        edgeIds: inside.map(function (e) { return e.id; }),
        interfaceIds: uniq(inside.reduce(function (a, e) { return a.concat(e.interfaceIds); }, [])),
        atlasNodeIds: modelNodes,
        requirementIds: modelReqs,
        blockers: uniq(inside.filter(function (e) { return e.status === "blocked" || e.status === "conflict"; }).map(function (e) { return e.id + ":" + e.reasons.join("/"); })),
        note: status === "blocked" ? "Группа не готова: нет совместимого интерфейса." : status === "conflict" ? "Группа содержит конфликт; совместная модель запрещена." : "Модели можно собрать в bundle; совместность доказывает только Solver."
      };
      groups.push(group);
    });
    var grouped = Object.create(null);
    groups.forEach(function (g) { g.modelIds.forEach(function (id) { grouped[id] = 1; }); });
    var standaloneModels = models.filter(function (m) { return !grouped[m.id]; }).map(function (m) { return m.id; }).sort();

    var unmodeled = [];
    (composition.members || []).forEach(function (m) {
      if (modelByInstance[m.id]) return;
      var inst = instById[m.id];
      var reason = inst && inst.modelable === false ? "not-modelable" : mrRank(inst) < 2 ? "below-MR-2" : "no-strong-relation";
      unmodeled.push({ instanceId: m.id, title: m.title || (inst && inst.title) || "", nodeId: inst && inst.canonical && inst.canonical.nodeId || "", mr: mrOf(inst), reason: reason });
    });

    var gaps = [];
    edges.forEach(function (e) {
      if (e.status === "blocked") gaps.push({ code: "E-INTERFACE-MISSING", edgeId: e.id, modelIds: [e.fromModelId, e.toModelId], message: "Нет совместимого интерфейса для " + e.type + "." });
      if (e.status === "conflict") gaps.push({ code: "E-CONFLICT", edgeId: e.id, modelIds: [e.fromModelId, e.toModelId], message: "Связь " + e.type + " не допускает совместную модель." });
    });
    interfaces.forEach(function (x) {
      (x.conflicts || []).forEach(function (c) {
        var code = c.kind === "unit" ? "E-UNIT" : c.kind === "scale" ? "E-SCALE" : "E-DIRECTION";
        var conflict = { code: code, interfaceId: x.id, symbol: x.symbol, modelIds: [x.fromModelId, x.toModelId], a: c.a, b: c.b, message: "Конфликт " + c.kind + " по " + x.symbol + "." };
        conflicts.push(conflict);
        gaps.push({ code: code, interfaceId: x.id, modelIds: conflict.modelIds, message: conflict.message });
      });
    });
    groups.forEach(function (g) {
      var times = uniq(g.modelIds.reduce(function (a, id) { return a.concat(modelById[id].times); }, []));
      if (times.length > 1) gaps.push({ code: "E-TIME", groupId: g.id, modelIds: g.modelIds, message: "Разные классы времени: " + times.join(", ") });
      var feedback = edges.filter(function (e) { return e.mode === "coupling" && e.type === "FEEDBACK_TO" && g.edgeIds.indexOf(e.id) >= 0; });
      if (feedback.length && (times.length === 0 || times[0] === "unknown")) gaps.push({ code: "E-FEEDBACK-TIME", groupId: g.id, modelIds: g.modelIds, message: "Обратная связь без явной временной семантики." });
    });
    models.forEach(function (m) {
      if (!m.requirementIds.length) gaps.push({ code: "E-REQUIREMENT-TRACE", modelId: m.id, modelIds: [m.id], message: "Модель не связана с требованием ТЗ." });
      if (!m.atlasNodeIds.length) gaps.push({ code: "E-ATLAS-TRACE", modelId: m.id, modelIds: [m.id], message: "Модель не связана с узлом Атласа." });
    });
    groups.forEach(function (g) {
      if (g.status !== "coupled") return;
      var times = uniq(g.modelIds.reduce(function (a, id) { return a.concat(modelById[id].times); }, []));
      var feedback = edges.filter(function (e) { return e.mode === "coupling" && e.type === "FEEDBACK_TO" && g.edgeIds.indexOf(e.id) >= 0; });
      var missingReq = g.modelIds.some(function (id) { return !modelById[id].requirementIds.length; });
      if (times.length > 1 || (feedback.length && (times.length === 0 || times[0] === "unknown")) || missingReq) {
        g.status = "blocked";
        if (times.length > 1) g.blockers.push("E-TIME");
        if (feedback.length && (times.length === 0 || times[0] === "unknown")) g.blockers.push("E-FEEDBACK-TIME");
        if (missingReq) g.blockers.push("E-REQUIREMENT-TRACE");
        g.blockers = uniq(g.blockers);
        g.note = "Группа не готова: " + g.blockers.join(", ") + ".";
      }
    });
    unmodeled.forEach(function (u) { gaps.push({ code: "E-UNMODELED", instanceId: u.instanceId, modelIds: [], message: "Экземпляр не вошёл в модель: " + u.reason + "." }); });

    var topology = {
      schema: T.SCHEMA,
      policy: {
        schema: T.POLICY_SCHEMA,
        source: "u3ve.model.candidate/1.0",
        structuralOnly: true,
        minMaturity: composition.policy && composition.policy.minMaturity || "MR-2",
        coupling: Object.keys(T.COUPLING),
        hierarchy: Object.keys(T.HIERARCHY),
        portfolio: Object.keys(T.PORTFOLIO),
        note: "Топология — карта моделей и интерфейсов, не набор уравнений и не доказательство совместности."
      },
      identity: {
        id: "top-" + C.hashText(str(basket.id) + "|" + str(basket.digest) + "|" + str(composition.digest)).slice(0, 10),
        twinId: twin && twin.identity ? twin.identity.id : null,
        generatedAt: opts.now || "",
        source: { basketId: basket.id, revision: basket.revision || null, digest: basket.digest || "", composition: composition.digest, candidates: candidates.digest, twin: twin && twin.digest || null }
      },
      models: models,
      interfaces: interfaces,
      edges: edges,
      hierarchy: edges.filter(function (e) { return e.mode === "hierarchy"; }).map(function (e) { return { edgeId: e.id, childModelId: e.fromModelId, parentModelId: e.toModelId, type: e.type, status: e.status }; }),
      portfolio: edges.filter(function (e) { return e.mode === "portfolio"; }).map(function (e) { return { edgeId: e.id, modelIds: [e.fromModelId, e.toModelId], type: e.type, relationIds: e.relationIds.slice() }; }),
      groups: groups,
      standaloneModels: standaloneModels,
      unmodeled: unmodeled,
      conflicts: conflicts,
      gaps: gaps,
      plan: {
        assemble: groups.filter(function (g) { return g.status === "coupled" || g.status === "hierarchical"; }).map(function (g) { return g.id; }),
        blocked: groups.filter(function (g) { return g.status === "blocked" || g.status === "conflict"; }).map(function (g) { return g.id; }),
        compare: edges.filter(function (e) { return e.mode === "portfolio"; }).map(function (e) { return e.id; }),
        standaloneModels: standaloneModels.slice(),
        unmodeled: unmodeled.map(function (u) { return u.instanceId; }),
        note: "assemble — можно собрать bundle; blocked — нужны данные/адаптер; compare — только сравнение сценариев."
      },
      provenance: {
        rule: "topology/1.0",
        composition: composition.digest,
        candidates: candidates.digest,
        twin: twin && twin.digest || null
      },
      digest: ""
    };
    topology.digest = digest(contentForDigest(topology));
    topology.summary = T.summary(topology);
    return ok({ topology: topology, summary: topology.summary });
  };

  T.validate = function (topology) {
    var errors = [];
    if (!topology || typeof topology !== "object") return { ok: false, errors: ["topology is not an object"] };
    if (topology.schema !== T.SCHEMA) errors.push("schema must be " + T.SCHEMA);
    if (!topology.policy || topology.policy.schema !== T.POLICY_SCHEMA) errors.push("policy is missing");
    if (!topology.identity || !str(topology.identity.id)) errors.push("identity.id is required");
    ["models", "interfaces", "edges", "hierarchy", "portfolio", "groups", "standaloneModels", "unmodeled", "conflicts", "gaps"].forEach(function (k) {
      if (!Array.isArray(topology[k])) errors.push(k + " must be an array");
    });
    var modelIds = Object.create(null);
    (topology.models || []).forEach(function (m) {
      if (!m || !str(m.id)) { errors.push("model without id"); return; }
      if (modelIds[m.id]) errors.push("duplicate model id: " + m.id);
      modelIds[m.id] = 1;
      if (!m.candidateId) errors.push("model " + m.id + " has no candidateId");
      if (!Array.isArray(m.members) || !m.members.length) errors.push("model " + m.id + " has no members");
      if (!Array.isArray(m.atlasNodeIds) || !m.atlasNodeIds.length) errors.push("model " + m.id + " has no Atlas trace");
      if (!Array.isArray(m.requirementIds)) errors.push("model " + m.id + " has no requirement trace array");
      if (!m.ports || typeof m.ports !== "object") errors.push("model " + m.id + " has no ports");
      if (m.digest && m.digest !== digest((function () { var x = clone(m); delete x.digest; return x; })())) errors.push("model " + m.id + " digest mismatch");
    });
    (topology.interfaces || []).forEach(function (x) {
      if (!modelIds[x.fromModelId] || !modelIds[x.toModelId]) errors.push("interface " + (x.id || "?") + " points to an unknown model");
      if (!x.fromPort || !x.toPort) errors.push("interface " + (x.id || "?") + " has no ports");
      if (x.status === "compatible" && norm(x.unit && x.unit.from) !== norm(x.unit && x.unit.to) && !x.adapter) errors.push("interface " + (x.id || "?") + " converts units without an adapter");
      if (x.status === "compatible" && norm(x.direction && x.direction.from) === norm(x.direction && x.direction.to)) errors.push("interface " + (x.id || "?") + " has no opposite directions");
    });
    var interfaceIds = Object.create(null);
    (topology.interfaces || []).forEach(function (x) { if (x && x.id) interfaceIds[x.id] = 1; });
    (topology.edges || []).forEach(function (e) {
      if (!modelIds[e.fromModelId] || !modelIds[e.toModelId]) errors.push("edge " + (e.id || "?") + " points to an unknown model");
      if (!e.type) errors.push("edge " + (e.id || "?") + " has no type");
      if (!T.EDGE_STATUS[e.status]) errors.push("edge " + (e.id || "?") + " has invalid status");
      if (!Array.isArray(e.relationIds) || !e.relationIds.length) errors.push("edge " + (e.id || "?") + " has no relation trace");
      if (e.status === "active" && (!Array.isArray(e.interfaceIds) || !e.interfaceIds.length)) errors.push("active edge " + (e.id || "?") + " has no interface");
      (e.interfaceIds || []).forEach(function (id) { if (!interfaceIds[id]) errors.push("edge " + (e.id || "?") + " points to an unknown interface: " + id); });
    });
    var inGroup = Object.create(null);
    (topology.groups || []).forEach(function (g) {
      if (!g || !Array.isArray(g.modelIds) || g.modelIds.length < 2) { errors.push("group without two models"); return; }
      g.modelIds.forEach(function (id) {
        if (!modelIds[id]) errors.push("group " + (g.id || "?") + " points to an unknown model: " + id);
        if (inGroup[id]) errors.push("model " + id + " belongs to more than one group");
        inGroup[id] = 1;
      });
    });
    (topology.standaloneModels || []).forEach(function (id) { if (!modelIds[id]) errors.push("standalone model is unknown: " + id); if (inGroup[id]) errors.push("standalone model is also grouped: " + id); });
    if (topology.digest && topology.digest !== digest(contentForDigest(topology))) errors.push("digest mismatch");
    return { ok: !errors.length, errors: errors };
  };

  T.summary = function (topology) {
    if (!topology) return null;
    var groups = topology.groups || [];
    return {
      schema: topology.schema,
      digest: topology.digest,
      id: topology.identity && topology.identity.id,
      models: (topology.models || []).length,
      interfaces: (topology.interfaces || []).length,
      edges: (topology.edges || []).length,
      groups: groups.length,
      coupled: groups.filter(function (g) { return g.kind === "coupled"; }).length,
      hierarchical: groups.filter(function (g) { return g.kind === "hierarchical"; }).length,
      blocked: groups.filter(function (g) { return g.status === "blocked" || g.status === "conflict"; }).length,
      standaloneModels: (topology.standaloneModels || []).length,
      portfolioEdges: (topology.portfolio || []).length,
      hierarchyEdges: (topology.hierarchy || []).length,
      unmodeled: (topology.unmodeled || []).length,
      conflicts: (topology.conflicts || []).length,
      gaps: (topology.gaps || []).length,
      traced: (topology.models || []).filter(function (m) { return (m.atlasNodeIds || []).length && (m.requirementIds || []).length; }).length
    };
  };

  T.toMarkdown = function (topology) {
    if (!topology) return "";
    var L = ["# Топология моделей", "", "- Схема: `" + topology.schema + "`", "- Дайджест: `" + topology.digest + "`", "- Двойник: `" + (topology.identity && topology.identity.twinId || "—") + "`", ""];
    L.push("## Модели");
    L.push("");
    (topology.models || []).forEach(function (m) {
      L.push("- **" + m.id + "** · " + m.mr + " · члены: " + m.members.join(", "));
      L.push("  - узлы: " + (m.atlasNodeIds.join(", ") || "—"));
      L.push("  - требования: " + (m.requirementIds.join(", ") || "—"));
    });
    if (!(topology.models || []).length) L.push("- Моделей нет.");
    L.push("");
    L.push("## Интерфейсы");
    L.push("");
    (topology.interfaces || []).forEach(function (x) {
      L.push("- " + x.fromModelId + "." + x.fromPort + " → " + x.toModelId + "." + x.toPort + " · " + x.symbol + " · " + x.status);
    });
    if (!(topology.interfaces || []).length) L.push("- Интерфейсов нет.");
    L.push("");
    L.push("## Группы");
    L.push("");
    (topology.groups || []).forEach(function (g) {
      L.push("- **" + g.id + "** · " + g.kind + " · " + g.status + " · " + g.modelIds.join(", "));
    });
    if (!(topology.groups || []).length) L.push("- Групп нет.");
    L.push("");
    L.push("## Пробелы и конфликты");
    L.push("");
    (topology.gaps || []).forEach(function (g) { L.push("- " + g.code + ": " + g.message); });
    if (!(topology.gaps || []).length) L.push("- Пробелов нет.");
    return L.join("\n");
  };

  U.BasisTopology = T;
  if (typeof module !== "undefined" && module.exports) module.exports = T;
})(typeof window !== "undefined" ? window : globalThis);
