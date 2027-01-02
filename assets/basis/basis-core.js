/* U3VE Basis Basket — pure domain core (u3ve.basis/1.0).
   No DOM, no clock, no storage, no network. Every mutator takes `now` from the
   caller. The core owns the eight score axes, neighbour exploration, the
   engineering gates, MR-1…MR-3, basket analytics, the seal digest and the
   exports. OPE-0.3 is called by the adapter, never from here. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var C = {};

  C.SCHEMA = "u3ve.basis/1.0";
  C.INSTANCE_SCHEMA = "u3ve.basis.instance/1.0";
  C.BRIEF_SCHEMA = "u3ve.basis.brief/1.0";
  C.EVIDENCE_SCHEMA = "u3ve.basis.evidence/1.0";
  C.PORTFOLIO_SCHEMA = "atlas.portfolio/1.0";
  C.EPRP_SCHEMA = "u3ve.eprp/1.0";
  C.EPRP_CONTEXT_SCHEMA = "u3ve.eprp.context/1.0";
  C.EPRP_ASSERTION_SCHEMA = "u3ve.eprp.assertion/1.0";
  C.EPRP_EVIDENCE_SCHEMA = "u3ve.eprp.evidence/1.0";
  C.EPRP_RELATION_SCHEMA = "u3ve.eprp.relation/1.0";
  C.EPRP_HANDOFF_SCHEMA = "u3ve.eprp.handoff/1.0";
  C.CREATED_BASIS_SCHEMA = "u3ve.basis.created/1.0";

  C.AXES = ["similarity", "applicability", "importance", "consequences", "urgency", "frequency", "confidence", "dataCompleteness"];
  C.AXIS_META = {
    similarity: { ru: "Сходство", en: "Similarity", nl: "Gelijkenis", question: "Это та же проблема, что и канонический узел?" },
    applicability: { ru: "Применимость", en: "Applicability", nl: "Toepasbaarheid", question: "Можем ли мы здесь действовать?" },
    importance: { ru: "Важность", en: "Importance", nl: "Belang", question: "Насколько это важно для целей предприятия?" },
    consequences: { ru: "Последствия", en: "Consequences", nl: "Gevolgen", question: "Что будет, если не решать?" },
    urgency: { ru: "Срочность", en: "Urgency", nl: "Urgentie", question: "Когда это нужно решить?" },
    frequency: { ru: "Частота", en: "Frequency", nl: "Frequentie", question: "Как часто это возникает?" },
    confidence: { ru: "Уверенность", en: "Confidence", nl: "Zekerheid", question: "Насколько мы уверены в оценках и данных?" },
    dataCompleteness: { ru: "Полнота данных", en: "Data completeness", nl: "Datacompleetheid", question: "Достаточно ли данных для моделирования?" }
  };
  C.STATES = ["candidate", "in-basket", "deferred", "rejected", "archived"];
  C.NEIGHBOUR_STATES = ["add", "reject", "defer", "request-data"];
  C.PORT_DIRECTIONS = ["in", "out", "control", "constraint"];
  C.MR = ["MR-0", "MR-1", "MR-2", "MR-3"];
  C.STATUS_ORDER = {
    INCOMPATIBLE: 0, POTENTIAL_MATCH: 1, STRUCTURALLY_MATCHED: 2,
    ASSUMPTIONS_CHECKED: 3, DATA_READY: 4, MODEL_CONSTRUCTED: 5,
    MODEL_VALIDATED: 6, CONTEXT_VALIDATED: 7
  };

  function str(x) { return x == null ? "" : String(x); }
  function norm(x) { return str(x).replace(/\s+/g, " ").trim(); }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function cmp(a, b) { a = str(a); b = str(b); return a < b ? -1 : a > b ? 1 : 0; }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function uniq(list) { var seen = Object.create(null), out = []; (list || []).forEach(function (x) { if (x != null && !seen[x]) { seen[x] = 1; out.push(x); } }); return out; }
  function round2(v) { return isNum(v) ? Math.round(v * 100) / 100 : v; }
  function iso(now) { return now ? String(now) : ""; }
  function fail(code, message, extra) { var o = { ok: false, code: code, message: message }; if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; }); return o; }
  function ok(extra) { var o = { ok: true }; if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; }); return o; }

  /* FNV-1a 64-bit over UTF-8; a local fallback keeps the core usable in a
     bare Node test without the stand's domain modules. */
  function utf8Bytes(s) {
    s = str(s); var out = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        var d = s.charCodeAt(++i), cp = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
  }
  function fnv64(s) {
    if (U.FNV1a && U.FNV1a.hex64) return U.FNV1a.hex64(s);
    var h = 14695981039346656037n, p = 1099511628211n, mask = (1n << 64n) - 1n, b = utf8Bytes(s);
    for (var i = 0; i < b.length; i++) { h ^= BigInt(b[i]); h = (h * p) & mask; }
    var x = h.toString(16); while (x.length < 16) x = "0" + x; return x;
  }
  function stable(v) {
    if (v === null) return "null";
    var t = typeof v;
    if (t === "boolean") return v ? "true" : "false";
    if (t === "number") { if (!isFinite(v)) throw new TypeError("basis: non-finite number"); return String(v); }
    if (t === "string") return JSON.stringify(v);
    if (t === "undefined" || t === "function" || t === "symbol") return undefined;
    if (Array.isArray(v)) return "[" + v.map(function (x) { var s = stable(x); return s === undefined ? "null" : s; }).join(",") + "]";
    var keys = Object.keys(v).filter(function (k) { var x = v[k]; return x !== undefined && typeof x !== "function" && typeof x !== "symbol"; }).sort();
    return "{" + keys.map(function (k) { var s = stable(v[k]); return s === undefined ? null : JSON.stringify(k) + ":" + s; }).filter(Boolean).join(",") + "}";
  }
  function canonical(v) { return U.CanonicalJSON && U.CanonicalJSON.stringify ? U.CanonicalJSON.stringify(v) : stable(v); }
  C.canonical = canonical;
  C.digestOf = function (v) { return "fnv1a-64:" + fnv64(canonical(v)); };
  C.hashText = function (s) { var h = 2166136261, b = utf8Bytes(s); for (var i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 16777619) >>> 0; } return ("00000000" + (h >>> 0).toString(16)).slice(-8); };

  C.defaultPolicy = function () {
    return {
      scaleMax: 5, requireBasisFrom: 4, mr2MinScores: 8, mr2MaxOpenGaps: 0,
      mr2GapPriority: 2.0, allowOpenFrontier: false, minInstances: 2,
      targetBlocks: [], targetLayers: [],
      ordering: { mode: "pareto", axes: C.AXES.slice() }
    };
  };
  function policyOf(basket) {
    var p = C.defaultPolicy();
    if (basket && basket.policy) Object.keys(basket.policy).forEach(function (k) {
      if (k === "ordering") { p.ordering = Object.assign(p.ordering, basket.policy.ordering || {}); }
      else p[k] = basket.policy[k];
    });
    return p;
  }
  C.policyOf = policyOf;

  C.defaultSelection = function () {
    return {
      schema: "u3ve.eprp.selection/1.0",
      statuses: ["in-basket"], includeCandidate: false, includeDeferred: false,
      includeHypotheses: false, requireReality: false, minConfidence: null, contextScope: []
    };
  };

  C.newEprp = function (meta) {
    meta = meta || {};
    return {
      schema: C.EPRP_SCHEMA,
      context: null,
      assertions: [],
      evidence: [],
      relations: [],
      selection: C.defaultSelection(),
      discoveryDecisions: {},
      notes: ""
    };
  };

  C.newBasket = function (meta) {
    meta = meta || {};
    return {
      schema: C.SCHEMA, id: meta.id || "basis-1", revision: 1, status: "draft",
      title: meta.title || "Онтологический базис", org: meta.org || "", purpose: meta.purpose || "",
      lang: meta.lang || "ru", createdAt: iso(meta.now), updatedAt: iso(meta.now), sealedAt: null,
      editSeq: 0,
      policy: policyOf({ policy: meta.policy || {} }),
      eprp: C.newEprp({ now: meta.now }),
      bases: [], instances: [], edges: [], requirements: [], rejections: [], audit: [], digest: ""
    };
  };

  C.canonicalOf = function (node) {
    node = node || {};
    return {
      nodeId: str(node.i || node.nodeId), label: str(node.l || node.label),
      block: str(node.b || node.block), layer: str(node.y || node.layer),
      type: str(node.t || node.type), tags: (node.tags || []).slice(0, 24)
    };
  };

  C.newInstance = function (node, meta) {
    meta = meta || {};
    var can = C.canonicalOf(node);
    var id = meta.id || ("pi-" + C.hashText(can.nodeId).slice(0, 6));
    var scores = {};
    C.AXES.forEach(function (a) { scores[a] = { value: null, basis: "", at: null }; });
    return {
      schema: C.INSTANCE_SCHEMA, id: id, variantOf: meta.variantOf || null,
      canonical: can, title: meta.title || can.label, statement: meta.statement || "",
      status: meta.status || "in-basket",
      scores: scores, comment: "", owner: "", stakeholders: [],
      modelable: true, modelableReason: "", outOfScope: false,
      ports: [], record: null, positioning: null,
      gates: { mr: "MR-0", items: [], counts: { pass: 0, warn: 0, fail: 0 } },
      neighbourCandidates: [], neighbours: {}, neighboursExploredAt: null,
      dataRequests: [], contradictionDecisions: {}, gapDecisions: {},
      requirements: [], links: [], evidence: [],
      createdAt: iso(meta.now), updatedAt: iso(meta.now)
    };
  };

  C.newRequirement = function (meta) {
    meta = meta || {};
    return {
      id: meta.id || "REQ-001", text: str(meta.text), source: str(meta.source),
      owner: str(meta.owner), priority: meta.priority || "should",
      status: meta.status || "open", instanceIds: [], createdAt: iso(meta.now)
    };
  };

  C.newPort = function (meta) {
    meta = meta || {};
    return {
      id: meta.id || ("port-" + C.hashText(str(meta.symbol) + "|" + str(meta.name)).slice(0, 5)),
      direction: meta.direction || "in", name: str(meta.name), symbol: str(meta.symbol),
      unit: str(meta.unit), scale: meta.scale || "numeric", source: str(meta.source || "manual"),
      status: meta.status || "reported", note: str(meta.note),
      op: meta.op || "", value: isNum(meta.value) ? meta.value : null, qualitative: !!meta.qualitative,
      bounds: Array.isArray(meta.bounds) ? meta.bounds.slice(0, 2) : null, unbounded: !!meta.unbounded
    };
  };

  /* ---------------- scores ---------------- */
  C.scoreCount = function (inst) {
    return C.AXES.filter(function (a) { return inst && inst.scores && inst.scores[a] && inst.scores[a].value != null; }).length;
  };
  C.setScore = function (inst, axis, value, basis, at, policy) {
    policy = policy || C.defaultPolicy();
    if (C.AXES.indexOf(axis) < 0) return fail("E-SCORE-AXIS", "Unknown score axis: " + axis);
    var v = value;
    if (v === null || v === undefined || v === "") v = null;
    else {
      v = Number(v);
      if (!isNum(v) || v < 0 || v > policy.scaleMax || Math.floor(v) !== v) return fail("E-SCORE-VALUE", "Score must be an integer 0…" + policy.scaleMax);
    }
    var b = norm(basis);
    if (v != null && v >= policy.requireBasisFrom && !b) return fail("E-SCORE-BASIS", "A score of " + v + " needs a written basis");
    inst.scores = inst.scores || {};
    inst.scores[axis] = { value: v, basis: b, at: iso(at) };
    inst.updatedAt = iso(at) || inst.updatedAt;
    return ok({ axis: axis, value: v });
  };

  C.setScores = function (basket, instanceId, values, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var inst = C.findInstance(basket, instanceId);
    if (!inst) return fail("E-ID", "Экземпляр не найден");
    if (!values || typeof values !== "object") return fail("E-SCORE", "Оценки не переданы");
    var keys = Object.keys(values);
    for (var i = 0; i < keys.length; i++) if (C.AXES.indexOf(keys[i]) < 0) return fail("E-SCORE-AXIS", "Unknown score axis: " + keys[i]);
    var next = clone(inst.scores || {});
    var changed = [];
    for (var j = 0; j < keys.length; j++) {
      var axis = keys[j], item = values[axis];
      var value = item && typeof item === "object" ? item.value : item;
      var basis = item && typeof item === "object" ? item.basis : "";
      var before = next[axis] || { value: null, basis: "" };
      var probe = { scores: next };
      var r = C.setScore(probe, axis, value, basis, opts.now, basket.policy);
      if (!r.ok) return r;
      var after = next[axis];
      if (before.value !== after.value || norm(before.basis) !== norm(after.basis)) changed.push({ axis: axis, from: before.value, to: after.value, basis: after.basis });
    }
    if (!changed.length) return ok({ changed: [] });
    inst.scores = next;
    inst.updatedAt = iso(opts.now) || inst.updatedAt;
    C.touch(basket, opts.now);
    changed.forEach(function (c) {
      C.audit(basket, { at: opts.now, actor: opts.actor, action: "set-score", target: instanceId, detail: c.axis + ": " + (c.from == null ? "—" : c.from) + " → " + (c.to == null ? "—" : c.to) + (c.basis ? " · " + c.basis : "") });
    });
    return ok({ changed: changed });
  };

  C.updateInstance = function (basket, instanceId, patch, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var inst = C.findInstance(basket, instanceId);
    if (!inst) return fail("E-ID", "Экземпляр не найден");
    patch = patch || {};
    if (patch.status != null && C.STATES.indexOf(patch.status) < 0) return fail("E-INSTANCE-STATUS", "Неизвестный статус: " + patch.status);
    var allowed = ["title", "statement", "comment", "owner", "status", "outOfScope", "outOfScopeReason", "modelable", "modelableReason"];
    var changed = [];
    allowed.forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(patch, k)) return;
      var v = patch[k];
      if (k === "outOfScope" || k === "modelable") v = !!v;
      else v = norm(v);
      if (String(inst[k] == null ? "" : inst[k]) !== String(v == null ? "" : v)) { inst[k] = v; changed.push(k); }
    });
    if (Object.prototype.hasOwnProperty.call(patch, "stakeholders")) {
      var st = (Array.isArray(patch.stakeholders) ? patch.stakeholders : []).map(norm).filter(Boolean);
      if (JSON.stringify(st) !== JSON.stringify(inst.stakeholders || [])) { inst.stakeholders = st; changed.push("stakeholders"); }
    }
    if (!changed.length) return ok({ changed: [] });
    inst.updatedAt = iso(opts.now) || inst.updatedAt;
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "update-instance", target: instanceId, detail: changed.join(", ") });
    return ok({ changed: changed });
  };

  function axisValues(inst, axes) {
    return axes.map(function (a) { return inst.scores && inst.scores[a] ? inst.scores[a].value : null; });
  }
  C.paretoFront = function (instances, axes) {
    axes = axes && axes.length ? axes : C.AXES;
    var rows = (instances || []).filter(function (x) { return x.status !== "rejected" && x.status !== "archived"; });
    var front = [];
    rows.forEach(function (a) {
      var av = axisValues(a, axes);
      var dominated = rows.some(function (b) {
        if (a.id === b.id) return false;
        var bv = axisValues(b, axes);
        var all = true, any = false;
        for (var i = 0; i < axes.length; i++) {
          if (av[i] == null || bv[i] == null) return false; /* unknown blocks dominance */
          if (bv[i] < av[i]) all = false;
          if (bv[i] > av[i]) any = true;
        }
        return all && any;
      });
      if (!dominated) front.push(a.id);
    });
    return front;
  };
  C.lexicographic = function (instances, axes) {
    axes = axes && axes.length ? axes : C.AXES;
    return (instances || []).slice().sort(function (a, b) {
      for (var i = 0; i < axes.length; i++) {
        var av = a.scores && a.scores[axes[i]] ? a.scores[axes[i]].value : null;
        var bv = b.scores && b.scores[axes[i]] ? b.scores[axes[i]].value : null;
        if (av == null && bv == null) continue;
        if (av == null) return 1;
        if (bv == null) return -1;
        if (av !== bv) return bv - av;
      }
      return cmp(a.id, b.id);
    });
  };

  /* ---------------- neighbour exploration ---------------- */
  function tokens(s) {
    var set = Object.create(null);
    str(s).toLowerCase().replace(/[^0-9a-zа-яё\u00c0-\u024f]+/g, " ").split(/\s+/).forEach(function (w) {
      if (w.length >= 3) set[w] = 1;
    });
    return set;
  }
  function jaccard(a, b) {
    var ka = Object.keys(a), kb = Object.keys(b), inter = 0;
    if (!ka.length || !kb.length) return 0;
    ka.forEach(function (k) { if (b[k]) inter++; });
    return inter / (ka.length + kb.length - inter);
  }
  function ptSet(node) {
    var set = Object.create(null);
    (node && node.pt || []).forEach(function (p) { if (Array.isArray(p) && p[0]) set[p[0]] = 1; });
    return set;
  }
  C.neighbourCandidates = function (node, catalog, opts) {
    opts = opts || {};
    var limit = opts.limit || 12, min = opts.minScore == null ? 2 : opts.minScore;
    var self = str(node && (node.i || node.nodeId));
    var nt = tokens(node && (node.l || node.label));
    var nTags = Object.create(null); (node && node.tags || []).forEach(function (t) { nTags[t] = 1; });
    var nSeries = Object.create(null); (node && node.series || []).forEach(function (s) { nSeries[s] = 1; });
    var nPt = ptSet(node);
    var out = [];
    (catalog || []).forEach(function (c) {
      var id = str(c.i || c.nodeId);
      if (!id || id === self || id === "ROOT") return;
      var score = 0, reasons = [];
      if (node.b && c.b && node.b === c.b) { score += 3; reasons.push("same-block"); }
      if (node.y && c.y && node.y === c.y) { score += 1; reasons.push("same-layer"); }
      var sharedTags = 0; (c.tags || []).forEach(function (t) { if (nTags[t]) sharedTags++; });
      if (sharedTags) { score += Math.min(4, sharedTags); reasons.push("shared-tags:" + sharedTags); }
      var sharedSeries = 0; (c.series || []).forEach(function (s) { if (nSeries[s]) sharedSeries++; });
      if (sharedSeries) { score += Math.min(3, sharedSeries); reasons.push("shared-series:" + sharedSeries); }
      var cPt = ptSet(c), sharedPt = 0; Object.keys(nPt).forEach(function (k) { if (cPt[k]) sharedPt++; });
      if (sharedPt) { score += Math.min(2, sharedPt) * 0.5; reasons.push("same-pattern:" + sharedPt); }
      var j = jaccard(nt, tokens(c.l || c.label));
      if (j > 0) { score += 2 * j; reasons.push("title-overlap:" + round2(j)); }
      if (node.t && c.t && node.t === c.t) { score += 0.5; reasons.push("same-type"); }
      if (score >= min) out.push({ nodeId: id, label: str(c.l || c.label), block: str(c.b), layer: str(c.y), type: str(c.t), score: round2(score), reasons: reasons });
    });
    out.sort(function (a, b) { return b.score - a.score || cmp(a.nodeId, b.nodeId); });
    return out.slice(0, limit);
  };

  /* ---------------- causal path ---------------- */
  function bfs(edges, start, target, maxDepth) {
    if (start === target) return [];
    var adj = Object.create(null);
    edges.forEach(function (e) { (adj[e.from] = adj[e.from] || []).push(e); });
    var q = [{ id: start, path: [] }], seen = Object.create(null); seen[start] = 1;
    while (q.length) {
      var cur = q.shift();
      if (cur.path.length >= maxDepth) continue;
      (adj[cur.id] || []).forEach(function (e) {
        var next = cur.path.concat([e]);
        if (e.to === target) { q.push({ id: e.to, path: next, done: true }); return; }
        if (!seen[e.to]) { seen[e.to] = 1; q.push({ id: e.to, path: next }); }
      });
      var done = q.filter(function (x) { return x.done; })[0];
      if (done) return done.path;
    }
    return null;
  }
  function causalCheck(inst) {
    var rec = inst.record;
    if (!rec) return { state: "fail", detail: "Запись OPE отсутствует", fix: "Постройте запись из узла Атласа." };
    var goals = rec.goals || [];
    if (!goals.length) return { state: "na", detail: "Целей нет — причинная цепочка не требуется", fix: "" };
    var edges = (rec.causes || []).filter(function (c) { return c.from && c.to; });
    var controls = [];
    (rec.interventions || []).forEach(function (iv) { (iv.affects || []).forEach(function (a) { controls.push(a); }); });
    (inst.ports || []).forEach(function (p) { if (p.direction === "control" && p.symbol) controls.push(p.symbol); });

    controls = uniq(controls);
    if (!controls.length) return { state: "fail", detail: "Нет управлений/вмешательств — цели нечем достичь", fix: "Добавьте вмешательство или управляющий порт." };
    var missing = [], unsigned = 0;
    goals.forEach(function (g) {
      if (!g.variable) { unsigned++; return; }
      var path = bfs(edges, controls[0], g.variable, 6);
      if (!path) controls.slice(1).some(function (c) { path = bfs(edges, c, g.variable, 6); return !!path; });
      if (!path) missing.push(g.variable);
      else if (path.some(function (e) { return e.sign === 0; })) unsigned++;
    });
    if (missing.length) return { state: "fail", detail: "Цель без причинного пути: " + missing.join(", "), fix: "Добавьте причинную связь или вмешательство, ведущее к цели." };
    if (unsigned) return { state: "warn", detail: "Есть цели без привязки к величине или с неизвестным знаком связи", fix: "Уточните переменную цели и знак причинной связи." };
    return { state: "pass", detail: "Все цели достижимы из управлений", fix: "" };
  }
  C.causalCheck = causalCheck;

  /* ---------------- gates ---------------- */
  function gate(id, state, detail, fix, blocking) {
    return { id: id, state: state, detail: norm(detail), fix: norm(fix), blocking: !!blocking };
  }
  function byGate(items, id) { return (items || []).filter(function (x) { return x.id === id; })[0] || null; }
  function pass(items, id) { var g = byGate(items, id); return !!g && g.state === "pass"; }
  function passOrWarn(items, id) { var g = byGate(items, id); return !!g && (g.state === "pass" || g.state === "warn" || g.state === "na"); }
  function hasGoalNormMeasure(rec) {
    if (!rec) return false;
    return !!((rec.goals || []).length || (rec.norms || []).length || (rec.states || []).some(function (s) { return s.scale === "numeric" && s.variable; }));
  }
  function assumptionsChecked(pos) {
    var th = pos && pos.alignment && pos.alignment.theories || [];
    return th.some(function (t) { return (C.STATUS_ORDER[t.status] || 0) >= C.STATUS_ORDER.ASSUMPTIONS_CHECKED; });
  }
  function gapKey(q) { return str(q.trigger) + "|" + str(q.target) + "|" + C.hashText(q.text || "").slice(0, 8); }
  C.gapKey = gapKey;
  function gapDecision(inst, q) {
    var d = inst.gapDecisions && inst.gapDecisions[gapKey(q)];
    return d && d.decision && d.decision !== "open" ? d : null;
  }

  C.evaluateInstance = function (inst, basket, opts) {
    opts = opts || {};
    var policy = policyOf(basket);
    var pos = inst.positioning || null;
    var diag = pos && pos.diagnostics || [];
    var hard = diag.filter(function (d) { return d.severity === "error" && d.rule !== "T6"; });
    var open = diag.filter(function (d) { return d.severity === "error" && d.rule === "T6"; });
    var items = [];

    /* G-ID */
    var exists = !opts.catalogIndex || !!opts.catalogIndex[inst.canonical && inst.canonical.nodeId];
    var dup = (basket.instances || []).some(function (x) {
      return x.id !== inst.id && x.canonical && inst.canonical && x.canonical.nodeId === inst.canonical.nodeId && !x.variantOf && !inst.variantOf;
    });
    items.push(gate("G-ID", exists && !dup ? "pass" : "fail",
      !exists ? "Канонический узел не найден в каталоге" : dup ? "Второй экземпляр того же узла без variantOf" : "Узел и идентификатор корректны",
      !exists ? "Выберите существующий узел Атласа." : dup ? "Создайте вариант (variantOf) или удалите дубль." : "", true));

    /* G-TYPE */
    if (!pos) items.push(gate("G-TYPE", "fail", "Экземпляр не позиционирован ядром ОП", "Запустите позиционирование.", true));
    else if (hard.length) items.push(gate("G-TYPE", "fail", "Жёстких ошибок типизации: " + hard.length + " (" + hard.slice(0, 3).map(function (d) { return d.rule + ":" + d.msg; }).join("; ") + ")", "Исправьте запись OPE.", true));
    else if (open.length) items.push(gate("G-TYPE", "warn", "Открытых причинных связей без концов: " + open.length, "Свяжите причины с событиями/состояниями.", false));
    else items.push(gate("G-TYPE", "pass", "Жёстких ошибок нет", "", true));

    /* G-SCORE */
    var n = C.scoreCount(inst);
    var noBasis = C.AXES.filter(function (a) {
      var s = inst.scores && inst.scores[a];
      return s && s.value != null && s.value >= policy.requireBasisFrom && !norm(s.basis);
    });
    if (noBasis.length) items.push(gate("G-SCORE", "fail", "Оценки ≥" + policy.requireBasisFrom + " без основания: " + noBasis.join(", "), "Напишите основание оценки.", true));
    else if (n >= policy.mr2MinScores) items.push(gate("G-SCORE", "pass", "Оценены все " + n + " осей", "", false));
    else if (n >= 6) items.push(gate("G-SCORE", "warn", "Оценено " + n + " из 8 осей", "Дооцените оставшиеся оси.", true));
    else items.push(gate("G-SCORE", "fail", "Оценено только " + n + " из 8 осей", "Оцените минимум 6 осей для МР-1 и все 8 для МР-2.", true));

    /* G-PORT */
    var ports = inst.ports || [];
    var ins = ports.filter(function (p) { return p.direction === "in"; });
    var outs = ports.filter(function (p) { return p.direction === "out"; });
    var sym = Object.create(null), dupSym = [];
    ports.forEach(function (p) { if (p.symbol) { if (sym[p.symbol]) dupSym.push(p.symbol); sym[p.symbol] = 1; } });
    var badLimit = ports.filter(function (p) { return p.direction === "constraint" && !p.qualitative && (!p.op || p.value == null); });
    var badBounds = ports.filter(function (p) { return p.direction === "control" && !p.unbounded && !(Array.isArray(p.bounds) && p.bounds.length === 2 && isNum(p.bounds[0]) && isNum(p.bounds[1])); });
    var badUnit = ports.filter(function (p) { return p.scale === "numeric" && !norm(p.unit); });
    if (inst.modelable === false && norm(inst.modelableReason)) items.push(gate("G-PORT", "pass", "Явно немоделируемый: " + inst.modelableReason, "", false));
    else if (!ins.length || !outs.length) items.push(gate("G-PORT", "fail", "Нужен хотя бы один вход и один выход (или modelable:false с причиной)", "Добавьте порты или отметьте экземпляр немоделируемым.", true));
    else if (dupSym.length) items.push(gate("G-PORT", "fail", "Дубли символов портов: " + uniq(dupSym).join(", "), "Символы портов должны быть уникальны.", true));
    else if (badLimit.length) items.push(gate("G-PORT", "fail", "Ограничение без оператора/порога: " + badLimit.map(function (p) { return p.symbol || p.name; }).join(", "), "Задайте op и value или qualitative:true.", true));
    else if (badBounds.length) items.push(gate("G-PORT", "fail", "Управление без границ: " + badBounds.map(function (p) { return p.symbol || p.name; }).join(", "), "Задайте bounds или unbounded:true.", true));
    else if (badUnit.length) items.push(gate("G-PORT", "warn", "Числовые порты без единиц: " + badUnit.map(function (p) { return p.symbol || p.name; }).join(", "), "Укажите единицу или явно оставьте '1'.", true));
    else items.push(gate("G-PORT", "pass", "Порты типизированы", "", false));

    /* G-CONTRA */
    var ddd = pos && pos.ddd && pos.ddd.objects || [];
    var decisions = inst.contradictionDecisions || {};
    var unresolved = ddd.filter(function (o) { return o.status === "confirmed" && (!decisions[o.id] || decisions[o.id].decision === "open"); });
    var detected = ddd.filter(function (o) { return o.status === "detected"; });
    if (unresolved.length) items.push(gate("G-CONTRA", "fail", "Подтверждённые противоречия без решения: " + unresolved.length, "Примите, разрешите или отклоните каждое ДДД-объект.", true));
    else if (detected.length) items.push(gate("G-CONTRA", "warn", "Обнаруженные противоречия без подтверждения: " + detected.length, "Подтвердите или отклоните.", false));
    else items.push(gate("G-CONTRA", "pass", "Противоречий, требующих решения, нет", "", false));

    /* G-GAP */
    var qs = pos && pos.questions && pos.questions.questions || [];
    var openGaps = qs.filter(function (q) { return q.priority >= policy.mr2GapPriority && !gapDecision(inst, q); });
    if (openGaps.length > policy.mr2MaxOpenGaps) items.push(gate("G-GAP", "fail", "Открытых пробелов выше порога: " + openGaps.length, "Ответьте на вопросы или отметьте пробел принятым.", true));
    else if (qs.length) items.push(gate("G-GAP", "warn", "Есть вопросы ниже порога: " + qs.length, "Разберите по приоритету.", false));
    else items.push(gate("G-GAP", "pass", "Открытых пробелов нет", "", false));

    /* G-CAUSAL */
    var ca = causalCheck(inst);
    items.push(gate("G-CAUSAL", ca.state, ca.detail, ca.fix, ca.state === "fail"));

    /* G-TRACE */
    var reqs = inst.requirements || [];
    var reqMap = opts.requirementsById || {};
    if (inst.outOfScope) items.push(gate("G-TRACE", "pass", "Явно вне области: " + (inst.outOfScopeReason || "—"), "", false));
    else if (!reqs.length) items.push(gate("G-TRACE", "fail", "Нет связанного требования ТЗ", "Свяжите требование или отметьте outOfScope.", true));
    else {
      var openReq = reqs.filter(function (id) { return reqMap[id] && reqMap[id].status === "open"; });
      items.push(gate("G-TRACE", openReq.length ? "warn" : "pass", openReq.length ? "Открытых требований: " + openReq.length : "Требования связаны", openReq.length ? "Закройте требование после проверки." : "", false));
    }

    /* G-EVID */
    var ev = inst.evidence || [];
    var solver = ev.filter(function (e) { return e.kind === "solver" && e.verified === true && e.digest; });
    if (solver.length) items.push(gate("G-EVID", "pass", "Сертификат Солвера: " + solver[0].digest, "", false));
    else if (ev.length) items.push(gate("G-EVID", "warn", "Есть доказательства без проверенного сертификата", "Импортируйте сертификат Солвера.", true));
    else items.push(gate("G-EVID", "fail", "Нет доказательств модели", "Постройте модель и импортируйте сертификат.", true));

    var counts = { pass: 0, warn: 0, fail: 0 };
    items.forEach(function (x) { counts[x.state] = (counts[x.state] || 0) + 1; });

    var mr1 = passOrWarn(items, "G-ID") && passOrWarn(items, "G-TYPE") && C.scoreCount(inst) >= 6 && hasGoalNormMeasure(inst.record);
    var mr2 = mr1 && pass(items, "G-SCORE") && pass(items, "G-PORT") && pass(items, "G-CONTRA") && passOrWarn(items, "G-GAP") && passOrWarn(items, "G-CAUSAL") && passOrWarn(items, "G-TRACE") && assumptionsChecked(pos);
    var mr3 = mr2 && pass(items, "G-EVID");
    var mr = mr3 ? "MR-3" : mr2 ? "MR-2" : mr1 ? "MR-1" : "MR-0";
    return { items: items, counts: counts, mr: mr };
  };

  /* ---------------- analytics ---------------- */
  function activeInstances(basket) {
    return (basket.instances || []).filter(function (x) { return x.status === "in-basket" || x.status === "candidate" || x.status === "deferred"; });
  }
  C.analytics = function (basket) {
    var active = activeInstances(basket);
    var byBlock = {}, byLayer = {}, patterns = {}, theories = {}, dims = {};
    C.AXES.forEach(function (a) { dims[a] = { sum: 0, n: 0 }; });
    ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "X1", "X2"].forEach(function (d) { dims[d] = { sum: 0, n: 0, empty: 0 }; });
    active.forEach(function (inst) {
      byBlock[inst.canonical.block || "—"] = (byBlock[inst.canonical.block || "—"] || 0) + 1;
      byLayer[inst.canonical.layer || "—"] = (byLayer[inst.canonical.layer || "—"] || 0) + 1;
      var pos = inst.positioning;
      if (pos) {
        (pos.alignment && pos.alignment.patterns || []).forEach(function (p) {
          var row = patterns[p.id] = patterns[p.id] || { matched: 0, partial: 0, total: 0 };
          row.total++;
          if (p.status === "MATCHED") row.matched++;
          else if (p.status === "PARTIAL") row.partial++;
        });
        (pos.alignment && pos.alignment.theories || []).forEach(function (t) {
          if (t.status && t.status !== "INCOMPATIBLE") theories[t.id] = (theories[t.id] || 0) + 1;
        });
        var d = pos.signature && pos.signature.dims || {};
        Object.keys(d).forEach(function (k) {
          if (!dims[k]) dims[k] = { sum: 0, n: 0, empty: 0 };
          dims[k].sum += d[k] || 0; dims[k].n++; if (!d[k]) dims[k].empty++;
        });
      }
    });
    Object.keys(dims).forEach(function (k) { if (dims[k].n) dims[k].avg = round2(dims[k].sum / dims[k].n); delete dims[k].sum; });

    /* overlaps */
    var overlaps = [];
    for (var i = 0; i < active.length; i++) for (var j = i + 1; j < active.length; j++) {
      var a = active[i], b = active[j];
      var ta = Object.create(null); (a.canonical.tags || []).forEach(function (t) { ta[t] = 1; });
      var tb = Object.create(null); (b.canonical.tags || []).forEach(function (t) { tb[t] = 1; });
      var jac = jaccard(ta, tb);
      if (jac >= 0.6 && a.canonical.block === b.canonical.block) overlaps.push({ a: a.id, b: b.id, jaccard: round2(jac), reason: "shared tags in one block" });
    }

    /* tension */
    var tension = [];
    var constraints = {};
    active.forEach(function (inst) {
      (inst.ports || []).forEach(function (p) {
        if (p.direction !== "constraint" || !p.symbol || p.value == null) return;
        var key = p.symbol + "|" + (p.unit || "1");
        (constraints[key] = constraints[key] || []).push({ instance: inst.id, op: p.op, value: p.value, name: p.name });
      });
    });
    Object.keys(constraints).forEach(function (k) {
      var rows = constraints[k];
      for (var x = 0; x < rows.length; x++) for (var y = x + 1; y < rows.length; y++) {
        if (rows[x].instance === rows[y].instance) continue;
        if (rows[x].op !== rows[y].op || rows[x].value !== rows[y].value) tension.push({ type: "port", key: k, a: rows[x], b: rows[y], detail: "Один символ, разные пределы" });
      }
    });
    (basket.edges || []).forEach(function (e) {
      if (e.type === "conflicts" && !e.resolved) tension.push({ type: "link", a: e.from, b: e.to, detail: e.note || "Конфликт без решения" });
    });

    /* closure */
    var discovered = 0, decided = 0, rejected = 0, deferred = 0, requested = 0;
    active.forEach(function (inst) {
      (inst.neighbourCandidates || []).forEach(function (c) {
        discovered++;
        var d = inst.neighbours && inst.neighbours[c.nodeId];
        if (d && d.state) {
          decided++;
          if (d.state === "reject") rejected++;
          else if (d.state === "defer") deferred++;
          else if (d.state === "request-data") requested++;
        }
      });
    });

    /* trace */
    var reqTotal = (basket.requirements || []).length;
    var reqCovered = (basket.requirements || []).filter(function (r) { return r.status === "covered" || (r.instanceIds || []).length; }).length;
    var orphanRequirements = (basket.requirements || []).filter(function (r) { return r.status !== "dropped" && !(r.instanceIds || []).length; }).map(function (r) { return r.id; });
    var orphanInstances = active.filter(function (x) { return !x.outOfScope && !(x.requirements || []).length; }).map(function (x) { return x.id; });
    var models = active.reduce(function (s, x) { return s + (x.evidence || []).length; }, 0);
    var certified = active.reduce(function (s, x) { return s + (x.evidence || []).filter(function (e) { return e.verified === true; }).length; }, 0);

    return {
      instances: active.length, byBlock: byBlock, byLayer: byLayer,
      patterns: patterns, theories: theories, dims: dims,
      overlaps: overlaps, tension: tension,
      closure: { discovered: discovered, decided: decided, pct: discovered ? round2(decided / discovered) : null, rejected: rejected, deferred: deferred, requested: requested },
      trace: { reqTotal: reqTotal, reqCovered: reqCovered, orphanRequirements: orphanRequirements, orphanInstances: orphanInstances, models: models, certified: certified }
    };
  };

  /* ---------------- basket gates ---------------- */
  C.evaluateBasket = function (basket, opts) {
    opts = opts || {};
    var policy = policyOf(basket);
    var active = activeInstances(basket);
    var reqMap = {};
    (basket.requirements || []).forEach(function (r) { reqMap[r.id] = r; });
    var perInstance = {};
    active.forEach(function (inst) { perInstance[inst.id] = C.evaluateInstance(inst, basket, { catalogIndex: opts.catalogIndex, requirementsById: reqMap }); });
    var an = C.analytics(basket);
    var items = [];

    var dup = [];
    var seen = Object.create(null);
    (basket.instances || []).forEach(function (x) {
      if (x.variantOf) return;
      var id = x.canonical && x.canonical.nodeId;
      if (!id) return;
      if (seen[id]) dup.push(id); else seen[id] = 1;
    });
    items.push(gate("B-ID", dup.length ? "fail" : "pass", dup.length ? "Дубли узлов: " + uniq(dup).join(", ") : "Идентификаторы уникальны", "Создайте variantOf или удалите дубль.", true));

    items.push(gate("B-MULTI", active.length >= policy.minInstances ? "pass" : "fail",
      "Активных экземпляров: " + active.length + " (минимум " + policy.minInstances + ")",
      "Базис — это несколько узлов, а не один. Добавьте смежные проблемы.", true));

    var unexplored = [], frontier = [];
    active.forEach(function (inst) {
      if (!inst.neighboursExploredAt) { unexplored.push(inst.id); return; }
      (inst.neighbourCandidates || []).forEach(function (c) {
        if (!(inst.neighbours && inst.neighbours[c.nodeId])) frontier.push(inst.id + ":" + c.nodeId);
      });
    });
    var closureState = unexplored.length ? "fail" : frontier.length ? (policy.allowOpenFrontier ? "warn" : "fail") : "pass";
    items.push(gate("B-CLOSURE", closureState,
      unexplored.length ? "Соседи не исследованы: " + unexplored.join(", ") : frontier.length ? "Фронтир без решения: " + frontier.length : "Все соседи закрыты",
      "Откройте соседей и примите решение по каждому.", true));

    var overlapWarn = an.overlaps.length > 0;
    items.push(gate("B-REDUNDANCY", dup.length ? "fail" : overlapWarn ? "warn" : "pass",
      dup.length ? "Дубли узлов" : overlapWarn ? "Похожих пар: " + an.overlaps.length : "Избыточности нет",
      overlapWarn ? "Объедините или разведите экземпляры." : "", true));

    var tb = policy.targetBlocks || [], tl = policy.targetLayers || [];
    var missing = [];
    tb.forEach(function (b) { if (!an.byBlock[b]) missing.push("block:" + b); });
    tl.forEach(function (l) { if (!an.byLayer[l]) missing.push("layer:" + l); });
    if (!tb.length && !tl.length) items.push(gate("B-SPAN", "warn", "Целевые блоки/слои не заданы", "Задайте политику покрытия.", false));
    else items.push(gate("B-SPAN", missing.length ? "fail" : "pass", missing.length ? "Не покрыто: " + missing.join(", ") : "Целевое покрытие достигнуто", "Добавьте экземпляры в непокрытые блоки/слои.", true));

    items.push(gate("B-TENSION", an.tension.length ? "fail" : "pass", an.tension.length ? "Неразрешённых конфликтов: " + an.tension.length : "Конфликтов нет", "Разрешите конфликт или отметьте его принятым.", true));

    var traceFail = an.trace.orphanRequirements.length || an.trace.orphanInstances.length;
    items.push(gate("B-TRACE", traceFail ? "fail" : "pass",
      traceFail ? "Сироты: требования " + an.trace.orphanRequirements.length + ", экземпляры " + an.trace.orphanInstances.length : "Трассировка замкнута",
      "Свяжите требования и экземпляры.", true));

    var badRej = (basket.rejections || []).filter(function (r) { return !r.nodeId || !norm(r.reason); });
    items.push(gate("B-REJECT", badRej.length ? "fail" : "pass", badRej.length ? "Отклонения без причины: " + badRej.length : "Отклонения обоснованы", "Укажите причину отклонения.", true));

    var digestOk = !basket.digest || C.verifyDigest(basket);
    items.push(gate("B-DIGEST", digestOk ? "pass" : "fail", digestOk ? "Дайджест корректен" : "Дайджест не совпадает", "Пересоберите или импортируйте заново.", true));

    var counts = { pass: 0, warn: 0, fail: 0 };
    items.forEach(function (x) { counts[x.state] = (counts[x.state] || 0) + 1; });
    var instanceFails = Object.keys(perInstance).filter(function (id) { return perInstance[id].mr === "MR-0"; });
    var sealable = !items.some(function (x) { return x.state === "fail"; }) && !instanceFails.length;
    return { items: items, counts: counts, perInstance: perInstance, analytics: an, sealable: sealable, instanceFails: instanceFails };
  };

  /* ---------------- digest & seal ---------------- */
  C.contentForDigest = function (basket) {
    var copy = clone(basket);
    delete copy.digest; delete copy.status; delete copy.sealedAt; delete copy.updatedAt; delete copy.audit; delete copy.editSeq;
    return copy;
  };
  C.verifyDigest = function (basket) {
    if (!basket || !basket.digest) return true;
    return basket.digest === C.digestOf(C.contentForDigest(basket));
  };
  C.sealBasket = function (basket, opts) {
    opts = opts || {};
    var ev = C.evaluateBasket(basket, opts);
    if (!ev.sealable) return fail("E-SEAL", "Печать заблокирована гейтами", { gates: ev.items, instanceFails: ev.instanceFails });
    var copy = clone(basket);
    copy.status = "sealed";
    copy.sealedAt = iso(opts.now);
    copy.updatedAt = iso(opts.now);
    copy.revision = (basket.revision || 1) + 1;
    copy.digest = C.digestOf(C.contentForDigest(copy));
    C.audit(copy, { at: opts.now, actor: opts.actor, action: "seal", target: copy.id, detail: "revision " + copy.revision });
    return ok({ basket: copy, gates: ev.items });
  };
  C.unsealBasket = function (basket, reason, opts) {
    if (basket.status !== "sealed") return fail("E-SEALED", "Базис не запечатан");
    if (!norm(reason)) return fail("E-SEALED", "Нужна причина распечатывания");
    var copy = clone(basket);
    copy.status = "draft";
    copy.sealedAt = null;
    copy.updatedAt = iso(opts && opts.now);
    copy.revision = (basket.revision || 1) + 1;
    copy.digest = "";
    C.audit(copy, { at: opts && opts.now, actor: opts && opts.actor, action: "unseal", target: copy.id, detail: norm(reason) });
    return ok({ basket: copy });
  };
  C.audit = function (basket, entry) {
    basket.audit = basket.audit || [];
    basket.audit.push({
      at: iso(entry.at), actor: str(entry.actor || "engineer"), action: str(entry.action),
      target: str(entry.target), detail: str(entry.detail)
    });
    while (basket.audit.length > 500) basket.audit.shift();
    return basket;
  };

  /* ---------------- EPRP foundation ---------------- */
  C.eprpOf = function (basket) {
    if (basket && basket.eprp && basket.eprp.schema === C.EPRP_SCHEMA) return basket.eprp;
    return C.newEprp();
  };
  C.touch = function (basket, now) {
    if (!basket) return fail("E-SCHEMA", "Basket is missing");
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    if (now) basket.updatedAt = iso(now);
    basket.editSeq = (basket.editSeq || 0) + 1;
    if (basket.digest) basket.digest = "";
    return ok();
  };
  C.ensureEprp = function (basket, now) {
    if (!basket) return fail("E-SCHEMA", "Basket is missing");
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    if (basket.eprp && basket.eprp.schema === C.EPRP_SCHEMA) return ok({ eprp: basket.eprp });
    basket.eprp = C.newEprp({ now: now });
    C.touch(basket, now);
    C.audit(basket, { at: now, actor: "engineer", action: "create-eprp", target: basket.id, detail: "u3ve.eprp/1.0" });
    return ok({ eprp: basket.eprp });
  };
  C.eprpDigestOfSources = function (basket) {
    var e = C.eprpOf(basket);
    return C.digestOf({
      schema: e.schema, context: e.context, assertions: e.assertions,
      evidence: e.evidence, relations: e.relations, selection: e.selection,
      discoveryDecisions: e.discoveryDecisions || {}, notes: e.notes
    });
  };
  C.validateEprp = function (basket) {
    var errors = [], e = basket && basket.eprp;
    if (!e) return { ok: true, errors: [] };
    if (e.schema !== C.EPRP_SCHEMA) errors.push("eprp.schema must be " + C.EPRP_SCHEMA);
    ["assertions", "evidence", "relations"].forEach(function (k) { if (!Array.isArray(e[k])) errors.push("eprp." + k + " must be an array"); });
    if (!e.selection || e.selection.schema !== "u3ve.eprp.selection/1.0") errors.push("eprp.selection is invalid");
    var P = U.BasisPositioning;
    if (!P) return { ok: !errors.length, errors: errors };
    if (e.context) { var c = P.validateContext(e.context); if (!c.ok) c.errors.forEach(function (x) { errors.push("context: " + x); }); }
    var inst = Object.create(null), assertions = Object.create(null), evidence = Object.create(null);
    (basket.instances || []).forEach(function (x) { inst[x.id] = 1; });
    (e.assertions || []).forEach(function (a) { assertions[a.id] = 1; });
    (e.evidence || []).forEach(function (x) { evidence[x.id] = 1; });
    (e.assertions || []).forEach(function (a) {
      if (!inst[a.instanceId]) errors.push("assertion " + a.id + ": unknown instanceId " + a.instanceId);
      var v = P.validateAssertion(a, e.context); if (!v.ok) v.errors.forEach(function (x) { errors.push("assertion " + a.id + ": " + x); });
      (a.evidenceRefs || []).forEach(function (id) { if (!evidence[id]) errors.push("assertion " + a.id + ": unknown evidence " + id); });
    });
    (e.evidence || []).forEach(function (x) {
      var v = P.validateEvidence(x, assertions); if (!v.ok) v.errors.forEach(function (y) { errors.push("evidence " + x.id + ": " + y); });
    });
    (e.relations || []).forEach(function (r) {
      var v = P.validateRelation(r, inst, assertions, evidence); if (!v.ok) v.errors.forEach(function (x) { errors.push("relation " + r.id + ": " + x); });
    });
    return { ok: !errors.length, errors: errors };
  };
  C.setEprpContext = function (basket, context, opts) {
    opts = opts || {};
    var en = C.ensureEprp(basket, opts.now); if (!en.ok) return en;
    var P = U.BasisPositioning; if (!P) return fail("E-EPRP-MODULE", "BasisPositioning is not loaded");
    var v = P.validateContext(context); if (!v.ok) return fail("E-EPRP-CTX", v.errors.join("; "));
    basket.eprp.context = context;
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "set-context", target: basket.id, detail: context.id });
    return ok({ context: context });
  };
  C.addAssertion = function (basket, assertion, opts) {
    opts = opts || {};
    var en = C.ensureEprp(basket, opts.now); if (!en.ok) return en;
    var P = U.BasisPositioning; if (!P) return fail("E-EPRP-MODULE", "BasisPositioning is not loaded");
    if (!C.findInstance(basket, assertion && assertion.instanceId)) return fail("E-EPRP-ASSERT", "Unknown instance: " + str(assertion && assertion.instanceId));
    var v = P.validateAssertion(assertion, basket.eprp.context); if (!v.ok) return fail("E-EPRP-ASSERT", v.errors.join("; "));
    var base = assertion.id, n = 1;
    while ((basket.eprp.assertions || []).some(function (x) { return x.id === assertion.id; })) assertion.id = base + "-" + (++n);
    basket.eprp.assertions.push(assertion);
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "add-assertion", target: assertion.instanceId, detail: assertion.id });
    return ok({ assertion: assertion });
  };
  C.updateAssertion = function (basket, assertion, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var P = U.BasisPositioning; if (!P) return fail("E-EPRP-MODULE", "BasisPositioning is not loaded");
    var e = C.eprpOf(basket), idx = -1;
    (e.assertions || []).some(function (x, i) { if (x.id === assertion.id) { idx = i; return true; } return false; });
    if (idx < 0) return fail("E-EPRP-ASSERT", "Assertion not found: " + str(assertion && assertion.id));
    var v = P.validateAssertion(assertion, e.context); if (!v.ok) return fail("E-EPRP-ASSERT", v.errors.join("; "));
    e.assertions[idx] = assertion;
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "update-assertion", target: assertion.instanceId, detail: assertion.id });
    return ok({ assertion: assertion });
  };
  C.removeAssertion = function (basket, assertionId, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var e = C.eprpOf(basket), refs = (e.evidence || []).filter(function (x) { return (x.supports || []).indexOf(assertionId) >= 0 || (x.contradicts || []).indexOf(assertionId) >= 0; });
    if (refs.length) return fail("E-EPRP-REF", "Assertion is referenced by evidence: " + refs.map(function (x) { return x.id; }).join(", "));
    var before = (e.assertions || []).length;
    e.assertions = (e.assertions || []).filter(function (x) { return x.id !== assertionId; });
    if (e.assertions.length === before) return fail("E-EPRP-ASSERT", "Assertion not found: " + assertionId);
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "remove-assertion", target: assertionId, detail: "" });
    return ok();
  };
  C.addEvidence = function (basket, evidence, opts) {
    opts = opts || {};
    var en = C.ensureEprp(basket, opts.now); if (!en.ok) return en;
    var P = U.BasisPositioning; if (!P) return fail("E-EPRP-MODULE", "BasisPositioning is not loaded");
    var ids = Object.create(null); (basket.eprp.assertions || []).forEach(function (a) { ids[a.id] = 1; });
    var v = P.validateEvidence(evidence, ids); if (!v.ok) return fail("E-EPRP-EVID", v.errors.join("; "));
    var base = evidence.id, n = 1;
    while ((basket.eprp.evidence || []).some(function (x) { return x.id === evidence.id; })) evidence.id = base + "-" + (++n);
    basket.eprp.evidence.push(evidence);
    (basket.eprp.assertions || []).forEach(function (a) {
      if ((evidence.supports || []).indexOf(a.id) >= 0 || (evidence.contradicts || []).indexOf(a.id) >= 0) a.evidenceRefs = uniq((a.evidenceRefs || []).concat([evidence.id]));
    });
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "add-evidence", target: evidence.id, detail: evidence.kind });
    return ok({ evidence: evidence });
  };
  C.removeEvidence = function (basket, evidenceId, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var e = C.eprpOf(basket), used = (e.assertions || []).filter(function (a) { return (a.evidenceRefs || []).indexOf(evidenceId) >= 0; });
    if (used.length) return fail("E-EPRP-REF", "Evidence is referenced by assertions: " + used.map(function (a) { return a.id; }).join(", "));
    var before = (e.evidence || []).length;
    e.evidence = (e.evidence || []).filter(function (x) { return x.id !== evidenceId; });
    if (e.evidence.length === before) return fail("E-EPRP-EVID", "Evidence not found: " + evidenceId);
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "remove-evidence", target: evidenceId, detail: "" });
    return ok();
  };
  C.addRelation = function (basket, relation, opts) {
    opts = opts || {};
    var en = C.ensureEprp(basket, opts.now); if (!en.ok) return en;
    var P = U.BasisPositioning; if (!P) return fail("E-EPRP-MODULE", "BasisPositioning is not loaded");
    var inst = Object.create(null), assertions = Object.create(null), evidence = Object.create(null);
    (basket.instances || []).forEach(function (x) { inst[x.id] = 1; });
    (basket.eprp.assertions || []).forEach(function (a) { assertions[a.id] = 1; });
    (basket.eprp.evidence || []).forEach(function (x) { evidence[x.id] = 1; });
    var v = P.validateRelation(relation, inst, assertions, evidence); if (!v.ok) return fail("E-EPRP-REL", v.errors.join("; "));
    var base = relation.id, n = 1;
    while ((basket.eprp.relations || []).some(function (x) { return x.id === relation.id; })) relation.id = base + "-" + (++n);
    basket.eprp.relations.push(relation);
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "add-relation", target: relation.id, detail: relation.type });
    return ok({ relation: relation });
  };
  C.removeRelation = function (basket, relationId, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var e = C.eprpOf(basket), before = (e.relations || []).length;
    e.relations = (e.relations || []).filter(function (x) { return x.id !== relationId; });
    if (e.relations.length === before) return fail("E-EPRP-REL", "Relation not found: " + relationId);
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "remove-relation", target: relationId, detail: "" });
    return ok();
  };
  C.selectEnsemble = function (basket, policy) {
    var e = C.eprpOf(basket), P = U.BasisPositioning, p = Object.assign(C.defaultSelection(), policy || {});
    var selected = [], excluded = [], classes = { confirmed: [], partial: [], probable: [], hypothesis: [], disputed: [], unknown: [], deferred: [], rejected: [] };
    (basket.instances || []).forEach(function (inst) {
      var okStatus = (p.statuses || []).indexOf(inst.status) >= 0;
      if (inst.status === "candidate" && p.includeCandidate) okStatus = true;
      if (inst.status === "deferred" && p.includeDeferred) okStatus = true;
      if (inst.status === "rejected") { classes.rejected.push(inst.id); excluded.push({ instanceId: inst.id, reason: "rejected" }); return; }
      if (!okStatus) { excluded.push({ instanceId: inst.id, reason: inst.status }); return; }
      var own = P && P.assertionsFor ? P.assertionsFor(e.assertions, inst.id) : (e.assertions || []).filter(function (a) { return a.instanceId === inst.id; });
      if (p.requireReality && !own.length) { excluded.push({ instanceId: inst.id, reason: "no-reality" }); return; }
      if (p.minConfidence != null && own.length) {
        var max = Math.max.apply(null, own.map(function (a) { return a.epistemic && a.epistemic.confidence != null ? a.epistemic.confidence : 0; }).concat([0]));
        if (max < p.minConfidence) { excluded.push({ instanceId: inst.id, reason: "low-confidence" }); return; }
      }
      selected.push(inst.id);
      var summary = P && P.summarizePresence ? P.summarizePresence(own) : { status: "unknown" };
      var st = summary.status;
      if (st === "verified" || st === "observed") classes.confirmed.push(inst.id);
      else if (st === "reported" || st === "inferred") classes.partial.push(inst.id);
      else if (st === "hypothesized") classes.hypothesis.push(inst.id);
      else if (st === "disputed") classes.disputed.push(inst.id);
      else classes.unknown.push(inst.id);
    });
    return { ok: true, schema: "u3ve.eprp.selection/1.0", policy: p, selected: selected, excluded: excluded, classes: classes };
  };

  /* ---------------- exports ---------------- */
  C.exportPortfolio = function (basket) {
    var active = activeInstances(basket);
    return {
      schema: C.PORTFOLIO_SCHEMA, id: basket.id, revision: basket.revision, org: basket.org,
      title: basket.title, createdAt: basket.createdAt, digest: basket.digest || C.digestOf(C.contentForDigest(basket)),
      items: active.map(function (inst) {
        var scores = {};
        C.AXES.forEach(function (a) { scores[a] = inst.scores && inst.scores[a] ? inst.scores[a].value : null; });
        return {
          instanceId: inst.id, nodeId: inst.canonical.nodeId, title: inst.title, statement: inst.statement,
          status: inst.status, maturity: inst.gates && inst.gates.mr || "MR-0",
          block: inst.canonical.block || "", layer: inst.canonical.layer || "", tags: (inst.canonical.tags || []).slice(),
          scores: scores,
          ports: (inst.ports || []).map(function (p) { return clone(p); }),
          requirements: (inst.requirements || []).slice(), owner: inst.owner, comment: inst.comment
        };
      }),
      edges: clone(basket.edges || []), requirements: clone(basket.requirements || []), rejections: clone(basket.rejections || [])
    };
  };

  C.importPortfolio = function (basket, portfolio, opts) {
    opts = opts || {};
    if (!portfolio || portfolio.schema !== C.PORTFOLIO_SCHEMA) return fail("E-SCHEMA", "Ожидается " + C.PORTFOLIO_SCHEMA);
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var items = Array.isArray(portfolio.items) ? portfolio.items : [];
    if (!items.length) return fail("E-SCHEMA", "Портфель не содержит items");
    var idx = opts.catalogIndex || {};
    var added = [], skipped = [], warnings = [], idMap = {};
    var reqMap = {};
    (basket.requirements || []).forEach(function (r) { reqMap[r.id] = r; });
    (portfolio.requirements || []).forEach(function (r) {
      if (!r || !r.id) return;
      if (!reqMap[r.id]) {
        reqMap[r.id] = C.newRequirement({ id: r.id, text: r.text, source: r.source, owner: r.owner, priority: r.priority, status: r.status, now: opts.now });
        reqMap[r.id].instanceIds = [];
        basket.requirements.push(reqMap[r.id]);
      }
    });
    items.forEach(function (item) {
      item = item || {};
      var nodeId = str(item.nodeId || (item.canonical && item.canonical.nodeId));
      if (!nodeId) { skipped.push({ id: str(item.instanceId), code: "E-SCHEMA" }); return; }
      if ((basket.instances || []).some(function (x) { return x.canonical.nodeId === nodeId; })) {
        skipped.push({ id: str(item.instanceId), nodeId: nodeId, code: "E-DUP-NODE" });
        return;
      }
      var node = idx[nodeId] || { i: nodeId, l: item.title || nodeId, b: item.block || "", y: item.layer || "", t: item.type || "", tags: item.tags || [] };
      var inst = C.newInstance(node, {
        id: item.instanceId, title: item.title, statement: item.statement,
        status: item.status || "in-basket", now: opts.now
      });
      C.AXES.forEach(function (a) {
        var v = item.scores && item.scores[a];
        if (v == null) return;
        var r = C.setScore(inst, a, v, "imported: " + str(portfolio.id || "atlas.portfolio"), opts.now, basket.policy);
        if (!r.ok) warnings.push({ instanceId: inst.id, axis: a, code: r.code, message: r.message });
      });
      inst.owner = str(item.owner || "");
      inst.comment = str(item.comment || "");
      inst.ports = (item.ports || []).map(function (p) { return C.newPort(p); });
      inst.requirements = (item.requirements || []).filter(function (id) { return !!reqMap[id]; });
      var add = C.addInstance(basket, inst, { now: opts.now, actor: opts.actor || "atlas.portfolio" });
      if (!add.ok) { skipped.push({ id: str(item.instanceId), nodeId: nodeId, code: add.code }); return; }
      idMap[str(item.instanceId)] = add.instance.id;
      added.push(add.instance.id);
      inst.requirements.forEach(function (id) {
        var r = reqMap[id];
        if (r && (r.instanceIds || []).indexOf(add.instance.id) < 0) r.instanceIds.push(add.instance.id);
      });
    });
    (portfolio.rejections || []).forEach(function (r) {
      if (!r || !r.id) return;
      if ((basket.rejections || []).some(function (x) { return x.id === r.id; })) return;
      var copy = clone(r);
      copy.fromInstanceId = idMap[copy.fromInstanceId] || copy.fromInstanceId;
      basket.rejections.push(copy);
    });
    (portfolio.edges || []).forEach(function (e) {
      var copy = clone(e);
      copy.from = idMap[copy.from] || copy.from;
      copy.to = idMap[copy.to] || copy.to;
      var key = JSON.stringify(copy);
      if (!(basket.edges || []).some(function (x) { return JSON.stringify(x) === key; })) basket.edges.push(copy);
    });
    basket.atlasPortfolio = {
      schema: C.PORTFOLIO_SCHEMA, id: str(portfolio.id), revision: portfolio.revision || null,
      digest: str(portfolio.digest || ""), importedAt: iso(opts.now)
    };
    basket.updatedAt = iso(opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor || "atlas.portfolio", action: "import-portfolio", target: str(portfolio.id), detail: added.length + " added, " + skipped.length + " skipped" });
    return ok({ added: added, skipped: skipped, warnings: warnings });
  };

  C.importEprpHandoff = function (basket, handoff, opts) {
    opts = opts || {};
    if (!basket) return fail("E-SCHEMA", "Basket is missing");
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    if (!handoff || handoff.schema !== C.EPRP_HANDOFF_SCHEMA) return fail("E-EPRP-SCHEMA", "Ожидается " + C.EPRP_HANDOFF_SCHEMA);
    var P = U.BasisPositioning;
    if (!P) return fail("E-EPRP-MODULE", "BasisPositioning is not loaded");
    var ens = C.ensureEprp(basket, opts.now);
    if (!ens.ok) return ens;
    var e = ens.eprp;
    var instanceIds = Object.create(null);
    (basket.instances || []).forEach(function (x) { instanceIds[x.id] = 1; });
    var added = { assertions: 0, evidence: 0, relations: 0 };
    var skipped = [];
    var assertionIds = Object.create(null), evidenceIds = Object.create(null), relationIds = Object.create(null);
    (e.assertions || []).forEach(function (a) { assertionIds[a.id] = 1; });
    (e.evidence || []).forEach(function (x) { evidenceIds[x.id] = 1; });
    (e.relations || []).forEach(function (r) { relationIds[r.id] = 1; });

    if (!e.context && handoff.context) {
      var cv = P.validateContext(handoff.context);
      if (cv.ok) e.context = clone(handoff.context);
      else skipped.push({ kind: "context", code: cv.code || "E-EPRP-CTX", message: cv.message || "context" });
    }
    (handoff.assertions || []).forEach(function (a) {
      if (!a || !a.id || assertionIds[a.id]) { skipped.push({ kind: "assertion", id: a && a.id || null, code: "E-EPRP-ASSERT", message: "duplicate or empty id" }); return; }
      if (!instanceIds[a.instanceId]) { skipped.push({ kind: "assertion", id: a.id, code: "E-EPRP-ASSERT", message: "unknown instanceId " + a.instanceId }); return; }
      var v = P.validateAssertion(a, e.context);
      if (!v.ok) { skipped.push({ kind: "assertion", id: a.id, code: "E-EPRP-ASSERT", message: (v.errors || []).join("; ") }); return; }
      e.assertions.push(clone(a)); assertionIds[a.id] = 1; added.assertions++;
    });
    (handoff.evidence || []).forEach(function (x) {
      if (!x || !x.id || evidenceIds[x.id]) { skipped.push({ kind: "evidence", id: x && x.id || null, code: "E-EPRP-EVID", message: "duplicate or empty id" }); return; }
      var v = P.validateEvidence(x, assertionIds);
      if (!v.ok) { skipped.push({ kind: "evidence", id: x.id, code: "E-EPRP-EVID", message: (v.errors || []).join("; ") }); return; }
      e.evidence.push(clone(x)); evidenceIds[x.id] = 1; added.evidence++;
    });
    (handoff.relations || []).forEach(function (r) {
      if (!r || !r.id || relationIds[r.id]) { skipped.push({ kind: "relation", id: r && r.id || null, code: "E-EPRP-REL", message: "duplicate or empty id" }); return; }
      var v = P.validateRelation(r, instanceIds, assertionIds, evidenceIds);
      if (!v.ok) { skipped.push({ kind: "relation", id: r.id, code: "E-EPRP-REL", message: (v.errors || []).join("; ") }); return; }
      e.relations.push(clone(r)); relationIds[r.id] = 1; added.relations++;
    });
    e.discoveryDecisions = e.discoveryDecisions || {};
    Object.keys(handoff.discoveryDecisions || {}).forEach(function (id) {
      if (e.discoveryDecisions[id]) return;
      var d = handoff.discoveryDecisions[id];
      if (!d || C.DISCOVERY_DECISIONS.indexOf(d.decision) < 0) return;
      e.discoveryDecisions[id] = clone(d);
    });
    e.importedFrom = {
      schema: C.EPRP_HANDOFF_SCHEMA,
      sourceBasisId: handoff.provenance && handoff.provenance.sourceBasisId || null,
      sourceDigest: handoff.provenance && handoff.provenance.sourceDigest || null,
      importedAt: opts.now || null
    };
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: "engineer", action: "import-eprp", target: basket.id, detail: "a+" + added.assertions + " e+" + added.evidence + " r+" + added.relations + " skip " + skipped.length });
    return ok({ added: added, skipped: skipped });
  };

  C.exportEprpHandoff = function (basket, opts) {
    opts = opts || {};
    var D = U.BasisDiscovery;
    if (!D) return fail("E-EPRP-MODULE", "BasisDiscovery is not loaded");
    var e = C.eprpOf(basket);
    var agg = opts.aggregate || null;
    var ens = D.ensemble(basket, { eprp: e, aggregate: agg, policy: opts.policy });
    if (!ens.ok) return ens;
    if (!(ens.ensemble.selection.selected || []).length) return fail("E-EPRP-SELECTION", "EPRP handoff needs at least one selected problem instance");
    var basis = D.individualBasis(basket, { eprp: e, aggregate: agg, formalism: opts.formalism });
    var right = D.rightBasis(basket, { aggregate: agg, formalism: opts.formalism });
    var ready = D.readiness(basket, { eprp: e, aggregate: agg, formalism: opts.formalism });
    var disc = D.discovery(basket, { eprp: e, aggregate: agg, formalism: opts.formalism });
    var portfolio = C.exportPortfolio(basket);
    var variables = [];
    (basket.instances || []).forEach(function (inst) {
      (inst.ports || []).forEach(function (p) {
        variables.push({ instanceId: inst.id, nodeId: inst.canonical && inst.canonical.nodeId, symbol: p.symbol, name: p.name, unit: p.unit, direction: p.direction, bounds: p.bounds || null });
      });
    });
    var parameters = (e.assertions || []).map(function (a) {
      return { id: a.id, instanceId: a.instanceId, statement: a.statement, manifestation: clone(a.manifestation || null), contextRef: clone(a.contextRef || null) };
    });
    return ok({
      handoff: {
        schema: C.EPRP_HANDOFF_SCHEMA,
        context: clone(e.context || { schema: C.EPRP_CONTEXT_SCHEMA, enterprise: {}, scope: {}, objectives: [], constraints: [], timeContext: { from: null, to: null, referenceDate: null } }),
        selection: clone(ens.ensemble.selection),
        problemInstances: clone(portfolio.items || []),
        assertions: clone(e.assertions || []),
        evidence: clone(e.evidence || []),
        relations: clone(e.relations || []),
        positions: { global: C.analytics ? C.analytics(basket) : {}, reality: { assertions: (e.assertions || []).length }, ensemble: clone(ens.ensemble) },
        ensembleBasis: clone(basis.ok ? basis.basis : null),
        rightBasis: clone(right.ok ? right.rightBasis : null),
        theoryCandidates: clone(right.ok ? right.rightBasis.apparatus || [] : []),
        constraints: clone(e.context && e.context.constraints || []),
        variables: variables,
        parameters: parameters,
        unknowns: clone(ens.ensemble.unknowns || []),
        contradictions: clone(ens.ensemble.contradictions || []),
        lenses: {},
        discovery: clone(disc.ok ? disc.discovery : null),
        discoveryDecisions: clone(e.discoveryDecisions || {}),
        readiness: clone(ready.ok ? ready.readiness : null),
        provenance: {
          sourceBasisId: basket.id, sourceRevision: basket.revision || null,
          sourceDigest: basket.digest || "", generatedAt: opts.now || "",
          sourceAtlasPortfolio: clone(basket.atlasPortfolio || null)
        }
      }
    });
  };

  C.exportBrief = function (basket, inst) {
    var pos = inst.positioning || {};
    var questions = pos.questions && pos.questions.questions || [];
    var scores = {};
    C.AXES.forEach(function (a) { scores[a] = inst.scores && inst.scores[a] ? inst.scores[a].value : null; });
    var reqMap = {};
    (basket.requirements || []).forEach(function (r) { reqMap[r.id] = r; });
    return {
      schema: C.BRIEF_SCHEMA,
      basis: { id: basket.id, revision: basket.revision, digest: basket.digest || "" },
      instance: { id: inst.id, title: inst.title, statement: inst.statement, maturity: inst.gates && inst.gates.mr || "MR-0" },
      canonical: clone(inst.canonical), scores: scores, ports: clone(inst.ports || []),
      requirements: (inst.requirements || []).map(function (id) { return clone(reqMap[id] || { id: id }); }),
      questions: questions.slice(0, 12).map(function (q) { return { id: q.id, trigger: q.trigger, target: q.target, priority: q.priority, text: q.text, unlocks: q.unlocks }; }),
      positioning: {
        status: pos.status || null, klir: pos.signature && pos.signature.klir, time: pos.signature && pos.signature.time,
        dims: pos.signature && pos.signature.dims || null,
        patterns: (pos.alignment && pos.alignment.patterns || []).filter(function (p) { return p.status !== "EXCLUDED"; }).slice(0, 12),
        theories: (pos.alignment && pos.alignment.theories || []).filter(function (t) { return t.status !== "INCOMPATIBLE"; }).slice(0, 12)
      },
      trace: {
        modelRef: (inst.evidence || []).filter(function (e) { return e.modelRef; })[0] ? (inst.evidence || []).filter(function (e) { return e.modelRef; })[0].modelRef : null,
        certificate: (inst.evidence || []).filter(function (e) { return e.digest; })[0] || null
      },
      generatedAt: basket.updatedAt || null
    };
  };

  function commentLine(s) { return "# " + str(s).replace(/[\r\n]+/g, " "); }
  C.solverText = function (basket, inst) {
    var L = [];
    L.push(commentLine("ДаБазис · " + inst.id + " · " + inst.canonical.nodeId));
    L.push(commentLine("Проблема: " + (inst.title || "")));
    if (inst.statement) L.push(commentLine("Постановка: " + inst.statement));
    L.push(commentLine("Блок: " + (inst.canonical.block || "—") + " · слой: " + (inst.canonical.layer || "—")));
    var mr = inst.gates && inst.gates.mr || "MR-0";
    var pos = inst.positioning || {};
    L.push(commentLine(mr + " · Клир " + (pos.signature && pos.signature.klir != null ? pos.signature.klir : "—") + " · время: " + (pos.signature && pos.signature.time || "—")));
    L.push(commentLine("Порты:"));
    (inst.ports || []).forEach(function (p) {
      var unit = p.unit ? " [" + p.unit + "]" : "";
      L.push(commentLine("  " + p.direction + "  " + (p.symbol || "?") + unit + " — " + (p.name || "")));
    });
    var reqMap = {};
    (basket.requirements || []).forEach(function (r) { reqMap[r.id] = r; });
    if ((inst.requirements || []).length) {
      L.push(commentLine("Требования:"));
      inst.requirements.forEach(function (id) { var r = reqMap[id]; if (r) L.push(commentLine("  " + r.id + " (" + r.priority + "): " + r.text)); });
    }
    var qs = pos.questions && pos.questions.questions || [];
    if (qs.length) {
      L.push(commentLine("Открытые вопросы:"));
      qs.slice(0, 8).forEach(function (q) { L.push(commentLine("  - " + q.text)); });
    }
    L.push("");
    (inst.ports || []).forEach(function (p) {
      if (p.direction !== "in" || p.scale !== "numeric" || !p.symbol) return;
      var val = p.value != null ? p.value : 1;
      var rng = Array.isArray(p.bounds) && p.bounds.length === 2 ? " [" + p.bounds[0] + ", " + p.bounds[1] + "]" : "";
      L.push("@param " + p.symbol + " = " + val + (p.unit ? " unit=" + p.unit : "") + rng);
      if (p.value == null) L.push(commentLine("  значение " + p.symbol + " — заглушка 1, замените измерением"));
    });
    L.push(commentLine("Уравнения не построены: это черновик для математизатора, а не модель."));
    return L.join("\n");
  };

  /* ---------------- evidence ---------------- */
  C.evidenceFromReport = function (report, opts) {
    opts = opts || {};
    var p = report && report.payload ? report.payload : report;
    if (!p || typeof p !== "object") return fail("E-EVIDENCE", "Пустой отчёт");
    var cert = p.result && p.result.certificate || p.certificate || null;
    if (!cert) return fail("E-EVIDENCE", "В отчёте нет сертификата");
    var digest = cert.digest || cert.certificateDigest || null;
    if (!digest) return fail("E-EVIDENCE", "В сертификате нет дайджеста");
    var verified = cert.verified === true || (cert.ok !== false && !!digest && opts.trustDigest !== false);
    return ok({
      evidence: {
        schema: C.EVIDENCE_SCHEMA, instanceId: opts.instanceId || null, kind: "solver",
        modelRef: p.meta && p.meta.model || opts.modelRef || ("solver:" + digest),
        certificate: cert, source: "solver", at: iso(opts.now),
        verified: verified, digest: digest,
        detail: "engine=" + str(cert.engine && cert.engine.id || "—") + "; status=" + str(p.result && p.result.status || "—")
      }
    });
  };
  C.applyEvidence = function (basket, instanceId, evidence, opts) {
    opts = opts || {};
    var inst = (basket.instances || []).filter(function (x) { return x.id === instanceId; })[0];
    if (!inst) return fail("E-ID", "Экземпляр не найден: " + instanceId);
    var e = evidence;
    if (e && e.schema === "u3ve.solver.report/1.0") { var mapped = C.evidenceFromReport(e, { instanceId: instanceId, now: opts.now }); if (!mapped.ok) return mapped; e = mapped.evidence; }
    if (!e || (e.schema !== C.EVIDENCE_SCHEMA && e.schema !== "u3ve.solver.report/1.0")) return fail("E-EVIDENCE", "Схема доказательства не поддерживается");
    if (!e.digest) return fail("E-EVIDENCE", "Нет дайджеста сертификата");
    if (e.verified !== true) return fail("E-EVIDENCE", "Сертификат не подтверждён");
    e.kind = e.kind || "solver";
    inst.evidence = inst.evidence || [];
    inst.evidence.push(clone(e));
    inst.updatedAt = iso(opts.now);
    var ev = C.evaluateInstance(inst, basket, {});
    inst.gates = ev;
    return ok({ instance: inst, gates: ev });
  };

  /* ---------------- validation & migration ---------------- */
  C.validateShape = function (basket) {
    var errors = [];
    if (!basket || typeof basket !== "object") return { ok: false, errors: ["basket is not an object"] };
    if (basket.schema !== C.SCHEMA) errors.push("schema must be " + C.SCHEMA);
    ["instances", "edges", "requirements", "rejections", "audit"].forEach(function (k) { if (!Array.isArray(basket[k])) errors.push(k + " must be an array"); });
    if (basket.bases != null && !Array.isArray(basket.bases)) errors.push("bases must be an array");
    (basket.bases || []).forEach(function (b, i) {
      if (!b || b.schema !== C.CREATED_BASIS_SCHEMA) errors.push("bases[" + i + "] must be " + C.CREATED_BASIS_SCHEMA);
      if (!b || !b.id) errors.push("bases[" + i + "].id is missing");
    });
    if (!basket.policy || typeof basket.policy !== "object") errors.push("policy must be an object");
    (basket.instances || []).forEach(function (inst, i) {
      if (!inst.id) errors.push("instances[" + i + "].id is missing");
      if (!inst.canonical || !inst.canonical.nodeId) errors.push("instances[" + i + "].canonical.nodeId is missing");
      if (!inst.scores || typeof inst.scores !== "object") errors.push("instances[" + i + "].scores is missing");
    });
    var eprp = C.validateEprp(basket);
    if (!eprp.ok) eprp.errors.forEach(function (x) { errors.push("eprp: " + x); });
    return { ok: !errors.length, errors: errors };
  };
  C.migrate = function (raw) {
    if (!raw || typeof raw !== "object") return fail("E-SCHEMA", "Не объект");
    if (raw.schema === C.SCHEMA) {
      if (!Array.isArray(raw.bases)) raw.bases = [];
      return ok({ basket: raw, warnings: [] });
    }
    var b = raw;
    var warnings = [];
    b.schema = C.SCHEMA;
    b.revision = b.revision || 1;
    b.status = b.status || "draft";
    b.instances = b.instances || [];
    b.bases = b.bases || [];
    b.edges = b.edges || [];
    b.requirements = b.requirements || [];
    b.rejections = b.rejections || [];
    b.audit = b.audit || [];
    b.digest = b.digest || "";
    b.policy = policyOf(b);
    b.instances.forEach(function (inst) {
      inst.schema = inst.schema || C.INSTANCE_SCHEMA;
      inst.variantOf = inst.variantOf || null;
      inst.scores = inst.scores || {};
      C.AXES.forEach(function (a) { if (!inst.scores[a]) inst.scores[a] = { value: null, basis: "", at: null }; });
      inst.ports = inst.ports || [];
      inst.requirements = inst.requirements || [];
      inst.links = inst.links || [];
      inst.evidence = inst.evidence || [];
      inst.neighbours = inst.neighbours || {};
      inst.neighbourCandidates = inst.neighbourCandidates || [];
      inst.contradictionDecisions = inst.contradictionDecisions || {};
      inst.gapDecisions = inst.gapDecisions || {};
      inst.dataRequests = inst.dataRequests || [];
      inst.gates = inst.gates || { mr: "MR-0", items: [], counts: { pass: 0, warn: 0, fail: 0 } };
    });
    warnings.push("migrated to " + C.SCHEMA);
    return ok({ basket: b, warnings: warnings });
  };

  /* ---------------- mutations ---------------- */
  C.findInstance = function (basket, id) { return (basket.instances || []).filter(function (x) { return x.id === id; })[0] || null; };
  C.addInstance = function (basket, inst, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var base = inst.id, n = 1;
    while (C.findInstance(basket, inst.id)) { inst.id = base + "-" + (++n); }
    basket.instances.push(inst);
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "add-instance", target: inst.id, detail: inst.canonical.nodeId });
    return ok({ instance: inst });
  };
  C.removeInstance = function (basket, id, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var inst = C.findInstance(basket, id);
    if (!inst) return fail("E-ID", "Экземпляр не найден");
    basket.instances = basket.instances.filter(function (x) { return x.id !== id; });
    basket.requirements.forEach(function (r) { r.instanceIds = (r.instanceIds || []).filter(function (x) { return x !== id; }); });
    var e = basket.eprp;
    if (e && e.schema === C.EPRP_SCHEMA) {
      var gone = Object.create(null);
      (e.assertions || []).forEach(function (a) { if (a.instanceId === id) gone[a.id] = 1; });
      e.assertions = (e.assertions || []).filter(function (a) { return !gone[a.id]; });
      e.evidence = (e.evidence || []).filter(function (x) {
        return !(x.supports || []).some(function (aid) { return gone[aid]; }) && !(x.contradicts || []).some(function (aid) { return gone[aid]; });
      });
      e.relations = (e.relations || []).filter(function (r) { return r.sourceId !== id && r.targetId !== id; });
    }
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "remove-instance", target: id, detail: inst.canonical.nodeId });
    return ok();
  };
  C.setNeighbourDecision = function (basket, instanceId, nodeId, state, reason, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    if (C.NEIGHBOUR_STATES.indexOf(state) < 0) return fail("E-NEIGH", "Неизвестное состояние соседа: " + state);
    if ((state === "reject" || state === "defer" || state === "request-data") && !norm(reason)) return fail("E-NEIGH-REASON", "Нужна причина для " + state);
    var inst = C.findInstance(basket, instanceId);
    if (!inst) return fail("E-ID", "Экземпляр не найден");
    inst.neighbours = inst.neighbours || {};
    inst.neighbours[nodeId] = { state: state, reason: norm(reason), at: iso(opts.now), instanceId: opts.newInstanceId || null };
    inst.updatedAt = iso(opts.now);
    if (state === "reject") {
      var found = (basket.rejections || []).filter(function (r) { return r.nodeId === nodeId && r.fromInstanceId === instanceId && r.state !== "reconsidered"; })[0];
      if (!found) {
        basket.rejections.push({ id: "rej-" + C.hashText(instanceId + "|" + nodeId).slice(0, 6), nodeId: nodeId, nodeLabel: opts.nodeLabel || "", fromInstanceId: instanceId, reason: norm(reason), at: iso(opts.now), actor: str(opts.actor || "engineer"), state: "rejected" });
      } else { found.reason = norm(reason); found.at = iso(opts.now); }
    }
    if (state === "request-data") {
      inst.dataRequests = inst.dataRequests || [];
      inst.dataRequests.push({ id: "dr-" + C.hashText(nodeId + "|" + iso(opts.now)).slice(0, 6), nodeId: nodeId, reason: norm(reason), at: iso(opts.now), status: "open" });
    }
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "neighbour-" + state, target: instanceId, detail: nodeId + ": " + norm(reason) });
    return ok();
  };
  C.reconsiderRejection = function (basket, rejectionId, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var r = (basket.rejections || []).filter(function (x) { return x.id === rejectionId; })[0];
    if (!r) return fail("E-ID", "Отклонение не найдено");
    r.state = "reconsidered";
    r.reconsideredAt = iso(opts.now);
    r.reconsiderReason = norm(opts.reason);
    var inst = C.findInstance(basket, r.fromInstanceId);
    if (inst && inst.neighbours) delete inst.neighbours[r.nodeId];
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "reconsider", target: rejectionId, detail: r.nodeId + ": " + norm(opts.reason) });
    return ok();
  };
  C.createdBases = function (basket) { return (basket && basket.bases || []).slice(); };
  C.findCreatedBasis = function (basket, id) { return (basket && basket.bases || []).filter(function (x) { return x.id === id; })[0] || null; };
  C.addCreatedBasis = function (basket, basis, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    if (!basis || basis.schema !== C.CREATED_BASIS_SCHEMA) return fail("E-SCHEMA", "Ожидается " + C.CREATED_BASIS_SCHEMA);
    if (U.BasisPositions && U.BasisPositions.validateBasis) {
      var v = U.BasisPositions.validateBasis(basis);
      if (!v.ok) return fail("E-POS-BASIS", v.errors.join("; "));
    }
    basket.bases = basket.bases || [];
    if (C.findCreatedBasis(basket, basis.id)) return fail("E-POS-DUP", "Базис уже существует: " + basis.id);
    basket.bases.push(basis);
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "add-created-basis", target: basis.id, detail: basis.name });
    return ok({ basis: basis });
  };
  C.updateCreatedBasis = function (basket, id, patch, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var b = C.findCreatedBasis(basket, id);
    if (!b) return fail("E-ID", "Созидаемый базис не найден: " + id);
    var candidate = clone(b);
    Object.keys(patch || {}).forEach(function (k) { if (k !== "id" && k !== "schema" && k !== "digest") candidate[k] = patch[k]; });
    candidate.version = (b.version || 1) + 1;
    candidate.updatedAt = iso(opts.now);
    candidate.digest = "";
    if (U.BasisPositions && U.BasisPositions.refresh) U.BasisPositions.refresh(candidate);
    if (U.BasisPositions && U.BasisPositions.validateBasis) {
      var v = U.BasisPositions.validateBasis(candidate);
      if (!v.ok) return fail("E-POS-BASIS", v.errors.join("; "));
    }
    Object.keys(candidate).forEach(function (k) { b[k] = candidate[k]; });
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "update-created-basis", target: id, detail: "version " + b.version });
    return ok({ basis: b });
  };
  C.removeCreatedBasis = function (basket, id, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var b = C.findCreatedBasis(basket, id);
    if (!b) return fail("E-ID", "Созидаемый базис не найден: " + id);
    basket.bases = basket.bases.filter(function (x) { return x.id !== id; });
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "remove-created-basis", target: id, detail: b.name });
    return ok();
  };

  C.addRequirement = function (basket, req, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var id = req.id || "REQ-001", n = 1;
    while ((basket.requirements || []).some(function (r) { return r.id === id; })) { id = "REQ-" + ("00" + (++n)).slice(-3); }
    req.id = id;
    basket.requirements.push(req);
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "add-requirement", target: id, detail: req.text });
    return ok({ requirement: req });
  };
  C.linkRequirement = function (basket, instanceId, reqId, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var inst = C.findInstance(basket, instanceId), req = (basket.requirements || []).filter(function (r) { return r.id === reqId; })[0];
    if (!inst || !req) return fail("E-ID", "Экземпляр или требование не найдены");
    inst.requirements = uniq((inst.requirements || []).concat([reqId]));
    req.instanceIds = uniq((req.instanceIds || []).concat([instanceId]));
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "link-requirement", target: instanceId, detail: reqId });
    return ok();
  };
  C.setRecordUnit = function (basket, instanceId, stateId, unit, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var inst = C.findInstance(basket, instanceId);
    if (!inst) return fail("E-ID", "Экземпляр не найден");
    if (!inst.record || !Array.isArray(inst.record.states)) return fail("E-UNIT-RECORD", "Запись OPE отсутствует");
    var state = inst.record.states.filter(function (s) { return s && s.id === stateId; })[0];
    if (!state) return fail("E-UNIT-STATE", "Величина не найдена: " + stateId);
    var next = U.BasisUnits && U.BasisUnits.normalizeUnit ? U.BasisUnits.normalizeUnit(unit) : norm(unit);
    if (!next) return fail("E-UNIT", "Единица не указана");
    if (next.length > 40) return fail("E-UNIT", "Слишком длинная единица");
    if (U.BasisUnits && U.BasisUnits.isKnownUnit && !U.BasisUnits.isKnownUnit(next)) return fail("E-UNIT-UNKNOWN", "Единица не из словаря: " + next + ". Для счёта используйте 1.");
    var old = state.unit || "";
    state.unit = next;
    state.unitSource = "engineer";
    state.unitAt = iso(opts.now);
    var cov = U.BasisUnits && U.BasisUnits.coverage ? U.BasisUnits.coverage(inst.record) : null;
    inst.unitEvidence = cov ? { schema: cov.schema, filled: cov.filled, skipped: cov.missing.length } : null;
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "set-unit", target: instanceId, detail: stateId + ": " + (old || "—") + " → " + next });
    return ok({ state: state, old: old, unit: next });
  };
  C.addPort = function (basket, instanceId, port, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var inst = C.findInstance(basket, instanceId);
    if (!inst) return fail("E-ID", "Экземпляр не найден");
    if (C.PORT_DIRECTIONS.indexOf(port.direction) < 0) return fail("E-PORT", "Неизвестное направление порта");
    if (!norm(port.symbol)) return fail("E-PORT-SYMBOL", "Символ порта обязателен");
    if ((inst.ports || []).some(function (p) { return p.symbol === port.symbol; })) return fail("E-PORT-SYMBOL", "Дубликат символа порта: " + port.symbol);
    inst.ports.push(port);
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "add-port", target: instanceId, detail: port.symbol });
    return ok({ port: port });
  };
  C.removePort = function (basket, instanceId, portId, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var inst = C.findInstance(basket, instanceId);
    if (!inst) return fail("E-ID", "Экземпляр не найден");
    inst.ports = (inst.ports || []).filter(function (p) { return p.id !== portId; });
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "remove-port", target: instanceId, detail: portId });
    return ok();
  };
  C.setContradictionDecision = function (basket, instanceId, dddId, decision, note, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var inst = C.findInstance(basket, instanceId);
    if (!inst) return fail("E-ID", "Экземпляр не найден");
    inst.contradictionDecisions = inst.contradictionDecisions || {};
    inst.contradictionDecisions[dddId] = { decision: decision, note: norm(note), at: iso(opts.now) };
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "contradiction-decision", target: instanceId, detail: dddId + ": " + decision });
    return ok();
  };
  C.DISCOVERY_DECISIONS = ["accepted", "deferred", "requested", "rejected"];
  C.setDiscoveryDecision = function (basket, candidateId, decision, note, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    if (C.DISCOVERY_DECISIONS.indexOf(decision) < 0) return fail("E-EPRP-DISC", "Неизвестное решение: " + decision);
    if (!norm(candidateId)) return fail("E-EPRP-DISC", "Не указан кандидат");
    if (decision !== "accepted" && !norm(note)) return fail("E-EPRP-DISC", "Для «" + decision + "» нужна причина");
    var en = C.ensureEprp(basket, opts.now); if (!en.ok) return en;
    var e = en.eprp;
    e.discoveryDecisions = e.discoveryDecisions || {};
    e.discoveryDecisions[candidateId] = { decision: decision, note: norm(note).slice(0, 500), at: iso(opts.now), actor: str(opts.actor) || "engineer" };
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "discovery-decision", target: candidateId, detail: decision });
    return ok({ decision: e.discoveryDecisions[candidateId] });
  };
  C.setGapDecision = function (basket, instanceId, key, decision, note, opts) {
    opts = opts || {};
    if (basket.status === "sealed") return fail("E-SEALED", "Базис запечатан");
    var inst = C.findInstance(basket, instanceId);
    if (!inst) return fail("E-ID", "Экземпляр не найден");
    inst.gapDecisions = inst.gapDecisions || {};
    inst.gapDecisions[key] = { decision: decision, note: norm(note), at: iso(opts.now) };
    C.touch(basket, opts.now);
    C.audit(basket, { at: opts.now, actor: opts.actor, action: "gap-decision", target: instanceId, detail: key + ": " + decision });
    return ok();
  };

  U.BasisCore = C;
  if (typeof module !== "undefined" && module.exports) module.exports = C;
})(typeof window !== "undefined" ? window : globalThis);
