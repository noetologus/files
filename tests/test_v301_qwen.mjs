/* v30.1 Qwen: a provider without browser CORS must fail with an actionable
   code before the network, and a loopback relay must receive the real target
   and the key. Model ids are verified against /models instead of guessed. */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync("assets/mathesis/llm-client.js", "utf8"), { filename: "llm-client.js" });
const LLM = globalThis.U3VE.MathesisLLM;
const checks = [];
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? "" : String(detail) }); }

const qwen = LLM.provider("qwen");
check("qwen.preset", qwen && qwen.kind === "openai" && /dashscope/.test(qwen.baseUrl), qwen && qwen.baseUrl);
check("qwen.needs-proxy", qwen && qwen.needsProxy === true && qwen.jsonMode === "prompt", JSON.stringify(qwen));
check("qwen.models-hint", qwen && qwen.modelsHint.length >= 4 && qwen.models.indexOf("qwen-flash") >= 0, JSON.stringify(qwen && qwen.modelsHint));
check("qwen.clean-base", LLM.normalizeConfig({ provider: "qwen", baseUrl: "https://dashscope-intl.aliyuncs.com" }).baseUrl === "https://dashscope-intl.aliyuncs.com/compatible-mode/v1");

const direct = LLM.normalizeConfig({ provider: "qwen", baseUrl: qwen.baseUrl, model: "qwen-flash", key: "sk-qwen" });
const blocked = LLM.proxyRequired(direct);
check("qwen.direct-cors-code", blocked && blocked.code === "LLM-CORS-PROXY-REQUIRED", JSON.stringify(blocked));
check("qwen.direct-cors-hint", blocked && /llm-relay/.test(blocked.hint), blocked && blocked.hint);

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

  const failed = checks.filter((c) => !c.ok);
  for (const c of checks) console.log(`${c.ok ? "ok" : "FAIL"} ${c.id}${c.detail ? " · " + c.detail : ""}`);
  console.log(`V30.1 QWEN · ${checks.length - failed.length}/${checks.length} checks passed`);
  assert.equal(failed.length, 0, failed.map((c) => c.id).join(", "));
}).catch((e) => { console.error(e); process.exit(1); });
