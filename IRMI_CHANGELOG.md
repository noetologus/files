# IRMI P0.1 — Changelog

## Added

- `assets/irmi/contracts.js` — ModelSpec, Port, Adapter, Problem, BuildPlan, RunRecord,
  validation, canonical digest.
- `assets/irmi/units.js` — dimension/unit conversion, explicit mismatch errors, affine
  temperature handling.
- `assets/irmi/registry.js` — 7 reference ModelSpecs, 4 adapters.
- `assets/irmi/linker.js` — typed port linking, tested-adapter BFS, scope/time checks,
  intent checks, unresolved ledger, immutable-ish pinned plan and hash.
- `assets/irmi/runner.js` — deterministic reference runner, missing-param refusal, conflict
  retention, replay.
- `assets/irmi/lens.js` — Atlas ref projection, 9 problem relations, 9 epistemic statuses,
  14 structural feature slots.
- `assets/irmi/guarantees.js` — mixed-uncertainty refusal and causal-intervention guard.
- `assets/irmi/pes.js` — deterministic PES scaffold (relations, greedy minimum basis, reduction/cost ranking).
- `assets/irmi/ui.js`, `irmi.html` — read-only IRMI demo linked from Problem Space.
- `data/irmi/demo.json`, `out/irmi/{thermal,missing,hosting,conflict}.json`.
- `tests/test_irmi.js` — 23 assertions including all 16 required mutants.
- `tools/build-irmi-demo.js` — deterministic demo builder.
- `IRMI_MIGRATION_MAP.md`, `IRMI_DATA_CONTRACTS.md`, `IRMI_ARCHITECTURE.md`,
  `IRMI_TEST_REPORT.md`, `IRMI_REGRESSION_REPORT.md`, `IRMI_UNRESOLVED_REPORT.md`,
  `IRMI_CHANGELOG.md`.

## Changed

- `assets/problem/ontology.js` — additive preservation of `instance.ftp`.
- `problem.html` — IRMI nav link.
- `tools/gates.sh` — `irmi` gate.
- `tools/package.py` — IRMI page/docs in the delivery archive.
- `assets-manifest.json` — regenerated.

## Not changed

Atlas, PRB, POCS, UFKB, FTP contracts, existing solver algorithms, existing handoff schemas.


## P0.2 — Reality Basis and Formal Alignment

- Added `assets/irmi/reality.js`: 8 dimensions + 2 transversals, provenance,
  typed validator (T1–T12, D4–D10, REF), 38-feature signature, loops, Klir level,
  DDD R1–R11, gap questions, Atlas batch audit.
- Added `assets/irmi/formal.js`: 27 pattern predicates, 70 theories, six computed
  fit components, H1–H6, evidence-only status ladder, composition and TZ fragment.
- Added `data/irmi/formal-registry.json` (data-only, derived from
  `dual_basis_registry_v02.json`).
- Added `irmi.html` Reality Basis panel and `data/irmi/reality-demo.json`.
- Added `tools/build-irmi-reality-demo.js`.
- Added `tests/test_irmi_reality.js` — 16 checks.
- Fixed `assets/mathesis/causal.js`: unknown polarity is `0`, not `+1`; negated
  sentences stay unsigned unless explicitly warranted.
- Strengthened the TZ: `IRMI_P0.2_TZ.md`.

## P0.3 — typed ports and category layer

- Added `assets/problem/ports.js`: Nexus port discipline for problem/model
  interfaces (`direction`, `domain`, `kind`, `role`, `unit`, `scope`,
  `cardinality`, provenance); refuses direction/domain/unit/bus/cycle/
  cardinality violations; returns `unresolved`.
- Added `assets/problem/category.js`: free category `C_P`, formal category
  `D_F`, checked functor, natural transformations, candidate pushout/pullback,
  monoid checks on interfaces.
- `problem.html`: added `Порты` and `Категории` tabs; `assets/problem/ui.js`
  renders assembly status, connections, buses, unresolved ledger, category laws,
  partial functor and pushout candidate.
- `irmi.html`: added read-only `#irmi-composition` section; page title moved to
  P0.3.
- Added `tests/test_ports_category.js` (13 checks); registered `poee-ports` in
  `tools/gates.sh`.
- Added `IRMI_P0.3_TZ.md`, `ADR_019_CATEGORY_PORTS.md`; extended
  `IRMI_ARCHITECTURE.md` and `AGENTS.md`.
- `tools/package.py` ships the new docs; `irmi.html` registered in interface,
  theme and standalone reference lists.
