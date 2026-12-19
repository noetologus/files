/* Atlas -> stand adapter.
   The stand owns models and rendering; the Atlas owns identity, hierarchy and
   context. This module is the only place that knows both schemas. Nodes may be
   complete, partial or model-less; resolveModel always returns a usable model
   or null, never throws. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function byId(id) {
    return U.AtlasData && U.AtlasData.byId ? U.AtlasData.byId[id] : null;
  }
  function pathOf(id) {
    return U.AtlasData && U.AtlasData.pathOf ? U.AtlasData.pathOf(id).map(function (n) { return n.label; }) : [];
  }
  function resolveModel(node) {
    if (!node) return null;
    if (node.defaultModelId && U.Catalog.byId[node.defaultModelId]) return node.defaultModelId;
    var ids = Array.isArray(node.modelIds) ? node.modelIds : [];
    var available = ids.filter(function (id) { return U.Catalog.byId[id]; });
    if (available.length) return available[0];
    var base = U.Nodes && U.Nodes.byId[node.modelNode];
    if (base && base.defaultModel && U.Catalog.byId[base.defaultModel]) return base.defaultModel;
    if (base && Array.isArray(base.models)) {
      var first = base.models.filter(function (id) { return U.Catalog.byId[id]; })[0];
      if (first) return first;
    }
    return null;
  }
  function list() {
    if (!U.AtlasData) return [];
    return U.AtlasData.nodes.map(function (n) {
      var out = {};
      Object.keys(n).forEach(function (k) { out[k] = n[k]; });
      out.path = pathOf(n.id);
      out.resolvedModel = resolveModel(n);
      return out;
    });
  }
  function stats() {
    var nodes = list();
    return {
      total: nodes.length,
      withModel: nodes.filter(function (n) { return !!n.resolvedModel; }).length,
      partial: nodes.filter(function (n) { return n.status === "partial"; }).length,
      modelLess: nodes.filter(function (n) { return !n.resolvedModel; }).length
    };
  }

  U.AtlasImport = { byId: byId, list: list, pathOf: pathOf, resolveModel: resolveModel, stats: stats };
})(window);
