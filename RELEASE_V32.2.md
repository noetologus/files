# U3VE v32.2 — the gates now measure what they claim

Release date: 2026-12-23 · branch `fix/v29.7-llm-connector` · version `32.2.0`

## What this release fixes

1. **The studio grid no longer collapses on the tabbed pages.** `.studio-tabs`
   had no `grid-column`, so `synthesis.html` and `solver.html` put the tab bar
   in the first grid cell and pushed the panels into the row below.
   `assets/tabs.css` now pins the bar to `grid-column: 1 / -1`, and `?tabs=all`
   renders every panel for print, screen readers and the browser gates.
2. **LLM connections are visible.** `assets/ui/llm-connections.js` lists the
   saved profiles, resolves one by name without switching the active route,
   exports them as a document and imports it back. The fifth Workbench tab
   ("LLM Connections") drives it, with per-module `Test`.
3. **Four gates that used to agree with themselves.**
   - `tools/checkpoint-gate.sh` fails on a dirty tree or unpushed commits.
   - `tools/pre-release-check.py` refuses a `dist/` that lacks the CAL modules
     or cannot be rebuilt.
   - `tools/complexity.js --ratchet` records per-file and per-function
     complexity and fails on a regression.
   - `tools/dead-node-crawl.py` clicks every control on every page, in every
     tab, from a fresh reload each time.

## Qwen · Token Plan (proxy required) — carried forward from v30.4, re-verified

`llm-panel-e2e` 53/53 and `llm-relay-e2e` 25/25 pass in this release:

- `RELAY_TARGET=https://token-plan.maas.qwencloudapi.com python3 tools/llm-relay.py`
  serves `http://localhost:8787`, `GET /__relay` is the liveness contract;
- the panel takes `Base: https://token-plan.maas.qwencloudapi.com/compatible-mode/v1`
  and `Proxy: http://localhost:8787`, offers the model list from `/models`,
  and shows `relay http://localhost:8787` once `Test → Save → Use` succeeds;
- a dead relay is `LLM-RELAY-DEAD`, not `LLM-NETWORK`;
- the `qwencodeapi.com` spelling has no DNS record and is canonicalised to
  `qwencloudapi.com`, which resolves. The panel accepts both spellings.

## The crawl measures coverage honestly

`tools/dead-node-crawl.py` used to report `coverage 0/0 (100%)` because it
counted stale element indices as exercised. It now takes one snapshot per
click, identifies a control by its DOM path (counters and timestamps used to
invent new controls), and counts only controls whose click produced a
mutation, a navigation, a popup, a dialog or a canvas repaint.

Measured on this tree (37 states, 3549 controls discovered, 2770 actionable,
1082 exercised):

| page | coverage |
|---|---|
| nexus.html | 91.0% |
| mathesis.html | 76.7% |
| solver.html | 46.2% |
| workbench.html | 29.5% |
| synthesis.html | 20.6% |
| index.html | 3.4% |
| **all pages** | **39.1%** |

That is the real number and the release does not pretend otherwise:

- dead controls, console errors and failed requests are zero on every page;
- the gap to the 98% target is printed by the crawl, by `pre-release-check.py`
  and recorded in `artifacts/ui-crawl.json`;
- `artifacts/ui-crawl-baseline.json` ratchets the measured value, so a
  regression fails the gate even while the target is out of reach;
- the two controls whose only effect is a `prompt`/`confirm` dialog (Workbench
  Rename and Delete) are covered by `tools/workbench-dialogs-e2e.py`, which
  accepts the dialogs and checks the store;
- the optional `/api/health` backend is recorded as `optionalBackend`, not as a
  console defect: on a static host that 404 is the documented behaviour.

Remediation is the next step, in this order: `index.html` (950 controls, most
of them behind the catalog modal), `synthesis.html` (panel controls that need a
loaded bank), `workbench.html` (aggregate/diff modals).

## Gates

`bash tools/gates.sh`: 110 gates, 0 failed, 0 skipped — including the 19
browser gates (`e2e`, `deep-e2e`, `ingest-e2e`, `ui-audit`, `ui-theme-audit`,
`data-e2e`, `synthesis-e2e`, `nexus-e2e`, `scroll-e2e`, `solver-plus-e2e`,
`handoff-nav-e2e`, `engine-serve-check`, `theme-consistency`, `llm-panel-e2e`,
`llm-relay-e2e`, `workbench-e2e`, `workbench-dialogs-e2e`,
`studio-handoff-e2e`, `dead-node-crawl`).

Packaging: `package.py --check` passes (176 JS modules with sha256, 5 artifacts
fresh), `deploy-fresh-check.py` matches 291 files, `audit-static.js` passes.

## Archives

- `u3ve-v32.2-full.zip` — the full tree.
- `u3ve-solver-plus-v32.zip` — the Solver Plus build with HiGHS embedded.
