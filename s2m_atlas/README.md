# S2M-ATLAS v25

Offline-first evidence-to-model engine for fragmented Russian/English prose.

## Quick start

```bash
./s2m ingest ./source.txt --project demo
./s2m run --project demo --tier B --seed 42
./s2m verify --project demo
./s2m gaps --project demo
./s2m report --project demo --format md
./s2m gates --fast
./s2m accept
```

`S2M_HOME` selects the project store (default `.s2m`).

## Guarantees

- every accepted evidence has a locator checked against `Fragment.raw`;
- unknown units remain unknown and create a unit gap;
- ranges are assigned only to leaf inputs, never to equation outputs;
- adjectives/adverbs/pronouns/intro words are not variable identifiers;
- contradictions are retained, never averaged;
- deterministic UUID5 identifiers and canonical JSON;
- no network or LLM in TIER-B.

## Layers

`core/` pure MIR and validation; `s2m/` S0-S12; `math/` dimensions, DM,
solver, identifiability and ladder; `feedback/` gaps and impact; `adapters/`
SQLite/memory/replay; `app/` pipeline, CLI, report; `eval/` fixtures and gates.

## Status

28 structural gates and 64 T-requirement traceability tests pass offline. The 400-text golden corpus and the 60-text human
verification are intentionally reported as `SKIP`, not as production-ready.
