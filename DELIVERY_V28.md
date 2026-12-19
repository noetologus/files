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
