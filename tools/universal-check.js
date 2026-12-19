#!/usr/bin/env node
/* Contract tests for the universal data adapters and config preparation. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
global.window = global;
vm.runInThisContext(fs.readFileSync(path.join(ROOT, "assets/data/ontology.js"), "utf8"));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, "assets/data/core.js"), "utf8"));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, "assets/integration/u3ve-data.js"), "utf8"));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, "assets/integration/u3ve-bridge.js"), "utf8"));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, "assets/integration/u3ve-universal.js"), "utf8"));
const U = global.U3VE;
if (typeof global.addEventListener !== "function") global.addEventListener = function () {};
if (typeof global.removeEventListener !== "function") global.removeEventListener = function () {};

let ok = 0, fail = 0;
function check(name, fn) {
  try { fn(); ok++; }
  catch (e) { fail++; console.error(`FAIL ${name}: ${e.message}`); }
}
function eq(a, b, msg) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error(`${msg || "mismatch"}: ${sa} !== ${sb}`);
}

async function main() {
  check("bridge derives the iframe origin", () => {
    const oldLocation = global.location;
    global.location = { href: "https://host.example/app" };
    const c = new U.Bridge.Controller({ src: "https://cdn.example/stand.html" }, {});
    eq(c._origin(), "https://cdn.example");
    c.destroy();
    global.location = oldLocation;
  });
  check("bridge honours an explicit target origin", () => {
    const c = new U.Bridge.Controller({ src: "https://cdn.example/stand.html" }, { targetOrigin: "https://host.example" });
    eq(c._origin(), "https://host.example");
    c.destroy();
  });
  check("bridge fails closed when no concrete origin exists", () => {
    const oldLocation = global.location;
    global.location = null;
    const frame = { src: "", contentWindow: null };
    frame.contentWindow = frame;
    const c = new U.Bridge.Controller(frame, {});
    eq(c._origin(), null);
    let seen = null;
    c.on("u3ve:state", (p) => { seen = p; });
    c._onMessage({ source: frame, origin: "*", data: { type: "u3ve:state", payload: { pwned: true } } });
    eq(seen, null);
    c.destroy();
    global.location = oldLocation;
  });
  check("bridge rejects a foreign origin and accepts the frame origin", () => {
    const oldLocation = global.location;
    global.location = { href: "https://host.example/app" };
    const frame = { src: "https://cdn.example/stand.html", contentWindow: null };
    frame.contentWindow = frame;
    const c = new U.Bridge.Controller(frame, {});
    let seen = null;
    c.on("u3ve:state", (p) => { seen = p; });
    c._onMessage({ source: frame, origin: "https://evil.example", data: { type: "u3ve:state", payload: { pwned: true } } });
    eq(seen, null);
    c._onMessage({ source: frame, origin: "https://cdn.example", data: { type: "u3ve:state", payload: { ok: true } } });
    eq(seen, { ok: true });
    c.destroy();
    global.location = oldLocation;
  });
  check("bridge posts to the derived origin, never to a wildcard", () => {
    const oldLocation = global.location;
    global.location = { href: "https://host.example/app" };
    let targetOrigin = null;
    const frame = { src: "https://cdn.example/stand.html", contentWindow: null, postMessage: (msg, origin) => { targetOrigin = origin; } };
    frame.contentWindow = frame;
    const c = new U.Bridge.Controller(frame, {});
    c.ready = true;
    c.send("u3ve:state", { ok: true });
    eq(targetOrigin, "https://cdn.example");
    c.destroy();
    global.location = oldLocation;
  });
  check("csv numeric", () => {
    const m = U.Data.fromCSV("x,a,b\n1,2,3\n2,4,6\n3,6,9", { id: "t", title: "T" });
    eq(m.data.x, [1, 2, 3], "x");
    eq(m.data.series.map(s => s.label), ["a", "b"], "labels");
    eq(m.domain.x, [1, 3], "domain.x");
  });
  check("csv categorical", () => {
    const m = U.Data.fromCSV("month,revenue\nJan,10\nFeb,12\nMar,15", { id: "c" });
    eq(m.data.x, [0, 1, 2], "indexed x");
    eq(m.data.xLabels, ["Jan", "Feb", "Mar"], "xLabels");
  });
  check("csv decimal comma", () => {
    const m = U.Data.fromCSV("x;a;b\n1;1,5;2,5\n2;3,5;4,5\n3;5,5;6,5", { id: "dc" });
    eq(m.data.x, [1, 2, 3], "x");
    eq(m.data.series[0].data, [1.5, 3.5, 5.5], "a");
    eq(m.data.series[1].data, [2.5, 4.5, 6.5], "b");
  });
  check("rows objects", () => {
    const m = U.Data.fromRows([{ t: 1, a: 2, b: 3 }, { t: 2, a: 4, b: 5 }], { x: "t" });
    eq(m.data.x, [1, 2], "x");
    eq(m.data.series.map(s => s.label), ["a", "b"], "labels");
  });
  check("series object", () => {
    const m = U.Data.fromSeries({ x: [1, 2, 3], series: [{ label: "a", data: [1, 4, 9] }] });
    eq(m.data.series[0].data, [1, 4, 9], "data");
    eq(m.domain.x, [1, 3], "domain.x");
  });
  check("json rows", () => {
    const m = U.Data.fromJSON({ rows: [{ x: 1, y: 2 }, { x: 2, y: 4 }] });
    eq(m.data.series[0].label, "y", "series");
  });
  check("validation", () => {
    eq(U.Data.validateModel({ id: "bad", family: "data", data: { x: [1], series: [] } }).ok, false, "short data");
    eq(U.Data.validateModel({ id: "ok", family: "data", data: { x: [1, 2], series: [{ label: "y", data: [3, 4] }] } }).ok, true, "valid");
  });
  check("normalize nodes", () => {
    const m = U.Data.normalizeModel({ id: "n", family: "data", data: { x: [1, 2], series: [{ label: "y", data: [3, 4] }] }, node: "sales" });
    eq(m.nodes, ["sales"], "nodes");
    eq(m.version, "1.0", "version");
  });
  try {
    const old = global.fetch;
    global.fetch = () => Promise.resolve({ ok: true, headers: { get: () => "text/csv" }, text: () => Promise.resolve("x,y\n1,2\n2,4") });
    const m = await U.Data.fromURL("data.csv");
    eq(m.data.x, [1, 2], "url x");
    global.fetch = old;
    ok++;
  } catch (e) { fail++; console.error(`FAIL url adapter: ${e.message}`); }

  const prepared = await U.Universal.prepare({
    modelsMode: "replace",
    locale: "ru",
    start: { basis: { x: "param:solarCap", y: "time", z: "out:gas" }, grid: { nx: 21, ny: 9, chart: 81 } },
    models: [{ id: "formula", family: "explicit", title: "F", exprs: { z: "x+y" }, domain: { x: [-1, 1], y: [-1, 1] } }],
    datasets: [
      { id: "sales", title: "Sales", node: "sales", source: { type: "csv", text: "m,v\n1,10\n2,20" }, mapping: { x: "m" } },
      { id: "ops", title: "Ops", node: "ops", source: { type: "json", json: { x: [1, 2], series: [{ label: "load", data: [3, 4] }] } } }
    ]
  });
  check("prepare models", () => eq(prepared.models.map(m => m.id), ["formula", "sales", "ops"], "models"));
  check("prepare strips datasets", () => eq("datasets" in prepared, false, "datasets key"));
  check("prepare locale", () => eq(prepared.locale, "ru", "locale"));
  check("prepare basis", () => eq(prepared.start.basis.x, "param:solarCap", "basis x"));
  check("prepare grid", () => eq(prepared.start.grid.nx, 21, "grid nx"));
  check("prepare nodes", () => {
    eq(prepared.models[1].nodes, ["sales"], "sales node");
    eq(prepared.models[2].nodes, ["ops"], "ops node");
  });

  if (fail) {
    console.error(`UNIVERSAL CHECK FAILED · ok ${ok} fail ${fail}`);
    process.exit(1);
  }
  console.log(`UNIVERSAL CHECK PASSED · ${ok} checks`);
}

main().catch(e => { console.error("UNIVERSAL CHECK FAILED:", e.message); process.exit(1); });
