# METHOD — the unified mathematization system

This is the system behind the Mathesis engine. It is deliberately written as a
**pipeline with gates**, not as a list of inspirational methods. The methods in
`COMPENDIUM.md` are tools; this file says when a tool is allowed and what it
must produce.

---

## 1. Definitions

**Domain.** A bounded set of entities, relations, quantities and decisions that
an owner cares about, with a time horizon and a spatial/organizational boundary.

**Ontology.** A typed, source-attributed vocabulary with identity conditions,
part–whole relations and competency questions. Formally, a tuple
`O = (C, R, A, ≤, σ)` where `C` are classes, `R` relations, `A` attributes,
`≤` a subclass/part hierarchy, and `σ` provenance/confidence.

**Causal graph.** A signed directed graph `G = (V, E, s)` with `s: E → {+,−,0}`,
where an edge means "an intervention on the source changes the target through
the named mechanism", not merely "the two co-occur".

**Model.** A tuple `M = (V, Θ, F, C, O)` where `V` are variables with units,
`Θ` parameters, `F` equations/invariants, `C` constraints and `O` objectives.
A model is **structurally closed** when the equation–variable incidence graph has
a full-rank determined core (Dulmage–Mendelsohn).

**Digital twin.** A model `M` plus a binding `B: data → parameters/state`, a
validation protocol `Π`, and an uncertainty statement `U`. A model without `B`
is a **candidate model**, not a twin.

**Decision twin.** A digital twin plus a feasible set, an objective (or a
Pareto/robust criterion), a scenario generator and a falsifiable experiment.

**Mathematization ladder.** The highest contiguous level in
`0 narrative → 1 lexicon → 2 ontology → 3 causal → 4 model → 5 twin → 6 decision`
whose gate is satisfied. The ladder is monotone: no level is granted if a lower
gate is open.

---

## 2. The pipeline

### Phase 0 — Frame (G0)

Inputs: a question, an owner, a decision deadline, a boundary, a budget.
Outputs: a **decision question**, a **system boundary**, a **success test**, a
**non-goal**, and **ethical red lines**.

Rules:
- A question that cannot be wrong is not a decision question.
- The boundary must say what is exogenous. "Everything is connected" is not a
  boundary.
- Write the **counterfactual**: what would you do if the model said "no"?
- If the decision is reversible and cheap, prefer an experiment over a model.

### Phase 1 — Collect (G1)

Inputs: documents, interviews, logs, sensors, contracts, public data, expert
claims.
Outputs: a **source ledger**, an **evidence graph**, a **coverage map**, a
**conflict list**.

Evidence grades (use consistently):

| Grade | Meaning | Typical use |
|---|---|---|
| A | measured, versioned, reproducible | calibration, validation |
| B | official document / audited record | structure, constraints |
| C | expert interview / operational practice | hypotheses, priors |
| D | secondary summary / media | discovery only |
| E | speculation / model output | never a source of fact |

Collection protocol:
1. **Snowball**: start from the owner's canonical documents; ask each source
   "who else knows?"; stop at saturation, not at the first convenient answer.
2. **Triangulation**: every important claim needs two independent sources or an
   explicit "single-source" flag.
3. **Negative evidence**: record what should exist but does not. Missing data is
   a finding.
4. **Temporal validity**: a source has a valid interval; do not mix vintages.
5. **Access and ethics**: record consent, confidentiality and personal data.

### Phase 2 — Lexicon and hypergraph (G2)

The user's original method, formalized:

1. Tokenize the corpus; separate **nouns** (objects), **verbs** (relations),
   **adjectives** (qualities/measures) and **adverbs** (circumstances).
2. Build a **hypergraph** whose hyperedges are `(subject, verb, object,
   qualities, circumstances, source)`.
3. Project to a **bipartite object graph**: nouns are nodes, verbs are labelled
   edges. Store it as a sparse coordinate matrix plus adjacency lists.
4. Keep adjectives and adverbs in separate quality tables so the sparse object
   algebra stays clean and fast.
5. For every relation, ask an external LLM (or a domain expert) for a
   **mathematical candidate** `y = f(x, θ)`, then validate it deterministically:
   units, structure, limiting cases, monotonicity, data.

The engine implements steps 1–4 exactly and step 5 as **candidate generation +
validation**, not as trust.

Why this is powerful: language preserves distinctions that a schema-first
approach destroys. The hypergraph is a **lossy but auditable** bridge from
narrative to algebra.

Why it is not enough: a verb is not a mechanism. "Increases" can mean a
conservation law, a feedback loop, a threshold or a coincidence. That is why
Phase 3 and Phase 4 exist.

### Phase 3 — Ontology (G3)

Build three layers:

- **Upper**: Entity, Agent, Asset, Flow, Stock, Quantity, Goal, Constraint,
  Event, Process, Role, Document, Place.
- **Domain**: the actual classes, with units, aliases and evidence.
- **Task**: the decision-relevant subset, with competency questions.

Operations:
- **Identity**: when are two terms the same? Record aliases and merge evidence.
- **Mereology**: part–whole is not subclass. A grid is not a kind of substation.
- **OntoClean-style rigidity**: roles and phases are anti-rigid; do not make
  them subclasses of rigid types.
- **Competency questions**: at least 5; each must be answerable by a query, a
  measurement or an equation, or be marked "unanswerable with current evidence".
- **SHACL-style constraints**: cardinality, domain/range, units, required
  provenance.

Output: a typed graph that can be serialized to RDF/OWL or kept as JSON. The
engine keeps JSON for determinism and browser portability.

### Phase 4 — Causal graph (G4)

From relations to signed edges:

- **Definition**: `is`, `means`, `equals` → identity, not causation.
- **Composition**: `has`, `includes`, `consists` → mereology.
- **Positive influence**: `increases`, `drives`, `enables`, `produces`.
- **Negative influence**: `reduces`, `limits`, `blocks`, `consumes`.
- **Constraint**: `requires`, `must`, `cap` → feasible set, not a rate.
- **Goal**: `aims`, `targets` → objective, not a mechanism.

Then:
1. Find **feedback loops**; compute sign product. Positive = reinforcing;
   negative = balancing.
2. Identify **stocks** (accumulations), **flows** (rates), **constraints**
   (feasible set), **goals** (objective).
3. Name **confounders** and **colliders** explicitly; if you cannot, the edge is
   an association, not a causal claim.
4. Apply **do-calculus** at least conceptually: what would change under an
   intervention, not under an observation?
5. Rank **leverage points**: parameters, flows, stocks, feedback, rules, goals,
   paradigm.

The engine's `causal.js` is conservative: it signs what the language supports
and reports unsigned edges as unsigned. It does not invent a DAG.

### Phase 5 — Equations (G5)

Equation sources, in order of preference:

1. **Invariants and conservation laws** (mass, energy, money, inventory,
   probability).
2. **Definitions and accounting identities** (profit = revenue − cost).
3. **Constitutive laws** (Ohm, Darcy, Arrhenius, logistic, Cobb–Douglas,
   elasticity).
4. **Behavioral relations** (demand response, learning curves, expectations).
5. **Constraints and objectives** (capacity, budget, risk, emissions).
6. **Data-driven discovery** (SINDy, sparse regression, system identification)
   only when the first five cannot be justified.

For each equation:

- write the **target**, the **expression**, the **units**, the **source** and
  the **assumptions**;
- check **dimensional homogeneity**;
- check **limiting cases** (`x→0`, `x→∞`, zero flow, saturation);
- check **monotonicity/sign** against the causal edge;
- check **structural identifiability** (can the data distinguish the parameters?);
- record **missing terms** and **validity range**.

The engine's templates are deliberately simple. A simple, falsifiable equation
beats a sophisticated equation that cannot be estimated.

### Phase 6 — Twin (G6)

Calibration protocol:

1. Split data into calibration / validation / holdout by time, not randomly.
2. Estimate parameters with a named method (least squares, maximum likelihood,
   Bayesian posterior, Kalman filter).
3. Report **identifiability** (rank, weak directions), **uncertainty**
   (confidence/posterior intervals), **residual structure** and **failure
   modes**.
4. Validate out of sample; report a proper score (RMSE, MAE, CRPS, log score).
5. Stress-test: extreme inputs, missing data, regime change, adversarial data.
6. Freeze a **model card** with version, data vintage and known limitations.

A model that has not seen out-of-sample data is a hypothesis, not a twin.

### Phase 7 — Decision (G7)

1. Write the objective and the feasible set.
2. Generate options (morphological box, SCAMPER, analogies, inversions).
3. Score with a transparent decision matrix; keep a Pareto front.
4. Test robustness: worst case, regret, info-gap, scenario.
5. Choose; record the trade-off and the uncertainty.
6. Design the **first experiment** with a kill criterion.
7. Schedule a review; update the model when the data arrives.

---

## 3. The quality gates in detail

### Gate G1 — Evidence

- Every source has: id, type, owner, date, access, grade, claims, conflicts.
- At least two independent sources for every load-bearing structural claim.
- Contradictions are listed, not averaged away.
- Missing evidence is listed with the decision it blocks.

### Gate G2 — Lexicon

- Nouns/verbs/adjectives/adverbs are separated.
- Every relation has a source sentence.
- The object graph is sparse and its density is reported.
- Ambiguous terms have a disambiguation note.

### Gate G3 — Ontology

- Typed ratio and orphan list.
- Identity and mereology are explicit.
- Units are declared or marked unknown.
- 5+ competency questions, each with an answer path.
- No class without evidence or explicit assumption.

### Gate G4 — Causal

- Every edge has a sign, a mechanism and a source.
- Loops are enumerated with polarity.
- Confounders/colliders are named or the edge is downgraded.
- Leverage points are ranked with a reason.

### Gate G5 — Equations

- Dimensional check.
- Structural check (determined/under/over).
- Limiting-case check.
- Sign check against the causal edge.
- Identifiability check before claiming a calibrated parameter.

### Gate G6 — Twin

- Data binding is explicit.
- Calibration and validation are separated.
- Uncertainty is reported.
- Model card is frozen.
- Failure modes are named.

### Gate G7 — Decision

- Objective and constraints are explicit.
- Options include a "do nothing" and a "reversible experiment".
- Pareto/robust analysis is present.
- Recommendation states what would change it.
- Experiment has a kill criterion and a review date.

---

## 4. How the engine maps to the method

| Method phase | Engine module | Report field |
|---|---|---|
| Collect | external / source ledger | `captain/TEMPLATES/source-ledger.csv` |
| Lexicon | `assets/mathesis/lexicon.js` | `phases.collect.lexicon` |
| Ontology | `assets/mathesis/ontology.js` | `phases.collect.ontology` |
| Structure | `assets/mathesis/graph.js` | `phases.collect.graph` |
| Causal | `assets/mathesis/causal.js` | `phases.model.causal` |
| Equations | `assets/mathesis/equations.js` | `phases.model.equations` |
| Kernel | `assets/synth/kernel.js` | `phases.model.kernel` |
| Reasoning | `assets/mathesis/reasoning.js` | `phases.model.reasoning` |
| Ladder/plan | `assets/mathesis/mathesis.js` | `ladder`, `plan` |
| Studio | `mathesis.html` + `ui.js` | interactive report |

---

## 5. What "almost any task" means

Mathesis can ingest almost any **textual domain description** and produce a
first-pass ontology and model. It cannot guarantee that the domain is
mathematizable at the level you want. The honest outcomes are:

- **Mathematizable now**: enough structure and data → proceed to twin.
- **Mathematizable with measurement**: structure is clear, parameters are not →
  design the measurement.
- **Partially mathematizable**: some relations are causal, others are
  institutional/aesthetic → model the causal core, keep the rest as constraints.
- **Not yet mathematizable**: the terms are too ambiguous or the data is absent →
  return to collection, not to equations.

The engine reports which outcome you are in. That is the product.

---

## 6. Failure modes of the method itself

- **Ontology theater**: a beautiful taxonomy with no decision.
- **Causal overreach**: arrows drawn from correlation.
- **Equation cargo cult**: a familiar formula applied outside its validity.
- **Twin washing**: a dashboard called a twin without calibration.
- **Precision theater**: many decimals, no uncertainty.
- **Prompt dependency**: an LLM's fluent answer treated as evidence.
- **Complexity bias**: a bigger model when a simpler one would decide.

The adversary role exists to catch these. If the adversary is silent, the
session is not finished.
