/* U3VE live data streams.
   A transport-neutral stream object for SSE, WebSocket, polling and host
   adapters (MQTT/OPC UA/SensorThings bridges). It owns reconnection, a bounded
   ring buffer, staleness detection and a canonical Dataset snapshot. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function now() { return Date.now(); }
  function slug(s) { return String(s || "stream").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "stream"; }
  function num(v) { var n = Number(v); return isFinite(n) ? n : NaN; }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }

  function RingBuffer(max) {
    this.max = Math.max(1, max || 5000);
    this.items = [];
  }
  RingBuffer.prototype.push = function (item) {
    this.items.push(item);
    if (this.items.length > this.max) this.items.splice(0, this.items.length - this.max);
    return this;
  };
  RingBuffer.prototype.toArray = function () { return this.items.slice(); };
  RingBuffer.prototype.clear = function () { this.items = []; };

  function eventToPoints(payload, opts) {
    opts = opts || {};
    if (payload == null) return [];
    if (typeof payload === "string") {
      try { payload = JSON.parse(payload); } catch (e) { var n = num(payload); return isFinite(n) ? [{ t: now(), v: n }] : []; }
    }
    if (Array.isArray(payload)) {
      var out = [];
      payload.forEach(function (p) { out = out.concat(eventToPoints(p, opts)); });
      return out;
    }
    if (payload.schema && payload.series) {
      var pts = [];
      payload.series.forEach(function (s) {
        (s.points || []).forEach(function (p) { pts.push({ t: p.x != null ? p.x : p.t, v: p.v, series: s.id || s.label, unit: s.unit }); });
      });
      return pts;
    }
    var t = payload.t != null ? payload.t : (payload.timestamp != null ? payload.timestamp : (payload.time != null ? payload.time : (payload.ts != null ? payload.ts : now())));
    var x = isFinite(num(t)) ? num(t) : (U.Ontology ? U.Ontology.parseTime(t) : Date.parse(t));
    if (payload.values && typeof payload.values === "object") {
      return Object.keys(payload.values).map(function (k) { return { t: t, x: x, v: num(payload.values[k]), series: k, unit: payload.units && payload.units[k] }; });
    }
    if (payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)) {
      return Object.keys(payload.data).map(function (k) { return { t: t, x: x, v: num(payload.data[k]), series: k }; });
    }
    if (payload.value != null || payload.v != null) {
      return [{ t: t, x: x, v: num(payload.value != null ? payload.value : payload.v), series: payload.series || payload.metric || opts.series, unit: payload.unit || opts.unit, q: payload.q }];
    }
    if (payload.data && Array.isArray(payload.data)) return eventToPoints(payload.data, opts);
    return [];
  }

  function Stream(opts) {
    opts = opts || {};
    this.opts = opts;
    this.id = opts.id || ("stream-" + now().toString(36));
    this.transport = opts.transport || "sse";
    this.url = opts.url || "";
    this.window = opts.window || { points: opts.maxPoints || 5000 };
    this.staleAfter = opts.staleAfter || Math.max(10000, (opts.interval || 5000) * 3);
    this.dataset = opts.dataset ? clone(opts.dataset) : null;
    this.buffer = new RingBuffer(this.window.points || 5000);
    this.state = "idle";
    this.lastAt = null;
    this.lastError = null;
    this.count = 0;
    this.reconnects = 0;
    this._listeners = {};
    this._source = null;
    this._timer = null;
    this._staleTimer = null;
    this._retry = 0;
    this._closed = false;
    this._dirty = false;
    this._flushTimer = null;
  }

  Stream.prototype.on = function (type, fn) {
    (this._listeners[type] = this._listeners[type] || []).push(fn);
    return this;
  };
  Stream.prototype.off = function (type, fn) {
    var list = this._listeners[type] || [], at = list.indexOf(fn);
    if (at >= 0) list.splice(at, 1);
    return this;
  };
  Stream.prototype.emit = function (type, payload) {
    (this._listeners[type] || []).forEach(function (fn) { try { fn(payload); } catch (e) {} });
    return this;
  };
  Stream.prototype.status = function () {
    return {
      id: this.id, transport: this.transport, state: this.state, url: this.url,
      lastAt: this.lastAt, count: this.count, reconnects: this.reconnects,
      error: this.lastError, window: this.window, staleAfter: this.staleAfter,
      points: this.dataset ? (this.dataset.quality ? this.dataset.quality.points : 0) : 0
    };
  };
  Stream.prototype._setState = function (state, error) {
    this.state = state;
    if (error !== undefined) this.lastError = error ? String(error.message || error) : null;
    if (this.dataset) this.dataset.stream = this.status();
    this.emit("status", this.status());
  };

  Stream.prototype._touch = function () {
    this.lastAt = now();
    var self = this;
    clearTimeout(this._staleTimer);
    this._staleTimer = setTimeout(function () {
      if (!self._closed && self.state === "live") self._setState("stale");
    }, this.staleAfter);
  };

  Stream.prototype._ensureDataset = function (unit, series) {
    if (this.dataset) return this.dataset;
    this.dataset = U.Ontology.dataset({
      id: "stream-" + slug(this.id),
      title: this.opts.title || "Live stream",
      description: this.opts.description || "Live observations from " + this.transport,
      source: { kind: "stream", provider: this.opts.provider || this.transport.toUpperCase(), mode: "live", url: this.url },
      temporal: { field: "timestamp", kind: "time", start: null, end: null, timezone: "UTC", resolution: null },
      series: [{ id: series || "value", label: series || "value", unit: unit || "", points: [], data: [] }],
      provenance: { provider: this.opts.provider || this.transport.toUpperCase(), mode: "live", url: this.url, fetchedAt: new Date().toISOString() }
    });
    return this.dataset;
  };

  Stream.prototype.ingest = function (payload) {
    var pts = eventToPoints(payload, this.opts);
    if (!pts.length) return this;
    pts.forEach(function (p) { if (p.x == null) p.x = p.t; });
    var unit = pts[0] && pts[0].unit || this.opts.unit || "";
    var series = pts[0] && pts[0].series || this.opts.series || "value";
    var ds = this._ensureDataset(unit, series);
    pts.forEach(function (p) { this.buffer.push(p); }, this);
    if (U.DataCore) U.DataCore.appendPoints(ds, pts);
    this.count += pts.length;
    this._touch();
    this._setState("live");
    this._scheduleFlush();
    return this;
  };

  Stream.prototype._scheduleFlush = function () {
    if (this._flushTimer) return;
    var self = this;
    this._flushTimer = setTimeout(function () {
      self._flushTimer = null;
      if (self.dataset) {
        if (U.DataCore && self.window) self.dataset = U.DataCore.windowDataset(self.dataset, self.window);
        self.emit("data", self.dataset);
      }
    }, this.opts.flushMs || 120);
  };

  Stream.prototype.snapshot = function () {
    return this.dataset ? clone(this.dataset) : null;
  };

  Stream.prototype.start = function () {
    if (this._closed) return this;
    var self = this;
    this._setState("connecting");
    if (this.transport === "sse") {
      if (typeof global.EventSource !== "function") return this._setState("error", new Error("EventSource is not available"));
      var es = new global.EventSource(this.url);
      this._source = es;
      es.onopen = function () { self._retry = 0; self._setState("live"); };
      es.onmessage = function (e) { try { self.ingest(e.data); } catch (err) { self._setState("error", err); } };
      es.onerror = function () {
        if (self._closed) return;
        self._setState("reconnecting", "SSE connection lost");
        self.reconnects++;
      };
    } else if (this.transport === "websocket" || this.transport === "ws") {
      this._openWS();
    } else if (this.transport === "polling" || this.transport === "poll") {
      this._poll();
      this._timer = setInterval(function () { self._poll(); }, this.opts.interval || 5000);
    } else if (this.transport === "custom" && typeof this.opts.connect === "function") {
      try { this.opts.connect(this); } catch (e) { this._setState("error", e); }
    } else if (this.transport === "mqtt") {
      this._openMQTT();
    } else {
      this._setState("error", new Error("Unsupported stream transport: " + this.transport));
    }
    return this;
  };

  Stream.prototype._openWS = function () {
    if (typeof global.WebSocket !== "function") return this._setState("error", new Error("WebSocket is not available"));
    var self = this;
    var ws;
    try { ws = new global.WebSocket(this.url, this.opts.protocols || undefined); }
    catch (e) { return this._setState("error", e); }
    this._source = ws;
    ws.onopen = function () {
      self._retry = 0; self._setState("live");
      if (self.opts.subscribe) { try { ws.send(JSON.stringify(self.opts.subscribe)); } catch (e) {} }
    };
    ws.onmessage = function (e) { try { self.ingest(e.data); } catch (err) { self._setState("error", err); } };
    ws.onclose = function () {
      if (self._closed) return;
      self.reconnects++;
      self._setState("reconnecting", "WebSocket closed");
      self._retry++;
      var delay = Math.min(30000, 500 * Math.pow(2, Math.min(6, self._retry)));
      self._timer = setTimeout(function () { self._openWS(); }, delay);
    };
    ws.onerror = function () { self._setState("error", "WebSocket error"); };
  };

  Stream.prototype._poll = function () {
    var self = this;
    if (typeof global.fetch !== "function") return this._setState("error", new Error("fetch is not available"));
    global.fetch(this.url, this.opts.fetch || {}).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      var type = (r.headers && r.headers.get && r.headers.get("content-type")) || "";
      return r.text().then(function (text) {
        if (/json/i.test(type) || /^\s*[\[{]/.test(text)) {
          var data = JSON.parse(text);
          if (data && data.schema === (U.Ontology && U.Ontology.SCHEMA)) {
            self.dataset = data; self._touch(); self._setState("live"); self._scheduleFlush();
          } else self.ingest(data);
        } else if (U.DataCore) {
          var ds = U.DataCore.fromAny(text, { format: self.opts.format });
          self.dataset = ds; self._touch(); self._setState("live"); self._scheduleFlush();
        }
      });
    }).catch(function (e) {
      self.reconnects++;
      self._setState("error", e);
    });
  };

  Stream.prototype._openMQTT = function () {
    var adapter = this.opts.adapter || (global.U3VE_CONFIG && global.U3VE_CONFIG.mqttAdapter) || (U.Adapters && U.Adapters.mqtt);
    if (!adapter || typeof adapter.connect !== "function") {
      return this._setState("error", new Error("MQTT needs a host adapter (U3VE_CONFIG.mqttAdapter) that exposes connect()"));
    }
    var self = this;
    try {
      this._source = adapter.connect({
        url: this.url, topic: this.opts.topic, options: this.opts.options || {},
        onMessage: function (topic, payload) { self.ingest(payload); },
        onStatus: function (s) { self._setState(s.state || s, s.error); }
      });
      this._setState("live");
    } catch (e) { this._setState("error", e); }
  };

  Stream.prototype.pause = function () {
    if (this.state === "paused") return this;
    this._pausedFrom = this.state;
    this._setState("paused");
    return this;
  };
  Stream.prototype.resume = function () {
    if (this.state !== "paused") return this;
    this._setState(this._pausedFrom || "live");
    return this;
  };
  Stream.prototype.stop = function () {
    this._closed = true;
    clearInterval(this._timer);
    clearTimeout(this._timer);
    clearTimeout(this._staleTimer);
    clearTimeout(this._flushTimer);
    if (this._source) {
      try { if (typeof this._source.close === "function") this._source.close(); } catch (e) {}
      try { if (typeof this._source.disconnect === "function") this._source.disconnect(); } catch (e) {}
    }
    this._setState("closed");
    return this;
  };

  function open(opts) {
    return new Stream(opts).start();
  }
  function fromConfig(cfg) {
    cfg = cfg || {};
    if (cfg.dataset) return new Stream(cfg).start();
    return open(cfg);
  }

  U.Streams = {
    version: "13.0",
    Stream: Stream,
    RingBuffer: RingBuffer,
    open: open,
    create: function (opts) { return new Stream(opts); },
    fromConfig: fromConfig,
    eventToPoints: eventToPoints
  };
})(typeof window !== "undefined" ? window : globalThis);
