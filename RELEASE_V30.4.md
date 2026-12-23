# U3VE v30.4 — Qwen Token Plan through the relay

Release date: 2026-12-23 · branch `fix/v29.7-llm-connector` · version `30.4.0`

## What this release fixes

`Qwen · Token Plan (proxy required)` is a host without browser CORS. v30.2 made
the panel say so before the network, but three things still went wrong in
practice:

1. the Proxy field was only a string — a relay that was never started produced
   `LLM-NETWORK`, which reads like a provider outage, not like a missing
   process;
2. a saved profile dropped its proxy, so `Test → Save → Use` after a reload
   came back blocked with `LLM-CORS-PROXY-REQUIRED`;
3. the Token Plan host was spelled two ways, and the `qwencodeapi.com` spelling
   has no DNS record.

## What changed

- `tools/llm-relay.py`
  - `GET /__relay` is the liveness contract: `{ok, relay:"u3ve.llm-relay/1.0",
    target, port, allowed, aliases}`. CORS headers, no key echoed.
  - a fixed `RELAY_TARGET` wins over `X-LLM-Target` (the panel always sends its
    Base URL header), so `RELAY_TARGET=… python3 tools/llm-relay.py` forwards
    where the operator said;
  - a bare Qwen host (`…qwencloudapi.com`, `….aliyuncs.com`) is completed to
    `…/compatible-mode/v1`; without that the advised one-liner forwarded
    `/chat/completions` to the host root and the provider answered 404;
  - `token-plan.maas.qwencodeapi.com` is canonicalised to
    `token-plan.maas.qwencloudapi.com`; the startup line prints the rewrite.
- `assets/mathesis/llm-client.js`
  - `relayProbe()` / `routeOf()` / `relayHint()`;
  - `LLM-RELAY-DEAD` when a loopback proxy does not answer (probe, send and
    test all return it instead of `LLM-NETWORK` / `LLM-HTTP`);
  - `LLM-RELAY-UPSTREAM` and `LLM-RELAY-HOST` for the relay's own JSON errors;
  - `publicProfile()` / `listProfiles()` keep `proxy`, so a profile survives a
    reload with its route;
  - alias `qwencodeapi.com` is canonicalised at `normalizeConfig`.
- `assets/mathesis/llm-ui.js`, `mathesis.html`, `mathesis.css`
  - a persistent `route · direct` / `route · relay http://localhost:8787` line;
  - Test, Verify and the deep parse ask the relay before the request; success
    status carries `relay <proxy>`;
  - the alias Base URL is rewritten in the field, with the reason shown.
- Gates
  - `node tests/test_v304_handoff_llm.js` (`llm-handoff-v304`, 35 checks): the
    real relay process + a real upstream; Test/Save/Use across reload, dead
    relay, exact model ids from `/models`, key only in `Authorization`, and the
    `u3ve.mathesis.llm-task/1.1` handoff envelope;
  - `python3 tools/llm-relay-e2e.py` (25 checks): the same path in Chromium —
    Base `token-plan.maas.qwencloudapi.com/compatible-mode/v1`, Proxy
    `http://localhost:8787`, alias rewrite, wrong id refused, Test → CONNECTED
    with `relay …`, Save, reload, Use, then a killed relay answering
    `LLM-RELAY-DEAD` with the start command.

## Run it

```bash
RELAY_TARGET=https://token-plan.maas.qwencloudapi.com python3 tools/llm-relay.py
# LLM relay u3ve.llm-relay/1.0 on http://localhost:8787  target=https://token-plan.maas.qwencloudapi.com/compatible-mode/v1
```

Panel:

| Field | Value |
|---|---|
| Provider | `Qwen · Token Plan (proxy required)` |
| Base | `https://token-plan.maas.qwencloudapi.com/compatible-mode/v1` |
| Proxy | `http://localhost:8787` |
| Model | an exact id from `/models` (`Verify model` checks it) |
| API key | the Token Plan key |

Then `Test connection` → `Verify model` → `Save connection` → `Use`. The status
line reads `CONNECTED · <name> · relay http://localhost:8787 · …`.

If the relay is not running the panel answers
`LLM-RELAY-DEAD · Nothing answers at http://localhost:8787 … · Start it in a
terminal: RELAY_TARGET=… python3 tools/llm-relay.py`.

## Note on the host name

`token-plan.maas.qwencodeapi.com` does not resolve in DNS. The delivered
canonical host is `token-plan.maas.qwencloudapi.com`; the `qwencodeapi` spelling
is accepted and rewritten so a copied note does not become a dead endpoint.

## Verification

`bash tools/gates.sh` (no `--fast`, Playwright present) — 0 failed, 0 skipped.

## Delivery

- `u3ve-v30.4-full.zip` — the complete delivery (all pages, `dist/`, tests, tools);
- `u3ve-solver-plus-v30.zip` — the same tree with the HiGHS payload and
  `u3ve-solver-plus-standalone.html`.

Archives stay out of git; `python3 tools/package.py` rebuilds them
deterministically.

## Full archive

`u3ve-v30.4-full.zip` is built by `tools/build-release.py` from the git index
plus the three deploy extras the base tree omits, and now also carries
`dist-v30.4.zip` and `SHA256SUMS-v30.4[-files].txt`. Those delivery files are
generated per release and never committed; `--check` recomputes every embedded
checksum. The v29.7 leftovers (`dist-v29.7.zip`, `SHA256SUMS-v29*.txt`) that had
travelled inside the first v30.4 build are gone.
