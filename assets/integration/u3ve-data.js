/* Universal data adapters for U3VE.
   Turns CSV, JSON, row arrays and series objects into the same `data` family
   ModelSpec that the stand already understands. The module is pure: it has no
   DOM dependency and can run in Node for tests. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function isNum(v, decimalComma) {
    if (v === "" || v == null) return false;
    var s = decimalComma ? String(v).replace(",", ".") : v;
    return isFinite(Number(s));
  }
  function num(v, decimalComma) {
    if (typeof v === "number") return v;
    var s = String(v == null ? "" : v).trim();
    if (!s) return NaN;
    if (decimalComma || (s.indexOf(",") >= 0 && s.indexOf(".") < 0)) s = s.replace(",", ".");
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }
  function headerIndex(header, key) {
    if (typeof key === "number") return key;
    for (var i = 0; i < header.length; i++) if (String(header[i]) === String(key)) return i;
    return -1;
  }
  function detectDelimiter(text) {
    var line = String(text || "").split(/\r?\n/)[0] || "";
    var best = ",", score = -1;
    [",", ";", "\t", "|"].forEach(function (d) {
      var n = line.split(d).length - 1;
      if (n > score) { score = n; best = d; }
    });
    return best;
  }
  function parseDelimited(text, delimiter) {
    var d = delimiter || detectDelimiter(text);
    var rows = [], row = [], cell = "", quoted = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; }
          else quoted = false;
        } else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === d) { row.push(cell); cell = ""; }
      else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else if (ch === "\r") {
        if (text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += ch;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ""; }); });
  }
  function toModel(input) {
    input = input || {};
    var x = input.x || [];
    var decimalComma = !!input.decimalComma;
    var series = (input.series || []).map(function (s, i) {
      var data = (s.data || []).map(function (v) { return isNum(v, decimalComma) ? num(v, decimalComma) : NaN; });
      return { label: s.label || ("series " + (i + 1)), data: data, color: s.color };
    }).filter(function (s) {
      return s.data.length === x.length && s.data.some(function (v) { return isFinite(v); });
    });
    if (!x.length) throw new Error("Data needs at least one x value");
    if (!series.length) throw new Error("Data needs at least one numeric series with the same length as x");
    var numericX = x.every(function (v) { return isNum(v, decimalComma); });
    var xvals = numericX ? x.map(function (v) { return num(v, decimalComma); }) : x.map(function (_, i) { return i; });
    var model = {
      id: input.id || ("data-" + Date.now().toString(36)),
      family: "data",
      title: input.title || "Imported data",
      description: input.description || "Data-driven model from the universal adapter.",
      formulaText: input.formulaText || ("Data · " + series.length + " series · " + xvals.length + " points"),
      data: {
        x: xvals, series: series,
        xLabel: input.xLabel || "x", yLabel: input.yLabel || "value"
      },
      params: {}, sources: input.sources || ["Universal data adapter"],
      provenance: input.provenance || null
    };
    if (!numericX) model.data.xLabels = x.slice();
    if (numericX) model.domain = { x: [Math.min.apply(null, xvals), Math.max.apply(null, xvals)] };
    if (input.nodes) model.nodes = input.nodes.slice();
    if (input.node) model.node = input.node;
    return model;
  }
  function fromMatrix(header, body, opts) {
    opts = opts || {};
    if (!header || !header.length) throw new Error("CSV/table needs a header row");
    if (!body || !body.length) throw new Error("CSV/table needs at least one data row");
    var xIndex = headerIndex(header, opts.x == null ? 0 : opts.x);
    if (xIndex < 0) xIndex = 0;
    var cols = opts.series && opts.series.length ? opts.series.map(function (k) { return headerIndex(header, k); }) :
      header.map(function (_, i) { return i; }).filter(function (i) { return i !== xIndex; });
    cols = cols.filter(function (i) { return i >= 0; });
    var decimalComma = opts.decimalComma != null ? !!opts.decimalComma : (opts.delimiter === ";");
    var x = body.map(function (r) { return r[xIndex]; });
    var series = cols.map(function (ci) {
      return {
        label: opts.labels && opts.labels[header[ci]] ? opts.labels[header[ci]] : header[ci],
        data: body.map(function (r) { return r[ci]; })
      };
    });
    return toModel({
      id: opts.id, title: opts.title, description: opts.description,
      x: x, series: series, xLabel: opts.xLabel || header[xIndex],
      yLabel: opts.yLabel || "value", decimalComma: decimalComma,
      sources: opts.sources, provenance: opts.provenance, nodes: opts.nodes, node: opts.node
    });
  }
  function fromCSV(text, opts) {
    opts = opts || {};
    var delimiter = opts.delimiter || detectDelimiter(text);
    var rows = parseDelimited(String(text || ""), delimiter);
    if (rows.length < 2) throw new Error("CSV needs a header and at least one data row");
    var header = rows[0].map(function (h) { return String(h).trim(); });
    var next = {};
    Object.keys(opts).forEach(function (k) { next[k] = opts[k]; });
    next.delimiter = delimiter;
    return fromMatrix(header, rows.slice(1), next);
  }
  function fromRows(rows, opts) {
    opts = opts || {};
    if (!Array.isArray(rows) || !rows.length) throw new Error("Rows must be a non-empty array");
    if (Array.isArray(rows[0])) {
      var header = opts.header && Array.isArray(opts.header) ? opts.header :
        (opts.header === true ? rows[0] : rows[0].map(function (_, i) { return "c" + i; }));
      var body = opts.header === true ? rows.slice(1) : rows;
      return fromMatrix(header, body, opts);
    }
    var keys = opts.columns || Object.keys(rows[0]);
    var body2 = rows.map(function (r) { return keys.map(function (k) { return r[k]; }); });
    return fromMatrix(keys, body2, opts);
  }
  function fromSeries(input, opts) {
    opts = opts || {};
    if (Array.isArray(input)) {
      if (!input.length) throw new Error("Series array is empty");
      if (typeof input[0] === "object" && !Array.isArray(input[0])) return fromRows(input, opts);
      return toModel({
        id: opts.id, title: opts.title, x: input.map(function (_, i) { return i; }),
        series: [{ label: opts.label || "value", data: input }],
        xLabel: opts.xLabel || "index", yLabel: opts.yLabel || "value"
      });
    }
    input = input || {};
    var x = input.x || input.labels || input.index || [];
    var raw = input.series || input.ys || input.values || [];
    var series;
    if (Array.isArray(raw)) {
      series = raw.map(function (s, i) {
        if (Array.isArray(s)) return { label: (opts.labels && opts.labels[i]) || ("series " + (i + 1)), data: s };
        if (s && Array.isArray(s.data)) return { label: s.label || ("series " + (i + 1)), data: s.data, color: s.color };
        return { label: opts.label || "value", data: raw };
      });
      if (raw.length && !Array.isArray(raw[0]) && !(raw[0] && Array.isArray(raw[0].data))) {
        series = [{ label: opts.label || input.label || "value", data: raw }];
      }
    } else {
      series = Object.keys(raw).map(function (k) { return { label: k, data: raw[k] }; });
    }
    if (!x.length) x = (series[0] ? series[0].data : []).map(function (_, i) { return i; });
    return toModel({
      id: opts.id, title: opts.title, description: opts.description,
      x: x, series: series, xLabel: opts.xLabel || input.xLabel,
      yLabel: opts.yLabel || input.yLabel, nodes: opts.nodes, node: opts.node
    });
  }
  function fromJSON(input, opts) {
    opts = opts || {};
    var data = typeof input === "string" ? JSON.parse(input) : input;
    if (opts.path) {
      String(opts.path).split(".").forEach(function (k) { data = data == null ? data : data[k]; });
    }
    if (Array.isArray(data)) return fromRows(data, opts);
    if (!data || typeof data !== "object") throw new Error("JSON must contain an array or an object");
    if (Array.isArray(data.rows)) return fromRows(data.rows, Object.assign({}, opts, { columns: data.columns || opts.columns }));
    if (Array.isArray(data.data)) return fromRows(data.data, opts);
    if (data.x && (data.series || data.ys || data.values)) return fromSeries(data, opts);
    if (data.values) return fromSeries(data, opts);
    throw new Error("Unsupported JSON shape: expected rows[], data[], x+series, or values");
  }
  function fromURL(url, opts) {
    opts = opts || {};
    if (typeof global.fetch !== "function") return Promise.reject(new Error("fetch is not available"));
    return global.fetch(url, opts.fetch || {}).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status + " for " + url);
      var type = (r.headers && r.headers.get && r.headers.get("content-type")) || "";
      return r.text().then(function (text) {
        var json = opts.type === "json" || /json/i.test(type) || /\.json(\?|$)/i.test(url);
        return json ? fromJSON(text, opts) : fromCSV(text, opts);
      });
    });
  }
  function normalizeModel(model) {
    if (!model || typeof model !== "object") throw new Error("ModelSpec must be an object");
    var m = {};
    Object.keys(model).forEach(function (k) { m[k] = model[k]; });
    if (!m.id) throw new Error("ModelSpec needs an id");
    m.id = String(m.id);
    m.family = m.family || (m.data ? "data" : (m.sim ? "sim" : "explicit"));
    m.title = m.title || m.id;
    m.version = m.version || "1.0";
    m.params = m.params || {};
    m.sources = m.sources || [];
    if (m.node && !m.nodes) m.nodes = [m.node];
    if (m.nodes && !Array.isArray(m.nodes)) m.nodes = [m.nodes];
    if (m.family === "data") {
      if (!m.data) throw new Error("Data model needs data");
      if (!Array.isArray(m.data.x)) throw new Error("Data model needs data.x[]");
      if (!Array.isArray(m.data.series)) throw new Error("Data model needs data.series[]");
      m.data.series = m.data.series.map(function (s, i) {
        if (Array.isArray(s)) return { label: "series " + (i + 1), data: s };
        return { label: (s && s.label) || ("series " + (i + 1)), data: (s && s.data) || [] };
      });
      if (!m.domain) {
        var nx = m.data.x.filter(function (v) { return isFinite(Number(v)); });
        if (nx.length) m.domain = { x: [Math.min.apply(null, nx.map(Number)), Math.max.apply(null, nx.map(Number))] };
      }
    }
    return m;
  }
  function validateModel(model) {
    var errors = [];
    try {
      var m = normalizeModel(model);
      if (m.family === "data") {
        var n = m.data.x.length;
        if (n < 2) errors.push("data.x needs at least 2 points");
        m.data.series.forEach(function (s, i) {
          if (s.data.length !== n) errors.push("series " + i + " has " + s.data.length + " points, expected " + n);
        });
      }
    } catch (e) { errors.push(e.message); }
    return { ok: errors.length === 0, errors: errors };
  }

  var BASE = {
    parseDelimited: parseDelimited,
    fromCSV: fromCSV,
    fromRows: fromRows,
    fromSeries: fromSeries,
    fromJSON: fromJSON,
    fromURL: fromURL,
    toModel: toModel,
    normalizeModel: normalizeModel,
    validateModel: validateModel
  };

  /* When assets/data/core.js is loaded (stand, Atlas, embed bundle), use the
     richer parser and keep the old ModelSpec API as a compatibility facade. */
  var Core = U.DataCore;
  if (Core) {
    function modelFrom(ds, opts) {
      var model = Core.toModel(ds, opts || {});
      if (opts && opts.node) model.nodes = [opts.node];
      if (opts && opts.nodes) model.nodes = opts.nodes.slice();
      return model;
    }
    function datasetFromAny(input, opts) { return Core.fromAny(input, opts || {}); }
    U.Data = Object.assign({}, BASE, {
      version: "13.0",
      schema: Core.SCHEMA,
      detect: Core.detectFormat,
      datasetFromCSV: function (text, opts) { return Core.fromCSV(text, opts || {}); },
      datasetFromRows: function (rows, opts) { return Core.fromRows(rows, opts || {}); },
      datasetFromSeries: function (series, opts) { return Core.fromSeries(series, opts || {}); },
      datasetFromJSON: function (json, opts) { return Core.fromJSON(json, opts || {}); },
      datasetFromURL: function (url, opts) { return Core.fromURL(url, opts || {}); },
      datasetFromAny: datasetFromAny,
      fromAny: function (input, opts) { return modelFrom(datasetFromAny(input, opts), opts); },
      fromCSV: function (text, opts) { return modelFrom(Core.fromCSV(text, opts || {}), opts); },
      fromRows: function (rows, opts) { return modelFrom(Core.fromRows(rows, opts || {}), opts); },
      fromSeries: function (series, opts) { return modelFrom(Core.fromSeries(series, opts || {}), opts); },
      fromJSON: function (json, opts) { return modelFrom(Core.fromJSON(json, opts || {}), opts); },
      fromURL: function (url, opts) {
        opts = opts || {};
        if (typeof global.fetch !== "function") return Promise.reject(new Error("fetch is not available"));
        return global.fetch(url, opts.fetch || {}).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status + " for " + url);
          var type = (r.headers && r.headers.get && r.headers.get("content-type")) || "";
          return r.text().then(function (text) {
            var format = opts.format;
            if (!format && /json/i.test(type)) format = /ndjson|jsonl/i.test(type) ? "ndjson" : "json";
            var ds = Core.fromAny(text, Object.assign({}, opts, { format: format }));
            ds.source = Object.assign({}, ds.source, { kind: "url", url: url, mode: opts.mode || "snapshot" });
            ds.provenance = Object.assign({}, ds.provenance, { url: url, fetchedAt: new Date().toISOString() });
            return modelFrom(ds, opts);
          });
        });
      },
      toModel: function (input, opts) {
        if (input && input.schema === Core.SCHEMA) return modelFrom(Core.normalizeDataset(input, opts || {}), opts);
        return BASE.toModel(input, opts);
      },
      datasetToModel: function (ds, opts) { return modelFrom(Core.normalizeDataset(ds, opts || {}), opts); },
      quality: function (ds) { return Core.quality(ds && ds.schema === Core.SCHEMA ? ds : (ds && ds.dataset) || ds); },
      domain: function (ds, opts) { return Core.datasetDomain(ds && ds.schema === Core.SCHEMA ? ds : ds.dataset, opts || {}); },
      nice: Core.nice,
      window: Core.windowDataset,
      append: Core.appendPoints,
      decimate: Core.decimate,
      toCSV: Core.toCSV,
      toDataPackage: function (input, opts) {
        var ds = input && input.schema === Core.SCHEMA ? input : (input && input.dataset);
        if (!ds) throw new Error("toDataPackage needs a canonical dataset or a model with .dataset");
        return Core.toDataPackage(ds, opts || {});
      },
      describe: function (ds) { return Core.describe(ds && ds.schema === Core.SCHEMA ? ds : ds.dataset); }
    });
  }

  U.Data = U.Data || BASE;
})(typeof window !== "undefined" ? window : globalThis);
