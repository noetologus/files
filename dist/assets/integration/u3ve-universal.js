/* High-level universal embedding API.
   One call turns a declarative config into a running stand with custom models,
   custom nodes, data sources, branding, theme, feature flags and start state.
   The stand itself is unchanged: the config is applied through u3ve:* messages. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function merge(a, b) {
    var out = {};
    Object.keys(a || {}).forEach(function (k) { out[k] = a[k]; });
    Object.keys(b || {}).forEach(function (k) { out[k] = b[k]; });
    return out;
  }

  function datasetToModel(ds) {
    ds = ds || {};
    if (ds.model) return Promise.resolve(U.Data.normalizeModel(ds.model));
    var mapping = merge(ds.mapping || {}, {});
    ["id", "title", "description", "nodes", "node", "provenance"].forEach(function (k) {
      if (ds[k] != null) mapping[k] = ds[k];
    });
    var src = ds.source || {};
    var p;
    if (ds.dataset) {
      p = Promise.resolve(U.Data.datasetToModel ? U.Data.datasetToModel(ds.dataset, mapping) : U.Data.toModel(ds.dataset, mapping));
    } else if (src.type === "dataset" || src.schema === "u3ve.dataset/1.0") {
      p = Promise.resolve(U.Data.datasetToModel ? U.Data.datasetToModel(src, mapping) : U.Data.toModel(src, mapping));
    } else if (src.type === "datapackage" || src.resources) {
      p = Promise.resolve(U.Data.fromJSON(src, mapping));
    } else if (src.type === "ndjson" || src.ndjson) {
      p = Promise.resolve(U.Data.fromAny(src.ndjson || src.text, Object.assign({}, mapping, { format: "ndjson" })));
    } else if (src.type === "entsoe" || src.entsoe) {
      var e = src.entsoe || src;
      if (!U.ENTSOE) p = Promise.reject(new Error("ENTSO-E adapter is not loaded"));
      else p = (e.mode === "demo" ? Promise.resolve(U.ENTSOE.demo(e)) : U.ENTSOE.fetch(e)).then(function (d) { return U.ENTSOE.toModel(d, mapping); });
    } else if (src.type === "csv" || src.csv || src.text) {
      p = Promise.resolve(U.Data.fromCSV(src.text || src.value || src.csv, mapping));
    } else if (src.type === "rows" || src.rows) {
      p = Promise.resolve(U.Data.fromRows(src.rows, mapping));
    } else if (src.type === "json" || src.json) {
      p = Promise.resolve(U.Data.fromJSON(src.json, mapping));
    } else if (src.url) {
      p = U.Data.fromURL(src.url, mapping);
    } else if (src.series || src.values || src.x) {
      p = Promise.resolve(U.Data.fromSeries(src, mapping));
    } else {
      p = Promise.reject(new Error("Dataset '" + (ds.id || "?") + "' has no source"));
    }
    return p.then(function (model) {
      if (ds.node) model.nodes = [ds.node];
      if (ds.nodes) model.nodes = ds.nodes.slice();
      return U.Data.normalizeModel(model);
    });
  }

  function prepare(config) {
    config = config || {};
    var out = {};
    Object.keys(config).forEach(function (k) { out[k] = config[k]; });
    out.models = (config.models || []).slice();
    return Promise.all((config.datasets || []).map(datasetToModel)).then(function (models) {
      out.models = out.models.concat(models);
      delete out.datasets;
      return out;
    });
  }

  function mount(target, config, opts) {
    opts = opts || {};
    if (!U.Bridge) return Promise.reject(new Error("U3VE.Bridge is required; load u3ve-embed.js or u3ve-bridge.js first"));
    return prepare(config).then(function (cfg) {
      var ctrl = U.Bridge.mount(target, {
        src: opts.src || cfg.stand || "u3ve-standalone.html",
        embed: true, catalog: true,
        origin: opts.origin || cfg.origin,
        targetOrigin: opts.targetOrigin || opts.origin || cfg.origin,
        locale: opts.locale || cfg.locale,
        onReady: opts.onReady, onState: opts.onState, onAck: opts.onAck,
        onIngested: opts.onIngested, onError: opts.onError
      });
      ctrl.config = cfg;
      ctrl.whenReady = new Promise(function (resolve, reject) {
        ctrl.on("u3ve:ready", resolve);
        ctrl.on("u3ve:error", function (p) { reject(new Error((p && p.message) || "U3VE error")); });
      });
      ctrl.send("u3ve:applyConfig", cfg);
      ctrl.whenReady.then(function () {
        (cfg.streams || []).forEach(function (stream) { try { ctrl.connectStream(stream); } catch (e) {} });
      }).catch(function () {});
      return ctrl;
    });
  }

  function fromUrl(url, target, opts) {
    opts = opts || {};
    if (typeof global.fetch !== "function") return Promise.reject(new Error("fetch is not available"));
    return global.fetch(url, opts.fetch || {}).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status + " for " + url);
      return r.json();
    }).then(function (cfg) { return mount(target, cfg, opts); });
  }

  function apply(ctrl, config) {
    if (!ctrl || !ctrl.send) return Promise.reject(new Error("Controller is required"));
    return prepare(config).then(function (cfg) {
      ctrl.send("u3ve:applyConfig", cfg);
      if (ctrl.whenReady) ctrl.whenReady.then(function () {
        (cfg.streams || []).forEach(function (stream) { try { ctrl.connectStream(stream); } catch (e) {} });
      }).catch(function () {});
      return ctrl;
    });
  }

  function auto() {
    if (!global.document) return Promise.resolve([]);
    var nodes = Array.prototype.slice.call(global.document.querySelectorAll("[data-u3ve-config]"));
    return Promise.all(nodes.map(function (el) {
      var value = String(el.getAttribute("data-u3ve-config") || "").trim();
      var cfg = value.charAt(0) === "{" ? Promise.resolve(JSON.parse(value)) :
        global.fetch(value).then(function (r) { return r.json(); });
      return cfg.then(function (c) {
        return mount(el, c, { src: el.getAttribute("data-u3ve-stand") || undefined });
      });
    }));
  }

  U.Universal = {
    version: "32.1", prepare: prepare, mount: mount, fromUrl: fromUrl,
    apply: apply, auto: auto, datasetToModel: datasetToModel
  };

  if (global.document && global.customElements && U.Bridge) {
    var boot = function () { try { U.Bridge.defineElement(); } catch (e) {} };
    if (global.document.readyState === "loading") global.document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window !== "undefined" ? window : globalThis);
