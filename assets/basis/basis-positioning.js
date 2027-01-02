/* EPRP positioning — pure domain foundation.
   No DOM, no clock, no storage, no network. It owns the enterprise context,
   reality assertions, the presence algebra, evidence and typed relations.
   Global OPE positioning stays in instance.positioning; reality and ensemble
   positions are computed views, never stored in the basket. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var P = {};

  P.CONTEXT_SCHEMA = "u3ve.eprp.context/1.0";
  P.ASSERTION_SCHEMA = "u3ve.eprp.assertion/1.0";
  P.EVIDENCE_SCHEMA = "u3ve.eprp.evidence/1.0";
  P.RELATION_SCHEMA = "u3ve.eprp.relation/1.0";
  P.POSITION_SCHEMA = "u3ve.eprp.position/1.0";

  P.CONTEXT_KINDS = ["departments", "processes", "assets", "locations", "operatingModes", "products", "contracts", "regulations"];
  P.CONTEXT_LABELS = {
    departments: "Подразделения", processes: "Процессы", assets: "Активы",
    locations: "Локации", operatingModes: "Режимы работы", products: "Продукты",
    contracts: "Договоры", regulations: "Регулирование"
  };
  P.CONTEXT_REF_KEYS = {
    departments: "department", processes: "process", assets: "asset",
    locations: "location", operatingModes: "operatingMode", products: "product",
    contracts: "contract", regulations: "regulation"
  };
  P.PRESENCE_MODES = ["crisp", "extent", "probability", "fuzzy", "interval", "unknown", "contradictory"];
  P.EPISTEMIC_STATUS = ["observed", "reported", "inferred", "hypothesized", "disputed", "unknown", "rejected", "verified"];
  P.EVIDENCE_KINDS = ["measurement", "document", "expert", "interview", "statistics", "event_log", "calculation", "model", "hypothesis", "external"];
  P.RELATION_TYPES = ["SIMILAR_TO", "CO_OCCURS", "SHARES_CONTEXT", "DEPENDS_ON", "CONSTRAINS", "AMPLIFIES", "MITIGATES", "CAUSES", "FEEDBACK_TO", "CONFLICTS_WITH", "PART_OF", "PRECEDES", "REALIZES"];
  P.RELATION_DIRECTIONS = ["directed", "undirected"];
  P.UNDIRECTED = { SIMILAR_TO: 1, CO_OCCURS: 1, SHARES_CONTEXT: 1, CONFLICTS_WITH: 1 };
  P.CAUSAL = { CAUSES: 1, AMPLIFIES: 1, MITIGATES: 1, FEEDBACK_TO: 1 };
  P.STATUS_RANK = { rejected: 0, unknown: 1, hypothesized: 2, disputed: 3, inferred: 4, reported: 5, observed: 6, verified: 7 };

  function str(x) { return x == null ? "" : String(x); }
  function norm(x) { return str(x).replace(/\s+/g, " ").trim(); }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function uniq(a) { var s = Object.create(null), o = []; (a || []).forEach(function (x) { if (x != null && !s[x]) { s[x] = 1; o.push(x); } }); return o; }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }
  function hashText(s) {
    var h = 2166136261, text = str(s);
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return ("00000000" + (h >>> 0).toString(16)).slice(-8);
  }
  function inList(list, v) { return list.indexOf(v) >= 0; }
  function scopeId(kind, label) { return "ctx-" + str(kind).slice(0, 3) + "-" + hashText(str(kind) + "|" + norm(label)).slice(0, 8); }

  P.hashText = hashText;

  /* ---------------- context ---------------- */
  P.newScopeItem = function (label, kind) {
    var text = norm(label);
    return { id: scopeId(kind || "item", text), label: text, kind: str(kind || "") };
  };
  P.normalizeScope = function (list, kind) {
    var seen = Object.create(null), out = [];
    (Array.isArray(list) ? list : []).forEach(function (x) {
      var item = typeof x === "string" ? P.newScopeItem(x, kind) : P.newScopeItem(x && (x.label || x.name || x.id), kind);
      if (!item.label || seen[item.id]) return;
      seen[item.id] = 1;
      if (x && typeof x === "object") {
        if (x.note) item.note = norm(x.note);
        if (x.kind) item.kind = str(x.kind);
      }
      out.push(item);
    });
    return out;
  };
  P.newContext = function (meta) {
    meta = meta || {};
    var e = meta.enterprise || {};
    var ctx = {
      schema: P.CONTEXT_SCHEMA,
      id: meta.id || ("ctx-" + hashText(str(e.name || meta.title || "enterprise")).slice(0, 8)),
      enterprise: { id: str(e.id), name: norm(e.name || meta.title || ""), industry: norm(e.industry), description: norm(e.description) },
      scope: {}, objectives: [], constraints: [],
      timeContext: { from: meta.from || null, to: meta.to || null, referenceDate: meta.referenceDate || null },
      metadata: { createdAt: meta.now || null, updatedAt: meta.now || null, author: meta.author || null }
    };
    P.CONTEXT_KINDS.forEach(function (k) { ctx.scope[k] = P.normalizeScope(meta.scope && meta.scope[k], k); });
    (meta.objectives || []).forEach(function (x, i) {
      var o = typeof x === "string" ? { text: x } : (x || {});
      if (!norm(o.text)) return;
      ctx.objectives.push({ id: o.id || ("obj-" + (i + 1)), text: norm(o.text), owner: norm(o.owner), priority: o.priority || "should" });
    });
    (meta.constraints || []).forEach(function (x, i) {
      var c = typeof x === "string" ? { text: x } : (x || {});
      if (!norm(c.text)) return;
      ctx.constraints.push({ id: c.id || ("con-" + (i + 1)), text: norm(c.text), kind: c.kind || "resource", note: norm(c.note) });
    });
    return ctx;
  };
  P.contextIndex = function (ctx) {
    var idx = {};
    P.CONTEXT_KINDS.forEach(function (k) { idx[k] = Object.create(null); (ctx && ctx.scope && ctx.scope[k] || []).forEach(function (x) { idx[k][x.id] = x; }); });
    return idx;
  };
  P.validateContext = function (ctx) {
    var errors = [];
    if (!ctx || typeof ctx !== "object") return { ok: false, errors: ["context is not an object"] };
    if (ctx.schema !== P.CONTEXT_SCHEMA) errors.push("schema must be " + P.CONTEXT_SCHEMA);
    if (!norm(ctx.id)) errors.push("id is required");
    if (!ctx.enterprise || !norm(ctx.enterprise.name)) errors.push("enterprise.name is required");
    if (!ctx.scope || typeof ctx.scope !== "object") errors.push("scope is required");
    P.CONTEXT_KINDS.forEach(function (k) { if (ctx.scope && !Array.isArray(ctx.scope[k])) errors.push("scope." + k + " must be an array"); });
    if (ctx.timeContext) {
      ["from", "to", "referenceDate"].forEach(function (k) {
        if (ctx.timeContext[k] != null && !/^\d{4}-\d{2}-\d{2}/.test(str(ctx.timeContext[k]))) errors.push("timeContext." + k + " must be ISO date or null");
      });
    }
    return { ok: !errors.length, errors: errors };
  };
  P.validateContextRef = function (ref, ctx) {
    if (!ref || typeof ref !== "object") return fail("E-EPRP-CTX", "contextRef is required");
    var idx = P.contextIndex(ctx);
    var any = false, bad = [];
    P.CONTEXT_KINDS.forEach(function (k) {
      var id = ref[k] != null && ref[k] !== "" ? ref[k] : ref[P.CONTEXT_REF_KEYS[k]];
      if (id == null || id === "") return;
      any = true;
      if (!idx[k][id]) bad.push(k + ":" + id);
    });
    if (!any && ref.scope !== "enterprise") return fail("E-EPRP-CTX", "contextRef needs a scope object or scope:enterprise");
    if (bad.length) return fail("E-EPRP-CTX", "unknown context refs: " + bad.join(", "));
    return ok();
  };

  /* ---------------- presence ---------------- */
  function emptyPresence(mode) {
    return {
      mode: mode || "unknown", value: null, lower: null, upper: null,
      unit: "", denominator: "", scale: "", universe: "", reason: "", claims: []
    };
  }
  P.emptyPresence = emptyPresence;
  P.validatePresence = function (m) {
    if (!m || typeof m !== "object") return fail("E-EPRP-PRESENCE", "manifestation is required");
    if (!inList(P.PRESENCE_MODES, m.mode)) return fail("E-EPRP-PRESENCE", "unknown presence mode: " + str(m.mode));
    if (m.mode === "crisp") {
      if (m.value !== 0 && m.value !== 1) return fail("E-EPRP-PRESENCE", "crisp value must be 0 or 1");
    } else if (m.mode === "extent") {
      if (!isNum(m.value) || m.value < 0) return fail("E-EPRP-PRESENCE", "extent value must be a finite non-negative number");
      if (!norm(m.denominator)) return fail("E-EPRP-PRESENCE", "extent needs a denominator");
    } else if (m.mode === "probability") {
      if (!isNum(m.value) || m.value < 0 || m.value > 1) return fail("E-EPRP-PRESENCE", "probability must be 0…1");
    } else if (m.mode === "fuzzy") {
      if (!isNum(m.value) || m.value < 0 || m.value > 1) return fail("E-EPRP-PRESENCE", "fuzzy membership must be 0…1");
      if (!norm(m.universe)) return fail("E-EPRP-PRESENCE", "fuzzy needs a universe");
    } else if (m.mode === "interval") {
      if (!isNum(m.lower) || !isNum(m.upper)) return fail("E-EPRP-PRESENCE", "interval needs finite lower and upper");
      if (m.lower > m.upper) return fail("E-EPRP-PRESENCE", "interval lower must be <= upper");
    } else if (m.mode === "unknown") {
      if (m.value != null) return fail("E-EPRP-PRESENCE", "unknown must not carry a value");
      if (!norm(m.reason)) return fail("E-EPRP-PRESENCE", "unknown needs a reason");
    } else if (m.mode === "contradictory") {
      if (!Array.isArray(m.claims) || m.claims.length < 2) return fail("E-EPRP-PRESENCE", "contradictory needs at least two claims");
      for (var i = 0; i < m.claims.length; i++) {
        var c = m.claims[i];
        if (!c || (c.value == null && !norm(c.text))) return fail("E-EPRP-PRESENCE", "each contradiction claim needs value or text");
      }
    }
    return ok();
  };
  P.presenceLabel = function (m) {
    if (!m) return "—";
    if (m.mode === "extent") return (m.value == null ? "—" : m.value) + " / " + (m.denominator || "?");
    if (m.mode === "probability" || m.mode === "fuzzy") return m.value == null ? "—" : String(m.value);
    if (m.mode === "interval") return (m.lower == null ? "—" : m.lower) + "…" + (m.upper == null ? "—" : m.upper);
    if (m.mode === "unknown") return "unknown";
    if (m.mode === "contradictory") return "contradictory (" + (m.claims || []).length + ")";
    return String(m.value);
  };

  /* ---------------- assertion ---------------- */
  P.newAssertion = function (meta) {
    meta = meta || {};
    var m = clone(meta.manifestation) || emptyPresence(meta.mode || "unknown");
    if (meta.mode && !m.mode) m.mode = meta.mode;
    if (meta.value != null && m.value == null) m.value = meta.value;
    if (meta.lower != null && m.lower == null) m.lower = meta.lower;
    if (meta.upper != null && m.upper == null) m.upper = meta.upper;
    if (meta.unit && !m.unit) m.unit = meta.unit;
    if (meta.denominator && !m.denominator) m.denominator = meta.denominator;
    if (meta.universe && !m.universe) m.universe = meta.universe;
    if (meta.reason && !m.reason) m.reason = meta.reason;
    var a = {
      schema: P.ASSERTION_SCHEMA,
      id: meta.id || ("assert-" + hashText(str(meta.instanceId) + "|" + str(meta.statement) + "|" + str(m.mode) + "|" + str(m.value)).slice(0, 10)),
      instanceId: str(meta.instanceId),
      contextRef: meta.contextRef ? clone(meta.contextRef) : { scope: "enterprise" },
      statement: norm(meta.statement),
      manifestation: m,
      epistemic: {
        status: meta.status || "hypothesized",
        confidence: meta.confidence == null ? null : Number(meta.confidence),
        sourceCount: meta.sourceCount == null ? 0 : Number(meta.sourceCount),
        contradictionStatus: meta.contradictionStatus || "none"
      },
      time: { from: meta.from || null, to: meta.to || null, observedAt: meta.observedAt || null, horizon: meta.horizon || null },
      evidenceRefs: uniq(meta.evidenceRefs || []),
      tags: uniq(meta.tags || []),
      metadata: { createdAt: meta.now || null, updatedAt: meta.now || null, author: meta.author || null }
    };
    return a;
  };
  P.validateAssertion = function (a, ctx) {
    var errors = [];
    if (!a || typeof a !== "object") return { ok: false, errors: ["assertion is not an object"] };
    if (a.schema !== P.ASSERTION_SCHEMA) errors.push("schema must be " + P.ASSERTION_SCHEMA);
    if (!norm(a.id)) errors.push("id is required");
    if (!norm(a.instanceId)) errors.push("instanceId is required");
    if (!norm(a.statement)) errors.push("statement is required");
    if (!inList(P.EPISTEMIC_STATUS, a.epistemic && a.epistemic.status)) errors.push("epistemic.status is invalid");
    if (a.epistemic && a.epistemic.confidence != null && (!isNum(a.epistemic.confidence) || a.epistemic.confidence < 0 || a.epistemic.confidence > 1)) errors.push("epistemic.confidence must be 0…1 or null");
    var p = P.validatePresence(a.manifestation); if (!p.ok) errors.push(p.message);
    if (ctx) { var c = P.validateContextRef(a.contextRef, ctx); if (!c.ok) errors.push(c.message); }
    if (!Array.isArray(a.evidenceRefs)) errors.push("evidenceRefs must be an array");
    return { ok: !errors.length, errors: errors };
  };

  /* ---------------- evidence ---------------- */
  P.newEvidence = function (meta) {
    meta = meta || {};
    var s = meta.source || {};
    return {
      schema: P.EVIDENCE_SCHEMA,
      id: meta.id || ("ev-" + hashText(str(meta.kind) + "|" + str(s.title || meta.title) + "|" + str(meta.description)).slice(0, 10)),
      kind: meta.kind || "document",
      source: { title: norm(s.title || meta.title), uri: s.uri || null, documentRef: s.documentRef || null, issuer: norm(s.issuer) },
      description: norm(meta.description),
      observedAt: meta.observedAt || null,
      reliability: meta.reliability == null ? null : Number(meta.reliability),
      relevance: meta.relevance == null ? null : Number(meta.relevance),
      supports: uniq(meta.supports || []),
      contradicts: uniq(meta.contradicts || []),
      digest: meta.digest || null,
      verified: meta.verified === true,
      metadata: { createdAt: meta.now || null, author: meta.author || null }
    };
  };
  P.validateEvidence = function (e, assertionIds) {
    var errors = [];
    if (!e || typeof e !== "object") return { ok: false, errors: ["evidence is not an object"] };
    if (e.schema !== P.EVIDENCE_SCHEMA) errors.push("schema must be " + P.EVIDENCE_SCHEMA);
    if (!norm(e.id)) errors.push("id is required");
    if (!inList(P.EVIDENCE_KINDS, e.kind)) errors.push("kind is invalid");
    if (!e.source || !norm(e.source.title)) errors.push("source.title is required");
    ["reliability", "relevance"].forEach(function (k) { if (e[k] != null && (!isNum(e[k]) || e[k] < 0 || e[k] > 1)) errors.push(k + " must be 0…1 or null"); });
    if (!Array.isArray(e.supports) || !Array.isArray(e.contradicts)) errors.push("supports/contradicts must be arrays");
    if (e.verified === true && !norm(e.digest)) errors.push("verified evidence needs a digest");
    if (assertionIds) {
      var bad = (e.supports || []).concat(e.contradicts || []).filter(function (id) { return !assertionIds[id]; });
      if (bad.length) errors.push("unknown assertion refs: " + uniq(bad).join(", "));
    }
    return { ok: !errors.length, errors: errors };
  };

  /* ---------------- relation ---------------- */
  P.newRelation = function (meta) {
    meta = meta || {};
    var type = meta.type || "SIMILAR_TO";
    var causal = !!P.CAUSAL[type];
    var status = meta.epistemicStatus || (causal ? "hypothesized" : "reported");
    var rel = {
      schema: P.RELATION_SCHEMA,
      id: meta.id || ("rel-" + hashText(str(type) + "|" + str(meta.sourceId) + "|" + str(meta.targetId)).slice(0, 10)),
      type: type,
      sourceId: str(meta.sourceId),
      targetId: str(meta.targetId),
      direction: meta.direction || (P.UNDIRECTED[type] ? "undirected" : "directed"),
      strength: meta.strength == null ? null : Number(meta.strength),
      confidence: meta.confidence == null ? null : Number(meta.confidence),
      contextRefs: clone(meta.contextRefs || []),
      evidenceRefs: uniq(meta.evidenceRefs || []),
      epistemicStatus: status,
      mechanism: norm(meta.mechanism),
      metadata: { createdAt: meta.now || null, author: meta.author || null }
    };
    return rel;
  };
  P.validateRelation = function (r, instanceIds, assertionIds, evidenceIds) {
    var errors = [];
    if (!r || typeof r !== "object") return { ok: false, errors: ["relation is not an object"] };
    if (r.schema !== P.RELATION_SCHEMA) errors.push("schema must be " + P.RELATION_SCHEMA);
    if (!norm(r.id)) errors.push("id is required");
    if (!inList(P.RELATION_TYPES, r.type)) errors.push("type is invalid");
    if (!inList(P.RELATION_DIRECTIONS, r.direction)) errors.push("direction is invalid");
    if (!norm(r.sourceId) || !norm(r.targetId)) errors.push("sourceId and targetId are required");
    if (!inList(P.EPISTEMIC_STATUS, r.epistemicStatus)) errors.push("epistemicStatus is invalid");
    ["strength", "confidence"].forEach(function (k) { if (r[k] != null && (!isNum(r[k]) || r[k] < 0 || r[k] > 1)) errors.push(k + " must be 0…1 or null"); });
    if (instanceIds) {
      if (!instanceIds[r.sourceId]) errors.push("unknown sourceId: " + r.sourceId);
      if (!instanceIds[r.targetId]) errors.push("unknown targetId: " + r.targetId);
    }
    if (evidenceIds) {
      var bad = (r.evidenceRefs || []).filter(function (id) { return !evidenceIds[id]; });
      if (bad.length) errors.push("unknown evidence refs: " + bad.join(", "));
    }
    if (P.UNDIRECTED[r.type] && r.direction !== "undirected") errors.push(r.type + " must be undirected");
    if (P.CAUSAL[r.type] && r.epistemicStatus === "verified" && !norm(r.mechanism) && !(r.evidenceRefs || []).length) errors.push("verified causal relation needs mechanism or evidence");
    return { ok: !errors.length, errors: errors };
  };

  /* ---------------- collection helpers ---------------- */
  P.assertionsFor = function (assertions, instanceId) { return (assertions || []).filter(function (a) { return a.instanceId === instanceId; }); };
  P.evidenceFor = function (evidence, assertionId) { return (evidence || []).filter(function (e) { return (e.supports || []).indexOf(assertionId) >= 0 || (e.contradicts || []).indexOf(assertionId) >= 0; }); };
  P.relationsFor = function (relations, instanceId) { return (relations || []).filter(function (r) { return r.sourceId === instanceId || r.targetId === instanceId; }); };
  P.summarizePresence = function (assertions) {
    var byMode = {}, statuses = {}, evidenceRefs = [], unknown = 0, contradictions = [];
    (assertions || []).forEach(function (a) {
      var m = a.manifestation || {};
      (byMode[m.mode] = byMode[m.mode] || []).push({ assertionId: a.id, value: m.value, lower: m.lower, upper: m.upper, denominator: m.denominator, unit: m.unit, reason: m.reason });
      statuses[a.epistemic && a.epistemic.status || "unknown"] = (statuses[a.epistemic && a.epistemic.status || "unknown"] || 0) + 1;
      evidenceRefs = evidenceRefs.concat(a.evidenceRefs || []);
      if (m.mode === "unknown") unknown++;
      if (m.mode === "contradictory") contradictions.push(a.id);
    });
    var best = "unknown";
    Object.keys(statuses).forEach(function (s) { if ((P.STATUS_RANK[s] || 0) > (P.STATUS_RANK[best] || 0)) best = s; });
    return { byMode: byMode, statuses: statuses, status: best, evidenceRefs: uniq(evidenceRefs), unknown: unknown, contradictions: contradictions };
  };
  P.realityPosition = function (instanceId, assertions, evidence) {
    var own = P.assertionsFor(assertions, instanceId);
    var summary = P.summarizePresence(own);
    var ev = (evidence || []).filter(function (e) { return (e.supports || []).concat(e.contradicts || []).some(function (id) { return own.some(function (a) { return a.id === id; }); }); });
    var conf = own.map(function (a) { return a.epistemic && a.epistemic.confidence; }).filter(function (v) { return isNum(v); });
    return {
      schema: P.POSITION_SCHEMA,
      instanceId: instanceId,
      reality: {
        byMode: summary.byMode,
        status: summary.status,
        statuses: summary.statuses,
        unknown: summary.unknown,
        contradictions: summary.contradictions,
        confidence: conf.length ? { min: Math.min.apply(null, conf), max: Math.max.apply(null, conf) } : null,
        evidence: { count: ev.length, verified: ev.filter(function (e) { return e.verified === true; }).length, refs: ev.map(function (e) { return e.id; }) }
      },
      provenance: { assertions: own.map(function (a) { return a.id; }), evidence: ev.map(function (e) { return e.id; }), rule: "reality-position/1.0" }
    };
  };
  P.relationGraph = function (relations) {
    var nodes = Object.create(null), edges = [];
    (relations || []).forEach(function (r) {
      nodes[r.sourceId] = 1; nodes[r.targetId] = 1;
      edges.push({ id: r.id, from: r.sourceId, to: r.targetId, type: r.type, direction: r.direction, status: r.epistemicStatus, strength: r.strength, confidence: r.confidence });
    });
    return { nodes: Object.keys(nodes).sort(), edges: edges };
  };

  U.BasisPositioning = P;
  if (typeof module !== "undefined" && module.exports) module.exports = P;
})(typeof window !== "undefined" ? window : globalThis);
