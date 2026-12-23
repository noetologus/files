/* v30.1 Qwen: DashScope International is browser-CORS-ready, so the direct
   preset must not be blocked before the network. The Token Plan host is a
   different endpoint and still needs a relay/proxy. Model ids are verified
   against /models instead of guessed. */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync("assets/mathesis/llm-client.js", "utf8"), { filename: "llm-client.js" });
const LLM = globalThis.U3VE.MathesisLLM;
const checks = [];
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? "" : String(detail) }); }

const qwen = LLM.provider("qwen");
const token = LLM.provider("qwen-token-plan");
check("qwen.preset", qwen && qwen.kind === "openai" && /dashscope/.test(qwen.baseUrl), qwen && qwen.baseUrl);
check("qwen.direct", qwen && !qwen.needsProxy && qwen.jsonMode === "prompt", JSON.stringify(qwen));
check("qwen.models-hint", qwen && qwen.modelsHint.length >= 4 && qwen.models.indexOf("qwen-flash") >= 0, JSON.stringify(qwen && qwen.modelsHint));
check("qwen.clean-base", LLM.normalizeConfig({ provider: "qwen", baseUrl: "https://dashscope-intl.aliyuncs.com" }).baseUrl === "https://dashscope-intl.aliyuncs.com/compatible-mode/v1");
check("qwen-token.preset", token && token.kind === "openai" && token.needsProxy === true && /token-plan/.test(token.baseUrl), JSON.stringify(token));

const direct = LLM.normalizeConfig({ provider: "qwen", baseUrl: qwen.baseUrl, model: "qwen-flash", key: "sk-qwen" });
check("qwen.direct-allowed", LLM.proxyRequired(direct) === null, JSON.stringify(LLM.proxyRequired(direct)));
const tokenCfg = LLM.normalizeConfig({ provider: "qwen-token-plan", baseUrl: token.baseUrl, model: "qwen-flash", key: "sk-qwen" });
const blocked = LLM.proxyRequired(tokenCfg);
check("qwen-token.proxy-code", blocked && blocked.code === "LLM-CORS-PROXY-REQUIRED", JSON.stringify(blocked));
check("qwen-token.proxy-hint", blocked && /DashScope \(direct\)/.test(blocked.hint), blocked && blocked.hint);
const legacy = LLM.normalizeConfig({ provider: "qwen", baseUrl: token.baseUrl, model: "qwen-flash" });
check("qwen-token.legacy-migrates", legacy.provider === "qwen-token-plan", legacy.provider);
const back = LLM.normalizeConfig({ provider: "qwen-token-plan", baseUrl: qwen.baseUrl, model: "qwen-flash" });
check("qwen.direct-restores", back.provider === "qwen", back.provider);

let seen = null;
const fakeFetch = (url, init) => {
  seen = { url: String(url), init };
  return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify({ choices: [{ message: { content: "ready" }, finish_reason: "stop" }], usage: { total_tokens: 2 } })) });
};
const relayed = LLM.normalizeConfig({ provider: "qwen", baseUrl: qwen.baseUrl, proxy: "http://127.0.0.1:8787", model: "qwen-flash", key: "sk-qwen" });
check("qwen.proxy-allowed", LLM.proxyRequired(relayed) === null);
LLM.send(relayed, { text: "hi", fetch: fakeFetch, timeoutMs: 1000 }).then((res) => {
  check("qwen.relay-ok", res.ok === true, JSON.stringify(res));
  check("qwen.relay-url", seen && seen.url === "http://127.0.0.1:8787/chat/completions", seen && seen.url);
  const headers = seen && seen.init && seen.init.headers;
  check("qwen.relay-target", headers && headers["X-LLM-Target"] === "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", JSON.stringify(headers));
  check("qwen.relay-key", headers && headers.Authorization === "Bearer sk-qwen");

  const unknown = LLM.validateModel({ provider: "qwen", model: "opena/qwen3.8-max" }, ["qwen-flash", "qwen-plus"]);
  check("model.unknown", unknown.ok === false && unknown.code === "LLM-MODEL-UNKNOWN", JSON.stringify(unknown));
  const ok = LLM.validateModel({ provider: "qwen", model: "qwen-flash" }, ["qwen-flash", "qwen-plus"]);
  check("model.ok", ok.ok === true && ok.code === "LLM-MODEL-OK", JSON.stringify(ok));
  const none = LLM.validateModel({ provider: "qwen", model: "qwen-flash" }, []);
  check("model.no-list", none.ok === null && none.code === "LLM-MODELS-UNAVAILABLE", JSON.stringify(none));

  const modelFetch = (url) => {
    const u = String(url);
    const body = /\/models(\?|$)/.test(u)
      ? { data: [{ id: "qwen-flash" }, { id: "qwen-plus" }] }
      : { choices: [{ message: { content: "ready" }, finish_reason: "stop" }], usage: { total_tokens: 2 } };
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(body)) });
  };
  const bad = LLM.normalizeConfig({ provider: "qwen", baseUrl: qwen.baseUrl, model: "qwen3.8-flash", key: "sk-qwen" });
  const good = LLM.normalizeConfig({ provider: "qwen", baseUrl: qwen.baseUrl, model: "qwen-flash", key: "sk-qwen" });
  return Promise.all([
    LLM.testConnection(bad, { fetch: modelFetch, timeoutMs: 1000 }),
    LLM.testConnection(good, { fetch: modelFetch, timeoutMs: 1000 })
  ]).then(([badRes, goodRes]) => {
    check("test.rejects-unknown-model", badRes.ok === false && badRes.code === "LLM-MODEL-UNKNOWN", JSON.stringify(badRes));
    check("test.accepts-known-model", goodRes.ok === true, JSON.stringify(goodRes));
  });
}).then(() => {
  const failed = checks.filter((c) => !c.ok);
  for (const c of checks) console.log(`${c.ok ? "ok" : "FAIL"} ${c.id}${c.detail ? " · " + c.detail : ""}`);
  console.log(`V30.1 QWEN · ${checks.length - failed.length}/${checks.length} checks passed`);
  assert.equal(failed.length, 0, failed.map((c) => c.id).join(", "));
}).catch((e) => { console.error(e); process.exit(1); });
