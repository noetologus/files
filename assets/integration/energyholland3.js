/* Adapter for energyholland3.progs.pro.
   The adapter knows the host's URL vocabulary and model mapping. It contains no
   mathematics and does not reach into the stand's internals; it only builds a
   context and hands it to the bridge. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var DEFAULTS = {
    standUrl: "u3ve-standalone.html",
    origin: null,
    nodeMap: {
      energy: ["energy", "energie", "grid", "net", "balans", "balance", "stroom", "power", "generation", "opwek"],
      mobility: ["mobility", "mobiliteit", "ev", "vervoer", "transport", "trips", "congestie", "congestion"],
      heat: ["heat", "warmte", "warmtepomp", "heatpump", "boiler", "ketel", "cop"],
      lab: ["lab", "model", "math", "wiskunde", "formule", "formula", "modellen"]
    },
    modelMap: {
      energy: { storage: "sim-energy-storage", opslag: "sim-energy-storage", mix: "sim-energy-mix", generation: "sim-energy-mix", default: "sim-energy-day" },
      mobility: { ev: "sim-mobility-ev", laden: "sim-mobility-ev", default: "sim-mobility-day" },
      heat: { default: "sim-heat-day" },
      lab: { default: "explicit-wave" }
    },
    buttonSelector: "[data-u3ve-open],[data-models],[data-open]",
    contextAttr: "data-u3ve-context",
    mountSelector: null
  };

  function config() {
    var src = global.U3VE_EH3_CONFIG || {};
    var out = {};
    Object.keys(DEFAULTS).forEach(function (k) { out[k] = DEFAULTS[k]; });
    Object.keys(src).forEach(function (k) { out[k] = src[k]; });
    out.nodeMap = Object.assign({}, DEFAULTS.nodeMap, src.nodeMap || {});
    out.modelMap = Object.assign({}, DEFAULTS.modelMap, src.modelMap || {});
    return out;
  }

  function hay(context) {
    if (context == null) context = {};
    if (typeof context === "string") return context.toLowerCase();
    var parts = [context.path, context.search, context.title, context.context];
    if (context.data) parts.push(JSON.stringify(context.data));
    return parts.filter(Boolean).join(" ").toLowerCase();
  }

  function resolveNode(context) {
    var text = hay(context), map = config().nodeMap, order = ["energy", "mobility", "heat", "lab"];
    for (var i = 0; i < order.length; i++) {
      var node = order[i], words = map[node] || [];
      for (var j = 0; j < words.length; j++) {
        if (text.indexOf(String(words[j]).toLowerCase()) >= 0) return node;
      }
    }
    return "lab";
  }

  function resolveModel(node, context) {
    var text = hay(context), map = config().modelMap[node] || {};
    var keys = Object.keys(map).filter(function (k) { return k !== "default"; });
    for (var i = 0; i < keys.length; i++) {
      if (text.indexOf(keys[i].toLowerCase()) >= 0) return map[keys[i]];
    }
    return map.default || null;
  }

  function fromSiteContext(input) {
    input = input || {};
    var ctx = {
      path: input.path != null ? input.path : (global.location ? global.location.pathname : ""),
      search: input.search != null ? input.search : (global.location ? global.location.search : ""),
      title: input.title != null ? input.title : (global.document ? global.document.title : ""),
      data: input.data || null
    };
    var node = resolveNode(ctx);
    var model = resolveModel(node, ctx);
    return {
      node: node, model: model, treeNode: input.treeNode || "",
      context: input.context || (node + " · " + (model || "model")),
      params: input.params || null
    };
  }

  function bridge() {
    if (!U.Bridge) throw new Error("U3VE.Bridge is required before energyholland3.js");
    return U.Bridge;
  }

  function open(context) {
    var cfg = config();
    var ctx = context && context.node ? context : fromSiteContext(context);
    var host = cfg.mountSelector && global.document ? global.document.querySelector(cfg.mountSelector) : null;
    var overlay = null;
    if (!host) {
      overlay = global.document.createElement("div");
      overlay.className = "u3ve-eh3-overlay";
      overlay.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:rgba(2,5,8,.78);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:18px";
      var card = global.document.createElement("div");
      card.style.cssText = "width:min(1420px,98vw);height:min(920px,94vh);display:flex;flex-direction:column;border:1px solid rgba(94,242,255,.32);border-radius:7px;background:#050a0e;overflow:hidden";
      var bar = global.document.createElement("div");
      bar.style.cssText = "display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border-bottom:1px solid rgba(138,178,196,.16);font-family:monospace;font-size:10px;color:#e8f4f7";
      bar.innerHTML = "<span>U3VE · " + ctx.node + " · " + (ctx.model || "") + "</span>";
      var close = global.document.createElement("button");
      close.textContent = "Закрыть ✕";
      close.style.cssText = "border:1px solid rgba(138,178,196,.3);background:transparent;color:#8aa2b3;border-radius:3px;padding:4px 7px;cursor:pointer";
      bar.appendChild(close);
      var body = global.document.createElement("div");
      body.style.cssText = "flex:1;min-height:0";
      card.appendChild(bar); card.appendChild(body); overlay.appendChild(card);
      global.document.body.appendChild(overlay);
      host = body;
    }
    var ctrl = bridge().mount(host, {
      src: cfg.standUrl, node: ctx.node, model: ctx.model,
      treeNode: ctx.treeNode, context: ctx.context, params: ctx.params,
      embed: true, catalog: true, height: "100%", origin: cfg.origin
    });
    if (overlay) {
      var closeOverlay = function () { try { ctrl.pause(); } catch (e) {} ctrl.destroy(); overlay.remove(); };
      overlay.addEventListener("click", function (e) { if (e.target === overlay) closeOverlay(); });
      overlay.querySelector("button").addEventListener("click", closeOverlay);
      ctrl._closeOverlay = closeOverlay;
    }
    return ctrl;
  }

  function mount(element, context) {
    var cfg = config();
    var ctx = context && context.node ? context : fromSiteContext(context);
    return bridge().mount(element, {
      src: cfg.standUrl, node: ctx.node, model: ctx.model,
      treeNode: ctx.treeNode, context: ctx.context, params: ctx.params,
      embed: true, catalog: true, origin: cfg.origin
    });
  }

  U.EH3 = {
    config: config,
    resolveNode: resolveNode,
    resolveModel: resolveModel,
    fromSiteContext: fromSiteContext,
    open: open,
    mount: mount
  };
})(typeof window !== "undefined" ? window : globalThis);
