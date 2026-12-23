# U3VE v30.1 «REMEDIATION + QWEN»

## What changed

- Deploy: root and `dist/` manifests are identical; every `?v=` is the content
  hash of its file; the browser gates now find system Chromium.
- Workbench: Fork (microgrid / blank / JSON), per-layer Cherry, Pin A / Pin B
  with a model diff, Interface port editor, sub-node pins with `Refresh pins`,
  and Ctrl+Z undo for UI edits.
- Qwen: two presets instead of one blanket flag. `qwen` targets DashScope
  International/China and calls it directly (the host is browser-CORS-ready);
  `qwen-token-plan` targets the Token Plan host and still fails before the
  network with `LLM-CORS-PROXY-REQUIRED`, with a loopback relay
  (`tools/llm-relay.py`) and a same-origin nginx route as fallbacks.
- Model ids are verified against `/models` in both `Verify model` and
  `Test connection`; `LLM-MODEL-UNKNOWN` and `LLM-MODELS-UNAVAILABLE` are
  separate codes. `jsonMode` defaults to `prompt`.
- L9 wording is precise: `holdout().updates > 0` makes the level reachable on a
  static run; the stand does not claim a live state-estimation cycle.

## Deploy check

```bash
python3 tools/deploy-site.py --dest dist --zip dist.zip --force
python3 tools/deploy-site.py --check dist
node tools/deploy-check.js
```

## Qwen local setup

```bash
RELAY_TARGET=https://token-plan.maas.qwencloudapi.com python3 tools/llm-relay.py
python3 -m http.server 8080 --bind 127.0.0.1
# open http://localhost:8080/mathesis.html
# Provider: Qwen · Token Plan (proxy required)
# Base URL: http://localhost:8787/compatible-mode/v1
# Model: exact id from /models (for example qwen-flash)
# JSON mode: prompt
# For a direct browser call use Provider: Qwen · DashScope (direct) and
# Base URL: https://dashscope-intl.aliyuncs.com/compatible-mode/v1 instead.
```

`tools/llm-local.sh` starts both servers and prints the same setup. If the host
serves `/llm-proxy/qwen/`, use that same-origin URL instead; the example nginx
block is `deploy/nginx-llm-proxy.conf`.

## Gates

```bash
bash tools/gates.sh --fast
node tests/test_v301_qwen.mjs
python3 tools/llm-relay-check.py
```

The full gate also runs the browser E2E, including the new Workbench controls.
