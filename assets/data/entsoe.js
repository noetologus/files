/* ENTSO-E Transparency Platform adapter.
   The browser never sees the API key. Requests go through a same-origin proxy
   that injects ENTSOE_API_KEY server-side. Without a proxy the adapter exposes a
   deterministic demo dataset so the UX and provenance states remain testable. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var AREAS = {
    NL: { label: "Netherlands", eic: "10YNL----------L" },
    BE: { label: "Belgium", eic: "10YBE----------2" },
    DE: { label: "Germany", eic: "10Y1001A1001A83F" },
    FR: { label: "France", eic: "10YFR-RTE------C" },
    DK1: { label: "Denmark DK1", eic: "10YDK-1--------W" },
    GB: { label: "Great Britain", eic: "10YGB----------A" },
    NO2: { label: "Norway NO2", eic: "10YNO-2--------T" },
    SE3: { label: "Sweden SE3", eic: "10Y1001A1001A46L" },
    ES: { label: "Spain", eic: "10YES-REE------0" },
    IT: { label: "Italy", eic: "10YIT-GRTN-----B" },
    PL: { label: "Poland", eic: "10YPL-AREA-----S" },
    AT: { label: "Austria", eic: "10YAT-APG------L" },
    CH: { label: "Switzerland", eic: "10YCH-SWISSGRIDZ" }
  };

  var DATASETS = {
    "actual-load": { label: "Actual load", documentType: "A65", processType: "A16", unit: "MW", domain: "out" },
    "generation": { label: "Actual generation per type", documentType: "A75", processType: "A16", unit: "MW", domain: "in" },
    "price": { label: "Day-ahead price", documentType: "A44", processType: "", unit: "EUR/MWh", domain: "both" },
    "flows": { label: "Cross-border flows", documentType: "A11", processType: "A16", unit: "MW", domain: "both" },
    "generation-forecast": { label: "Generation forecast", documentType: "A71", processType: "A01", unit: "MW", domain: "out" },
    "load-forecast": { label: "Load forecast", documentType: "A65", processType: "A01", unit: "MW", domain: "out" },
    "reserves": { label: "Reserve capacity", documentType: "A81", processType: "A16", unit: "MW", domain: "both" }
  };

  function iso(d) { return d.toISOString().replace(/\.\d{3}Z$/, "Z"); }
  function resolutionMs(r) {
    if (!r) return 3600000;
    var m = /^PT(\d+)M$/.exec(r); if (m) return parseInt(m[1], 10) * 60000;
    var h = /^PT(\d+)H$/.exec(r); if (h) return parseInt(h[1], 10) * 3600000;
    var d = /^P(\d+)D$/.exec(r); if (d) return parseInt(d[1], 10) * 86400000;
    return 3600000;
  }
  function parseDate(s) {
    if (!s) return null;
    var d = new Date(s);
    return isFinite(d.getTime()) ? d : null;
  }
  function unitLabel(u) {
    if (u === "MAW") return "MW";
    if (u === "MWH") return "MWh";
    return u || "";
  }
  function text(node, tag) {
    if (!node) return "";
    var list = node.getElementsByTagName(tag);
    return list && list.length ? (list[0].textContent || "").trim() : "";
  }

  function parseDom(xml) {
    var doc = new DOMParser().parseFromString(xml, "application/xml");
    var err = doc.getElementsByTagName("parsererror")[0];
    if (err) throw new Error("ENTSO-E XML parse error");
    var nodes = doc.getElementsByTagName("TimeSeries");
    var series = [];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var unit = unitLabel(text(node, "quantity_Measure_Unit.name") || text(node, "unit") || "");
      var psr = text(node, "psrType") || text(node, "businessType") || "";
      var direction = text(node, "flowDirection.direction") || "";
      var label = [psr, direction].filter(Boolean).join(" · ") || "ENTSO-E series " + (i + 1);
      var periods = node.getElementsByTagName("Period");
      var points = [], seriesResolution = "PT60M";
      for (var p = 0; p < periods.length; p++) {
        var period = periods[p];
        var start = parseDate(text(period, "start"));
        var resolution = text(period, "resolution");
        if (resolution) seriesResolution = resolution;
        var step = resolutionMs(resolution);
        if (!start) continue;
        var pts = period.getElementsByTagName("Point");
        for (var k = 0; k < pts.length; k++) {
          var pos = parseInt(text(pts[k], "position"), 10);
          var qty = parseFloat(text(pts[k], "quantity"));
          if (!isFinite(pos) || !isFinite(qty)) continue;
          var t = new Date(start.getTime() + (pos - 1) * step);
          points.push({ t: iso(t), v: qty });
        }
      }
      if (points.length) series.push({ id: "entsoe-" + i, label: label, unit: unit, resolution: seriesResolution, points: points });
    }
    if (!series.length) throw new Error("ENTSO-E XML contains no TimeSeries points");
    return { series: series, source: "ENTSO-E", fetchedAt: new Date().toISOString(), mode: "live" };
  }

  function parseRegex(xml) {
    var blocks = xml.split(/<TimeSeries[\s>]/).slice(1);
    var series = [];
    blocks.forEach(function (block, i) {
      var unitM = /<quantity_Measure_Unit\.name>([^<]+)</.exec(block);
      var psrM = /<psrType>([^<]+)</.exec(block);
      var startM = /<start>([^<]+)</.exec(block);
      var resM = /<resolution>([^<]+)</.exec(block);
      if (!startM) return;
      var start = parseDate(startM[1]); if (!start) return;
      var step = resolutionMs(resM ? resM[1] : "PT60M");
      var points = [], re = /<Point>\s*<position>(\d+)<\/position>\s*<quantity>([^<]+)<\/quantity>\s*<\/Point>/g, m;
      while ((m = re.exec(block))) {
        var t = new Date(start.getTime() + (parseInt(m[1], 10) - 1) * step);
        var v = parseFloat(m[2]);
        if (isFinite(v)) points.push({ t: iso(t), v: v });
      }
      if (points.length) series.push({
        id: "entsoe-" + i,
        label: (psrM ? psrM[1] : "ENTSO-E series " + (i + 1)),
        unit: unitLabel(unitM ? unitM[1] : ""),
        resolution: resM ? resM[1] : "PT60M",
        points: points
      });
    });
    if (!series.length) throw new Error("ENTSO-E XML contains no TimeSeries points");
    return { series: series, source: "ENTSO-E", fetchedAt: new Date().toISOString(), mode: "live" };
  }

  function parseXml(xml) {
    if (!xml || typeof xml !== "string") throw new Error("ENTSO-E response is empty");
    if (typeof DOMParser !== "undefined") return parseDom(xml);
    return parseRegex(xml);
  }

  function configured() {
    return !!(global.U3VE_CONFIG && global.U3VE_CONFIG.entsoeProxy);
  }

  function fetchData(opts) {
    opts = opts || {};
    if (!configured()) return Promise.reject(new Error("ENTSO-E proxy is not configured"));
    var area = AREAS[opts.area] ? opts.area : "NL";
    var dataset = DATASETS[opts.dataset] ? opts.dataset : "actual-load";
    var end = opts.end ? new Date(opts.end) : new Date();
    var start = opts.start ? new Date(opts.start) : new Date(end.getTime() - 24 * 3600 * 1000);
    var qs = new URLSearchParams({
      area: area, dataset: dataset,
      start: start.toISOString(), end: end.toISOString()
    });
    var base = global.U3VE_CONFIG.entsoeProxy;
    return fetch(base + (base.indexOf("?") >= 0 ? "&" : "?") + qs.toString(), {
      headers: { Accept: "application/xml" }, credentials: "same-origin"
    }).then(function (res) {
      if (!res.ok) return res.text().then(function (t) { throw new Error("ENTSO-E proxy " + res.status + ": " + (t || res.statusText)); });
      return res.text();
    }).then(function (xml) {
      var data = parseXml(xml);
      data.area = area;
      data.dataset = dataset;
      data.attribution = "ENTSO-E Transparency Platform";
      return data;
    });
  }

  /* Deterministic ENTSO-E-shaped demo. It is explicitly labelled DEMO; it is not
     a claim about any real Dutch or European asset. */
  function demo(opts) {
    opts = opts || {};
    var area = AREAS[opts.area] ? opts.area : "NL";
    var dataset = DATASETS[opts.dataset] ? opts.dataset : "actual-load";
    var end = opts.end ? new Date(opts.end) : new Date("2026-12-11T00:00:00Z");
    var start = new Date(end.getTime() - 24 * 3600 * 1000);
    var step = 15 * 60000, series = [];
    if (dataset === "actual-load") series = [{ id: "load", label: "Actual load", unit: "MW", resolution: "PT15M", points: [] }];
    else if (dataset === "generation") series = [
      { id: "wind", label: "Wind onshore", unit: "MW", resolution: "PT15M", points: [] },
      { id: "solar", label: "Solar", unit: "MW", resolution: "PT15M", points: [] }
    ];
    else if (dataset === "price") series = [{ id: "price", label: "Day-ahead price", unit: "EUR/MWh", resolution: "PT15M", points: [] }];
    else series = [{ id: "flow", label: "Cross-border flow", unit: "MW", resolution: "PT15M", points: [] }];
    for (var t = start.getTime(); t < end.getTime(); t += step) {
      var h = (t - start.getTime()) / 3600000;
      var load = 9.2 + 2.8 * Math.sin(Math.PI * (h - 7) / 12) + 0.5 * Math.sin(Math.PI * h / 6);
      var wind = 1.8 + 1.1 * Math.sin(Math.PI * (h - 2) / 9) + 0.35 * Math.sin(Math.PI * h / 2.7);
      var solar = Math.max(0, 2.2 * Math.sin(Math.PI * (h - 7) / 11));
      var price = 58 + 24 * Math.sin(Math.PI * (h - 16) / 8) + 8 * Math.sin(Math.PI * h / 3);
      series.forEach(function (s) {
        var v = s.id === "load" ? load * 1000 : s.id === "wind" ? wind * 1000 : s.id === "solar" ? solar * 1000 : s.id === "price" ? price : (wind - solar) * 500;
        s.points.push({ t: iso(new Date(t)), v: Math.round(v * 10) / 10 });
      });
    }
    return {
      series: series,
      source: "ENTSO-E · DEMO",
      fetchedAt: new Date().toISOString(),
      mode: "demo",
      area: area,
      dataset: dataset,
      attribution: "ENTSO-E Transparency Platform (demo shape, synthetic values)"
    };
  }

  function countFinite(points) {
    var n = 0;
    for (var i = 1; i < points.length; i++) if (isFinite(points[i].v) && isFinite(points[i - 1].v)) n++;
    return n;
  }

  function summarize(dataset) {
    var s = (dataset.series || [])[0];
    if (!s) return { points: 0, unit: "", min: NaN, max: NaN, start: null, end: null, gaps: 0 };
    var vals = s.points.map(function (p) { return p.v; }).filter(isFinite);
    return {
      points: s.points.length,
      unit: s.unit,
      min: vals.length ? Math.min.apply(null, vals) : NaN,
      max: vals.length ? Math.max.apply(null, vals) : NaN,
      start: s.points[0] && s.points[0].t,
      end: s.points[s.points.length - 1] && s.points[s.points.length - 1].t,
      gaps: Math.max(0, s.points.length - 1) - countFinite(s.points)
    };
  }

  function resolutionLabel(r) {
    return ({ "PT15M": "15-min steps", "PT30M": "30-min steps", "PT60M": "hourly steps", "P1D": "daily steps" })[r] || (r || "steps");
  }

  function toModel(dataset, meta) {
    meta = meta || {};
    var unit = (dataset.series[0] && dataset.series[0].unit) || "MW";
    var same = (dataset.series || []).filter(function (s) { return (s.unit || unit) === unit; });
    if (!same.length) same = dataset.series || [];
    var n = Math.max.apply(null, same.map(function (s) { return s.points.length; }));
    var x = []; for (var i = 0; i < n; i++) x.push(i);
    var ctx = String(meta.context || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    var id = "entsoe-" + (dataset.area || "nl").toLowerCase() + "-" + (dataset.dataset || "data") + (ctx ? "-" + ctx : "");
    return {
      id: id,
      family: "data",
      title: (meta.context ? meta.context + " · " : "") + "ENTSO-E · " + ((DATASETS[dataset.dataset] && DATASETS[dataset.dataset].label) || dataset.dataset),
      description: "Imported from ENTSO-E Transparency Platform. Source: " + dataset.area + " · " + dataset.dataset + " · " + dataset.mode + ".",
      data: {
        x: x,
        series: same.map(function (s, i) {
          return { label: s.label || ("series " + (i + 1)), data: s.points.map(function (p) { return p.v; }) };
        }),
        xLabel: resolutionLabel(same[0] && same[0].resolution),
        yLabel: unit
      },
      sources: [dataset.attribution || "ENTSO-E Transparency Platform"],
      provenance: {
        provider: "ENTSO-E", area: dataset.area, dataset: dataset.dataset,
        mode: dataset.mode, fetchedAt: dataset.fetchedAt, attribution: dataset.attribution,
        resolution: (same[0] && same[0].resolution) || "", points: n
      },
      params: {},
      version: "1.0",
      custom: true
    };
  }

  function toDataset(data, meta) {
    meta = meta || {};
    var series = (data.series || []).map(function (s) {
      var points = (s.points || []).map(function (p) {
        var x = p.x != null ? Number(p.x) : Date.parse(p.t);
        return { x: isFinite(x) ? x : NaN, v: p.v };
      }).filter(function (p) { return isFinite(p.x); });
      return { id: s.id, label: s.label, unit: s.unit || "", quantityKind: U.Ontology ? U.Ontology.quantityKind(s.unit) : "", points: points, data: points.map(function (p) { return p.v; }) };
    }).filter(function (s) { return s.points.length; });
    if (!series.length) throw new Error("ENTSO-E dataset has no points");
    var xs = [];
    series.forEach(function (s) { s.points.forEach(function (p) { xs.push(p.x); }); });
    var start = xs.length ? Math.min.apply(null, xs) : null, end = xs.length ? Math.max.apply(null, xs) : null;
    var ds = U.Ontology ? U.Ontology.dataset({
      id: "entsoe-" + String(data.area || "nl").toLowerCase() + "-" + (data.dataset || "data"),
      title: "ENTSO-E · " + ((DATASETS[data.dataset] && DATASETS[data.dataset].label) || data.dataset || "data"),
      description: "ENTSO-E Transparency Platform, " + (data.area || "NL") + ", " + (data.dataset || "data") + ".",
      source: { kind: "api", provider: "ENTSO-E", mode: data.mode || "live", url: "https://transparency.entsoe.eu/", license: "ENTSO-E Transparency Platform terms", attribution: data.attribution || "ENTSO-E Transparency Platform" },
      temporal: { field: "timestamp", kind: "time", start: start, end: end, timezone: "UTC", resolution: data.series[0] && data.series[0].resolution || null },
      fields: series.map(function (s) { return { name: s.label, role: "measure", type: "number", unit: s.unit, quantityKind: s.quantityKind }; }),
      series: series,
      provenance: { provider: "ENTSO-E", area: data.area, dataset: data.dataset, mode: data.mode || "live", fetchedAt: data.fetchedAt || new Date().toISOString(), attribution: data.attribution || "ENTSO-E Transparency Platform", resolution: data.series[0] && data.series[0].resolution || "", points: series.reduce(function (a, s) { return a + s.points.length; }, 0) }
    }) : { schema: "u3ve.dataset/1.0", id: "entsoe", title: "ENTSO-E", temporal: { kind: "time", start: start, end: end }, series: series, provenance: {} };
    if (U.DataCore) ds.quality = U.DataCore.quality(ds);
    ds.area = data.area; ds.dataset = data.dataset; ds.mode = data.mode;
    return ds;
  }
  var legacyToModel = toModel;
  function toModelV10(dataset, meta) {
    if (U.DataCore && U.Ontology) {
      if (dataset && dataset.schema === U.DataCore.SCHEMA) return U.DataCore.toModel(dataset, meta || {});
      return U.DataCore.toModel(toDataset(dataset, meta), Object.assign({}, meta || {}, { title: (meta && meta.context ? meta.context + " · " : "") + "ENTSO-E · " + ((DATASETS[dataset.dataset] && DATASETS[dataset.dataset].label) || dataset.dataset) }));
    }
    return legacyToModel(dataset, meta);
  }
  function summarizeV10(dataset) {
    if (dataset && dataset.schema === "u3ve.dataset/1.0" && U.DataCore) {
      var q = dataset.quality || U.DataCore.quality(dataset);
      var allSeries = (dataset.series || []).map(function (s) {
        var vals = s.points.map(function (p) { return p.v; }).filter(isFinite);
        return { id: s.id, label: s.label, unit: s.unit, points: s.points.length, min: vals.length ? Math.min.apply(null, vals) : NaN, max: vals.length ? Math.max.apply(null, vals) : NaN };
      });
      return { points: q.points, unit: (q.units || [])[0] || "", min: allSeries.length ? Math.min.apply(null, allSeries.map(function (s) { return s.min; })) : NaN, max: allSeries.length ? Math.max.apply(null, allSeries.map(function (s) { return s.max; })) : NaN, start: dataset.temporal && dataset.temporal.start, end: dataset.temporal && dataset.temporal.end, gaps: q.gaps, series: allSeries, quality: q, units: q.units };
    }
    var first = (dataset.series || [])[0];
    var summary = summarize(dataset);
    if (!first) return summary;
    var all = (dataset.series || []).map(function (s) {
      var vals = s.points.map(function (p) { return p.v; }).filter(isFinite);
      return { id: s.id, label: s.label, unit: s.unit, points: s.points.length, min: vals.length ? Math.min.apply(null, vals) : NaN, max: vals.length ? Math.max.apply(null, vals) : NaN };
    });
    summary.series = all;
    summary.quality = dataset.quality || (U.DataCore ? U.DataCore.quality(toDataset(dataset)) : null);
    summary.units = all.map(function (s) { return s.unit; }).filter(function (u, i, a) { return a.indexOf(u) === i; });
    return summary;
  }

  U.ENTSOE = {
    AREAS: AREAS, DATASETS: DATASETS,
    configured: configured, fetch: fetchData, demo: demo, parseXml: parseXml,
    summarize: summarizeV10, toModel: toModelV10, toDataset: toDataset
  };
})(window);
