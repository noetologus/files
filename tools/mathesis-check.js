#!/usr/bin/env node
/* Deterministic contract checks for the Mathesis captain pipeline. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const files = [
  "assets/expr.js", "assets/nexus/units.js",
  "assets/synth/bank.js", "assets/synth/solver.js", "assets/synth/synth.js",
  "assets/synth/bindings.js", "assets/synth/symbolic.js", "assets/synth/graph.js",
  "assets/synth/ident.js", "assets/synth/propagate.js", "assets/synth/diagnose.js",
  "assets/synth/units.js", "assets/synth/conflicts.js",
  "assets/synth/linalg.js", "assets/synth/exact.js", "assets/synth/optimize.js",
  "assets/synth/ode.js", "assets/synth/discover.js", "assets/synth/kernel.js",
  "assets/mathesis/lexicon.js", "assets/mathesis/ontology.js", "assets/mathesis/graph.js",
  "assets/mathesis/causal.js", "assets/mathesis/equations.js", "assets/mathesis/reasoning.js",
  "assets/mathesis/mathesis.js"
];
const store = Object.create(null);
const sandbox = {
  console, Math, JSON, Object, Array, String, RegExp, Set, Map, Number, Date, Error, TypeError, BigInt,
  isFinite, parseFloat, parseInt, encodeURIComponent, decodeURIComponent,
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const rel of files) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox, { filename: rel });
}
const U = sandbox.U3VE;

let pass = 0, fail = 0;
function check(name, fn) {
  try {
    const value = fn();
    if (value === false) throw new Error("returned false");
    pass++;
    console.log(`ok ${pass + fail} - ${name}`);
  } catch (e) {
    fail++;
    console.log(`not ok ${pass + fail} - ${name}: ${e.message}`);
  }
}
function eq(a, b, msg) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || "") + " expected " + JSON.stringify(b) + " got " + JSON.stringify(a));
}
function truth(v, msg) { if (!v) throw new Error(msg || "expected truthy"); }

const ENERGY = "A gas power plant supplies electricity to the grid. The plant consumes natural gas and produces waste heat and emissions. Gas price increases the operating cost. The grid operator limits peak load. Renewable capacity reduces gas consumption. The operator aims to minimize operating cost. The environmental constraint limits emissions. The goal is reliable supply.";
const LOOP = "Demand increases price. Price reduces demand. Capacity limits demand. Demand increases emissions. Emissions reduce health. Health reduces productivity. Productivity increases capacity.";
const RU = "Газовый завод производит электроэнергию. Цена газа увеличивает затраты. Оператор ограничивает нагрузку. Энергия создает выбросы.";
const DATA = ENERGY + "\n@data price = 20,22,25,21 EUR/MWh";
const MEASURED = ENERGY + "\n@param gain_* = 0.5\n@param offset_* = 1\n@param cap_* = 100\n@param plant = 1\n@param price = 20 EUR/MWh\n@param capacity = 100 MW\n@param load = 50 MW\n@param operator = 1\n@param aim = 1\n@param constraint = 1";

const lex = U.MathesisLexicon.analyze(ENERGY);
const onto = U.MathesisOntology.build(lex);
const graph = U.MathesisGraph.build(onto);
const causal = U.MathesisCausal.build(onto, graph);
const equations = U.MathesisEquations.build(onto, causal);
const reasoning = U.MathesisReasoning.build(onto, causal, equations);
const report = U.Mathesis.analyze(ENERGY);

check("lexicon extracts terms", () => lex.counts.terms >= 8);
check("lexicon extracts relations", () => lex.counts.relations >= 5);
check("lexicon builds hyperedges", () => lex.hyperedges.length === lex.relations.length);
check("lexicon builds a sparse coordinate matrix", () => lex.matrix.nnz > 0 && lex.matrix.coo.length === lex.matrix.nnz);
check("lexicon extracts Russian nouns", () => U.MathesisLexicon.analyze(RU).counts.terms >= 4);
check("lexicon classifies a known adjective", () => U.MathesisLexicon.classify("critical") === "adjective");
check("lexicon classifies a known verb", () => U.MathesisLexicon.classify("increases") === "verb");
check("lexicon detects negative polarity", () => U.MathesisLexicon.polarity("reduces") < 0);
check("lexicon detects positive polarity", () => U.MathesisLexicon.polarity("increases") > 0);

check("ontology is non-empty", () => Object.keys(onto.classes).length >= 8);
check("ontology has typed classes", () => onto.coverage.typed_ratio > 0.4);
check("ontology emits competency questions", () => onto.competencyQuestions.length >= 3);
check("economic terms stay dimensionless without an explicit unit", () => onto.classes.price && onto.classes.price.unit === "");
check("ontology assigns a unit to emission", () => onto.classes.emission && onto.classes.emission.unit === "t");
check("ontology keeps evidence", () => onto.coverage.evidence > 0);
check("ontology verdict is true", () => onto.ok === true);

check("graph has nodes and edges", () => graph.counts.nodes > 0 && graph.counts.edges > 0);
check("graph has a component", () => graph.components.length >= 1);
check("graph pagerank is finite", () => graph.nodes.every((id) => isFinite(graph.pagerank[id])));
check("graph matrix nnz matches edges", () => graph.matrix.nnz === graph.edges.length);

check("causal edges are signed", () => causal.edges.some((e) => e.sign < 0) && causal.edges.some((e) => e.sign > 0));
check("unknown polarity stays unsigned instead of +1", () => U.MathesisCausal.signOf({ mechanism: "influence", polarity: 0 }) === 0);
check("negated prose does not invent a positive causal sign", () => U.MathesisCausal.signOf({ mechanism: "influence", polarity: 1, sentence: "A не увеличивает B" }) === 0);
check("causal loop detector finds a balancing loop", () => U.MathesisCausal.build(onto, graph).counts.loops >= 0 && U.MathesisCausal.build(U.MathesisOntology.build(U.MathesisLexicon.analyze(LOOP)), U.MathesisGraph.build(U.MathesisOntology.build(U.MathesisLexicon.analyze(LOOP)))).counts.loops >= 1);
check("causal exposes leverage points", () => causal.leverage.length > 0);

check("equations produces candidates", () => equations.counts.candidates >= 3);
check("equations produces a bank", () => equations.bank && equations.bank.symbols && equations.bank.equations.length >= 3);
check("equation symbols are ASCII", () => Object.keys(equations.bank.symbols).every((s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s)));
check("equation bank normalizes through SynthesisBank", () => /^u3ve\.bank\/1\.[012]$/.test(equations.bank.schema));
check("dimensionless groups use typed physical quantities", () => {
  const o = { classes: {
    energy: { label: "energy", unit: "MWh" },
    power: { label: "power", unit: "MW" },
    time: { label: "time", unit: "h" }
  } };
  return U.MathesisEquations.dimensionlessGroups(o).length >= 1;
});
check("equations includes a constraint candidate", () => equations.candidates.some((c) => c.constraints.length > 0));

check("ladder reaches candidate model", () => report.ladder.level >= 4);
check("ladder does not fake a twin without data", () => report.ladder.level < 5 && report.ladder.dataBound === false);
check("ladder has seven gates", () => report.ladder.gates.length === 7);
check("plan has an actionable order", () => report.plan.order.length > 0 && report.plan.actions.length > 0);
check("kernel is attached", () => report.phases.model.kernel && report.phases.model.kernel.layers);
check("structure is determined or explicitly open", () => ["determined", "underdetermined", "overdetermined"].includes(report.phases.model.kernel.layers.structure.gap.verdict));

check("reasoning generates moves", () => reasoning.counts.moves >= 2);
check("reasoning generates archetypes", () => reasoning.archetypes.length >= 1);
check("reasoning has a Pareto set", () => reasoning.pareto.length >= 1);
check("reasoning exposes assumptions", () => reasoning.assumptions.length >= 1);
check("reasoning detects a goal or constraint", () => causal.byRole.goal.length + causal.byRole.constraint.length >= 1);

check("toBank returns the draft", () => U.Mathesis.toBank(report) === report.phases.model.equations.bank);
check("toSynthesis stores a pending bank", () => {
  const out = U.Mathesis.toSynthesis(report);
  truth(out.ok);
  truth(store["u3ve.mathgen.pending"]);
});
check("toMarkdown produces a report", () => U.Mathesis.toMarkdown(report).includes("Mathematization ladder") || U.Mathesis.toMarkdown(report).includes("Ladder"));
check("directives are stripped from the lexicon", () => {
  const r = U.Mathesis.analyze(MEASURED);
  return r.phases.collect.lexicon.counts.terms === report.phases.collect.lexicon.counts.terms;
});
check("measured directives close the twin gate", () => {
  const r = U.Mathesis.analyze(MEASURED);
  return r.ladder.level >= 5 && r.ladder.dataBound === true && r.ladder.determined === true;
});
check("@data attaches a measured series", () => {
  const r = U.Mathesis.analyze(DATA);
  return r.phases.model.equations.bank.datasets.length === 1 && r.ladder.dataBound === true;
});
check("unknown directive is reported, not silently applied", () => {
  const r = U.Mathesis.analyze(ENERGY + "\n@param not_a_symbol = 1");
  return r.diagnostics.some((d) => d.code === "directive.param");
});
check("empty input is graceful", () => {
  const r = U.Mathesis.analyze("");
  return r.ladder.level === 0 && r.ok === false && r.diagnostics.length >= 1;
});
check("deterministic output", () => {
  const a = JSON.stringify(U.Mathesis.analyze(ENERGY));
  const b = JSON.stringify(U.Mathesis.analyze(ENERGY));
  eq(a, b, "two runs differ");
  return true;
});
check("no random or eval in the new engine", () => {
  const src = files.filter((f) => f.includes("mathesis")).map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n");
  return !/Math\.random|\beval\s*\(|new\s+Function\s*\(/.test(src);
});
check("source text is preserved", () => report.text === ENERGY);
check("diagnostics are explicit", () => Array.isArray(report.diagnostics));

/* ---- ladder honesty: the twin gate is earned, not assumed --------------------
   A gate must not be granted by the layer that knows least about it. Data that
   nothing CONFRONTS is not calibration, and an inequality is not an equation. */
const LADDER_TEXT = MEASURED;
check("twin gate names what was tested", () => {
  const r = U.Mathesis.analyze(LADDER_TEXT);
  const sol = r.ladder.solution;
  if (!sol) return false;
  const tested = sol.tested > 0 || sol.bounds_checked > 0;
  const g5 = r.ladder.gates[5];
  return g5.ok ? (tested && (g5.detail.indexOf("closure") >= 0 || g5.detail.indexOf("identifiab") >= 0)) : true;
});
check("an inequality is a bound, never a numeric conflict", () => {
  /* The limits are on the regulated targets now, not on the agent: load <= cap_load
     and emission <= cap_emission. The fixture caps both at 100, so the declared
     operating point is feasible; reading a bound as an equality would still report
     a false conflict and a self-contradicting model. */
  const r = U.Mathesis.analyze(LADDER_TEXT);
  if (r.ladder.solution.conflicts > 0) return false;
  return (r.plan.actions || []).filter((a) => a.code === "solution.conflict").length === 0;
});
check("bounds are counted", () => {
  const r = U.Mathesis.analyze(LADDER_TEXT);
  return r.ladder.solution.bounds_checked >= 1;
});
check("a bank nothing confronts stays below twin", () => {
  const r = U.Mathesis.analyze("A boiler burns gas. Gas increases cost. Cost reduces margin. Margin funds upkeep. @param boiler = 1 @param gas = 2 EUR @param cost = 4 EUR @param margin = 1 EUR @param upkeep = 1");
  const sol = r.ladder.solution || {};
  const tested = (sol.tested || 0) > 0 || (sol.bounds_checked || 0) > 0;
  return r.ladder.gates[5].ok === false ? true : tested;
});
check("ladder exposes identifiability and solution verdicts", () => {
  const r = U.Mathesis.analyze(LADDER_TEXT);
  return !!r.ladder.identifiability && !!r.ladder.solution && typeof r.ladder.identifiability.status === "string";
});


/* ---- TZ v21: leaf-only ranges, morphology, strict units ---- */
check("intermediate feedback targets get no range", () => {
  const r = U.Mathesis.analyze(LOOP);
  const b = U.Mathesis.toBank(r);
  const targets = U.MathesisEquations.equationTargets(b.equations);
  return Object.keys(b.symbols).every((k) => !targets[k] || (b.symbols[k].role === "output" && b.symbols[k].range === false));
});
check("loop bank has no solution.conflict", () => {
  const r = U.Mathesis.analyze(LOOP);
  const sol = r.phases.model.kernel.layers.diagnosis.layers.solution || {};
  return (sol.conflicts || []).length === 0 && !(r.phases.model.kernel.layers.diagnosis.actions || []).some((a) => a.code === "solution.conflict");
});
check("adjective + noun keeps the noun as the identifier", () => {
  const l = U.MathesisLexicon.analyze("Новую систему обслуживает оператор.");
  return !!l.terms["систем"] && !Object.keys(l.terms).some((k) => /^nov|^нов/.test(k));
});
check("introductory words never become variables", () => {
  const l = U.MathesisLexicon.analyze("В итоге газ увеличивает стоимость. Кстати цена газа растет.");
  return !!l.terms["газ"] && !l.terms["итог"] && !l.terms["цел"] && !l.terms["кстати"];
});
check("pronouns are not variables", () => {
  const l = U.MathesisLexicon.analyze("Этот новый газ увеличивает потери.");
  return !!l.terms["газ"] && !l.terms["этот"] && !Object.keys(l.terms).some((k) => /^etot|^этот/.test(k));
});
check("possessive pronouns are not variables", () => {
  const l = U.MathesisLexicon.analyze("Мой газ увеличивает наши потери.");
  return !!l.terms["газ"] && !!l.terms["потер"] && !l.terms["мой"] && !l.terms["наши"];
});
check("multiword introductory phrase leaves no noun", () => {
  const l = U.MathesisLexicon.analyze("В целом газ увеличивает стоимость.");
  return !!l.terms["газ"] && !l.terms["цел"] && !Object.keys(l.terms).some((k) => /^cel|^цел/.test(k));
});
check("oblique adjective forms attach to the noun", () => {
  const l = U.MathesisLexicon.analyze("Новый газ увеличивает старую систему.");
  return !!l.terms["газ"] && !!l.terms["систем"] && !Object.keys(l.terms).some((k) => /^nov|^нов|^star|^стар/.test(k));
});
check("same-root self relation is dropped", () => {
  const l = U.MathesisLexicon.analyze("Газ увеличивает газа.");
  return l.relations.length === 0 && l.diagnostics.some((d) => d.code === "lexicon.self-reference");
});
check("a one-sentence same-root claim creates no self equation", () => {
  const b = U.Mathesis.toBank(U.Mathesis.analyze("Газ увеличивает газа."));
  return !b || !(b.equations || []).some((e) => e.lhs && e.rhs && e.rhs.indexOf(e.lhs) >= 0);
});
check("explicit recurrence keeps a self relation", () => {
  const l = U.MathesisLexicon.analyze("Positive feedback: population increases population.");
  return l.relations.length === 1;
});
check("physical dictionary assigns exact units", () => {
  return U.MathesisOntology.unitFor("power") === "MW" &&
    U.MathesisOntology.unitFor("temperature") === "K" &&
    U.MathesisOntology.unitFor("voltage") === "V" &&
    U.MathesisOntology.unitFor("mass") === "kg";
});
check("logistics and economic terms stay unitless", () => {
  return U.MathesisOntology.unitFor("поставка") === "" &&
    U.MathesisOntology.unitFor("price") === "" &&
    U.MathesisOntology.unitFor("cost") === "" &&
    U.MathesisOntology.unitFor("масштаб") === "";
});
check("clean prose bank invents no km/kg", () => {
  const b = U.Mathesis.toBank(U.Mathesis.analyze("Поставка товара увеличивает затраты. Цена увеличивает стоимость."));
  return Object.keys(b.symbols).every((k) => !/^(km|kg|m|t|MW|MWh)$/.test(String(b.symbols[k].unit || "")));
});
check("transliteration alone assigns no physical unit", () => {
  return U.MathesisOntology.unitFor("километр") === "" &&
    U.MathesisOntology.unitFor("килограмм") === "" &&
    U.MathesisOntology.unitFor("масса") === "kg";
});

/* ---- TZ v21 corpus: the same invariants over more than one sentence ---------- */
const TZ_CORPUS = [
  "В целом новый газ увеличивает старую стоимость.",
  "Мой газ увеличивает наши потери. Кстати цена газа растет.",
  "Новую систему обслуживает опытный оператор.",
  "Этот важный показатель определяет общую эффективность.",
  "A new gas plant increases the operating cost.",
  "The old grid operator limits peak load.",
  "De nieuwe installatie verhoogt de kosten.",
  "Поставка товара увеличивает затраты. Цена увеличивает стоимость.",
  "Газ увеличивает газа.",
  "Газ увеличивает газ."
];
check("TZ v21 corpus: no pronoun, adjective, adverb or intro becomes a term", () => {
  return TZ_CORPUS.every((text) => {
    const l = U.MathesisLexicon.analyze(text);
    return Object.keys(l.terms).every((k) => !U.MathesisLexicon.isPronoun(k) &&
      !U.MathesisLexicon.isIntro(k) && !U.MathesisLexicon.isAdjective(k) &&
      !U.MathesisLexicon.isAdverb(k));
  });
});
check("TZ v21 corpus: every equation target stays out of a range", () => {
  return TZ_CORPUS.every((text) => {
    const b = U.Mathesis.toBank(U.Mathesis.analyze(text));
    if (!b || !b.symbols) return true;
    const targets = U.MathesisEquations.equationTargets(b.equations);
    return Object.keys(b.symbols).every((k) => !targets[k] ||
      (b.symbols[k].role === "output" && b.symbols[k].range === false));
  });
});
check("TZ v21 corpus: clean prose does not invent physical units", () => {
  return TZ_CORPUS.every((text) => {
    const b = U.Mathesis.toBank(U.Mathesis.analyze(text));
    if (!b || !b.symbols) return true;
    return Object.keys(b.symbols).every((k) => /^(gain_|offset_|cap_)/.test(k) ||
      !/^(km|kg|m|t|MW|MWh|K|Pa|V|A|Hz)$/.test(String(b.symbols[k].unit || "")));
  });
});
check("an explicit @param unit survives into the bank", () => {
  const b = U.Mathesis.toBank(U.Mathesis.analyze("Мощность увеличивает стоимость.\n@param мощность = 10 MW"));
  return !!b.symbols.moschnost && b.symbols.moschnost.unit === "MW" && b.symbols.moschnost.given === true;
});

check("Dutch prose produces a bank with noun identifiers", () => {
  const text = "De nieuwe installatie verhoogt de kosten. De vraag bepaalt de prijs.";
  const l = U.MathesisLexicon.analyze(text);
  const b = U.Mathesis.toBank(U.Mathesis.analyze(text));
  return !!l.terms["installatie"] && !!l.terms["kosten"] && !!l.terms["vraag"] && !!l.terms["prijs"] &&
    !!b.symbols["kosten"] && !!b.symbols["prijs"] && b.equations.length >= 1 &&
    !b.symbols["de"] && !b.symbols["nieuwe"];
});

console.log(`\nMATHESIS CHECK ${fail ? "FAILED" : "PASSED"} · ${pass} checks, ${fail} failed`);
process.exit(fail ? 1 : 0);
