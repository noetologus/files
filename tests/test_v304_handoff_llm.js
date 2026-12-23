/* v30.4 Qwen Token Plan handoff: the panel talks to tools/llm-relay.py, the
   relay talks to the endpoint, and the connection survives Test → Save → Use.

   Nothing here is mocked: the test starts the real relay as a process and a
   real HTTP upstream, then drives the real connector over the network. It
   covers the three failures a green unit test used to hide:
     * a relay that was never started (LLM-RELAY-DEAD, not LLM-NETWORK);
     * a profile that loses its proxy and blocks after a reload;
     * a model id the endpoint's /models does not know (LLM-MODEL-UNKNOWN). */
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const vm = require("node:vm");

globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync("assets/mathesis/llm-client.js", "utf8"), { filename: "llm-client.js" });
const LLM = globalThis.U3VE.MathesisLLM;

const TOKEN_PLAN = "https://token-plan.maas.qwencloudapi.com/compatible-mode/v1";
const checks = [];
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? "" : String(detail) }); }

/* The in-memory storage adapter: the same port shape a browser provides, so
   save/load is exercised rather than stubbed. */
function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    dump: () => Object.fromEntries(map),
  };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function startUpstream() {
  const seen = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body: raw });
      const send = (obj, code = 200) => {
        const data = JSON.stringify(obj);
        res.writeHead(code, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) });
        res.end(data);
      };
      if (req.method === "GET" && req.url.endsWith("/models")) {
        return send({ object: "list", data: [{ id: "qwen-flash" }, { id: "qwen-plus" }, { id: "qwen-max" }] });
      }
      if (req.method === "POST" && req.url.endsWith("/chat/completions")) {
        let prompt = "";
        try { prompt = JSON.stringify(JSON.parse(raw)); } catch (e) { prompt = raw; }
        const content = /single word ready/i.test(prompt) ? "ready" : "{\"ok\":true}";
        return send({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { total_tokens: 4 } });
      }
      return send({ error: { message: "no route " + req.method + " " + req.url } }, 404);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, seen, port: server.address().port }));
  });
}

async function startRelay(target, port) {
  const child = spawn("python3", ["tools/llm-relay.py"], {
    cwd: path.resolve("."),
    env: { ...process.env, RELAY_TARGET: target, RELAY_PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (d) => { output += d; });
  child.stderr.on("data", (d) => { output += d; });
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/__relay`);
      if (res.ok) return { child, output: () => output };
    } catch (e) { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 80));
  }
  child.kill();
  throw new Error("relay did not start: " + output);
}

function stop(child) {
  return new Promise((resolve) => {
    if (!child || child.killed) return resolve();
    child.once("exit", () => resolve());
    child.kill("SIGTERM");
    setTimeout(() => { try { child.kill("SIGKILL"); } catch (e) {} resolve(); }, 2000);
  });
}

async function main() {
  const upstream = await startUpstream();
  const relayPort = await freePort();
  const relay = await startRelay(`http://127.0.0.1:${upstream.port}`, relayPort);
  const proxy = `http://localhost:${relayPort}`;
  const deadPort = await freePort();

  try {
    /* --- presets, alias, route ------------------------------------------- */
    const preset = LLM.provider("qwen-token-plan");
    check("preset.proxy-required", preset && preset.needsProxy === true, JSON.stringify(preset && preset.id));
    check("preset.canonical-base", preset && preset.baseUrl === TOKEN_PLAN, preset && preset.baseUrl);

    const alias = LLM.normalizeConfig({ provider: "qwen-token-plan", baseUrl: "https://token-plan.maas.qwencodeapi.com" });
    check("alias.canonicalised", alias.baseUrl === TOKEN_PLAN, alias.baseUrl);
    check("alias.detected-as-token-plan", LLM.isTokenPlanHost("https://token-plan.maas.qwencodeapi.com/compatible-mode/v1") === true);

    const noRelay = LLM.normalizeConfig({ provider: "qwen-token-plan", baseUrl: TOKEN_PLAN, model: "qwen-flash", key: "sk-x" });
    const blocked = LLM.proxyRequired(noRelay);
    check("route.blocked-without-proxy", blocked && blocked.code === "LLM-CORS-PROXY-REQUIRED", JSON.stringify(blocked && blocked.code));
    check("route.hint-names-relay", blocked && /RELAY_TARGET=https:\/\/token-plan\.maas\.qwencloudapi\.com python3 tools\/llm-relay\.py/.test(blocked.hint), blocked && blocked.hint);

    const cfg = LLM.normalizeConfig({
      name: "Token Plan · relay", provider: "qwen-token-plan", baseUrl: TOKEN_PLAN,
      model: "qwen-flash", key: "sk-token-plan-secret", proxy,
    });
    check("route.unblocked-with-proxy", LLM.proxyRequired(cfg) === null);
    check("route.label", LLM.routeOf(cfg).label === `relay ${proxy}`, LLM.routeOf(cfg).label);
    check("route.mode", LLM.routeOf(cfg).mode === "relay", LLM.routeOf(cfg).mode);

    /* --- relay liveness -------------------------------------------------- */
    const probe = await LLM.relayProbe(cfg, { timeoutMs: 3000 });
    check("relay.probe-ok", probe.ok === true && probe.code === "LLM-RELAY-OK", JSON.stringify(probe));
    check("relay.probe-identifies-itself", probe.relayId === "u3ve.llm-relay/1.0", probe.relayId);
    check("relay.probe-names-target", probe.target === `http://127.0.0.1:${upstream.port}`, probe.target);

    const deadCfg = { ...cfg, proxy: `http://127.0.0.1:${deadPort}` };
    const deadProbe = await LLM.relayProbe(deadCfg, { timeoutMs: 1500 });
    check("dead-relay.probe", deadProbe.ok === false && deadProbe.code === "LLM-RELAY-DEAD", JSON.stringify(deadProbe.code));
    check("dead-relay.hint", /llm-relay\.py/.test(deadProbe.hint || ""), deadProbe.hint);

    const deadSend = await LLM.send({ ...deadCfg, key: "sk-x" }, { text: "hi", timeoutMs: 1500 });
    check("dead-relay.send-code", deadSend.ok === false && deadSend.error.code === "LLM-RELAY-DEAD", JSON.stringify(deadSend.error && deadSend.error.code));
    const deadTest = await LLM.testConnection({ ...deadCfg, key: "sk-x" }, { timeoutMs: 1500 });
    check("dead-relay.test-code", deadTest.ok === false && deadTest.error.code === "LLM-RELAY-DEAD", JSON.stringify(deadTest.error && deadTest.error.code));

    /* --- the real request path through the relay ------------------------- */
    const test = await LLM.testConnection(cfg, { timeoutMs: 8000 });
    check("test.connected", test.ok === true, JSON.stringify(test.error || test.code));
    check("test.json-mode", test.ok && /^(json_object|prompt)$/.test(test.jsonMode), test.jsonMode);
    check("test.model-list", test.ok && test.models.indexOf("qwen-flash") >= 0, JSON.stringify(test.models));
    const upstreamChat = upstream.seen.find((r) => r.url.endsWith("/chat/completions"));
    check("relay.forwarded-chat", !!upstreamChat, JSON.stringify(upstream.seen.map((r) => r.url)));
    check("relay.forwarded-key", upstreamChat && upstreamChat.headers.authorization === "Bearer sk-token-plan-secret", upstreamChat && upstreamChat.headers.authorization);
    check("relay.key-not-in-body", upstreamChat && upstreamChat.body.indexOf("sk-token-plan-secret") < 0, "the key must travel in Authorization only");

    const typo = LLM.normalizeConfig({ ...cfg, model: "qwen-flsh" });
    const verifyBad = await LLM.verifyModel(typo, { timeoutMs: 8000 });
    check("model.typo-refused", verifyBad.ok === false && verifyBad.code === "LLM-MODEL-UNKNOWN", JSON.stringify(verifyBad.code));
    const verifyGood = await LLM.verifyModel(cfg, { timeoutMs: 8000 });
    check("model.verified", verifyGood.ok === true, JSON.stringify(verifyGood.error || verifyGood.code));

    /* --- Test → Save → Use, across a reload ------------------------------ */
    const storage = memoryStorage();
    const session = memoryStorage();
    LLM.saveConfig(storage, cfg);
    const saved = LLM.saveProfile(storage, cfg);
    check("save.listed", saved.profiles.some((p) => p.name === "Token Plan · relay"), JSON.stringify(saved.profiles));
    const listed = saved.profiles.find((p) => p.name === "Token Plan · relay");
    check("save.keeps-proxy", listed && listed.proxy === proxy, listed && listed.proxy);

    cfg.keyRef = LLM.saveKey(storage, session, cfg);
    const reload = LLM.loadProfile(memoryStorageRead(storage), "Token Plan · relay");
    check("use.profile-loads", reload.ok === true, JSON.stringify(reload));
    check("use.proxy-survives", reload.ok && reload.config.proxy === proxy, reload.ok && reload.config.proxy);
    check("use.not-blocked", reload.ok && LLM.proxyRequired(reload.config) === null);
    const keyAfter = LLM.loadKey(storage, session, reload.config);
    check("use.key-restored", keyAfter === "sk-token-plan-secret", keyAfter);

    /* --- the LLM handoff envelope -------------------------------------- */
    const envelope = LLM.taskEnvelope("The gas unit P_gas covers the peak.", { ladder: { level: 3, label: "Dimensions" }, terms: [], quantities: [], equations: [] }, { focusLevel: 3 });
    check("handoff.schema", envelope.schema === "u3ve.mathesis.llm-task/1.1", envelope.schema);
    check("handoff.carries-ladder", JSON.stringify(envelope).indexOf("\"ladder\"") >= 0 && JSON.stringify(envelope).indexOf("\"level\":3") >= 0);
    check("handoff.no-key", JSON.stringify(envelope).indexOf("sk-token-plan-secret") < 0);
    check("handoff.focus", envelope.focus && envelope.focus.level === 3, JSON.stringify(envelope.focus));

    const stranger = LLM.validateModel(LLM.normalizeConfig({ ...cfg, model: "opena/qwen3-max" }), ["qwen-flash", "qwen-plus"]);
    check("handoff.model-gate", stranger.ok === false && stranger.code === "LLM-MODEL-UNKNOWN", JSON.stringify(stranger.code));
  } finally {
    await stop(relay.child);
    await new Promise((resolve) => upstream.server.close(resolve));
  }

  const failed = checks.filter((c) => !c.ok);
  for (const c of checks) console.log(`${c.ok ? "ok" : "FAIL"} ${c.id}${c.detail ? " · " + c.detail : ""}`);
  console.log(`V30.4 HANDOFF LLM · ${checks.length - failed.length}/${checks.length} checks passed`);
  assert.equal(failed.length, 0, failed.map((c) => c.id).join(", "));
}

/* A second adapter over the same bytes: a reload must not see a JS object that
   still holds the proxy in memory, only what was written to storage. */
function memoryStorageRead(source) {
  const dump = source.dump();
  return {
    getItem: (k) => (k in dump ? dump[k] : null),
    setItem: (k, v) => { dump[k] = String(v); },
    removeItem: (k) => { delete dump[k]; },
    dump: () => ({ ...dump }),
  };
}

main().catch((e) => { console.error(e); process.exit(1); });
