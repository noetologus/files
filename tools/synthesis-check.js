#!/usr/bin/env node
/* Contract tests for the v12 equation-bank synthesis layer. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
global.window = global;
[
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
  "assets/render/charts.js",
  "assets/synth/bank.js",
  "assets/synth/solver.js",
  "assets/synth/synth.js",
  "assets/synth/presets.js"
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
function near(a, b, eps, msg) {
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) > (eps || 1e-6)) {
    throw new Error(`${msg || "not near"}: ${a} !== ${b}`);
  }
}

check("fragment grammar", () => {
  const b = U.SynthesisBank.fromText("t in [0, 24]\nsolarCap in [0, 1.2]\ndemand = 0.5 + 0.2*sin(t/3)\ngas = max(0, demand - solarCap)");
  eq(b.schema, U.SynthesisBank.SCHEMA);
  eq(b.symbols.t.role, "independent");
  eq(b.symbols.solarCap.role, "independent");
  eq(b.symbols.gas.role, "output");
  eq(b.equations.length, 2);
});

check("explicit bank evaluates in dependency order", () => {
  const b = U.SynthesisBank.fromText("a = 2\nb = 3\nz = a*b + 1");
  const a = U.SynthesisBank.analyze(b);
  const s = U.SynthesisSolver.solve(a, {});
  near(s.values.z, 7);
  eq(a.method, "explicit");
});

check("linear implicit system solves for unknowns", () => {
  const b = U.SynthesisBank.fromText("a in [-2, 2]\nb in [-2, 2]\nx + y = a\nx - y = b\nz = x^2 + y^2");
  const a = U.SynthesisBank.analyze(b);
  eq(a.unknowns, ["x", "y", "z"]);
  const s = U.SynthesisSolver.solve(a, { a: 1, b: 0.5 });
  near(s.values.x, 0.75, 1e-7);
  near(s.values.y, 0.25, 1e-7);
  near(s.values.z, 0.625, 1e-7);
  eq(a.square, true);
});

check("nonlinear system converges on a valid branch", () => {
  const b = U.SynthesisBank.fromText("r in [0.6, 2.2]\nd in [-1, 1]\nx^2 + y^2 = r^2\nx - y = d\nz = x*y");
  const a = U.SynthesisBank.analyze(b);
  const s = U.SynthesisSolver.solve(a, { r: 2, d: 0 });
  near(s.values.x * s.values.x + s.values.y * s.values.y, 4, 1e-7);
  near(s.values.x - s.values.y, 0, 1e-7);
});

check("constraints reject invalid samples", () => {
  const b = U.SynthesisBank.fromText("t in [0, 1]\nz = t - 0.5\nconstraint z >= 0");
  const a = U.SynthesisBank.analyze(b);
  eq(U.SynthesisSolver.solve(a, { t: 0.25 }).constraints[0].ok, false);
  eq(U.SynthesisSolver.solve(a, { t: 0.75 }).constraints[0].ok, true);
});

check("all relation operators survive normalization", () => {
  const b = U.SynthesisBank.normalize({
    symbols: { x: { role: "independent", min: 0, max: 1, value: 0.5 } },
    constraints: ["x <= 1", "x >= 0", "x < 1", "x > 0", "x = 0.5", "x != 2"]
  });
  eq(b.constraints.map((c) => c.op), ["<=", ">=", "<", ">", "==", "!="]);
});

check("unicode inequalities are normalized", () => {
  const b = U.SynthesisBank.fromText("t in [0, 1]\nz = t\nconstraint z ≤ 0.5\nconstraint z ≥ 0");
  eq(b.constraints.map((c) => c.op), ["<=", ">="]);
});

check("single equals in a constraint is an equality", () => {
  const b = U.SynthesisBank.fromText("t in [0, 1]\nz = t\nconstraint z = 0.5");
  eq(b.constraints.length, 1);
  eq(b.constraints[0].op, "==");
  const a = U.SynthesisBank.analyze(b);
  eq(U.SynthesisSolver.solve(a, { t: 0.25 }).constraints[0].ok, false);
  eq(U.SynthesisSolver.solve(a, { t: 0.5 }).constraints[0].ok, true);
});

check("dataset fragments interpolate deterministically", () => {
  const b = U.SynthesisBank.normalize({
    symbols: { t: { role: "independent", min: 0, max: 2, value: 1 } },
    equations: [{ lhs: "z", rhs: 'interp("load", t)' }],
    datasets: [{ id: "load", x: [0, 1, 2], series: [{ label: "load", data: [0, 10, 20] }] }]
  });
  const s = U.Synthesis.sample(b, { resolution: 9 });
  near(s.zs[0][2], 5, 1e-9, "interpolated midpoint");
  near(s.zs[0][4], 10, 1e-9, "interpolated node");
});

check("string literals stay data, not variables", () => {
  const ast = global.Expr.parse('interp("load", t)');
  eq(global.Expr.varsOf(ast), ["t"]);
  eq(global.Expr.compile('interp("load", t)')({ t: 1 }), 10);
});

check("missing dataset is diagnosed", () => {
  const b = U.SynthesisBank.normalize({
    symbols: { t: { role: "independent", min: 0, max: 1, value: 0.5 } },
    equations: [{ lhs: "z", rhs: 'interp("missing", t)' }]
  });
  const a = U.SynthesisBank.analyze(b);
  const r = U.Synthesis.resolve(b);
  eq(r.analysis.ok, false);
  if (!r.analysis.diagnostics.some((d) => d.code === "dataset.missing")) throw new Error("dataset.missing diagnostic is absent");
});

check("five-variable projection matrix is complete", () => {
  const b = U.SynthesisPresets.fiveBank();
  const a = U.SynthesisBank.analyze(b);
  eq(a.projections.counts.pairs, 10);
  eq(a.projections.counts.orderedPairs, 20);
  eq(a.projections.counts.budget, 38);
  if (a.projections.counts.total < 38) throw new Error("projection matrix is too small");
  if (!a.projections.items.some((p) => p.view === "parallel")) throw new Error("parallel view is missing");
});

check("bank converts to a standard synthesis model", () => {
  const b = U.SynthesisPresets.algebraBank();
  const m = U.Synthesis.toModel(b, { id: "test-synthesis" });
  eq(m.family, "synthesis");
  eq(m.independent, ["a", "b"]);
  const a = U.Analysis.analyze(m);
  eq(a.family, "synthesis");
  eq(a.outputs.map((o) => o.id), ["z"]);
  const params = {};
  a.parameters.forEach((p) => { params[p.id] = p.value; });
  const r = U.Runtime.compute(m, a, params);
  if (!r.scene || !r.scene.meshes.length) throw new Error("no scene");
  if (r.views.map((v) => v.type).indexOf("parallel") < 0) throw new Error("parallel view missing");
  const v = U.Validation.validate(m, a, params, r);
  /* The performance check is wall-clock dependent; a cold Node run can exceed
     the immediate budget without any contract regression. Assert every
     correctness check and allow only that one environmental warning. */
  eq(v.checks.filter((c) => c.id !== "performance").every((c) => c.status === "pass"), true);
  if (v.status === "fail") throw new Error("validation failed: " + v.summary);
});

check("Atlas preset combines metrics and model equations", () => {
  const b = U.SynthesisPresets.energyBank("nl-rotterdam-grid");
  const a = U.SynthesisBank.analyze(b);
  eq(a.ok, true);
  if (!a.outputs.includes("gas")) throw new Error("gas output missing");
  const s = U.Synthesis.sample(b, { resolution: 10 });
  eq(s.stats.finite, 100);
  eq(s.stats.failures, 0);
});

check("synthesis is deterministic", () => {
  const b = U.SynthesisPresets.nonlinearBank();
  const a = U.Synthesis.sample(b, { resolution: 10 });
  const c = U.Synthesis.sample(b, { resolution: 10 });
  eq(a.zs, c.zs);
  eq(a.stats.finite, c.stats.finite);
});

check("parallel chart renders a valid SVG", () => {
  const b = U.SynthesisPresets.fiveBank();
  const p = U.Synthesis.preview(b, { x: "a", y: "b", z: "z", resolution: 8 });
  const parallel = p.views.filter((v) => v.type === "parallel")[0];
  const svg = U.Charts.parallel(parallel);
  if (!/^<svg/.test(svg) || svg.indexOf("<polyline") < 0) throw new Error("parallel SVG is empty");
});

check("demo model is installed and valid", () => {
  const m = U.Catalog.byId["synth-energy-demo"];
  if (!m) throw new Error("demo model missing");
  eq(m.family, "synthesis");
  const a = U.Analysis.analyze(m);
  const params = {};
  a.parameters.forEach((p) => { params[p.id] = p.value; });
  const r = U.Runtime.compute(m, a, params);
  if (!r.scene) throw new Error("demo has no scene");
  eq(U.Validation.validate(m, a, params, r).status, "pass");
});

/* -------------------------------------- exact identification panel (v15 UI layer) -------------- */
/* The panel is the only way a user reaches U3VE.Identification, so the gate that owns synthesis
   must fail when the panel is missing, unregistered, or disagrees with the kernel it renders.
   These modules are loaded in the same relative order the pages use (bindings before graph before
   symbolic), and the earlier loads are idempotent global assignments. */
["assets/synth/bindings.js", "assets/synth/graph.js", "assets/synth/symbolic.js",
 "assets/synth/diagnose.js", "assets/synth/ident.js", "assets/atlas/atlas-synth.js",
 "assets/synth/ident-panel.js"].forEach((f) => {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f });
});

check("identification panel is registered on both pages", () => {
  ["index.html", "synthesis.html"].forEach((page) => {
    const html = fs.readFileSync(path.join(ROOT, page), "utf8");
    const tag = /<script src="assets\/synth\/ident-panel\.js\?v=(\d+)"><\/script>/.exec(html);
    if (!tag) throw new Error(page + " does not load assets/synth/ident-panel.js");
    const ident = /<script src="assets\/synth\/ident\.js\?v=(\d+)"><\/script>/.exec(html);
    const sym = /<script src="assets\/synth\/symbolic\.js\?v=(\d+)"><\/script>/.exec(html);
    /* one cache epoch for the whole exact layer: a stale panel over a fresh kernel is the
       failure mode this stand cannot see from the outside. */
    if (!ident || !sym || tag[1] !== ident[1] || tag[1] !== sym[1]) {
      throw new Error(page + ": panel/ident/symbolic must share a ?v= epoch (panel " + tag[1] +
        ", ident " + (ident && ident[1]) + ", symbolic " + (sym && sym[1]) + ")");
    }
    if (html.indexOf('id="btn-ident"') < 0) throw new Error(page + " has no exact-check trigger");
  });
  ["u3ve-synthesis-standalone.html"].forEach((art) => {
    const html = fs.readFileSync(path.join(ROOT, art), "utf8");
    if (html.indexOf("U.IdentificationPanel = ") < 0) throw new Error(art + " does not carry the panel source");
  });
});

check("panel proves the France fixture the same way the kernel does", () => {
  const P = U.IdentificationPanel, I = U.Identification;
  if (!P) throw new Error("U3VE.IdentificationPanel missing");
  const payload = JSON.parse(fs.readFileSync(path.join(ROOT, "data/fixtures/fr-payload-subset.json"), "utf8"));
  const bank = U.AtlasSynth.bankForNode(payload, "N2G03", {});
  const q = P.quick(bank, { maxRows: 12 });
  const v = I.verdict(bank, null, { maxRows: 12 });
  if (q.stage !== "quick" || q.ok !== true) throw new Error("quick layer did not assess the bank");
  ["status", "rank", "needed", "rows", "exact"].forEach((k) => {
    if (q[k] !== v[k]) throw new Error("panel " + k + "=" + q[k] + " but kernel " + k + "=" + v[k]);
  });
  if (q.status !== "unidentifiable") throw new Error("expected N2G03 to stay unidentifiable, got " + q.status);
  if (q.rank >= q.needed) throw new Error("a full rank would contradict the deficit this node has");
  /* The France bank is LaTeX optimization statements (\min ... \text{s.t.} ...): 10 of its 40
     observable rows do not parse. A phantom claim needs the mentioning rows READ, so none of these
     14 parameters may be called invisible — they are undecided. Asserting a non-empty phantom list
     here would assert the old bug: unparsable rows counted as proof of zero derivative. */
  if (q.phantom.length) throw new Error("N2G03 must not certify phantoms from rows it cannot parse: " +
    q.phantom.map((p) => p.name).join(","));
  if (!q.undecided.length) throw new Error("unparsable rows must surface as undecided, not vanish");
  if (q.undecided.some((u) => u.reason !== "unparsable-rows")) {
    throw new Error("N2G03 undecided entries should all be unparsable rows: " +
      q.undecided.map((u) => u.name + ":" + u.reason).join(","));
  }
  if (q.undecided.some((u) => !u.unexamined || !u.rows)) {
    throw new Error("an undecided verdict must say how many rows it could not read");
  }
  if (v.phantom.length || v.undecided.length !== q.undecided.length) {
    throw new Error("panel and kernel disagree on what is decidable: phantom " + v.phantom.length +
      " undecided " + v.undecided.length + " vs " + q.undecided.length);
  }
  /* Where a phantom CAN be proven, the panel must show that same proof, not a weaker proxy. */
  const clean = { symbols: { a: { role: "parameter" }, z: { role: "parameter" }, x: { role: "independent", value: 3 } },
    equations: [{ id: "e1", lhs: "q", rhs: "a*x^2", kind: "definition" }], constraints: [], datasets: [] };
  const cq = P.quick(clean, {});
  if (!cq.phantom.some((p) => p.name === "z")) throw new Error("panel lost a provable phantom on a clean bank");
  if (!cq.phantomProofs.z || cq.phantomProofs.z.basis !== "exact-zero") {
    throw new Error("a phantom proven by an exact zero derivative must show that exact witness, got " +
      JSON.stringify(cq.phantomProofs.z));
  }
  if (q.weak.length !== q.needed - q.rank) throw new Error("weak list must be exactly the rank deficit");
  if (q.plan !== null) throw new Error("the quick layer must not claim a plan it did not compute");
  const head = P.headlineText(q);
  if (!head || head.length < 12) throw new Error("a verdict the panel cannot phrase is a verdict nobody can use");
});

check("panel strings are complete and it stays a pure view", () => {
  const P = U.IdentificationPanel, src = fs.readFileSync(path.join(ROOT, "assets/synth/ident-panel.js"), "utf8");
  const en = Object.keys(P.strings.en), ru = Object.keys(P.strings.ru);
  if (!en.length) throw new Error("no panel strings");
  if (en.filter((k) => ru.indexOf(k) < 0).length || ru.filter((k) => en.indexOf(k) < 0).length) {
    throw new Error("panel en/ru key sets differ");
  }
  const used = [];
  src.replace(/["`](ident\.[A-Za-z]+)["`]/g, (_m, k) => { used.push(k); return _m; });
  const undef = used.filter((k) => !P.strings.en[k]);
  if (undef.length) throw new Error("rendered keys with no string: " + Array.from(new Set(undef)).join(", "));
  const dead = en.filter((k) => used.indexOf(k) < 0);
  if (dead.length) throw new Error("strings defined but never rendered: " + dead.join(", "));
  en.forEach((k) => {
    const a = (P.strings.en[k].match(/\{\w+\}/g) || []).sort().join(",");
    const b = (P.strings.ru[k].match(/\{\w+\}/g) || []).sort().join(",");
    if (a !== b) throw new Error("placeholder mismatch in " + k);
  });
  /* offline + deterministic: the exact core's own rule, applied to the layer that shows it. */
  const code = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^[ \t]*\/\/.*$/gm, " ");
  [[/=>/, "arrow function"], [/\bfetch\s*\(/, "fetch"], [/\beval\s*\(/, "eval"],
   [/\bnew\s+Function\b/, "new Function"], [/\bMath\.random\b/, "Math.random"],
   [/\bXMLHttpRequest\b/, "XMLHttpRequest"], [/\blocalStorage\b/, "localStorage"],
   [/\bsetTimeout\(/, "setTimeout"], [/https?:\/\//, "external URL"]].forEach((b) => {
    if (b[0].test(code)) throw new Error("forbidden in the panel: " + b[1]);
  });
});

check("panel renders every claim the task asks for", () => {
  const P = U.IdentificationPanel, I = U.Identification;
  const payload = JSON.parse(fs.readFileSync(path.join(ROOT, "data/fixtures/fr-payload-subset.json"), "utf8"));
  const bank = U.AtlasSynth.bankForNode(payload, "N2G03", {});
  const q = P.quick(bank, { maxRows: 12 });
  const v = I.verdict(bank, null, { maxRows: 12 });
  const sv = P.survey(bank, "");
  const fx = P.focus(bank, sv.items.filter((i) => i.residual)[0].residual, q.live.slice(0, 8), "default");
  const modal = P.views.modalHTML();
  ["ident-verdict", "ident-canonical", "ident-focus", "ident-quick", "ident-plan",
   "ident-copy", "ident-copy-canon", "ident-download"].forEach((id) => {
    if (modal.indexOf('id="' + id + '"') < 0) throw new Error("modal markup lost #" + id);
  });
  if (modal.indexOf("ident-identify") >= 0) throw new Error("modal still carries the single-stage button");
  const status = P.views.statusHTML(q);
  if (status.indexOf('class="ident-badge unidentifiable"') < 0) throw new Error("badge does not state the status");
  if (status.indexOf(P.strings.en["ident.stageQuick"]) < 0) throw new Error("a quick verdict must label itself as the rank layer");
  /* A phantom list that is empty must render empty — inventing markup for nothing is the same
     dishonesty in the other direction. The list rendering is proven on a bank where a phantom IS
     provable; the France bank contributes the undecided list instead. */
  const cleanQ = P.quick({ symbols: { a: { role: "parameter" }, z: { role: "parameter" }, x: { role: "independent", value: 3 } },
    equations: [{ id: "e1", lhs: "q", rhs: "a*x^2", kind: "definition" }], constraints: [], datasets: [] }, {});
  if (P.views.phantomsHTML(cleanQ).indexOf("ident-list") < 0) throw new Error("phantom list is not rendered");
  if (P.views.phantomsHTML(q) !== "") throw new Error("an empty phantom list must not render a heading");
  const undHTML = P.views.undecidedHTML ? P.views.undecidedHTML(q) : "";
  if (undHTML.indexOf("ident-list") < 0) throw new Error("undecided parameters are not rendered");
  if (!/\d+ of \d+ rows/.test(undHTML.replace(/<[^>]+>/g, " "))) {
    throw new Error("the undecided list must say how many of how many rows failed to parse");
  }
  if (P.views.quickNote().indexOf(P.strings.en["ident.quickNote"]) < 0) throw new Error("quick layer must say the plan has not run");
  /* Two honest shapes of a plan result, both from the same kernel call:
       steps[]  — the bank itself can raise the rank, so name what to measure;
       steps[] empty + note — no equation in the bank helps, only new measurement rows do.
     The panel must render whichever the kernel returned, and must render nothing when the plan
     was never computed (a quick-layer run). */
  if (v.plan && v.plan.steps.length) {
    const html = P.views.planHTML({ plan: v.plan });
    if (html.indexOf(String(v.plan.steps[0].add)) < 0) throw new Error("plan step is not rendered");
    if (html.indexOf(P.strings.en["ident.planMeasure"].split("{")[0].trim()) < 0) {
      throw new Error("plan step is rendered without naming the measurement to take");
    }
  } else if (v.plan) {
    const html = P.views.planHTML({ plan: v.plan });
    if (html.indexOf(P.strings.en["ident.planNone"]) < 0) throw new Error("an empty plan must say no equation can help");
    if (!v.plan.note) throw new Error("the kernel returned an empty plan with no reason");
    if (html.indexOf(String(v.plan.rank_before)) < 0) throw new Error("plan must state the rank it leaves behind");
  }
  if (P.views.planHTML({ plan: null }) !== "") throw new Error("an uncomputed plan must render nothing");
  if (P.views.planHTML({ plan: { ok: false, error: "no-parameters", steps: [] } }) !== "") {
    throw new Error("a kernel-refused plan must not be dressed up as a result");
  }
  if (!fx.ok) throw new Error("single-formula deep dive failed: " + fx.error);
  if (typeof fx.canonical !== "string" || !fx.canonical.length) throw new Error("no canonical form");
  if (!fx.matrix.length) throw new Error("no jacobian row for the focused formula");
  if (U.Symbolic.canonical("b+a").text !== "a + b") throw new Error("exact core is not the one the panel calls");
});

console.log(fail ? `SYNTHESIS CHECK FAILED · ${fail} failure(s)` : `SYNTHESIS CHECK PASSED · ${ok} checks`);
if (fail) process.exit(1);
