/* v30 LLM contract: the task that goes out, the evidence gate that checks what
   comes back, and the rule that the model may add to the ladder but never
   fabricate a level. Transport lives in test_v294_llm.mjs; this file owns the
   contract itself. */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

globalThis.window = globalThis;
for (const file of [
  "assets/expr.js", "assets/nexus/units.js", "assets/synth/linalg.js", "assets/synth/bank.js",
  "assets/synth/solver.js", "assets/synth/symbolic.js", "assets/domain/dim-algebra.js", "assets/domain/dm.js",
  "assets/domain/ladder.js", "assets/domain/qualia.js", "assets/domain/archetypes.js", "assets/domain/planner.js",
  "assets/solver/solver-core.js", "assets/mathesis/lexicon.js", "assets/mathesis/ontology.js",
  "assets/mathesis/graph.js", "assets/mathesis/causal.js", "assets/mathesis/equations.js",
  "assets/mathesis/reasoning.js", "assets/mathesis/mathesis.js", "assets/mathesis/llm-client.js"
]) {
  vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
}
const U = globalThis.U3VE;
const LLM = U.MathesisLLM;
const checks = [];
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? "" : String(detail) }); }

const TEXT = [
  "The North CHP runs a gas turbine GT1 that feeds the city grid.",
  "The gas unit P_gas covers the peak.",
  "Wind adds to the balance P_wind.",
  "Demand P_load is 12.5 MW.",
  "The grid operator limits the gas unit P_gas to 18 MW."
].join(" ");

/* A complete answer: quotes, sorts, signed relations, units, a law. */
function complete() {
  return {
    schema: "u3ve.mathesis.llm-payload/1.1",
    entities: [{ name: "GT1", class: "process", quote: "a gas turbine GT1", reason: "the unit" }],
    symbols: [
      { id: "P_gas", label: "gas power", unit: "MW", role: "independent", sort: "quantity", quote: "The gas unit P_gas covers the peak." },
      { id: "P_wind", label: "wind power", unit: "MW", role: "independent", sort: "quantity", quote: "Wind adds to the balance P_wind." },
      { id: "P_load", label: "demand", unit: "MW", role: "parameter", sort: "quantity", value: 12.5, quote: "Demand P_load is 12.5 MW." },
      { id: "P_total", label: "balance", unit: "MW", role: "output", sort: "quantity", quote: "Wind adds to the balance P_wind." },
      { id: "GT1", label: "gas turbine", unit: "", role: "constant", sort: "asset", quote: "a gas turbine GT1" },
      { id: "grid", label: "city grid", unit: "", role: "constant", sort: "place", quote: "feeds the city grid" }
    ],
    relations: [
      { from: "GT1", to: "P_gas", sign: 1, kind: "supplies", quote: "a gas turbine GT1" },
      { from: "P_wind", to: "P_total", sign: 1, kind: "increases", quote: "Wind adds to the balance P_wind." },
      { from: "P_load", to: "P_total", sign: -1, kind: "reduces", quote: "Demand P_load is 12.5 MW." }
    ],
    equations: [{ id: "e1", lhs: "P_total", rhs: "P_wind + P_gas - P_load", law: "balance", quote: "Wind adds to the balance P_wind." }],
    constraints: [{ id: "c1", lhs: "P_gas", op: "<=", rhs: "18", quote: "limits the gas unit P_gas to 18 MW" }],
    refusals: [{ code: "TEXT-AMBIGUOUS", construct: "efficiency", why: "the text gives no curve", unlock: "what is eta at part load?" }],
    notes: ["no efficiency curve"]
  };
}

/* ---- 1. the task that goes out ------------------------------------------ */
const ladder = U.Ladder.evaluate({
  evidence: { facts: [{ id: "f1", locator: { span: [0, 5], sourceId: "text" } }], sources: [{ id: "text" }], located: 1 },
  terms: { terms: [{ lemma: "turbine", pos: "noun" }, { lemma: "runs", pos: "verb" }, { lemma: "gas", pos: "noun" }, { lemma: "wind", pos: "noun" }, { lemma: "load", pos: "noun" }] }
});
const env = LLM.taskEnvelope(TEXT, { ladder, terms: [{ lemma: "turbine", pos: "noun" }], quantities: [{ name: "P_load", unit: "MW" }], equations: [{ lhs: "P_total", rhs: "P_gas" }] });
check("task.schema", env.schema === "u3ve.mathesis.llm-task/1.1", env.schema);
check("task.text", env.text === TEXT);
check("task.ladder-context", env.ladder && typeof env.ladder.level === "number" && Array.isArray(env.ladder.missing), JSON.stringify(env.ladder));
check("task.known-terms", env.known.terms.length === 1 && env.known.terms[0].lemma === "turbine", JSON.stringify(env.known.terms));
check("task.known-quantities", env.known.quantities[0].unit === "MW", JSON.stringify(env.known.quantities));
check("task.rules-evidence", /quote/.test(env.rules.evidence), env.rules.evidence);
check("task.output-shape", env.output.schema === "u3ve.mathesis.llm-payload/1.2" && Array.isArray(env.output.refusals), JSON.stringify(Object.keys(env.output)));
const req = LLM.buildRequest({ provider: "custom", baseUrl: "http://127.0.0.1:1/v1", model: "m", key: "sk-secret-123456" }, { text: TEXT, context: { ladder } });
const body = JSON.parse(req.init.body);
check("task.body-has-ladder", /llm-task\/1\.1/.test(body.messages[1].content), body.messages[1].content.slice(0, 80));
check("task.key-not-in-body", body.messages.every((m) => m.content.indexOf("sk-secret-123456") < 0));
check("task.system-demands-quote", /quote/.test(body.messages[0].content), body.messages[0].content.slice(0, 80));

/* ---- 2. the evidence gate ------------------------------------------------ */
const exact = LLM.locateQuote(TEXT, "The gas unit P_gas covers the peak.");
check("quote.exact", exact.ok && exact.span[1] - exact.span[0] === "The gas unit P_gas covers the peak.".length, JSON.stringify(exact));
const folded = LLM.locateQuote(TEXT, "the GAS unit P_gas covers the peak.");
check("quote.folded", folded.ok && folded.folded === true, JSON.stringify(folded));
const absent = LLM.locateQuote(TEXT, "the turbine is efficient at part load");
check("quote.absent", absent.ok === false, JSON.stringify(absent));
const norm = LLM.normalizePayload(complete(), { text: TEXT });
check("evidence.all-verified", norm.evidence.verified === norm.evidence.rows && norm.evidence.unverified === 0, JSON.stringify(norm.evidence));

const paraphrased = complete();
paraphrased.symbols[0].quote = "the gas unit covers peak demand";
const normP = LLM.normalizePayload(paraphrased, { text: TEXT });
check("evidence.paraphrase-unverified", normP.evidence.unverified === 1, JSON.stringify(normP.evidence));
check("evidence.paraphrase-diagnostic", normP.diagnostics.some((d) => d.code === "LLM-EVIDENCE"), JSON.stringify(normP.diagnostics.map((d) => d.code)));

/* ---- 3. homogeneity is computed, not believed --------------------------- */
const bad = LLM.normalizePayload({
  symbols: [{ id: "T", unit: "K", role: "output", sort: "quantity" }, { id: "P", unit: "MW", role: "parameter", sort: "quantity", value: 3 }],
  equations: [{ id: "e", lhs: "T", rhs: "P", law: "definition" }]
}, { text: "" });
const badBank = LLM.toBank(bad.payload, {});
check("homogeneity.mismatch-false", badBank.equations[0].homogeneous === false, badBank.equations[0].homogeneous);
const unitless = LLM.toBank(LLM.normalizePayload({ symbols: [{ id: "x", role: "output" }, { id: "y", role: "parameter", value: 2 }], equations: [{ id: "e", lhs: "x", rhs: "2 * y" }] }, { text: "" }).payload, {});
check("homogeneity.unknown-null", unitless.equations[0].homogeneous === null, unitless.equations[0].homogeneous);
const good = LLM.toBank(norm.payload, {});
check("homogeneity.consistent-true", good.equations[0].homogeneous === true, good.equations[0].homogeneous);

/* ---- 4. the model may add, never erase ---------------------------------- */
const baseArtifacts = {
  evidence: { facts: [{ id: "local-1", kind: "quote", name: "The gas unit P_gas covers the peak.", locator: { span: [0, 10], sourceId: "text" } }], sources: [{ id: "text", method: "pipeline" }], located: 1 },
  terms: { terms: [{ lemma: "turbine", pos: "noun" }, { lemma: "runs", pos: "verb" }] },
  sorts: { sorts: [{ id: "object" }], violations: 0, checks: 1 },
  graph: { vertices: 2, edges: 1, hyperedges: [], isol: [] },
  signed: { signed: 0 },
  quantities: { quantities: [{ lemma: "P_gas", unit: "MW" }], withUnit: 1 },
  equations: { equations: [], homogeneous: 0 },
  laws: { laws: [] },
  system: { dof: 1, variables: 2, overConflicts: 0, blocks: 0 },
  validation: { holdout: 0, method: "synthetic", intervals: [] },
  twin: { observables: 0, estimator: false, updates: 0 }
};
const baseLadder = U.Ladder.evaluate(baseArtifacts);
const merged = LLM.buildReport(norm.payload, { provider: "custom", model: "m", text: TEXT, evidence: norm.evidence, base: baseArtifacts, baseLadder });
const mergedArt = merged.report.understanding.artifacts;
check("merge.local-fact-kept", mergedArt.evidence.facts.some((f) => f.id === "local-1"), JSON.stringify(mergedArt.evidence.facts.map((f) => f.id)));
check("merge.local-source-kept", mergedArt.evidence.sources.some((s) => s.id === "text"), JSON.stringify(mergedArt.evidence.sources));
check("merge.llm-quotes-added", mergedArt.evidence.facts.some((f) => String(f.id).startsWith("llm-fact-")), mergedArt.evidence.facts.length);
check("merge.llm-source-added", mergedArt.evidence.sources.some((s) => String(s.id).startsWith("llm:")), JSON.stringify(mergedArt.evidence.sources.map((s) => s.id)));
check("merge.level-up", merged.report.ladder.level > baseLadder.level, baseLadder.level + " -> " + merged.report.ladder.level);
check("merge.delta-closed", merged.report.llm.delta.closed.length > 0, JSON.stringify(merged.report.llm.delta.closed));
check("merge.delta-none-opened", merged.report.llm.delta.opened.length === 0, JSON.stringify(merged.report.llm.delta.opened));

/* An answer without quotes cannot close L0 even if it has symbols. */
const lazy = LLM.buildReport(LLM.normalizePayload({
  symbols: [{ id: "P", unit: "MW", role: "output", sort: "quantity" }],
  equations: [{ id: "e", lhs: "P", rhs: "2 * 3", law: "definition" }]
}, { text: TEXT }).payload, { provider: "custom", model: "m", text: TEXT });
check("lazy.no-L0", lazy.report.ladder.levels[0].pass === false, JSON.stringify(lazy.report.ladder.levels[0]));
check("lazy.frontier-0", lazy.report.ladder.level === 0, lazy.report.ladder.level);
check("lazy.evidence-none", lazy.report.llm.evidence === null || lazy.report.llm.evidence === undefined, JSON.stringify(lazy.report.llm.evidence));

/* ---- 5. refusals travel with the draft --------------------------------- */
check("refusals.carried", merged.report.llm.refusals.length === 1 && merged.report.llm.refusals[0].code === "TEXT-AMBIGUOUS", JSON.stringify(merged.report.llm.refusals));

/* ---- 6. no eval: a call expression is refused, not run ----------------- */
const hostile = LLM.toBank(LLM.normalizePayload({
  symbols: [{ id: "x", role: "output" }],
  equations: [{ id: "evil", lhs: "x", rhs: "process.exit(1)" }, { id: "ok", lhs: "x", rhs: "2 * 3" }]
}, { text: "" }).payload, {});
check("eval.refused", hostile.equations.length === 1 && hostile.equations[0].id === "ok", hostile.equations.map((e) => e.id).join(","));

/* ---- 7. connections: name, save, load, delete, key slots --------------- */
function store() {
  const data = {};
  return { data, getItem(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; }, setItem(k, v) { data[k] = String(v); }, removeItem(k) { delete data[k]; } };
}
const ls = store(), ss = store();
const cfgA = LLM.normalizeConfig({ name: "North CHP · gpt-4o-mini", provider: "custom", baseUrl: "http://127.0.0.1:9/v1", model: "gpt-4o-mini", key: "sk-aaaa-1111" });
const savedA = LLM.saveProfile(ls, cfgA);
check("profile.save", savedA.ok && savedA.name === "North CHP · gpt-4o-mini", JSON.stringify(savedA));
check("profile.listed", LLM.listProfiles(ls).some((p) => p.name === cfgA.name && p.model === "gpt-4o-mini"), JSON.stringify(LLM.listProfiles(ls)));
check("profile.no-key", !/sk-aaaa-1111/.test(ls.data[LLM.PROFILES_KEY]) && !/"key"/.test(ls.data[LLM.PROFILES_KEY]), ls.data[LLM.PROFILES_KEY]);
const cfgB = LLM.normalizeConfig({ name: "Ollama", provider: "ollama", model: "llama3.1" });
LLM.saveProfile(ls, cfgB);
check("profile.two", LLM.listProfiles(ls).length === 2, JSON.stringify(LLM.listProfiles(ls)));
const loaded = LLM.loadProfile(ls, "Ollama");
check("profile.load", loaded.ok && loaded.config.provider === "ollama" && loaded.config.name === "Ollama", JSON.stringify(loaded));
check("profile.active", LLM.profilesDoc(ls).active === "Ollama", LLM.profilesDoc(ls).active);
const gone = LLM.deleteProfile(ls, "Ollama");
check("profile.delete", gone.ok && LLM.listProfiles(ls).length === 1, JSON.stringify(LLM.listProfiles(ls)));
check("profile.missing", LLM.loadProfile(ls, "Ollama").code === "LLM-PROFILE-NOT-FOUND");
check("profile.default-name", LLM.connectionName({ provider: "openai", model: "gpt-4o" }) === "OpenAI · gpt-4o", LLM.connectionName({ provider: "openai", model: "gpt-4o" }));

const tabCfg = { name: "Tab only", provider: "openai", model: "gpt-4o-mini", key: "sk-tab-only", remember: false };
LLM.saveKey(ls, ss, tabCfg);
check("key.tab-only", ss.getItem(LLM.keySlot(tabCfg)) === "sk-tab-only" && !ls.getItem(LLM.keySlot(tabCfg)), JSON.stringify([ss.data, ls.data]));
const remCfg = { name: "Remembered", provider: "openai", model: "gpt-4o-mini", key: "sk-remembered", remember: true };
LLM.saveKey(ls, ss, remCfg);
check("key.remembered", ls.getItem(LLM.keySlot(remCfg)) === "sk-remembered" && !ss.getItem(LLM.keySlot(remCfg)), JSON.stringify([ss.data, ls.data]));
check("key.loaded", LLM.loadKey(ls, ss, remCfg) === "sk-remembered", LLM.loadKey(ls, ss, remCfg));
LLM.forgetKey(ls, ss, remCfg);
check("key.forgotten", LLM.loadKey(ls, ss, remCfg) === "", LLM.loadKey(ls, ss, remCfg));
LLM.saveKey(ls, ss, tabCfg);
const reloaded = LLM.normalizeConfig(Object.assign({}, tabCfg, { key: LLM.loadKey(ls, ss, tabCfg) }));
check("key.not-in-config", !LLM.loadConfig(ls).key && reloaded.key === "sk-tab-only", JSON.stringify(LLM.loadConfig(ls)));

/* ---- 8. a report carries the connection and the level map -------------- */
check("report.connection", merged.report.llm.connection === "" || typeof merged.report.llm.connection === "string", merged.report.llm.connection);
check("report.levels-10", merged.report.llm.levels.length === 10, merged.report.llm.levels.length);
check("report.evidence-counts", merged.report.llm.evidence.verified > 0, JSON.stringify(merged.report.llm.evidence));

const failed = checks.filter((c) => !c.ok);
for (const c of checks) console.log((c.ok ? "ok   " : "FAIL ") + c.id + (c.ok ? "" : " :: " + c.detail));
console.log("\n" + (checks.length - failed.length) + "/" + checks.length + " checks passed");
process.exit(failed.length ? 1 : 0);
