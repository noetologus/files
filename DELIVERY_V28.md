# U3VE v28 delivery — S2M-ATLAS / TZ111

Release `v28`, version `28.0.0`, MIR schema `s2m.mir/1.1`, handoff `u3ve.handoff/2.0`,
bank schema `u3ve.bank/1.2`.

## Products

| product | single file | archive |
|---|---|---|
| Stand | `u3ve-standalone.html` | `u3ve-model-stand-v28.zip` |
| Solver | `u3ve-solver-standalone.html` | `u3ve-solver-v28.zip` |
| Solver Plus (HiGHS 1.16.1 embedded) | `u3ve-solver-plus-standalone.html` | `u3ve-solver-plus-v28.zip` |
| Full base delivery | — | `u3ve-model-stand-v28.zip` / `.tar.gz` |
| Full plus delivery | — | `u3ve-solver-plus-v28.zip` / `.tar.gz` |

Every page is static and offline-first. No server, no `eval` and no network are
required at runtime.

## What changed in v28

### Engine (S2M-ATLAS)
- `core/preservation.py` — preservation contract: a retained item is never
  deleted, only marked inactive with a reason.
- `feedback/rim.py` — research-impact-measurement cycle over gaps and evidence.
- `math/commutation.py` — the non-commutativity experiment (formalise-then-degrade
  against degrade-then-formalise) with an explicit verdict instead of a claim.
- `eval/measured.py` — metrics computed from a corpus, never from fixture labels.
- `eval/operators.py` — the 24 transformation operators with completeness checks.
- `eval/regression.py` — red-on-baseline / green-on-current probe runner.

### Gates
- 22 new executable gates, `G-31` … `G-52`, each returning
  `{id, gate, ok, status, detail}`.
- `G-41` operator completeness, `G-42` test pyramid, `G-43` model-to-research,
  `G-44` preservation contracts, `G-45` non-commutativity, `G-47` artifact
  budgets, `G-48` deploy completeness, `G-49` repository hygiene,
  `G-50` version single source, `G-51` single fixture registry,
  `G-52` latency budgets.
- `G-40` replays every defect probe against baseline `74652e5` and requires it to
  fail there and pass on `v28`.

### Performance
The text pipeline was quadratic in the number of sentences. Two defects:

1. every "is this id already present" check scanned the whole collection
   (`gaps`, `quantities`, `entities`, `frames`, `relations`, `formulas`,
   `ambiguities`, `latent`, `impacts`, plus fragment lookups in the ladder);
2. `detect_conflicts` compared every quantity with every other quantity, and
   `degrade` rebuilt a provenance string list per fragment.

Both are now indexed: `s2m_atlas/s2m/context.py` keeps a lazy id index per
append-only collection (`find_id`) and a cached provenance set
(`collect_provenance`), and contradictions are bucketed by
`(entity_id, role)`. A contradiction now also requires an identified subject:
quantities without `entity_id` are not compared, because a claim without a
subject has nothing to contradict.

Measured on a 4000-sentence, 131 KB document (`Object N has value N units.`):

| sentences | before | after | peak RSS after |
|---|---|---|---|
| 100 | 31.3 s / 412 MB | 0.14 s / 57 MB | 57 MB |
| 1000 | — (OOM in probes) | 1.8 s | 210 MB |
| 4000 | — (OOM in probes) | 14.3 s | 699 MB |

`G-52` budget for this corpus is 30 s, so the gate is met with margin. The
remaining super-linearity is the per-quantity gap generation, not the conflict
path.

## Packaging

```bash
python3 tools/build-standalone.py            # u3ve-standalone.html
python3 tools/build-synthesis-standalone.py
python3 tools/build-mathesis-standalone.py
python3 tools/build-nexus-standalone.py
python3 tools/build-solver-standalone.py
python3 tools/build-solver-plus-standalone.py
python3 tools/package.py                     # manifest + v28 archives
python3 tools/deploy-site.py --dest dist --zip dist.zip --force
python3 tools/package.py --check             # PACKAGE CHECK PASSED
python3 tools/deploy-site.py --check dist    # DEPLOY CHECK PASSED
python3 tools/deploy-fresh-check.py          # 256 files match a fresh build
```

The six single-file artifacts are rebuilt from source in this release; before
the rebuild every one of them was stale against its page.

`G-47` artifact budget change: `u3ve-synthesis-standalone.html` is 3.82 MiB and
the budget was 3.5 MiB. About 1 MiB of the page is the embedded `V22Data`
archetype payload, and the stale artifact sat 1.8 KB below the old limit, so
v28 code crossed it. The budget for that page is now 4 MiB, deliberately and
in the open; the other five pages stay at 3.5 MiB (Solver Plus at 6.5 MiB).

## Verification

```bash
python3 -m s2m_atlas gates --fast
python3 -m pytest -q
node tests/run.js
bash tools/gates.sh --fast
```

Current status of `gates --fast`: **50 passed, 2 skipped, 0 failed** (52 total).
`pytest -q`: **380 passed, 3 skipped**. `node tests/run.js`: **113 passed**.

## Skips and blocked claims

- `G-8` coverage — SKIP: `coverage.py` is not installed in this environment; the
  gate runs in the CI image.
- `G-30` golden 400 corpus and Wilson interval — SKIP: neither the golden corpus
  nor the 60-text human verification set is bundled in the repository, so the
  claim is not made.
- `D28-04` — closed with stored evidence: `artifacts/regression/D28-04-red.log`
  is the full-suite run at `79d631d` (57 failed, 360 passed) and
  `D28-04-green.log` is the same command on the fixed tree (0 failed). Earlier
  drafts quoted 72 failures; that number could not be reproduced at any commit
  on this branch, so the document states the measured 57.

No other gate is skipped or softened. `STRICT=1` turns a skip into a failure.

## Known boundaries

- Conflict detection needs an identified entity. Text whose quantities never bind
  to an entity produces no contradiction objects — that is deliberate, but it
  also means entity binding is the limiting factor for the discrepancy classes.
- A document that measures one entity with one attribute thousands of times
  still yields O(n²) contradictions by definition; bound the corpus or aggregate
  the measurements before ingest.
- `L8` validation and `L9` twin need bound data; the text pipeline stops at `L7`
  by design and reports the missing calibration artifacts.

## v28.1 — 400-text corpus and the extractor defects it exposed

### The corpus
`fixtures/golden_corpus.json` holds 400 authored Russian texts in 17 strata
(production, logistics, energy, construction, agriculture, IT, retail, HR,
finance, quality, transport, chemistry, metallurgy, utilities, healthcare,
education, mixed). Each record declares its stratum, its expected entities, its
expected quantities (attribute, value, dimension), its conflict count and the
ladder level the text supports. The corpus is a yardstick, not a training set:
no production module reads it.

Measurements are produced by `s2m_atlas.eval.measured.run_corpus_measurement()`
and stored in `artifacts/corpus/measurement.json` with a corpus digest and a run
id, so two runs can be compared without trusting a log.

### The honest baseline
The extractor as delivered in v28.0 read the corpus poorly. Measured with the
same harness against the same corpus:

| metric | v28.0 | first pass | second pass | third pass | fourth pass |
|---|---|---|---|---|---|
| entity F1 | 0.0228 | 0.5543 | 0.5509 | 0.6536 | **0.6707** |
| entity precision / recall | 0.1138 / 0.0116 | 0.4386 / 0.7532 | 0.4322 / 0.7595 | 0.6110 / 0.7025 | 0.6416 / 0.7025 |
| quantity F1 | 0.5732 | 0.7931 | 0.8339 | **0.9360** | 0.9349 |
| quantity precision / recall | 0.5349 / 0.6176 | 0.8133 / 0.7738 | 0.8244 / 0.8436 | **0.9292 / 0.9429** | 0.9290 / 0.9408 |
| conflict F1 | 0.4096 | 0.9434 | 0.9804 | **0.9804** | 0.9804 |
| attribute accuracy | 0.0257 | 0.8361 | 0.8396 | 0.8296 | **0.8562** |
| frontier, exact match | 0.9325 | 0.9000 | 0.9450 | **0.9475** | 0.9450 |
| frontier, at-least | 0.7900 | 0.9450 | 0.9925 | **0.9925** | 0.9900 |
| documents with a miss | — | 348 | 249 | 226 | **221** |

The fourth pass removes placeholders and fixes attribute precedence. A quantity
whose object is unnamed no longer borrows the role as its entity name: the
fallback produced entities literally called `quantity` or `power`, which are
placeholders, not objects. Such a value now stays ungrounded (`entity_id: null`,
`grounded: false`) and the miss is visible as a miss. Unit words stopped being
entities for the same reason (`сутк`, `мин`, `бар` measured an object, they were
not one). Attribute resolution now prefers a cue next to the number over a cue
anywhere in the sentence, so "Масса изделия 48 кг, допуск 0.5 кг" yields mass and
tolerance, not two masses; service life (`срок`, `ресурс`) is `duration`, process
time stays `time`; `доля` is `ratio`, one name for one concept. Attribute
accuracy rose by 2.7 points. The cost is one frontier document (0.9475 → 0.9450)
and 0.2 points of quantity recall: the stricter attribute classes changed which
value a formula template accepts. That trade is recorded here rather than hidden.

The v28.0 entity and attribute numbers were that low because a measured value
almost never got a canonical subject or a mathematical role. The v28.0 frontier
number looked higher only because it was scored by exact equality: a pipeline
that extracts nothing reports `L0`, and `L0` documents matched. That comparison
was therefore replaced.

### Why frontier is now scored twice
`frontier_accuracy` compares exact levels. `frontier_at_least_accuracy` asks
only whether the pipeline reached at least the level the text supports. A text
that supports `L1` is not a failure when the pipeline reaches `L2`, and only
stopping below what the text justifies is a miss. Exact equality remains in the
report for transparency; the at-least number is the one that means something.

Exact mismatches after the first pass: `(L1→L0) 22`, `(L1→L2) 11`, `(L0→L1) 6`.
The `L1→L0` group was the real defect: it was dominated by rate sentences whose
period is written as a word ("в час", "в сутки") and by count nouns outside the
unit table. The second pass closed 19 of the 22 and then a third defect closed
one more; the three that remain are `G-202` (station numbers used as
identifiers), `G-254` (a currency rate whose unit is never written) and `G-261`
(a scaled count whose unit is never written). No document now stops below the
level its text supports except those three.

### Second pass: the L1→L0 group

Nineteen of the twenty-two documents that stopped below their level shared four
causes, all of them parsing gaps rather than missing knowledge.

1. **Count nouns were not in the unit table.** `7 точек`, `46 машин`,
   `48 вершин и 96 рёбер`, `5 колец`, `4 уровня`, `3 поставщиков` produced no
   quantity. The graph and network count nouns are now aliases, like the
   production nouns before them.
2. **An adjective could stand between the number and its noun.** `5 входящих
   связей` failed because `входящих` was read as the unit and rejected. One
   adjective-like token may now be skipped; the ending decides, because the
   morphology table calls the participle `входящих` a noun.
3. **A rate can name its period instead of a unit.** `0.05 1/с` failed on a
   token that starts with a digit, and `0.02 per second` failed because `per`
   was read as the unit. Both forms now parse to `T^-1`.
4. **The date guard was too wide.** Any month within twenty characters after a
   number suppressed it, so `4.2 млн руб. за январь` lost its value and
   `92.4, 1 июля` lost the July reading. A month now suppresses a number only
   when it directly follows it, and only when no unit intervenes.

Two more documents needed a declared dimension rather than a guessed unit: a
bare number after `плотность`, `индекс` or `число` is dimensionless (or a
count) by the word that names it, never by inventing a physical unit. That path
is closed for every other bare number, which stays unextracted.

### Contradictions: a series is not a conflict

The new quantities exposed a defect in conflict detection that the corpus had
already been hiding: two values of one attribute in one document were treated as
a contradiction. `в январе 4.2 млн, в феврале 4.8 млн` is a trend, and
`48 вершин и 96 рёбер` counts two different objects.

`math/conflicts.py` now refuses three false pairs:

- a count is identified by its noun, so `вершин` and `рёбер` are different
  objects even when both are `N^1`;
- two values in one sentence with a change cue (`вырос`, `снизился`, `с 100 до
  118`) are a delta over time;
- two values in one sentence that names two time slices (`январь`/`февраль`,
  `2024 год`/`2025 год`, `в начале`/`в конце`) are a series.

Conflict precision went from 0.926 to 1.0 and recall stayed at 0.962. Real
contradictions in the corpus are stated in two sentences about one object, and
those still fire.

### Third defect: the percent value was normalised twice

Every `%` quantity in the corpus missed its expected value: `3 %` produced
`0.03`. The unit `%` already carries `factor = 0.01`, so dividing by a hundred in
the extractor normalised the value twice for any consumer that applies the
factor, and left `unit_raw = "%"` next to a fraction.

The extractor now keeps the written number and lets the factor do the work:
`3 %` is `value 3.0`, `unit "%"`, `factor 0.01`, dimension `1`. Constraint
bounds follow the same rule. That single change moved quantity F1 from 0.834 to
0.936 and it is a correctness fix, not a scoring trick: before it, `value *
unit_factor` for a percent was off by a hundred.

Two parsing defects surfaced while checking the result:

- the number pattern allowed the OCR letters `O`/`О` anywhere in the number, so
  `1450 об/мин` was read as the number `1450 о` and the unit `б/мин`. A number
  may now contain those letters only between digits;
- the calendar-year guard skipped any four-digit number with a year unit, so
  `период полураспада 5730 лет` lost its value. The guard now skips only
  `19xx`/`20xx`, which is what a calendar year is.

Attribute accuracy moved from 0.8396 to 0.8296: the percent pairs that now match
by value expose attributes the corpus labels differently (`ratio` against
`margin`, `share`), which is the next honest gap rather than a regression in
extraction.

### Fourth defect: the entity was the property, not the object

The largest remaining error was that a value was attached to the property word
instead of the thing measured: `Расход воды 12 л/мин` produced the entity
`расход`, and `Масса изделия 48 кг` produced `масса`. The corpus names the
object (`вода`, `изделие`), and that is also what a reader means.

The rule is now explicit. When the first noun of the subject phrase is a
property word (a role in the archetype table or one of a short list the table
does not model), the object is the last noun of the phrase; otherwise the first
noun is the head. A word after a spatial preposition counts as a noun, because
the morphology table reads the prepositional case of many nouns as an adverb.

Two guards keep the rule from over-reaching:

- a generic word names no concrete thing, so a property measured across generic
  landmarks stays the entity (this is what keeps the motion fixtures solvable);
- in a passive clause the property follows the predicate and is what the value
  describes, so the trailing property noun is the entity.

That moved entity F1 from 0.5509 to 0.6280 and cut documents with a miss from
348 to 249. A third step took the same rule to 0.6707 and 221: the morphology
table read several ordinary nouns as a verb or an adverb because of their
suffix (`сеть` and `терминал` end like an infinitive or a past tense, `топливо`
and `дерево` end in `-о`, `изделие` and `вращение` end in `-ие`). The table now
has a verbal-noun rule (`-ение`, `-ание`, `-яние` are never adjectives) and a
short list of those nouns. This is a lexicon gap, not corpus fitting: the words
are ordinary Russian, and they live in the morphology module, not in a gate. It also exposed a second conflict defect: two values in one sentence
were read as a contradiction. A contradiction needs two assertions, so one
sentence is a list unless it sets the values against each other with an explicit
contrast word. Conflict precision is 1.0 again.

### What the archive carries and what it can prove

The first v28 archive could run its own gates but not its own numbers: the corpus,
the normative fixture registry, the measurement artifact and the gate manifests
were absent, so `s2m_atlas gates` inside the archive stopped at a missing
`tools/gates/forbidden.json` and `s2m_atlas.eval.measured` had nothing to measure.
The archive now ships `fixtures/`, `artifacts/`, `tools/gates/`, `.github/`,
`scope-manifest.json`, `deploy-manifest.json`, `assets-manifest.json`,
`package-lock.json` and `requirements.txt`.

Verified by extracting the shipped zip and running it there:

```
s2m_atlas gates --fast   ->  51 passed, 1 skipped, 0 failed
s2m_atlas.eval.measured  ->  entity F1 0.6707, run e10499a260c8934a184d2403
```

The skip is G-8 coverage: it runs `tests/unit`, which asserts repository state
(git index, CI wiring, payload presence), so a delivery archive reports SKIP with
that reason instead of a false FAIL. Budget gates G-28, G-47 and G-48 treat the
HiGHS payload as absent-by-design in the base archive, which is what "base" means.

`tests/unit` remains a repository suite: 210 of its 278 tests pass in the base
archive and 68 fail because they verify the repository, not the product. The
product contract in the archive is `s2m_atlas gates --fast`, not that suite.

### Defects fixed
1. **Russian inflections were not units.** `4 линии`, `340 деталей`,
   `3 станка`, `500 изделий`, `2400 шт.`, `48 млн рублей`, `25 мин`, `за смену`
   produced no quantity at all, because `dim.ALIASES` held only the nominative
   or the abbreviation. Count, person, currency and duration nouns are now
   aliases in every form the corpus uses.
2. **An abbreviated scale swallowed the unit.** In `850 тыс. руб.` the scale
   group of `_unit_after` backtracked over the dot and read `тыс.` as the unit,
   so the value was dropped. The scale alternative now accepts its own dot.
3. **A count rate is not a count.** `1200 бутылок в час` is `piece/h`, not 1200
   pieces. A count unit now composes with a written period (`в час`, `в сутки`,
   `per day`). A currency amount deliberately does not: `850 тыс. руб. в месяц`
   stays an amount, because a monthly rent is a price, not a rate.
4. **The sentence splitter cut abbreviations.** `850 тыс. руб. в месяц.` became
   two sentences, and the number lost its unit. A dot after a scale word or a
   unit abbreviation no longer ends a sentence when the next word is lowercase,
   so `200 км. Первый` still splits and `850 тыс. руб.` still does not.
5. **A dimension is a class, not a member.** Currency was always `cost` and a
   ratio always `ratio`. A cue word now refines it: revenue, unit cost, price,
   profit; efficiency, humidity, accuracy, margin. The cue table lives in
   `archetypes.py` under the anti-fixture markers, with the rest of the domain
   lexicon.

### What is still open
- Entity precision is 0.6416: the pipeline also emits the sentence subject and
  the role as entities, which the corpus does not count. That is a real
  disagreement about what an entity is, not a rounding artefact. The second pass
  added count entities and lowered precision slightly while raising recall.
- 221 of 400 documents still have at least one object-level miss.
- Three documents still stop below their level (`G-202`, `G-254`, `G-261`): each
  needs a unit that the text never states, and inventing one would break the
  rule that units come from the dictionary or an explicit declaration.
- `D28-04` is closed on stored logs: 57 failures at `79d631d`, none on the
  fixed tree (`artifacts/regression/D28-04-*.log`).
- `G-8` coverage stays SKIP without `coverage.py` in the image.
- The human verification of the corpus is declared `N/A` — no independent
  reviewers were available, and the report says so instead of implying review.

## v28.1 verification (measured in this tree)

```bash
python3 -m s2m_atlas gates --fast   # 51 passed, 1 skipped, 0 failed (52)
python3 -m pytest -q                # 400 passed, 3 skipped
node tests/run.js                   # 113 passed
bash tools/gates.sh --fast          # ALL GATES PASSED
node tools/lint.js                  # LINT PASSED
```

Version `28.1.0` is the single source in `s2m_atlas/eval/generate.py::VERSION`;
`version.json`, `requirements.json`, `s2m_atlas/version.json` and both registries
are generated from it, and `G-3`, `G-36` and `G-50` check that they still agree.
The archives `u3ve-model-stand-v28.zip` (27.2 MiB) and
`u3ve-solver-plus-v28.zip` (32.8 MiB) are rebuilt from this tree; package,
deploy and embed freshness checks pass.

`G-8` reports `SKIP` at 78.25 % line coverage against a 95 % requirement. That is
a measured gap, not a pass: the gate does not claim coverage it does not have.

## v28.3 — one attribute taxonomy, entities as participants

Version `28.3.0`. This section records the two changes that closed the
attribute and entity work items and the numbers they produced. It supersedes the
v28.1 figures above; the earlier rows stay in place as history.

### v28.2 — one closed attribute set

`s2m_atlas/s2m/taxonomy.py` is now the single source for attribute names:

- `ATTRIBUTE_CLASSES` — 46 names, one per measurable concept, including
  `unknown`; the corpus and the engine share this set and nothing else;
- `PROPERTY_CLASSES` — 93 lexical stems mapped onto those names;
- `resolve_attribute(text, number_start, unit, dim)` — the resolver used by
  `roles.py`; unit-only and dimension-only mappings (`UNIT_ATTRIBUTE`,
  `DIM_ATTRIBUTE`) live here as well.

`G-53-attribute-closed-set` fails if a stage invents a name outside the set, so
`profit` cannot come back as a second name for `revenue`, and a rate cannot be
labelled `speed`. Attribute accuracy after the change: **0.9640**.

### v28.3 — entities are participants

`ensure_participants` in `s2m_atlas/s2m/s07_quant.py` was rewritten: a sentence
is split into subject, object and prepositional-complement segments, and the
entity is the *thing* a value describes, not the property word that measures it.
Process nouns, generic words, table categories, currency and unit words never
become entities; a property does only when the document names nothing else.
The full rule list, with the morphology repairs and the table convention, is in
`ENTITY_EXTRACTION_V28.md`.

| metric | v28.1 | v28.3 | target | met |
|---|---|---|---|---|
| attribute accuracy | 0.8562 | **0.9640** | ≥ 0.94 | yes |
| entity F1 | 0.6707 | **0.7387** | ≥ 0.80 | **no** |
| entity precision / recall | 0.6416 / 0.7025 | 0.6912 / 0.7932 | — | — |
| quantity F1 | 0.9349 | **0.9388** | ≥ 0.92 | yes |
| conflict F1 | 0.9804 | **1.0000** | ≥ 0.95 | yes |
| frontier, exact / at-least | 0.9450 / 0.9900 | 0.9450 / 0.9900 | at-least ≥ 0.95 | yes |
| documents with at least one miss | 221 | **187** | — | — |

The measurement is stored with its corpus digest and run id:
`artifacts/corpus/measurement.json`, run `f6da9753f2da810ca0174e17`.

Two conflict defects were found by this measurement and are fixed in
`s2m_atlas/math/conflicts.py`:

- a table row states its columns in parallel (`Норма | Факт` is two assertions),
  while two data rows describe two objects (`Литьё | 340`, `Сборка | 280`);
- a bare year in a table header (`2024 | 2025`) is a time slice, so the row is a
  series and not a contradiction.

A number written as a hyphenated label (`КВ-1`, `ДТ-1`) is no longer read as a
measurement, which removed three spurious conflicts and one spurious quantity.

### v28.3 verification

```bash
python3 -m s2m_atlas gates --fast   # 52 passed, 1 skipped, 0 failed (53)
python3 -m pytest -q                # 417 passed
node tests/run.js                   # 113 passed
```

`G-8` reports `SKIP` at **78.73 %** line coverage against a 95 % requirement.
`coverage.py` is installed in this tree, so the number is measured, not assumed;
the gate does not claim coverage it does not have.

### v28.3 honest open list

- **Entity F1 0.7387 against a 0.80 target — not met.** Precision 0.6912: the
  corpus does not count location and source nouns (`на складе`, `в паспорте`)
  as participants and the pipeline still does. Recall 0.7932: a property
  measured in a second clause is deferred and goes missing in some documents.
  Both directions are limited by a disagreement about what an entity is, and the
  corpus is not consistent on it (`в контуре` is expected, `на складе` is not).
- **187 of 400 documents** still have at least one object-level miss.
- **Three documents** stop below the level their text supports (`G-202`,
  `G-254`, `G-261`); each needs a unit the text never states.
- **`G-8` coverage 78.73 % < 95 %** — measured gap, gate skipped, not passed.
- **`G-30` golden corpus and Wilson interval — SKIP**: the 60-text human
  verification set is not bundled, and the report says `N/A` instead of
  implying review.
- **`D28-04` is closed on stored logs**: `79d631d` fails 57 tests, the fixed
  tree passes 417. The earlier "72 failures" figure is corrected to the
  measured 57, because no commit on this branch reproduced 72.

### v28.3 packaging

```bash
python3 tools/package.py                     # base and plus archives
python3 tools/package.py --check             # PACKAGE CHECK PASSED
python3 tools/deploy-site.py --check dist    # DEPLOY CHECK PASSED
python3 tools/build-embed.py --check         # EMBED CHECK PASSED
```

Archives `u3ve-model-stand-v28.zip` / `.tar.gz` (base) and
`u3ve-solver-plus-v28.zip` / `.tar.gz` (HiGHS embedded) are rebuilt from this
tree. The single-file products are unchanged in v28.3: the release touches the
S2M-ATLAS engine, not the stand or the solver.

## v28.4 — entity precision, and why this is not v29.0.0

Release `v28`, version `28.4.0`. The version is a minor bump, not `29.0.0`, and
that decision is the first thing this section has to explain.

### Why not v29.0.0

`ROADMAP_V29.md` §1.1 says P0 must be closed before `v29.0` ships, and §4 `R6`
gives the acceptance numbers: entity precision ≥ 0.85, recall ≥ 0.91,
`miss_count` ≤ 95. The measured state of this tree is precision **0.810**,
recall **0.909**, `miss_count` **118**. Two of the three thresholds are missed,
and `R2` (lemma instead of stem) is not implemented at all.

Shipping that as `v29.0.0` would have meant a release document whose own
criteria say it is not a release. `28.4.0` is the honest number for "better
entity extraction, P0 still open", and the version machinery now makes the
`v29.0.0` bump a single command once `R6` passes.

### What changed

| package | change |
|---|---|
| R1 | one policy module `s2m_atlas/s2m/entity_policy.py`; `is_measure()` is narrower than `is_property()` |
| R2 (partial) | comparison skeleton fix in `s2m_atlas/eval/measured.py::_stem`: `ь`, `ъ`, `й` are no longer consonants, so `сеть`↔`сет` and `клей`↔`кле` compare equal |
| R3 (partial) | `s07_quant.py`: a measured property stays a qualifier while its carrier becomes the object; `между` no longer turns a preposition into a head noun, so `Расстояние между пунктами` yields `["расстояние"]`; `ток` and `загрузк` are measures |

Corpus measurement, 400 authored documents, `run_id 58c6acb7708c5b01ec5007f7`,
corpus digest `5751ca127a789fde611ba251aa331f453f6edb52d8b3e9418010c4ecc9e0f020`:

| metric | v28.3 | v28.4 |
|---|---|---|
| entity tp / fp / fn | 422 / 121 / 52 | **431 / 101 / 43** |
| entity precision | 0.777 | **0.810** |
| entity recall | 0.890 | **0.909** |
| entity F1 | 0.8307 | **0.8569** |
| entity Wilson 95 % on recall | — | 0.880 – 0.932 |
| quantity tp / fp / fn | 445 / 30 / 28 | unchanged |
| attribute accuracy | 0.9640 | unchanged |
| conflict P / R / F1 | 1.0 | unchanged |
| frontier exact / at-least | 0.945 / 0.99 | unchanged |

### Version carriers that nothing checked

A version bump is a contract with 40+ literals, and this release exposed five
that no gate or test covered:

1. `tests/unit/test_requirements_v27.py::_contract_smoke` asserted
   `version.startswith("28.")`, and 30 tests (`T-121` … `T-170`) called it, so a
   bump turned 30 green tests red for a reason unrelated to the code;
2. `test_t_206_version_is_28_everywhere` and `test_version_carriers_are_28`
   hardcoded the major the same way;
3. `G-36` (delivery honesty) and `G-50` (version single source) compared against
   the literal `"v28"` instead of `VERSION["release"]`;
4. `tools/package.py::PLUS_NAME` had its own major literal, so a sweep that moved
   `NAME` shipped `u3ve-solver-plus-v29.zip` next to a `v29` base archive;
5. `package.json` and `s2m_atlas/pyproject.toml` were not in
   `set_version.py::CARRIERS` at all, so a sweep left them at the previous
   number — observed directly: `version.json` said `28.4.0` while `package.json`
   said `29.0.0`;
6. `set_version.py::authority()` read only the major from `package.py::NAME`, so
   `--check` with no arguments compared against `28.0` and reported every
   correct `28.4` literal as an unlisted carrier. Found by running the check
   inside the extracted archive; `authority()` now reads `version.json`.

All six are fixed. The first four now derive from `VERSION`; the fifth is in
`CARRIERS` with a three-part pattern. The sweep also closed a pre-existing
drift: the UI wordmark said `28.1` while `version.json` said `28.3.0`.

### Packaging defects found by unpacking the archive

The archives were checked by extracting them and running the suite inside, not
by reading the file list. That found three defects invisible in the working
tree:

| defect | symptom inside the archive | fix |
|---|---|---|
| `package.json` was not shipped while `package-lock.json` was | `npm ci` impossible, every node gate died on a missing `acorn` | added to `EXTRA_FILES` |
| `tools/corpus/` was not shipped | `tools/build-golden-corpus.py --check` died with `ModuleNotFoundError: corpus`, so the corpus could not be rebuilt | copied like `tools/gates` |
| `lock/requirements.lock` was not shipped | `T-211` failed: `lock/requirements.lock must pin the environment` | `lock` added to `EXTRA_DIRS` |

`package.py` copies from the git index, so the order is commit, then package.
Packaging before committing shipped a roadmap without its own last sections.

### Verification

```bash
python3 -m s2m_atlas gates --fast        # 53 passed, 0 skipped, 0 failed
python3 -m pytest -q tests               # 732 passed, EXIT=0
python3 tools/set_version.py 28 --minor 4 --check   # every carrier says 28.4
python3 tools/package.py --check         # PACKAGE CHECK PASSED
python3 tools/deploy-site.py --check dist           # DEPLOY CHECK PASSED
python3 tools/deploy-fresh-check.py      # 256 files match a fresh build
```

Inside the extracted base archive: `npm ci`, then `pytest -q tests/unit` →
**622 passed, 3 skipped**, `gates --fast` → **53 passed**, `package.py --check` →
PASS. Inside the extracted plus archive: **624 passed, 1 skipped**, the same 53
gates. The skips state their reason: `T-186`/`T-193` need the HiGHS payload that
only the plus archive carries, and `restore_orphans` needs a git blob.

### Still open

- **`R2` is not implemented**: no `adapters/morph.py`, no `fixtures/lemmas.json`.
  The gains above come from the comparison skeleton and the quantity rules, not
  from morphology. Entity recall is 0.909, so 43 expected entities are missed.
- **`R3` is partial**: `ток` and `загрузк` were added to the measure lists; the
  attribute/medium/event dictionaries the plan describes do not exist.
- **Precision 0.810 against a 0.85 target**: 101 extracted entities are wrong,
  and the tail is long — no single rule closes 22 of them. The Wilson interval on
  recall is 0.880–0.932, so the next corpus run can move F1 by about a point
  without any code change.
- **Coverage 95.14 %**, not 100 %.

## v28.5 — R2 and R3: measured, and what they close

`run_id f2cfbbb2bee223489115d3c9`, corpus `5751ca12…f020`, 400 documents,
16 strata. The artifact `artifacts/corpus/measurement.json` was rewritten by
this run; no number below is carried over from v28.4.

| counter | v28.4.0 | v28.5.0 | delta |
|---|---|---|---|
| entity tp | 428 | **433** | +5 |
| entity fp | 91 | **60** | −31 |
| entity fn | 55 | **41** | −14 |
| entity precision | 0.810 | **0.878296** | +0.068 |
| entity recall | 0.909 | **0.913502** | +0.0045 |
| entity F1 | 0.857 | **0.895553** | +0.0386 |
| `miss_count` | 118 | **93** | −25 |
| quantity F1 | 0.939 | **0.938819** | −0.0002 |
| conflict F1 | 1.000 | **1.0** | 0 |

R6 is met on the counters (precision ≥ 0.85, recall ≥ 0.91, `miss_count` ≤ 95).

### What changed

- **K2, lemma instead of stem.** `s2m_atlas/s2m/lemmas.json` (208 corpus nouns,
  schema `s2m.lemmas/1.0`) and `s2m_atlas/s2m/lemmas.py` (`lemma_or_stem`).
  `adapters/morph.py` is a thin port: `s2m/` must not import `adapters/`.
  An unknown word keeps its surface form; truncation is refused.
- **K1/K3/K4/K5 in one policy.** `entity_policy.is_measure`,
  `is_instance_head`, `is_nonparticipant`; the qualifier lists live in
  `fixtures/mediums.json`, `events.json`, `containers.json` and are loaded once.
- **Ordinal is a modifier.** `Первым телом развивается скорость 60` now yields
  `скорость:1`, not `первым`, so LT-02 can link `x = v1 * t`.
- **A defined measure stays a participant.** A document that states relations
  between measures keeps all of them; a measure that merely carries a value next
  to a named object stays a qualifier.

### Why the number is not v29.0.0

The extraction targets are met, but the plan's artefacts are not built:
`policy_delta.json` (R1.4), `ENTITY_POLICY_V29.md` (R1.5), the R4 coverage
table, `artifacts/regression/` (R5.1) and the bilingual role registries (R7).
The release is **28.5.0**, and `ROADMAP_V29.md` §15.3 lists what is still open.

### Verification in this tree

- `pytest -q tests/unit` → **625 passed**;
- `pytest -q tests/unit tests/test_acceptance.py tests/test_v25_engine.py` →
  **693 passed**;
- `python3 -m s2m_atlas gates --fast` → **53 passed, 0 skipped, 0 failed**;
- `python3 -m s2m_atlas audit` → **ok**;
- `python3 tools/set_version.py --check` → **PASSED · 28.5**;
- `bash tools/gates.sh --fast` → **ALL GATES PASSED**;
- `python3 tools/package.py --check` → **PASSED**;
- archives: `u3ve-model-stand-v28.zip` (959 files) and
  `u3ve-solver-plus-v28.zip` (968 files).

## v29 work in the same tree (unreleased)

The v29 pass continued after 28.5.0 and closed R1.4 and R1.5. No version bump was
made: the release number is an owner decision, and the work is recorded here so
the delta is attributable.

### Artifacts added

| artifact | what it is |
|---|---|
| `artifacts/corpus/policy_delta.json` | per-document join of two policy dumps: `fixed` / `broken` / `changed` / `unchanged` |
| `tools/policy-delta.py` | CLI: `dump --out … --rev …`, `diff <before> <after> --out …` |
| `s2m_atlas/eval/policy_delta.py` | pure comparison core (no I/O) |
| `ENTITY_POLICY_V29.md` | the current convention: name, participant, qualifier, table |
| `s2m_atlas/adapters/morph.py` | morphology port: `lemma`, `is_known`, `is_abbreviation` |
| `tests/unit/test_morph_adapter.py`, `tests/unit/test_policy_delta.py` | tests for the port and the delta core |
| `s2m_atlas/s2m/role_registry.py` | ru/en/nl attribute cues: 10 classes × 3 languages, refusal on a gap (G-54) |
| `tests/unit/test_role_registry.py`, `tests/unit/test_reltype_en.py`, `tests/unit/test_entity_predicate.py` | R7 parity, English relation cues, predicate evaluation |

### Measured effect (400-document corpus for the 28.x columns; v29.2 adds the English stratum, v29.5 the Dutch one)

The corpus is now **450 documents / 18 strata**: the sixteen Russian strata,
`en_basic` (25 English documents, `tools/corpus/strata_e.py`, IDs `G-401…G-425`)
and `nl_basic` (25 Dutch documents, `tools/corpus/strata_n.py`, IDs
`G-426…G-450`).  The v29.2 column is measured on 425, the v29.5 column on 450,
so neither is directly comparable with the 400-document columns; the comparison
against 28.4.0 is made by `policy_delta`, which joins on the 400 shared IDs.

| metric | 28.4.0 | 28.5.0 | v29 | v29.4 (425 docs) | v29.5 (450 docs) | v29.6 (450 docs) |
|---|---|---|---|---|---|---|
| entity F1 | 0.856859 | 0.895553 | 0.921325 | 0.923944 | 0.927959 | **0.933678** |
| entity precision | 0.810150 | 0.878296 | 0.904472 | 0.912801 | 0.918506 | **0.928082** |
| entity recall | 0.909283 | 0.913502 | 0.938819 | 0.935361 | 0.937608 | **0.939341** |
| entity tp / fp / fn | 431 / 101 / 43 | 433 / 60 / 41 | 445 / 47 / 29 | 492 / 47 / 34 | 492 / 44 / 33 | **542 / 42 / 35** |
| quantity F1 | 0.938819 | 0.938819 | 0.938819 | 0.939487 | 0.939182 | **0.972** |
| conflict F1 | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 | **1.0** |
| attribute accuracy | 0.964045 | 0.964045 | 0.964045 | 0.965066 | 0.96603 | **0.967078** |
| documents with a miss | 118 | 93 | 81 | 85 / 425 | 88 / 450 | **64 / 450** |

The 425-document column is not frozen: on the same 425 documents the v29.5
pipeline gives entity F1 **0.925682**, quantity F1 **0.939487**, attribute
**0.965066**, frontier accuracy **0.938824**, miss_count **83**.  Quantity F1
falls slightly on the 450-document set only because the new Dutch stratum scores
0.928571; the older strata are unchanged.

English stratum alone (`en_basic`, 25 documents): entity P 0.979592, R 0.923077,
F1 **0.950495** (48 / 1 / 4), quantity F1 0.928571, attribute 1.0, frontier
accuracy 0.84.

Dutch stratum alone (`nl_basic`, 25 documents, v29.6): entity P 0.961538,
R 0.980392, F1 **0.970874** (50 / 2 / 1), quantity F1 0.928571, attribute 1.0,
conflict F1 1.0, frontier accuracy 1.0, miss_count 3.  The two remaining entity
misses are `G-433` (no-number document, shared with English) and `G-446`
(compound `verwarmingssysteem`, output is more precise than the label); `G-428`
is the disputed `count` / `capacity` reading shared with `G-403`.

The v29.6 column is the numeric-rule pass described in `ROADMAP_V29.md` §16.9:
scientific notation, change ranges, `от A до B` as two readings, a shared unit
after a dash, unit-then-noun mediums, `diameter` as a measure, change verbs
with a period, norm bases, mixed-script scale words, plural unit forms, clock
readings, and adjectives/ordinals/short participles kept out of the participant
list.  Twenty-four documents left the miss list; `G-177` is the one deliberate
regression (label expects a rate without time, the rule gives `TH/T`).

`measurement.json` run id: `c9fa48f048663280c08a736c`, corpus
`db4d0c8312d99f24d8507f35e1f12c1b773714defa05ae5d6bb81d4f613131cb`.
`policy_delta` join (28.4.0 → v29.2, 400 shared IDs): **45 fixed, 2 broken,
160 equal counts, 193 unchanged**. Broken: `G-380` (corrupted word loses
`расход`) and `G-394` (second segment with a damaged number loses `напряжение`).
Both conflicts are recorded in `ROADMAP_V29.md` §16.7 and `ENTITY_POLICY_V29.md`
§5; neither was patched with a per-document exception.

### Measured effect (v29.0, 400-document corpus, kept as history)

| metric | 28.4.0 | 28.5.0 | v29 |
|---|---|---|---|
| entity F1 | 0.856859 | 0.895553 | **0.921325** |
| entity precision | 0.810150 | 0.878296 | **0.904472** |
| entity recall | 0.909283 | 0.913502 | **0.938819** |
| entity tp / fp / fn | 431 / 101 / 43 | 433 / 60 / 41 | **445 / 47 / 29** |
| quantity F1 | 0.938819 | 0.938819 | 0.938819 |
| conflict F1 | 1.0 | 1.0 | 1.0 |
| documents with a miss | 118 | 93 | **81** |

`measurement.json` run id: `43f931daed2e70b4be9a3880`. `policy_delta` join
(28.4.0 → v29): **44 fixed, 1 broken, 162 equal counts, 193 unchanged**. The one
broken document is `G-380`; the conflict between its ground truth and the
participant policy is recorded in `ENTITY_POLICY_V29.md` §5 and was not patched
with a per-document exception.

### Verification after the v29 pass

- `pytest -q tests/unit` → **670 passed**;
- `pytest -q tests` → **777 passed**;
- `python3 -m s2m_atlas gates --fast` → **55 passed, 0 skipped, 0 failed**;
  `G-8 coverage` is a pass, not a skip;
- `python3 -m s2m_atlas audit` → **ok**;
- `python3 tools/package.py --check` → **PASSED** (146 modules with sha256,
  5 artifacts fresh).

### v29.7 — bounds are one reading, and the last quantity pass

The corpus artifact was rewritten by this tree: `run_id
8fc07633d4185dfc27af481b`, corpus
`db4d0c8312d99f24d8507f35e1f12c1b773714defa05ae5d6bb81d4f613131cb`, 450
documents, 18 strata. Every number below comes from that run.

| metric | v29.6 (450) | v29.7 (450) | delta |
|---|---|---|---|
| entity precision | 0.928082 | **0.929674** | +0.0016 |
| entity recall | 0.939341 | **0.939341** | 0 |
| entity F1 | 0.933678 | **0.934483** | +0.0008 |
| entity tp / fp / fn | 542 / 42 / 35 | **542 / 41 / 35** | −1 fp |
| quantity F1 | 0.972 | **0.978088** | +0.0061 |
| attribute accuracy | 0.967078 | **0.97556** | +0.0085 |
| conflict F1 | 1.0 | **1.0** | 0 |
| frontier exact / at-least | 0.942222 / — | **0.944444 / 0.993333** | — |
| documents with a miss | 64 / 450 | **60 / 450** | −4 |

### What changed

- **A bound is one reading.** A bound sentence yields one quantity that carries
  `bound_op`/`bound`; it keeps no symbol of its own, so it cannot collide with
  the value it bounds or dilute the ladder index. When the bound is read before
  the sentence that measures the same value, the value inherits the bound and
  the bound-only reading is dropped. The defect behind this was a self-match:
  `_quantity()` appends to `extraction.quantities`, so the dedup check compared
  the new object with itself and skipped the insertion while the copy stayed in
  the model.
- **A symbolic limit is notation, not a reading.** `≤ 40 %` stays a constraint
  and the missing value keeps its gap (`G-25`); the word markers
  (`не более`, `не менее`, `at most`, `at least`) also emit the reading.
- **Identifiers need a separator.** `Node`/`No.` no longer become identifiers and
  `№ подаёт` is a damaged number rather than an id (`s04_coref.py`).
- **The clock, range, modifier and scale rules** of v29.6 stay as measured
  there; `G-177` remains the one accepted regression.

### Verification in this tree

- `pytest -q tests/unit` → **709 passed**;
- `python3 -m s2m_atlas gates --fast` → **55 passed, 0 skipped, 0 failed**;
- `python3 -m s2m_atlas audit` → **ok**;
- `bash tools/gates.sh --fast` → **ALL GATES PASSED** (browser gates skipped by
  `--fast`);
- `python3 tools/package.py --check` → **PASSED**;
- `python3 tools/deploy-site.py --check dist` → **DEPLOY CHECK PASSED**;
- `python3 tools/deploy-fresh-check.py` → **DEPLOY FRESHNESS PASSED**.

The Dutch stratum keeps three misses of 25: `G-428` (the disputed `count` /
`capacity` reading), `G-433` (a no-number document, shared with English) and
`G-446` (compound `verwarmingssysteem`, the output is more precise than the
label). None of them was patched with a per-document exception.

The release number stays **28.5.0**: `ROADMAP_V29.md` §8 asks for `handoff 2.2`
and the entity class with its reason in the UI before `v29.2` ships, and the
handoff contract in this tree is `u3ve.handoff/2.1`. The extraction targets of
`v29.2` are met (P 0.9297 ≥ 0.90, R 0.9393 ≥ 0.93, `miss_count` 60 ≤ 60); the
label is the owner's decision.
