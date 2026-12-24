/* U3VE data core.
   Format sniffing, canonical dataset construction, quality checks and the
   dataset -> ModelSpec bridge. Pure JS: no DOM, no network unless fromURL is
   called. Designed to be shared by the stand, Atlas and the host SDK. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  /* Resolved at use time, not at load time: a page that loads this module before
     assets/ontology.js would otherwise capture undefined and fail on the first
     O().SCHEMA. */
  function O() { return U.Ontology || {}; }

  var TIME_HEADER = /^(t|time|timestamp|datetime|date|utc|ts|period|interval|valid_from|validfrom|valid_to|validto|start|starts|end|ends|observed_at|observedat|resulttime|result_time)$/i;
  var SERIES_HEADER = /^(series|series_id|seriesid|metric|metric_id|variable|variable_id|channel|tag|signal|name|key)$/i;
  var VALUE_HEADER = /^(value|val|reading|measurement|result|y|amount|quantity)$/i;

  function cleanNumber(v, decimalComma) {
    var s = String(v == null ? "" : v).trim();
    if (!s || /^(na|n\/a|null|nan|none|-|—)$/i.test(s)) return null;
    var negative = /^\(.*\)$/.test(s);
    if (negative) s = s.slice(1, -1).trim();
    s = s.replace(/\u00a0/g, " ").replace(/[\s']/g, "");
    s = s.replace(/^[€$£¥]/, "").replace(/(?:EUR|USD|GBP|JPY|CHF|SEK|NOK|DKK|PLN|CZK)$/i, "");
    if (/%$/.test(s)) s = s.slice(0, -1);
    var comma = s.indexOf(",") >= 0, dot = s.indexOf(".") >= 0;
    if (comma && dot) {
      if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
      else s = s.replace(/,/g, "");
    } else if (comma) {
      var commaCount = (s.match(/,/g) || []).length;
      if (decimalComma && commaCount === 1 && /^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
      else if (/^\d{1,3}(?:,\d{3})+$/.test(s)) s = s.replace(/,/g, "");
      else s = s.replace(",", ".");
    } else if (dot && decimalComma && /^\d{1,3}(?:\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, "");
    }
    var n = Number(s);
    if (!isFinite(n)) return null;
    return negative ? -n : n;
  }
  function isNum(v, decimalComma) {
    if (v === "" || v == null) return false;
    if (typeof v === "number") return isFinite(v);
    return cleanNumber(v, decimalComma) != null;
  }
  function num(v, decimalComma) {
    if (typeof v === "number") return isFinite(v) ? v : NaN;
    var n = cleanNumber(v, decimalComma);
    return n == null ? NaN : n;
  }
  function detectDelimiter(text) {
    var lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).slice(0, 5);
    var best = ",", score = -1;
    [",", ";", "\t", "|"].forEach(function (d) {
      var counts = lines.map(function (line) { return line.split(d).length - 1; });
      var avg = counts.reduce(function (a, b) { return a + b; }, 0) / Math.max(1, counts.length);
      var variance = counts.reduce(function (a, b) { return a + Math.pow(b - avg, 2); }, 0) / Math.max(1, counts.length);
      var s = avg - variance * 0.15;
      if (s > score) { score = s; best = d; }
    });
    return best;
  }
  function parseDelimited(text, delimiter) {
    var d = delimiter || detectDelimiter(text);
    text = String(text == null ? "" : text).replace(/^\uFEFF/, "");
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
  function headerIndex(header, key) {
    if (typeof key === "number") return key;
    for (var i = 0; i < header.length; i++) if (String(header[i]) === String(key)) return i;
    return -1;
  }
  function normalizeHeader(h, i) {
    var s = String(h == null ? "" : h).trim().replace(/\s+/g, " ");
    return s || ("column_" + (i + 1));
  }
  function detectFormat(text, opts) {
    opts = opts || {};
    if (opts.format) return opts.format;
    var s = String(text == null ? "" : text).trim();
    if (!s) return "empty";
    if (/^[\[{]/.test(s)) {
      var lines = s.split(/\r?\n/).filter(function (l) { return l.trim(); });
      if (lines.length > 1 && /^[\[{]/.test(lines[0].trim()) && lines.every(function (l) { return /^[\[{]/.test(l.trim()); })) return "ndjson";
      return "json";
    }
    if (/^</.test(s)) {
      if (/<TimeSeries[\s>]/.test(s)) return "entsoe";
      return "xml";
    }
    if (/^(?:timestamp|time|date|datetime)\s*[,;\t|]/i.test(s)) return "csv";
    if (s.indexOf(",") >= 0 || s.indexOf(";") >= 0 || s.indexOf("\t") >= 0 || s.indexOf("|") >= 0) return "csv";
    return "text";
  }

  function inferColumn(name, values, opts) {
    opts = opts || {};
    var time = O().isTimeName(name);
    var unit = O().unitFromHeader(name);
    var numeric = 0, timeN = 0, nonEmpty = 0;
    values.forEach(function (v) {
      if (v == null || String(v).trim() === "") return;
      nonEmpty++;
      if (isNum(v, opts.decimalComma)) numeric++;
      if (time && isFinite(O().parseTime(v))) timeN++;
    });
    var ratio = numeric / Math.max(1, nonEmpty);
    var kind = time && timeN / Math.max(1, nonEmpty) >= 0.6 ? "time" :
      (numeric / Math.max(1, nonEmpty) >= 0.6 ? "number" : "string");
    return {
      name: name,
      label: O().baseName(name) || name,
      type: kind,
      role: kind === "time" ? "time" : (kind === "number" ? "measure" : "dimension"),
      unit: unit,
      quantityKind: O().quantityKind(unit),
      nullable: nonEmpty < values.length,
      samples: values.filter(function (v) { return v != null && String(v).trim() !== ""; }).slice(0, 4)
    };
  }

  function point(x, v) { return { x: x, v: v }; }

  function datasetFromMatrix(header, body, opts) {
    opts = opts || {};
    if (!header || !header.length) throw new Error("Table needs a header row");
    if (!body || !body.length) throw new Error("Table needs at least one data row");
    var H = header.map(normalizeHeader);
    var decimalComma = opts.decimalComma != null ? !!opts.decimalComma : (opts.delimiter === ";");
    var xIndex = headerIndex(H, opts.x == null ? "" : opts.x);
    if (xIndex < 0) {
      for (var ti = 0; ti < H.length; ti++) if (TIME_HEADER.test(H[ti])) { xIndex = ti; break; }
    }
    if (xIndex < 0) xIndex = 0;
    var seriesIndex = headerIndex(H, opts.series);
    if (seriesIndex < 0) for (var si = 0; si < H.length; si++) if (SERIES_HEADER.test(H[si])) { seriesIndex = si; break; }
    var valueIndex = headerIndex(H, opts.value);
    if (valueIndex < 0) for (var vi = 0; vi < H.length; vi++) if (VALUE_HEADER.test(H[vi])) { valueIndex = vi; break; }
    var long = opts.long === true || (seriesIndex >= 0 && valueIndex >= 0 && seriesIndex !== xIndex && valueIndex !== xIndex);
    var fields = H.map(function (name, i) {
      return inferColumn(name, body.map(function (r) { return r[i]; }), { decimalComma: decimalComma });
    });
    var xRaw = body.map(function (r) { return r[xIndex]; });
    var numericX = xRaw.every(function (v) { return isNum(v, decimalComma); });
    var parsedTime = xRaw.filter(function (v) { return isFinite(O().parseTime(v)); }).length;
    var timeKind = (fields[xIndex] && fields[xIndex].type === "time") || opts.time === true ||
      (opts.x != null && parsedTime >= Math.max(2, Math.ceil(xRaw.length * 0.6)));
    var timestamps = timeKind ? xRaw.map(function (v) { return O().parseTime(v); }) : null;
    var xVals;
    if (timeKind) xVals = timestamps;
    else xVals = numericX ? xRaw.map(function (v) { return num(v, decimalComma); }) : xRaw.map(function (_, i) { return i; });
    var labels = !timeKind && !numericX ? xRaw.map(String) : null;
    var series = [];
    if (long) {
      var bySeries = {}, order = [];
      body.forEach(function (r, ri) {
        var name = String(r[seriesIndex] == null ? "" : r[seriesIndex]).trim() || "value";
        if (!bySeries[name]) { bySeries[name] = []; order.push(name); }
        bySeries[name].push({ x: xVals[ri], v: num(r[valueIndex], decimalComma) });
      });
      order.forEach(function (name) {
        var points = bySeries[name].filter(function (p) { return isFinite(p.x); });
        if (!points.length) return;
        var unit = fields[valueIndex] && fields[valueIndex].unit || O().unitFromHeader(name);
        series.push({ id: slug(name), label: name, unit: unit, quantityKind: O().quantityKind(unit), points: points, data: points.map(function (p) { return p.v; }) });
      });
    } else {
      H.forEach(function (name, i) {
        if (i === xIndex || i === seriesIndex || i === valueIndex && long) return;
        var f = fields[i];
        if (f.type !== "number") return;
        var pts = body.map(function (r, ri) { return point(xVals[ri], num(r[i], decimalComma)); }).filter(function (p) { return isFinite(p.x); });
        if (!pts.length || !pts.some(function (p) { return isFinite(p.v); })) return;
        series.push({ id: slug(name), label: f.label, unit: f.unit, quantityKind: f.quantityKind, points: pts, data: pts.map(function (p) { return p.v; }), field: name });
      });
    }
    if (!series.length) throw new Error("No numeric measure columns found");
    var start = null, end = null;
    if (timeKind) {
      var ts = timestamps.filter(isFinite);
      if (ts.length) { start = Math.min.apply(null, ts); end = Math.max.apply(null, ts); }
    }
    var ds = O().dataset({
      id: opts.id || ("data-" + Date.now().toString(36)),
      title: opts.title || "Imported data",
      description: opts.description || "Data imported into U3VE.",
      source: opts.source || { kind: opts.kind || "upload", provider: opts.provider || "Local file", mode: opts.mode || "snapshot" },
      temporal: {
        field: H[xIndex], kind: timeKind ? "time" : (labels ? "index" : "number"),
        start: start, end: end, timezone: "UTC",
        resolution: timeKind ? medianStep(timestamps) : null,
        labels: labels
      },
      fields: fields,
      series: series,
      provenance: opts.provenance || null,
      annotations: opts.annotations || {}
    });
    ds.quality = quality(ds);
    return ds;
  }

  function slug(s) {
    return String(s || "series").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "series";
  }
  function medianStep(values) {
    var t = (values || []).filter(isFinite).sort(function (a, b) { return a - b; });
    var d = [];
    for (var i = 1; i < t.length; i++) if (t[i] > t[i - 1]) d.push(t[i] - t[i - 1]);
    if (!d.length) return null;
    d.sort(function (a, b) { return a - b; });
    return d[Math.floor((d.length - 1) / 2)];
  }

  function fromCSV(text, opts) {
    opts = opts || {};
    var delimiter = opts.delimiter || detectDelimiter(text);
    var rows = parseDelimited(text, delimiter);
    if (rows.length < 2) throw new Error("CSV needs a header and at least one data row");
    var next = {};
    Object.keys(opts).forEach(function (k) { next[k] = opts[k]; });
    next.delimiter = delimiter;
    return datasetFromMatrix(rows[0], rows.slice(1), next);
  }

  function fromRows(rows, opts) {
    opts = opts || {};
    if (!Array.isArray(rows) || !rows.length) throw new Error("Rows must be a non-empty array");
    if (Array.isArray(rows[0])) {
      var header = opts.header && Array.isArray(opts.header) ? opts.header :
        (opts.header === true ? rows[0] : rows[0].map(function (_, i) { return "c" + i; }));
      var body = opts.header === true ? rows.slice(1) : rows;
      return datasetFromMatrix(header, body, opts);
    }
    var keys = opts.columns || Object.keys(rows[0]);
    return datasetFromMatrix(keys, rows.map(function (r) { return keys.map(function (k) { return r[k]; }); }), opts);
  }

  function fromSeriesObject(input, opts) {
    opts = opts || {};
    input = input || {};
    var x = input.x || input.t || input.timestamps || input.labels || input.index || [];
    var raw = input.series || input.ys || input.values || [];
    var series = [];
    var time = !!opts.time || O().isTimeName(input.xLabel || input.timeField || "") || (x.length && x.every(function (v) { return isFinite(O().parseTime(v)) && typeof v === "string"; }));
    var numericX = x.length && x.every(function (v) { return isNum(v); });
    var xs = time ? x.map(function (v) { return O().parseTime(v); }) : (numericX ? x.map(function (v) { return num(v); }) : x.map(function (_, i) { return i; }));
    if (!xs.length && Array.isArray(raw)) {
      var probe = raw.length && Array.isArray(raw[0]) ? raw[0] : (raw.length && raw[0] && Array.isArray(raw[0].data) ? raw[0].data : raw);
      xs = probe.map(function (_, i) { return i; });
    }
    function add(label, data, unit, id, color) {
      var pts = data.map(function (v, i) { return point(xs[i], num(v)); }).filter(function (p) { return isFinite(p.x); });
      if (!pts.some(function (p) { return isFinite(p.v); })) return;
      series.push({ id: id || slug(label), label: label, unit: O().normalizeUnit(unit || ""), quantityKind: O().quantityKind(unit), points: pts, data: pts.map(function (p) { return p.v; }), color: color || null });
    }
    if (Array.isArray(raw)) {
      if (raw.length && !Array.isArray(raw[0]) && !(raw[0] && Array.isArray(raw[0].data))) {
        add(opts.label || input.label || "value", raw, opts.unit || input.unit);
      } else {
        raw.forEach(function (s, i) {
          if (Array.isArray(s)) add((opts.labels && opts.labels[i]) || ("series " + (i + 1)), s, opts.unit);
          else if (s && Array.isArray(s.data)) add(s.label || ("series " + (i + 1)), s.data, s.unit, s.id, s.color);
        });
      }
    } else if (raw && typeof raw === "object") {
      Object.keys(raw).forEach(function (k) { add(k, raw[k], opts.unit); });
    }
    if (!series.length) throw new Error("Series object has no numeric series");
    if (!xs.length) xs = series[0].data.map(function (_, i) { return i; });
    var start = time ? Math.min.apply(null, xs.filter(isFinite)) : null;
    var end = time ? Math.max.apply(null, xs.filter(isFinite)) : null;
    var ds = O().dataset({
      id: opts.id || ("series-" + Date.now().toString(36)),
      title: opts.title || input.title || "Series",
      description: opts.description || input.description || "",
      source: opts.source || { kind: "series", provider: opts.provider || "Host", mode: opts.mode || "snapshot" },
      temporal: { field: input.xLabel || "t", kind: time ? "time" : "number", start: start, end: end, timezone: "UTC", resolution: time ? medianStep(xs) : null },
      fields: series.map(function (s) { return { name: s.label, role: "measure", type: "number", unit: s.unit, quantityKind: s.quantityKind }; }),
      series: series,
      provenance: opts.provenance || null
    });
    ds.quality = quality(ds);
    return ds;
  }

  function fromJSON(input, opts) {
    opts = opts || {};
    var data = typeof input === "string" ? JSON.parse(input) : input;
    if (opts.path) String(opts.path).split(".").forEach(function (k) { data = data == null ? data : data[k]; });
    if (data && data.schema === O().SCHEMA) return normalizeDataset(data, opts);
    if (data && data.resources && Array.isArray(data.resources)) return fromDataPackage(data, opts);
    if (data && data.tableSchema && Array.isArray(data.data)) {
      var cols = data.tableSchema.columns || [];
      var header = cols.map(function (c) { return c.name || c.titles || "column"; });
      var ds = datasetFromMatrix(header, data.data, opts);
      cols.forEach(function (c, i) {
        if (!ds.fields[i]) return;
        if (c.unit) ds.fields[i].unit = O().normalizeUnit(c.unit);
        if (c.datatype) ds.fields[i].type = c.datatype === "number" || c.datatype === "integer" ? "number" : c.datatype;
        if (c.titles) ds.fields[i].label = c.titles;
      });
      return ds;
    }
    if (Array.isArray(data)) {
      if (!data.length) throw new Error("JSON array is empty");
      if (typeof data[0] === "number") return fromSeriesObject({ values: data }, opts);
      return fromRows(data, opts);
    }
    if (!data || typeof data !== "object") throw new Error("JSON must contain an array, dataset or object");
    if (Array.isArray(data.rows)) return fromRows(data.rows, Object.assign({}, opts, { columns: data.columns || opts.columns }));
    if (Array.isArray(data.data)) return fromRows(data.data, opts);
    if (data.x && (data.series || data.ys || data.values)) return fromSeriesObject(data, opts);
    if (data.timestamps && (data.values || data.series)) return fromSeriesObject(data, opts);
    if (data.values) return fromSeriesObject(data, opts);
    if (data.series && typeof data.series === "object") return fromSeriesObject(data, opts);
    throw new Error("Unsupported JSON shape: expected dataset, Data Package, rows[], data[], x+series, timestamps+values");
  }

  function fromDataPackage(pkg, opts) {
    var res = (pkg.resources || [])[0];
    if (!res) throw new Error("Data Package has no resources");
    var data = res.data;
    if (typeof data === "string" && /[,;\t]/.test(data.split(/\r?\n/)[0] || "")) {
      var ds = fromCSV(data, Object.assign({}, opts, { title: res.title || pkg.title, id: res.name || pkg.name }));
      ds.source = Object.assign({}, ds.source, { kind: "datapackage", provider: pkg.name || "Data Package", license: ((pkg.licenses || [])[0] || {}).name, attribution: pkg.title });
      return ds;
    }
    if (Array.isArray(data)) {
      var header = (res.schema && res.schema.fields || []).map(function (f) { return f.name; });
      var rows = data;
      if (header.length && data[0] && !Array.isArray(data[0])) rows = data.map(function (r) { return header.map(function (k) { return r[k]; }); });
      var out = datasetFromMatrix(header.length ? header : Object.keys(data[0] || {}), rows, Object.assign({}, opts, { title: res.title || pkg.title, id: res.name || pkg.name }));
      (res.schema && res.schema.fields || []).forEach(function (f, i) {
        if (out.fields[i] && f.unit) out.fields[i].unit = O().normalizeUnit(f.unit);
      });
      return out;
    }
    throw new Error("Data Package resource has no inline data; fetch the resource URL first");
  }

  function fromNDJSON(text, opts) {
    var rows = String(text || "").split(/\r?\n/).filter(function (l) { return l.trim(); }).map(function (line, i) {
      try { return JSON.parse(line); } catch (e) { throw new Error("NDJSON line " + (i + 1) + ": " + e.message); }
    });
    return fromRows(rows, opts);
  }

  function fromAny(input, opts) {
    opts = opts || {};
    if (input && typeof input === "object") return fromJSON(input, opts);
    var text = String(input == null ? "" : input);
    var format = detectFormat(text, opts);
    if (format === "json") return fromJSON(text, opts);
    if (format === "ndjson") return fromNDJSON(text, opts);
    if (format === "csv") return fromCSV(text, opts);
    if (format === "entsoe") {
      if (U.ENTSOE && U.ENTSOE.parseXml && U.ENTSOE.toDataset) return U.ENTSOE.toDataset(U.ENTSOE.parseXml(text), opts);
      throw new Error("ENTSO-E XML detected; load assets/data/entsoe.js first");
    }
    if (format === "xml") throw new Error("Generic XML is not a tabular dataset; provide CSV, JSON, NDJSON or an ENTSO-E XML response");
    throw new Error("Could not detect a supported tabular format");
  }

  function fromURL(url, opts) {
    opts = opts || {};
    if (typeof global.fetch !== "function") return Promise.reject(new Error("fetch is not available"));
    return global.fetch(url, opts.fetch || {}).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status + " for " + url);
      var type = (r.headers && r.headers.get && r.headers.get("content-type")) || "";
      return r.text().then(function (text) {
        var format = opts.format;
        if (!format && /json/i.test(type)) format = /ndjson|jsonl/i.test(type) ? "ndjson" : "json";
        var ds = fromAny(text, Object.assign({}, opts, { format: format }));
        ds.source = Object.assign({}, ds.source, { kind: "url", url: url, mode: opts.mode || "snapshot" });
        ds.provenance = Object.assign({}, ds.provenance, { url: url, fetchedAt: new Date().toISOString() });
        return ds;
      });
    });
  }

  function normalizeDataset(ds, opts) {
    opts = opts || {};
    var out = O().dataset(ds);
    out.series = (out.series || []).map(function (s) { return O().series(s); });
    out.series.forEach(function (s) {
      if (!Array.isArray(s.points) && Array.isArray(s.data)) {
        var x = out.temporal && out.temporal.kind === "time" ? (ds.x || []) : (ds.x || []);
        s.points = s.data.map(function (v, i) { return point(x[i] != null ? x[i] : i, v); });
      }
      if (!Array.isArray(s.data) && Array.isArray(s.points)) s.data = s.points.map(function (p) { return p.v; });
    });
    out.quality = quality(out);
    return out;
  }

  function valuesOf(ds) {
    var out = [];
    (ds.series || []).forEach(function (s) { (s.points || []).forEach(function (p) { if (isFinite(p.v)) out.push(p.v); }); });
    return out;
  }
  function timeOf(ds) {
    var out = [];
    (ds.series || []).forEach(function (s) { (s.points || []).forEach(function (p) { if (isFinite(p.x) && ds.temporal && ds.temporal.kind === "time") out.push(p.x); }); });
    return out;
  }
  function quantile(sorted, q) {
    if (!sorted.length) return NaN;
    var pos = (sorted.length - 1) * q, base = Math.floor(pos), rest = pos - base;
    return sorted[base + 1] !== undefined ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base];
  }

  function quality(ds) {
    var issues = [], n = 0, finite = 0, missing = 0, gaps = 0, duplicates = 0, outliers = 0, nonMonotonic = 0;
    var units = {}, seriesCount = 0;
    (ds.series || []).forEach(function (s) {
      seriesCount++;
      units[s.unit || ""] = (units[s.unit || ""] || 0) + 1;
      var pts = s.points || [];
      n = Math.max(n, pts.length);
      var seen = {};
      var xs = [];
      pts.forEach(function (p) {
        if (isFinite(p.v)) finite++; else missing++;
        if (isFinite(p.x)) {
          xs.push(p.x);
          var key = String(p.x);
          if (seen[key]) duplicates++; else seen[key] = 1;
        }
      });
      for (var i = 1; i < xs.length; i++) if (xs[i] < xs[i - 1]) nonMonotonic++;
      var step = medianStep(xs);
      if (step) for (var j = 1; j < xs.length; j++) if (xs[j] - xs[j - 1] > step * 1.5) gaps++;
      var vals = pts.map(function (p) { return p.v; }).filter(isFinite).sort(function (a, b) { return a - b; });
      if (vals.length >= 8) {
        var q1 = quantile(vals, 0.25), q3 = quantile(vals, 0.75), iqr = q3 - q1;
        var lo = q1 - 1.5 * iqr, hi = q3 + 1.5 * iqr;
        vals.forEach(function (v) { if (v < lo || v > hi) outliers++; });
      }
    });
    var total = finite + missing;
    var score = 100;
    if (total) score -= Math.min(45, 45 * missing / total);
    if (n) score -= Math.min(20, 20 * gaps / n);
    if (total) score -= Math.min(10, 10 * duplicates / total);
    if (total) score -= Math.min(10, 10 * outliers / total);
    if (nonMonotonic) score -= Math.min(15, nonMonotonic * 2);
    if (missing) issues.push({ code: "missing", severity: missing / Math.max(1, total) > 0.1 ? "warn" : "info", count: missing, message: "Missing or non-numeric observations" });
    if (gaps) issues.push({ code: "gaps", severity: "warn", count: gaps, message: "Time gaps larger than 1.5 × the median step" });
    if (duplicates) issues.push({ code: "duplicates", severity: "warn", count: duplicates, message: "Duplicate timestamps" });
    if (outliers) issues.push({ code: "outliers", severity: "info", count: outliers, message: "IQR outliers (kept, not removed)" });
    if (nonMonotonic) issues.push({ code: "order", severity: "warn", count: nonMonotonic, message: "Timestamps are not monotonic" });
    if (Object.keys(units).length > 1) issues.push({ code: "mixed-units", severity: "warn", count: Object.keys(units).length, message: "Series use different units; they are plotted on separate axes" });
    return {
      points: n, values: finite, missing: missing, gaps: gaps, duplicates: duplicates,
      outliers: outliers, nonMonotonic: nonMonotonic, series: seriesCount,
      units: Object.keys(units), score: Math.max(0, Math.min(100, Math.round(score))),
      issues: issues
    };
  }

  function domain(values, opts) {
    opts = opts || {};
    var mode = opts.mode || "auto";
    if (mode === "fixed" && opts.fixed) return opts.fixed.slice();
    var vals = (values || []).filter(isFinite).slice().sort(function (a, b) { return a - b; });
    if (!vals.length) return [0, 1];
    var min = vals[0], max = vals[vals.length - 1];
    if (mode === "robust" && vals.length >= 5) {
      min = quantile(vals, opts.lower == null ? 0.02 : opts.lower);
      max = quantile(vals, opts.upper == null ? 0.98 : opts.upper);
      var q1 = quantile(vals, 0.25), q3 = quantile(vals, 0.75), iqr = q3 - q1;
      if (iqr > 0) {
        min = Math.max(min, q1 - 3 * iqr);
        max = Math.min(max, q3 + 3 * iqr);
      }
    }
    if (mode === "zero" || opts.includeZero) { min = Math.min(0, min); max = Math.max(0, max); }
    if (min === max) { min -= 1; max += 1; }
    var pad = opts.pad == null ? (mode === "exact" ? 0 : 0.04) : opts.pad;
    var span = max - min;
    var lo = min - span * pad, hi = max + span * pad;
    if (min >= 0 && lo < 0) lo = 0;
    if (max <= 0 && hi > 0) hi = 0;
    return [lo, hi];
  }
  function nice(domain, count) {
    if (!domain || !isFinite(domain[0]) || !isFinite(domain[1])) return [0, 1];
    var min = domain[0], max = domain[1];
    if (min === max) { min -= 1; max += 1; }
    var n = Math.max(2, count || 5), span = max - min;
    var step = Math.pow(10, Math.floor(Math.log10(span / n)));
    var err = span / n / step;
    if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
    return [Math.floor(min / step) * step, Math.ceil(max / step) * step];
  }
  function datasetDomain(ds, opts) {
    opts = opts || {};
    var vals = valuesOf(ds);
    var y = domain(vals, opts.y || opts);
    var xs = [];
    (ds.series || []).forEach(function (s) { (s.points || []).forEach(function (p) { if (isFinite(p.x)) xs.push(p.x); }); });
    var x = xs.length ? [Math.min.apply(null, xs), Math.max.apply(null, xs)] : [0, 1];
    if (x[0] === x[1]) x = [x[0] - 1, x[1] + 1];
    return { x: x, y: y, perSeries: (ds.series || []).map(function (s) { return { id: s.id, y: domain(s.points.map(function (p) { return p.v; }), opts) }; }) };
  }

  function windowDataset(ds, opts) {
    opts = opts || {};
    var max = opts.points || opts.last || 0;
    var seconds = opts.seconds || opts.windowSeconds || 0;
    var out = Object.assign({}, ds);
    out.temporal = ds.temporal ? Object.assign({}, ds.temporal) : ds.temporal;
    var cutoff = seconds && ds.temporal && ds.temporal.end ? ds.temporal.end - seconds * 1000 : null;
    out.series = (ds.series || []).map(function (src) {
      var s = Object.assign({}, src);
      var pts = (src.points || []).filter(function (p) { return !cutoff || p.x >= cutoff; });
      if (max) pts = pts.slice(-max);
      s.points = pts;
      s.data = pts.map(function (p) { return p.v; });
      return s;
    });
    if (out.temporal && out.temporal.kind === "time") {
      var xs = [];
      out.series.forEach(function (s) { s.points.forEach(function (p) { if (isFinite(p.x)) xs.push(p.x); }); });
      if (xs.length) { out.temporal.start = Math.min.apply(null, xs); out.temporal.end = Math.max.apply(null, xs); }
    }
    out.quality = quality(out);
    return out;
  }

  function appendPoints(ds, batch) {
    var out = ds;
    (batch || []).forEach(function (p) {
      var sid = p.series != null ? String(p.series) : (ds.series[0] && ds.series[0].id);
      var s = (out.series || []).filter(function (x) { return x.id === sid || x.label === sid; })[0];
      if (!s) {
        s = O().series({ id: sid, label: sid, unit: p.unit || "", points: [], data: [] });
        out.series.push(s);
      }
      var x = isFinite(p.x) ? p.x : O().parseTime(p.t);
      if (!isFinite(x)) return;
      var i = s.points.length;
      while (i > 0 && s.points[i - 1].x > x) i--;
      s.points.splice(i, 0, { x: x, v: num(p.v), q: p.q });
      s.data = s.points.map(function (q) { return q.v; });
      if (out.temporal && out.temporal.kind === "time") {
        out.temporal.start = out.temporal.start == null ? x : Math.min(out.temporal.start, x);
        out.temporal.end = out.temporal.end == null ? x : Math.max(out.temporal.end, x);
      }
    });
    out.quality = quality(out);
    return out;
  }

  function decimate(points, maxPoints) {
    if (!points || points.length <= maxPoints) return points.slice();
    var bucket = points.length / maxPoints, out = [];
    for (var i = 0; i < maxPoints; i++) {
      var a = Math.floor(i * bucket), b = Math.floor((i + 1) * bucket);
      var lo = null, hi = null;
      for (var j = a; j < b && j < points.length; j++) {
        var p = points[j];
        if (!lo || p.v < lo.v) lo = p;
        if (!hi || p.v > hi.v) hi = p;
      }
      if (lo && hi) out.push(lo.x <= hi.x ? lo : hi);
      if (lo && hi && lo !== hi) out.push(lo.x <= hi.x ? hi : lo);
    }
    return out;
  }

  function toModel(ds, opts) {
    opts = opts || {};
    ds = ds.schema === O().SCHEMA ? ds : normalizeDataset(ds, opts);
    var temporal = ds.temporal || {};
    var time = temporal.kind === "time";
    var base = (ds.series || []).filter(function (s) { return s.points && s.points.length; });
    if (!base.length) throw new Error("Dataset has no series");
    var n = Math.max.apply(null, base.map(function (s) { return s.points.length; }));
    var xs = [];
    for (var i = 0; i < n; i++) {
      var found = null;
      base.forEach(function (s) { if (!found && s.points[i] && isFinite(s.points[i].x)) found = s.points[i].x; });
      xs.push(found != null ? found : i);
    }
    var xLabels = null;
    if (time) xLabels = xs.map(function (x) { return O().formatTime(x, { short: true }); });
    else if (temporal.kind === "index" && temporal.labels) xLabels = temporal.labels;
    var series = base.map(function (s, si) {
      var byX = {};
      s.points.forEach(function (p) { byX[String(p.x)] = p.v; });
      var data = xs.map(function (x, xi) {
        if (byX[String(x)] != null) return byX[String(x)];
        return s.points[xi] ? s.points[xi].v : NaN;
      });
      return {
        id: s.id || ("series-" + si), label: s.label || s.id || ("series " + (si + 1)),
        unit: s.unit || "", quantityKind: s.quantityKind || O().quantityKind(s.unit),
        color: s.color || null, data: data
      };
    });
    var qualityReport = ds.quality || quality(ds);
    var model = {
      id: opts.id || ("data-" + slug(ds.id || "dataset")),
      family: "data",
      title: opts.title || ds.title || "Imported data",
      description: opts.description || ds.description || "Data-driven model.",
      formulaText: opts.formulaText || ("Data · " + series.length + " series · " + n + " points"),
      data: {
        x: xs, series: series,
        xLabel: opts.xLabel || temporal.field || "x",
        yLabel: opts.yLabel || (series[0] && series[0].unit) || "value",
        xKind: time ? "time" : (temporal.kind || "number"),
        xLabels: xLabels,
        fields: ds.fields || [],
        temporal: temporal,
        quality: qualityReport,
        datasetId: ds.id,
        schema: O().SCHEMA,
        units: qualityReport.units || []
      },
      params: {},
      sources: [ds.provenance && ds.provenance.provider || ds.source && ds.source.provider || "U3VE data fabric"],
      provenance: Object.assign({}, ds.provenance || {}, { quality: qualityReport, schema: O().SCHEMA, datasetId: ds.id, points: n, totalPoints: qualityReport.values }),
      domain: datasetDomain(ds, opts),
      custom: true,
      dataset: opts.includeDataset === false ? undefined : ds
    };
    if (opts.node) model.nodes = [opts.node];
    if (opts.nodes) model.nodes = opts.nodes.slice();
    return model;
  }

  function csvCell(value) {
    if (value == null) return "";
    var s = String(value);
    if (typeof value !== "number" && /^[=+\-@]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCSV(ds, opts) {
    opts = opts || {};
    var series = ds.series || [];
    if (!series.length) return "";
    var time = ds.temporal && ds.temporal.kind === "time";
    var header = [(ds.temporal && ds.temporal.field) || (time ? "timestamp" : "x")].concat(series.map(function (s) { return s.label + (s.unit ? " [" + s.unit + "]" : ""); }));
    var n = Math.max.apply(null, series.map(function (s) { return (s.points || []).length; }));
    var lines = [header.map(csvCell).join(",")];
    for (var i = 0; i < n; i++) {
      var row = [];
      var first = series.filter(function (s) { return s.points && s.points[i]; })[0];
      var p0 = first && first.points[i];
      row.push(csvCell(time ? O().formatTime(p0 && p0.x) : (p0 && p0.x)));
      series.forEach(function (s) {
        var p = (s.points || [])[i];
        row.push(p && isFinite(p.v) ? p.v : "");
      });
      lines.push(row.join(","));
    }
    return (opts.bom ? "\uFEFF" : "") + lines.join("\r\n");
  }

  function validate(ds) {
    var errors = [], warnings = [];
    function add(list, code, path, message) { list.push({ code: code, path: path, message: message }); }
    if (!ds || typeof ds !== "object") {
      add(errors, "not-object", "$", "Dataset must be an object");
      return { ok: false, errors: errors, warnings: warnings };
    }
    if (ds.schema && ds.schema !== O().SCHEMA) add(warnings, "schema", "$.schema", "Unexpected schema: " + ds.schema);
    if (!Array.isArray(ds.series) || !ds.series.length) add(errors, "no-series", "$.series", "Dataset needs at least one series");
    (ds.series || []).forEach(function (s, si) {
      var path = "series[" + si + "]";
      if (!s || typeof s !== "object") { add(errors, "bad-series", path, "Series must be an object"); return; }
      if (!s.id) add(warnings, "no-id", path + ".id", "Series has no stable id");
      var pts = s.points || (Array.isArray(s.data) ? s.data.map(function (v, i) { return { x: i, v: v }; }) : []);
      if (!pts.length) add(errors, "empty-series", path + ".points", "Series has no points");
      var prev = null, seen = {};
      pts.forEach(function (p, pi) {
        var pp = path + ".points[" + pi + "]";
        if (!p || !isFinite(p.x)) add(errors, "bad-x", pp + ".x", "Point has no finite x");
        if (!p || !isFinite(p.v)) add(warnings, "bad-v", pp + ".v", "Point has no finite value");
        if (p && isFinite(p.x)) {
          if (prev != null && p.x < prev) add(warnings, "order", pp + ".x", "Points are not sorted by x");
          var key = String(p.x);
          if (seen[key]) add(warnings, "duplicate-x", pp + ".x", "Duplicate x value");
          seen[key] = 1;
          prev = p.x;
        }
      });
    });
    if (ds.temporal && ds.temporal.kind === "time") {
      if (!isFinite(ds.temporal.start) || !isFinite(ds.temporal.end)) add(warnings, "temporal-bounds", "$.temporal", "Time bounds are incomplete");
      else if (ds.temporal.start > ds.temporal.end) add(errors, "temporal-order", "$.temporal", "Time bounds are reversed");
    }
    var q = quality(ds);
    if (q.score < 50) add(warnings, "low-quality", "$.quality", "Quality score is below 50");
    return { ok: errors.length === 0, errors: errors, warnings: warnings, quality: q };
  }

  function toJSONLD(ds) {
    var q = ds.quality || quality(ds);
    var start = ds.temporal && isFinite(ds.temporal.start) ? O().formatTime(ds.temporal.start) : null;
    var end = ds.temporal && isFinite(ds.temporal.end) ? O().formatTime(ds.temporal.end) : null;
    var provider = ds.provenance && ds.provenance.provider;
    var out = {
      "@context": "https://schema.org",
      "@type": "Dataset",
      "name": ds.title || ds.id,
      "description": ds.description || "",
      "identifier": ds.id,
      "temporalCoverage": start && end ? start + "/" + end : undefined,
      "variableMeasured": (ds.series || []).map(function (s) {
        return { "@type": "PropertyValue", "name": s.label || s.id, "unitText": s.unit || undefined, "description": s.quantityKind || undefined };
      }),
      "creator": provider ? { "@type": "Organization", "name": provider } : undefined,
      "license": ds.provenance && ds.provenance.license || undefined,
      "url": ds.provenance && ds.provenance.url || undefined,
      "u3ve:schema": ds.schema,
      "u3ve:quality": q.score,
      "u3ve:points": q.points
    };
    if (ds.provenance && ds.provenance.url) {
      out.distribution = { "@type": "DataDownload", "encodingFormat": "text/csv", "contentUrl": ds.provenance.url };
    }
    return out;
  }

  function toDataPackage(ds, opts) {
    opts = opts || {};
    var fields = (ds.fields && ds.fields.length ? ds.fields : (ds.series || []).map(function (s) { return { name: s.label, type: "number", unit: s.unit }; }));
    return {
      name: slug(ds.id || ds.title),
      title: ds.title,
      description: ds.description || "",
      profile: "tabular-data-package",
      licenses: ds.provenance && ds.provenance.license ? [{ name: ds.provenance.license }] : [],
      sources: ds.provenance && ds.provenance.url ? [{ title: ds.provenance.provider || ds.title, path: ds.provenance.url }] : [],
      resources: [{
        name: slug(ds.id || ds.title),
        profile: "tabular-data-resource",
        title: ds.title,
        format: "csv",
        mediatype: "text/csv",
        schema: {
          fields: fields.map(function (f) {
            return { name: f.name, type: f.type || "number", unit: f.unit || "", description: f.label || f.name };
          })
        },
        data: toCSV(ds, opts)
      }]
    };
  }

  function describe(ds) {
    var q = ds.quality || quality(ds);
    return {
      id: ds.id, title: ds.title, schema: ds.schema,
      series: (ds.series || []).length,
      points: q.points, units: q.units, quality: q.score,
      temporal: ds.temporal, provenance: ds.provenance, issues: q.issues
    };
  }

  U.DataCore = {
    SCHEMA: O().SCHEMA,
    isNum: isNum, num: num, detectDelimiter: detectDelimiter, parseDelimited: parseDelimited,
    detectFormat: detectFormat, inferColumn: inferColumn,
    fromCSV: fromCSV, fromRows: fromRows, fromSeries: fromSeriesObject,
    fromJSON: fromJSON, fromNDJSON: fromNDJSON, fromAny: fromAny, fromURL: fromURL,
    fromDataPackage: fromDataPackage, normalizeDataset: normalizeDataset,
    datasetFromMatrix: datasetFromMatrix, toModel: toModel,
    quality: quality, domain: domain, nice: nice, datasetDomain: datasetDomain,
    windowDataset: windowDataset, appendPoints: appendPoints, decimate: decimate,
    toCSV: toCSV, toDataPackage: toDataPackage, toJSONLD: toJSONLD, validate: validate, describe: describe,
    valuesOf: valuesOf, timeOf: timeOf, medianStep: medianStep, slug: slug
  };
})(typeof window !== "undefined" ? window : globalThis);
