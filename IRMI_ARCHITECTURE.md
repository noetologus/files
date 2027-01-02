# IRMI P0.1 — Architecture

## Position

IRMI is an additive typed core between the existing problem workbench and U3VE. It does not
replace Atlas, PRB, POCS, UFKB, FTP, SolverCore or the existing UI.

```text
Atlas refs ──> LENS (focus refs + evidence refs)
                   │
                   v
              ProblemKernel + StructuralSignature (PRESENT/ABSENT/UNKNOWN/CONFLICTED)
                   │
                   v
              ModelSpec registry + Adapter registry
                   │
                   v
              Linker (typed ports, units, scope, BFS adapters)
                   │
                   v
              BuildPlan (immutable, version-pinned, hashed)
                   │
                   v
              Runner (P0.1 reference)
                   │
                   v
              RunRecord ──> unresolved ledger + conflict record
```

## Modules

| File | Responsibility | Direction |
|---|---|---|
| `assets/irmi/contracts.js` | five object contracts, validation, canonical digest | no dependencies except canonical JSON/FNV |
| `assets/irmi/units.js` | dimensions, units, affine temperature, explicit errors | pure |
| `assets/irmi/registry.js` | P0.1 ModelSpecs and Adapter descriptions | pure data |
| `assets/irmi/linker.js` | port matching, BFS over tested adapters, scope, intent, ledger, plan hash | contracts + units |
| `assets/irmi/runner.js` | deterministic reference execution, missing-param refusal, conflicts, replay | contracts + units + registry |
| `assets/irmi/lens.js` | Atlas ref projection, evidence statuses, 14 feature slots | pure |
| `assets/irmi/guarantees.js` | mixed-uncertainty policy, causal intervention guard | pure |
| `assets/irmi/pes.js` | deterministic PES scaffold: shared-relation scan, greedy minimum basis, reduction/cost ranking | pure |
| `assets/irmi/ui.js` | read-only demo of stored BuildPlans/RunRecords | DOM only |
| `irmi.html` | thin read-only page linked from Problem Space | presentation |

## Non-duplication rules

1. Atlas remains the only source of entities and relations. Lens stores `focus_refs`.
2. No compatibility cache. `linker.compile` computes a fresh plan for the current models,
   adapters, versions and inputs.
3. `strategy` is derived from the plan edges; no independent `integration_level` or
   `synthesis_strategy`.
4. No zero filling. A missing required input produces `MISSING_PARAM`, a partial plan and
   `INCONCLUSIVE` run.
5. Conflicting outputs are retained. The runner emits `MODEL_UNIDENTIFIABLE`/`RESOLVE_CONFLICT`;
   it does not average.
6. U3VE remains the heavy executor. The P0.1 runner is deliberately a small reference adapter;
   a later `Runner` can pass the same BuildPlan to SolverCore/handoff without changing the
   contract.

## Data flow boundaries

- `contracts.js`, `units.js`, `registry.js`, `linker.js`, `runner.js`, `lens.js` and
  `guarantees.js` are DOM-free and clock-free.
- `ui.js` is presentation-only and never recomputes scores or verdicts.
- `data/irmi/demo.json` is a generated record; `tools/build-irmi-demo.js` regenerates it.
- `out/irmi/*.json` are the reproducible demo artifacts.

## Intent requirements (implemented)

| Intent | Programmatic check |
|---|---|
| `OPTIMIZE` | at least one `OBJECTIVE` and one `CONSTRAINT` port |
| `COMPARE` | at least two outputs with the same semantic type |
| `PREDICT` | at least one incoming path |
| `ASSESS` | a metric/objective/health-like port |
| `EXPLAIN` | accepted when the graph is coherent; the P0.1 registry has no dedicated explanation path yet |

## What is intentionally not in P0.1

- No heavy bundling/operad/category engine.
- No full Atlas API crawler; Lens accepts records.
- No PES minimum-basis optimizer or active-discovery engine.
- No browser-side editing of arbitrary ModelSpecs; the reference registry is data.
- No LLM call in any critical path.


## P0.2: Reality Basis and Formal Alignment

`assets/irmi/reality.js` is the typed record layer:

- record schema `irmi.reality/0.2`;
- 8 dimensions (D1 entities/roles, D2 states, D3 relations, D4 time, D5 causes,
  D6 modality, D7 goals/norms, D8 epistemics) and 2 transversals (X1 boundary,
  X2 contradictions/development);
- every element carries `status` and `src`; status weights are
  `confirmed/measured/observed = 1`, `reported = 0.7`, `hypothesis/inferred = 0.4`,
  `untyped = 0.2`, `unknown = 0`;
- `validate()` implements T1–T12, D4–D10 and REF with fixes from the registry;
- `signature()` computes 38 features from counts and statuses, plus `klir` and loops;
- `detectDDD()` implements R1–R11 on real IDs;
- `fromAtlasNode()`, `fromPfsae()`, `fromMathgen()` are bridges, not a second graph;
- `auditAtlas()` aggregates empty-dimension priorities.

`assets/irmi/formal.js` aligns a record against the data registry:

- 27 patterns with executable `required`/`forbidden` predicates;
- 70 theories with six fit components (`onto`, `struct`, `time`, `unc`, `klir`,
  `data`) and hard checks H1–H6;
- status ladder `POTENTIAL_MATCH … CONTEXT_VALIDATED`, promoted only through
  `confirmations.assumptions` / `models.built` / `models.validated` / `models.context`;
- composition selects one best non-incompatible theory per pattern and reports
  undeclared compatibility and time/uncertainty reconciliations;
- `questions()` returns an ordered work list; `fragment()` emits a TZ fragment;
- `counterfactual()` raises one empty dimension to 0.75 and reports the
  sensitivity delta, explicitly not new evidence.

The registry is data at `data/irmi/formal-registry.json` (27 patterns, 70 theories,
38 features, DDD rules, status ladder and fit weights). `tools/build-irmi-atlas-audit.js`
audits the shipped 2 274-node Atlas slice into `data/irmi/atlas-audit.json`: D5 causes
and D6 modality are empty in every node, while D1 entities average 0.23 — the
honest input for the next questionnaire. The browser loads only the precomputed
`data/irmi/reality-demo.json` and `data/irmi/atlas-audit.json`; it never computes
verdicts in the UI.

## P0.3 — typed ports and the category layer

The basket stays a typed portfolio graph. `assets/problem/ports.js` adds the
Nexus discipline to problem/model interfaces: direction, semantic domain, kind,
role, unit, scope, cardinality and provenance. `assets/problem/category.js`
adds a free category over confirmed structural links, a formal category over
UFKB theories, a checked functor `C_P -> D_F`, natural transformations,
candidate pushouts/pullbacks and a monoid check on interfaces.

```
problem.html
  #portfolio-view
    data-view=ports      -> Ports.fromPortfolio -> Assemble -> unresolved
    data-view=category   -> Category.fromPortfolio -> Check -> Functor -> Pushout
irmi.html
  #irmi-composition      -> read-only ports/category audit
```

The graph is the source of truth; ports and category objects are computed for
one concrete basket. A tensor remains a sparse COO projection and cannot be
used for ranking without a relation-id witness. `CANDIDATE` and
`PARTIAL_FUNCTOR` are visible states, never silently promoted to a proof.

### Port and category contracts

- `u3ve.problem-ports/1.0` — components, connections, balances, diagnostics,
  unresolved, hash.
- `u3ve.problem-category/1.0` — objects, morphisms, free-category check.
- `u3ve.problem-functor-check/1.0` — `FUNCTOR`, `PARTIAL_FUNCTOR`,
  `NOT_FUNCTOR`, missing objects/morphisms.
- `u3ve.problem-naturality/1.0` — `NATURAL`, `UNCHECKED`,
  `NATURALITY_FAILED`, squares.
- `u3ve.problem-monoid/1.0` — unit/associativity checks on interfaces only.

### Tests and gates

`tests/test_ports_category.js` covers direction/domain/unit refusals, bus and
cycle rules, cardinality, portfolio relation mapping, free-category laws,
partial functors, naturality failure, candidate pushout and the monoid check.
The test is registered as `poee-ports` in `tools/gates.sh`.
