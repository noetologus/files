# RESEARCH_V16 — why "collect every equation and solve" is right, and where it breaks

Claim: the school-problem analogy — read text → bank of variables/values → bank of relations → solve → find a
solution — is the correct framing for synthesising a model from the atlas's scattered fragments. This document
formalises it, measures the gap between "a bank of formulas" and "an equation system", and records what we take
and reject from neighbouring formalisms. All numbers were reproduced with
`node /tmp/repro_atlas.js` over `assets/synth/atlas-system.js`.

## 1. The analogy, formalised

A school problem is a **bank of unknowns** (the variables), a **bank of relations** (the equations), and a
**determinacy count**. The count is per connected component of the variable↔relation bipartite graph, never of
the collection as a whole. Solvability is a property of a component.

Consequence: a pile of 8312 relation records (full France payload) — 183 distinct statements restated 7782
times — is not a system. It is the *raw material* for
systems. Merge gives 9 components; disable cross-node name merging and the same fragments give 1714. The count
you report depends on an assumption you must state.

> **2026-12-14 measured state (post decision layer, §7).** The production payload is 8450 records holding
> **156** distinct equation statements restated **6554** times, plus **1477** decision-problem records in
> **8** templates. Merge gives **14** components; disabling cross-node name merging gives **2417** (fixture:
> 8 vs 89). The argument in this section is unchanged — the count is a function of a stated assumption — and the
> assumption got more expensive: name equality now joins 2417 node banks into 14, which is 2403 couplings the
> atlas never declared.

## 2. The honest measure of the gap

The difference between a "formula bank" and an "equation system" is not cosmetic — it is measurable:

- Full France: 8312 relation records; **0** fail to convert. 380 (4.6%) are matrix/vector or piecewise
  notation the scalar engine has no carrier for.
- Shipped subset: 453 records; 0 conversion defects, 35 (7.7%) non-scalar.

> **2026-12-14 corrected by §7.** With the decision carrier lifted, the same production atlas reads **8450**
> records / **263** non-scalar (**3.1%**) / **1477** decision problems / **0** conversion defects; the shipped
> fixture reads 462 / 21 (4.5%) / 147 / 0. The number of defects did not move (still 0), the number of
> *non-scalar* records did — 117 of the old 380 were norm bars inside optimisation statements, not matrices.
> Everything this section argues about carriers vs defects stands; the percentages do not.

Both figures were measured with the same module set `synthesis.html` loads, i.e. including the ingest
channel. An earlier draft of this file quoted 30%: that number came from a harness that loaded the bare
TeX fallback instead, and it was wrong by a factor of four in defect count and wrong in kind — see
`FINDINGS_V16.md` §1–2. It is kept out of the release notes only as a lesson: a measurement made without
the shipped pipeline measures a pipeline that does not exist.

The 380 are not defects. They are linear algebra: `[[Delta_P; Delta_Q]] = [[J11, J12], [J21, J22]] *
[[Delta_theta; Delta_V]]` — the Newton-Raphson power-flow Jacobian, the most load-bearing equation family
in the France/RTE atlas. Forcing it into a scalar tree would compile and mean nothing, so the layer reports
them as `quality.non_scalar` ("need a matrix layer") and keeps them out of the repair ledger.

Rules the layer follows: a relation that fails for any other reason is a **defect**, classified with a
reason string, never dropped silently. Non-scalar notation is **coverage**, reported separately, also never
dropped — it stays in the bank. Pure checks — relations with no unknowns — are counted separately from
equations (full France: 36; subset: 0).

## 3. Analogues: what we take, what we reject

- **Palantir-style ontology-as-product.** Take the discipline of typed links as a first-class object. Reject
  the closed-schema assumption: the atlas is authored free-form, so the layer must not pretend a schema exists
  where the payload has only `{"s","t"}` taxonomy edges.
- **Knowledge graphs / GraphRAG.** Take the *name-identity trap* as the central risk of merging. Reject
  identity-by-string as truth: two nodes using `P` are not necessarily the same quantity, and the layer reports
  the risk instead of silently uniting them.
- **IDEF/ARIS functional modelling.** Take decomposition and hierarchy. Reject the assumption that a hierarchy
  implies coupling: a parent→child edge is taxonomy, not a relation.
- **Event sourcing / CQRS.** Take cascade recomputation for the idea→spec→structure→instructions pipeline. Reject
  it as unnecessary for a read-only audit pass, where the one time a whole bank is merged is enough.
- **Digital twins.** Take the calibration/identifiability requirement as a gate (ladder gate 5). Reject twin
  claims resting on structure alone — a thin ontology is not a twin.
- **Bayesian networks.** The right formalism when relations are probabilistic. Out of scope for v16: the atlas
  relations are asserted, not conditional.
- **Bond graphs / port-Hamiltonian.** Already rejected in this stand: typed ports are not produced from prose,
  so the formalism buys nothing on free-form LaTeX.
- **TRIZ contradictions.** "The bank must be whole" vs "the system must be small" → separation in time: merge
  once for audit, solve per component. "The report must be complete" vs "the report must be honest" → separation
  in space: total counts and per-component verdicts live side by side.

### 3.1 2026-12-14 — the analogue that actually fits the dominant carrier

Once the decision carrier is measured (§7), the neighbours listed above stop being the right comparison class.
The literature that matches is algebraic modelling systems, and the take/reject is specific:

- **AMPL / Pyomo "abstract model + data"** — take the split wholeheartedly: a *schema* (declared sets,
  parameters, indexing, variables with domains, an objective, constraints as indexed families) plus a *data
  file* that instantiates it. That is exactly the `lift → bind → run` contract in `TZ_V16.md` §12.1, and it is
  the formal reason name-merging is wrong here: in AMPL, two instances of one `var x{I}` over different `I`
  are two *instantiations*, never one symbol. Reject the dependency: an AMPL/Pyomo toolchain needs a model
  author who writes the schema, and the atlas's whole problem is that the schema must be *recovered* from
  free-form TeX.
- **GAMS / GMPL-style declarative MP** — take the discipline of declaring index sets before rows are legal.
  Our measured `index-space` blocker (3016 `\sum` occurrences in the payload, **697 with no index at all**,
  2946 with no numeric lower bound) is exactly what a declared set prevents; the atlas has no such declaration,
  so the layer must refuse to expand rather than default to 24.
- **OMG DMN (Decision Model and Notation)** — take the ontology: a decision table is a *different* carrier from
  a business-rule equation, with its own hit policy, and conflating them is the modelling error this stand just
  measured at 1477 records. Reject its closure: DMN assumes the decision structure is authored, hand-typed and
  complete, whereas ours must be inferred, and its HIT-policy vocabulary does not express a two-stage recourse
  programme.
- **GraphRAG / ontology-as-product (Palantir)** — reject more sharply than §3 did. Both treat the graph as the
  product; on this atlas the graph is 77.6% echo and the *executable* objects are 8 problem templates with zero
  coefficients. A viewer over welded components renders the category error instead of exposing it.
- **Bayesian networks / chance-constraint programming** — §3 dismissed probabilistic formalisms because "the
  atlas relations are asserted, not conditional". That dismissal is now half wrong: 657 records are labelled
  stochastic (748 under the spelling fix, §7.4) and `R(a) ≤ R̄` with `R = Σ_s p_s L_s` *is* a conditional
  object — a chance constraint. Take: scenario spaces and CVaR-style risk measures are the semantics those
  forms need. Reject for now: no scenario generator ships, so these records must be reported as
  `scenario enumeration (not shipped)`, which is what the layer does.

## 4. Falsifiable claim

If the atlas ever declares typed relations, the component count must **drop even with name merging disabled** —
because typed links connect components that taxonomy edges do not. This is a test that can be run against real
data: point the layer at a payload with typed links and assert `components(scope="node")` decreases.

**Second falsifiable claim (2026-12-14, §7).** For the decision carrier, identity must be *structural*, not
textual. Test: give the layer two nodes stating the same programme with different coefficients —
`min_x c₁'x s.t. A₁x ≤ b₁` and `min_x c₂'x s.t. A₂x ≤ b₂` — and assert that they yield **one problem schema
with two instances**, while the *equation* component count does **not** merge them into one system. Measured
today on the production atlas, the first half of that holds only by accident of TeX-string equality: the 8 forms
have 1 distinct statement text each (P0: 392 records, 5 distinct rows, **1 distinct text**, 56 nodes — so the
atlas restates the template verbatim and instance identity is invisible in text), and 1477 records enter no
equation component at all. The claim is falsifiable in the other direction too: if a future payload states the
same schema with different *letters* (`min_y q'y s.t. Hy ≤ k`), a text signature will report 2 forms where the
structure says 1 — and `rename-equivalence` of the lifted rows is the test that catches it.

## 5. Known holes and what closing each costs

| hole | cost to close |
|---|---|
| 4.6% non-scalar notation (matrices, `cases`) | a matrix/tensor carrier — a representation project, not a parser fix |
| 93.6% of records are restatements of 183 distinct laws | statement-level dedup with `copies` kept as corroboration |
| no typed links | an atlas-side relation type — a data-model change, not a solver change |
| single-letter placeholders (126 full / 72 subset) | namespacing symbols by node |
| ODE/PDE fragments reduced to algebraic stubs | a dedicated differential fragment channel |
| `underdetermined` verdict | it is a statement about the current bank, not about the world; report it as such |

### 5.1 2026-12-14 — measured corrections to the hole list

Two of the six rows above do not reproduce, and the ordering is wrong now that the carriers are counted.

- **"93.6% of records are restatements of 183 distinct laws"** → the restatement share is **77.6%**
  (6554 of 8450) over **156** distinct statements + 8 problem templates. The 93.6% figure was
  `7782 / 8312`, i.e. it counted decision-problem records as equation restatements. `TZ_V16.md` §10 has the
  exclusive ledger.
- **"single-letter placeholders (126 full / 72 subset)"** → measured **42** single-character names among the
  **398** merged symbols of the production payload (fixture: **31** of 243; inside components 42 / 28 distinct).
  The nearest reproducible larger figure is `merge.counts.generic` = **131** (fixture **64**) — one- and
  two-character *and* generic names, a different quantity. Whatever produced 126/72, it is not the shipped
  counter, so the row now reads: 42 single-character names, 356 symbols shared across nodes, 131 generic.
- **Ordering.** The matrix hole (263 records) is no longer first: the decision carrier is 1477 records and
  8 templates, and the honest "cost to close" for it is not a parser project but the lift contract of
  `TZ_V16.md` §12 — coefficients, domains, index spaces, a data binding. Conversely the *typed links* row
  gained weight: with 2417 node-scoped components against 14 name-scoped ones, name equality is doing all the
  coupling, and no lift can decide whether P2's `F̄` is the same limit as P3's.


## 6. Boundaries of the claim

"Collect every equation and solve" is right as a framing and wrong as a naive instruction: it is right because
determinacy and solvability are component properties; it is wrong the moment one solves "the collection". The
value of the layer is that it makes that distinction visible, measurable, and falsifiable — not that it squeezes
8312 records into one honest system.

## 7. 2026-12-14 — the analogy breaks at the carrier, not at the count

Everything in §1–§2 was written for a corpus whose dominant carrier was assumed to be the equation. Measured,
that assumption is false, and it falsifies the analogy's scope rather than the analogy itself.

### 7.1 What the school-problem analogy covers, and what it cannot

A school problem is exactly one **equation carrier**: unknowns, relations, a determinacy count, propagation to a
fixed value. That structure is sound and it survives the decision layer untouched — it is what
`components → solve → explain` implements, and it is why the analogy was productive.

What it does **not** cover is a carrier whose unknowns are *choices*. Of the 8450 relation records in the France
payload, **1477 (17.5%) across 236 nodes** are one-line optimisation statements, and they collapse into **8
distinct forms**; the equation-only ledger had reported 0. Three properties separate the two carriers:

| | equation | decision problem |
|---|---|---|
| bound symbols | unknowns to be **found** | decisions to be **made**; the atlas also calls them `x, a, u, ΔP, p_it` — the same letters, a different role |
| meaning of its rows | truths that must all hold | a **feasible set**; no row is true or false on its own, and a row may be violated at a price (`ρ Σ ξ`) |
| what "solved" means | values satisfy the relations | an **optimiser run** returns an argmin plus the active set; the determinacy count is not even the right question — P0 is **5 distinct rows restated in 392 records over 56 nodes** (1 distinct TeX text), so "equations ≥ unknowns" describes the atlas here only by accident |
| identity | the statement | the **schema**: instances differ by coefficients, index spaces, domains |
| missing input | values for unknowns | **coefficients, domains, an index space, a data binding** |

Feeding `min(Σ_i c_i P_i)` to the equation graph was therefore not a parser bug but a category error, and the
mechanism was exactly the school-problem reading of the text: a legal scalar tree, whose mentioned symbols got
welded into one component (C0-A grew from 139 distinct statements / 324 symbols to 162 / 348, and two phantom
"systems" `C4-DeltaP_bar`, `C5-Delta_C_i` existed only because their text was a programme). `TZ_V16.md` §3
lists the consequence as an invariant: a decision-problem record never enters the equation graph.

### 7.2 Mathematical-programming taxonomy is the right ontology, and a name is not identity

The 8 forms are not 8 French quirks; they are the standard taxonomy of mathematical programming, each with its
own **solver semantics** and its own complexity regime:

| form in the atlas | class | what the class demands of an engine |
|---|---|---|
| redispatch LP, EV-charging LP, economic dispatch LP | LP | a constraint matrix and a simplex/interior-point run; feasibility is the answer, uniqueness is not |
| MPC / tracking | QP (dynamic) | a **quadratic** cost (`‖y−ȳ‖²_Q + ‖Δu‖²_R`) and a recursion `x_{t+1}=Ax_t+Bu_t+Ed_t`; the time index is part of the object |
| portfolio / capacity selection | MILP | `x_i ∈ {0,1}` — **branching**; a polytope solver returns nonsense on it |
| storage arbitrage, risk-constrained allocation | stochastic | an **expectation over scenarios** or a chance constraint `R(a) ≤ R̄`; the feasible set is defined over a probability space, and `R` is a *functional of* the decision (`R = Σ_s p_s L_s`), which is a nested definition the equation carrier cannot express |
| two-stage recourse | stochastic LP (recourse) | a **nested** programme: `Q(x,s) = min_{y_s} …` is itself an optimisation, so the first-stage decision is bound by one sub-problem **per scenario** — and the payload never says how many scenarios exist (§FINDINGS 7.7: `index-space` blocker) |

The engine consequence is concrete: `SynthOptimize.linprog` / `qpBox` ship, and the layer assigns them to five of
the eight forms (`linprog (needs coefficient matrix)` ×4, `qpBox (needs quadratic form)` ×1); MILP is assigned
`branch and bound (not shipped)` and the two stochastic forms `scenario enumeration (not shipped)`. Nothing is
reported `ready`: measured on the production corpus, the prototype lift returns `structure_ready == false` for
**8 of 8** forms and `run()` resolves for none, and on the fixture the same holds (6 of 6, blockers
`index-space` + `unbound-parameters`, plus `no-decision` for 3 and `nonlinear-rows` for 2). So "one engine away"
is not the finding; "two structural gaps away — an index space and a binding" is.

**Why name-based merging is the wrong identity criterion for this carrier.** The v15/v16 symbol identity is the
name (`\sum_{g\in\mathcal G}` and `\sum_{g\in g}` are one symbol, `TZ_V16.md` §2.1). For equations that is a
defensible, stated assumption; the sensitivity measurement shows its cost (14 name-scoped components vs **2417**
node-scoped ones). For problems it is the wrong *kind* of criterion: two nodes stating

```
min_x  c'x  s.t.  Ax ≤ b        with (c, A, b) = (costs of fleet α, …)
min_x  c'x  s.t.  Ax ≤ b        with (c, A, b) = (costs of fleet β, …)
```

are **one problem schema with two instances**, not one system with 2 rows and 6 duplicated symbols. Merging on
the name (i) invents coupling between α and β that the atlas never declared — which is precisely how C0-A became
one "system" of 879 nodes; (ii) destroys the instance, since a solver must be handed one feasible set at a time;
(iii) makes the count meaningless, because determinacy of a merged union says nothing about either instance. The
correct equivalence relation is **isomorphism of the lifted structure** (same decisions, same row roles, same
index spaces, coefficients allowed to differ), with instances kept as separate objects carrying provenance. The
layer already computes the raw material for it — `copies` (P0: 392, P6: 91) is exactly an instance count — but it
currently keys on a normalised TeX string, which is a *textual* identity, not a structural one. Measured limit of
the shortcut: 8 forms over 1477 records looks like excellent deduplication only because a TeX-string signature
cannot tell two instances apart *even when they should be separate*; the honest statement is "8 templates,
1477 records, instance identity not yet computed".

### 7.3 What "digital twin" means once the decision carrier is in scope

The word is used for two different achievements, and the ladder (`TZ_V16.md` §5) conflates them whenever a model
is structural. Measured now: **0 faithful closed models** (49 faithful distinct statements out of 156; both
"closed" blocks are closed on sketches, `determined_firm == 0`), and `data.verdict == open-loop` —
the production payload ships **0 of 9** declared datasets and **0 of 50** parameters named by the 8 problem forms
resolve to a value; `payload.series` is empty and the 9 ids appear in `declared_missing`. The rows do exist one
level down (France dataset bank: 21 files, 261 series entries, 25 746 points), but not in the payload the stand
reads.

On this atlas a "digital twin" therefore cannot mean *a structure that mirrors the territory*: it must mean a
**counterfactual machine** — `run(problem, data, intervention) → decision`, replayable against history. That
requires, per problem instance: (i) a lifted schema, (ii) coefficients bound to named series, (iii) an index
space whose cardinality someone declared, (iv) a residual measured against observed dispatch. The v16 layer now
names all four gaps and closes none; that is the correct finding, not a shortfall in the framing. The ladder
already refuses the word `twin` without identifiability plus solution evidence — what this section adds is that
for the dominant carrier of the atlas, identifiability is not even the right test: an LP with unbound `c` is
*perfectly identifiable* and *useless*, which is why the new gate must be the data-stage verdict, not `J`.

### 7.4 What this refutes, and what it leaves standing

- Refuted: "the atlas is ~183 statements of one kind; the gap to a system is deduplication and a matrix carrier."
  The gap to a *usable* atlas is carriers first: equation, non-scalar law, decision problem, and (still absent)
  measurement.
- Refuted: "2 determinate systems." That verdict is produced by one-name-per-record statements with an empty
  right-hand side (`FINDINGS_V16.md` §7.6); it is arithmetic about the compiler.
- Stands: the school-problem analogy for the equation carrier, with its numbers (156 distinct, 6554
  restatements, 14 components, sensitivity 2417 vs 14).
- Stands, sharpened: `copies` is a reality signal. 91 nodes restating the storage-arbitrage programme verbatim
  is the strongest evidence in the corpus that a form is *structural* — and simultaneously the strongest evidence
  that statement-level dedup is the wrong unit, since 91 nodes means 91 **instances**.

### 7.5 Reproduction

`/tmp/repro_atlas.js` (line 5) is gone, as every `/tmp` harness is. The figures in this section are reproduced by
the committed checks only, on the two corpora:

```
node tools/atlas-system-check.js                                             # 42 checks, fixture corpus
node tools/atlas-system-check.js /root/projects/france/data/payload/payload.json   # 42 checks, production
node tools/problem-lift-check.js                                             # 21 checks, the lift contract
```

**Corrected 2026-12-14 (late):** this block said 38 checks and 19 modules. Measured in this working tree,
`atlas-system-check.js` has 42 `check(` sites (38 of them committed at `6c13242`, 4 in the working tree) and the
lift adds a 21st module (`assets/synth/problem-lift.js`) plus `optimize.js` to the loader set; the lift gate
itself went 20 → 21 checks between 10:25 and 10:53 as the module grew from 652 to 1045 lines. Use the count the
tree reports at the moment you run it, not the count this document remembered — that is the whole reason the
command line is printed here instead of a result.

and the counterfactuals (un-lifted graph, loose `s t` marker, `\mathbb{E\}` spelling fix) by a `vm` loader that
loads the 19 modules `synthesis.html` loads and patches `BIND_RE`/`ST_RE` in source, as in
`FINDINGS_V16.md` §7.3 — **a module list that must not be retyped by hand**: it is the list in
`tools/atlas-system-check.js`, and a harness that omits the ingest channel produced the 30% defect figure this
document had to retract.

---

## 8. 2026-12-14 (late) — the lifted schema's ontology: what the invented 24 and the truncated ⅓ actually assert

Two defects were measured in the lift today (`FINDINGS_V16.md` §7.9). They matter beyond their blast radius because
each is an *ontological* act performed silently by code: one creates entities, the other destroys reference.

**The index space is where a decision problem lives, and its cardinality is an existence claim.** A Σ over `g`
commits the statement to a determinate plurality of generator instances — min Σ_g c_g x_g s.t. Σ_g x_g ≤ B is a
programme over |G| unknowns or it is nothing. When `ingest-latex` supplies the missing upper bound as `24`
(`FINDINGS_V16.md` §7.9.1: measured in **6 of 8** France forms, 9 index sums; on the fixture 4 of 6) it is not
filling a gap, it is choosing the world the problem is stated about: a 24-generator France, or a 24-hour day,
depending on which letter the author used. The atlas's own metadata contradicts it in the same object
(`provenance.index_spaces: kind "unbounded"`, measured for P2's `g`), which is the system telling with its left
hand that it does not know |G| while its right hand has already fixed it. The rule that follows is not a style
rule: **a lifted schema may carry a cardinality only where the cardinality is declared** (numeric TeX bound,
scenario count, series length). Anything else must remain an open hole, because an invented index space
propagates — 24 phantom columns in a matrix are 24 phantom decisions a minister could be shown being optimised.
This is what `TZ_V16.md` AC12 states as an acceptance criterion, and why it is the first v17 gate.

**A coefficient read wrong turns the answer into a name without a bearer.** `run()` returns
`value 10` for min ⅓x₁ + x₂ s.t. x₁+x₂ ≥ 10, 0≤x₁≤4, 0≤x₂≤9 — the optimum of a *different* problem
(`x₁ + x₂ ≥ 10` on the same rows), because `parseFloat("1/3") = 1` (`FINDINGS_V16.md` §7.9.2; measured again
through the binding path — `min a·x₁ + x₂` with `a` bound to the exact rational `"1/3"` returns `10` where the
truth is `7.3333…`, and with `"2/3"` returns `11` where the truth is `8.6667…`). The `x` is right, the residual check passes,
the status is `optimal`: every honesty marker the layer owns still says success. The number does not refer —
it is the objective value of a programme no one stated. The schema→rows→engine path is thus a chain of
*identity-preserving* translations, and exactness (§12.1 of `TZ_V16.md`) is not numerical hygiene but reference:
if `⅓` may be read as `1`, the "optimal redispatch cost of France" printed by the stand is a symbol pointing at
nothing in France. Refusal (`gap: unbound-parameters`, 8 of 8 France forms) preserves reference by saying
nothing; silent truncation destroys it while saying something confident. Hence AC13 and the two-line gate.

**Three identity levels, and the atlas counts on all three.** The v16 numbers describe a stratified ontology, and
mixing the strata is what produced every wrong headline so far:

| level | what it is | measured count (France) |
|---|---|---|
| token | a relation record, one TeX string in one node | 8450 records, of which 1477 carry a problem |
| type (statement) | a distinct normalised TeX string | 156 equation statements + 8 problem signatures |
| schema (universal) | the lifted structure: decisions, row roles, index spaces — coefficients free | 8 |
| instance | a schema with a declared index space, bound coefficients, domains fixed | **0** |

Name-based merging conflates token with instance; TeX-signature merging (what `problems()` keys on today)
conflates type with schema — better, but still a textual identity. The correct criterion for schema identity is
**structural isomorphism of the lift**; for instance identity it is the binding: P2 (redispatch LP, 260 records
over 26 nodes) is one schema whose instances differ by fleet costs and line limits — today 26 attestations of one
TeX string, no instances.
The honest headline is therefore sharper than "zero faithful closed models": **France is a catalogue of 8
decision schemas with 1477 attestations and zero instances.**

**What this implies for "digital twin".** §7.3 defined the twin as a counterfactual machine,
`run(problem, data, intervention) → decision`, and listed the four required per-instance artefacts. The two
defects above add the fifth, which is not a data gap but a trust condition: *every artefact in the pipeline must
preserve either the value or the name of what is missing.* A twin that invents |G|=24 or reads ⅓ as 1 is worse
than the current open-loop stand, because it passes every check and refers to nothing. Until AC12/AC13 are green
and ≥1 instance exists, the correct use of the word "twin" in any France-facing document is prohibited by
measurement (`data.verdict == open-loop`), and the atlas's real product value is what §7.4 already said in one
line more: **a validated catalogue of the decision forms a French energy system actually runs** — 8 schemas,
ranked, with the coefficients and index spaces each one still owes.
