/* Host-side SDK for embedding the U3VE stand.
   The module is intentionally independent of the stand's internal modules: a
   host loads one script, creates an iframe or a <u3ve-stand> element, and talks
   to it with typed commands. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var VERSION = "32.6";
  var doc = global.document;

  function enc(v) { return encodeURIComponent(v); }

  /* An origin is either a concrete scheme/host/port or it is not usable.
     `*`, `null` and relative strings must never become an accepted peer:
     a wildcard here turns the host SDK into a command channel for any window. */
  function normalizeOrigin(value) {
    var s = String(value == null ? "" : value).trim();
    if (!s || s === "*" || s === "null") return null;
    try {
      var u = new URL(s);
      return u.origin && u.origin !== "null" ? u.origin : null;
    } catch (e) { return null; }
  }

  function createUrl(base, opts) {
    opts = opts || {};
    var url = base || "u3ve-standalone.html";
    var parts = [];
    function add(k, v) { if (v != null && v !== "") parts.push(enc(k) + "=" + enc(v)); }
    if (opts.embed !== false) add("embed", "1");
    add("node", opts.node);
    add("model", opts.model);
    add("treeNode", opts.treeNode);
    add("context", opts.context);
    if (opts.catalog) add("catalog", "1");
    if (opts.origin) add("origin", opts.origin);
    if (opts.locale) add("locale", opts.locale);
    if (opts.theme) add("theme", opts.theme);
    if (opts.params) add("params", JSON.stringify(opts.params));
    var sep = url.indexOf("?") >= 0 ? "&" : "?";
    return url + (parts.length ? sep + parts.join("&") : "");
  }

  function Controller(frame, opts) {
    this.frame = frame;
    this.opts = opts || {};
    this.ready = false;
    this.state = null;
    this.queue = [];
    this._listeners = {};
    this._onMessage = this._onMessage.bind(this);
    /* inbound origin is enforced by _onMessage through _origin() */
    global.addEventListener("message", this._onMessage);
  }

  Controller.prototype._target = function () {
    return this.frame && (this.frame.contentWindow || this.frame);
  };
  Controller.prototype._origin = function () {
    if (this.opts.targetOrigin) return normalizeOrigin(this.opts.targetOrigin);
    var src = this.frame && (this.frame.src || (this.frame.getAttribute && this.frame.getAttribute("src")));
    if (src && global.location) {
      try { return normalizeOrigin(new URL(src, global.location.href).origin); } catch (e) { return null; }
    }
    return normalizeOrigin(global.location && global.location.origin);
  };
  Controller.prototype._emit = function (type, payload) {
    (this._listeners[type] || []).forEach(function (fn) { try { fn(payload); } catch (e) {} });
    var map = { "u3ve:ready": "onReady", "u3ve:state": "onState", "u3ve:ack": "onAck", "u3ve:error": "onError", "u3ve:ingested": "onIngested" };
    var cb = this.opts[map[type]];
    if (typeof cb === "function") { try { cb(payload); } catch (e) {} }
  };
  Controller.prototype._onMessage = function (e) {
    var target = this._target();
    if (!target || !e.source || e.source !== target) return;
    var origin = this._origin();
    if (!origin || e.origin !== origin) return;
    var d = e.data || {};
    if (!d.type || String(d.type).indexOf("u3ve:") !== 0) return;
    if (d.type === "u3ve:ready") {
      this.ready = true;
      this._emit(d.type, d.payload);
      var q = this.queue; this.queue = [];
      for (var i = 0; i < q.length; i++) this._post(q[i]);
      return;
    }
    if (d.type === "u3ve:state") this.state = d.payload;
    this._emit(d.type, d.payload);
  };
  Controller.prototype._post = function (msg) {
    var target = this._target();
    var origin = this._origin();
    if (!target || !origin) return;
    try { target.postMessage(msg, origin); } catch (e) {}
  };
  Controller.prototype.send = function (type, payload) {
    var msg = { type: type, payload: payload || {} };
    if (this.ready) this._post(msg); else this.queue.push(msg);
    return this;
  };
  Controller.prototype.on = function (type, fn) {
    (this._listeners[type] = this._listeners[type] || []).push(fn); return this;
  };
  Controller.prototype.off = function (type, fn) {
    var list = this._listeners[type] || [];
    var at = list.indexOf(fn); if (at >= 0) list.splice(at, 1); return this;
  };
  Controller.prototype.setNode = function (node) { return this.send("u3ve:setNode", { node: node }); };
  Controller.prototype.setModel = function (model) { return this.send("u3ve:setModel", { model: model }); };
  Controller.prototype.setParams = function (params) { return this.send("u3ve:setParams", { params: params }); };
  Controller.prototype.setParam = function (id, value) { return this.send("u3ve:setParam", { id: id, value: value }); };
  Controller.prototype.setMotion = function (motion) { return this.send("u3ve:setMotion", { motion: motion }); };
  Controller.prototype.setSurfaceParam = function (id) { return this.send("u3ve:setSurfaceParam", { id: id }); };
  Controller.prototype.play = function () { return this.send("u3ve:play", {}); };
  Controller.prototype.pause = function () { return this.send("u3ve:pause", {}); };
  Controller.prototype.reset = function () { return this.send("u3ve:reset", {}); };
  Controller.prototype.loadModel = function (model, node) { return this.send("u3ve:loadModel", { model: model, node: node }); };
  Controller.prototype.ingest = function (text, opts) {
    opts = opts || {};
    return this.send("u3ve:ingest", { text: text, name: opts.name, title: opts.title, create: opts.create !== false });
  };
  Controller.prototype.setContext = function (context, treeNode) { return this.send("u3ve:setContext", { context: context, treeNode: treeNode }); };
  Controller.prototype.setPresentation = function (presentation, extra) {
    var payload = { presentation: presentation };
    if (extra) Object.keys(extra).forEach(function (k) { payload[k] = extra[k]; });
    return this.send("u3ve:setPresentation", payload);
  };
  Controller.prototype.setDataStatus = function (status) { return this.send("u3ve:setDataStatus", status || {}); };
  Controller.prototype.loadDataset = function (dataset, opts) {
    opts = opts || {};
    return this.send("u3ve:loadDataset", Object.assign({ dataset: dataset }, opts));
  };
  Controller.prototype.updateDataset = function (dataset, opts) {
    opts = opts || {};
    return this.send("u3ve:updateDataset", Object.assign({ dataset: dataset }, opts));
  };
  Controller.prototype.bindDataset = function (dataset, mapping, opts) {
    opts = opts || {};
    return this.send("u3ve:bindDataset", Object.assign({ dataset: dataset, mapping: mapping }, opts));
  };
  Controller.prototype.connectStream = function (config) { return this.send("u3ve:connectStream", config || {}); };
  Controller.prototype.disconnectStream = function () { return this.send("u3ve:disconnectStream", {}); };
  Controller.prototype.setDataWindow = function (window) { return this.send("u3ve:setDataWindow", { window: window || {} }); };
  Controller.prototype.setAxisDomain = function (domain) { return this.send("u3ve:setAxisDomain", { domain: domain || {} }); };
  Controller.prototype.setModels = function (models, opts) {
    opts = opts || {};
    return this.send("u3ve:setModels", { models: models || [], mode: opts.mode, include: opts.include });
  };
  Controller.prototype.setRegistry = function (nodes, defaultNode) {
    return this.send("u3ve:setRegistry", { nodes: nodes || [], defaultNode: defaultNode });
  };
  Controller.prototype.setFeatures = function (features) { return this.send("u3ve:setFeatures", features || {}); };
  Controller.prototype.setTheme = function (theme) { return this.send("u3ve:setTheme", theme || {}); };
  Controller.prototype.setBrand = function (brand) { return this.send("u3ve:setBrand", brand || {}); };
  Controller.prototype.applyConfig = function (config) { return this.send("u3ve:applyConfig", config || {}); };
  Controller.prototype.importAtlasNode = function (packet, opts) {
    return this.send("u3ve:importAtlasNode", Object.assign({}, opts || {}, { packet: packet || {} }));
  };
  Controller.prototype.setStart = function (start) { return this.send("u3ve:setStart", start || {}); };
  Controller.prototype.setLocale = function (locale) { return this.send("u3ve:setLocale", { locale: locale }); };
  Controller.prototype.setBasis = function (basis) { return this.send("u3ve:setBasis", { basis: basis || {} }); };
  Controller.prototype.setGrid = function (grid) { return this.send("u3ve:setGrid", { grid: grid || {} }); };
  Controller.prototype.setFocus = function (on) { return this.send("u3ve:setFocus", { on: !!on }); };
  Controller.prototype.setUi = function (ui) { return this.send("u3ve:setUi", { ui: ui || {} }); };
  Controller.prototype.setAtlasNode = function (id) { return this.send("u3ve:setAtlasNode", { id: id }); };
  Controller.prototype.requestState = function () { return this.send("u3ve:requestState", {}); };
  Controller.prototype.destroy = function () {
    global.removeEventListener("message", this._onMessage);
    if (this.opts.removeOnDestroy && this.frame && this.frame.parentNode) this.frame.parentNode.removeChild(this.frame);
    this.queue = [];
  };

  function connect(target, opts) {
    opts = opts || {};
    var frame = typeof target === "string" ? doc.querySelector(target) : target;
    if (!frame) throw new Error("U3VE.Bridge.connect: target not found");
    if (opts.src && frame.tagName === "IFRAME") frame.src = opts.src;
    return new Controller(frame, opts);
  }

  function mount(element, opts) {
    opts = opts || {};
    var host = typeof element === "string" ? doc.querySelector(element) : element;
    if (!host) throw new Error("U3VE.Bridge.mount: container not found");
    var iframe = doc.createElement("iframe");
    iframe.src = createUrl(opts.src || "u3ve-standalone.html", opts);
    iframe.title = opts.title || "U3VE mathematical stand";
    iframe.style.cssText = "width:100%;height:" + (opts.height || "820px") + ";border:0;display:block";
    host.appendChild(iframe);
    return connect(iframe, opts);
  }

  function seriesToModel(opts) {
    opts = opts || {};
    if (global.U3VE && global.U3VE.ENTSOE && global.U3VE.ENTSOE.toModel && opts.series) {
      try { return global.U3VE.ENTSOE.toModel(opts.series, opts); } catch (e) {}
    }
    return {
      id: opts.id || "bridge-series",
      family: "data",
      title: opts.title || "Imported series",
      description: opts.description || "Series supplied by the host.",
      data: { series: opts.series || [] },
      provenance: opts.provenance || null
    };
  }
  function energyHollandModel(opts) { return seriesToModel(opts); }

  function defineElement() {
    if (!global.customElements || global.customElements.get("u3ve-stand")) return;
    var Stand = class extends HTMLElement {
      static get observedAttributes() { return ["src", "node", "model", "tree-node", "context", "embed", "catalog", "locale", "params"]; }
      constructor() {
        super();
        this.attachShadow({ mode: "open" });
        this._frame = null; this._ctrl = null;
      }
      _src() {
        var params = null;
        try { params = JSON.parse(this.getAttribute("params") || "null"); } catch (e) {}
        return createUrl(this.getAttribute("src") || "u3ve-standalone.html", {
          embed: this.getAttribute("embed") !== "false",
          node: this.getAttribute("node"),
          model: this.getAttribute("model"),
          treeNode: this.getAttribute("tree-node"),
          context: this.getAttribute("context"),
          catalog: this.getAttribute("catalog") === "1",
          locale: this.getAttribute("locale"),
          params: params
        });
      }
      connectedCallback() {
        if (this._frame) return;
        var iframe = doc.createElement("iframe");
        iframe.src = this._src();
        iframe.title = "U3VE mathematical stand";
        iframe.style.cssText = "width:100%;height:" + (this.getAttribute("height") || "820px") + ";border:0;display:block";
        this.shadowRoot.appendChild(iframe);
        this._frame = iframe;
        var self = this;
        function fire(type, payload) {
          self.dispatchEvent(new CustomEvent(type, { detail: payload, bubbles: true, composed: true }));
        }
        this._ctrl = connect(iframe, {
          onReady: function (p) { fire("u3ve-ready", p); },
          onState: function (p) { fire("u3ve-state", p); },
          onAck: function (p) { fire("u3ve-ack", p); },
          onError: function (p) { fire("u3ve-error", p); },
          onIngested: function (p) { fire("u3ve-ingested", p); }
        });
      }
      attributeChangedCallback(name, oldValue, value) {
        if (!this._ctrl || oldValue === value) return;
        if (name === "node") this._ctrl.setNode(value);
        else if (name === "model") this._ctrl.setModel(value);
        else if (["tree-node","context"].includes(name)) {
          this._ctrl.setContext(this.getAttribute("context") || "", this.getAttribute("tree-node") || "");
        } else if (name === "locale" && value) {
          this._ctrl.setLocale(value);
        } else if (name === "params" && value) {
          try { this._ctrl.setParams(JSON.parse(value)); } catch (e) {}
        }
      }
      ingest(text, opts) { this._ctrl && this._ctrl.ingest(text, opts); return this; }
      setNode(v) { this._ctrl && this._ctrl.setNode(v); return this; }
      setModel(v) { this._ctrl && this._ctrl.setModel(v); return this; }
      setParams(v) { this._ctrl && this._ctrl.setParams(v); return this; }
      setParam(id, v) { this._ctrl && this._ctrl.setParam(id, v); return this; }
      setMotion(v) { this._ctrl && this._ctrl.setMotion(v); return this; }
      setSurfaceParam(v) { this._ctrl && this._ctrl.setSurfaceParam(v); return this; }
      setLocale(v) { this._ctrl && this._ctrl.setLocale(v); return this; }
      setBasis(v) { this._ctrl && this._ctrl.setBasis(v); return this; }
      setGrid(v) { this._ctrl && this._ctrl.setGrid(v); return this; }
      setFocus(v) { this._ctrl && this._ctrl.setFocus(v); return this; }
      setUi(v) { this._ctrl && this._ctrl.setUi(v); return this; }
      setAtlasNode(v) { this._ctrl && this._ctrl.setAtlasNode(v); return this; }
      play() { this._ctrl && this._ctrl.play(); return this; }
      pause() { this._ctrl && this._ctrl.pause(); return this; }
      reset() { this._ctrl && this._ctrl.reset(); return this; }
      requestState() { this._ctrl && this._ctrl.requestState(); return this; }
      controller() { return this._ctrl; }
    };

    global.customElements.define("u3ve-stand", Stand);
  }

  U.Bridge = {
    version: VERSION,
    createUrl: createUrl,
    connect: connect,
    mount: mount,
    defineElement: defineElement,
    seriesToModel: seriesToModel,
    energyHollandModel: energyHollandModel,
    Controller: Controller
  };
})(typeof window !== "undefined" ? window : globalThis);
