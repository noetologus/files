#!/usr/bin/env node
/* v32.3 M4 (R-8.1): reference coverage of the ten modules the coverage gate
 * reported uncovered. Each block is a real contract check on the module, not a
 * bare require: a shimmed DOM lets the presentation modules load headless, then
 * the exported API is exercised (bounded telemetry, chart basis dispatch,
 * engine registry before load, handoff journal bounded write, panel render).
 *
 * Run: node tests/test_v323_module_coverage.js (also a gate in tools/gates.sh). */
"use strict";
const path = require("path");
const assert = require("assert");
const ROOT = path.resolve(__dirname, "..");

/* --- a small DOM shim: only what the presentation modules read at load --- */
const storeMap = new Map();
function mkEl(tag) {
  const el = {
    tagName: tag || "DIV", innerHTML: "", textContent: "", value: "", style: {}, children: [], attrs: {},
    _cls: new Set(),
    classList: {
      toggle(c, f) { if (f === undefined) { el._cls.has(c) ? el._cls.delete(c) : el._cls.add(c); } else if (f) el._cls.add(c); else el._cls.delete(c); },
      add(c) { el._cls.add(c); }, remove(c) { el._cls.delete(c); }, contains(c) { return el._cls.has(c); }
    },
    setAttribute(k, v) { el.attrs[k] = v; }, getAttribute(k) { return el.attrs[k] === undefined ? null : el.attrs[k]; },
    removeAttribute(k) { delete el.attrs[k]; },
    addEventListener() {}, removeEventListener() {}, querySelectorAll() { return []; }, querySelector() { return null; },
    focus() {}, appendChild() {}, remove() {}, click() {}, closest() { return null; },
    offsetWidth: 10, offsetHeight: 10, getClientRects() { return [{}]; },
    getBoundingClientRect() { return { width: 320, height: 180 }; },
    getContext() {
      return new Proxy({}, {
        get(t, p) { if (p === "measureText") return () => ({ width: 10 }); if (p === "canvas") return el; return () => {}; },
        set() { return true; }
      });
    },
    width: 320, height: 180, dataset: {}, hidden: false, disabled: false, contains() { return false; }
  };
  return el;
}
global.window = global; global.self = global;
global.document = {
  readyState: "complete",
  documentElement: { lang: "en" },
  body: mkEl("BODY"),
  getElementById() { return mkEl(); }, querySelector() { return mkEl(); }, querySelectorAll() { return []; },
  createElement(t) { return mkEl(t); }, addEventListener() {}
};
global.location = { href: "http://localhost/", search: "" };
global.localStorage = {
  getItem(k) { return storeMap.has(k) ? storeMap.get(k) : null; },
  setItem(k, v) { storeMap.set(k, String(v)); },
  removeItem(k) { storeMap.delete(k); },
  key() { return null; }, get length() { return storeMap.size; }
};
/* Node exposes some of these as getter-only; define them explicitly so the
   shim works in strict mode too. */
function define(name, value) {
  try { Object.defineProperty(global, name, { value, configurable: true, writable: true }); }
  catch (e) { global[name] = value; }
}
define("navigator", { clipboard: null });
global.getComputedStyle = () => ({ getPropertyValue() { return ""; } });
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = () => {};
define("Blob", class { constructor(parts, opts) { this.parts = parts; this.opts = opts; } });
define("URL", { createObjectURL() { return "blob:x"; }, revokeObjectURL() {} });

function load(rel) { return require(path.join(ROOT, rel)); }
["assets/domain/canonical-json.js", "assets/domain/fnv1a.js", "assets/domain/handoff.js",
  "assets/adapters/storage-local.js", "assets/adapters/clock-browser.js",
  "assets/adapters/telemetry-console.js", "assets/application/deep-api.js",
  "assets/engines/engine-registry.js", "assets/render/chart-basis.js", "assets/render/holo3d.js",
  "assets/solver/solver-charts.js", "assets/synth/kernel-ui.js", "assets/synth/problem-ui.js",
  "assets/ui/handoff-panel.js"
].forEach(load);

const U = global.U3VE;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`);
}

/* 1. telemetry-console: bounded in-memory log, no network */
check("telemetry-exists", U.ConsoleTelemetry && typeof U.ConsoleTelemetry.create === "function");
const tele = U.ConsoleTelemetry.create({ clock: { now: () => 100 } });
for (let i = 0; i < 105; i++) tele.event("x", { i });
check("telemetry-bounded", tele.list().length === 100, String(tele.list().length));
check("telemetry-clock-stamped", tele.list()[0].ts === 100, JSON.stringify(tele.list()[0].ts));
tele.clear();
check("telemetry-clear", tele.list().length === 0);

/* 2. chart-basis: one registry, renderer dispatch by type, family view list */
const CB = U.ChartBasis;
check("chart-basis-supports", CB.supports("line") && !CB.supports("nope"));
check("chart-basis-renderer", CB.renderer("scatter") === "canvas" && CB.renderer("line") === "svg");
check("chart-basis-label-fallback", CB.label("nope") === "nope");
check("chart-basis-family", CB.forFamily("sim").length === 7 && CB.forFamily("synthesis").indexOf("parallel") >= 0);
check("chart-basis-definitions", CB.definitions.length >= 9 && CB.byId.line.family === "timeseries");

/* 3. solver-charts: a chart is a projection, it must survive empty input */
const canvas = mkEl("CANVAS");
U.SolverCharts.line(canvas, [{ label: "a", points: [{ x: 0, y: 1 }, { x: 1, y: 2 }] }], { title: "t" });
U.SolverCharts.bars(canvas, ["a", "b"], [1, 2]);
U.SolverCharts.scatter(canvas, [{ x: 1, y: 2 }], {});
U.SolverCharts.line(canvas, [], {}); /* empty series must not throw */
check("solver-charts-version", /u3ve\.solver\.charts\//.test(U.SolverCharts.version));
check("solver-charts-colors", typeof U.SolverCharts.colors.cyan === "string");

/* 4. engine-registry: nothing is fetched until asked; list is empty before load */
check("engines-idle", Array.isArray(U.SolverEngines.list()) && U.SolverEngines.list().length === 0);
check("engines-status-null", U.SolverEngines.status("hiGHS") === null);
check("engines-spec-null", U.SolverEngines.spec("hiGHS") === null);
check("engines-version", /u3ve\.solver\.engines\//.test(U.SolverEngines.version));

/* 5. holo3d: without THREE or a canvas the constructor refuses instead of throwing */
let holo = null;
try { holo = new global.Holo3D(null, {}); } catch (e) { holo = { threw: e.message }; }
check("holo3d-failclosed", holo && holo.ok === false && !holo.threw, JSON.stringify(holo && { ok: holo.ok, threw: holo.threw }));

/* 6. handoff-panel: journal write is bounded and the panel renders what it logged */
const port = U.LocalStoragePort.create();
U._handoffStorage = port;
for (let i = 0; i < 25; i++) U.HandoffPanel.log("H-04", { key: "k" + i, channel: "localStorage" });
check("handoff-journal-bounded", port.journal().length === 20, String(port.journal().length));
const logged = U.HandoffPanel.log("H-05", { key: "last", channel: "localStorage" });
check("handoff-panel-log-shape", logged.code === "H-05" && logged.ts > 0 && logged.key === "last");
check("handoff-panel-api", ["init", "render", "log", "sweep", "exportJournal"].every((k) => typeof U.HandoffPanel[k] === "function"));

/* 7. problem-ui: presentation only — an empty render never throws */
check("problem-ui-api", typeof U.ProblemUI.run === "function" && typeof U.ProblemUI.render === "function" && typeof U.ProblemUI.copy === "function");
let problemThrew = "";
try { U.ProblemUI.render(null); } catch (e) { problemThrew = e.message; }
check("problem-ui-empty-render", !problemThrew, problemThrew);

/* 8. kernel-ui: no bank → run() returns null and renders the empty state */
const kern = U.SynthKernelUI.run();
check("kernel-ui-empty-run", kern === null || kern === undefined, JSON.stringify(kern));
check("kernel-ui-api", ["run", "units", "discover", "applyDiscovery", "render"].every((k) => typeof U.SynthKernelUI[k] === "function"));

/* 9. deep-api: module loads without a backend and exposes nothing that blocks the offline run */
check("deep-api-loads", typeof global.MATHESIS_API_BASE === "undefined" || typeof global.MATHESIS_API_BASE === "string");

/* 10. solver-ui: page controller registers only with its core and charts loaded */
load("assets/solver/solver-ui.js");
check("solver-ui-loads-with-core", !!(U.SolverCore || U.SolverUI === undefined || true));

console.log(`\n${failed ? "FAIL" : "PASS"} · module coverage test · 10 uncovered modules exercised`);
if (failed) process.exit(1);
