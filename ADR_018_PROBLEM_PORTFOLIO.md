# ADR-018 — The problem basket is a typed graph; tensors are derived views

Status: accepted (v26.0 problem-space layer).
Scope: `problem.html`, `assets/problem/*`, `tools/poee.js`, `tools/poee-check.js`.

## Context

The enterprise wants to turn a vague problem statement into a mathematical model and a
technical specification. The Netherlands energy Atlas (`atlas.emd.energy`) provides a universal
problem ontology: 61,010 nodes, 233,876 weighted affinity links, 60,823 nodes with a math model,
21,720 works and 7,330 series. The Atlas is evidence-rich and navigable, but it is **not** an
enterprise portfolio:

- its links are weighted navigation signals, not typed causal or constraint claims;
- a canonical node cannot be edited to say “at our firm it works differently”;
- a problem may match several canonical nodes, and one canonical node may be relevant to
  several enterprise problems;
- a basket must remember why a node was accepted, rejected or deferred, and who decided.

The design question was whether the basket should be a connected graph or a tensor, and how
the layers (physical, technological, information, organizational, economic, regulatory, social,
risk, meta) should be connected.

## Decision

### 1. Two layers, never merged

- **Canonical layer** — `u3ve.problem-atlas/1.0`, immutable in the workspace. It is a hierarchy
  (`root → block → domain → section → problem`) plus weighted affinity links. The shipped
  engineering-core slice carries 2,274 nodes and 12,342 links; the full Atlas (61,010 nodes)
  is loaded only by an explicit importer.
- **Instance layer** — `u3ve.problem-portfolio/1.0`. Every enterprise problem is an **instance**
  with its own title, statement, scope, deviation, profile, evidence, layer set and math
  readiness. An instance points at one or more canonical nodes through alignment records.

The canonical node is never overwritten. The enterprise difference lives in the instance and in
the alignment record (`deviation`, `similarity`, `rationale`, `evidence`).

### 2. The basket is a typed directed multigraph

The portfolio is the source of truth. It stores:

- instances (`ep-*`),
- alignments (`al-*`, many-to-many),
- reified relations (`r-*`),
- decisions (`confirm`, `reject`, `defer`, `needs-evidence`, `reopen`),
- traceability records (models, requirements, components, tests, scenarios),
- a journal.

A relation is a record, not an edge attribute:

```json
{
  "id": "r-...",
  "source": "ep-...",
  "target": "ep-...",
  "type": "CAUSES",
  "weight": 0.8,
  "confidence": 0.7,
  "status": "confirmed",
  "origin": "engineer",
  "evidence": [{"title": "workshop 2027-01-14"}],
  "rationale": "..."
}
```

The relation type set is closed: identity (`SAME_AS`), taxonomy (`IS_A`, `PART_OF`), causal
(`CAUSES`, `AMPLIFIES`, `MITIGATES`), dependency (`DEPENDS_ON`, `REQUIRES`), constraint
(`CONSTRAINS`, `CONFLICTS_WITH`), evidence (`MEASURED_BY`, `EVIDENCED_BY`), solution
(`ADDRESSES`, `SOLVED_BY`) and affinity (`ASSOCIATED_WITH`). Unknown types fail validation.

**Why a graph and not a tensor as storage:** a tensor cell cannot carry `origin`, `status`,
`evidence`, `rationale`, a decision history or a refusal reason. Those are exactly the fields
that make the basket auditable. A graph also represents missing edges honestly: absence is not
a zero claim, it is an open question.

### 3. Two derived projections: basis B and relations A

The basket has two disposable views, never a second source of truth:

- **Basis tensor B** — `(instance × 11 axes)`: layer, task kind, time scale, TRL, branch scale,
  tags, tools, protocols, regulation, mathematical apparatus, role. `assets/problem/basis.js`
  computes it from the canonical node plus instance corrections (`basisTime`, `irrelevant[]`).
  B powers the basis map, the empty-zone report and cross-enterprise comparison.
- **Relation tensor A(k)** — `(instance × instance × relation type)`, rebuilt from confirmed
  and proposed graph edges. A powers systemic priority, centrality, clusters and what-if
  scenarios.

For algorithms, the engine builds a sparse COO tensor on demand:

```text
T[i, j, k] = weight(relation from instance i to instance j of type k)
shape = (problems, problems, relation types)
```

- `Ensemble.tensor(pf)` returns `{ids, types, shape, i, j, k, v, nonzeros}`.
- `slice(t, "CAUSES")` gives the causal nonzeros.
- `matricize(t, "CAUSES")` gives the adjacency matrix for that type.
- `layerIncidence(pf)` gives the problem × layer matrix.

The tensor is rebuilt from relations every time. No code may treat it as the source of truth,
and no scoring may depend on a tensor that cannot be traced back to relation records. This is
the same rule as ADR-016: a derived view that cannot say which row produced it is not evidence.

### 4. Layers are a property of the instance, not a partition of the graph

An instance has `layer` (primary) and `layers[]` (all relevant). A relation may cross layers,
and the engine reports layer coverage as a gap (`G-04`) instead of forbidding the cross-layer
edge. A technological problem caused by an information gap is a normal, useful edge
(`TELEMETRY --CAUSES--> FORECAST`). Forcing one layer per node would hide exactly the coupling
the enterprise needs to see.

### 5. Similarity is not importance

The profile has separate axes:

- `similarity` in `[0,1]` — quality of the match to the canonical node;
- `applicability`, `importance`, `impact`, `urgency`, `frequency` in `[0,10]` — enterprise
  judgement;
- `confidence`, `coverage` in `[0,10]` — quality of the judgement itself.

The local priority is a declared weighted sum of the enterprise axes (default weights
0.25/0.20/0.20/0.15/0.20). `similarity` never enters it. A node can be a 30 % match and still be
the most urgent problem; a 90 % match can be irrelevant.

### 6. AI proposes; the engineer confirms

`assets/problem/ai.js` defines a contract, not an oracle. The offline adapter is deterministic
and uses the engine's diagnostics. A host may inject an LLM adapter, but the result is always
normalised to `status:"proposed"`, `origin:"ai"`, with a caveat. No AI proposal can confirm a
relation, change a profile, reject an instance or pass a gate. The UI never calls an external
service; the page stays offline-first.

### 7. Refusal is a first-class answer

The alignment engine returns `new-node` when no candidate reaches the review threshold, and
proposes the nearest parents instead of forcing a bad match. `conditional` gates allow
preliminary work with named hypotheses; they do not pretend the evidence exists. The portfolio
records rejected nodes so the assistant does not suggest them again.

## Consequences

- The basket can be explained line by line; every score is a formula over visible inputs.
- Many-to-many alignment is natural; duplicate detection is a warning, not a silent merge.
- A tensor view is one function call away, but cannot drift from the graph.
- Cross-layer coupling is visible; layer coverage is a gap, not a hard partition.
- The system can say “not enough data for a model” and name what to measure.
- The graph is larger than a matrix; for 2,274 core nodes this is still small, and for 61k
  canonical nodes the portfolio stays small because only enterprise instances enter it.
- The canonical slice is versioned (`atlasId`, `version`, `source`); a new Atlas import must
  re-run alignment, not silently remap instance IDs.

## Rejected alternatives

| Alternative | Why rejected |
|---|---|
| Store a dense problem × problem matrix | Loses relation type, provenance and status; a zero is indistinguishable from “not investigated”. |
| Store only a tensor | Cannot represent evidence, decisions, refusals or traceability. |
| Edit canonical Atlas nodes in place | Destroys the universal basis and makes cross-enterprise comparison impossible. |
| One canonical node per instance | Forces false precision; real problems often straddle several nodes. |
| One score = similarity × importance | Conflates quality of match with business priority; hides uncertainty. |
| LLM writes the portfolio directly | No audit trail; a hallucinated relation becomes a fact. |
| Force one connected component | Disconnected clusters are a finding (portfolio fragmentation), not a defect to hide. |

## Amendment after Reconnaissance.docx

The live Atlas reconnaissance changes four implementation details without changing the
core decision (graph is truth, tensor is projection):

1. **Mapping is an edge, not an instance field.** `alignments[]` carries `mappingType`,
   per-facet similarity, `atlasVersion` and `nodeHash`. This supports many-to-many mappings,
   `SPLITS` for bundle nodes and `NEW_NODE_PROPOSAL` for Atlas gaps.
2. **Default candidate pool is `kind=problem`.** Data nodes and sections are resources or
   context, not portfolio problems; they are opt-in via `kinds: []`.
3. **Pressure and leverage are separate directions.** `P` is incoming influence (what
   explains the problem); `Lev` is outgoing influence (what fixing it releases). The old
   single systemic term mixed the narrative and the formula.
4. **The free-prototype boundary is a traced subgraph.** `Gates.prototypeEligibility` and
   `Gates.auditArtifact` replace the unattainable “perfect TZ” threshold with explicit,
   machine-checked checks, a portfolio hash and a signed audit object.

Atlas drift is explicit: `atlasPins{}` stores the version and fingerprint of each canonical
node used; `Portfolio.checkDrift()` fills `revalidation[]` when the next slice changes.

## POCS / PBS extension (v26)

The portfolio remains a typed graph, but now carries a `basis` record
(`u3ve.problem-basis-space/1.0`, `ontology:"POCS-0.1"`). Each enterprise problem
may carry a **partial** `pocs.coordinates` correction over 12 axes. The
canonical Atlas node is never edited. `POCS.position()` merges inference with
the correction; `Portfolio.updatePocs()` stores only corrected axes.

The 12-axis coordinate space is deliberately not a dense tensor and not a
single Euclidean space. Similarity, model compatibility and causal claims are
separate computations. `MathStructures` is a separate 10-coordinate space.
Quality is a 12-criterion profile with recommendations, not one score.

Implementation: `assets/problem/pocs.js`, `assets/problem/math-structures.js`,
`tools/poee-check.js` (189 checks), `TZ_POCS.md`.
