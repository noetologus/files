# REPORT — V22 archetype synthesis in the main product

## Status

**Done** for the main-product scenario in branch `feat/v22-new-feature`.

User path: open `synthesis.html`, select archetype **A60**, select node
**G45G_FR_solar**, press **Synthesize archetype**, and read on screen:

- 13 CV series and 12 equations;
- unit provenance: `МВт`, unknown `0`;
- Deriver identity: `TOTAL = Σ parts`, `certified: identity`, `residual 0`.

This is the existing Synthesis Studio page, not a side CLI. `tools/v22-archetype-synth.js`
is only a secondary smoke wrapper around the same core.

## What was added

| Component | Integration |
|---|---|
| `synthesis.html` | Static `#v22-panel` with archetype/node selects, Synthesize and Save buttons, report and table hosts |
| `assets/synth/v22-ui.js` | Populates 85 archetypes, updates 78 A60 nodes, calls `U.V22.build`, renders DOM |
| `assets/synth/v22-archetype-synth.js` | Product core used by the page; A60 + binding + value-bank + Deriver |
| `assets/synth/v22-data.js` | Embedded snapshot of archetypes, bindings and value-bank, loaded by the page |
| `tools/v22-archetype-synth.js` | Secondary CLI wrapper; not the acceptance path |
| `tests/test_v22_new_feature.js` | Checks page wiring, UI call, A60 build, and removal of binding/bank |
| `tools/synthesis-e2e.py` | Browser path: select A60/node, click `#v22-run`, assert DOM and 13 rows |

## Fail-to-pass

**v21 (`ca2c0dc`):**

```text
$ node tests/test_v22_new_feature.js
test_v22_new_feature FAIL · synthesis.html is missing id="v22-panel"
rc=1
```

**v22:**

```text
$ node tests/test_v22_new_feature.js
test_v22_new_feature PASS · main product synthesis.html · A60 · G45G_FR_solar · 13 series · 12 equations · identity=1
rc=0
```

## Browser verification

`tools/synthesis-e2e.py` drives the main page:

```text
STATUS: ok · 13 series · 12 equations
REPORT: Unit provenance · rte-fr-actual-generation-per-type · expected МВт · series МВт · unknown 0
Deriver identity · TOTAL=... · certified: identity · residual 0
ROWS: 13
SYNTHESIS E2E PASSED
```

Screenshot: https://work-1-jigychibdufpdifw.prod-runtime.all-hands.dev/v22-synthesis.png

## Gates

```text
bash tools/gates.sh --fast
ALL GATES PASSED
node tests/run.js
86 passed, 0 failed
```

`audit-static` PASS (30 baseline warnings), `ui-binding` PASS (15), `package` PASS
(138 modules, 4 artifacts), `problem` PASS (48 checks, 3 baseline external-corpus skips),
`graph` PASS (47).

## Blocked / inherited limits

- `problem` keeps 3 baseline skips because the external FR/NL corpus is absent. They were
  not added by v22 and are not disabled.
- Browser gates are skipped by `--fast`; the v22 browser E2E was run separately and passed.
- Historical absolute-corpus mentions remain in old audit/docs; the new v22 code and data
  contain no absolute paths.

## Deployment artifact

`dist/` is the static release: 212 copied files, 219 files on disk including
`deploy-manifest.json`, 18 MiB. `dist.zip` is 4.7 MiB. It contains
`index.html`, `synthesis.html`, local assets and the standalone artifacts.

Local check without a dev server:

```text
python3 -m http.server 8765 --directory dist
URL: http://127.0.0.1:8765/synthesis.html
STATUS: ok · 13 series · 12 equations
REPORT: Unit provenance · ... · expected МВт · series МВт · unknown 0
Deriver identity · ... · certified: identity · residual 0
ROWS: 13
```

`python3 tools/deploy-site.py --check dist` → `DEPLOY CHECK PASSED`.
The deploy check rejects `localhost`, `127.0.0.1`, `work-1-*.prod-runtime.all-hands.dev`,
`file://` and absolute `/root/`, `/workspace/`, `/home/` paths. The build sanitizes
historical corpus references before hashing the manifest.

See `DEPLOY.md` for Netlify, Vercel, GitHub Pages and nginx instructions.

## Full final product archive

`u3ve-v22-final-full.zip` contains the complete final product: 615 files,
45.9 MiB uncompressed, 19.9 MiB compressed. It includes source, tools, tests,
`data/`, `dist/`, `DEPLOY.md`, `REPORT.md`, `PLAN.md` and `DEMO.md`.
The deploy-only `u3ve-v22-deploy.zip` is 4.7 MiB compressed / 18 MiB
uncompressed; it contains the static site only.
