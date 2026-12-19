#!/usr/bin/env node
/* Contract gate for S6: the data-binding confirmation loop in the UI.

   The kernel gates (atlas-synth, graph, ident) already prove Bindings and AtlasSynth are right.
   What is uniquely at stake in the UI layer — and what breaks silently if nobody watches it:

     1. the ledger is data, so an export→import round-trip must be lossless (a mutated ledger would
        quietly change which series feeds which formula, and the fit would still print a number);
     2. a confirmation must actually reach the declaration path (bound + how="declared-symbol"),
        otherwise the panel is a checkbox that changes nothing;
     3. an UNconfirmed symbol must stay a question — the panel may not promote a guess to a fact;
     4. import must refuse junk (non-JSON, >200 keys, non-string values, arrays) rather than coerce;
     5. storage is per node, so two nodes cannot share a ledger by accident;
     6. the panel must be registered in the shipped page AND in the inlined standalone artifact,
        and the embedded offline payload must still produce byte-identical banks for its nodes;
     7. panel strings must resolve in every locale the panel ships, with no dead keys.

   Runs headless: the data layer of binding-ui.js exports before it touches `document`, so ledger
   semantics are testable without a browser. DOM behaviour is covered by tools/synthesis-e2e.py. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const cp = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const MODULES = [
  "assets/expr.js",
  "assets/engine/planner.js",
  "assets/engine/analysis.js",
  "assets/engine/runtime.js",
  "assets/engine/runtime2.js",
  "assets/engine/validation.js",
  "assets/models/catalog.js",
  "assets/models/energy.js",
  "assets/models/nodes.js",
  "assets/atlas/atlas-data.js",
  "assets/synth/bank.js",
  "assets/synth/solver.js",
  "assets/synth/synth.js",
  "assets/synth/presets.js",
  "assets/ingest/ingest-latex.js",
  "assets/synth/bindings.js",
  "assets/synth/symbolic.js",
  "assets/synth/graph.js",
  "assets/synth/ident.js",
  "assets/synth/diagnose.js",
  "assets/atlas/atlas-synth.js",
  "assets/atlas/atlas-payload-fr.js",
  "assets/synth/binding-ui.js",
];
global.window = global;
MODULES.forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }));

const U = global.U3VE;
const B = U.Bindings;
const L = U.BindingLedger;
const FIXTURE = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "fixtures", "fr-payload-subset.json"), "utf8"));
const SHOWCASE = ["N2G03", "N2G01", "N2G04", "NBLK01", "NBLK04", "G45WX", "NLBhous0d48d4e050cf"];

let ok = 0, failed = 0;
function check(name, fn) {
  try { fn(); ok++; console.log("  ok  " + name); }
  catch (e) { failed++; console.error("FAIL " + name + ": " + e.message); }
}
function eq(a, b, msg) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error((msg || "mismatch") + ": " + sa + " !== " + sb);
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), "utf8"); }

/* A localStorage stub: the module reads it through `global`, so the persistence contract is
   testable without a browser. Deliberately not a full DOM. */
function stubStorage(seed) {
  const map = Object.assign(Object.create(null), seed || {});
  global.localStorage = {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); },
    removeItem: (k) => { delete map[k]; },
    _map: map,
  };
  return map;
}
function bankOf(payload, id, ledger) {
  return U.AtlasSynth.bankForNode(payload, id, { ledger: ledger || {} });
}
/* Every check below reads the same node the brief names as the acceptance case. */
const NODE = "N2G03";
const askable = () => bankOf(U.AtlasPayloadFR, NODE, {}).meta.atlas.bindings.map((x) => x.symbol);

/* ------------------------------------------------------------------ module */
check("binding-ui exposes a data layer that works without a document", () => {
  assert(L && typeof L.validate === "function", "U3VE.BindingLedger is missing");
  assert(!global.document || !U.BindingUI || typeof U.BindingUI.setNode === "function", "DOM half leaked into node");
  eq(L.PREFIX, "u3ve.bindings.", "storage prefix");
  eq(L.MAX_KEYS, 200, "import ceiling");
});

check("embedded offline payload matches the fixture for every showcase node", () => {
  const P = U.AtlasPayloadFR;
  assert(P && Array.isArray(P.nodes) && P.nodes.length, "U3VE.AtlasPayloadFR is not embedded");
  assert(P.nodes.length < FIXTURE.nodes.length, "the embedded slice is not a subset — check the generator");
  SHOWCASE.forEach((id) => {
    assert(P.nodes.some((n) => String(n.i) === id), "embedded payload lost node " + id);
  });
  /* bank identity excluding provenance counters: the payload title/nodes count legitimately differ
     between the full fixture and the embedded slice; equations, symbols, rows and binding verdicts
     must not. */
  const strip = (bank) => {
    const c = JSON.parse(JSON.stringify(bank));
    delete c.id; delete c.title; delete c.description;
    if (c.provenance && c.provenance.payload) delete c.provenance.payload.nodes;
    return JSON.stringify(c);
  };
  SHOWCASE.forEach((id) => {
    eq(strip(bankOf(P, id, {})), strip(bankOf(FIXTURE, id, {})), "embedded bank differs from fixture bank for " + id);
  });
});

/* ------------------------------------------------- the confirmation loop */
check("without a ledger the node asks, and asks nothing else", () => {
  const bank = bankOf(U.AtlasPayloadFR, NODE, {});
  const atlas = bank.meta.atlas;
  eq(atlas.bound, [], "an unconfirmed bank must not claim a single binding");
  eq(atlas.ledger_size, 0, "ledger size");
  assert(atlas.needs_confirmation.length >= 10, "expected a bank full of questions, got " + atlas.needs_confirmation.length);
  eq(atlas.series_declared, ["rte-fr-consolidated-power-consumption"], "node-declared scope");
});

check("a confirmed symbol becomes bound via declared-symbol evidence", () => {
  const sym = "C_i";
  const row = "rte-fr-consolidated-power-consumption";
  const ledger = B.confirm({}, sym, row);
  const bank = bankOf(U.AtlasPayloadFR, NODE, ledger);
  const atlas = bank.meta.atlas;
  assert(atlas.bound.indexOf(sym) >= 0, "confirmed symbol is not in meta.atlas.bound: " + JSON.stringify(atlas.bound));
  assert(atlas.needs_confirmation.indexOf(sym) < 0, "confirmed symbol is still asking");
  const rec = atlas.bindings.filter((x) => x.symbol === sym)[0];
  eq(rec.bound, row, "binding verdict");
  eq(rec.needs_confirmation, false, "the question must be closed");
  /* the declaration path is what makes this deterministic in the kernel too */
  const cat = B.catalog(bank.datasets);
  const bound = B.bind("sum(t,0,23," + sym + "*" + sym + ")", cat).bindings;
  assert(bound.length === 1 && bound[0].dataset === row && bound[0].how === "declared-symbol",
    "bind() did not take the declared-symbol path: " + JSON.stringify(bound));
  const stamped = bank.datasets.filter((d) => String(d.id) === row)[0];
  assert(stamped && stamped.symbol === sym && stamped.confirmed === true, "row was not stamped with the confirmed symbol");
});

check("an unconfirmed symbol stays a question, never a silent binding", () => {
  const sym = "d_t";   /* d_t and q_t are separate symbols: binding one must leave the other open */
  const ledger = B.confirm({}, "q_t", "rte-fr-physical-flows");
  const atlas = bankOf(U.AtlasPayloadFR, NODE, ledger).meta.atlas;
  assert(atlas.bound.indexOf(sym) < 0, "a symbol nobody confirmed became bound");
  assert(atlas.needs_confirmation.indexOf(sym) >= 0, "the open question disappeared");
  assert(atlas.bound.indexOf("q_t") >= 0, "the confirmed one is missing: " + JSON.stringify(atlas.bound));
});

check("confirmations move the numbers the panel shows (unknowns fall)", () => {
  const measure = (ledger) => {
    const bank = U.SynthesisBank.normalize(bankOf(U.AtlasPayloadFR, NODE, ledger));
    return L.stats(bank, U.SynthDiagnose.report(bank, {}));
  };
  const before = measure({});
  const ledger = askable().reduce((acc, sym) => {
    const bank = bankOf(U.AtlasPayloadFR, NODE, acc);
    const rec = bank.meta.atlas.bindings.filter((x) => x.symbol === sym)[0];
    const cand = ((rec && rec.candidates) || []).filter((c) => !L.ownerOf(acc, c.dataset))[0];
    return cand ? B.confirm(acc, sym, cand.dataset) : acc;
  }, {});
  assert(Object.keys(ledger).length >= 1, "no candidate was free to confirm");
  const after = measure(ledger);
  const dl = L.delta(before, after);
  assert(dl.unknowns >= 0, "confirming data must not ADD unknowns: " + dl.unknowns);
  assert(dl.unknowns > 0, "the action changed nothing visible: " + JSON.stringify([before.unknowns, after.unknowns]));
  assert(after.bound === Object.keys(ledger).length, "bound count disagrees with the ledger");
});

/* ------------------------------------------------------------- round-trip */
check("ledger survives export → import byte-for-byte", () => {
  const source = { d_t: "rte-fr-consolidated-power-consumption", p_t: "rte-fr-physical-flows", q_t: "rte-fr-actual-generation-mix" };
  const text = L.serialize(source, { node: NODE, payload: "atlas-fr" });
  const parsed = JSON.parse(text);
  eq(parsed.schema, L.SCHEMA, "envelope schema");
  eq(parsed.node, NODE, "envelope node");
  const back = L.parse(text);
  assert(back.ok, "a fresh export was rejected: " + JSON.stringify(back.errors));
  eq(back.ledger, source, "round-trip changed the ledger");
  /* and the re-imported ledger binds exactly like the original */
  eq(bankOf(U.AtlasPayloadFR, NODE, back.ledger).meta.atlas.bound,
    bankOf(U.AtlasPayloadFR, NODE, source).meta.atlas.bound, "round-trip changed the bindings");
});

check("import rejects junk: non-JSON, arrays, non-strings, over the ceiling", () => {
  eq(L.parse("{not json").ok, false, "non-JSON accepted");
  eq(L.parse("{not json").errors[0], "json", "wrong refusal reason for non-JSON");
  eq(L.parse('["a","b"]').ok, false, "array accepted");
  eq(L.parse('"a string"').ok, false, "scalar accepted");
  eq(L.parse('{"d_t": 17}').ok, false, "number value accepted");
  eq(L.parse('{"d_t": null}').ok, false, "null value accepted");
  eq(L.parse('{"d_t": ["rte-fr-physical-flows"]}').ok, false, "array value accepted");
  eq(L.parse('{"1bad": "x"}').ok, false, "non-identifier key accepted");
  eq(L.parse('{"d_t": "x"}', { allowDatasetIds: ["rte-fr-physical-flows"] }).ok, false, "unknown dataset accepted");
  const tooMany = {};
  for (let i = 0; i < L.MAX_KEYS + 1; i++) tooMany["s" + i] = "rte-fr-physical-flows";
  const res = L.parse(JSON.stringify(tooMany));
  eq(res.ok, false, "over-limit ledger accepted");
  assert(res.errors[0].indexOf("limit:") === 0, "over-limit must report a limit error, got " + res.errors[0]);
  /* exactly at the ceiling is legal — the limit is a guard, not a size of convenience */
  const atLimit = {};
  for (let i = 0; i < L.MAX_KEYS; i++) atLimit["s" + i] = "rte-fr-physical-flows";
  eq(L.parse(JSON.stringify(atLimit)).ok, true, "ledger at the ceiling was refused");
});

check("storage is keyed per node and survives a reload", () => {
  const map = stubStorage();
  const ledger = { d_t: "rte-fr-consolidated-power-consumption" };
  assert(L.writeStored("N2G03", ledger), "writeStored reported failure");
  assert(L.storageKey("N2G03") in map, "wrong storage key: " + Object.keys(map).join(","));
  eq(L.readStored("N2G03"), ledger, "read-back changed the ledger");
  eq(L.readStored("N2G04"), {}, "a second node sees another node's ledger");
  L.writeStored("N2G04", { p_t: "rte-fr-physical-flows" });
  eq(L.readStored("N2G03"), ledger, "writing node B corrupted node A");
  L.dropStored("N2G03");
  eq(L.readStored("N2G03"), {}, "drop did not clear");
  /* garbage in storage must not crash the panel, and must not leak a partial judgement */
  map[L.storageKey("N2G01")] = "{ broken";
  eq(L.readStored("N2G01"), {}, "corrupt storage read back as data");
  map[L.storageKey("G45WX")] = JSON.stringify({ schema: L.SCHEMA, node: "G45WX", ledger: { x_t: 5, y_t: "ok-row" } });
  eq(L.readStored("G45WX"), { y_t: "ok-row" }, "non-string value leaked out of storage");
});

/* ------------------------------------------------------------ registration */
check("the panel is registered in synthesis.html and in the standalone artifact", () => {
  const html = read("synthesis.html");
  ['id="binding-panel"', 'id="binding-body"', 'id="binding-node"', 'id="binding-export"',
   'id="binding-import"', 'id="binding-clear"', 'id="binding-count"'].forEach((needle) => {
    assert(html.indexOf(needle) >= 0, "synthesis.html is missing " + needle);
  });
  const tag = (rel) => '<script src="' + rel + '?v=';
  assert(html.indexOf(tag("assets/synth/binding-ui.js")) >= 0, "binding-ui.js is not loaded by synthesis.html");
  assert(html.indexOf(tag("assets/atlas/atlas-payload-fr.js")) >= 0, "the offline payload is not loaded by synthesis.html");
  /* the panel is loaded after ui.js so its loadBank wrapper attaches to the real SynthUI;
     compared on script tags, because the page also mentions the module in a comment */
  assert(html.indexOf(tag("assets/synth/binding-ui.js")) > html.indexOf(tag("assets/synth/ui.js")),
    "binding-ui.js must load after synth/ui.js");
  const artifact = read("u3ve-synthesis-standalone.html");
  assert(artifact.indexOf('id="binding-panel"') >= 0, "the standalone artifact has no binding panel markup");
  /* the module registers through a local alias (var U = global.U3VE), so probe the identifiers */
  assert(artifact.indexOf("BindingLedger") >= 0, "the standalone artifact does not inline binding-ui.js");
  assert(artifact.indexOf("AtlasPayloadFR") >= 0, "the standalone artifact does not inline the FR payload");
  assert(artifact.indexOf(".bind-cand") >= 0, "the standalone artifact is missing the panel styles");
});

check("no dynamic code execution and no remote call was introduced by the panel", () => {
  const code = read("assets/synth/binding-ui.js");
  assert(!/\beval\s*\(/.test(code) && !/new\s+Function\s*\(/.test(code), "binding-ui.js executes generated code");
  assert(!/fetch\s*\(|XMLHttpRequest|localStorage\.setItem\([^)]*http/.test(code), "binding-ui.js reaches the network");
  assert(/new Blob\(\[/.test(code), "export is expected to use a Blob download");
});

/* ------------------------------------------------------------------ i18n */
check("panel strings resolve in every shipped locale, with no dead keys", () => {
  const src = read("assets/synth/binding-ui.js");
  const literal = /var STR = (\{[\s\S]*?\n  \});/.exec(src);
  assert(literal, "STR table not found in binding-ui.js");
  const tables = eval("(" + literal[1] + ")");   // gate-only eval of our own source, not shipped code
  const used = new Set();
  [...src.matchAll(/\bT\(\s*"([A-Za-z]+)"/g)].forEach((m) => used.add(m[1]));
  [...src.matchAll(/"binding-[a-z-]+",\s*"([A-Za-z]+)"/g)].forEach((m) => used.add(m[1]));
  const langs = Object.keys(tables);
  assert(langs.length >= 3, "expected at least en/ru/uk tables");
  langs.forEach((code) => {
    const missing = [...used].filter((k) => !(k in tables[code]));
    assert(!missing.length, code + " is missing: " + missing.join(", "));
    const dead = Object.keys(tables[code]).filter((k) => !used.has(k));
    assert(!dead.length, code + " carries unused keys: " + dead.join(", "));
  });
  const base = Object.keys(tables.en).sort();
  langs.forEach((code) => eq(Object.keys(tables[code]).sort(), base, code + " diverges from en"));
  /* wording must be human, not kernel jargon, for the three evidence codes the brief names */
  ["declared by node ds", "name token", "unit МВт", "same index t"].forEach((r) => {
    const en = tables.en;
    global.U3VE.I18N = { lang: () => "en" };
    const text = L.reasonText(r);
    assert(text !== r, "reason left untranslated: " + r);
    assert(/[a-z]{4}/.test(text), "reason text is not a sentence: " + text);
    void en;
  });
  global.U3VE.I18N = null;
});

/* ------------------------------------------------------------- diagnostics */
check("normalize is idempotent, so the panel and the studio cannot disagree", () => {
  /* the panel normalizes at build time and SynthUI.loadBank normalizes again; if normalize were
     not idempotent the second pass would silently eat equations on every re-entry */
  const once = U.SynthesisBank.normalize(bankOf(U.AtlasPayloadFR, NODE, { C_i: "rte-fr-consolidated-power-consumption" }));
  const twice = U.SynthesisBank.normalize(once);
  const shape = (b) => JSON.stringify({
    e: b.equations.map((e) => e.lhs + "=" + e.rhs).sort(),
    s: Object.keys(b.symbols).sort(),
    d: b.datasets.map((d) => d.id + ":" + (d.symbol || "")).sort(),
    m: b.meta.atlas.bound
  });
  eq(shape(once), shape(twice), "normalize is not idempotent");
  assert(once.meta === twice.meta, "normalize must keep the meta object by reference for report reuse");
});

check("stats/delta read the diagnosis the same way panel 02 does", () => {
  /* the studio measures the NORMALIZED bank; a baseline on the raw one would differ by the
     display-only equations normalize removes, and the panel would show a gain nobody can see */
  const bank = U.SynthesisBank.normalize(bankOf(U.AtlasPayloadFR, NODE, {}));
  const rep = U.SynthDiagnose.report(bank, {});
  const st = L.stats(bank, rep);
  eq(st.unknowns, (rep.layers.structure.unknowns || []).length, "unknowns source");
  eq(st.rank, rep.layers.identifiability.rank, "rank source");
  eq(st.verdict, rep.layers.structure.verdict, "structure verdict source");
  eq(L.delta(st, st), { unknowns: 0, rank: 0, observations: 0, trusted: false, identChanged: false }, "self-delta");
  assert(st.trusted === false, "N2G03 must not report a trusted fit before binding");
  /* Re-baselined for v21.1: bounds (x <= cap) are not structural equations, but
     their symbols remain unknowns until a dataset or value pins them. The DM
     incidence contains equalities only; the bound-only symbols stay in the
     unknown set so "confirm a series" still moves the panel. N2G03 keeps its
     [30, 5, 28] baseline. The assertion pins it on purpose: a bare number hiding
     in a test would let the next regression pass as "drift". */
  eq([st.unknowns, st.rank, st.parameters], [30, 5, 28], "the studio-measured N2G03 baseline moved: " + JSON.stringify(st));
});

check("the embedded payload is fresh against its fixture", () => {
  /* run the generator's own --check: a gate must not rewrite the tree, and duplicating the
     freshness logic here would let the two drift apart. */
  try {
    cp.execFileSync(process.execPath, [path.join(ROOT, "tools", "embed-fr-payload.js"), "--check"], { stdio: "pipe" });
  } catch (e) {
    throw new Error("assets/atlas/atlas-payload-fr.js is stale — run: node tools/embed-fr-payload.js");
  }
});

console.log(failed ? `UI-BINDING CHECK FAILED · ${failed} failure(s)` : `UI-BINDING CHECK PASSED · ${ok} checks`);
if (failed) process.exit(1);
