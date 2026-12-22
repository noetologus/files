# U3VE v30.1 «REMEDIATION + QWEN»

## What changed

- Deploy: root and `dist/` manifests are identical; every `?v=` is the content
  hash of its file; the browser gates now find system Chromium.
- Workbench: Fork (microgrid / blank / JSON), per-layer Cherry, Pin A / Pin B
  with a model diff, Interface port editor, sub-node pins with `Refresh pins`,
  and Ctrl+Z undo for UI edits.
- Qwen: a first-class `qwen` preset for Alibaba Model Studio. A direct browser
  call fails before the network with `LLM-CORS-PROXY-REQUIRED`; the panel offers
  a loopback relay (`tools/llm-relay.py`) and a same-origin nginx route.
- Model ids are verified against `/models`; `LLM-MODEL-UNKNOWN` and
  `LLM-MODELS-UNAVAILABLE` are separate codes. `jsonMode` defaults to `prompt`.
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
# Provider: Qwen · Alibaba Model Studio
# Base URL: http://localhost:8787/compatible-mode/v1
# Model: exact id from /models (for example qwen-flash)
# JSON mode: prompt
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
