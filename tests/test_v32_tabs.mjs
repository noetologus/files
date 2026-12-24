/* v32.2: the studio pages carry tabs, and the handoff tab is where the data
   actually moves. These checks cover three things that used to be asserted
   nowhere: the tab markup agrees with itself, the transfer buttons exist on both
   ends, and a bank can travel Synthesis → Solver and back as sealed envelopes. */
import { createRequire } from "module";
import fs from "fs";
import path from "path";
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const memory = () => {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    get length() { return data.size; },
    key: (i) => [...data.keys()][i]
  };
};
globalThis.localStorage = memory();
const H = require("../tools/lib/workbench.js");
const U = H.load();

let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };

// --- 1. tab state, pure ------------------------------------------------------
const ids = ["bank", "model", "view", "handoff"];
check("tabs-resolve-known", U.Tabs.resolve(ids, "view") === "view");
check("tabs-resolve-falls-back", U.Tabs.resolve(ids, "nope") === "bank", U.Tabs.resolve(ids, "nope"));
check("tabs-step-wraps-right", U.Tabs.step(ids, "handoff", 1) === "bank");
check("tabs-step-wraps-left", U.Tabs.step(ids, "bank", -1) === "handoff");
check("tabs-tokens-split", JSON.stringify(U.Tabs.tokens("run evidence")) === '["run","evidence"]');
check("tabs-panel-answers-two", U.Tabs.visible("run evidence", "evidence") && U.Tabs.visible("run evidence", "run") && !U.Tabs.visible("run evidence", "task"));

// --- 2. markup contract on both pages ---------------------------------------
function tabContract(file) {
  const html = fs.readFileSync(path.join(ROOT, file), "utf8");
  const tabs = [...html.matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]);
  const panels = [...html.matchAll(/data-tab-panel="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/).filter(Boolean));
  const selected = [...html.matchAll(/data-tab="([^"]+)"[^>]*aria-selected="true"/g)].map((m) => m[1]);
  const controls = [...html.matchAll(/data-tab="([^"]+)"[^>]*aria-controls="([^"]+)"/g)];
  const pageIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  return {
    html,
    tabs,
    panels,
    selected,
    unique: new Set(tabs).size === tabs.length,
    everyTabHasPanel: tabs.every((t) => panels.includes(t)),
    everyPanelHasTab: panels.every((p) => tabs.includes(p)),
    oneSelected: selected.length === 1 && tabs.includes(selected[0]),
    controlsResolve: controls.length === tabs.length && controls.every(([, , target]) => pageIds.has(target)),
    roleTab: tabs.every((t) => new RegExp(`role="tab"[^>]*data-tab="${t}"`).test(html) || new RegExp(`data-tab="${t}"[^>]*role="tab"`).test(html))
  };
}

for (const [file, minTabs] of [["synthesis.html", 4], ["solver.html", 3]]) {
  const c = tabContract(file);
  check(`${file}-tabs-unique`, c.unique, c.tabs.join(","));
  check(`${file}-tab-count`, c.tabs.length >= minTabs, String(c.tabs.length));
  check(`${file}-every-tab-has-panel`, c.everyTabHasPanel, JSON.stringify(c.panels));
  check(`${file}-every-panel-has-tab`, c.everyPanelHasTab, JSON.stringify(c.panels));
  check(`${file}-one-selected`, c.oneSelected, JSON.stringify(c.selected));
  check(`${file}-aria-controls-resolve`, c.controlsResolve);
  check(`${file}-role-tab`, c.roleTab);
  check(`${file}-loads-tabs-module`, /assets\/tabs\.js/.test(c.html) && /assets\/tabs\.css/.test(c.html));
}

const synth = fs.readFileSync(path.join(ROOT, "synthesis.html"), "utf8");
const solver = fs.readFileSync(path.join(ROOT, "solver.html"), "utf8");
["sy-go-mathesis", "sy-go-solver", "sy-go-stand", "sy-go-import", "sy-go-export", "sy-go-copy", "synth-envelope",
 "sy-target-mathesis", "sy-target-solver", "sy-target-stand"].forEach((id) => {
  check(`synthesis-has-${id}`, synth.includes(`id="${id}"`));
});
["solver-task-accept", "solver-task-import", "solver-task-clear", "solver-task-envelope", "solver-panel-task", "solver-tabs"].forEach((id) => {
  check(`solver-has-${id}`, solver.includes(`id="${id}"`));
});
check("solver-footer-carries-current-version", /Solver Workbench v3[0-9]\./.test(solver), (solver.match(/Solver Workbench v[\d.]+/) || ["none"])[0]);

// --- 3. the data actually moves ---------------------------------------------
const clock = { now: () => 1000 };
const bank = U.SynthesisBank.fromText("P = 10\nQ = P * 2\n");
const sealed = U.Handoff.seal("bank", bank, { clock, origin: { page: "synthesis", action: "send-bank-back" } });
check("seal-bank-ok", sealed.ok === true, sealed.code);
const env = sealed.envelope || {};
check("envelope-carries-contract", !!(env.schema && env.kind === "bank" && env.origin && env.checksum && env.expiresAt && env.envelopeId),
  JSON.stringify({ schema: env.schema, kind: env.kind, checksum: env.checksum }));
check("envelope-expires-in-a-day", env.expiresAt - clock.now() === 24 * 3600, String(env.expiresAt - clock.now()));

const channel = U.TransferLocal.create({ storage: globalThis.localStorage, key: "u3ve.handoff.bank", clock });
check("channel-offer", channel.offer(env).ok === true);
const read = channel.read(clock.now());
check("channel-read-validates-checksum", read.ok === true && read.envelope.checksum === env.checksum, read.code);
check("channel-consume-once", channel.consume().ok === true && channel.read(clock.now()).ok === false, "second read must fail");

const text = U.SolverHandoff.fromBank(bank);
check("solver-text-from-bank", typeof text === "string" && text.length > 0 && /\S/.test(text), text.slice(0, 40));
const offered = U.SolverHandoff.offer(text, { mode: "solve", title: "from test", modelId: bank.id, source: "synthesis" });
check("solver-offer", offered && offered.ok === true, offered && offered.code);
const peeked = U.SolverHandoff.peek();
check("solver-peek-before-run", !!peeked && peeked.text === text, peeked && peeked.schema);
const consumed = U.SolverHandoff.consume();
check("solver-consume-once", !!consumed && consumed.text === text && U.SolverHandoff.peek() === null, "the task must not survive two reads");
check("solver-task-carries-origin", !!consumed && !!consumed.envelope && consumed.envelope.kind === "solver-task",
  consumed && consumed.envelope && consumed.envelope.kind);

const report = U.Handoff.seal("report", { id: "r-1", title: "solver run", journal: [{ op: "solve", verdict: "converged" }] },
  { clock, origin: { page: "solver", action: "return-to-mathesis" } });
check("solver-returns-report", report.ok === true && report.envelope.kind === "report", report.code);

// --- 4. crawl depth is required for both pages ------------------------------
const crawl = fs.readFileSync(path.join(ROOT, "tools", "dead-node-crawl.py"), "utf8");
check("crawl-requires-synthesis-depth", /shallow[\s\S]{0,400}"synthesis\.html"/.test(crawl), "synthesis must reach two states");
check("crawl-requires-solver-depth", /shallow[\s\S]{0,400}"solver\.html"/.test(crawl), "solver must reach two states");

console.log(failed ? `FAIL test_v32_tabs · ${failed} failure(s)` : "PASS test_v32_tabs · 0 failure(s)");
process.exit(failed ? 1 : 0);
