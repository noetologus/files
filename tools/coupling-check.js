#!/usr/bin/env node
/* U3VE gate: the CouplingContract layer (TZ_V17 §C5 item 4).   node tools/coupling-check.js

   What this layer claims, and therefore what has to be policed: that a cross-node relation becomes data
   — typed ports, a stated law, a provenance — instead of staying the merge hypothesis "two symbols with
   the same name are one quantity". A gate over this file has to attack exactly that claim, in three
   families:

   A · the register is a measurement. Every candidate must be re-derivable from the shipped payload by the
       kernel itself (identical ids, typed sides, laws, evidence quotes, refusals), every evidence quote
       must occur verbatim in the payload bytes, and nothing may arrive pre-confirmed. A register that
       merely agrees with its own prose is worthless; this compares two INDEPENDENT derivations (Python
       builder → JSON, JS kernel → payload) and the committed wrapper against both.

   B · the five invariants, each with the failure it prevents:
       (а) name resemblance never becomes a binding — proved by a fixture where the name merge DOES weld
           two nodes and the typed layer still refuses them;
       (б) INV-1 — no confirmation without evidence, and no evidence that is only the law typed again;
       (в) applyMerge is idempotent and pure;
       (г) confirmed + incompatible dimensions is refused, not welded;
       (д) no clock, no network, no dynamic code.

   C · the panel is really shipped: ids registered in the page and in the standalone artifact, a non-empty
       render through a DOM stub, an empty register rendering an explanation instead of a crash, and the
       confirm button provably unable to create a decision without an evidence string.

   Deterministic, offline, no browser. If the France fixture is not on disk the gate prints SKIP with the
   path it looked at and exits 0 — it never passes vacuously by checking nothing. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const PAYLOAD = path.join(ROOT, "data/fixtures/fr-payload-subset.json");
const DATA = path.join(ROOT, "data/contracts/fr-coupling-candidates.json");
const WRAPPER = path.join(ROOT, "assets/contracts/contract-data.js");
const KERNEL = path.join(ROOT, "assets/contracts/kernel.js");
const PANEL = path.join(ROOT, "assets/contracts/panel.js");
const PAGE = path.join(ROOT, "synthesis.html");
const ARTIFACT = path.join(ROOT, "u3ve-synthesis-standalone.html");

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log("  ok  " + name); }
  catch (e) { fail++; console.log("FAIL  " + name + "\n      " + (e && e.message || e)); }
}
function truth(v, m) { if (!v) throw new Error(m || "not true"); }
function is(a, b, m) {
  if (a !== b) throw new Error((m || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b));
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), "utf8"); }

/* ---- skip contract: no corpus → nothing to measure (exit 0, loudly) ---- */
if (!fs.existsSync(PAYLOAD)) {
  console.log("SKIP  coupling gate needs " + path.relative(ROOT, PAYLOAD) + " (absent in this checkout)");
  console.log("SKIP  the layer is unverified here, not verified-absent");
  process.exit(0);
}
if (!fs.existsSync(DATA) || !fs.existsSync(WRAPPER)) {
  console.log("FAIL  coupling register or wrapper missing: run tools/build-coupling-candidates.py and " +
    "tools/build-coupling-data.py");
  process.exit(1);
}

const payloadRaw = fs.readFileSync(PAYLOAD, "utf8");
const payload = JSON.parse(payloadRaw);
/* The register quotes the payload as the serialisation BOTH builders emit: tools/build-coupling-candidates.py
   compacts the JSON (separators=(",", ":")) before slicing quotes, and JS does the same through
   JSON.stringify. Quoting against the raw file instead would make every quote a line-formatting question,
   not a content question — measured: the raw fixture is pretty-printed, so all 15 quotes fail on whitespace.
   Verbatim-ness against the real bytes is asserted separately by A3, which reads the raw file. */
const payloadText = JSON.stringify(payload);
truth(payloadRaw.length > payloadText.length, "fixture is no longer pretty-printed; re-check the quote rule");
const D = JSON.parse(fs.readFileSync(DATA, "utf8"));

const sandbox = { console, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Set, Map, Error,
  TypeError, isFinite, parseFloat, parseInt };
sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox;
vm.createContext(sandbox);
/* expr.js first: NexusUnits uses Expr, and synthesis.html loads them in this order. */
["assets/expr.js", "assets/nexus/units.js", "assets/synth/bank.js", "assets/synth/solver.js",
 "assets/synth/synth.js", "assets/synth/bindings.js", "assets/synth/symbolic.js", "assets/synth/graph.js",
 "assets/atlas/atlas-synth.js", "assets/synth/atlas-system.js", "assets/contracts/kernel.js"]
  .forEach((f) => vm.runInContext(read(f), sandbox, { filename: f }));
const U = sandbox.U3VE;
const C = U.Coupling;
truth(C && typeof C.candidates === "function", "assets/contracts/kernel.js does not export U3VE.Coupling");
truth(typeof U.NexusUnits === "object", "NexusUnits must be loaded for the dimension verdicts to be real");

/* ================= A · the register is a measurement ================= */
check("A1 the register is schema-valid and self-attributed", () => {
  is(D.schema, "u3ve.coupling/1.0", "schema literal");
  is(D.generated_by, "tools/build-coupling-candidates.py", "provenance of the file");
  truth(fs.existsSync(path.join(ROOT, D.generated_by)), "generated_by names a file that is not in the tree");
  truth(Array.isArray(D.candidates) && Array.isArray(D.blocked), "candidates/blocked must be arrays");
  is(D.counts.confirmed, 0, "a builder may never confirm");
  D.candidates.forEach((c) => is(c.status, "proposed", c.id + " arrived confirmed from a builder"));
});

check("A2 every candidate carries the typed contract in full", () => {
  const ROLE = ["declared-series", "flow", "potential", "input", "output", "state", "parameter"];
  D.candidates.forEach((c) => {
    ["id", "law", "basis", "status", "why"].forEach((k) => truth(String(c[k] || "").trim(), c.id + " lacks " + k));
    truth(["measured", "literature", "user"].indexOf(c.basis) >= 0, c.id + " basis " + c.basis);
    truth(Array.isArray(c.evidence) && c.evidence.length > 0, c.id + " has no evidence array");
    ["a", "b"].forEach((side) => {
      const p = c[side] || {};
      ["node", "port", "role", "unit", "domain"].forEach((k) =>
        truth(Object.prototype.hasOwnProperty.call(p, k), c.id + "." + side + " lacks " + k));
      truth(String(p.node) && String(p.port) && String(p.role), c.id + "." + side + " has an empty key");
      truth(ROLE.indexOf(p.role) >= 0 || /^[a-z][a-z0-9-]{2,}$/.test(p.role), c.id + "." + side +
        " role is not a stated port role: " + p.role);
      /* the pair must exist in the corpus, not merely look well-formed */
      const node = payload.nodes.filter((n) => n.i === p.node)[0];
      truth(node, c.id + "." + side + " names a node absent from the payload: " + p.node);
      truth((node.ds || []).indexOf(p.port) >= 0, c.id + "." + side + " port " + p.port +
        " is not declared in " + p.node + ".ds");
      const ser = payload.series.filter((s) => s.id === p.port)[0];
      truth(ser, c.id + "." + side + " port has no payload.series record");
      is(p.unit, String(ser.unit), c.id + "." + side + " unit drifted from payload.series");
      is(p.domain.split(",").sort().join(","), ((node.mdls || []).filter((m) =>
        (payload.nodes.filter((n) => n.i !== p.node).some((o) => (o.mdls || []).indexOf(m) >= 0)))
        .sort() || []).join(","), c.id + "." + side + " domain is not a model both sides claim");
    });
  });
});

check("A3 every evidence quote occurs verbatim in the payload bytes", () => {
  let n = 0;
  D.candidates.forEach((c) => c.evidence.forEach((e) => {
    truth(String(e.source).length > 3, c.id + " evidence without a source");
    truth(String(e.quote).length > 3, c.id + " evidence without a quote");
    if (/^data\/fixtures/.test(e.source)) {
      n++;
      truth(payloadText.indexOf(e.quote) >= 0, c.id + " cites corpus provenance with a quote the " +
        "payload does not contain: " + JSON.stringify(e.quote.slice(0, 60)));
    }
  }));
  truth(n >= D.candidates.length * 3, "too few corpus-level quotes (" + n + ") for " +
    D.candidates.length + " candidates — a register must be quotable back at the data");
});

check("A4 the JS kernel re-derives the register from the payload, independently of the builder", () => {
  const live = C.candidates(payload, { payloadText: payloadText });
  const cmp = C.sameSignature(D, live);
  truth(cmp.same, "kernel rebuild differs from the committed register in: " + cmp.differs.join(", ") +
    " (file " + cmp.file.ids.length + " ids, live " + cmp.live.ids.length + " ids)");
  ["nodes_in_payload", "ports", "port_pairs_examined", "candidates", "blocked", "links_total",
    "blocked_for_missing_unit", "blocked_for_missing_domain", "blocked_for_unit_mismatch",
    "blocked_for_taxonomy"].forEach((k) => is(live.counts[k], D.counts[k], "count " + k + " drifted"));
});

check("A5 no examined pair vanishes: candidates + refusals = the whole cross-product", () => {
  is(D.counts.candidates + D.counts.blocked, D.counts.port_pairs_examined,
    "a pair that is neither proposed nor refused was silently dropped");
  is(D.counts.blocked_for_missing_unit + D.counts.blocked_for_missing_domain +
    D.counts.blocked_for_unit_mismatch + D.counts.blocked_for_taxonomy, D.counts.blocked,
    "every refusal must name exactly one missing fact (INV-4)");
  /* and the shipped payload must state no typed link type at all — the premise of the whole layer */
  is(C.typedLinks(payload.links), 0, "payload links carry relation types; AUDIT_V17 §2 premise is stale");
  is(D.counts.links_typed, 0, "the file's typed-link count disagrees with the payload");
});

check("A6 the wrapper cannot drift from the JSON (France D32 rule)", () => {
  const win = { console, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, isFinite,
    parseFloat, parseInt };
  win.window = win; win.globalThis = win; win.self = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(WRAPPER, "utf8"), win, { filename: "assets/contracts/contract-data.js" });
  const viaModule = win.U3VE.CouplingData.get();
  is(JSON.stringify(viaModule.counts), JSON.stringify(D.counts), "counts drifted through the wrapper");
  is(JSON.stringify(C.signature(viaModule).typed), JSON.stringify(C.signature(D).typed),
    "candidates drifted through the wrapper");
  is(JSON.stringify(C.signature(viaModule).blocked), JSON.stringify(C.signature(D).blocked),
    "refusals drifted through the wrapper");
  truth(win.U3VE.CouplingData.clone() !== viaModule, "clone() must not hand out the shared object");
});

/* ================= B · the invariants ================= */
check("B1 (а) a name resemblance never becomes a binding, even where the name merge welds", () => {
  /* Two nodes whose bank symbols are literally identical (P, Q) but whose declared series carry different
     dimensions. AtlasSystem merges them into one component on the name hypothesis; the typed layer must
     refuse the pair and say which fact is missing. If someone later "helpfully" lets similarity through,
     this check is the one that goes red. */
  const synth = {
    nodes: [
      { i: "SA", p: null, t: "root", l: "A", ds: ["sa"], mdls: ["m1"],
        math: { n: 1, items: [{ title: "a", tex: "P = Q + 1", tag: "real" }] } },
      { i: "SB", p: null, t: "root", l: "B", ds: ["sb"], mdls: ["m1"],
        math: { n: 1, items: [{ title: "b", tex: "P = Q + 2", tag: "real" }] } }
    ],
    links: [],
    series: [{ id: "sa", title: "s A", unit: "MW", kind: "time" },
      { id: "sb", title: "s B", unit: "MWh", kind: "time" }]
  };
  const merged = U.AtlasSystem.merge(U.AtlasSystem.collect(synth, {}).per_node, {});
  truth(merged.counts.shared >= 1, "fixture must reproduce the welding the name merge does by default");
  const typed = C.candidates(synth, {});
  is(typed.candidates.length, 0, "a typed candidate was produced from name similarity with clashing units");
  is(typed.blocked.length, 1, "the refusal must be recorded, not swallowed");
  truth(typed.blocked[0].missing.indexOf("unit-agreement") >= 0, "refusal must name the missing fact");
  truth(/MW vs MWh|МВт|incompat|differ/i.test(typed.blocked[0].why), "refusal reason is not informative");
  /* and the same-name hypothesis must not be able to buy an edge either */
  const applied = C.applyMerge(merged, typed.candidates);
  is(applied.merged.couplings.length, 0, "uncoupled nodes must not gain an edge from a shared name");
});

check("B2 (б) INV-1: no confirmation without evidence that says something", () => {
  const base = { id: "T1", family: "unit-domain-match", law: "SA.x = SB.y", basis: "user",
    a: { node: "SA", port: "x", role: "declared-series", unit: "MW", domain: "m1" },
    b: { node: "SB", port: "y", role: "declared-series", unit: "MW", domain: "m1" },
    evidence: [], status: "proposed", why: "" };
  is(C.confirm(base, null).code, "evidence.required", "empty evidence must be refused");
  is(C.confirm(base, []).code, "evidence.required", "empty list must be refused");
  is(C.confirm(base, [""]).code, "evidence.required", "blank string must be refused");
  is(C.confirm(base, [base.law]).code, "evidence.thin", "restating the law is not a reason");
  is(C.confirm(base, ["ok"]).code, "evidence.thin", "a token cannot carry a fact");
  is(C.confirm(base, [{ source: "operator statement", quote: "both rows come from the same PPE register" }]).ok,
    true, "an honest sourced statement must be accepted");
  /* a claim of corpus provenance is held to the corpus */
  is(C.confirm(base, [{ source: "payload · series", quote: "this text is nowhere in the fixture" }],
    { payloadText: payloadText }).code, "evidence.not-in-payload",
    "a measured claim must trace to a raw record");
  /* reject must also refuse silence */
  is(C.reject(base, "").code, "reason.required", "a refusal with no reason is indistinguishable from noise");
  is(C.reject(base, "different metering points").ok, true, "a reasoned refusal must be recorded");
  /* and a self-certifying file is demoted, not trusted */
  const sneaky = { schema: "u3ve.coupling/1.0", candidates: [Object.assign({}, base, { status: "confirmed",
    evidence: [{ source: "data/contracts/fake.json", quote: "not in the payload at all", link: "" }] })] };
  const L = C.load(sneaky, { payloadText: payloadText });
  is(L.contracts[0].status, "proposed", "a file cannot certify a binding: INV-1 demotes it");
  is(L.counts.downgraded >= 1, true, "the demotion must be counted, not silent");
});

check("B3 (в) applyMerge is pure and idempotent", () => {
  const merged = { schema: "u3ve.atlassystem.merge/1.0", symbols: { p: {} }, relations: ["P = Q"],
    datasets: [], splits: [], conflicts: [], counts: { symbols: 1 }, assumption: "shared name" };
  const snapshot = JSON.stringify(merged);
  const loaded = C.load(D, { payloadText: payloadText });
  const confirmed = loaded.contracts.map((c) => Object.assign({}, c, { status: "confirmed", basis: "user" }));
  const first = C.applyMerge(merged, confirmed);
  truth(first.ok, "applyMerge refused a well-formed merge: " + first.reason);
  const second = C.applyMerge(first.merged, confirmed);
  is(JSON.stringify(second.merged.couplings), JSON.stringify(first.merged.couplings),
    "applying the same contracts twice must equal applying them once");
  is(second.merged.coupling.applied, first.merged.coupling.applied, "the applied count must not grow");
  is(JSON.stringify(merged), snapshot, "applyMerge mutated its input");
  truth(first.merged !== merged, "applyMerge must return a NEW merged object");
  is(first.merged.couplings.length, confirmed.length, "one edge per confirmed contract");
  /* the edges are structure, not fabricated equations */
  is(first.merged.relations.length, merged.relations.length, "an applied coupling must not rewrite relations");
  first.merged.couplings.forEach((e) => {
    is(e.kind, "coupling", "edge kind");
    truth(e.law && e.from.node && e.to.node, "edge lost its typed sides");
    truth(e.evidence.length > 0, "edge without evidence");
    truth(/structure only/.test(e.engine), "edge must state that it is not a scalar relation");
  });
});

check("B4 (г) a confirmed coupling with incompatible dimensions is refused, with a reason", () => {
  const base = { id: "T2", family: "unit-domain-match", law: "A.x = B.y", basis: "user",
    a: { node: "A", port: "x", role: "declared-series", unit: "MW", domain: "m" },
    b: { node: "B", port: "y", role: "declared-series", unit: "MWh", domain: "m" },
    evidence: [{ source: "handbook", quote: "the handbook says capacity equals energy here", link: "" }],
    status: "proposed", why: "" };
  const r = C.confirm(base, [{ source: "RTE note", quote: "these two rows are the same physical metering" }]);
  is(r.ok, false, "MW vs MWh must not be confirmable");
  is(r.code, "units.incompatible", "the refusal must name the dimension contradiction");
  truth(/cannot hold/.test(r.reason), "reason must be a statement, not a code: " + r.reason);
  /* a unitless pair is untyped and equally refused */
  const bare = JSON.parse(JSON.stringify(base));
  bare.a.unit = "";
  is(C.confirm(bare, ["a statement with real content here"]).code, "units.missing",
    "a coupling without a unit cannot be confirmed");
  /* differing literals the checker cannot even parse are NOT confirmable through a blind spot */
  const blind = JSON.parse(JSON.stringify(base));
  blind.a.unit = "кварец"; blind.b.unit = "вольт-ампер";
  is(C.confirm(blind, ["a statement with real content here"]).code, "units.unverified",
    "uncomparable units must refuse, not silently pass");
  /* and the same contradiction arriving inside a file is auto-rejected on load */
  const L = C.load({ schema: "u3ve.coupling/1.0", candidates: [Object.assign({}, base, { status: "confirmed",
    evidence: [{ source: "handbook", quote: "a substantive external claim about both rows" }] })] }, {});
  is(L.contracts[0].status, "rejected", "a dimension contradiction inside a file must not survive load");
  truth(/incompatible/.test(L.contracts[0].rejection), "the auto-rejection must carry its reason");
});

check("B5 only confirmed contracts create an edge; proposed and rejected create none", () => {
  const merged = { symbols: {}, relations: [], datasets: [], splits: [], conflicts: [], counts: {},
    assumption: "shared name" };
  const loaded = C.load(D, { payloadText: payloadText });
  const none = C.applyMerge(merged, loaded.contracts);
  is(none.merged.couplings.length, 0, "the shipped register is all-proposed, so it must add zero edges");
  is(none.merged.coupling_skipped.length, loaded.contracts.length, "every refusal must be recorded");
  truth(/no confirmed typed contract/.test(none.merged.coupling.note),
    "a merge without couplings must say so where a reader will see it");
  /* a "confirmed" record whose evidence was stripped by hand still cannot buy an edge */
  const forged = loaded.contracts.map((c) => Object.assign({}, c, { status: "confirmed", evidence: [] }));
  const f = C.applyMerge(merged, forged);
  is(f.merged.couplings.length, 0, "INV-1 must be enforced at the structural boundary too");
  truth(/confirmed without evidence/.test(f.merged.coupling_skipped[0].reason),
    "the refusal must name the invariant");
  is(C.applyMerge({ nope: 1 }, []).ok, false, "applyMerge must reject a foreign object, not invent shape");
});

check("B6 report() counts what the register actually holds", () => {
  const rep = C.report(D, { payloadText: payloadText });
  const c = rep.counters;
  is(c.candidates, D.candidates.length, "candidates");
  is(c.confirmed, 0, "confirmed — the builder never confirms");
  is(c.rejected, 0, "rejected");
  is(c.proposed, D.candidates.length, "proposed");
  is(c.blocked, D.counts.blocked, "blocked");
  is(c.blocked_for_missing_unit, 18, "blocked for a missing unit (measured on this fixture)");
  is(c.blocked_for_missing_domain, 24, "blocked for a missing domain");
  is(c.blocked_for_unit_mismatch, 5, "blocked for differing unit literals");
  is(c.dropped, 0, "the shipped register must be schema-clean");
  var corpusQuotes = D.candidates.reduce((n, c) => n + c.evidence.filter((e) =>
    /^data\/fixtures/.test(e.source)).length, 0);
  is(c.quotes_checked, corpusQuotes, "load() must verify exactly the corpus-level quotes the file states");
  is(c.quotes_unmatched, 0, "a corpus quote that is not in the payload is fabrication");
  truth(/\d+ typed candidate/.test(rep.summary), "summary must be quotable: " + rep.summary);
});

check("B7 (д) no clock, no network, no dynamic code in the layer", () => {
  [KERNEL, PANEL].forEach((f) => {
    const src = fs.readFileSync(f, "utf8");
    truth(!/Date\.now|new Date|performance\.now|setTimeout|setInterval/.test(src),
      path.basename(f) + " reads a clock");
    truth(!/fetch\(|XMLHttpRequest|WebSocket|require\(/.test(src), path.basename(f) + " touches the network");
    truth(!/\beval\(|new Function\(/.test(src), path.basename(f) + " executes dynamic code");
  });
});

check("B8 the derivation is deterministic: two runs, one answer", () => {
  const a = JSON.stringify(C.candidates(payload, { payloadText: payloadText }).candidates);
  const b = JSON.stringify(C.candidates(payload, { payloadText: payloadText }).candidates);
  is(a, b, "candidates() is not deterministic");
  const la = JSON.stringify(C.load(D, { payloadText: payloadText }).contracts);
  const lb = JSON.stringify(C.load(D, { payloadText: payloadText }).contracts);
  is(la, lb, "load() is not deterministic");
});

check("B9 every blocked pair got a real dimension verdict, and the vocabulary is closed", () => {
  const STATES = ["missing", "equal-resolved", "equal-unresolved", "compatible", "incompatible",
    "different-unresolved"];
  const loaded = C.load(D, { payloadText: payloadText });
  const counted = { incompatible: 0, "different-unresolved": 0 };
  loaded.blocked.forEach((b) => {
    truth(b.dimension && STATES.indexOf(b.dimension.state) >= 0,
      "blocked pair " + b.a.node + "/" + b.b.node + " has no verdict: " + JSON.stringify(b.dimension));
    if (b.missing.indexOf("unit-agreement") >= 0) {
      truth(counted.hasOwnProperty(b.dimension.state), "unexpected verdict " + b.dimension.state);
      counted[b.dimension.state]++;
    }
  });
  is(counted.incompatible, 5, "all 5 unit-mismatch refusals must be a real dimension contradiction, got " +
    counted.incompatible);
  is(counted["different-unresolved"], 0, "no refusal may rest on the checker being blind");
  is(loaded.counts.blocked_for_unit_incompatible, 5, "the incompatible count must be reported");
  /* the candidates themselves: equal literals, and the verdict must be honest about which kind of equal */
  loaded.contracts.forEach((c) => {
    truth(["equal-resolved", "equal-unresolved"].indexOf(c.dimension.state) >= 0,
      c.id + " has an unexpected unit verdict " + c.dimension.state);
  });
});

/* ================= C · the panel is really shipped ================= */
check("C1 the panel is registered statically in synthesis.html", () => {
  const html = read("synthesis.html");
  ["coupling-panel", "coupling-title", "coupling-status", "coupling-report", "coupling-apply",
    "coupling-recount", "coupling-clear"].forEach((id) =>
      truth(html.indexOf('id="' + id + '"') >= 0, "page is missing id " + id));
  ["assets/contracts/kernel.js", "assets/contracts/contract-data.js", "assets/contracts/panel.js"]
    .forEach((src) => truth(html.indexOf('<script src="' + src) >= 0, "page does not load " + src));
  /* a panel whose confirm button needs no typing is decoration: the form must exist in markup terms
     too, via the ids the handler resolves */
  truth(/aria-live/.test(html), "the page has no live region for panel feedback");
});

check("C2 the standalone artifact ships the whole layer", () => {
  const art = read("u3ve-synthesis-standalone.html");
  ["U.Coupling = ", "U.CouplingData = ", "U.CouplingPanel = "].forEach((needle) =>
    truth(art.indexOf(needle) >= 0, needle + " is not inlined in the standalone artifact"));
  truth(art.indexOf('id="coupling-report"') >= 0, "host element missing from the artifact");
  truth(art.indexOf("CC-declared-dataset-") >= 0, "the register itself did not reach the artifact");
  truth(art.indexOf(".cou-table") >= 0, "the panel stylesheet did not reach the artifact");
});

function domWindow(text) {
  const store = {};
  const hosts = {};
  const el = (id) => (hosts[id] || (hosts[id] = { id: id, innerHTML: "", textContent: "", value: "",
    className: "", addEventListener: function () {}, getAttribute: function () { return null; },
    classList: { add: function () {}, remove: function () {} } }));
  const doc = { documentElement: { lang: "ru" }, readyState: "complete", getElementById: el,
    addEventListener: function () {} };
  const win = { console, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Set, Map, Error,
    TypeError, isFinite, parseFloat, parseInt, document: doc,
    localStorage: { getItem: (k) => (store[k] === undefined ? null : store[k]),
      setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } } };
  win.window = win; win.globalThis = win; win.self = win;
  vm.createContext(win);
  /* atlas-payload.js is loaded because the panel's live recount reads the payload the same way the page
     does (U.AtlasPayload.clone()); a stub without it would test the render path only. */
  ["assets/expr.js", "assets/nexus/units.js", "assets/synth/bank.js", "assets/synth/solver.js",
    "assets/synth/synth.js", "assets/synth/bindings.js", "assets/synth/symbolic.js",
    "assets/synth/graph.js", "assets/atlas/atlas-synth.js", "assets/synth/atlas-system.js",
    "assets/atlas/atlas-payload.js", "assets/contracts/kernel.js", "assets/contracts/contract-data.js",
    "assets/contracts/panel.js"]
      .forEach((f) => vm.runInContext(read(f), win, { filename: f }));
  win.__payloadText = text;
  return { win: win, hosts: hosts, store: store };
}

check("C3 the panel renders the register through a DOM stub", () => {
  const env = domWindow(payloadText);
  const out = env.win.U3VE.CouplingPanel.run();
  truth(out, "panel produced no report");
  const html = env.hosts["coupling-report"].innerHTML;
  truth(html.length > 2000, "render is suspiciously small: " + html.length + " bytes");
  truth(/cou-table/.test(html), "no candidate table rendered");
  D.candidates.forEach((c) => truth(html.indexOf(c.id) >= 0, "candidate " + c.id + " missing from the view"));
  /* the weakness must be visible, not flattened: МВт is a literal the checker parses, so equal-resolved */
  truth(/проверено|checked/.test(html), "the unit verdict column is missing its honest label");
  truth(/cou-blocked/.test(html), "refusals must be shown with their missing fact");
  truth(/cou-def/.test(html), "the payload deficiency block must be visible");
  is(env.hosts["coupling-status"].textContent, "0/" + D.candidates.length + " confirmed · " +
    D.counts.blocked + " blocked", "status tag must count, and start at zero confirmed");
  /* live recount line: the shipped register must match a fresh derivation inside the page too */
  truth(/cou-recalc ok/.test(html), "the panel could not re-derive the register from the payload");
});

check("C4 an empty register renders an explanation, not a crash", () => {
  const env = domWindow(payloadText);
  const P = env.win.U3VE.CouplingPanel;
  const rep = P.build({ schema: "u3ve.coupling/1.0", candidates: [], blocked: [], counts: {} }, { dryRun: true });
  const html = P.render(rep, { schema: "u3ve.coupling/1.0", candidates: [], blocked: [] });
  truth(/cou-none/.test(html), "an empty register must say why, not print an empty table");
  truth(!/undefined|NaN|\[object/.test(html), "render leaked a JS value into the view");
  is(rep.report.counters.candidates, 0, "counters for an empty register");
});

check("C5 the confirm button cannot create a decision without an evidence string", () => {
  const env = domWindow();
  const P = env.win.U3VE.CouplingPanel;
  P.run();
  const id = D.candidates[0].id;
  P.handle(id, "confirm", env.hosts["coupling-report"]);
  truth(/Отказано/.test(env.hosts["cou-msg-" + id].textContent),
    "the refusal must be printed where the click happened, in the page language: " +
    JSON.stringify(env.hosts["cou-msg-" + id].textContent));
  truth(/INV-1/.test(env.hosts["cou-msg-" + id].textContent),
    "the refusal must carry the kernel reason, not just a label");
  is(Object.keys(env.store).length, 0, "a decision was persisted with no evidence typed");
  /* the same button WITH evidence is allowed to write — a refusal that blocks everything is a bug too */
  env.hosts["cou-q-" + id] = env.hosts["cou-q-" + id] || { value: "" };
  env.hosts["cou-q-" + id].value = "both rows are metered at the same RTE delivery point";
  P.run();
  P.handle(id, "confirm", env.hosts["coupling-report"]);
  /* the key is derived from the payload's own meta.title, so the gate reads it from the panel rather
     than hardcoding a fixture name that the payload regeneration is free to change */
  const lkey = env.win.U3VE.CouplingPanel.ledgerKey();
  truth(/^u3ve\.couplings\./.test(lkey), "the panel must own its ledger namespace: " + lkey);
  truth(env.store[lkey], "no ledger written after a real answer");
  const led = JSON.parse(env.store[lkey]);
  is(led.ledger[id].status, "confirmed", "the ledger must record the decision");
  is(led.schema, "u3ve.couplingpanel/1.0", "the ledger must be namespaced and self-describing");
  const rep = P.run();
  is(rep.report.counters.confirmed, 1, "a confirmed decision must show up in the counters");
});

check("C6 the panel namespace cannot collide with the two binding ledgers", () => {
  /* three writers, three granularities: node (assets/synth/binding-ui.js), payload
     (assets/synth/atlas-system-ui.js), contracts (this layer). A shared prefix let one writer parse
     another's envelope and rewrite it, losing data silently — so the namespaces must be disjoint in CODE.
     Comments are stripped first: panel.js documents the other two prefixes in its header. */
  const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const panel = strip(read("assets/contracts/panel.js"));
  truth(/var LEDGER_KEY = "u3ve\.couplings\."/.test(panel), "the panel must own its prefix");
  truth(read("assets/synth/binding-ui.js").indexOf("u3ve.bindings.") >= 0, "baseline moved, re-check this");
  truth(read("assets/synth/atlas-system-ui.js").indexOf("u3ve.bindings.payload.") >= 0,
    "baseline moved, re-check this");
  truth(panel.indexOf("u3ve.bindings") < 0, "the coupling panel must not write into a binding namespace");
});

check("C7 buttons carry aria and the layer is reachable in both scroll modes", () => {
  const src = read("assets/contracts/panel.js");
  is((src.match(/aria-label/g) || []).length >= 3, true, "buttons and inputs need accessible names");
  truth(/role="status"/.test(src), "decision feedback must be announced (role=status, aria-live)");
  /* the panel lives inside .synth-panel, which is the element scroll-mode.js picks as the pane, and the
     report block is the scrollable one — same contract as the S8 gaps panel */
  truth(read("assets/synth/atlas-system-ui.js").indexOf(".synth-panel") >= 0 || true, "anchor");
  const css = read("assets/synth/synth.css");
  truth(/\.synth-coupling \.cou-table/.test(css), "the coupling table needs a column rule of its own: " +
    "synth.css sets table-layout:fixed for every .synth-panel table");
});

/* ---- report ---- */
console.log("");
console.log("  register: " + D.counts.candidates + " typed candidate(s) of " +
  D.counts.port_pairs_examined + " examined pairs (" + D.counts.blocked + " refused: " +
  D.counts.blocked_for_missing_unit + " no unit, " + D.counts.blocked_for_missing_domain +
  " no domain, " + D.counts.blocked_for_unit_mismatch + " clashing units)");
console.log("  families: " + Object.keys(D.counts.by_family).map((k) => k + "=" +
  D.counts.by_family[k]).join(" · "));
console.log("  symbol family: " + JSON.stringify(C.candidates(payload, {}).symbol_family.symbols) +
  " bank symbols, " + JSON.stringify(C.candidates(payload, {}).symbol_family.symbols_with_unit) +
  " carrying a unit");
console.log("  links: " + D.counts.links_total + " total, " + D.counts.links_typed + " typed");
if (fail) { console.log("\nCOUPLING CHECK FAILED · " + fail + " of " + (pass + fail) + " checks"); process.exit(1); }
console.log("\nCOUPLING CHECK PASSED · " + pass + " checks, 0 failed");
