#!/usr/bin/env node
/* Contract tests for the v11 data fabric: ontology, parsing, quality,
   axis domains, dataset -> model conversion, binding and streams. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
global.window = global;
[
  "assets/data/ontology.js",
  "assets/data/core.js",
  "assets/data/streams.js",
  "assets/data/binding.js",
  "assets/data/entsoe.js"
].forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }));

const U = global.U3VE;
let ok = 0, fail = 0;
function check(name, fn) {
  try { fn(); ok++; }
  catch (e) { fail++; console.error(`FAIL ${name}: ${e.message}`); }
}
function eq(a, b, msg) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error(`${msg || "mismatch"}: ${sa} !== ${sb}`);
}
function near(a, b, eps, msg) { if (Math.abs(a - b) > (eps || 1e-6)) throw new Error(`${msg || "not near"}: ${a} !== ${b}`); }

check("unit conversion", () => {
  near(U.Ontology.convert(1, "MW", "kW"), 1000);
  near(U.Ontology.convert(1000, "kW", "MW"), 1);
  near(U.Ontology.convert(1, "EUR/kWh", "EUR/MWh"), 1000);
  near(U.Ontology.convert(10, "ct/kWh", "EUR/MWh"), 100);
  eq(U.Ontology.sameDimension("MW", "GW"), true);
  eq(U.Ontology.sameDimension("MW", "MWh"), false);
  near(U.Ontology.convert(273.15, "K", "°C"), 0, 1e-9);
});

check("header units", () => {
  eq(U.Ontology.unitFromHeader("load_mw"), "MW");
  eq(U.Ontology.unitFromHeader("price_eur_mwh"), "EUR/MWh");
  eq(U.Ontology.unitFromHeader("temperature (degC)"), "°C");
  eq(U.Ontology.unitFromHeader("flow_m3_h"), "m³/h");
});

check("time parsing", () => {
  eq(U.Ontology.parseTime("2026-12-10T00:00:00Z"), Date.UTC(2026, 11, 10));
  eq(U.Ontology.parseTime("2026-12-10 01:00"), Date.UTC(2026, 11, 10, 1));
  eq(U.Ontology.parseTime("10.12.2026"), Date.UTC(2026, 11, 10));
});

check("human number formats", () => {
  eq(U.DataCore.num("1,234"), 1234);
  eq(U.DataCore.num("1 234,5", true), 1234.5);
  eq(U.DataCore.num("$1,234.50"), 1234.5);
  eq(U.DataCore.num("(1,234)"), -1234);
  eq(U.DataCore.num("50%"), 50);
  eq(U.DataCore.num("1.234,56"), 1234.56);
  eq(U.DataCore.isNum("1,234"), true);
  eq(U.DataCore.isNum("n/a"), false);
});

check("additional time formats", () => {
  eq(U.Ontology.parseTime("2026/12/10"), Date.UTC(2026, 11, 10));
  eq(U.Ontology.parseTime("10-12-2026"), Date.UTC(2026, 11, 10));
  eq(U.Ontology.parseTime("2026.12.10 03:00"), Date.UTC(2026, 11, 10, 3));
});

check("expanded unit vocabulary", () => {
  eq(U.Ontology.normalizeUnit("m3"), "m³");
  eq(U.Ontology.normalizeUnit("kva"), "kVA");
  eq(U.Ontology.unitFromHeader("pressure_kpa"), "kPa");
  eq(U.Ontology.unitFromHeader("flow_t_h"), "t/h");
  near(U.Ontology.convert(1, "kVA", "VA"), 1000);
});

check("mixed categorical x stays an index axis", () => {
  const ds = U.DataCore.fromSeries({ x: [1, "a", 3], series: [{ label: "v", data: [10, 20, 30] }] });
  eq(ds.series[0].points.map((p) => p.x), [0, 1, 2]);
});

check("CSV export quotes and neutralizes formulas", () => {
  const ds = U.DataCore.fromSeries({ x: [0, 1], series: [{ label: "a,b\"c", data: [1, 2], unit: "MW" }] });
  const csv = U.DataCore.toCSV(ds);
  if (!csv.includes('"a,b""c [MW]"')) throw new Error("header not quoted");
  const evil = U.DataCore.fromSeries({ x: [0], series: [{ label: "=cmd", data: [1] }] });
  if (!U.DataCore.toCSV(evil).includes("'=cmd")) throw new Error("formula not neutralized");
});

check("dataset validation and JSON-LD", () => {
  const ds = U.DataCore.fromCSV("timestamp,load_mw\n2026-12-10T00:00:00Z,1000\n2026-12-10T01:00:00Z,1100");
  const v = U.DataCore.validate(ds);
  eq(v.ok, true);
  const bad = U.DataCore.validate({ schema: U.DataCore.SCHEMA, series: [] });
  eq(bad.ok, false);
  const ld = U.DataCore.toJSONLD(ds);
  eq(ld["@type"], "Dataset");
  eq(ld["u3ve:schema"], "u3ve.dataset/1.0");
  eq(ld.variableMeasured[0].unitText, "MW");
});

check("wide CSV with time and units", () => {
  const ds = U.DataCore.fromCSV("timestamp,load_mw,price_eur_mwh\n2026-12-10T00:00:00Z,1000,50\n2026-12-10T01:00:00Z,1100,55");
  eq(ds.temporal.kind, "time");
  eq(ds.series.map((s) => s.unit), ["MW", "EUR/MWh"]);
  eq(ds.series[0].points[0].x, Date.UTC(2026, 11, 10));
  eq(ds.quality.score, 100);
});

check("long CSV pivots series", () => {
  const ds = U.DataCore.fromCSV("time,series,value\n2026-12-10T00:00:00Z,wind,10\n2026-12-10T00:00:00Z,solar,2\n2026-12-10T01:00:00Z,wind,12\n2026-12-10T01:00:00Z,solar,3");
  eq(ds.series.map((s) => s.id), ["wind", "solar"]);
  eq(ds.series[0].data, [10, 12]);
  eq(ds.series[1].data, [2, 3]);
});

check("decimal comma and categorical", () => {
  const ds = U.DataCore.fromCSV("x;a;b\n1;1,5;2,5\n2;3,5;4,5");
  eq(ds.series[0].data, [1.5, 3.5]);
  const cat = U.DataCore.fromCSV("month,revenue\nJan,10\nFeb,12");
  eq(cat.temporal.kind, "index");
  eq(cat.temporal.labels, ["Jan", "Feb"]);
});

check("JSON shapes and Data Package", () => {
  const a = U.DataCore.fromJSON({ rows: [{ x: 1, y: 2 }, { x: 2, y: 4 }] });
  eq(a.series[0].data, [2, 4]);
  const pkg = U.DataCore.toDataPackage(a);
  const b = U.DataCore.fromJSON(pkg);
  eq(b.series[0].data, [2, 4]);
  eq(b.series[0].data, [2, 4]);
});

check("quality detects gaps and missing", () => {
  const ds = U.DataCore.fromCSV("t,v\n2026-01-01T00:00:00Z,1\n2026-01-01T01:00:00Z,\n2026-01-01T05:00:00Z,3");
  if (ds.quality.missing !== 1) throw new Error("missing not counted");
  if (ds.quality.gaps < 1) throw new Error("gap not counted");
  if (ds.quality.score >= 100) throw new Error("quality score did not drop");
});

check("domains are real and robust", () => {
  const vals = [1, 2, 3, 4, 5, 1000];
  const auto = U.DataCore.domain(vals);
  if (auto[1] < 1000) throw new Error("auto max too low");
  const robust = U.DataCore.domain(vals, { mode: "robust" });
  if (robust[1] >= 1000) throw new Error("robust max not clipped");
  const zero = U.DataCore.domain([10, 20], { includeZero: true });
  eq(zero[0], 0);
  const nice = U.DataCore.nice([0.3, 9.7], 5);
  if (!(nice[0] <= 0.3 && nice[1] >= 9.7)) throw new Error("nice did not expand");
});

check("dataset to model with time axis", () => {
  const ds = U.DataCore.fromCSV("timestamp,load_mw\n2026-12-10T00:00:00Z,1000\n2026-12-10T01:00:00Z,1100");
  const m = U.DataCore.toModel(ds);
  eq(m.family, "data");
  eq(m.data.xKind, "time");
  eq(m.data.xLabels.length, 2);
  eq(m.data.series[0].unit, "MW");
  eq(m.domain.x.length, 2);
  eq(m.provenance.points, 2);
});

check("append and window", () => {
  let ds = U.DataCore.fromCSV("t,v\n2026-01-01T00:00:00Z,1\n2026-01-01T01:00:00Z,2");
  U.DataCore.appendPoints(ds, [{ x: Date.UTC(2026, 0, 1, 2), v: 3, series: ds.series[0].id }]);
  eq(ds.series[0].data, [1, 2, 3]);
  ds = U.DataCore.windowDataset(ds, { points: 2 });
  eq(ds.series[0].data, [2, 3]);
});

check("binding overlay and calibration", () => {
  const ds = U.DataCore.fromCSV("timestamp,load_kw\n2026-12-10T00:00:00Z,1000\n2026-12-10T01:00:00Z,2000");
  const model = { family: "sim", params: { cap: { min: 0, max: 100, step: 1 } } };
  const result = { views: [{ id: "line", type: "line", x: [0, 1], yLabel: "MW", series: [{ label: "load", data: [0.5, 1] }] }], indicators: [] };
  U.Binding.overlay(result, ds, { series: "load-kw", target: "load", timeMode: "hours" }, model, { family: "sim" });
  const observed = result.views[0].series.filter((s) => s.observed)[0];
  eq(observed.data, [1, 2]);
  const params = U.Binding.calibrate(model, ds, { params: { cap: { series: "load-kw", stat: "max", scale: 0.05 } } });
  eq(params.cap, 100);
});

check("single-digit dates and validation", () => {
  eq(U.Ontology.parseTime("2026/1/5"), Date.UTC(2026, 0, 5));
  const bad = { schema: "u3ve.dataset/1.0", series: [] };
  const v = U.DataCore.validate(bad);
  if (v.ok) throw new Error("empty series was accepted");
  if (!v.errors.length) throw new Error("validation returned no error");
});

check("JSON-LD export", () => {
  const ds = U.DataCore.fromCSV("timestamp,load_mw\n2026-12-10T00:00:00Z,1000\n2026-12-10T01:00:00Z,1100");
  const ld = U.DataCore.toJSONLD(ds);
  eq(ld["@type"], "Dataset");
  eq(ld["u3ve:schema"], "u3ve.dataset/1.0");
  if (!ld.variableMeasured || !ld.variableMeasured.length) throw new Error("no variableMeasured");
  eq(ld.variableMeasured[0].unitText, "MW");
});

check("ENTSO-E canonical dataset", () => {
  const raw = U.ENTSOE.demo({ area: "NL", dataset: "generation" });
  const ds = U.ENTSOE.toDataset(raw);
  eq(ds.schema, "u3ve.dataset/1.0");
  eq(ds.temporal.kind, "time");
  eq(ds.series.length, 2);
  eq(ds.quality.score, 100);
  const m = U.ENTSOE.toModel(raw, { context: "Rotterdam" });
  eq(m.data.xKind, "time");
});

check("SSE stream appends and stops", () => {
  let source = null;
  global.EventSource = function () { source = this; };
  const s = U.Streams.create({ transport: "sse", url: "/events", title: "test", maxPoints: 3 });
  s.start();
  source.onopen();
  source.onmessage({ data: JSON.stringify({ timestamp: "2026-12-10T00:00:00Z", series: "load", value: 10, unit: "MW" }) });
  source.onmessage({ data: JSON.stringify({ timestamp: "2026-12-10T00:01:00Z", series: "load", value: 12, unit: "MW" }) });
  eq(s.state, "live");
  eq(s.count, 2);
  eq(s.dataset.series[0].data, [10, 12]);
  s.stop();
  eq(s.state, "closed");
  delete global.EventSource;
});

(async () => {
  // async checks are counted manually
  try {
    const old = global.fetch;
    global.fetch = () => Promise.resolve({ ok: true, headers: { get: () => "text/csv" }, text: () => Promise.resolve("time,load_mw\n2026-12-10T00:00:00Z,100\n2026-12-10T01:00:00Z,200") });
    const s = U.Streams.create({ transport: "polling", url: "/data.csv", interval: 999999 });
    s.start();
    await new Promise((r) => setTimeout(r, 40));
    eq(s.dataset.series[0].data, [100, 200]);
    s.stop(); global.fetch = old; ok++;
  } catch (e) { fail++; console.error("FAIL polling stream: " + e.message); }
  if (fail) { console.error(`DATA CHECK FAILED · ok ${ok} fail ${fail}`); process.exit(1); }
  console.log(`DATA CHECK PASSED · ${ok} checks`);
})();
