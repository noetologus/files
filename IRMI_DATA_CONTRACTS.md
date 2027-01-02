# IRMI P0.1 — Data Contracts

Implementation: `assets/irmi/contracts.js`; registry: `assets/irmi/registry.js`.
All objects are plain JSON-compatible values. Hash is `fnv64:<16 hex>` over canonical JSON
(deterministic, non-cryptographic); the `sha256:` prefix in the source TZ is an intent marker,
not a claim that this offline implementation uses SHA-256.

## ModelSpec

```json
{
  "id": "model.network.flow", "version": "1.0.0", "family": "NETWORK",
  "equations_ref": "irmi://network/flow", "status": "IMPLEMENTED",
  "assumptions": [{"id":"single_bus","text":"...","ref":"atlas:assumption.single_bus"}],
  "solver_req": {"required_inputs":["demand","capacity"]},
  "ports": []
}
```

Rules: `id`, pinned `version`, `family` from the 12 families, `status` from
`REFERENCE|IMPLEMENTED|VALIDATED|OPERATIONAL`, and at least one valid port.
`status` is a declaration by the model author; it is not upgraded by the presence of equations.

## Port

```json
{
  "name": "active_power", "direction": "OUT|IN", "sem_type": "oeo:ElectricPower",
  "unit": "MW", "kind": "VALUE|SERIES|CONSTRAINT|OBJECTIVE",
  "scope": {"regime":[],"dt":null,"horizon":null,"spatial":null,"assumptions_ref":[]},
  "uncertainty": {"type":"NONE|PROB|FUZZY|INTERVAL","payload":null}
}
```

`sem_type` must be a semantic-ontology reference; `unit` must be normalizable or `1`.
Unknown unit is a diagnostic, not a default. `dt`, `horizon`, `spatial` are nullable;
`null` means “not assessed”, not zero.

## Adapter

```json
{
  "id":"adapter.kw_to_mw","version":"1.0.0","src":"oeo:ElectricPower@kW","dst":"oeo:ElectricPower@MW",
  "map":{"type":"EXPR","value":"x/1000"},"lossy":false,"loss_note":null,
  "warrants":[{"kind":"THEORY","evidence_ref":"atlas:evidence.unit-conversion"}],
  "tests":[{"input":1000,"expected":1,"tol":1e-12}]
}
```

Status is **derived**: `DRAFT` (no passing tests), `TESTED` (all tests pass), `VALIDATED`
(tests pass + at least one warrant with an evidence ref). A manually supplied higher status is
a warning, never trusted. P0.1 executes only simple `EXPR` (`x`, `x*N`, `x/N`, `x+N`, `x-N`) and
refuses `FUNC_REF`; production runtimes can supply a checked function registry.

## Problem

```json
{
  "id":"problem.hosting_capacity","intent":"OPTIMIZE",
  "question":"How to increase hosting capacity?","scope_ref":"atlas:context.network.region",
  "norm_refs":[],"lens_ref":"lens.hosting_capacity.001","required_connections":[]
}
```

Intent is one of `EXPLAIN|PREDICT|ASSESS|OPTIMIZE|COMPARE`. `required_connections` is an
additive P0.1 field: when supplied, Linker evaluates only those pairs instead of guessing every
possible pair. Problem does not copy Atlas entities or evidence bodies; it stores refs.

## BuildPlan

```json
{
  "schema":"irmi.p0.1/1.0","problem_ref":"...", "models":[{"id":"...","version":"..."}],
  "adapters":[{"id":"...","version":"..."}],
  "edges":[{"from":{"model":"...","port":"..."},"to":{"model":"...","port":"..."},
            "kind":"FLOW|CONSTRAINT|OBJECTIVE|COMPARE","adapter":null,"lossy":false}],
  "unresolved":[],"partial":false,"valid":true,"strategy":"COMPOSITION","hash":"fnv64:..."
}
```

Models and adapters are version-pinned. The hash covers the whole plan before the hash field is
assigned. `strategy` is derived from the edges (coexistence, composition, optimization,
ensemble); no `integration_level` is stored.

## RunRecord

```json
{
  "schema":"irmi.run-record/1.0","plan_hash":"fnv64:...","stand_run_id":"irmi:run:...",
  "inputs_hash":"fnv64:...","results":[],"residuals":[],"verdict":"COMPLETED",
  "unresolved":[],"conflicts":[],"diagnostics":[],"solver":{"engine":"irmi.deterministic","version":"...","seed":null}
}
```

Verdict: `COMPLETED|FAILED|PARTIAL|INCONCLUSIVE`. A partial plan is not executed numerically
and returns `INCONCLUSIVE`; missing parameters are never zero-filled. Re-execution with the same
inputs and versions must reproduce `inputs_hash` and results (`runner.replay`).

## Unresolved ledger

```json
{"type":"MISSING_PARAM","locus":"model.network.flow.capacity",
 "next_action":"REQUEST_PARAMETER","description":"...","blocking":true,
 "source_refs":[],"status":"OPEN"}
```

Types used by P0.1: `MISSING_EVIDENCE`, `MISSING_PARAM`, `NO_ADAPTER`, `NO_PATH`,
`BLOCKED`, `BLOCKED_ASSUMPTION`, `OUT_OF_SCOPE`, `TYPE_MISMATCH`, `UNIT_MISMATCH`,
`TEMPORAL_MISMATCH`, `SPATIAL_MISMATCH`, `CAUSAL_GAP`, `MODEL_UNIDENTIFIABLE`,
`SOLVER_UNAVAILABLE`. Every blocking entry must name a concrete next action.

## Lens fields

`ProblemKernel` carries `focus_refs`, `problematic_relation` (9 types), `context_ref`,
`evidence_refs`, `evidence` (typed claims), `unknowns`, `decision_relevance`, `intent`.
Evidence status is one of `OBSERVED|MEASURED|REPORTED|DOCUMENTED|INFERRED|HYPOTHESIS|PROPOSED|UNKNOWN|CONFLICTED`.
A string without an explicit status is `DOCUMENTED` at most; prose inference is `INFERRED`.


## P0.2 contracts

### `irmi.reality/0.2`

Top-level: `schema,id,title,lang,source{kind,ref,generated,notes},boundary,
entities,states,relations,causes,interventions,scenarios,norms,goals,time,
epistemics,contradictions,confirmations,unknowns,ledger`.

Every entity, state, relation, cause, norm and goal has `id,status,src`. Legal
statuses: `confirmed,measured,observed,reported,hypothesis,inferred,untyped,unknown`.
A numeric state with `scale:"numeric"` should have `unit`; a state should have
`of` and `t`. Missing values remain `null`/`unknown`, never zero.

### `irmi.signature/0.2`

`features` maps all 38 registry feature IDs to `{id,present,n,level,evidence}`;
`dims` maps D1–D8/X1–X2 to `[0..1]`; `klir` is 0..4; `time` is one of
`unknown,none,static,discrete,continuous,hybrid`.

### `irmi.alignment/0.2`

`patterns[]` carries `status` (`MATCHED|PARTIAL|EXCLUDED`), score, missing and
forbidden hits. `theories[]` carries `fits`, `score`, `hard[]`, `rank` and
`status`. `composition` has `selected`, `undeclared`, `reconciliations` and a
status. `ladder.max` is the maximum evidenced rank, never a manual claim.

### `irmi.ddd/0.2`

`objects[]` has `rule,type,name,participants,status,mechanism,evidence`;
`loops` counts reinforcing/balancing/unsigned loops; `by_type` is a histogram.

### `irmi.questions/0.2`

`questions[]` has `trigger,text,target,unlocks,priority`; priority is the sum of
scores of theories opened by answering. Sources: predicate gaps, dimension gaps,
H-checks, assumptions, DDD, validator and composition.

### `irmi.formal-registry/0.2`

Data-only: `patterns`, `theories`, `features`, `status_ladder`, `fit_weights`,
`hard_incompatibilities`, `prb` rules and `bridge` policies. Derived from
`dual_basis_registry_v02.json`; no competitor engine code is embedded.
