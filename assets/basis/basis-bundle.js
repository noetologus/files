/* Model bundle — the import manifest for the Stand.
   A bundle is a set of model units, interfaces and groups from the topology.
   It carries drafts, not equations: the Stand must build and certify each
   model unit, and Solver must solve one group at a time. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var B = {};

  B.SCHEMA = "u3ve.model.bundle/1.0";
  B.POLICY_SCHEMA = "u3ve.model.bundle.policy/1.0";

  function str(x) { return x == null ? "" : String(x); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function uniq(a) { var s = Object.create(null), o = []; (a || []).forEach(function (x) { if (x != null && !s[x]) { s[x] = 1; o.push(x); } }); return o; }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }
  function digest(v) {
    if (U.BasisCore && U.BasisCore.digestOf) return U.BasisCore.digestOf(v);
    if (U.CanonicalJSON && U.FNV1a) return "fnv1a-64:" + U.FNV1a.hex64(U.CanonicalJSON.stringify(v));
    return "";
  }
  function contentForDigest(x) { var c = clone(x); delete c.digest; delete c.summary; return c; }

  B.build = function (basket, opts) {
    opts = opts || {};
    var TP = U.BasisTopology, CD = U.BasisCandidate, PZ = U.BasisPositions;
    if (!basket || !TP || !CD) return fail("E-BUNDLE", "Нужны BasisTopology и BasisCandidate");
    var topologyR = opts.topology ? (opts.topology.topology ? opts.topology : { ok: true, topology: opts.topology }) : TP.build(basket, opts);
    if (!topologyR.ok) return topologyR;
    var topology = topologyR.topology;
    var candidatesR = opts.candidates ? (opts.candidates.candidates ? opts.candidates : { ok: true, candidates: opts.candidates }) : CD.build(basket, opts);
    if (!candidatesR.ok) return candidatesR;
    var candidates = candidatesR.candidates;
    var positioningR = opts.positioning ? (opts.positioning.position ? opts.positioning : { ok: true, position: opts.positioning }) : (PZ ? PZ.position(basket, { now: opts.now, topology: topology }) : null);
    var positioning = positioningR && positioningR.ok ? positioningR.position : null;
    var byId = Object.create(null);
    (candidates.candidates || []).forEach(function (c) { byId[c.id] = c; });
    var models = (topology.models || []).map(function (m) {
      var c = byId[m.candidateId];
      var drafts = c && c.modelDrafts ? clone(c.modelDrafts) : [];
      var out = {
        id: m.id,
        candidateId: m.candidateId,
        status: "draft",
        proof: "structural-only",
        equations: "not-built",
        members: clone(m.members),
        atlasNodeIds: clone(m.atlasNodeIds),
        requirementIds: clone(m.requirementIds),
        mr: m.mr,
        modelable: m.modelable,
        ports: clone(m.ports),
        drafts: drafts,
        digest: ""
      };
      out.digest = digest((function () { var x = clone(out); delete x.digest; return x; })());
      return out;
    });
    var bundle = {
      schema: B.SCHEMA,
      policy: {
        schema: B.POLICY_SCHEMA,
        source: "u3ve.model.topology/1.0",
        structuralOnly: true,
        equations: "not-built",
        note: "Bundle — манифест для Стенда. Уравнения строит и сертифицирует Стенд/Solver, не этот модуль."
      },
      identity: {
        id: "bundle-" + (U.BasisCore ? U.BasisCore.hashText(str(topology.identity && topology.identity.id) + "|" + str(topology.digest)).slice(0, 10) : ""),
        topologyId: topology.identity && topology.identity.id || null,
        twinId: topology.identity && topology.identity.twinId || null,
        generatedAt: opts.now || "",
        source: {
          basketId: basket.id, revision: basket.revision || null, digest: basket.digest || "",
          topology: topology.digest, candidates: candidates.digest
        }
      },
      models: models,
      interfaces: clone(topology.interfaces),
      edges: clone(topology.edges),
      hierarchy: clone(topology.hierarchy),
      portfolio: clone(topology.portfolio),
      groups: clone(topology.groups),
      standaloneModels: clone(topology.standaloneModels),
      unmodeled: clone(topology.unmodeled),
      conflicts: clone(topology.conflicts),
      gaps: clone(topology.gaps),
      plan: clone(topology.plan),
      positioning: positioning ? { schema: positioning.schema, digest: positioning.digest, summary: PZ.summary(positioning), created: positioning.created.bases.map(function (b) { return { id: b.id, name: b.name, version: b.version, status: b.status, coverage: b.coverage.ratio }; }) } : null,
      provenance: {
        topology: topology.digest,
        candidates: candidates.digest,
        composition: topology.provenance && topology.provenance.composition || null
      },
      digest: ""
    };
    bundle.digest = digest(contentForDigest(bundle));
    bundle.summary = B.summary(bundle);
    return ok({ bundle: bundle, summary: bundle.summary });
  };

  B.validate = function (bundle) {
    var errors = [];
    if (!bundle || typeof bundle !== "object") return { ok: false, errors: ["bundle is not an object"] };
    if (bundle.schema !== B.SCHEMA) errors.push("schema must be " + B.SCHEMA);
    if (bundle.positioning && bundle.positioning.schema !== "u3ve.eprp.positioning/1.0") errors.push("positioning schema is invalid");
    if (!bundle.policy || bundle.policy.schema !== B.POLICY_SCHEMA) errors.push("policy is missing");
    if (!bundle.identity || !str(bundle.identity.id)) errors.push("identity.id is required");
    ["models", "interfaces", "edges", "hierarchy", "portfolio", "groups", "standaloneModels", "unmodeled", "conflicts", "gaps"].forEach(function (k) {
      if (!Array.isArray(bundle[k])) errors.push(k + " must be an array");
    });
    var ids = Object.create(null);
    (bundle.models || []).forEach(function (m) {
      if (!m || !str(m.id)) { errors.push("model without id"); return; }
      if (ids[m.id]) errors.push("duplicate model id: " + m.id);
      ids[m.id] = 1;
      if (m.status !== "draft") errors.push("model " + m.id + " must be a draft");
      if (m.proof !== "structural-only") errors.push("model " + m.id + " must stay structural-only");
      if (m.equations !== "not-built") errors.push("model " + m.id + " must not pretend to have equations");
      if (!Array.isArray(m.drafts)) errors.push("model " + m.id + " has no drafts array");
      if (!Array.isArray(m.atlasNodeIds) || !m.atlasNodeIds.length) errors.push("model " + m.id + " has no Atlas trace");
      if (!Array.isArray(m.requirementIds)) errors.push("model " + m.id + " has no requirement trace");
      if (!m.ports || typeof m.ports !== "object") errors.push("model " + m.id + " has no ports");
      if (m.digest && m.digest !== digest((function () { var x = clone(m); delete x.digest; return x; })())) errors.push("model " + m.id + " digest mismatch");
    });
    var inGroup = Object.create(null);
    (bundle.groups || []).forEach(function (g) {
      if (!g || !Array.isArray(g.modelIds) || g.modelIds.length < 2) { errors.push("group without two models"); return; }
      g.modelIds.forEach(function (id) {
        if (!ids[id]) errors.push("group " + (g.id || "?") + " points to an unknown model: " + id);
        if (inGroup[id]) errors.push("model " + id + " belongs to more than one group");
        inGroup[id] = 1;
      });
    });
    (bundle.standaloneModels || []).forEach(function (id) { if (!ids[id]) errors.push("standalone model is unknown: " + id); if (inGroup[id]) errors.push("standalone model is also grouped: " + id); });
    if (bundle.digest && bundle.digest !== digest(contentForDigest(bundle))) errors.push("digest mismatch");
    return { ok: !errors.length, errors: errors };
  };

  B.summary = function (bundle) {
    if (!bundle) return null;
    return {
      schema: bundle.schema,
      digest: bundle.digest,
      id: bundle.identity && bundle.identity.id,
      models: (bundle.models || []).length,
      drafts: (bundle.models || []).reduce(function (n, m) { return n + (m.drafts || []).length; }, 0),
      interfaces: (bundle.interfaces || []).length,
      groups: (bundle.groups || []).length,
      blocked: (bundle.groups || []).filter(function (g) { return g.status === "blocked" || g.status === "conflict"; }).length,
      unmodeled: (bundle.unmodeled || []).length,
      gaps: (bundle.gaps || []).length,
      equations: bundle.policy && bundle.policy.equations
    };
  };

  B.toMarkdown = function (bundle) {
    if (!bundle) return "";
    var L = ["# Bundle моделей", "", "- Схема: `" + bundle.schema + "`", "- Дайджест: `" + bundle.digest + "`", "- Топология: `" + (bundle.identity && bundle.identity.topologyId || "—") + "`", "- Уравнения: **не построены**", ""];
    L.push("## Модели");
    L.push("");
    (bundle.models || []).forEach(function (m) {
      L.push("- **" + m.id + "** · " + m.mr + " · " + m.members.join(", "));
      L.push("  - узлы: " + (m.atlasNodeIds.join(", ") || "—"));
      L.push("  - требования: " + (m.requirementIds.join(", ") || "—"));
      L.push("  - черновиков: " + (m.drafts || []).length);
    });
    if (!(bundle.models || []).length) L.push("- Моделей нет.");
    L.push("");
    L.push("## Группы");
    L.push("");
    (bundle.groups || []).forEach(function (g) { L.push("- **" + g.id + "** · " + g.kind + " · " + g.status + " · " + g.modelIds.join(", ")); });
    if (!(bundle.groups || []).length) L.push("- Групп нет.");
    L.push("");
    L.push("## Пробелы");
    L.push("");
    (bundle.gaps || []).forEach(function (g) { L.push("- " + g.code + ": " + g.message); });
    if (!(bundle.gaps || []).length) L.push("- Пробелов нет.");
    return L.join("\n");
  };

  U.BasisBundle = B;
  if (typeof module !== "undefined" && module.exports) module.exports = B;
})(typeof window !== "undefined" ? window : globalThis);
