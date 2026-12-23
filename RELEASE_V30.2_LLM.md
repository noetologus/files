# U3VE v30.2 · LLM connector fix

## Root cause

The `qwen` preset carried a blanket `needsProxy: true`, so the client returned
`LLM-CORS-PROXY-REQUIRED` before any network request. That is wrong for the
DashScope International host: it answers the browser preflight and sends
`Access-Control-Allow-Origin` on the real request. The Token Plan host
(`token-plan.maas.qwencloudapi.com`) is the one without browser CORS.

## What changed

- `qwen` is now **Qwen · DashScope (direct)**: International and China hosts,
  no pre-network proxy guard, direct `Authorization: Bearer`.
- `qwen-token-plan` is a separate **proxy-required** preset. A saved v30.1
  profile with `provider:"qwen"` and a Token Plan URL migrates to it
  automatically; pasting a DashScope URL back restores the direct preset.
- The Token Plan error now tells the user to switch to the direct preset first,
  then offers the loopback relay and `/llm-proxy/qwen/` as fallbacks.
- `Test connection` now checks the model id against `/models` after a successful
  chat + JSON probe. If the list is available and the id is missing, the test
  fails with `LLM-MODEL-UNKNOWN` instead of saving a green profile. Returned
  model ids fill the datalist, so the next edit is a selection.
- Gemini `/models` names (`models/gemini-…`) are normalised to plain ids before
  comparison.
- The Qwen note in `RELEASE_V30.1.md` and `LLM_CONTRACT_V30.md` is corrected:
  the CORS claim applies to Token Plan, not to all Alibaba Model Studio hosts.

## Direct setup (recommended for visitors with their own key)

1. Provider: **Qwen · DashScope (direct)**
2. Base URL: `https://dashscope-intl.aliyuncs.com/compatible-mode/v1`
3. Model: an id returned by `GET /models`, for example `qwen-flash`
4. Key: the visitor's own DashScope key
5. JSON mode: `prompt`

No relay, no server key, no nginx change. `qwen3.8-flash` is not a valid id;
`Test connection` now reports the actual ids instead of accepting it.

## Token Plan setup

Use **Qwen · Token Plan (proxy required)** only with a relay or same-origin
proxy:

```bash
RELAY_TARGET=https://token-plan.maas.qwencloudapi.com python3 tools/llm-relay.py
# Base URL: http://localhost:8787/compatible-mode/v1
# Proxy:    http://localhost:8787
```

or the host `/llm-proxy/qwen/` route from `deploy/nginx-llm-proxy.conf`.

## Verification

```bash
node tests/test_v301_qwen.mjs        # 20/20
node tests/test_v297_llm.mjs         # 42/42
node tools/lint.js                   # PASSED
bash tools/gates.sh --fast           # 70 gates, 0 failed
```

The sandbox has no live Qwen key. The direct CORS path is proven by the
published preflight/ACAO observations and by the client tests; a live
`Test connection` with a real key remains the final acceptance step.

## Boundary

OpenAI, Anthropic, Gemini, OpenRouter, DeepSeek and local Ollama/LM Studio are
unchanged. The connector still never stores a key in exports, reports or
handoff envelopes.
