/* Stand intake for u3ve.model.bundle/1.0.
   The bundle is a map of drafts, not a bank. This adapter only validates,
   selects and annotates; it never turns a draft into equations. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var S = {};

  S.KEY = "u3ve.stand.bundle";
  S.SCHEMA = "u3ve.model.bundle/1.0";

  function str(x) { return x == null ? "" : String(x); }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }

  S.parse = function (text) {
    if (typeof text !== "string") return fail("E-BUNDLE-JSON", "Bundle must be JSON text.");
    var v;
    try { v = JSON.parse(text); } catch (e) { return fail("E-BUNDLE-JSON", "Bundle is not valid JSON."); }
    return S.ingest(v);
  };

  S.ingest = function (bundle) {
    if (!bundle || typeof bundle !== "object") return fail("E-BUNDLE", "Bundle is empty.");
    if (bundle.schema !== S.SCHEMA) return fail("E-BUNDLE-SCHEMA", "Expected " + S.SCHEMA + ".");
    if (U.BasisBundle && U.BasisBundle.validate) {
      var v = U.BasisBundle.validate(bundle);
      if (!v.ok) return fail("E-BUNDLE-INVALID", v.errors.join("; "));
    } else {
      if (!Array.isArray(bundle.models) || !Array.isArray(bundle.groups)) return fail("E-BUNDLE-INVALID", "Bundle has no models or groups.");
    }
    return ok({ bundle: bundle, summary: S.summary(bundle) });
  };

  S.read = function () {
    try {
      var raw = global.localStorage && global.localStorage.getItem(S.KEY);
      return raw ? S.parse(raw) : fail("E-BUNDLE-EMPTY", "No bundle in Stand storage.");
    } catch (e) { return fail("E-BUNDLE-STORAGE", "Stand storage is unavailable."); }
  };

  S.save = function (bundle) {
    var r = S.ingest(bundle);
    if (!r.ok) return r;
    try {
      global.localStorage.setItem(S.KEY, JSON.stringify(bundle));
      return ok({ bundle: bundle, summary: S.summary(bundle) });
    } catch (e) { return fail("E-BUNDLE-STORAGE", "Stand storage is unavailable."); }
  };

  S.clear = function () {
    try { global.localStorage.removeItem(S.KEY); return { ok: true }; }
    catch (e) { return fail("E-BUNDLE-STORAGE", "Stand storage is unavailable."); }
  };

  S.summary = function (bundle) {
    if (!bundle) return null;
    return {
      id: bundle.identity && bundle.identity.id || "",
      topologyId: bundle.identity && bundle.identity.topologyId || "",
      twinId: bundle.identity && bundle.identity.twinId || "",
      models: (bundle.models || []).length,
      drafts: (bundle.models || []).reduce(function (n, m) { return n + (m.drafts || []).length; }, 0),
      groups: (bundle.groups || []).length,
      blocked: (bundle.groups || []).filter(function (g) { return g.status === "blocked" || g.status === "conflict"; }).length,
      gaps: (bundle.gaps || []).length,
      equations: bundle.policy && bundle.policy.equations,
      digest: bundle.digest || ""
    };
  };

  S.models = function (bundle) { return (bundle && bundle.models || []).slice(); };

  S.model = function (bundle, id) {
    return (bundle && bundle.models || []).filter(function (m) { return m.id === id; })[0] || null;
  };

  S.group = function (bundle, id) {
    return (bundle && bundle.groups || []).filter(function (g) { return g.id === id; })[0] || null;
  };

  S.groupsFor = function (bundle, modelId) {
    return (bundle && bundle.groups || []).filter(function (g) { return (g.modelIds || []).indexOf(modelId) >= 0; });
  };

  S.draft = function (model, memberId) {
    var rows = (model && model.drafts || []);
    if (memberId) return rows.filter(function (d) { return d.memberId === memberId; })[0] || null;
    return rows[0] || null;
  };

  S.draftText = function (model, memberId) {
    var d = S.draft(model, memberId);
    return d && typeof d.text === "string" ? d.text : "";
  };

  S.solverMeta = function (bundle, model, draft) {
    var groups = S.groupsFor(bundle, model && model.id);
    return {
      source: "index",
      bundleId: bundle && bundle.identity && bundle.identity.id || "",
      topologyId: bundle && bundle.identity && bundle.identity.topologyId || "",
      twinId: bundle && bundle.identity && bundle.identity.twinId || "",
      groupId: groups.length === 1 ? groups[0].id : "",
      modelId: model && model.id || "",
      candidateId: model && model.candidateId || "",
      memberId: draft && draft.memberId || "",
      atlasNodeIds: model && model.atlasNodeIds || [],
      requirementIds: model && model.requirementIds || [],
      equations: "not-built"
    };
  };

  U.StandBundle = S;
  if (typeof module !== "undefined" && module.exports) module.exports = S;
})(typeof window !== "undefined" ? window : globalThis);
