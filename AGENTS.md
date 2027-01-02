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
- `s2m/role_registry.py` is the ru/en/nl attribute-cue table (30 pairs). It
  resolves a word only in its own language and `require_role` refuses an
  unlisted word with `RoleUnavailable`; G-54 checks parity. The table is a
  lexicon, so it is exempt from the G-12 grep like `taxonomy.py`.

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
- `python3 tools/build-release.py --out u3ve-v<X.Y>-full.zip` builds the full
  release archive: git index + deploy extras + a generated `dist-v<X.Y>.zip` and
  `SHA256SUMS-v<X.Y>[-files].txt`. Those three delivery files are never
  committed; `--check` (and `pre-release-check`) verifies every embedded
  checksum. Stale `dist-v*`/`SHA256SUMS-v*` leftovers must be `git rm`'d, not
  shipped: v30.4's first archive still carried v29.7's.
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

## v28.3 entity stage
- `s2m_atlas/s2m/s07_quant.py` owns participant extraction: `ensure_participants`
  splits a sentence into subject, object and prepositional complement, and
  `_entity_noun` picks the thing a value describes (process nouns and generic
  words are never entities; a property only when the document names nothing
  else). Rules: `ENTITY_POLICY_V29.md` (v29); `ENTITY_EXTRACTION_V28.md` is
  the v28 history.
- `_noun_like` restores nouns the morphology table mislabels: genitive after a
  noun (`вала`, `котла`), instrumental after a verb (`водой`), prepositional
  adverb (`контуре`), English `other` nouns. Context only, never a word list.
- A number is an ordinal only when it is not a value and not a hyphenated label
  (`Насос 1` yes, `Напряжение 220 В` and `КВ-1` no).
- A table row states its columns in parallel (`Норма | Факт` conflicts), two data
  rows are two objects, and a bare year header is a time slice.
- Measured (run `f6da9753f2da810ca0174e17`, `artifacts/corpus/measurement.json`):
  attribute 0.9640, entity F1 0.7387 (P 0.6912 / R 0.7932), quantity 0.9388,
  conflict 1.0, frontier 0.9450/0.9900, 187 documents with a miss.
- Entity F1 target 0.80 is **not met**; the limit is the corpus convention about
  location and source nouns. Do not add document-specific word lists to close
  it — `G-12`/`G-31` reject corpus lexemes in production code.
- Version `28.3.0` is generated by `s2m_atlas/eval/generate.py::write()`; at
  that release the gates were 52 passed, 1 skipped, 0 failed.

## v28.4 entity precision (current)
- Corpus numbers, `run_id 58c6acb7708c5b01ec5007f7`, 400 authored documents:
  entity tp/fp/fn 431/101/43, P 0.810, R 0.909, F1 0.8569, `miss_count` 118;
  quantity F1 0.9388, attribute 0.9640, conflict 1.0, frontier 0.945/0.990.
- The release is **28.4.0, not 29.0.0**, and that is deliberate: `ROADMAP_V29.md`
  §1.1 forbids shipping v29.0 before P0, and §4 `R6` asks for P ≥ 0.85,
  R ≥ 0.91, `miss_count` ≤ 95. Two of the three are missed and `R2` (lemma
  instead of stem) is not implemented. Status and the exact open list are in
  `ROADMAP_V29.md` §15.
- `tools/set_version.py` is the only supported way to move the version. It now
  sweeps `package.json` and `s2m_atlas/pyproject.toml` (three-part pattern) and
  `tools/package.py::PLUS_NAME`; before v28.4 those three were not carriers, so
  a sweep shipped `u3ve-solver-plus-v28.zip` next to a `v29` base archive and
  left `package.json` at the old number.
- Version assertions must derive from `s2m_atlas/eval/generate.py::VERSION`.
  `tests/unit/test_requirements_v27.py::_contract_smoke` used
  `startswith("28.")` and carried 30 tests, so one bump turned 30 green tests
  red; `G-36`/`G-50` compared the literal `"v28"` the same way.
- `tools/package.py` copies from the git index: commit before packaging, or the
  archive ships stale documents. Three defects were found only by extracting the
  archive and running the suite inside it: `package.json` missing (while
  `package-lock.json` shipped), `tools/corpus/` missing (broke
  `build-golden-corpus.py`), `lock/requirements.lock` missing (`T-211`).
- Gates at this release: 53 passed, 0 skipped, 0 failed; `pytest -q tests`:
  732 passed; `tests/unit`: 625 passed; `G-8` coverage 95.14 %.

## v29 state (in progress on feat/v28-tz111)
- Gates: `python3 -m s2m_atlas gates --fast` → **55 passed, 0 skipped** (G-54
  ru/en/nl role parity, G-55 lemma-not-stem).
- Corpus (authored, **450 docs / 18 strata**; the 17th is English `en_basic`
  (`tools/corpus/strata_e.py`, `G-401…G-425`), the 18th is Dutch `nl_basic`
  (`tools/corpus/strata_n.py`, `G-426…G-450`)): entity F1 **0.933678**
  (542/42/35), precision 0.928082, recall 0.939341, miss_count **64**, run
  `c9fa48f048663280c08a736c`, corpus `db4d0c83…`; quantity F1 0.972
  (486/13/15), conflict F1 1.0, attribute 0.967078. English stratum:
  P 1.0, R 0.923077, F1 0.96 (48/0/4), quantity F1 0.928571.
  Dutch stratum: P 0.961538, R 0.980392, F1 0.970874 (50/2/1), quantity F1
  0.928571, attribute 1.0, miss_count 3.
  v29.3 closed: count-noun rates (`rate 500 1/min`), currency word forms
  (`rubles`/`dollars`/`euros`), preposition-vs-symbol (`in the heating system`),
  counted object kept as participant. Period list is built from `PERIOD_UNIT`,
  never as a Russian literal (anti-fixture greps stay honest).
  v29.4 adds `_copular_subject`: a measure joined to its value by a copula
  (`is/are/составляет`) stays a participant (`Temperature is 22 degC`), while
  `Температура воздуха 22 °C` and `ток 2 А` keep only the owner/subject. The
  rule is deliberately narrow: a "value carrier" variant that kept any measure
  with a value raised entity fp from 47 to 63 and broke `G-043`, `G-055`,
  `G-128` and ten more, so it was rejected by measurement, not by taste.
- `policy_delta` vs 28.4.0 (join on the 400 shared IDs): 45 fixed, 2 broken
  (`G-380` corrupted word loses `расход`; `G-394` second segment with a damaged
  number loses `напряжение`), 160 changed, 193 unchanged. Never hide those.
- English path: `EN_NOUNS`/`EN_ADJ` are closed lists in `s2m/s02_morph.py`;
  `lemma_noun`/`lemmas.lemma` reduce regular ASCII plurals; `_subject` splits on
  `and/и/а/но`; months are temporal, not participants. Known gaps: `of`-owner,
  second value in one sentence takes the first subject's attribute, `500
  requests per minute` (unit only after `per`), `boiler/coolant/system`.
- K2: `s2m/lemmas.json` is the noun index (225 entries); unknown words are
  returned unchanged, never truncated. Case variants live in
  `lemmas._stem_variants` (genitive, fleeting vowel, instrumental `-ением`/`-ом`).
- `s07_quant.demote_secondary` drops an adjective-evaluated subject only at
  clause end and only while another participant remains.
- v29.6 numeric rules (all measured, miss list diffed by ID): scientific
  notation in `NUMBER`/`NUM`; `с A до B <unit>` yields two values; a unit
  followed by a noun (`12 m3 water`) names a medium unless the noun is a measure
  (`28 m head`); `diameter/thickness/density/tolerance` are measures in ru/en/nl;
  a change verb makes `в <период>` a rate (`м в сутки` → `m/day`) while `%`
  stays a share; `на 100 км` is a norm base, not a measurement; a scale word
  applies to the alternatives of a mixed-script text; plural unit forms
  (`tonnes`, `metres`) and count nouns (`задач`, `узлов`) are units;
  `от A до B` and `28–30 л` name both readings; `08:00` is a clock reading;
  adjectives, ordinals and short participles are never participants
  (`drop_modifier_entities` runs after the frames pass).
  One accepted regression: `G-177` (label expects a rate without time).
- NL runs through the pipeline (`s01_lang` → `s2m/nl_morph.py` → `s07_quant`),
  but the lexicons are corpus-sized, not language-sized: unknown words stay
  unknown instead of being guessed.

## v29 quantity invariants (bounds, symbols)
- A bound sentence is one reading: the quantity carries `bound_op`/`bound` and
  keeps no symbol of its own, so it cannot dilute the ladder index or collide
  with the value it bounds.  When the bound is read before the sentence that
  measures the same value, the value inherits the bound and the bound-only
  reading is dropped (`G-11` variant 5).
- Symbolic limits (`≤ 40 %`) stay constraints only; word markers
  (`не более`, `не менее`, `at most`) also emit the reading.  The missing value
  in a symbolic limit keeps its `gap` (`G-25`).
- Never write fixture sentences into production comments: `G-12` greps
  `s2m/`, `core/`, `math/` for fixture lexemes.

## v29.8 holdout and the entity conventions it pinned
- `fixtures/holdout_labels.json` (60 texts, ru/en/nl) is scored by
  `s2m_atlas/eval/holdout.py` and gate **G-56**; thresholds are 0.90 for
  entity, class and quantity.  Labels are agent-authored
  (`annotator: "agent:…"`, `independent_human_review: false`) — the gate proves
  the rules generalise beyond the corpus, it does not replace the human gate.
- A process is a legitimate participant: the corpus ground truth keeps
  `поставка`/`levering` as the entity.  So `PROCESS_NOUNS_LATIN` only
  classifies, while entity selection keeps using the Russian `PROCESS_NOUNS`
  through `_ru_process()`.
- `display_unit` rewrites only non-Latin tokens: `т/ч`→`t/h`, `об/мин`→`rpm`,
  but `min` stays `min` and Dutch `stuks/shift` keeps its spelling.
- A spatial preposition makes the next form a noun even when the morphology
  calls it a verb (`давление в магистрали` → `магистраль`).
- Dutch numbers: a dot before one digit is decimal (`1.5`), three digits are a
  thousands separator (`1.200`).
- Five holdout misses are recorded in `ROADMAP_V29.md` §16.10 instead of being
  tuned away; three of them are Dutch/English compounds of a property carrier.

## v29.9 entity rules (46-document tail)
- The lemma dictionary decides before the ending: a token the suffix table
  calls a verb at confidence ≤ 0.5 but `lemmas.json` knows as a noun is a noun
  (`агрегат`, `кредит`).
- A pronoun or a stop word is never the object of a phrase; a short participle
  (`SHORT_PARTICIPLES`) is a predicate; an anaphoric adjective
  (`ANAPHOR_ADJ`) is never a participant.
- An event or medium after a preposition is an adverbial
  (`приводит в движение генератор`); the same word as a subject or a genitive
  dependent is a participant (`траектория движения`).
- A measure that a preposition hands to a thing describes that thing, but only
  in a bare noun phrase with no predicate (`Давление в контуре`); a clause
  keeps both participants (`Система регулирует давление в контуре`).
- A table header in `TABLE_CATEGORY` (`Показатель`) names the table; the row
  labels carry the objects.
- Dutch compounds are split only against the closed `NL_NOUNS` lexicon
  (`nl_morph.split_compound`); a property head hands the object to its
  modifier (`netspanning` → `net`, `verwarmingssysteem` → `systeem`).
  Compound expansion happens in place, never per word, or the phrase rules
  lose their context.
- A space inside a number is a thousands group only when it holds exactly
  three digits (`1 200` is 1200, `850 2` is 850).
- Accept a rule only after the full 450-document measurement plus a
  document-level diff of produced entities; rejected attempts and their
  numbers live in `ROADMAP_V29.md` §16.11.1.
- `G-419` (`pump station`), `G-047`, `G-313` remain open; do not tune them
  per document.

## Browser audit v29 (audits/07…08)
- `tools/ui-crawl.py` walks every control on every shipped page and classifies
  each as OK / NOOP / ERROR / BLOCKED / SKIP / REPLACED / GONE. Identity is a
  structural path (`tag#id:nth-of-type(n)`) plus a stable key, never `nth(i)`;
  a control is re-acquired before every action, and the worklist re-enumerates
  after each click so panels revealed later are still covered.
- Two runs per page matter: a plain load and a prepared one (`--setup`), because
  half the panels only exist after a parse or a solver run. Final numbers:
  960 actions, 948 OK, 9 NOOP (single-option selects), 3 ERROR (`/api/health`
  404 on an explicit click), 0 BLOCKED.
- `GONE` means "not in this view": it is counted, never given a row or budget.
- Gate plumbing: `tools/gate-lib.sh::pick_python` must see the project venv, or
  all 11 browser gates skip under a green summary. It now searches
  `$U3VE_PYTHON`, `$VIRTUAL_ENV`, `.venv` upward from the repo root, the
  universal tree, then `python3`.
- Every gate HTTP server uses `ThreadingMixIn`: a single-threaded
  `socketserver.TCPServer` starves the browser's six connections and
  `wait_until="networkidle"` then times out on a healthy page.
- Skip links sit above the viewport until focused. Reveal them with Tab after
  resetting Chrome's sequential-focus starting point (focus `body` with
  `tabindex="-1"`), not with `blur()` alone.
- `pytest tests/test_acceptance.py tests/test_v25_engine.py` takes ~790 s; a
  600 s timeout is a false failure, not a hang.

## v29.0.1 solver and delivery invariants
- A ranged leaf (`x in [a, b]`) is an input for Synthesis and an unknown for
  Solve: `solve()` promotes it when it appears in an implicit row, and
  `boundsFor` keeps its range. Explore pins a sample by collapsing
  `min = max = v`, never by setting `given`, or the sample becomes an unknown.
- `U.SynthODE` keeps the accepted history on a blow-up: `t`/`y` are arrays,
  `tStop`/`yStop` name the singular step, `blowUp: true`. A scalar `t` used to
  reach the chart and crash it. `simulate()` maps that to `status: "blow-up"`
  plus `ode.blow-up`, and the certificate rejects it with `finite-state`.
- An expired handoff envelope is housekeeping, not a refusal: `mathesis.html`
  drops a stale `u3ve.handoff.bank`/`evidence` at load and never shows `H-04`
  for a transfer that was not attempted. `H-03`, `H-05`, `H-13` still surface.
- `SolverEngines.load()` falls back to `loadMainThread()` when a Worker cannot
  start, and `importModule()` falls back to a Blob import (relative specifiers
  and `import.meta.url` rebased) when the host serves `.mjs` with the wrong
  MIME. `solver.html` allows `blob:` in `script-src` for that path; the plus
  standalone builder adds `blob:` only when it is missing.
- Gates: `tools/handoff-nav-e2e.py` (8 checks: stand → solver, navigation,
  stale-envelope H-04, blow-up) and `tools/engine-serve-check.py` (HiGHS on a
  correct-MIME host and on an octet-stream host) are part of
  `tools/gates.sh` browser gates.

## v29.0.1 asset cache invariant
- Every `?v=` is the first 10 hex of sha256 of the file it points to, not a
  revision number. `tools/asset-versions.py --write` rewrites HTML `src`/`href`
  and the JS-internal refs (`new Worker`, `importScripts`); `--check` fails when
  a module changed and its `?v=` did not.
- Why: nginx serves JS with `max-age=604800`. With hand-kept numbers
  (240/243/250) a changed module kept its old URL, the browser replayed the
  cached copy and the fix was invisible — stand12 and the 20261222-004356
  deploy. With a content hash the URL changes exactly when the bytes change.
- Page links (`*.html?v=`) are deliberately not hashed: HTML is `no-cache`, and
  two pages referencing each other would make each hash depend on the other.
- `tools/deploy-site.py` refuses to build a tree whose versions are stale, and
  `asset-versions` is a gate in `tools/gates.sh`. Contract tests:
  `python3 -m pytest tests/test_asset_versions.py`.
- `tools/synthesis-check.js` and `tools/unify-check.js` used to require a shared
  numeric epoch for a module family; that rule is replaced by the hash equality
  above, because "same epoch" now means "identical bytes".

## v29.1 solver core invariants
- Simulate accepts index-0 DAEs: `dX/dt = ...` plus plain `alias = expr`
  lines. `aliasPlan` orders the aliases by dependency and substitutes them into
  the derivative ASTs before compilation; a cycle returns `ALGEBRAIC-LOOP`
  instead of integrating an undefined value (that path used to hang the page).
- The integrator is bounded: `maxSteps` counts *attempts*, a non-finite error
  estimate ends the run as a blow-up (a NaN used to make `h *= NaN` and freeze
  the loop), and `budgetMs` + an injected `now` port stop it at a wall-clock
  budget. Statuses `timeout` / `blow-up` / `algebraic-loop` certify as REJECTED.
- Integrality is checked twice: the HiGHS adapter sets
  `mip_feasibility_tolerance` and downgrades a fractional point to
  `invalid-integer`; the certificate recomputes
  `max |x - round(x)| <= 1e-5` over the declared integers (`integer-integrality`).
- Nonlinear Optimize is SLP with a trust region and an exact-penalty merit
  function, followed by a projection onto the active boundary. The verdict comes
  from KKT: tangential gradient on the active set, or projected gradient when
  interior. A feasible point that is not stationary is `suboptimal` and
  certifies `verified-with-warnings`, never `optimal-found` / `verified`.
- Explore stores `null` for a sample that did not solve (the chart breaks the
  line; `spanGaps: false`) and reports `validSamples`/`coverage`. Partial
  coverage is `swept-partial` with `PARTIAL-COVERAGE`, certified
  `verified-with-warnings`.
- Estimate takes its two series from the model: the dependent name is the
  left-hand side, the independent one is the series used on the right. `x`/`y`
  remains the fast path; `@data t` + `@data f` needs no renaming.
- Gate: `node tests/test_solver_v291.mjs` (14 checks, `solver-v291` in
  `tools/gates.sh`). The engine cases SKIP in the base archive.

## v29.1.1: engine transport on an octet-stream host
- A static host that does not know `.mjs` serves it as `application/octet-stream`
  (nginx and `python -m http.server` both do). Chromium refuses to import such a
  module and prints "Failed to load module script … Strict MIME type checking",
  an error no `try/catch` can silence.
- `engine-registry.js` therefore tries the Blob route first (`fetch` → Blob with
  `type:"text/javascript"`), and only falls back to a direct `import()` when the
  fetch itself is blocked. Relative specifiers are rebased to child Blob URLs;
  blobs are kept for the page lifetime because the adapter imports `highs.mjs`
  lazily inside `init()`.
- The page prepares that Blob URL and hands it to the worker (`adapterUrl`), so
  the worker starts on such a host instead of failing into the main-thread
  fallback. `transport` is now recorded for both paths (`"worker"` /
  `"main-thread"`) and exposed by `U3VE.SolverEngines.status()` / `list()`.
- `tools/engine-serve-check.py` now asserts `transport === "worker"` and an empty
  console on both hosts. The previous version accepted READY on the main thread,
  which is how the production page kept a console error and parsed 4 MiB of WASM
  on the UI thread while the gate stayed green.

## v29.1.2: SLP trust region follows the accepted step
- `delta` used to keep its width after a backtracked step, so every iteration
  proposed the same oversized LP, halved `alpha` again and crawled: the circle
  boundary problem needed ~600 iterations and, at the default budget, stopped
  `suboptimal` at 5462.397 — 0.004% short of the optimum 5462.60011 — with a
  tangential gradient the KKT test rightly rejected.
- `delta` is now `max(1.2 * moved, 1e-9)` after a backtracked step and grows
  1.5x only when `alpha === 1`: 43 iterations, 5462.60011, `optimal-found`,
  certificate `verified`. The box-only form of the circle converges too; it
  used to need `maxIterations: 2000` to get there.

## v29.2: the four load-test defects
- **DEFECT-01 (routing).** The HiGHS adapter proved "polynomial of degree ≤ 2"
  by sampling the objective on the integer lattice. A `cos()` term vanished on
  that lattice (`cos(2*pi*k) = 1`), so a quadratic+trig objective was sent to the
  QP path and came back with 60 at (2.5, 1.5) instead of 0 at (3.5, 2.5).
  `classify(bank)` now walks the AST: any node other than `+ - * / ^` and a
  numeric exponent makes the model `unsupported`, and a constraint of degree > 1
  is refused by name. The certificate also recomputes the objective from the
  source AST (`objective-source`), so a mis-routed engine result can no longer
  pass as verified.
- **DEFECT-02 (feasibility).** A linear row plus a quadratic row ended
  `infeasible` at violation 0.23 with the row still broken. Three causes, all
  fixed: `repairConstraints` moved `>=` rows the wrong way (`step = -val/gg` now,
  it used to flip the sign for `>=`); the SLP had no phase I, so it started
  outside the row and the LP could not repair the violation within the trust
  region (a repair-and-retry path now projects back); and the exact L2 penalty
  balances at violation `|grad|/(2*rho)`, which parked the point 0.016 outside a
  row with gradient 32 (`rho` escalates while the point is genuinely infeasible).
  `slpFrom` is wrapped in `solveFrom`, which alternates optimise and project.
- **DEFECT-02 (verdict).** The KKT test ignored how bounds couple with an active
  row: at (140, 0, 0) with `P - Export = 140` and `Export`, `Q` at their lower
  bounds the only feasible directions are `(t, t, 0)`, `t >= 0`, so the point is
  stationary, yet the test reported a projected gradient of 32 and called a true
  optimum `suboptimal`. Stationarity is now an LP for the best feasible descent
  direction (`kkt.method = "lp-descent"`, `kkt.bestDescent`); the tolerance is
  relative to the objective value.
- **DEFECT-03 (integrality).** The certificate used 1e-5 and the adapter 1e-6, so
  seven deviations of 5e-6 were "verified" next to a table that said
  `INTEGER VIOLATIONS: 7`. One tolerance (1e-6) is shared, and any deviation
  above it rejects the certificate. The adapter also rounds near-integers and
  re-checks every row before accepting them, and normalises `-0`.
- **DEFECT-04 (Explore).** The default sweep is the first ranged variable that is
  not an `@output` symbol, so `P_load in [...]`, `V in [...]`, `@output V` sweeps
  `P_load`. A named sweep variable without a range fails as `no-range` with a
  message that lists the variables that do have one; unsolved samples stay
  `null` and the status is `swept-partial`, never a silent `verified`.
- The report's "exact optimum" for DEFECT-02 (5662 at 170/30/10) is not optimal:
  32*140 + 0.08*0 + 15*0 = 4480 at (140, 0, 0) satisfies both rows and is
  smaller. The solver now returns 4480 and the test pins that value.
- Gate: `node tests/test_solver_v292.mjs` (registered as `solver-v292`); the
  adapter half of DEFECT-01/03 is a visible SKIP in the base archive.

## v29.2.1: the SLP stops at machine precision on smooth problems
- Probing 120 random strictly convex two-variable QPs against their closed form
  (computed from the coefficients as written) found one exact optimum labelled
  `suboptimal`: the line search accepted a step only if the merit fell by an
  absolute 1e-12, so a smooth QP stopped at gradient 1.23e-6 against a
  1.11e-6 KKT tolerance. The improvement test is now relative
  (`1e-14 * (1 + |merit|)`) and the trust region may shrink to 1e-12.
- After the change all 120 reach `optimal-found` with a worst relative error of
  3.4e-15. `tests/test_solver_v292.mjs` pins three of them.
- Independent probes now in the record: 150 two-variable LPs against exact
  vertex enumeration (93 feasible, 57 infeasible; 0 wrong objectives, 0 false
  infeasibility, 0 rejected certificates on feasible cases) and 120 integer
  programs through HiGHS against exhaustive enumeration (86 feasible, 34
  infeasible; 86/86 exact). The built-in engine refuses `@integer` models with
  `optimize.mip` and points at the HiGHS engine; it never guesses a rounding.

## v29.2.2: a model from another mode is refused, never optimised
- Switching Solve → Optimize kept the Solve system in the editor. With no
  objective line the run reported a trivial "optimum" at a bound (`x = y = -1e6`,
  objective 0) instead of refusing.
- `SolverCore.optimize` now returns `status: "no-objective"` with
  `objective.empty` before any numeric work; the empty-editor case keeps its
  `no-variables` contract.
- `solver-ui.js` knows the four "wrong mode" codes (`objective.empty`,
  `solver.empty`, `ode.empty`, `estimate.data`). On a mode switch it loads that
  mode's first example and says so; pressing Run on an incompatible model clears
  the previous numbers, shows the diagnostics and refuses to solve.
- Pinned in `tests/test_solver_v292.mjs` (18 checks) and in the browser probe:
  Solve → Optimize gives `solved · optimal-found` on the LP example, and a Solve
  system pasted into Optimize gives `check diagnostics · objective.empty` with an
  empty solution panel.

## v29.3 audit repairs (industrial audit, SUPER-TZ)
- `U3VE.NexusUnits.checkEquation` refuses a sum of the same dimension in two
  scales (`UNIT-SCALE-MISMATCH`, "MW + kW") and names the factor to apply.
  `assets/synth/units.js` carries the code through to `checkBank` errors, so a
  mixed bank fails the unit layer instead of printing "units consistent".
- `SynthesisBank.fromText` reads `<name> [unit] = value` and
  `<name> [unit] = expression` as declarations: the unit stays on the symbol and
  the equation keeps its target. Before this the unit sat on the left side, the
  target became empty and `P_pv [kW] = 4500` lost both.
- `SolverHandoff.stripUnits` removes `[unit]` annotations before the envelope
  (ranges `[a, b]` never match: their bracket holds a comma) and `modeFor` picks
  Simulate for `dX/dt`, Optimize for an objective, Explore for a declared sweep.
- `Bindings.propose` filters by dimension: a MW series is not a candidate for a
  MWh, °C or €/MWh symbol, and a binary/integer symbol takes no continuous row.
  A same-dimension series is still offered, as a question.
- `NexusExtract` keeps multi-word names (`Gas price`), flags a negative capacity
  or energy as `extract.bounds`, records `normalized` (kW→MW, kWh→MWh) and no
  longer re-reads a named number as a free-standing hint (it also dropped the
  minus sign there).
- `SolverCore.solve` recomputes assignment targets from the root. A target
  derived from the starting point (`z = y^2` at y = 3) used to survive the solve,
  so the returned point violated its own assignment while the implicit residual
  read zero. Explore samples inherited the same stale values.
- Gate: `node tests/test_v293_defects.mjs` (19 checks) is `solver-v293` in
  `tools/gates.sh`; the 150-case MILP stress is 149 clean + 1 infeasible.

## v29.4 release sweep: version authority and artifact budgets
- `s2m_atlas/eval/generate.py::VERSION` is the version authority; the root
  `version.json`, `requirements.json` and both `registry.json` files are
  generated from it (`python3 -m s2m_atlas.eval.generate`). A bump is
  `python3 tools/set_version.py 29 --minor 4` (it now sweeps the engine file and
  `s2m_atlas/version.json` too) followed by the generator — a hand-edited root
  `version.json` left the engine at 29.0.0 while the stand said 29.3.0, and
  G-3/G-50 plus three python tests failed on the split.
- The synthesis bundle carries the shared 29-locale dictionary
  (`assets/i18n.js`, 388 KiB) since v29.4, measured 4,260,612 B, so its G-47
  budget is 4.5 MiB. Every other artifact keeps its 3.5 MiB budget.
- After any carrier edit: `tools/asset-versions.py --write`,
  `tools/build-embed.py`, the six `tools/build-*-standalone.py` runs,
  `tools/package.py`, `tools/deploy-site.py --dest dist --zip dist.zip --force`.
  A stale `u3ve-embed.js` is the one gate that survives all of those.

## v30 Mathesis ↔ LLM contract (the panel that looked dead)
- The v29.4 panel was dead in production, not in tests: `assets/mathesis/llm-client.js`
  and `llm-ui.js` shipped with mode `0600`, so a web server owned by another user
  answered 403, `U.MathesisLLM` stayed undefined and `init()` returned silently —
  empty provider list, inert Test button, nothing saved, Deep parse did nothing.
  `tools/audit-static.js` now fails (`deploy.mode`) on any served file without
  world-read, and `mathesis.html` has an inline guard that names a missing
  connector instead of showing an empty panel.
- Contract: request `u3ve.mathesis.llm-task/1.1` carries the text, the local
  ladder state (`level/missing/action`) and the rows already found; answer
  `u3ve.mathesis.llm-payload/1.2` carries a `quote` per row and requires `sort`,
  `pos` and `unit` (`unit_known:false` is allowed). A quote is checked
  against the text and becomes an evidence fact with a real span; a paraphrase
  is kept but earns no level (`LLM-EVIDENCE`). Full spec: `LLM_CONTRACT_V30.md`.
- `homogeneous` is computed by `NexusUnits.checkEquation`, never read from the
  model, and is re-applied after `SynthesisBank.normalize` (which overwrites it).
  No unit on either side → `null`, because "dimensionless" ≠ "not declared".
- `artifactsFor()` merges the answer into the local artifacts: a local fact can
  never be erased and a level cannot fall because of the model. The panel shows
  `L<before> → L<after>`, the closed levels, verified quote count and a
  `Back to the offline run` button.
- Connections are named profiles in `u3ve.mathesis.llm.profiles` (no secret);
  the key lives in sessionStorage, or localStorage only with "remember".
- Gates: `llm-contract` (`tests/test_v30_llm.mjs`, 48), `llm-transport`
  (`tests/test_v294_llm.mjs`, 41), browser `llm-panel-e2e`
  (`tools/llm-panel-e2e.py`, 21, mock endpoint + reload + ladder delta).
- `fromBank` still fabricates L2/L5 for the *Synthesis* handoff
  (`sorts: 3`, `homogeneous: eqs.length`); the LLM path bypasses that with its
  own artifacts. Do not reuse `fromBank`'s ladder numbers for a model answer.

## v29.7 connector repair (deploy, keys, offline ceiling)
- `llm-client.js` and `llm-ui.js` are real files under `assets/mathesis/`;
  `llm-selftest.html` loads the same chain. `tools/deploy-check.js` fails when a
  page references a local asset that is absent or when `deploy-manifest.json`
  and the tree disagree. `python3 tools/deploy-site.py --check dist` stays the
  second, independent check.
- CSP `connect-src` names `http://localhost:*` and `http://127.0.0.1:*`; the
  Ollama/LM Studio presets point at loopback, never at `host.example`.
- A key belongs to a profile: `keyRef` names `u3ve.mathesis.llm.keys.<keyRef>`.
  `saveConfig` always writes `key:""`; the secret lives only in the slot
  (sessionStorage by default, localStorage with `remember`). Switching profiles
  never borrows another profile's key.
- Request quirks: reasoning models get `max_completion_tokens` and no
  `temperature`; `jsonMode:"prompt"` omits `response_format`; one 400 caused by
  an unsupported field retries without it and records `fallback:true`.
- `testConnection` runs chat ping → JSON probe → `/models` and stores
  `lastTest`; a fallback during the JSON probe records `jsonMode:"prompt"`.
- Long input is split by `chunkText` (≈chars/3.5, 0.6 of the model window,
  paragraph boundaries) and merged by `runTask`. A rejected row triggers one
  repair request; the budget is two requests per chunk.
- Ladder merge: `system.dof` is recomputed from the merged bank; untyped LLM
  symbols are warned, not counted as sort violations; `holdout()` reports
  `updates` so L9 can pass; `applyMonotone` keeps a base pass. `ladder.level`
  may be 10 ("digital twin"); the old clamp to 9 is gone.
- Offline: the polarity lexicon covers explicit RU/NL/EN verbs, `association`
  edges carry sign 0, explicit `12 МВт` / `30 %` text assigns a unit, and
  balance candidates are labelled `balance` in the artifacts. `@data` is still
  the only path to L8.
- Gates: `llm-v297` (`tests/test_v297_llm.mjs`, 34), `llm-contract` (48),
  `llm-transport` (42), `deploy-check`, `deploy-site.py --check`.
- `tools/build-release.py` writes the full-tree zip with 0644 entries and a
  fixed stamp; `--check` rejects an archive whose entries are not readable.

## v30 Workbench M1 (current)
- `workbench.html` + `assets/shell.js` / `assets/workbench.css` are the M1 UI:
  fork from the atlas, edit typed layers, run gates, commit, branch/checkout,
  export/import packs, Markdown report and JSON certificate.
- Core modules are pure: `assets/hash.js` (canonical JSON, SHA-256, stateHash,
  journalHash, commitId), `assets/journal.js` (operations, replay, commits,
  branches, verify), `assets/store.js` (IndexedDB + memory adapter, packs),
  `assets/refine.js`, `assets/gates.js`, `assets/migrate.js`, `assets/report.js`.
- S1 contract: the same semantic state always yields the same `stateHash`;
  a pack round-trip preserves it. Datasets are inline in the materialized IR and
  recorded in `project.datasets[hash]`, so `exportPack` carries their rows.
- Gates: `wb-store`, `wb-journal`, `wb-refine`, `wb-gates`, `wb-migration`,
  `wb-security`, `wb-determinism`, `wb-export`, `wb-s1`, `api-map`, plus the
  `workbench-e2e` browser gate and `workbench.html` in the theme gate.
- `node tools/api-map.js` writes `API_MAP.md`; `--check` is part of the gate.

## v30 Workbench M2/M3 modules (aggregate, X-RAY, reactive, worker)
- `assets/lib/ast.js` and `assets/lib/graph.js` are pure helpers: an
  expression AST with a `rename` visitor (functions stay functions, `t`/`dt`
  stay global) and a deterministic SCC/layout builder. Neither touches the DOM.
- `assets/aggregate.js` compiles child projects into a namespaced parent IR.
  It pins each child by `stateHash`, renames every component/connection/fragment
  and AST variable, keeps the parent bus typed, and refuses alias collisions,
  stale pins, mixed time grids, depth > 2 and more than 8 children. The child
  project is never edited.
- `assets/xray.js` turns the assembled system + structure into a stable
  bipartite layout: equations left, symbols right, matched/over/under/known
  status, SCC row grouping and optional layer/diff filters. The same state and
  seed always produce the same coordinates and node ids.
- `assets/reactive.js` is the pure reactive evaluator; `assets/worker.js`
  exposes `U.WorkerPipeline.run(task)` and boots a module worker with
  `importScripts` only in a worker scope. The main thread falls back to the
  direct pipeline when a Worker is unavailable.
- `assets/shell.js` renders the X-RAY SVG, an `+ Component` palette and an
  Aggregate panel that compiles selected projects through `U.Aggregate.compile`
  and stores the parent with `store.putProject`.
- New gates: `aggregate-check` (16), `xray-check` (12), `reactive-check` (7),
  `worker-check` (6), `purity-check` (60), `perf-check` (7). Browser
  `workbench-e2e` now also checks X-RAY, add-component and aggregate.
- Release version is `30.0`; the base archive is `u3ve-model-stand-v30.zip`,
  plus `u3ve-solver-plus-v30.zip`. Archives stay out of git; rebuild with
  `python3 tools/package.py`.

## v30.1 remediation + Qwen (corrected in v30.2)
- Qwen has two presets. `qwen` is DashScope International/China and calls it
  directly: the host answers the browser preflight and sends ACAO, so it must
  not carry `needsProxy`. `qwen-token-plan` is the Token Plan host and keeps
  `needsProxy:true`; it fails closed with `LLM-CORS-PROXY-REQUIRED` before the
  network. Legacy `qwen` profiles on the Token Plan URL migrate automatically.
- Loopback relay: `tools/llm-relay.py` / `tools/llm-local.sh`; same-origin nginx
  example: `deploy/nginx-llm-proxy.conf`. The panel has a `Proxy / relay` field
  (sent as `X-LLM-Target`).
- `Test connection` now checks the id against `/models`; a successful chat with
  an unknown id fails as `LLM-MODEL-UNKNOWN` and fills the datalist with real
  ids. `Verify model` uses the same codes; missing `/models` is
  `LLM-MODELS-UNAVAILABLE`, not a fake success.
- Workbench adds Fork (microgrid/blank/JSON), per-layer Cherry, Pin A/B + diff,
  Interface port editor, sub-node `Refresh pins`, Ctrl+Z undo.
- Gates: `node tests/test_v301_qwen.mjs`, `python3 tools/llm-relay-check.py`.
  Version is `30.1.0`; release note is `RELEASE_V30.1.md`.

## Workbench M2 (v30.2 · Firm Nodes)
- `workbench.html` is the editable Firm Node; Atlas (`assets/atlas/atlas-data.js`) is
  read-only and `Load from Atlas` always forks a new project. Titles are unique.
- `assets/firm-nodes.js` keeps `u3ve.firmNodes/1.0` and `u3ve.firmNodes.current`
  in localStorage so the project list survives across Workbench tabs and pages.
- `assets/workbench-m2.js` owns the text-layer parser, component templates,
  Atlas snapshot adapter, VPP objective builder and the Solver bank projection.
- `+ Add layer` parses every `lhs = rhs` into a fragment; the layer gets the next
  real `L<n>` id and `status:"active"`. Empty input is blocked.
- X-RAY supports wheel zoom around the cursor, drag pan, reset and fit.
- `+ Component` templates keep the model square where the bus is present; a
  `STRUCT-UNDER` card exposes `→ declare <symbol>`, which writes a typed
  `kind:"parameter"` fragment plus `symbol = decl_<symbol>` (unit preserved).
- VPP rows are dynamic (`MAX_CHILDREN=24`); `obj = 0` is never emitted.
- `Open in Solver` seals `u3ve.handoff/2.2` with `origin.page="workbench"`;
  `workbench` is in the closed `PAGES` set in JS and Python.
- Gates: `node tools/m2-check.js` (18 checks) and `wb-m2` in
  `bash tools/gates.sh --fast`.

## Workbench M3 (v30.3 · X-RAY, units, Solver handoff)
- X-RAY positions are pure: `U.Xray.positions(layout)` enforces an 18 px row
  pitch per column. The shell rebuilds the node group on each render, so zoom and
  selection never duplicate labels or nodes.
- Every X-RAY node exports a Journal address: `eq:<id>`, `sym:<id>` for user
  fragments, `comp:<id>.param:<key>` for parameters and `…:<key>0` for states.
  `03 · INSPECTOR` resolves the defining equation, shows source layer, role,
  value, unit and history, and offers `Edit in layer`. Generated component
  equations are read-only there; edit their parameters instead.
- `＋ ADD LAYER` accepts `lhs [unit] = rhs`. A numeric right side carries the
  left-side unit; `NexusUnits.checkEquation` compares the scale of two simple
  symbols, so kW vs MW is `UNIT-SCALE-MISMATCH` (not a silent conversion).
- `WorkbenchM2.bankFromGate(gate, {mode})` resolves `interp(...)` to `*_cf` for
  wind/solar or to the dataset mean, closes battery states in Solve/Optimize, and
  emits `dbatt_soc/dt` plus `meta.time` in Simulate. `SolverHandoff.fromBank`
  writes `t in [...]`, `@dt`, `batt_soc(0)` and `@param dt`.
- `Open in Solver` uses `meta.mode`: Simulate for a horizon without an objective,
  Optimize when the aggregate has one, Solve otherwise.
- `SolverCore` accepts `@dt 1`, and an assignment whose right side contains a
  comparison inside `if(...)` is not mistaken for a bare constraint.
- Gate: `node tests/test_v302_m3.js` (`wb-m3`, 23 checks) plus the usual
  `bash tools/gates.sh --fast`. Version is `30.3.0`; release note
  `RELEASE_V30_M3.md`.

## Qwen Token Plan relay (v30.4)
- `tools/llm-relay.py` serves `GET /__relay` (`u3ve.llm-relay/1.0`) as its
  liveness contract. A fixed `RELAY_TARGET` wins over `X-LLM-Target`, because
  the panel always sends its Base URL header. A bare Qwen host is completed to
  `/compatible-mode/v1`; the host-only one-liner then reaches the API instead
  of the host root (404).
- `qwencloudapi.com` is the host that resolves. `qwencodeapi.com` has no DNS
  record; both the relay and `LLM.normalizeConfig` canonicalise the alias and
  the panel rewrites the field with the reason. Do not "fix" the alias by
  deleting it: users copy that spelling from notes.
- A saved profile carries `proxy` (`publicProfile`), so `Test → Save → Use`
  after a reload keeps the route. A loopback proxy that does not answer is
  `LLM-RELAY-DEAD` (probe, `send`, `testConnection`), the relay's own JSON
  errors are `LLM-RELAY-UPSTREAM` / `LLM-RELAY-HOST`, and the panel shows
  `route · relay http://localhost:8787` plus the active route in the success
  status.
- Gates: `node tests/test_v304_handoff_llm.js` (`llm-handoff-v304`, 35 checks,
  real relay process + real upstream), `python3 tools/llm-relay-e2e.py`
  (`llm-relay-e2e`, 25 checks in Chromium: alias, wrong id, Test → Save → Use,
  dead relay). Version is `30.4.0`; release note `RELEASE_V30.4.md`.

## v31 «CONSTRUCTOR» (in progress)
- Workbench tabs: `assets/shell.js` builds X-RAY / Nexus Editor / Quality Analyzer /
  Gates & History panels over one journal; switching a tab never resets project,
  branch, commit or the selected layer.
- `assets/nexus-edit-map.js` is the pure adapter: one editEvent → exactly one
  journal op (add/remove component, add/remove connection, set-param, presentation)
  with typed-port validation (DOMAIN-MISMATCH, CONNECTION-NO-BUS, UNIT-CONFLICT,
  CONNECTION-DUPLICATE). `assets/nexus-embed.js` only emits events.
- `op:"presentation"` is a journal op that carries canvas positions and is
  excluded from `stateHash`; a drag therefore never changes the model hash.
- `assets/quality.js` is the offline analyzer (RW-01…RW-06, RF-01/RF-03,
  ST-01…ST-03); findings carry journal-shaped `suggestedOps`, and the apply flow
  sandboxes every op through `U.Journal.append` before writing a `Q-<code>` layer.
- Gates added to `tools/gates.sh`: `v31-constructor`, `adapter-contract`, `ssot`,
  `tab-integrity`, `op-coverage`, `version-parity`, `coverage`, `build-manifest`.
- `tools/checkpoint-gate.sh` refuses to call an epic finished on a dirty or
  unpushed tree. `tools/build-manifest.py` excludes `artifacts/` (regenerated
  evidence would invalidate the manifest on every run).
- acorn is vendored in `tools/vendor/acorn.js` via `tools/lib/acorn.js`, so the
  AST gates run from a release zip with no `node_modules`.
- Backlog and acceptance gates for M2–M4 live in `PLAN.md`; `API_MAP.md` is the
  generated export contract (120 namespaces, 10 DOM-only load errors).

## v32 «ONTOLOGICAL AGGREGATION» (in progress)
- `assets/data/concepts.js` (+ `.json` mirror) is the canonical concept registry:
  12 concepts with quantityKind, boundaryRole, timeSemantics, signConvention,
  couplesWith and transform. `tools/cal-coverage.js` fails if the mirror drifts.
- `assets/semantic.js` is the CAL front half, pure and deterministic:
  `conceptOf` / `couple` / `align` / `ledger` / `reconcile` / `opsFor`. Codes:
  SEM-UNMAPPED, SEM-CONCEPT-MISMATCH (BLOCK), SEM-SIGN-TRANSFORM (INFO),
  ASSUMPTION-CONFLICT, TIME-SEMANTICS-MISMATCH (BLOCK), BOUNDARY-EXOGENOUS-SHARED
  (INFO until exogenous imports are reclassified as internal).
- `Aggregate.compile` runs CAL before structural compilation; BLOCK diagnostics
  make `ok:false`, INFO hints travel in `semanticGates`/`alignment`, not
  `diagnostics`.
- Journal ops `align`, `assume`, `concept-map` replay into `mat.semantic`; the IR
  is untouched, so meaning decisions are durable and reviewable.
- Grok v32 audit: `tools/dead-node-crawl.py` exists but is NOT yet green (5 font
  404s to attribute, 2 target=_blank "dead" controls). Do not register it in
  gates.sh until both are resolved.

## v32 M1 shipped (tag v32-m1)
- 102 gates green, 18 browser E2E, release `v32-m1` with `u3ve-v30.4-full.zip`
  and `u3ve-solver-plus-v30.zip`.
- `assets/workbench-stand.js` projects a compiled bank into a stand model spec;
  `openStand()` seals it as `model-spec` / `workbench`+`open-in-stand`; the stand
  honours `envelope.origin.page` for the source badge. Proven by
  `tools/studio-handoff-e2e.py`.
- `tools/dead-node-crawl.py` is a blocking gate in `E2E_GATES`. It counts a canvas
  repaint, a popup and a probe-cleared field as effects, observes
  `documentElement`, and verifies every HTTP failure with an independent GET
  (split failure lines on the first three colons only).
- Next: `assets/adequacy.js` (§6–§9), the LLM quality-task contract (§10–§11),
  then version parity 32.0.0.

## v32 M2 shipped (tag v32-m2)
- `assets/adequacy.js` (`U.Adequacy`) proves §6–§9 on the compiled system:
  conservation (balance residual over the horizon, slack terms reported not
  passed), fidelity (needs observed series, otherwise `insufficient`),
  identifiability (unused / unbounded / insensitive, 1% probe over three times),
  loops (differential row = feedback edge from its state) and a
  `u3ve.adequacy/1.0` certificate with an FNV-1a digest. `verify()` catches both an
  edited digest and structural drift; a value-only change keeps the claims.
- Workbench quality panel renders the certificate and a Verify button, and it renders
  even when the deterministic analyzer reports no findings.
- Gate: `node tests/test_v32_adequacy.mjs` (`v32-adequacy`). 103 gates green.
- Archive trap: `tools/build-release.py` builds `u3ve-v30.4-full.zip`;
  `tools/package.py` builds `u3ve-model-stand-v30.zip` and the plus archive. Release
  a full archive only after `build-release.py`, or it ships without the newest files.
- `file_editor` creates files 0600; `deploy-check` refuses served files that are not
  world-readable, so `chmod 644` new assets before building `dist/`.

## v32 shipped (tag v32, version 32.0.0)
- `assets/llm-quality.js` (`U.LLMQuality`) is the §10–§11 contract: closed schema
  (unknown keys are problems), evidence that must resolve to a real id, a sandbox on a
  deep copy through `Journal.append` + gates, a monotone rule, and a
  `u3ve.quality-receipt/1.0` that needs a named human and an ISO time. An answer
  cannot set its own `source`; the repository rewrites it to `llm`.
- A proposal with no analyzer available is refused (`LQ-NO-EVIDENCE`): an unproven
  improvement is not an improvement.
- Version sweep: `tools/set_version.py 32` rewrites every carrier; `solver.html` is
  one of them now (its wordmark sits inside a `<span>` and was missed once).
- `pre-release-check.py` compares the major with `version.json`, not a literal.
- `deploy-site.py` copies `assets/` from the git index: commit new modules before
  building `dist/`, or `deploy-check`/`audit-static` fail with a missing asset.
- Gates: 104, 0 failed, 0 skipped. Archives: `u3ve-v32.0-full.zip`,
  `u3ve-solver-plus-v32.zip`.

## v32.1: references, crawl depth, archive freshness
- `Journal.validateOp` resolves an op target before the write (`comp:`, `conn:`,
  `eq:`, `iface:`) and refuses an unknown one with the existing
  `TARGET-NOT-FOUND`; a fragment introduced earlier in the same branch counts as
  existing. Opaque targets stay permissive. Gate: `v32-refs` (`tests/test_v32_refs.mjs`).
- `tools/dead-node-crawl.py` walks `[data-tab]`/`[data-panel]`/`[data-accordion]`
  states: each state starts from a clean shell (`localStorage.clear()` + `goto`,
  never `reload` — after a navigation `reload` returns the wrong page). Depth is
  a contract: a page with fewer than two states fails `[SHALLOW]`. Current:
  29 states, 2873 controls.
- `tools/package.py` reuses an existing archive unless `--force` is passed. A
  build once shipped a Solver Plus zip whose `solver.html` said `v30.4`.
  `tools/pre-release-check.py` now reads the wordmark inside every archive of the
  current release and compares it with `version.json`.
- `assets/data/core.js` resolves `U.Ontology` at use time (`O()`), so load order
  against `assets/ontology.js` no longer matters. `tools/api-map.js` reports
  browser-only modules separately; load errors should stay at 0.

## v32.2 release (current)
- Studio grid: `.studio-tabs` carries `grid-column: 1 / -1`; `?tabs=all` renders
  every panel for print, screen readers and the browser gates.
- Workbench has a fifth tab, "LLM Connections", driven by
  `assets/ui/llm-connections.js` (list/resolve/export/import, per-module Test).
- Gate hardening: `tools/checkpoint-gate.sh`, the deploy-tree check in
  `tools/pre-release-check.py`, `tools/complexity.js --ratchet`, and a
  navigation-aware `tools/dead-node-crawl.py`.
- Crawl coverage is measured, never rounded: 39.1% of 2770 actionable controls
  on this tree, ratcheted by `artifacts/ui-crawl-baseline.json`; the gap to 98%
  is printed by the crawl and by pre-release. Remediation order and per-page
  numbers are in `RELEASE_V32.2.md`.
- `tools/workbench-dialogs-e2e.py` covers the two `prompt`/`confirm` controls
  (Workbench Rename/Delete) that a dialog-dismissing crawl cannot judge.
- The optional `/api/health` 404 is recorded under `optionalBackend`; it is not
  a console defect on a static host.
- pre-release excludes `pre-release` and `checkpoint` from the gates-report
  count: neither can pass inside the run that writes that report.
- Release: tag `v32.2`, assets `u3ve-v32.2-full.zip` and
  `u3ve-solver-plus-v32.zip`, checksums in `SHA256SUMS-v32.2-release.txt`.

## v32.3 zero-defect release rules (M1)
- `dist/` is **generated, never tracked**. `.gitignore` owns it; the 280 files
  that stayed in the index were exactly the drift that shipped a `dist/` without
  the CAL modules. `tools/dist-parity.js` fails on a missing named module, a
  dangling referenced asset, or a fresh build that differs.
- `node tools/release-gate.js` is the only path to an archive. It aggregates the
  suite report, crawl targets, dist parity, the complexity ratchet, completeness
  and the tree state, then writes `artifacts/release-proof.json`
  (`{schema, at, commit, distHash, allGreen, checks[], failed[], crawl, token}`,
  token = SHA-256 over every verdict + commit + dist manifest).
- `tools/build-release.py` refuses without a green proof for *this* commit and
  *this* dist (`RELEASE-NO-PROOF` / `RELEASE-RED-GATE`, rc=2, no file written).
  `--dev` names its output `-dev.zip` so an experiment cannot pass for a release.
- Freshness is measured against the newest **tracked source mtime**, not commit
  time: the run writes its own artefacts and the commit storing them lands after
  the report. `artifacts/`, `ui-audit-v9/`, `dist/` are evidence, not inputs —
  they are excluded from `build-manifest.py` and from the checkpoint dirt check,
  because otherwise every run invalidates the tree it just validated.
- `tools/complexity.js` excludes `assets/vendor/**`, `assets/engines/highs/**`
  and `*.min.js`; owned baseline is 765 in `artifacts/complexity-baseline.json`.
  `tools/complexity-ratchet.js` fails on growth or on 15/80 in a touched file.
- `requirements.v32.json` + `tools/completeness-gate.js`: a `done` entry must name
  a test that exists; a `pending` one must say why. Current: 23/40 closed.
- One owner per rule: the suite report is judged by `release-gate`, never by
  `pre-release-check` (reading the previous run's report deadlocked the suite).
## Problem Ontology Engineering Environment (v26.0)
- `problem.html` is the engineer workspace: Atlas explorer, node passport, enterprise problem
  portfolio and engineering lab. It is offline-first and needs no server.
- `assets/problem/` is the engine: `text.js` (deterministic features), `relations.js` (closed
  typed-relation set, including `SAME_AS`), `ontology.js` (canonical + portfolio schemas),
  `basis.js` (11 descriptive axes, B vector, basis map, fingerprint, coverage, boilerplate),
  `alignment.js` (POAE), `portfolio.js` (mutations and rejected/deferred node registry),
  `ensemble.js` (PES, four ranking views L/P/E/R, relations tensor, scenarios), `gates.js`
  (seven engineering gates, G1–G5 readiness, traceability), `export.js` (JSON/Markdown),
  `import.js` (`atlas.portfolio/0.1` adapter), `ai.js` (propose-only contract), `ui.js`
  (presentation).
- Architecture rule: the portfolio is a typed directed multigraph and the single source of
  truth. There are two disposable projections: `Basis.matrix()` is `(instance × 11 axes)` and
  `Ensemble.tensor()` is the sparse COO `(problem, problem, relation type)` view. Never store
  either tensor as the portfolio and never score from a tensor that cannot be traced back to a
  relation or instance record.
- Canonical Atlas nodes are immutable. Enterprise differences live in `instances[]` and
  many-to-many `alignments[]`. `similarity` is a match quality in `[0,1]` and never enters the
  local priority; importance/impact/urgency/frequency/applicability are separate 0–10 axes.
- AI proposes only: every proposal is `status:"proposed"`, `origin:"ai"` and must be confirmed
  by an engineer. Rejected and deferred canonical nodes are stored in `rejectedNodes[]` /
  `deferredNodes[]` with a reason and are not suggested again.
- Each instance carries `fingerprint` (Atlas re-resolution), `basis` (11 axes), optional
  `basisTime` correction and `irrelevant[]` passport blocks. Corrections live on the instance,
  never on the canonical node.
- Ranking exposes L (local), P (systemic pressure), Leverage (outgoing influence), E
  (elimination effect) and R (confidence-adjusted). Pressure and leverage are different
  directions; `systemic` is incoming pressure, `leverage` includes the problem's own pain.
- Alignment is a reified mapping edge (`mappingType`, `facets`, `atlasVersion`, `nodeHash`);
  similarity lives on the edge, not in the instance passport. Default alignment filters
  `kind=problem`; containers and data nodes are opt-in.
- Enterprise `profile` (domain, scale, assets, processes, data sources) is first-class.
  `proposals[]` carries `NEW_NODE_PROPOSAL`; `atlasPins{}` + `checkDrift` fill `revalidation[]`.
  `MR-BLOCKED` is a valid readiness state. `Gates.prototypeEligibility` and
  `Gates.auditArtifact` define the free-prototype boundary as a traced subgraph.
- Gate: `node tools/poee-check.js` (115 checks, synthetic atlas + demo interoperability). It is
  registered as `poee` in `tools/gates.sh`. CLI: `node tools/poee.js search|init|add|relate|neighbors|rank|gates|report`.
- Demo data: `data/atlas/problem-slice.json` (2 274 core nodes, 12 342 links, from the
  prototype's embedded engineering core) and `data/atlas/problem-demo-portfolio.json`
  (10 instances, 7 relations, 1 rejected node, 1 deferred). The original
  `atlas.portfolio/0.1` fixture is `data/atlas/atlas-portfolio-demo.json`; `import.js`
  converts it. The slice is evidence, not the whole Atlas (61 010 nodes) and not enterprise data.
- `python3 tools/build-problem-slice.py source-docs/prototypes/Atlas_korzina_prototip.html data/atlas/problem-slice.json --all --max-degree 24 --compact`
  rebuilds the core slice from the prototype's embedded `atlas-data` block.
- Docs: `TZ_PROBLEM_ENGINEERING.md`, `ADR_018_PROBLEM_PORTFOLIO.md`; source notes
  `source-docs/ГПТКорзина.docx`, `source-docs/Atlas_korzina_arhitektura_v01.docx`,
  `source-docs/Reconnaissance.docx`, `source-docs/ОнтологияГпт.docx`,
  `source-docs/Онтологический базис корзины проблем.docx`.

## POCS / PBS: ontological basis v26
- The basket is a **Problem Basis Space (PBS)**, not a flat selection of Atlas
  nodes. `assets/problem/pocs.js` defines `POCS-0.1`: 12 typed axes
  (`ontic`, `system`, `phenomenon`, `causal`, `dynamic`, `context`, `function`,
  `constraint`, `epistemic`, `mathematical`, `value`, `transform`), 12
  metaphysical categories and six foundations.
- Coordinates are **partial and typed**: a missing axis is `UNKNOWN`, never
  zero; categorical IDs are never ordinal numbers. Numeric vectors are
  disposable projections for a named task.
- `assets/problem/math-structures.js` is a separate Mathematical Structure
  Space (10 coordinates, 21 structure records). It is not a 13th POCS axis.
  Similarity, compatibility and causality are independent results.
- `POCS.position(instance,node)` infers coordinates from the Atlas passport and
  overlays `instance.pocs.coordinates` as the engineer's correction.
  `Portfolio.updatePocs()` stores only corrected axes; saving one coordinate
  must not freeze the inferred ones.
- Quality is a 12-criterion profile (`POCS.quality`), not one truth.
  `POCS.analogies` marks every structural analogy `notCausality:true`.
- `createPortfolio` writes `basis` (`u3ve.problem-basis-space/1.0`,
  `ontology:"POCS-0.1"`). Export carries `pocs.matrix`, `quality`, `gaps`,
  `analogies` and `structures`.
- `problem.html` has the **POCS-базис** tab, passport preview and a per-instance
  POCS editor. Deep links: `?view=basis&demo=1`.
- Tests: `node tools/poee-check.js` (189 checks). TZ: `TZ_POCS.md` (§17 maps
  Aristotle, Kant, Hegel, Whitehead, Ashby, Meadows, Goldratt, Pearl, CATWOE,
  OPM, BFO/DOLCE, OWL/SHACL, PROV-O, TRIZ, OR, category theory and topology).
- Do not collapse POCS to a dense tensor, do not treat out-degree as root cause,
  do not treat model existence as model applicability.

## Dual problem basis: PRB × UFKB × PFSAE (v26.1)
- `assets/problem/prb.js` is the ontological side: 16 fundamental categories,
  `P=<Sa,Sd,Δ,G,N,C,B,T,E>`, 10 DDD constructs and 10 machine-checkable
  distinctions. `UNKNOWN` is a legal component status; it is never zero.
- `assets/problem/ufkb.js` is the formal side: 8 levels L0–L7, 70 Formal
  Theory Passports, 27 formal structural patterns, 21 operators, 28 primitives,
  7 fit criteria, hard incompatibilities and the status ladder
  `POTENTIAL_MATCH … CONTEXT_VALIDATED`.
- `assets/problem/pfsae.js` is the deterministic alignment engine: PRB
  reconstruction → 14-group structural signature → pattern retrieval → seven-fit
  alignment → composition proposal → gaps → B→A feedback. It never calls `eval`
  and never presents a candidate as a constructed model.
- The basket is a hybrid: `PRB` is reality, `POCS` is the enterprise coordinate
  projection, `UFKB` is formal knowledge, `PFSAE` is the alignment mechanism and
  `PBS` is the typed portfolio. Do not collapse these layers into one score.
- Deep-link: `problem.html?view=dual&demo=1`. Engineer acceptance/rejection is
  stored in `instance.pfsae` and exported under `artifact.dualBasis`.
- Gate: `node tools/poee-check.js` (189 checks). TZ: `TZ_DUAL_BASIS.md`.
- FTP v1.0 is the executable side B: 76 atoms, 20 patterns, 12 operators,
  `python3 ftp/run_checks.py`; TZ: `TZ_FTP.md`.

## FTP v1.0: side B as executable registry (v26.1)
- Registry `atlas.ftp/1.0` / basis `PB/2.0` lives in `ftp/` and `data/ftp/`; 76 primary atoms,
  1 derived atom (`forecast_error_metric`), 20 formal passports, 12 operators.
- `ftp/engine.py` is pure: Kleene `ev3`, `align`, `mr`, `compose`; no eval, no LLM, no I/O.
- A missing atom is `UNKNOWN`, never `FALSE`; a veto fires only on `TRUE`.
- `problem.html?view=ftp&demo=1` renders the registry, passport, addressed questions and
  conditional vetoes; `artifact.ftp` carries the snapshot.
- Demo certificate: 40 questions, 0 strict vetoes, 6 conditional, MR-2 0/9, EP-010 rejected.
- Gate: `python3 ftp/run_checks.py` (I1–I11 + certificate + unittest); `bash tools/gates.sh --fast`.
- TZ: `TZ_FTP.md`. The source table has 77 atom lines while the contract says 76; the one
  derived output is recorded in `derived_atoms` instead of being silently dropped.

## IRMI P0.1 (typed model core, additive)
- `assets/irmi/` is the typed core: `contracts.js` (ModelSpec, Port, Adapter, Problem,
  BuildPlan, RunRecord), `units.js`, `registry.js`, `linker.js`, `runner.js`, `lens.js`,
  `guarantees.js`, `pes.js`.
- `irmi.html` is a read-only demo linked from `problem.html`; it renders `data/irmi/demo.json`
  and never recomputes verdicts. `tools/build-irmi-demo.js` regenerates the four demo records.
- Invariants: no second Atlas graph, compatibility computed per BuildPlan, no stored
  `integration_level`, no zero substitution, mixed uncertainty is not merged, conflicts are
  retained, and U3VE remains the heavy executor.
- Gate: `node tests/test_irmi.js` (23 checks, including the 16 required mutants and four
  scenarios). `bash tools/gates.sh --fast` registers it as `[PASS] irmi`.
- Reports: `IRMI_MIGRATION_MAP.md`, `IRMI_DATA_CONTRACTS.md`, `IRMI_ARCHITECTURE.md`,
  `IRMI_TEST_REPORT.md`, `IRMI_REGRESSION_REPORT.md`, `IRMI_UNRESOLVED_REPORT.md`,
  `IRMI_CHANGELOG.md`.


## IRMI P0.2 — Reality Basis and formal alignment (current)
- `assets/irmi/reality.js` is the typed record layer: 8 dimensions + 2 transversals,
  per-element provenance/status, T1–T12/D4–D10/REF validator, 38-feature signature,
  Klir level, DDD R1–R11, gap questions and batch Atlas audit. Unknown is never zero.
- `assets/irmi/formal.js` reads `data/irmi/formal-registry.json` (27 patterns, 70 theories,
  38 features); computes six fit components and H1–H6; promotes status only through
  `confirmations`; emits composition, prioritized questions and a TZ fragment.
- `assets/mathesis/causal.js` now keeps unknown polarity at `0` and leaves negated
  sentences unsigned unless a warrant exists. This is a deliberate conservative fix.
- `irmi.html` renders `data/irmi/reality-demo.json`; it is read-only.
- Gate: `node tests/test_irmi_reality.js` (16 checks). `bash tools/gates.sh --fast`
  registers it as `irmi-reality`.
- TZ: `IRMI_P0.2_TZ.md`; unresolved: `IRMI_UNRESOLVED_REPORT.md`.

## IRMI P0.3 — typed ports and category layer (current)
- `assets/problem/ports.js` applies the Nexus port discipline to problem/model
  interfaces: `direction`, `domain`, `kind`, `role`, `unit`, `scope`,
  `cardinality`, `provenance`. Only `OUT -> IN`, same domain, compatible unit;
  buses never connect to buses; cycles need `feedback:true`; every refusal stays
  in `unresolved`.
- `assets/problem/category.js` builds the free category `C_P` over confirmed
  structural portfolio links, the formal category `D_F`, a checked functor
  `F: C_P -> D_F`, natural transformations, candidate pushouts/pullbacks and a
  monoid check on interfaces. `PARTIAL_FUNCTOR` and `CANDIDATE` are visible
  states, never promoted to proof.
- `problem.html` has tabs `Порты` and `Категории`; `irmi.html` has a read-only
  `#irmi-composition` section. The graph is the source of truth; the tensor is
  a sparse projection, not the basket.
- Gate: `node tests/test_ports_category.js` (13 checks), registered as
  `poee-ports` in `tools/gates.sh`. TZ: `IRMI_P0.3_TZ.md`; ADR:
  `ADR_019_CATEGORY_PORTS.md`.
- Port codes: `PORT-DIRECTION`, `PORT-DOMAIN`, `PORT-KIND`, `PORT-UNIT`,
  `PORT-SCOPE`, `PORT-BUS`, `PORT-CARDINALITY`, `PORT-CYCLE`, `PORT-ADAPTER`,
  `PORT-MAPPING`. Category codes: `CAT-MORPHISM`, `CAT-COMPOSE`,
  `CAT-FUNCTOR`, `CAT-NAT`, `CAT-PUSHOUT`.
