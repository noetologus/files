/* Atlas catalog adapter — decode the embedded gzip-base64 snapshot, index it,
   search it, and hand neighbour computation to the pure core. The canonical
   node is returned as a frozen snapshot: the basket never writes it. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var A = {};

  function str(x) { return x == null ? "" : String(x); }
  function lower(x) { return str(x).toLowerCase(); }

  A.decode = function (b64) {
    if (!b64) return Promise.reject(new Error("catalog: empty payload"));
    if (typeof process !== "undefined" && process.versions && process.versions.node && typeof require === "function") {
      try {
        var zlib = require("zlib");
        var raw = zlib.gunzipSync(Buffer.from(b64, "base64")).toString("utf8");
        return Promise.resolve(JSON.parse(raw));
      } catch (e) { return Promise.reject(e); }
    }
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("catalog: DecompressionStream is unavailable"));
    var bin = Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); });
    var ds = new DecompressionStream("gzip");
    return new Response(new Blob([bin]).stream().pipeThrough(ds)).text().then(function (t) { return JSON.parse(t); });
  };

  A.load = function (b64) {
    return A.decode(b64 || U.BasisCatalogData).then(function (data) {
      if (data && Array.isArray(data.nodes)) return data;
      if (Array.isArray(data)) return { schema: "atlas.catalog/1.0", n: data.length, nodes: data };
      throw new Error("catalog: unsupported payload");
    });
  };

  A.index = function (nodes) {
    var map = Object.create(null);
    (nodes || []).forEach(function (n) { var id = n.i || n.nodeId; if (id) map[id] = n; });
    return map;
  };

  A.byId = function (nodes, id) {
    var found = null;
    (nodes || []).some(function (n) { if ((n.i || n.nodeId) === id) { found = n; return true; } return false; });
    return found;
  };

  A.search = function (nodes, query, filters) {
    filters = filters || {};
    var q = lower(query).trim();
    var out = [];
    (nodes || []).forEach(function (n) {
      if (filters.block && n.b !== filters.block) return;
      if (filters.layer && n.y !== filters.layer) return;
      if (filters.hasMath && !(n.math && n.math.length)) return;
      if (filters.hasSeries && !(n.series && n.series.length)) return;
      if (q) {
        var hay = lower([n.i, n.l, n.b, n.y, n.t, (n.tags || []).join(" "), n.prob, n.drv].join(" "));
        if (hay.indexOf(q) < 0) return;
      }
      out.push(n);
    });
    return out;
  };

  A.facets = function (nodes) {
    var blocks = Object.create(null), layers = Object.create(null);
    (nodes || []).forEach(function (n) {
      if (n.b) blocks[n.b] = (blocks[n.b] || 0) + 1;
      if (n.y) layers[n.y] = (layers[n.y] || 0) + 1;
    });
    return { blocks: blocks, layers: layers };
  };

  A.summary = function (node) {
    if (!node) return null;
    return {
      nodeId: node.i || node.nodeId, label: node.l || node.label,
      block: node.b || "", layer: node.y || "", type: node.t || "",
      tags: (node.tags || []).slice(0, 16),
      problem: node.prob || "", origin: node.origin || "", drivers: node.drv || "",
      risks: (node.risks || []).slice(0, 6), antithesis: node.antithesis || "",
      openq: node.openq || "", evidence: node.evid || "",
      math: (node.math || []).map(function (m) { return { title: m.title || "", tex: m.tex || "", tag: m.tag || "", m: m.m || [] }; }),
      series: (node.series || []).slice(0, 24),
      scale: node.scale == null ? null : node.scale, trl: node.trl == null ? null : node.trl,
      time: node.time || null, uncertainty: node.unc || null, klir: node.klir == null ? null : node.klir,
      dims: node.dims || null
    };
  };

  A.neighbours = function (node, nodes, opts) {
    var core = U.BasisCore;
    if (!core || !core.neighbourCandidates) return [];
    return core.neighbourCandidates(node, nodes, opts || {});
  };

  A.frozen = function (node) { return Object.freeze(JSON.parse(JSON.stringify(node || {}))); };

  U.BasisAtlas = A;
  if (typeof module !== "undefined" && module.exports) module.exports = A;
})(typeof window !== "undefined" ? window : globalThis);
