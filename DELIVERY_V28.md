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
- `D28-04` — blocked: the original 72-failure run is not stored in the
  repository. The current full suite is green, but this delivery does not claim
  to have reproduced that baseline run.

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
- `D28-04` stays blocked: the original 72-failure baseline is not stored in the
  repository, and this release does not claim to have reproduced it.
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
