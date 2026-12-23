/* v29.7 LLM connector: per-profile key slots, provider quirks, connection
   test matrix, chunking, repair, and the ladder merge fixes. The transport
   tests in test_v294 and the contract tests in test_v30 stay separate. */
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
function store() {
  const data = new Map();
  return {
    data,
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); }
  };
}
function jsonResponse(value, status = 200) {
  const body = typeof value === "string" ? value : JSON.stringify(value);
  return { ok: status >= 200 && status < 300, status, text: () => Promise.resolve(body) };
}
function openAi(content) { return jsonResponse({ choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }], usage: { total_tokens: 10 } }); }

/* ---- 1. keys belong to a connection, not to the browser ------------------ */
const ls = store(), ss = store();
const openai = { name: "OpenAI prod", provider: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", key: "sk-openai", remember: false };
const anthropic = { name: "Claude", provider: "anthropic", baseUrl: "https://api.anthropic.com/v1", model: "claude-haiku-4-5", key: "sk-ant", remember: true };
const a = LLM.saveProfile(ls, openai);
const b = LLM.saveProfile(ls, anthropic);
LLM.saveKey(ls, ss, openai);
LLM.saveKey(ls, ss, anthropic);
check("key.profile-a", LLM.loadKey(ls, ss, { name: "OpenAI prod", provider: "openai", model: "gpt-4o-mini" }) === "sk-openai");
check("key.profile-b", LLM.loadKey(ls, ss, { name: "Claude", provider: "anthropic", model: "claude-haiku-4-5" }) === "sk-ant");
check("key.no-cross-talk", LLM.loadKey(ls, ss, { name: "DeepSeek", provider: "deepseek", model: "deepseek-chat" }) === "");
check("key.slot-names", a.keyRef !== b.keyRef && a.keyRef.indexOf("openai") >= 0, a.keyRef + " / " + b.keyRef);
const savedDoc = JSON.parse(ls.getItem(LLM.PROFILES_KEY));
check("profile.no-secret", !/"key"\s*:/.test(ls.getItem(LLM.PROFILES_KEY)), "profiles never carry a key");
LLM.saveConfig(ls, openai);
check("config.no-secret", !ls.getItem(LLM.CONFIG_KEY).includes("sk-openai") && JSON.parse(ls.getItem(LLM.CONFIG_KEY)).key === "", ls.getItem(LLM.CONFIG_KEY));
check("profile.keyref-stored", savedDoc.items["Claude"].keyRef === b.keyRef);
const loaded = LLM.loadProfile(ls, "Claude");
check("profile.use-own-key", loaded.ok && LLM.loadKey(ls, ss, loaded.config) === "sk-ant");
const exported = LLM.exportProfiles(ls);
check("profile.export-no-keys", !JSON.stringify(exported).includes("sk-ant") && !JSON.stringify(exported).includes("sk-openai"));
const target = store();
const imported = LLM.importProfiles(target, exported, { merge: true });
check("profile.import", imported.added === 2 && LLM.listProfiles(target).length === 2, JSON.stringify(imported));
const poisoned = LLM.importProfiles(target, { items: { Bad: { provider: "openai", baseUrl: "https://x", key: "sk-leak" } } });
check("profile.import-refuses-key", poisoned.added === 0 && poisoned.refused.length === 1, JSON.stringify(poisoned));

/* ---- 2. request quirks --------------------------------------------------- */
const reasoning = LLM.buildRequest({ provider: "openai", baseUrl: "https://api.openai.com/v1", model: "o3-mini", key: "k" }, { text: "x" });
const rBody = JSON.parse(reasoning.init.body);
check("quirks.reasoning-tokens", rBody.max_completion_tokens === 8000 && rBody.max_tokens === undefined, JSON.stringify(Object.keys(rBody)));
check("quirks.reasoning-no-temperature", rBody.temperature === undefined);
check("quirks.reasoning-developer", rBody.messages[0].role === "developer");
const promptMode = LLM.buildRequest({ provider: "ollama", baseUrl: "http://localhost:11434/v1", model: "llama3.1", jsonMode: "prompt" }, { text: "x" });
check("quirks.prompt-mode", JSON.parse(promptMode.init.body).response_format === undefined);
const local = LLM.provider("ollama");
check("preset.ollama-loopback", local.baseUrl === "http://localhost:11434/v1", local.baseUrl);
check("preset.lmstudio-loopback", LLM.provider("lmstudio").baseUrl === "http://localhost:1234/v1");
/* A pasted method URL and a pasted "Bearer " prefix are common; neither may
   produce a doubled path or a doubled auth scheme. */
const pasted = LLM.normalizeConfig({ provider: "openai", baseUrl: "https://api.openai.com/v1/chat/completions/", model: "gpt-4o-mini", key: " Bearer sk-x " });
check("config.pasted-url", pasted.baseUrl === "https://api.openai.com/v1" && pasted.key === "sk-x", pasted.baseUrl + " / " + pasted.key);
const pastedGemini = LLM.normalizeConfig({ provider: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", model: "models/gemini-2.5-flash", key: "k" });
check("config.gemini-url", pastedGemini.baseUrl === "https://generativelanguage.googleapis.com/v1beta" && pastedGemini.model === "gemini-2.5-flash", pastedGemini.baseUrl + " / " + pastedGemini.model);

/* ---- 3. one retry when a gateway rejects a field ------------------------- */
let calls = 0;
const flaky = () => {
  calls++;
  if (calls === 1) return Promise.resolve(jsonResponse({ error: { message: "response_format is not supported" } }, 400));
  return Promise.resolve(openAi("{\"ok\":true}"));
};
const fallback = await LLM.send({ provider: "custom", baseUrl: "http://localhost:9/v1", model: "m", key: "" }, { text: "x", fetch: flaky });
check("fallback.retry", fallback.ok && fallback.fallback === true && calls === 2, JSON.stringify(fallback.error || {}));
check("fallback.prompt", fallback.jsonMode === "prompt", fallback.jsonMode);

/* ---- 4. test matrix ------------------------------------------------------ */
const seen = [];
const matrixFetch = (url, init) => {
  seen.push({ url, body: init && init.body ? JSON.parse(init.body) : null });
  if (/\/models$/.test(url)) return Promise.resolve(jsonResponse({ data: [{ id: "gpt-4o-mini" }, { id: "m2" }] }));
  return Promise.resolve(openAi("ready"));
};
const tested = await LLM.testConnection({ provider: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", key: "k" }, { fetch: matrixFetch, at: "2026-12-22T00:00:00Z" });
check("test.ok", tested.ok === true && tested.jsonMode === "json_object", JSON.stringify(tested.error || {}));
check("test.models", tested.models.length === 2, JSON.stringify(tested.models));
check("test.lastTest", tested.lastTest && tested.lastTest.ok && tested.lastTest.jsonMode === "json_object", JSON.stringify(tested.lastTest));
check("test.three-steps", tested.steps.map((s) => s.id).join(",") === "chat,json,models", JSON.stringify(tested.steps));
/* OpenAI's chat 401 hides behind CORS; /models carries the header, so the
   test must still name the rejected key instead of "Failed to fetch". */
const corsHidden = (url) => /\/models$/.test(url)
  ? Promise.resolve(jsonResponse({ error: { message: "Incorrect API key" } }, 401))
  : Promise.reject(new TypeError("Failed to fetch"));
const hidden = await LLM.testConnection({ provider: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", key: "bad" }, { fetch: corsHidden });
check("test.cors-hidden-401", !hidden.ok && hidden.error.code === "LLM-HTTP" && hidden.error.status === 401 && /key/i.test(hidden.error.hint), JSON.stringify(hidden.error || {}));
check("test.cors-hidden-steps", hidden.steps.map((s) => s.id).join(",") === "chat,models", JSON.stringify(hidden.steps));
/* Reasoning models spend output tokens on thinking. A 16-token ping comes
   back empty and used to look like a rejected key. */
const budgets = [];
const budgetFetch = (url, init) => {
  if (/\/models$/.test(url)) return Promise.resolve(jsonResponse({ data: [{ id: "gpt-5" }] }));
  const body = JSON.parse(init.body);
  budgets.push(body.max_completion_tokens || body.max_tokens || body.generationConfig.maxOutputTokens);
  return Promise.resolve(openAi("ready"));
};
const reasoningTest = await LLM.testConnection({ provider: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-5", key: "k" }, { fetch: budgetFetch });
check("test.reasoning-budget", reasoningTest.ok && budgets[0] >= 512 && budgets[1] >= 1024, JSON.stringify(budgets));
const lengthFetch = () => Promise.resolve(jsonResponse({ choices: [{ message: { content: "" }, finish_reason: "length" }] }));
const length = await LLM.send({ provider: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-5", key: "k" }, { text: "x", fetch: lengthFetch });
check("send.length-hint", !length.ok && /token limit/.test(length.error.message), JSON.stringify(length.error));
/* Chrome's Private Network Access rejects a public https page calling
   loopback; the code must say so instead of blaming CORS. */
const oldLocation = globalThis.location;
globalThis.location = { protocol: "https:" };
const pna = await LLM.send({ provider: "ollama", baseUrl: "http://127.0.0.1:11434/v1", model: "llama3.1", key: "" },
  { text: "x", fetch: () => Promise.reject(new TypeError("Failed to fetch")) });
check("test.pna-hint", pna.error.code === "LLM-PNA" && /Private Network Access/.test(pna.error.hint), JSON.stringify(pna.error));
globalThis.location = oldLocation;
const geminiKey = LLM.send({ provider: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.5-flash", key: "bad" },
  { text: "x", fetch: () => Promise.resolve(jsonResponse({ error: { message: "API key not valid. Please pass a valid API key." } }, 400)) });
const gk = await geminiKey;
check("test.gemini-key", gk.error.reason === "auth" && /key/i.test(gk.error.hint), JSON.stringify(gk.error));

/* ---- 5. chunking and map-reduce ----------------------------------------- */
const longText = Array.from({ length: 80 }, (_, i) => "Sentence " + i + " describes the gas unit and its load in the city grid.").join(" ");
const chunks = LLM.chunkText(longText, { provider: "ollama", baseUrl: "http://localhost:11434/v1", model: "llama3.1", contextWindow: 4096 }, {});
check("chunk.splits", chunks.length > 1 && chunks.every((c) => c.text.length > 0), chunks.length);
check("chunk.covers-tail", longText.slice(-40).trim().length > 0 && chunks[chunks.length - 1].text.indexOf(longText.slice(-40, -10)) >= 0, chunks[chunks.length - 1].text.slice(-80));
let mapCalls = 0;
const mapFetch = () => {
  mapCalls++;
  return Promise.resolve(openAi({ schema: "u3ve.mathesis.llm-payload/1.2", symbols: [{ id: "S" + mapCalls, label: "s" + mapCalls, unit: "MW", role: "independent", sort: "quantity" }], equations: [] }));
};
const mapped = await LLM.runTask({ provider: "ollama", baseUrl: "http://localhost:11434/v1", model: "llama3.1", contextWindow: 4096 }, { text: longText, fetch: mapFetch, repair: false });
check("chunk.run", mapped.ok && mapped.chunks > 1 && mapCalls === mapped.chunks, JSON.stringify({ ok: mapped.ok, chunks: mapped.chunks, calls: mapCalls }));
check("chunk.merge", Object.keys(mapped.bank.symbols || {}).length === mapped.chunks, JSON.stringify(Object.keys(mapped.bank.symbols || {})));

/* ---- 6. repair loop ------------------------------------------------------ */
const payloadBad = { schema: "u3ve.mathesis.llm-payload/1.2", symbols: [{ id: "P_gas", label: "gas", unit: "MW", role: "independent", sort: "quantity", quote: "this sentence is absent" }], equations: [] };
const payloadGood = { schema: "u3ve.mathesis.llm-payload/1.2", symbols: [{ id: "P_gas", label: "gas", unit: "MW", role: "independent", sort: "quantity", quote: "The gas unit P_gas covers the peak." }], equations: [] };
let repairCalls = 0;
const repairFetch = () => {
  repairCalls++;
  return Promise.resolve(openAi(repairCalls === 1 ? payloadBad : payloadGood));
};
const repaired = await LLM.runTask({ provider: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", key: "k" }, { text: "The gas unit P_gas covers the peak.", fetch: repairFetch });
check("repair.used", repaired.ok && repaired.repaired === true && repairCalls === 2, JSON.stringify({ ok: repaired.ok, repaired: repaired.repaired, calls: repairCalls }));
check("repair.evidence", repaired.norm.evidence.verified === 1 && repaired.norm.evidence.unverified === 0, JSON.stringify(repaired.norm.evidence));

/* ---- 7. ladder merge fixes ---------------------------------------------- */
const bank = LLM.toBank({
  schema: "u3ve.mathesis.llm-payload/1.2",
  symbols: [
    { id: "x", label: "load", unit: "MW", role: "independent", sort: "quantity" },
    { id: "y", label: "output", unit: "MW", role: "output", sort: "quantity" }
  ],
  equations: [{ id: "e1", lhs: "y", rhs: "2 * x", law: "definition" }]
}, { provider: "openai", model: "m" });
const artifacts = LLM.artifactsFor(bank, {
  symbols: [
    { id: "x", label: "load", unit: "MW", role: "independent", sort: "" },
    { id: "y", label: "output", unit: "MW", role: "output", sort: "quantity" }
  ],
  equations: [{ id: "e1", lhs: "y", rhs: "2 * x", law: "definition" }]
}, { base: { system: { dof: 3 }, sorts: { sorts: [{ id: "quantity" }, { id: "process" }, { id: "entity" }], violations: 0, checks: 3 } } });
check("merge.dof-recomputed", artifacts.system.dof === 0, JSON.stringify(artifacts.system));
check("merge.no-sort-regression", artifacts.sorts.violations === 0 && artifacts.sorts.untyped === 1, JSON.stringify(artifacts.sorts));
const monotone = LLM.applyMonotone(
  { levels: [{ level: 0, pass: true }, { level: 1, pass: false, label: "Terms", missing: ["verb"] }], level: 1, label: "Terms", missing: ["verb"] },
  { levels: [{ level: 0, pass: true }, { level: 1, pass: true }] }
);
check("merge.monotone", monotone.levels[1].pass === true && monotone.levels[1].inherited === true && monotone.level === 2, JSON.stringify(monotone));

/* ---- 8. offline ladder: units and signs --------------------------------- */
const offlineText = "Газовый блок мощностью 12 МВт повышает выработку. Нагрузка 30 МВт снижает резерв. Оператор ограничивает подачу.";
const lex = U.MathesisLexicon.analyze(offlineText);
const onto = U.MathesisOntology.build(lex, {});
const units = Object.values(onto.classes).filter((c) => c.unit).map((c) => c.unit);
check("offline.units-from-text", units.indexOf("МВт") >= 0, JSON.stringify(units));
const signedEdges = (lex.relations || []).filter((r) => r.polarity === 1 || r.polarity === -1);
check("offline.signed-edges", signedEdges.length >= 1, JSON.stringify((lex.relations || []).map((r) => [r.verb, r.polarity])));

/* ---- report ------------------------------------------------------------- */
let failed = 0;
for (const c of checks) {
  if (!c.ok) failed++;
  console.log((c.ok ? "ok  " : "FAIL") + " " + c.id + (c.detail && !c.ok ? " :: " + c.detail : ""));
}
console.log("\n" + (checks.length - failed) + "/" + checks.length + " checks passed");
process.exit(failed ? 1 : 0);
