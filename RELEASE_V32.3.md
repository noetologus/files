# U3VE v32.3 — ZERO-DEFECT RELEASE, milestone M1

Status: **not released, by design.** The release gate is red and the archive
builder refuses to run. That is the deliverable of M1.

Date: 2026-12-24 · branch `fix/v29.7-llm-connector` · tag `v32.3-m1`

## Why v32.2 shipped broken

The v32.2 audit found the same shape three times: a gate that detected a defect,
and a release that shipped anyway.

- `dist/` was tracked in git *and* ignored by `.gitignore`, so 280 files stayed
  in the index while every asset added after that point was never committed.
  The v32.2 archive contains a `dist/` without `semantic.js`, `adequacy.js`,
  `quality.js` or `ui/llm-connections.js`. Deploying from `dist/` breaks CAL.
- `artifacts/gates-report.json` in the v32.2 tag records `pre-release` **red**.
  The gate was right; the builder did not ask.
- The crawl passed on a ratchet at 39.1%, which reads like success and is not.

## What M1 changes

### dist is generated, never remembered
`git rm -r --cached dist` — the tree is no longer in the index; `.gitignore`
already listed it. `tools/dist-parity.js` fails when a named CAL module is
missing from `dist/`, when a root page references an asset that `dist/` does not
have, or when a fresh build does not reproduce `dist/` byte for byte. Byte
equality stays with `deploy-fresh-check.py` because `deploy-site.py` sanitises
builder paths, so `dist/` is deliberately not a copy of root.

### One path to an archive, and it is green
`tools/release-gate.js` aggregates the suite report, the crawl target, dist
parity, the complexity ratchet, completeness and the tree state, and writes
`artifacts/release-proof.json`:

```
{schema, at, commit, distHash, allGreen, checks[], failed[], crawl, token}
```

The token is a SHA-256 over every verdict, the commit and the dist manifest.
`tools/build-release.py` reads that file and refuses when it is missing, red,
written for another commit, or older than the current `dist/`. Negative test:

```
$ python3 tools/build-release.py --out /tmp/blocked-v323.zip
[RELEASE-RED-GATE] proof is red: crawl-actionable-target, crawl-buttons-target, completeness
$ echo $?
2
$ ls /tmp/blocked-v323.zip
ls: cannot access '/tmp/blocked-v323.zip': No such file or directory
```

`--dev` exists for local packaging and always writes a `-dev.zip` name, so no
experiment can be mistaken for a release.

### Complexity splits vendor from owned code
`assets/vendor/**`, `assets/engines/highs/**` and `*.min.js` are excluded: three
files were 3 of the 887 warnings, and the worst of them (`three.min.js`, 4927)
made every threshold argument meaningless. Owned count is **765**, recorded in
`artifacts/complexity-baseline.json` with the commit it was taken at.
`tools/complexity-ratchet.js` fails if owned warnings exceed that baseline, or
if a function above 15/80 sits in a file touched since the baseline.

### Three linters that measure what the ТЗ asked for (E5)

- `tools/error-code-completeness.js` — `registry.json` is the vocabulary. Fails
  when shipped code raises an undocumented `H-xx`, when a documented code is
  raised nowhere, or when the sequence has a gap. 15 codes, no gaps; the `H-99`
  sentinel in `tests/unit/test_handoff_transport.py` is reported, not excused.
- `tools/uncovered-module.js` — reachability from 17 root pages through
  `<script src>`, `<link href>`, `import`, dynamic `import()`, `new Worker`,
  `new URL(…, import.meta.url)` and quoted module paths, plus the tools and tests
  that load a module in Node. **173/173 reachable**; five tooling-only modules
  are named in the output instead of being silently counted as covered.
- `tools/perf-budget.js` — per-page raw and gzip ceilings recorded from a
  measurement (`perf-budget.json`), failing on any growth. Heaviest page:
  `synthesis.html` 3650.3 KiB raw / 913.8 KiB gzip; `index.html` 3134.8 / 819.4.

The manifest also stopped lying about its own inputs: it described the git
index, so a file created a minute ago and not yet staged was invisible, and
rebuilding-then-committing produced a manifest born stale. It now describes the
tree (`--cached --others --exclude-standard`).

### Completeness is a list, not a feeling
`requirements.v32.json` maps 40 requirements from the v32.3 ТЗ to a test, an
artefact and a status. `tools/completeness-gate.js` fails on an untraced entry,
a duplicate id, a status outside `done|pending`, or a `done` entry whose test
file does not exist. Current state: **27 closed, 13 open**, each open entry
carrying the reason it is open.

## The release gate today

```
[PASS] gates-report        · 114 gates, 0 failed, 0 skipped
[PASS] gates-report-fresh  · the report is newer than every tracked source file
[FAIL] crawl-actionable-target · 39.1% of 2765 actionable (target 98%)
[FAIL] crawl-buttons-target    · 40.7% of 2143 buttons, 1270 never exercised (target 100%)
[PASS] crawl-live-nodes    · dead 0, console 0, failed requests 0
[PASS] dist-parity         · 12 named modules, 345 referenced assets, fresh build identical
[PASS] complexity-ratchet  · owned 765 ≤ baseline 765, new debt 0
[FAIL] completeness        · 27/40 closed (67.5%), 13 open with reasons
[PASS] checkpoint          · clean tree, pushed
RELEASE GATE RED · 8/11 · no archive may be built from this tree
```

That is the point: v32.3 has no release until the crawl clicks the controls and
the 13 open requirements close.

## What is still open, in the order it should be done

1. **Crawl to target (R-2.1, R-2.3).** The crawler visits one state per page.
   It needs a state graph — tabs × modes × selections × dialogs × menus — so
   that `index.html` (950 actionable), `synthesis.html` (666) and
   `workbench.html` (868) are entered, not skimmed.
2. **Refactor the top owned offender (R-3.4).** `assets/synth/problem.js` is one
   anonymous function of 4110 lines; the ratchet holds it, nothing shrinks it.
3. **The remaining linters (R-5.6, R-5.7).** Keyboard navigation, focus
   management and certificate replay. Error codes, uncovered modules, function
   length and performance budgets are now measured (E5).
4. **Write-ahead journal (R-7.2, R-7.3).** An operation must be on disk before
   the UI acknowledges it, with crash replay by `opId`.
5. **Coverage gate, CAL hardening, ontology-type coverage** (R-8.1, R-8.2,
   R-8.3). NFR budgets are measured as of E5.

## Gates

The development suite (`bash tools/gates.sh`) is green, including the two new
gates `dist-parity` and `complexity-owned`. The release path
(`node tools/release-gate.js`) is red and refuses to produce a proof. Those are
different questions and the difference is the whole point of M1.
