/* v29.4 BYOK connector: a real HTTP server speaks the three dialects, and every
   answer crosses the syntax/dimension gate before it becomes a bank. */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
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

/* The answer the model is asked for: every row carries the quote that
   justifies it, so the evidence gate can check it against the text. */
const TEXT = [
  "The North CHP runs a gas turbine GT1 that feeds the city grid.",
  "The gas unit P_gas covers the peak.",
  "Wind adds to the balance P_wind.",
  "Demand P_load is 12.5 MW.",
  "The grid operator limits the gas unit P_gas to 18 MW."
].join(" ");
const GOOD = {
  schema: "u3ve.mathesis.llm-payload/1.1",
  entities: [{ name: "GT1", class: "process", quote: "a gas turbine GT1", reason: "the unit" },
             { name: "P_load", class: "quantity", quote: "Demand P_load is 12.5 MW.", reason: "demand" }],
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
  objective: { sense: "min", expr: "25 * P_gas", quote: "The gas unit P_gas covers the peak." },
  series: [],
  refusals: [{ code: "TEXT-AMBIGUOUS", construct: "efficiency", why: "the text gives no curve", unlock: "what is eta at part load?" }],
  notes: ["the text gives no price for wind"]
};

const requests = [];
let mode = "ok";
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    requests.push({ url: req.url, headers: req.headers, body: body ? JSON.parse(body) : null });
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Type", "application/json");
    if (mode === "auth") { res.statusCode = 401; res.end(JSON.stringify({ error: { message: "invalid api key" } })); return; }
    if (mode === "slow") { setTimeout(() => { res.end(JSON.stringify({ choices: [{ message: { content: "{}" } }] })); }, 400); return; }
    if (req.url.includes(":generateContent")) {
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(GOOD) }] } }] }));
      return;
    }
    if (req.url.endsWith("/messages")) {
      res.end(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(GOOD) }], usage: { input_tokens: 10 } }));
      return;
    }
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(GOOD) } }], usage: { total_tokens: 42 } }));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port + "/v1";

/* 1. OpenAI-compatible round trip over real HTTP */
const cfg = LLM.normalizeConfig({ provider: "custom", baseUrl: base, model: "test-model", key: "sk-test-123456789" });
const sent = await LLM.send(cfg, { text: "Gas Turbine 1 covers the peak." });
check("send.ok", sent.ok, sent.error && sent.error.message);
check("send.auth-header", requests[0].headers.authorization === "Bearer sk-test-123456789", requests[0].headers.authorization);
check("send.json-mode", requests[0].body.response_format && requests[0].body.response_format.type === "json_object");
check("send.system-prompt", /compiler, not a writer/.test(requests[0].body.messages[0].content));
check("send.latency", typeof sent.latencyMs === "number" && sent.latencyMs >= 0, sent.latencyMs);

/* 2. Parsing and normalizing the answer */
const parsed = LLM.parseJson(sent.text);
check("parse.json", parsed.ok, parsed.error);
const norm = LLM.normalizePayload(parsed.value, { text: TEXT });
check("normalize.ok", norm.ok);
check("normalize.entities", norm.payload.entities.length === 2, norm.payload.entities.length);
check("normalize.problems", norm.problems.length === 0, JSON.stringify(norm.problems));
check("evidence.verified", norm.evidence.verified === norm.evidence.rows && norm.evidence.rows > 0, JSON.stringify(norm.evidence));

/* 3. Bank + report through the same ladder as an imported bank */
const built = LLM.buildReport(norm.payload, { provider: "custom", model: "test-model", at: "2026-01-01T00:00:00.000Z", text: TEXT, evidence: norm.evidence });
const bank = built.bank;
check("bank.equations", bank.equations.length === 1, bank.equations.length);
check("bank.target-output", bank.symbols.P_total.role === "output" && bank.symbols.P_total.range === false,
  bank.symbols.P_total.role + "/" + bank.symbols.P_total.range);
check("bank.parameter", bank.symbols.P_load.role === "parameter" && bank.symbols.P_load.value === 12.5,
  bank.symbols.P_load.role + "=" + bank.symbols.P_load.value);
check("bank.constraint", bank.constraints.length === 1 && bank.constraints[0].op === "<=");
check("bank.entities", bank.entities.length === 2, bank.entities.length);
check("bank.no-error", (bank.diagnostics || []).every((d) => d.severity !== "error"), JSON.stringify(bank.diagnostics));
check("report.ladder", built.report && built.report.ladder && built.report.ladder.level >= 7,
  built.report && built.report.ladder && built.report.ladder.level);
check("report.llm-meta", built.report && built.report.llm && built.report.llm.model === "test-model");
check("report.solve", (() => {
  const solved = U.SolverCore.solve({ bank: bank }, {});
  const v = solved.values || {};
  const residual = v.P_total - (v.P_wind + v.P_gas - v.P_load);
  return solved.ok && Math.abs(residual) < 1e-6;
})(), "the solved point satisfies P_total = P_wind + P_gas - P_load");

/* 4. A syntactically broken row is refused, never repaired */
const broken = LLM.normalizePayload({
  symbols: [{ id: "P", unit: "MW" }],
  equations: [{ id: "bad", lhs: "P", rhs: "2 * (3 +" }, { id: "good", lhs: "Q", rhs: "2 * 3" }]
}).payload;
const brokenBank = LLM.toBank(broken, {});
check("gate.syntax-dropped", brokenBank.equations.length === 1 && brokenBank.equations[0].id === "good",
  brokenBank.equations.map((e) => e.id).join(","));
check("gate.syntax-diagnostic", brokenBank.diagnostics.some((d) => d.code === "LLM-SYNTAX-REJECTED"),
  JSON.stringify(brokenBank.diagnostics.map((d) => d.code)));

/* 5. A dimension mismatch is kept and reported (L5 must see it) */
const dim = LLM.toBank(LLM.normalizePayload({
  symbols: [{ id: "T", unit: "K", role: "output" }, { id: "P", unit: "MW", role: "parameter", value: 3 }],
  equations: [{ id: "e", lhs: "T", rhs: "P" }]
}).payload, {});
check("gate.dim-reported", dim.diagnostics.some((d) => /LLM-DIM|UNIT-SCALE/.test(d.code)), JSON.stringify(dim.diagnostics.map((d) => d.code)));

/* 6. HTTP errors carry a hint; a slow endpoint times out */
mode = "auth";
const unauth = await LLM.send(cfg, { text: "x" });
check("error.401", !unauth.ok && unauth.error.status === 401 && /key/i.test(unauth.error.hint), JSON.stringify(unauth.error));
mode = "slow";
const slow = await LLM.send(cfg, { text: "x", timeoutMs: 60 });
check("error.timeout", !slow.ok && slow.error.code === "LLM-TIMEOUT", JSON.stringify(slow.error));
mode = "ok";

/* 7. Anthropic and Gemini request shapes */
const aReq = LLM.buildRequest({ provider: "anthropic", baseUrl: "https://api.anthropic.com/v1", model: "claude-sonnet-4-5", key: "k" }, { text: "x" });
check("anthropic.url", aReq.url === "https://api.anthropic.com/v1/messages", aReq.url);
check("anthropic.browser-header", aReq.init.headers["anthropic-dangerous-direct-browser-access"] === "true");
check("anthropic.system-outside", !!JSON.parse(aReq.init.body).system && !JSON.parse(aReq.init.body).messages.some((m) => m.role === "system"));
const gReq = LLM.buildRequest({ provider: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.5-flash", key: "gk" }, { text: "x" });
check("gemini.url", /:generateContent\?key=gk$/.test(gReq.url), gReq.url);
check("gemini.json-mode", JSON.parse(gReq.init.body).generationConfig.responseMimeType === "application/json");

/* 8. Key handling: masked, and never written into the connection record */
const store = { data: {}, getItem(k) { return this.data[k] || null; }, setItem(k, v) { this.data[k] = v; }, removeItem(k) { delete this.data[k]; } };
LLM.saveConfig(store, { provider: "custom", baseUrl: base, model: "m", key: "sk-secret-value", remember: false });
check("key.not-persisted", !JSON.parse(store.data[LLM.CONFIG_KEY]).key, JSON.parse(store.data[LLM.CONFIG_KEY]).key);
LLM.saveConfig(store, { provider: "custom", baseUrl: base, model: "m", key: "sk-secret-value", remember: true });
check("key.never-in-config", JSON.parse(store.data[LLM.CONFIG_KEY]).key === "");
const session = { data: {}, getItem(k) { return this.data[k] || null; }, setItem(k, v) { this.data[k] = v; }, removeItem(k) { delete this.data[k]; } };
const keyRef = LLM.saveKey(store, session, { provider: "custom", baseUrl: base, model: "m", key: "sk-secret-value", remember: true });
check("key.persisted-when-asked", store.data[LLM.KEY_PREFIX + keyRef] === "sk-secret-value");
check("key.masked", LLM.maskKey("sk-secret-value") === "sk-" + "•".repeat(8) + "alue", LLM.maskKey("sk-secret-value"));
check("config.roundtrip", LLM.loadConfig(store).model === "m");

/* 9. Holdout validation is computed, not asserted by the model */
const TEXT_S = "The measured load P_load rises with the hour t. The sensor meter records the load P_load. The site feeds the city grid. The load P_load grows by 0.5 MW every hour t.";
const XS = Array.from({ length: 20 }, (_, i) => i + 1), YS = XS.map((x) => 10 + 0.5 * x);
const seriesNorm = LLM.normalizePayload({
  symbols: [
    { id: "P_load", label: "load", unit: "MW", role: "output", sort: "quantity", quote: "The measured load P_load rises with the hour t." },
    { id: "a", label: "base load", unit: "MW", role: "parameter", sort: "quantity", value: 10, quote: "The measured load P_load rises with the hour t." },
    { id: "b", label: "slope", unit: "MW/h", role: "parameter", sort: "quantity", value: 0.5, quote: "The load P_load grows by 0.5 MW every hour t." },
    { id: "t", label: "hour", unit: "h", role: "independent", sort: "quantity", quote: "every hour t" },
    { id: "meter", label: "sensor", unit: "", role: "constant", sort: "asset", quote: "The sensor meter records the load P_load." },
    { id: "site", label: "site", unit: "", role: "constant", sort: "place", quote: "The site feeds the city grid." }
  ],
  relations: [
    { from: "meter", to: "P_load", sign: 1, kind: "measures", quote: "The sensor meter records the load P_load." },
    { from: "t", to: "P_load", sign: 1, kind: "increases", quote: "The measured load P_load rises with the hour t." },
    { from: "site", to: "meter", sign: 1, kind: "contains", quote: "The site feeds the city grid." }
  ],
  equations: [{ id: "fit", lhs: "P_load", rhs: "a + b * t", law: "constitutive", quote: "The measured load P_load rises with the hour t." }],
  series: [{ id: "P_load", unit: "MW", x: XS, y: YS, quote: "The measured load P_load rises with the hour t." }]
}, { text: TEXT_S });
const seriesPayload = seriesNorm.payload;
const withSeries = LLM.buildReport(seriesPayload, { provider: "custom", model: "m", text: TEXT_S, evidence: seriesNorm.evidence });
check("validation.holdout", withSeries.validation && withSeries.validation.holdout > 0, JSON.stringify(withSeries.validation && withSeries.validation.holdout));
check("validation.r2", withSeries.validation && Math.abs(withSeries.validation.r2 - 1) < 1e-6, withSeries.validation && withSeries.validation.r2);
/* A holdout fit reports the number of parameters it moved, so the twin gate
   has the `updates > 0` evidence it requires and L9 closes. The old client
   returned no `updates` and could never reach L9 by this path. */
check("ladder.frontier", withSeries.report && withSeries.report.ladder.level === 10, withSeries.report && withSeries.report.ladder.level);
check("ladder.L9-passed", withSeries.report && withSeries.report.ladder.levels[9].pass === true,
  JSON.stringify(withSeries.report && withSeries.report.ladder.levels[9]));
check("ladder.L9-updates", withSeries.report && withSeries.report.llm.validation.updates > 0,
  withSeries.report && JSON.stringify(withSeries.report.llm.validation));
check("ladder.L8-passed", withSeries.report && withSeries.report.ladder.levels[8].pass === true,
  JSON.stringify(withSeries.report && withSeries.report.ladder.levels[8]));
check("ladder.validation-honest", withSeries.bank.meta.validation.method === "holdout" && withSeries.bank.meta.validation.holdout > 0);

/* 10. No series means no validation claim */
const noSeries = LLM.buildReport(norm.payload, { provider: "custom", model: "m" });
check("validation.absent", noSeries.validation === null && !(noSeries.bank.meta && noSeries.bank.meta.validation));
check("ladder.below-L9", noSeries.report.ladder.level < 9, noSeries.report.ladder.level);

server.close();
const failed = checks.filter((c) => !c.ok);
for (const c of checks) console.log((c.ok ? "ok   " : "FAIL ") + c.id + (c.ok ? "" : " :: " + c.detail));
console.log("\n" + (checks.length - failed.length) + "/" + checks.length + " checks passed");
process.exit(failed.length ? 1 : 0);
