# Rescue of 2026-12-25 — v32.3 work recovered from two lost sessions

Both sandboxes that carried the v32.3 work are gone (`sandbox_status: MISSING`),
so the recovery source is the cloud trajectory, not a machine.

| Session | Sandbox | Window (UTC) | What it held |
|---|---|---|---|
| `929fd95c3d89429a975e1aeeaac041ad` | `4r45Mbxqs7JEJJFyifAaiO` | 2026-12-23 11:14 → 2026-12-25 11:51 | v30.4 → v32.3: LLM relay, CAL, crawl, Nexus canvas fix. Committed and pushed. |
| `c8a3099a12a24e82a640d9d56c854591` | `3uPv8RR7ouce8cM5EDEltD` | 2026-12-25 12:19 → 13:11 | Re-opened the first session's tree, applied five fixes, was paused **before any commit**. |

## What was already safe

`fix/v29.7-llm-connector` at `69eb0db` (11:11Z) contains every commit of the
first session. Nothing had to be reconstructed there.

## What the second session left uncommitted

It held its work in memory only. Seven replacements were replayed verbatim from
the recorded `file_editor` diffs:

| File | Change | Why it matters |
|---|---|---|
| `assets/shell.js` | `renderNexusInspector` split into `nexusParamRows`, `nexusPortsText`, `nexusConnectionBox` | The Nexus passport is the only way to read a typed node; each block now renders from a guarded value instead of appending rows out of a possibly empty parameter map. |
| `tools/archive-check.py` | default archives derived from `version.json` | The v30 file names were hard-coded, so on a v32 tree the gate either found nothing or blessed a three-version-old zip. |
| `tools/dead-node-crawl.py` | records `pagesRequested`, `pagesMissing`, `complete`; `ok` requires completeness | A page-scoped run (`U3VE_CRAWL_PAGES=synthesis.html`) had overwritten the artefact, which then read 100% while five pages were never opened. |
| `tools/release-gate.js` | new `crawl-pages-complete` / `CRAWL-INCOMPLETE` check; page list read from the crawler source when the artefact predates `pagesRequested` | The aggregate is a sum over present rows, so completeness has to be asserted before the sums count. |

## Verification after the replay

- `bash tools/gates.sh --fast` — 95 gates, 0 failed, 1 skipped.
- Browser suite, Playwright + Chromium: `e2e`, `deep-e2e`, `ingest-e2e`,
  `ui-audit`, `ui-theme-audit`, `data-e2e`, `synthesis-e2e`, `nexus-e2e`,
  `scroll-e2e`, `solver-plus-e2e`, `handoff-nav-e2e`, `engine-serve-check`,
  `theme-consistency`, `llm-panel-e2e`, `llm-relay-e2e`, `workbench-e2e`,
  `workbench-dialogs-e2e`, `studio-handoff-e2e` — all pass.
  `workbench-e2e` covers the passport and the Nexus canvas the first session
  had just repaired.
- Derived artefacts regenerated in dependency order: `API_MAP.md`,
  `assets-manifest.json`, `?v=` tokens, `dist/`, `artifacts/build-manifest.json`,
  `u3ve-model-stand-v32.zip`, `u3ve-solver-plus-v32.zip`.
- `artifacts/ui-crawl.json` is rebuilt by a full six-page crawl; until that run
  finishes the artefact is the partial one and the new completeness check says
  so instead of passing.

## Still open (unchanged by the rescue)

`requirements.v32.json`: 27 of 40 done. The 13 pending are the v32.3 M2+ work:
release readiness (R-0.5), live parity (R-1.2b), crawl enumeration and absolute
targets (R-2.1, R-2.3), top complexity offenders (R-3.4), 100% closure (R-4.3),
L3/L4 linters (R-5.6, R-5.7), write-ahead journal and crash replay (R-7.2,
R-7.3), 95% module coverage (R-8.1), CAL replay on two machines (R-8.2), and no
dead ontology types (R-8.3).

The rescue restores the tree; it does not claim v32.3 is released.
