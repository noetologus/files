/* Тонкий клиент API UOEE: единая обработка ошибок и JSON. */
(function () {
  "use strict";
  const BASE = "/api/v1";
  async function request(path, options) {
    const opts = options || {};
    const response = await fetch(BASE + path, opts);
    const text = await response.text();
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch (error) { payload = { raw: text }; }
    if (!response.ok) {
      const message = (payload && (payload.message_ru || payload.detail)) || response.statusText;
      const error = new Error(message);
      error.code = payload && payload.code;
      error.payload = payload;
      error.status = response.status;
      throw error;
    }
    return payload;
  }
  function json(method, path, body) {
    return request(path, {
      method: method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }
  window.API = {
    get: function (path) { return request(path); },
    post: function (path, body) { return json("POST", path, body || {}); },
    put: function (path, body) { return json("PUT", path, body || {}); },
    patch: function (path, body) { return json("PATCH", path, body || {}); },
    del: function (path) { return json("DELETE", path); },
    text: function (path) { return fetch(BASE + path).then(function (response) { return response.text(); }); },
    upload: function (file, profile) {
      const form = new FormData();
      form.append("file", file);
      if (profile) { form.append("profile", profile); }
      return request("/imports", { method: "POST", body: form });
    },
    health: function () { return request("/health"); },
    models: function () { return request("/models?include_demo=1"); },
    model: function (id) { return request("/models/" + id); },
    revision: function (id) { return request("/revisions/" + id); },
    graph: function (id, limit, kinds, types, zoom, lens, budget) {
      const params = new URLSearchParams();
      params.set("limit", String(limit || 600));
      if (kinds) { params.set("kinds", kinds); }
      if (types) { params.set("types", types); }
      if (zoom) { params.set("zoom", zoom); }
      if (lens) { params.set("lens", lens); }
      if (budget) { params.set("budget", String(budget)); }
      return request("/revisions/" + id + "/graph?" + params.toString());
    },
    graphCatalog: function () { return request("/graph/catalog"); },
    namespaces: function (id) { return request("/revisions/" + id + "/namespaces"); },
    namespacePreview: function (id, source, target) {
      return json("POST", "/revisions/" + id + "/namespaces/preview", { source: source, target: target });
    },
    namespaceRename: function (id, source, target, branch) {
      return json("POST", "/revisions/" + id + "/namespaces/rename",
        { source: source, target: target, branch: branch || "main" });
    },
    dependencies: function (id) { return request("/revisions/" + id + "/dependencies"); },
    reduction: function (id, limit) {
      return request("/revisions/" + id + "/reduction?limit=" + String(limit || 200));
    },
    recovery: function () { return request("/recovery"); },
    recoveryPlan: function (workspaceId) { return request("/recovery/" + workspaceId); },
    elements: function (id, type, q) {
      const params = new URLSearchParams();
      if (type) { params.set("type", type); }
      if (q) { params.set("q", q); }
      params.set("limit", "200");
      return request("/revisions/" + id + "/elements?" + params.toString());
    },
    element: function (revisionId, uid) { return request("/revisions/" + revisionId + "/elements/" + uid); },
    passport: function (uid, revisionId) {
      const query = revisionId ? "?revision_id=" + encodeURIComponent(revisionId) : "";
      return request("/elements/" + uid + "/passport" + query);
    },
    search: function (revisionId, q) {
      return request("/revisions/" + revisionId + "/search?q=" + encodeURIComponent(q));
    },
    catalog: function () { return request("/catalog"); },
    adapters: function () { return request("/adapters"); },
    operations: function () { return request("/operations"); },
    operation: function (id) { return request("/operations/" + id); },
    undo: function (id) { return json("POST", "/operations/" + id + "/undo", {}); },
    settings: function () { return request("/settings"); },
    audit: function () { return request("/audit"); },
    exportFormats: function () { return request("/export/formats"); },
    exportRevision: function (revisionId, formatId) {
      return request("/export/" + revisionId + "?format_id=" + encodeURIComponent(formatId));
    },
    extractionOptions: function () { return request("/extraction/options"); },
    extractionPreview: function (body) { return json("POST", "/extraction/preview", body); },
    extractionApply: function (body) { return json("POST", "/extraction/apply", body); },
    validationRun: function (body) { return json("POST", "/validation/run", body); },
    ontologyProfile: function (revisionId) { return request("/revisions/" + revisionId + "/profile"); },
    unsupported: function (revisionId, limit) {
      return request("/revisions/" + revisionId + "/unsupported?limit=" + (limit || 200));
    },
    matchingRun: function (body) { return json("POST", "/matching/run", body); },
    matchingDecide: function (body) { return json("POST", "/matching/decide", body); },
    compositionPreview: function (body) { return json("POST", "/composition/preview", body); },
    compositionSandbox: function (body) { return json("POST", "/composition/sandbox", body); },
    diff: function (body) { return json("POST", "/diff", body); },
    aiFunctions: function () { return request("/ai/functions"); },
    aiRun: function (body) { return json("POST", "/ai/run", body); },
    aiPipeline: function (body) { return json("POST", "/ai/pipeline", body); },
    aiApprove: function (body) { return json("POST", "/ai/approve", body); },
    operationRun: function (kind, body) { return json("POST", "/operations/" + kind, body); },
  };
})();
