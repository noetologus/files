# AGENTS — U3VE v26 «ATLAS-S2M · CONNECTED»

## What this repository is
A static, offline-first mathematical modelling stand. No server, no eval, no
network at runtime. Three pages share one runtime:
`mathesis.html` (text → bank), `synthesis.html` (bank → model), `index.html`
(model → laboratory).

## Build and gates
- Node 24, Python 3.13.
- Full gate: `bash tools/gates.sh --fast` (browser gates need Playwright).
- Node gates: `node tools/lint.js`, `node tools/audit-static.js`,
  `node tools/security-check.js`, then the `*-check.js` suite.
- New v21 tests: `node tests/run.js` (unit + contract + acceptance-smoke).
- Packaging: `python3 tools/package.py` builds the base archive without the
  HiGHS payload and a separate `u3ve-solver-plus-v24` archive with it;
  freshness: `--check`.

## Architecture rules
- Domain modules under `assets/domain/` are pure: no DOM, no clock, no storage.
  Ports live in `assets/adapters/`; use cases in `assets/application/`.
- `assets/domain/handoff.js` owns the sealed-envelope contract. UI code must not
  read/write the handoff keys directly.
- Bank schema is `u3ve.bank/1.1`. Old `u3ve.mathgen.pending` and
  `u3ve.synth.pending` are migrated once, then removed.
- Every error is `H-01…H-12`; every transfer has `schema`, `kind`, `origin`,
  `payload`, `checksum`, `expiresAt`, `envelopeId`.

## Testing conventions
- Tests are deterministic: inject `{now}` or a clock port; never sleep.
- Contract tests assert exact error codes and the consume ordering
  (read → normalize → remember → consume → telemetry → onApplied).
- No mocks for the handoff contract; use the in-memory storage adapter.

## Export invariants (v21 TZ)
- Only a leaf input may carry `range:true` and be serialized as `x in [a, b]`.
  Every equation target is `role:"output"`, `range:false`; its finite min/max are
  JSON placeholders, not a sweep. This prevents `solution.conflict`.
- Draft-bank identifiers are nouns only. Adjectives, adverbs, pronouns and
  introductory words/phrases are filtered before `ensureTerm`; adjective+noun
  uses the noun; a same-root relation in one sentence is dropped unless the
  sentence has an explicit recurrence cue.
- Units come from an exact physical-quantity dictionary or explicit
  `@param`/`@data`. Economics, finance and logistics stay dimensionless (`1`);
  no transliteration substring guessing (km/kg) and no implicit C4 defaults.

## Solver Workbench (v24)
- `solver.html` and `assets/solver/` add a static, offline-first solver block:
  `solve`, `optimize`, `simulate`, `estimate`, `analyze`, `explore`.
- `solver-core.js` is the engine (`newton-multistart`, `simplex-lp`,
  `projected-gradient-penalty`, `dopri5`, Levenberg-Marquardt). It reads the
  same `U.SynthesisBank` / `U.Expr` AST as Synthesis; it never calls `eval`.
- A non-square bank returns an explicit least-squares point with a
  `system.shape` warning. It never presents that point as a unique solution.
- Gate: `node tools/solver-check.js` (31 checks). Standalone:
  `python3 tools/build-solver-standalone.py`; the full gate is
  `bash tools/gates.sh --fast`.

## Known boundaries
- L8 (validation) and L9 (twin) need bound data; the text pipeline stops at L7
  by design and reports the missing calibration artifacts.
- Browser E2E requires Playwright; if absent the gate prints `SKIP` and `STRICT=1`
  turns that into a failure.

## Optional deep-analysis backend (v23)
- Static pages remain the product; `server/mathesis_api/` is additive.
- Shared CPU-only venv/models live outside the release tree:
  `MATHESIS_LIBRARY=/srv/mathesis/library`, bootstrap with
  `./mathesis-library/bootstrap.sh`. Never commit `venvs/`, `pip_cache/` or
  model weights.
- `server/run.sh` runs `uvicorn mathesis_api.app:app`; `tools/mathesis-cli.js`
  is the Node bridge for headless `/api/analyze` when the browser does not send
  a bank.
- API response contract: the original `report` and `bank` are preserved; deep
  data goes under `bank.meta.deep` / `report.meta.deep`. `validation` mirrors
  the Synthesis diagnostics (`solution.conflict`, `units.constraint`).
- Deep layer: spaCy sm (ru/nl/en), pymorphy3 (ru), SymPy, Pint, Z3.
  No LLM, no GPU, no PyTorch.
- Tests: `python3 -m pytest server/tests -q`; the suite uses a temporary SQLite
  DB and skips model-dependent cases when a spaCy model is absent.

## Solver Plus engines and handoff (v24.1)
- Optional HiGHS `1.16.1` (MIT) lives in `assets/engines/highs/`; it is lazy:
  the base solver never fetches the 4.1 MiB WASM unless the user selects the
  engine. `registry.json` pins module and WASM SHA-256.
- `assets/engines/engine-worker.js` runs the adapter off the main thread;
  `engine-registry.js` falls back to a main-thread dynamic import if a Worker
  cannot start. `solver-core.runAsync()` falls back to built-in numerics when
  the engine reports `unsupported`/`unavailable` and `enginePolicy` is not
  `require`.
- HiGHS covers LP, MIP and convex QP. Nonconvex objectives are rejected by the
  adapter, never silently linearised; the built-in projected-penalty solver
  handles them.
- `u3ve-solver-plus-standalone.html` is the one-file Solver Plus artifact. It
  embeds `highs.mjs`, `highs-adapter.mjs` and the WASM in
  `window.U3VE_ENGINE_EMBED`; the adapter verifies both SHA-256 pins before
  instantiation. Build with `python3 tools/build-solver-plus-standalone.py`;
  `--check` is part of the packaging gates, and `tools/solver-plus-e2e.py`
  proves LP + MIP with no `assets/engines/*` requests. The base archive excludes
  this artifact; the plus archive includes it.
- `assets/solver/solver-handoff.js` is the single Stand/Synthesis → Solver
  text envelope (`u3ve.handoff/2.0`, localStorage, consume once).
  `fromModel()` emits `minimize/maximize`, `constraint ... <= 0` and domains;
  `fromBank()` preserves integer/binary kinds and symbol ranges.
- Solver UI keeps the existing presentation; engine status, duals, reduced
  costs, row/column ranges and MIP gap are additive evidence blocks.
- Tests: `node tests/test_solver_plus.mjs` covers LP/MIP/QP, equality rows, infeasibility, nonconvex
  rejection and the handoff envelope. The same test is registered as the
  `solver-plus` gate in `tools/gates.sh`.
- Every result carries `engine` provenance: built-in runs report
  `{id:"builtin", version:"v24"}`, and a declined HiGHS run adds
  `fallbackFrom:"highs"` plus an `engine.fallback` diagnostic.

## v24 interface, theme and deploy gates (v24.2)
- `tools/interface-check.py` is the cross-page HTML contract: duplicate IDs,
  in-page anchors, `aria-*` references, label/datalist targets, tag balance and
  cross-studio navigation. Run it directly or through `tools/gates.sh`.
- `tools/theme-consistency.py` loads every product page and standalone artifact,
  switches to Paper, checks the root `data-theme`/`--bg`, reloads for
  persistence and restores Midnight. It caught a real bug: `solver.html` shipped
  a theme selector but never called `U3VE.Theme.init()`.
- `tools/deploy-site.py --check dist` validates deploy links; `tools/deploy-fresh-check.py`
  rebuilds `dist/` into a temporary directory and compares every file, so a stale
  deploy tree cannot be shipped. Regenerate with
  `python3 tools/deploy-site.py --dest dist --zip dist.zip --force`.
- The base archive has no HiGHS adapter/WASM. The `solver-plus` gate is a visible
  SKIP there, and `tests/test_solver_plus.mjs` exits 0 with a SKIP message if run
  directly, instead of failing on a missing plus-only payload.
- `tools/theme-consistency.py` and `tools/interface-check.py` treat missing
  standalone artifacts as optional, so the same gates run in the base archive.

## S2M-ATLAS v25 engine (new package)
- The v25 engine lives in `s2m_atlas/`; the old Mathesis UI is untouched.
- Quick gate: `python3 -m s2m_atlas gates --fast` (offline, 27 checks).
- Tests: `python3 -m pytest -q tests/test_acceptance.py tests/test_v25_engine.py`.
- CLI: `./s2m ingest PATH --project P`, `run`, `verify`, `gaps`, `report`,
  `gates`, `accept`, `lab`, `audit`; `S2M_HOME` selects the store.
- Keep `core/` free of I/O, clocks and network; run `s2m audit` after edits.
- Fixtures F-01…F-18 live in `s2m_atlas/eval/fixtures.py`; gates must pass
  before claiming any improvement.

## Delivery archive invariants (v28.1)
- The archive must reproduce its own numbers: `fixtures/`, `artifacts/`,
  `tools/gates/`, `scope-manifest.json`, `deploy-manifest.json`,
  `assets-manifest.json`, `package-lock.json` and `.github/` ship with it.
- Extracting the zip and running `python3 -m s2m_atlas gates --fast` must give
  51 passed, 1 skipped, 0 failed; the skip is G-8 (coverage runs `tests/unit`,
  a repository suite). Verify this after any packaging change.
- Budget gates G-28, G-47 and G-48 treat a missing `assets/engines/highs/highs.wasm`
  as "base archive", not as a failure.
- G-31 decides on the Python half when `node_modules/acorn` is absent, and says so.

## Stand and Solver v25 (current)
- The stand is `index.html` / `u3ve-standalone.html`; the solver is
  `solver.html` / `u3ve-solver-standalone.html`; the optional HiGHS build is
  `u3ve-solver-plus-standalone.html`.
- Stand v25 adds output-level scenario comparison (parameters + indicators,
  absolute and percent deltas, cross-model warning) and an audit package export
  (`u3ve.stand.audit/1.0`) containing model, parameters, indicators,
  validation, scene spec and saved experiments.
- Solver v25 adds a deterministic certificate on every result
  (`u3ve.solver.certificate/1.0`): finite values, equation residuals,
  constraint satisfaction, root uniqueness, objective/trajectory/fit checks and
  an FNV-1a digest. `SolverCore.verify()` recomputes the certificate;
  `SolverCore.compare()` compares two pinned runs.
- The solver UI exposes the certificate, independent verification, A/B pins,
  a comparison table and a Markdown report export.
- Delivery archives: `u3ve-model-stand-v25.zip` (base) and
  `u3ve-solver-plus-v25.zip` (HiGHS embedded). Single-file bundles live in
  `releases/`.
- Gate: `bash tools/gates.sh --fast`; solver gate is now 37 checks.

## Mathesis v21 TZ: handoff and morphology invariants
- Handoff envelopes are `u3ve.handoff/2.0` in both JS
  (`assets/domain/handoff.js`) and Python (`s2m_atlas/core/handoff.py`); bank
  schema is `u3ve.bank/1.2`. Page, action and tier are closed sets in both
  implementations.
- Send bank to Synthesis emits `in [...]` only for leaf inputs (`role=independent`,
  not a left-hand side). Intermediate symbols are outputs and carry no range.
- Solver receives a sealed `solver-task` envelope and shows it for confirmation
  before `Run`; `Return to Mathesis` seals a `report` envelope.
- Russian POS filter: nouns only; adjectives, adverbs, possessive pronouns and
  introductory stop-words are rejected. Self-references need an explicit
  recurrence cue.
- Units are never guessed from transliteration: unknown units stay dimensionless.
- `python3 tools/package.py` stages only git-indexed files. New `s2m_atlas`
  modules must be `git add`ed before packaging; the archive now ships
  `s2m_atlas/` and the top-level `registry.json` / `requirements.json` /
  `version.json`.

## U3VE v26 audit invariants
- No wildcard origin. `postMessage` targets and message listeners must use a
  concrete `scheme://host[:port]`; `*`, `null` and empty origins fail closed.
- `SEC-ORIGIN` in `tools/security-check.js` is a hard failure, not a warning.
- `python3 tools/build-embed.py --check` is a blocking gate. Rebuild
  `assets/integration/u3ve-embed.js` after touching bridge/data/universal.
- `s2m_atlas/build/` is generated output and must never be committed or packaged.
- Handoff `H-13` means identity mismatch; legacy key migration is `H-15`.
- Audit artifacts: `audits/03_AUDIT_TZ_V26.md`, `04_AUDIT_REPORT_V26.md`,
  `05_REMEDIATION_TZ_V26.md`, `06_REMEDIATION_REPORT_V26.md`.

## v26 connected product (current)
- S2M → Synthesis: `s2m_atlas/app/bank_export.py::to_bank` is leaf-only and emits
  `u3ve.bank/1.2`; a measured balance stays implicit (`target:""`) so a value and
  a derivation never collide.
- S2M → Mathesis/Synthesis: `to_mir` emits `u3ve.mir/1.0`; the browser bridge is
  `assets/application/import-mir.js` (`U.MIRAdapter.normalize`). A formula without
  an explicit `homogeneous` verdict is refused with `E-DIM-FLAG`.
- Synthesis → Mathesis: `send-bank-back` + `U.Mathesis.fromBank`; Synthesis →
  Solver: `SolverHandoff.fromBank` / `offer` / `consume`.
- Handoff kinds now include `mir` and `evidence`; actions include
  `export-mir`, `import-mir`, `export-evidence`, `import-evidence`.
- Output symbols keep a finite serialization placeholder but always
  `range:false`; `SolverCore.boundsFor` ignores that placeholder for outputs, so
  Newton can move an intermediate variable. Leaf `variable` symbols get the
  default `[-10, 10]` only when no explicit range exists.
- `U.Mathesis.analyze` prunes only generated-number artifacts (`x_200`, `q0`)
  from the legacy influence bank; legitimate influences (`power`, `cost`) merge.
- Quality tooling: `node tools/tz-acceptance.js` solves the browser artifact
  (L8, x≈120, y≈80, t≈2, no `solution.conflict`); `tools/gates/anti-fixture.js`
  parses production JS with Acorn and refuses fixture IDs/acceptance values.
- Commands: `npm run test:all`, `npm run lint`, `npm run gate:fast`,
  `npm run gate:all`, `npm run quality`. Delivery archives are `v26`.

## v28 performance invariants (keep them)
- Never dedupe by scanning a collection: use `find_id(extraction, "<collection>", id)`
  from `s2m_atlas/s2m/context.py` (lazy id index, works on duck-typed contexts)
  and `collect_provenance(extraction, "<collection>")` for provenance lookups.
  Linear scans here made the pipeline O(n²) and OOM-killed the sandbox.
- `detect_conflicts` buckets by `(entity_id, role)` and refuses quantities
  without an identified entity. A contradiction needs a subject; do not "fix"
  this by comparing entity-less quantities again.
- Budget: 4000 sentences / 131 KB parse in ~14 s with a 30 s `G-52` budget.
  A regression to >20 s means a new quadratic scan was introduced.
- Gate expectations are release-scoped: `G-5` pins the requirement count (210)
  and `G-36` pins the release marker; bump both with `version.json`.
- `G-47`: synthesis is budgeted at 4 MiB (1 MiB is the embedded `V22Data`
  payload); the other pages stay at 3.5 MiB, Solver Plus at 6.5 MiB.
- Packaging names come from `tools/package.py` (`NAME`, `PLUS_NAME`) and
  `DELIVERY_V28.md` must stay in `DOCS`. After any page or asset change rebuild
  the six standalone artifacts, then `package.py`, `deploy-site.py` and the two
  freshness checks.

## v28.1 corpus and Russian extraction invariants
- `fixtures/golden_corpus.json` (400 texts, 17 strata) is the yardstick;
  `s2m_atlas/eval/measured.py::run_corpus_measurement` measures it and
  `artifacts/corpus/measurement.json` stores the run. Never read the corpus
  from production code.
- Frontier is scored twice: `frontier_accuracy` (exact) and
  `frontier_at_least_accuracy` (the pipeline reached at least the level the
  text supports). Only the second one means something across extractors that
  stop at different levels; a pipeline that extracts nothing reports `L0`.
- `math/dim.py::ALIASES` holds the unit lexicon, including Russian inflected
  count, person, currency and duration nouns (`детали`, `станков`, `рублей`,
  `часов`). `PERIOD_UNIT` composes a count unit with a written period
  (`1200 бутылок в час` → `piece/h`); currency deliberately does not compose,
  because a monthly rent is an amount, not a rate.
- `_unit_after` accepts an abbreviated scale with its dot (`850 тыс. руб.`).
  Without that, the scale group backtracks and reads `тыс.` as the unit.
- `s2m/text.py` does not end a sentence after a scale or unit abbreviation when
  the next word is lowercase, so `850 тыс. руб. в месяц.` stays one sentence and
  `200 км. Первый` still splits.
- Attribute = dimension class + domain cue: `archetypes.CUE_ATTRIBUTES` refines
  `CUR^1` into revenue/unit_cost/price/profit/cost and `1` into
  efficiency/humidity/accuracy/margin. Domain lexemes belong in the
  anti-fixture marked regions only.
- Version `28.1.0` has one source: `s2m_atlas/eval/generate.py::VERSION`. Run
  `python3 -m s2m_atlas.eval.generate` to regenerate `version.json`,
  `requirements.json` and both registries; `G-3`, `G-36`, `G-50` fail otherwise.
- `G-8` is `SKIP` at 78.25 % coverage against a 95 % requirement: a measured
  gap, never reported as a pass.

## v28.1 second pass: rates, dates and contradictions
- A rate may name its period instead of a unit: `0.05 1/с` (a token that starts
  with a digit) and `0.02 per second` both parse to `T^-1`. A count unit still
  composes with a written period; a currency amount still does not.
- One adjective-like token may stand between a number and its noun
  (`5 входящих связей`). The Russian adjective ending decides, because the
  morphology table calls the participle `входящих` a noun.
- A month suppresses a number only when it directly follows it and no unit
  intervenes. The old twenty-character window dropped `4.2 млн руб. за январь`.
- A bare number is a quantity only when a cue declares its dimension
  (`плотность`, `индекс`, `число`, `глубина`). Every other bare number stays
  unextracted: no unit is invented from the subject noun.
- `math/conflicts.py` refuses three false pairs: a count is identified by its
  noun (`вершин` ≠ `рёбер`), a change cue in one sentence (`вырос`, `с 100 до
  118`) is a delta, and one sentence naming two time slices is a series. Real
  contradictions are two sentences about one object.
- A percent keeps the written number: `3 %` is `value 3.0`, `unit "%"`,
  `factor 0.01`. Dividing by 100 in the extractor normalised the value twice,
  because `unit_factor` already carries 0.01.
- A number may contain the OCR letters `O`/`О` only between digits; otherwise
  `1450 об/мин` loses the first letter of its unit. A year unit skips only
  `19xx`/`20xx`, so `5730 лет` stays a duration.
- The entity of a quantity is the object measured, not the property word: when
  the first noun of the subject phrase is a property (archetype role or the
  short list in `s07_quant`), the last noun of the phrase is the entity. Generic
  words (`тело`, `пункт`, `объект`) do not win, so the motion fixtures stay
  solvable; in a passive clause the trailing property noun is the entity.
- Russian nouns whose suffix looks like a verb or adverb (`сеть`, `терминал`,
  `топливо`, `изделие`, `вращение`) live in `NOUN_EXCEPTIONS`; `-ение/-ание/-яние`
  is a noun suffix and is checked before the adjective suffixes.
- A contradiction needs two assertions: two values in one sentence are a list
  unless the sentence carries an explicit contrast word (`но`, `однако`, `but`).
- Corpus numbers are reproducible: `python3 -m s2m_atlas.eval.measured --write
  artifacts/corpus/measurement.json` prints the totals and stores the run.
