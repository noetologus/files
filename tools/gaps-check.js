#!/usr/bin/env node
/* U3VE gate: the gap census (TZ_V17 §C5) — does the refusal→question layer stay arithmetic, and does it
   stay incapable of lying?   node tools/gaps-check.js

   Two families of assertions, and the second family is the reason this file exists.

   A · Arithmetic closure. The 8 forms must sum to the published corpus, the covered rows must reproduce
       the yield the README publishes (127 before / 153 after the g fixture), spec rows must reproduce 8/69,
       every demand letter must be named in the source verdict it comes from, and every refused letter of
       data/fixtures/fr-index-sets.json must appear as a demand (and vice versa). A prose claim that stops
       matching its own table fails here, not in a review.

   B · Anti-fabrication. This layer must NOT be able to state a yield for an axis nobody sourced. The corpus
       contains the evidence: {t:24} measured twice, once with ISO labels (spec rows 8 → 6, also failing
       ADR-016 §6.6) and once with numeric labels (8 → 78) — same cardinality, only the typing differs. So
       the gate asserts claim=true ONLY for the sourced scenario, and asserts that the fabricated-axis and
       unmeasured combinations refuse to claim. A "convenience" change that lets plan() predict for anything
       turns this gate red, which is the point: the previous defect was not a wrong number, it was a number
       nobody was entitled to print.

   Deterministic, offline, no DOM, no clock, no eval. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const DATA = path.join(ROOT, "data", "gaps", "fr-problem-forms.json");
const FIXTURE = path.join(ROOT, "data", "fixtures", "fr-index-sets.json");
const README = path.join(ROOT, "data", "fixtures", "fr-index-sets.README.md");
const MODULE = path.join(ROOT, "assets", "gaps", "census.js");

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log("  ok  " + name); }
  catch (e) { fail++; console.log("FAIL  " + name + "\n      " + (e && e.message || e)); }
}
function truth(v, m) { if (!v) throw new Error(m || "not true"); }
function is(a, b, m) { if (a !== b) throw new Error((m || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); }

const sandbox = { console, Math, JSON, Number, Object, Array, String, RegExp, Set, Map, Boolean,
  Error, TypeError, isFinite, parseFloat, parseInt };
sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(MODULE, "utf8"), sandbox, { filename: path.relative(ROOT, MODULE) });
const G = sandbox.U3VE && sandbox.U3VE.Gaps;
truth(G && typeof G.census === "function", "assets/gaps/census.js does not export U3VE.Gaps.census");
const D = JSON.parse(fs.readFileSync(DATA, "utf8"));
const CEN = G.census(D);

/* ---------- A · arithmetic closure ---------- */
check("A1 form count and corpus sum close", () => {
  is(D.forms.length, 8, "forms");
  const sum = D.forms.reduce((n, f) => n + f.rows, 0);
  is(sum, D.corpus_rows, "rows must sum to the published corpus");
  is(D.corpus_rows, 311, "corpus size as measured");
});
check("A2 no duplicate form index, no negative size", () => {
  const seen = new Set();
  D.forms.forEach((f) => {
    truth(!seen.has(f.i), "form index repeated: " + f.i);
    seen.add(f.i);
    truth(f.rows > 0, "form " + f.i + " has no rows");
    truth(/^(unknown|LP|MILP|NLP|QP|MIQP|MI\w+)$/.test(f.kind_before), "form " + f.i +
      " kind_before is not a known class: " + f.kind_before);
    is(f.kind_before, f.kind_before, "kind_before present");
  });
});
check("A3 covered rows reproduce the published yield (127 → 153)", () => {
  is(CEN.covered_rows_before, D.measured.covered_rows_before, "before = 156+53+… as published");
  const after = G.plan(D, { g: 1 });
  is(after.covered_rows, D.measured.covered_rows_after, "after g = 56+53+26+18 = 153");
  is(after.forms_with_kind, D.measured.forms_with_kind_after, "forms with a kind after g");
  is(CEN.forms_with_kind_before, D.measured.forms_with_kind_before, "forms with a kind before");
});
check("A4 spec rows reproduce the published 8 → 69", () => {
  is(CEN.spec_rows_before.read, D.measured.spec_rows_read_before, "spec rows before");
  is(CEN.spec_rows_after_g.read, D.measured.spec_rows_read_after_g, "spec rows with g fixture");
  is(CEN.spec_rows_before.unpinned.length, 0, "every form pins a before ratio");
  is(CEN.spec_rows_after_g.unpinned.length, 0, "every form pins an after ratio");
});
check("A5 demand letters are traceable to the source verdict text", () => {
  D.forms.forEach((f) => G.needsOf(f));      // throws if a `needs` letter is absent from verdict
  const letters = CEN.demand.map((d) => d.letter).sort();
  const fromVerdicts = new Set();
  D.forms.forEach((f) => G.needsOf(f).forEach((L) => fromVerdicts.add(L)));
  is(letters.join(","), Array.from(fromVerdicts).sort().join(","), "demand set == needs set");
});
check("A6 demand covers exactly the fixture's refusals", () => {
  const fx = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
  const supplied = Object.keys(fx.sets || {}).sort();
  /* "it" is a FOLDED pair (i and t jointly), so needsOf() expands it and it must not surface as a letter */
  const refused = Object.keys(fx.refused).filter((k) => k !== "it").sort();
  const demanded = CEN.demand.map((d) => d.letter).sort();
  /* The exact relation, which A6 exists to pin:
       demanded  ==  supplied  ∪  refused   (a letter the atlas needs is either given or refused)
     Getting this wrong in either direction is a real defect: demand ⊂ refused would hide a refusal from the
     question list, and demand ⊃ refused would mean the census asks for a letter nobody refused. */
  is(demanded.join(","), supplied.concat(refused).sort().join(","),
    "demanded must equal supplied ∪ refused (supplied=" + supplied + ", refused=" + refused + ")");
  truth(demanded.indexOf("it") < 0, "a folded pair must not surface as a letter");
  truth(supplied.every((k) => demanded.indexOf(k) >= 0), "a supplied set must answer a real demand");
  truth(Array.from(new Set(fx.sets ? Object.keys(fx.sets) : [])).includes("g"), "fixture supplies g");
});
check("A7 joint-need arithmetic: a letter alone converts only single-need forms", () => {
  const map = {};
  CEN.demand.forEach((d) => { map[d.letter] = d; });
  /* g is needed by 3 and 5; form 5 needs g AND ell, form 4 collides on g — so g alone converts only #3 */
  is(map.g.forms.slice().sort().join(","), "3,5", "g is demanded by forms 3 and 5 (form 4 needs t; g only collides there)");
  truth(map.g.unblocks.join(",") === "3", "g alone must unblock only form 3, got " + map.g.unblocks);
  is(map.g.unblocks_rows, 26, "form 3 carries 26 rows");
  /* t is needed by 0,4,7 (7 folded as i+t); t alone converts 0 and 4 — which is exactly why the
     README refuses t: those conversions were measured on a fabricated axis */
  is(map.t.forms.slice().sort().join(","), "0,4,7", "t demanded by 0,4,7");
  truth(map.i.also_needs.length > 0 && map.s.also_needs.length > 0, "joint needs must be reported");
  truth(map.ell.also_needs.indexOf("g") >= 0, "form 5 needs ell together with g");
  is(map.t.unblocks.slice().sort().join(","), "0,4", "t alone converts forms 0 and 4 — which is exactly why it is refused unsourced");
});
check("A8 a demand never double-counts rows across letters", () => {
  const total = CEN.demand.reduce((n, d) => n + d.rows, 0);
  truth(total >= D.corpus_rows, "demands cover at least the corpus");
  CEN.demand.forEach((d) => {
    const recomputed = d.forms.reduce((n, i) => n + D.forms[i].rows, 0);
    is(d.rows, recomputed, "letter " + d.letter + " rows must be the sum of its forms");
  });
});

/* ---------- B · anti-fabrication ---------- */
check("B1 plan claims ONLY for the sourced scenario", () => {
  const g = G.plan(D, { g: 1 });
  truth(g.claim === true, "the g fixture is sourced and must be a claim");
  is(g.covered_rows, 153, "claim carries the measured number");
  const none = G.plan(D, {});
  truth(none.claim === false, "an empty supply must not claim a yield improvement");
});
check("B2 a measured-but-fabricated axis is NOT a claim", () => {
  [["t=24 ISO", { t: 24 }, true], ["g+t", { g: 15, t: 24 }, true], ["invented 1..3",
    { g: 3, t: 3, s: 3, i: 3, ell: 3 }, false]].forEach(([name, sup, degrades]) => {
    const p = G.plan(D, sup);
    truth(p.claim === false, name + " must not be published as a yield claim");
    truth(/UNSOURCED|unmeasured/.test(p.claim_basis), name + " basis must name the reason: " + p.claim_basis);
    if (degrades) truth(p.degrades === true, name + " must be flagged as lowering the reading (§6.6)");
    console.log("      " + name + " → " + p.claim_basis + " · " + p.summary);
  });
});
check("B3 an unmeasured combination refuses without inventing a scenario", () => {
  const p = G.plan(D, { s: 4 });
  truth(p.claim === false && p.scenario === null, "unsupplied combination: no scenario, no claim");
  truth(/unmeasured combination/.test(p.claim_basis), "reason must be the absence of measurement");
  truth(/label formatting/.test(p.claim_reason), "the refusal must explain WHY: " + p.claim_reason.slice(0, 80));
});
check("B4 scenarios are pinned to the README text", () => {
  const readme = fs.readFileSync(README, "utf8");
  truth(D.scenarios.length >= 4, "at least the four measured scenarios");
  D.scenarios.forEach((sc) => {
    const nums = (sc.spec_rows_read || "").replace(/^\d+\s*->\s*/, "");
    truth(!nums || readme.indexOf(nums) >= 0, "scenario row-read " + nums + " must appear in the README");
    truth(/README/.test(sc.source || ""), "scenario must cite its source: " + sc.source);
    truth(typeof sc.sourced === "boolean", "sourced must be explicit, never defaulted");
  });
  const sourced = D.scenarios.filter((x) => x.sourced);
  is(sourced.length, 1, "exactly one sourced scenario exists (the g fixture) — adding one requires new raw evidence");
  truth(JSON.stringify(Object.keys(sourced[0].sets)) === '["g"]', "the sourced scenario is g");
});
check("B5 demand_for classifies t/s/i/ell as unclaimable and g as derived", () => {
  const q = G.demand_for(D);
  is(q.claimable.join(","), "g", "only a raw-record-derived letter may raise yield");
  is(q.not_claimable.slice().sort().join(","), "ell,i,s,t", "the rest are published refusals");
  q.demands.forEach((d) => {
    truth(/derived|invented|unsourceable/.test(d.klass), "class missing for " + d.letter);
    if (d.klass !== "derived") truth(/refusal/.test(d.answer_must_be), d.letter + " must answer with a refusal");
  });
  const t = q.demands.filter((x) => x.letter === "t")[0];
  truth(t.can_degrade === true, "t must carry the measured degradation warning");
  truth(/LOW/i.test(t.degrade_note), "degradation note quotes the measurement: " + t.degrade_note);
});
check("B6 answer validation enforces INV-1/INV-5 and the ordinal rule", () => {
  const good = { key: "g", size: 15, source: "rte__generation_installed_capacities_v1", evidence: "15 production types" };
  is(G.validateAnswer(good, { max_index: D.max_index }).ok, true, "a sourced ordinal answer is accepted");
  const bad = [
    ["no source", { key: "g", size: 15, evidence: "x" }, /source/],
    ["no evidence", { key: "g", size: 15, source: "f" }, /evidence/],
    ["truncation", { key: "i", size: 179, source: "f", evidence: "x" }, /max_index/],
    ["time labels", { key: "t", values: ["00:00", "00:15"], source: "f", evidence: "x" }, /time label/],
    ["non-ordinal", { key: "s", size: 3, representation: "iso", source: "f", evidence: "x" }, /ordinal/],
    ["junk key", { key: "GROSS", size: 3, source: "f", evidence: "x" }, /index letter/]
  ];
  bad.forEach(([name, a, re]) => {
    const r = G.validateAnswer(a, { max_index: D.max_index });
    truth(r.ok === false, name + " must be rejected");
    truth(re.test(r.reason), name + " reason mismatch: " + r.reason);
  });
});
check("B7 ratio() never guesses", () => {
  is(G.ratio("61/61").read, 61, "parses");
  is(G.ratio("2/4").total, 4, "parses total");
  truth(G.ratio("unknown") === null, "unparseable stays null, not 0");
  truth(G.ratio("") === null, "empty stays null");
});
check("B8 the module is inert without data (no silent zero-yield report)", () => {
  const empty = G.census({ forms: [], corpus_rows: 0 });
  is(empty.demand.length, 0, "no forms, no demand");
  truth(/no unsized index demand/.test(empty.summary), "summary must say so: " + empty.summary);
  is(G.census(null).forms_total, 0, "null input must not throw");
  /* and a needs letter absent from the verdict must THROW rather than be dropped */
  let threw = false;
  try { G.needsOf({ i: 99, needs: ["z"], verdict: "needs `q`" }); } catch (e) { threw = true; }
  truth(threw, "an unverifiable demand must throw");
});
check("B9 no clock, no network, no dynamic code in the layer", () => {
  const src = fs.readFileSync(MODULE, "utf8");
  truth(!/Date\.now|new Date|performance\.now/.test(src), "clock use found");
  truth(!/fetch\(|XMLHttpRequest|require\(/.test(src), "network/host use found");
  truth(!/\beval\(|new Function\(/.test(src), "dynamic code found");
});

/* ---------- C · the panel is really shipped (house pattern: registration asserted without a browser) ---------- */
const PAGE = path.join(ROOT, "synthesis.html");
const ARTIFACT = path.join(ROOT, "u3ve-synthesis-standalone.html");
check("C1 the panel is registered statically in the page", () => {
  const html = fs.readFileSync(PAGE, "utf8");
  ["gaps-panel", "gaps-title", "gaps-run", "gaps-copy", "gaps-report", "gaps-status"].forEach((id) =>
    truth(html.indexOf('id="' + id + '"') >= 0, "page is missing id " + id));
  ["assets/gaps/census.js", "assets/gaps/gap-data.js", "assets/gaps/panel.js"].forEach((src) =>
    truth(html.indexOf('<script src="' + src) >= 0, "page does not load " + src));
});
check("C2 the module is reachable (not an orphan no artifact ships)", () => {
  const art = fs.readFileSync(ARTIFACT, "utf8");
  truth(art.indexOf("U.Gaps =") >= 0, "census engine is not inlined in the standalone artifact");
  truth(art.indexOf("U.GapData =") >= 0, "gap data wrapper is not inlined");
  truth(art.indexOf("U.GapPanel =") >= 0, "panel is not inlined");
  truth(art.indexOf('id="gaps-report"') >= 0, "host element missing from the artifact");
});
check("C3 render() prints the demand list and never a fabricated claim", () => {
  const el = (id) => ({ id: id, innerHTML: "", textContent: "", addEventListener: function () {},
    classList: { add: function () {}, remove: function () {} } });
  const hosts = {};
  const doc = { documentElement: { lang: "ru" }, readyState: "complete",
    getElementById: function (id) { return hosts[id] || (hosts[id] = el(id)); },
    addEventListener: function () {} };
  const win = { document: doc, console, Math, JSON, Number, Object, Array, String, RegExp, Set, Map,
    Boolean, Error, TypeError, isFinite, parseFloat, parseInt };
  win.window = win; win.globalThis = win; win.self = win;
  vm.createContext(win);
  ["assets/gaps/census.js", "assets/gaps/gap-data.js", "assets/gaps/panel.js"].forEach((f) =>
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), win, { filename: f }));
  const out = win.U3VE.GapPanel.run();
  truth(out, "panel produced no report");
  const html = hosts["gaps-report"].innerHTML;
  truth(/gaps-table/.test(html), "no demand table rendered");
  ["t", "g", "s", "i", "ell"].forEach((L) =>
    truth(html.indexOf("<code>" + L + "</code>") >= 0, "demand " + L + " missing from the rendered table"));
  /* the claim discipline must survive the view layer: g is derived, the rest are refusals */
  truth(/gaps-derived/.test(html) && /gaps-invented|gaps-unsourceable/.test(html),
    "status classes missing — the view flattened derived and invented together");
  truth(html.indexOf("78") >= 0 || /NOT SOURCED/.test(html),
    "the label-formatting evidence must be visible in the source notes");
  is(hosts["gaps-status"].textContent, "1/5 claimable", "status tag must count claimable demands");
  /* the questionnaire handed to a human must carry the same discipline the engine holds: every
     refused letter asked by name, and the answer format stated (INV-1 lives in the format) */
  const txt = win.U3VE.GapPanel.demandText(win.U3VE.GapPanel.last);
  ["t", "g", "s", "i", "ell"].forEach(function (L) {
    truth(txt.indexOf("`" + L + "`") >= 0, "questionnaire must ask about " + L);
  });
  truth(/ordinal|refusal/i.test(txt), "questionnaire must state the answer format: " + txt.slice(0, 90));
});
check("C4 the view layer stays inert (no fetch, no clock, no eval)", () => {
  ["assets/gaps/panel.js", "assets/gaps/gap-data.js"].forEach((f) => {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    truth(!/Date\.now|new Date|performance\.now/.test(src), f + " uses a clock");
    truth(!/\beval\(|new Function\(/.test(src), f + " uses dynamic code");
  });
  truth(!/fetch\(|XMLHttpRequest/.test(fs.readFileSync(path.join(ROOT, "assets/gaps/panel.js"), "utf8")),
    "panel fetches — the artifact must be offline");
});
check("C5 the wrapper cannot drift from the JSON (France D32 rule)", () => {
  const el = { };
  const win = { console, Math, JSON, Number, Object, Array, String, RegExp, isFinite, parseFloat, parseInt };
  win.window = win; win.globalThis = win; win.self = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gaps/gap-data.js"), "utf8"), win,
    { filename: "assets/gaps/gap-data.js" });
  const viaModule = win.U3VE.GapData.get();
  is(JSON.stringify(viaModule.corpus_rows), JSON.stringify(D.corpus_rows), "corpus_rows drifted");
  is(viaModule.forms.length, D.forms.length, "forms drifted");
  is(JSON.stringify(viaModule.measured), JSON.stringify(D.measured), "measured block drifted");
  truth(win.U3VE.GapData.clone() !== viaModule, "clone() must not hand out the shared object");
});

/* ---------- report ---------- */
console.log("");
console.log("  demand: " + CEN.demand.map((d) =>
  d.letter + " [" + d.forms.map((i) => "#" + i).join("") + "] " + d.rows + " rows, " +
  d.unblocks_rows + " alone").join(" · "));
console.log("  yield : " + CEN.forms_with_kind_before + "/8 forms, " + CEN.covered_rows_before + "/" +
  D.corpus_rows + " rows before · " + D.measured.forms_with_kind_after + "/8, " +
  D.measured.covered_rows_after + " rows with the g fixture · spec rows " +
  CEN.spec_rows_before.read + " → " + CEN.spec_rows_after_g.read);
console.log("  asks  : " + G.asks(CEN).map((a) => a.id + " " + a.value).join(" | "));
if (fail) { console.log("\nGAPS CHECK FAILED · " + fail + " of " + (pass + fail) + " checks"); process.exit(1); }
console.log("\nGAPS CHECK PASSED · " + pass + " checks, 0 failed");
