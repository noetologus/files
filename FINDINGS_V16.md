# FINDINGS_V16 — measured corrections to the v16 delivery docs

Date: 2026-12-14. Method: `assets/synth/atlas-system.js` loaded with the **same module set as
`synthesis.html`** (incl. `assets/ingest/ingest-*.js`), run over the real France payload
`/root/projects/france/data/payload/payload.json` and the shipped subset
`data/fixtures/fr-payload-subset.json`. Every figure below was printed by the layer, not estimated.

## 1. The "30% of formulas are lost" claim was an artefact of the test harness

`AUDIT_V15.md`, `TZ_V16.md` §2 and `RESEARCH_V16.md` §20 quoted ~30% unparsable relations. That number
was produced by a loader that did **not** include the ingest channel, so it measured the bare TeX
fallback, which `synthesis.html` never ships. On the shipped pipeline:

| corpus | relation records | not carried by the scalar engine | of which conversion defects |
|---|---|---|---|
| full France | 8312 | 380 (4.6%) | **0** |
| shipped subset | 453 | 35 (7.7%) | **0** |

> **2026-12-14 superseded by §7** — those corpora predate the decision layer. Measured now: 8450 records,
> 263 non-scalar (3.1%) plus 1477 decision problems lifted out; conversion defects still **0**; subset
> 462 / 21 / 147 / **0**. The point of this section survives untouched: 0 defects, missing *carriers*.

The TeX→expression converter does not have a 30% defect rate. It has a 0% defect rate on this corpus;
what it does not have is a target representation for the 380 relations written in matrix/vector and
piecewise notation.

## 2. Those 380 are a missing *layer*, not a broken *parser* — this was the wrong diagnosis

Every one of the 380 failures shares one cause, `Unexpected character '['`. The text is not malformed
TeX, it is linear algebra:

```
[[Delta_P; Delta_Q]] = [[J11, J12], [J21, J22]] * [[Delta_theta; Delta_V]]   (Newton-Raphson power flow)
```

Forcing that into a scalar expression tree is the wrong repair: it would produce a scalar equation that
*compiles* and *means nothing*. The honest state is: the scalar engine has no matrix carrier, so these
relations are counted as **coverage** (`quality.non_scalar`), reported as "need a matrix layer", kept out
of the conversion-defect ledger (`failures.list`), and left in the bank so nothing is silently dropped.
The corresponding product work is a matrix/tensor layer (§5), not a converter patch.

2026-12-14 correction (§7.3): after the decision layer the family is **263 records (3.1%)**, not 380. The
117 that left are exactly two problem statements whose norm bars looked like matrix syntax to the scalar engine:
the storage-arbitrage form `\max_{u_t}\ … -c^{deg}\sum_t|u_t|\ s.t.\ …` (91 records) and the MPC form
`\min_{u_{0|T}}\sum_t[\|y_t-\bar y\|_Q^2+\|\Delta u_t\|_R^2]\ s.t.\ …` (26 records) — 91 + 26 = 117, and 36
further records were pure identities. So the matrix carrier is a *smaller* problem than §2 claimed (263, not 380)
and a *different* one: none of the 117 needed a matrix layer, they needed the decision-problem carrier. The
diagnosis in this section stands; its size and its purity do not.

## 3. The bank is 96% echo: 8312 records hold 183 distinct statements

Measured on the full France payload:

| | records | distinct statements | restatements |
|---|---|---|---|
| full France | 8312 | 183 | 7782 (93.6%) |
| shipped subset | 453 | 102 | 317 (70.0%) |

Worst case observed: `|y_t| = a + (b*t) + (epsilon_t)` appears 231 times, once per day-node of the same
trend family. Consequences, both directions:

- **Before the fix the layer lied.** `ModelGraph` counted copies as constraints, so a block holding one
  equation repeated 231× over 6 symbols was reported **overdetermined** — a model that is over-constrained
  and contradictory when it is merely duplicated. The full corpus read 11 overdetermined / 4
  underdetermined / 0 determined; the same corpus after collapsing restatements reads **13 underdetermined
  / 2 determined / 0 overdetermined**. The headline verdict of the product was inverted by a counting bug.
- **Multiplicity is evidence, and is now preserved.** Each distinct statement carries `copies`
  (`top_restatement`), so "the same law asserted by 231 nodes" is available as a corroboration signal —
  the opposite of overdetermination. Nothing was deduped away; the count moved from constraints to
  witnesses.

`quality.distinct + quality.restatements == components.counts.relations_joined` is asserted (check 17)
so the two buckets cannot silently double-count or lose relations.

> **2026-12-14 — superseded by §7; the sentence above does not hold.** Reproduced against the 8312-record
> corpus with the pre-decision-layer code: the *exclusive* join rule gives **180 distinct / 7716 restatements**,
> and only the non-exclusive one — where a record may be both "joined" and non-scalar/unparsable — reproduces the
> published **183 / 7782**. Under that rule the buckets sum to **8381 against 8312 records: 69 records counted
> twice** — measured as +3 distinct and +66 restatements (180 → 183, 7716 → 7782), and every one of the 69 is
> simultaneously inside a component and flagged non-scalar or unparsable (sample
> `NB2026311/eq-nb2026311-0-0`: `non_scalar=true, parse_error=true`). So the two-bucket identity was satisfiable
> while double counting, and the check enforced nothing. Replacement: the seven-bucket law of `TZ_V16.md` §10,
> asserted exclusive (check 18).

## 4. What the corrected numbers mean for the task statement

The school-problem analogy in the original request — "collect every equation, solve the system" — assumes
the pile of fragments is *redundant* and the job is to find the consistent core. On this atlas the
opposite holds: the fragments are *under-specified and repeated*. There is no big system to solve hiding
in 8312 records; there are ~183 distinct statements over ~400 symbols, of which 2 blocks are closed and
13 are open. The value of the stand is therefore **not** "solve the big system"; it is:

1. show the true size of the system (183, not 8312) — dedup as an ontological act;
2. show what is missing to close a block (4 of 15 blocks name their free variables — those are the
   actionable holes in the atlas, e.g. `AEP` needs 4 more inputs, `CV_c` needs 1);
3. show that cross-node coupling is an *assumption* (183 statements over 15 blocks instead of 2640
   isolated ones — the atlas's physics comes from name equality, not from declared relations);
4. refuse to call a duplicated equation a contradiction.

## 5. Ranked work list produced by the corrected audit

| # | work | why now | cost |
|---|---|---|---|
| 1 | **Matrix/vector carrier** for the 380 non-scalar relations (Newton-Raphson Jacobians, `[[J]]·[Δx] = [Δy]`, piecewise `cases`) | it is 100% of the coverage gap and the single most load-bearing equation family of the France/RTE atlas (DC/AC power flow). Without it the stand cannot state the physics of the grid, only its statistics | M |
| 2 | **Corroboration ranking** — use `copies` to rank laws (231× restated = structural, 1× = local heuristic) | free data, already computed; turns dedup loss into a trust signal | S |
| 3 | **Free-variable closure list** per open block, exported as questions to the atlas owner | 4 blocks already name their free variables; this is the shortest path from diagnosis to new data | S |
| 4 | **Unit-aware identity of statements** (two distinct statements that differ only by units are one law in two scalings) | `merge.counts.splits == 0` today means units never contradict, which is suspicious rather than good | M |
| 5 | Typed cross-node links (taxonomy ≠ physics) | unchanged from TZ_V16 §5; still the ontological gap | L |

Items 2 and 3 are already visible in the panel after this commit; 1 and 4 are the next release.

### 5.1 2026-12-14 — the list reordered itself once the carriers were counted

The audit that produced the table above counted the wrong thing, so the ranking is stale. Measured shares of the
8450 production records: decision-problem rows **1477 (17.5%)**, non-scalar **263 (3.1%)**, faithful distinct
statements **49 (0.58%)**. Item 1 (matrix carrier) dropped from "100% of the coverage gap" to *a third* of it, and
two new items dominate it:

| # | work | why now | cost |
|---|---|---|---|
| 1 | **Problem lift + data binding** (`min_x … s.t. …` → decisions, coefficient rows, index spaces, domains → `SynthOptimize`) | it is the largest carrier the stand cannot execute (1477 records, 8 forms), the engines already ship (`linprog`, `qpBox`), and `data.verdict == open-loop` says exactly which 50 parameters are missing; the binding half is measurement, not invention (261 series entries / 25 746 points already in the France bank) | M |
| 2 | **Faithfulness as a gate, not a footnote** (107 of 156 distinct statements are sketches; both closed blocks are sketches) | every verdict in the report is currently computed on text the converter mutilated; `determined_firm == 0` is the honest headline | S (done in part: checks 29–31) |
| 3 | Matrix/vector carrier | still 263 records and the load-bearing power-flow family, but now third, not first | M |
| 4 | Typed cross-node links | unchanged: 0 typed links exist, so 14 "systems" remain a naming assumption | L |

Free-variable closure (old item 3) does not reproduce either. Measured per block on the production payload:
**14 of 16** blocks name free symbols before the lift and **12 of 14** after it (only the two sketch-closed
blocks name none); C0-A alone names **177** (180 un-lifted), C1-CV_c 4, C2-Delta_y 2, C3-CAGR 1, C8-E_hh 4,
C13-eta_chain 3. The only reading that yields "4" is *blocks naming at most two free variables on the shipped
fixture* (4 of 8: `S_bar 2, Delta_y 2, I_bar 1, CAGR 1`) — a number with no bearing on the full atlas. So the
closure list is not a short list of actionable questions; naming free variables is the atlas's normal state and
the useful quantity is its **size** (177 in one block), which is why the lift/data stage of §7.7 replaced it as
the next work item.

## 6. Corrections to apply to the other docs

- `TZ_V16.md` §2 table → replace the `unparsable` column with `non_scalar (matrix)` + `conversion defects`,
  and add `distinct statements`; the 10804/692 relation counts belong to the bare channel, the shipped
  channel yields 8312/453.
- `RESEARCH_V16.md` §"30% unparsable LaTeX" → replace with "0% conversion defects, 4.6% non-scalar,
  96% restatements"; the "operator-aware TeX subset (a parser project)" line must become "a matrix
  layer (a representation project)".
- `AUDIT_V15.md` → the defect attributed to the v15 converter is reclassified; what v15 actually lacked
  is a matrix carrier and a dedup rule.

Both lines above are superseded by §7 for the percentages: after the decision layer the shipped channel reads
**3.1% non-scalar (263/8450)** and **77.6% restatements**, with 17.5% of records lifted as decision problems.

## 7. The decisive finding: the atlas is a bank of DECISION PROBLEMS, not of equations

Date: 2026-12-14. Code: `assets/synth/atlas-system.js` @ 6c13242 (`problems()` + `data()`),
`assets/ingest/ingest-latex.js` @ 6a1037a (`s.t.` is punctuation, an optimisation statement splits into rows).
Method: the same `vm` loader as `tools/atlas-system-check.js` (all 19 shipped modules incl. the ingest channel),
run over `/root/projects/france/data/payload/payload.json` (2 722 732 B, md5 `c8bb2078…`,
`meta.generated 2026-12-14 07:33 UTC`) and `data/fixtures/fr-payload-subset.json` (md5 `463eef14…`).
Both corpora are reproduced below because the two commits moved different numbers, and conflating them is how
the 1339-vs-1477 confusion was created in the first place.

### 7.1 What is in the atlas

Of **8450** relation records in the production payload, **1477 (17.5%) across 236 nodes** are one-line
optimisation statements — `min/max_{decision} objective s.t. constraint1, constraint2, …` — and they collapse
into exactly **8 distinct problem forms**. On the pre-split converter the same atlas reads 8312 records /
1339 problems (16.1%) / the same 8 forms / the same 236 nodes; the +138 records and +138 problems are rows that
the new converter surfaces from inside a statement, not new statements.

| id | form | class (shipped) | records → nodes | objectives / constraints rows |
|---|---|---|---|---|
| P0 | two-stage stochastic programme: `min_x c'x + Σ_s p_s Q(x,s)`, `Q(x,s)=min_{y_s} q_s'y_s s.t. A_s y_s = b_s − G_s x, y_s ≤ ȳ` | stochastic LP | 392 → 56 | 280 / 112 |
| P1 | risk-constrained allocation: `min_a Σ_i c_i a_i s.t. R(a) ≤ R̄`, `R = Σ_s p_s L_s` | stochastic LP | 265 → 53 | 159 / 106 |
| P2 | redispatch LP: `min_{ΔP} Σ_g c_g ΔP_t s.t. Σ_g ΔP = ΔP_imb, −F̄ ≤ ΦΔP ≤ F̄`, bounds | LP | 260 → 26 | 52 / 208 |
| P3 | economic dispatch: `min Σ_g c_g(P) s.t. balance, V̲ ≤ V ≤ V̄, \|P_ij\| ≤ P̄_ij` | LP | 182 → 26 | 78 / 104 |
| P4 | EV charging: `min_{p_it} Σ λ_t p s.t. SOC(T_dep) ≥ SOC̲, 0 ≤ p ≤ p̄, Σ_{i∈f} p ≤ P̄_f(t)` | LP | 135 → 15 | 15 / 120 |
| P5 | knapsack: `max_x Σ_i m_i x_i s.t. Σ_i b_i x_i ≤ B, x_i ∈ {0,1}` | MILP | 126 → 18 | 90 / 36 |
| P6 | storage arbitrage: `max_u E[Σ_t λ_t(u^dis − u^ch)] − c_deg Σ_t\|u_t\| s.t. SOC̲ ≤ SOC ≤ s̄, \|u_t\| ≤ ū` | **LP** (7.5) | 91 → 91 | 91 / 0 |
| P7 | MPC / QP: `min_u Σ_t ‖y−ȳ‖²_Q + ‖Δu‖²_R + ρΣξ s.t. x_{t+1}=Ax_t+Bu_t+Ed_t, g(x,u) ≤ ξ` | QP (dynamic) | 26 → 26 | 26 / 0 |

By class as shipped: stochastic LP **657**, LP **668**, MILP **126**, QP (dynamic) **26**. The pre-split ledger
names the same 8 forms over the same nodes (two-stage 392/56, redispatch 234/26, risk 212/53, dispatch 156/26,
EV 120/15, knapsack 108/18, storage 91/91, MPC 26/26) with classes stochastic LP 604 / LP 601 / MILP 108 /
QP 26 — and ranks redispatch above risk, whereas the split rows push risk (265) just past redispatch (260).
Ranking is therefore a function of how a statement is *converted*, not of what it *means*: another reason
`TZ_V16.md` §9.1 forbids quoting the ladder as a taxonomy.

Shipped fixture: **147 problem records / 462 (31.8%) over 19 nodes, 6 forms** — stochastic LP 56 (the two-stage
programme), LP 87 (redispatch 40, dispatch 28, storage 10, EV 9), QP (dynamic) 4. The knapsack/MILP form is not
in the fixture, so a fixture-only run cannot see the integer branch of the taxonomy.

### 7.2 Defect history: what the layer claimed, why it was wrong, what it claims now

| | before (3b85860 / pre-6fc89b5) | after (6a1037a + 6c13242) |
|---|---|---|
| ontology | every relation record is an equation, constraint, bound or check | closed carrier set incl. `decision-problem` (`TZ_V16.md` §3.1) |
| ledger | `distinct 183 + restated 7782 == joined`, 15 components | `156 + 6554 + 1477 + 263 + 0 + 0 + 0 == 8450`, 14 components, each record in exactly one bucket |
| decision content | 0 problems reported | 8 forms, 1477 records, 236 nodes, ranked, each with `engine` + `needs` |
| graph effect | `min(Σ_i c_i P_i)` compiled to a legal expression tree and entered the equation graph | a problem record never enters the graph (check 19) |
| verdict | "2 determinate systems" | 2 closed blocks, **0 faithful** (`determined_firm == 0`, §7.6) |
| data claim | `data` absent; twin reachable from structure in principle | `data.verdict == open-loop`: 0 of 9 declared datasets shipped, 0 of 50 problem parameters resolve (§7.7) |

Why it was wrong, mechanically: an optimisation statement is a different ontological object from an equation.
Its bound symbols are **choices**, its rows delimit a **feasible set**, and its solution is an **optimiser run**,
not constraint propagation. The old code compiled `min(sum(i, c_i*P_i))` into a valid scalar tree, so nothing
flagged it; the union-find step then welded every symbol that statement mentions (`c_i, P_i, i, λ_t, SOC, …`)
into one component and each of its rows was counted as an independent constraint. Measured cost of that single
misclassification on the production payload: one component (C0-A) inflated from **139 distinct statements /
5766 records / 324 symbols / 879 nodes** to **162 / 6811 / 348 / 922**; two components existed *only* because of
problem text (`C4-DeltaP_bar` 208 records / 5 symbols, `C5-Delta_C_i` 71 records) and disappear under the lift,
so the atlas appeared to hold 16 "systems" where it holds 14 plus 8 programmes; and 36 records that are pure
identities were swept into the same buckets (380 → 263 non-scalar, 36 → 0 pure checks).

The accounting-law claim also needs its history corrected. The pre-lift buckets did not merely misclassify —
they double counted (banner in §3). Measured with the pre-lift code over the 8312-record corpus:

```
exclusive join rule  : 180 distinct + 7716 restated + 380 non_scalar + 36 pure = 8312  ✓ closes
non-exclusive (the published state): 183 + 7782 + 380 + 36 = 8381  ✗ 69 records twice
```

`components.counts.relations_joined` counted *distinct statements that joined a component*, so a matrix relation
inside a component was added to both `relations_distinct` and `relations_non_scalar`. Those 69 records include
`N33366e4cce/eq-n33366e4cce-2-0`, `NB2026311/eq-nb2026311-0-0`, `NB2026311/eq-nb2026311-1-0` (each
`non_scalar=1` **and** `parse_error=1` **and** inside a component). The replacement rule is exclusive by
construction: an unparsable, non-scalar or decision-problem record returns **before** the union step and is
therefore in exactly one bucket (`atlas-system.js:341–343` returns before the union step at 364–366), and check 18 asserts the seven-term identity.

### 7.3 Measured effect of the fix (production payload, HEAD)

| metric | pre-lift | post-lift | source |
|---|---|---|---|
| relation records | 8450 | 8450 | `merge.relations.length` |
| decision-problem records | 0 | **1477** | `problems.counts.records` |
| problem forms | 0 | **8** | `problems.counts.problems` |
| nodes carrying ≥1 problem | 0 | **236** | `problems.counts.nodes` |
| components | 16 | **14** | `components.counts.components` |
| distinct statements | 185 | **156** | `counts.relations_distinct` |
| restatements | 7849 | **6554** | `counts.relations_restatements` |
| non-scalar | 380 | **263** | `counts.relations_non_scalar` |
| pure checks | 36 | **0** | `counts.relations_pure_checks` |
| unparsable / unjoined | 0 / 0 | 0 / 0 | `counts.relations_unparsable`, `relations_unjoined` |
| verdicts | 14 under / 2 det | **12 under / 2 det, firm 0** | `counts.by_verdict`, `determined_firm` |
| faithful distinct statements | 49 | 49 | `counts.relations_faithful` (unchanged: problems never were faithful) |

Ledger decomposition (the 1477 lifted records leave the equation buckets 1:1): distinct −29, restatements −1295,
non-scalar −117, pure checks −36 → Σ = −1477. `components_before` vs the lifted graph is not a report field; the
un-lifted column above is a counterfactual, reproduced by replacing `BIND_RE`/`ST_RE` with a never-matching
pattern (`/tmp/aeos_probe_v16/datastage.js`, run "LIVE full disable").

Fixture: components 9 → 8, distinct 104 → 83, restatements 323 → 211, non-scalar 35 → 21, problems 0 → 147;
with the pre-split converter the same fixture reads 453 records / 138 problems / 101 distinct / 317 restatements,
which is the origin of the "138 records" figure in the tasking.

### 7.4 Recognition: the boundary is measured, not assumed

`classifyProblem(tex)` requires **both** markers. Population of the production corpus, measured:

| test | records |
|---|---|
| relation records | 8450 |
| carry a binder (`\min \max \sup \inf \arg\min \arg\max`, or ASCII `min_`/`max_` + subscript) | 2895 |
| carry a constraint marker (`s.t.` with dots, `\text{…s.t.…}`, `subject to`, `such that`) | 1477 |
| carry both → lifted as problems | **1477** |
| binder only → stay in the equation graph | 1418 (16 distinct texts) |

The 1418 binder-only records are the reason a binder alone cannot be the test: they use min/max as *functions*,
e.g. `Δy_t = y_t − y_{t−1}, t* = arg max_t |Δy_t − Δȳ|` (462 records),
`λ = arg min_{P_g} Σ_g c_g(P_g) ⇒ c_g'(P*_g) = λ + Σ_ℓ μ_ℓ …` (273),
`p̄^DER_k = min{ min_{ℓ∈Ω(k)} ΔV̄_ℓ/(∂V_ℓ/∂p), … }` (147),
`HC(t) = min_{c∈C}(x_c^max − x_c(t))/a_c, E[HC] = ∫ HC(t) f(t) dt` (98). An equation that merely uses `min()` is
not a problem, and the count of such laws (16 distinct texts, 1418 copies) is the size of the error a
binder-only test would have made.

Two regressions were measured out of the first draft of the marker test:

- **Loose `s\.?\s*t\.?`** → 1500 problems and **9 forms** on the production payload (LP 691 instead of 668, 259
  problem nodes instead of 236). The 23 extra records are one text repeated: 
  `\kappa^{\ast}_{g}=\max_{p<q\in g}\dfrac{|E_p\cap E_q|}{|E_p\cup E_q|}` — "st" matched inside `\ast_{g}` and a
  joint-coverage identity became a decision problem. This is the origin of the "1500 / 9 forms" probe reading: it
  is not a different payload, it is the loose marker. Fixed by requiring the dots or the whole phrase.
- **TeX-only binder** (the original `BIND_RE`) → the ASCII `min_x … s.t. …` spelling pasted into the studio was
  not recognised at all and entered the equation graph. Fixed by the ASCII alternative, which insists on a
  subscript letter so that prose ("the min of the fleet") cannot bind.

### 7.5 Classifier gap: `\mathbb{E}` records are labelled LP

The stochastic test is `/\\mathbb\{E\\}|\\E\\\[|\\sum_\{s\\s*\\in|scenario|p_s\b/` — the expectation branch
demands the *escaped-brace* form `\mathbb{E\}`. Measured on the production payload: **0** records spell it that
way, while **223** records write plain `\mathbb{E}` — of which **91 are decision-problem records**, all from one
form. That form is P6, storage arbitrage
`\max_{u_t}\ \mathbb{E}[\sum_t \lambda_t(u^{dis}_t-u^{ch}_t)] - c^{deg}\sum_t|u_t|\ s.t.\ …`, an expectation of a
random profit under SOC bounds: shipped as **LP**, correct class stochastic (it survives only because `\sum_t`
and `p_s` do not match either branch). With that single escape fixed the split becomes stochastic LP **748** /
LP **577** (657 + 91, 668 − 91); records, forms, nodes, components, distinct, restatements and the ledger are
unchanged, which is what makes the defect cheap to fix and expensive to ignore.
Not patched in this commit: the class ladder is the right place for a structural test (an objective mentioning an
expectation or a chance constraint is stochastic whatever the spelling), and a regex tweak on the surface text
would just move the bug. Tracked in `TZ_V16.md` §9.1.

### 7.6 Faithfulness: 49 of 156, and both closed blocks are sketches

Measured with the decision layer in place (production payload): of **156** distinct statements only **49**
reached the engine unchanged (31.4%); **107** are sketches — the bank verdict is `spec_only`, meaning the
TeX→expression translation dropped or guessed something (a swallowed norm, a flattened subscript, a dropped text
run, an unknown command). Bank verdict distribution over 8450 records: **spec_only 5830, embedded 2388,
rejected 232** (over the pre-split 8312: 5692 / 2388 / 232 — `embedded` and `rejected` did not move, which is
the expected signature: splitting rows added sketches, not faith).

The two blocks whose arithmetic balances are both closed on sketches:

| block | distinct | faithful | records | nodes | verdict | `trust` |
|---|---|---|---|---|---|---|
| C7-T_rep | 1 | **0** | 33 | 33 | determined | 0 |
| C9-S_N | 1 | **0** | 24 | 24 | determined | 0 |
| C0-A (largest) | 139 | 45 | 5766 | 879 | underdetermined | 0.324 |
| C1-CV_c | 2 | 0 | 260 | 130 | underdetermined | 0 |

Why they balance at all: their single "distinct statement" per block is a record with **`op=""`, `lhs="T_rep"`,
`rhs=""`** — the converter kept the name of the quantity and lost both sides of the assertion
(`reasons: expr.incomplete, latex.char_dropped, latex.implication_split, latex.integral, latex.sum_index,
latex.unknown_command`; the raw TeX is a 168-char `\sim`/integral statement truncated at `\Pr\`). One unknown,
one equation, "square system" → `determined`. It is arithmetic about the compiler's loss profile.

Honest headline, and it is now the acceptance bar (`TZ_V16.md` §11, AC10): the atlas contains **1 bank,
156 distinct statements, 8 decision-problem forms, 0 faithful closed models**; 156 distinct statements + 8 forms
= 164 model objects = **1.94%** of the 8450 records, echo 98.2%.

### 7.7 What the fix exposed: the missing layer is a lift plus a binding, and the payload ships no numbers

The lift half exists in the working tree (`assets/synth/problem-lift.js`, uncommitted, `U.ProblemLift.lift /
bind / run / explain`) and is **not** shipped: `python3 tools/package.py --check` fails with
`[FAIL] modules no shipped page loads: assets/synth/problem-lift.js`. **Superseded the same day (§7.9 below):**
by 10:25 the module is referenced by `synthesis.html` (`?v=160`) and
`u3ve-synthesis-standalone.html` and entered in `assets-manifest.json`; the module was edited twice more after
that (1045 lines / 63 939 B, sha `463d61c3…`, manifest refreshed at 10:54) and `package.py --check` passes.
Tracked in git since `1ca3f53` (11:11). Measured against the 8 production forms:
**`structure_ready == false` for 8 of 8**; `bind({})` resolves nothing for 8 of 8 —
**missing 10 / 17 / 15 / 16 / 13 / 5 / 17 / 18** and **holes 5 / 2 / 17 / 0 / 0 / 0 / 9 / 0** for P0…P7
(`missing` = parameter names with no value, `holes` = per-row coefficient slots still open, so P2 shows 15 names
but 17 holes and P6 17 names with 9 holes), and `run()` resolves for **0 of 8** (fixture: 0 of 6), every refusal
carrying the gap `unbound-parameters`. The earlier text in this section read "bind({}) fails for 8 of 8 with
3–15 unresolved parameters each (P0 10, P1 9, P2 6, P3 9, P4 10, P5 3, P6 11, P7 15)"; those twelve numbers were
taken from a pre-`6a1037a` converter run and none of them reproduces at HEAD. Three named gap families:

- `index-space` (8 of 8 forms): `\sum_g`, `\sum_{t=0}^{T}`, `\sum_{s\in\mathcal S}` are three different claims and
  only a fully numeric one is expandable. Measured on the payload's math items (`node.math[].items[].tex`, 2943
  items): **3016 `\sum` occurrences — 697 with no subscript at all, 2249 with a subscript and no upper bound, 70
  with both bounds written, and 0 of those 70 numeric at both ends** (the shapes are `t=0..n` ×40, `t=0..T` ×26,
  `i=1..n` ×4). Across the 8450 relation records: 9137 occurrences, 154 bound pairs, **0 expandable**; inside the
  8 distinct problem statements: 17 occurrences, 1 bound pair, 0 numeric. "70 expandable as written" was the
  claim this corrects — 70 is the count of *written bound pairs*, none of which is finite.
  The reader's `24` default would invent 24 hours for a sum over generators, and §7.9 shows it already does.
- `no-decision` (4 of 8: P3, P4, P5, P7): the leading binder never survives to the rows, so nothing is declared
  a choice. "P3–P7" was wrong — P6 declares `u_t` and is not affected.
- `nonlinear-rows` (3 of 8: P3, P5, P6): a norm, an absolute value or a ratio reaches the row, so the class is
  not an LP as stated even with every coefficient supplied.

The binding half is now shipped (`analyze().data`, 6c13242) and it corrects the tasking premise. Measured:

| corpus | nodes w/ math | nodes declaring `ds` | datasets declared | datasets shipped | series rows | problem parameters | with value | reachable | verdict |
|---|---|---|---|---|---|---|---|---|---|
| full France | 1010 | 11 | 9 | **0** | **0** | 50 | **0** | **0** | `open-loop` |
| shipped fixture | 47 | 7 | 9 | 9 | 21 | 35 | **0** | **0** | `open-loop` |

The fixture row previously read `2 (5.7%) / partial`, which was the substring artefact corrected in §24; the
`parameters_suggestive` count is 2 (`s`, `t`, index letters) and suggestions cannot move the verdict.

There is **no `data/payload/heavy` directory in stand1** and `payload.series` in the production payload is an
empty dict (measured: 0 keys, both at `meta.generated 2026-12-14 07:33 UTC` and at `10:15 UTC`);
the 9 ids declared by 11 nodes (`rte-fr-actual-generation-mix`, `rte-fr-physical-flows`,
`climate-fr-occitanie`, …) are listed verbatim in `data.declared_missing`. **Corrected 2026-12-14 (late):** the
sentence above this one denied that any `data/payload/heavy` existed. In France it does exist — it was created at
10:41 during this audit: `/root/projects/france/data/payload/heavy/0.js` (907 257 B) defines
`window.__HV` with **184 node ids**, each carrying only `dossier` / `math` / `prob` (**521 math items**), and
**0 series fields**; `/root/projects/france/data/payload/hm.json` is 184 keys **all valued 0**. The host copy
`/var/www/energyholland3/data/heavy` holds **190 chunk files → 61 010 nodes, 91 144 math items, 0 series**
(`heavy.meta.json`: `files 190, bytes 597 274`). So the heavy channel is a **text** channel, not a numbers
channel — it cannot supply the coefficients the lift needs, and the brief's "France payload has real hourly
series (data/payload/heavy chunks, 83 series, 21 datasets)" is half true: the 21-dataset figure matches the
dataset bank, the 83-series figure **does not reproduce anywhere** (no series in `payload.json`, in `hm.json`, in
`heavy/0.js` or in the 190 host chunks; the bank has 261 series entries, the fixture 21). The real hourly rows
live one level
down, in the France dataset bank: measured `/root/projects/france/data/bank/datasets/*.json` = **21 files,
261 series entries (192 distinct ids), all 261 carrying points, 25 746 points total** (13 climate files × 3
series = 39, 8 RTE files = 222: 179 `rte-fr-installed-capacity-per-unit`, 14 `rte-fr-physical-flows`,
13 `rte-fr-actual-generation-per-type`, 9 `rte-fr-actual-generation-mix`, 4 `rte-fr-ecowatt-signals`, 1 each
`consolidated-power-consumption` / `installed-capacity-per-type` / `water-reserves`). The fixture's 21 `series`
entries are those 21 files' *headers*, values included (446 of them), which is exactly why
the fixture is still `open-loop` and never `twin`. Consequence: the coefficient supply problem is a **copying
and naming** problem (bind bank datasets into the payload, then map `c_g`/`F̄`/`Φ` to fields), not a data-vacuum
problem; and until it is done, no "digital twin of France" claim survives `data.verdict == open-loop`.

### 7.8 Numbers in the tasking that did not reproduce (use the measured ones)

| as tasked | measured | note |
|---|---|---|
| 8312 records / 1339 problems (16.1%) / 236 nodes | **8450 / 1477 (17.5%) / 236** | 8312/1339 is the pre-6a1037a converter on the same atlas; verified by loading `ingest-latex.js` @ 3b85860 (`md5 1d8677a0…`) — it reproduces 8312/1339 exactly |
| stochastic LP 604 / LP 601 / MILP 108 / QP 26 | **657 / 668 / 126 / 26** | same cause: rows added by the split change `p_s`/`scenario` mention counts per record |
| 234→26 redispatch, 212→53 risk, 156→26 dispatch, 120→15 EV, 108→18 knapsack | **260→26, 265→53, 182→26, 135→15, 126→18** | +11, +53, +26, +15, +18 rows; the node counts are unchanged |
| 392→56 two-stage, 91→91 storage, 26→26 MPC | **392→56, 91→91, 26→26** | reproduce exactly |
| 110 sketches | **107** | 156 − 49 |
| C8-T_rep, S_N determined blocks | **C7-T_rep (33 nodes), C9-S_N (24 nodes)** | ids renumber after the lift; both `faithful 0`, `trust 0` as claimed |
| components 15 → 14 | **16 → 14** at HEAD, **15 → 14** on the 8312 ledger | both true, different converter revisions |
| distinct 183 → 156 | **185 → 156** at HEAD; **183** only under the non-exclusive join (§7.2) | 183 also double counts 69 records |
| restatements 7782 → 6554 | **7849 → 6554** at HEAD (7782/7716 on the pre-split corpus) | |
| non-scalar 380 → 263 | **380 → 263** | reproduces |
| "156 + 6554 + 1339 + 263 + 0 + 0 + 0 = 8312" | true only with the pre-split converter; at HEAD **156 + 6554 + 1477 + 263 + 0 + 0 + 0 = 8450** | the law holds in both, the terms moved together |
| fixture: 6 problems / 138 records / 19 nodes, 8 components, 83 / 211 / 21 | **6 / 147 / 19** (462 records); 138 belongs to the pre-split ledger (453 records) | components, distinct, restatements, non-scalar reproduce exactly |
| spec_only 5692 / embedded 2388 / rejected 232 | **5830 / 2388 / 232** at HEAD | 5692 is the pre-split ledger |
| "France payload has real hourly series (data/payload/heavy chunks, 83 series, 21 datasets)" | **`data/payload/heavy` exists in France (created 10:41, 184 ids) but carries 0 series; `payload.series` empty; the bank has 21 dataset files / 261 series entries / 25 746 points** | §7.7 |
| "83 series" | **does not reproduce anywhere.** `payload.series` 0, `hm.json` 184 keys all 0, `heavy/0.js` 184 nodes × (`dossier`,`math`,`prob`) and no series field, host `/var/www/energyholland3/data/heavy` 190 chunks → 61 010 nodes / 91 144 items / **0 series**; the closest real figures are 261 (bank) and 21 (fixture) | §7.7 |
| "bind({}) fails for 8 of 8 with 3–15 unresolved parameters (P0 10, P1 9, P2 6, P3 9, P4 10, P5 3, P6 11, P7 15)" | **missing 10 / 17 / 15 / 16 / 13 / 5 / 17 / 18, holes 5 / 2 / 17 / 0 / 0 / 0 / 9 / 0** (P0…P7) | own §7.7, corrected in place; the old twelve numbers do not reproduce at HEAD |
| "index-space: 2946 sums with no numeric lower bound, 70 expandable as written" | **0 expandable as written.** Of 3016 `\sum` occurrences in 2943 math items: 697 bare, 2249 subscript-only, 70 with a written bound pair, and **none** of the 70 numeric at both ends (`t=0..n` 40, `t=0..T` 26, `i=1..n` 4). Across 8450 records: 9137 / 154 / 0 | own §7.7, corrected in place |
| "no-decision: for P3–P7 the binder never survives" | **P3, P4, P5, P7** (4 of 8). P6 declares `u_t` | own §7.7 |
| "there is no `data/payload/heavy` directory" | true of stand1, false of France since 10:41 | §7.7 |
| fixture `reachable 2 / partial / 5.7%`, "fixture `points` arrays are empty" | **0 / `open-loop` / 0**, and the fixture rows hold 446 values | §7.7, §24 |
| `run()` "resolves for none" | **0 of 8** on France, **0 of 6** on the fixture, always with `gap: unbound-parameters`; with every P2 parameter bound by hand it still refuses, `gap: no-optimisable-objective` | §7.9 |
| `PROBLEM-LIFT CHECK PASSED · 20 checks` (then 21) proves the value path | it does not: no check binds a fraction and reads a value | §7.9 |
| `assets/synth/problem-lift.js` "is not shipped, `package.py --check` fails" | shipped to browser + manifest at 10:25; `PACKAGE CHECK PASSED · 94 js modules, 4 artifacts fresh`; untracked until `1ca3f53` (11:11), tracked now | §7.9 |
| `atlas-system-check.js` 38 checks / `kernel-check.js` 28 | **42 / 31** in this working tree (38 / 28 committed at `6c13242`); AC1b passes on the production payload at 42 | §7.9, `TZ_V16.md` §7–§8 |

---

### 7.9 The lift itself is the next defect site: an invented 24 and a truncated 1/3 (measured 2026-12-14, late)

Measured at HEAD of this worktree (`6c13242` + working tree), production payload, `tools/problem-lift-check.js`
green. Three findings, each reproducible on a synthetic statement, so none of them is a France data problem.
This is the defect history of a layer that has only ever been reported as refusing — the refusals were honest,
the two things below are not.

**7.9.1 The reader's default bound reaches the schema (6 of 8 forms).** `assets/ingest/ingest-latex.js:617`
writes `hiNode = boundNode(hiTxt || "24", "24", ctx)` for a sum that has a subscript but no superscript, and
`U.ProblemLift.lift` copies that literal into `schema.index_sums[].to`. Measured per form (`to === "24"` /
total index sums): P0 0/1, **P1 2/3, P2 1/1, P3 2/2, P4 1/2, P5 2/2, P6 1/1**, P7 0/1 — **9 invented cardinalities
across 6 of 8 forms**; on the shipped fixture 4 of 6 forms carry one. The same schema simultaneously reports the
truth: P2's `provenance.index_spaces` says `{index:"g", kind:"unbounded", needs:"the count of g"}` while its
`index_sums` says `from:"0", to:"24"`. One object declares the generator count unknown, the other has already
chosen it. Today nothing consumes the `24`, because `run()` refuses an `index-sum` objective before it expands a
sum (measured: P2 with **all 15 parameters bound exactly** → `gap: no-optimisable-objective`, "the objective row
is index-sum"), so this is a latent defect, not a live wrong answer. It becomes live with the first statement
whose objective is scalar and whose constraint is indexed — which is exactly the shape of the redispatch form.
Fix shape: `lift` must drop the reader's default bound and let `index_spaces` be the only carrier of cardinality;
`TZ_V16.md` AC12.

**7.9.2 `run()` reads a rational coefficient as its numerator.** `assets/synth/problem-lift.js:910/912/916/918`
build the numeric objective/RHS vectors with `parseFloat(src.numbers[0])` and `parseFloat(bmap[p])`, and
`parseFloat("1/3") === 1`, `parseFloat("8/7") === 8`. The schema keeps the rational as text —
`coeffs.x_1 === "1/3"`, `coeff_src.x_1.numbers === ["1/3"]`, and `bind` reports `exact: true` — so exactness is
lost in the last metre, after every check that could see it. Measured on the gate's own problem
`\min_x \frac{1}{3}x_1 + x_2 s.t. x_1+x_2 ≥ 10, 0≤x_1≤4, 0≤x_2≤9`: `run` returns `status optimal`,
`value 10`, `x = [x_1 4, x_2 6]`. The true optimum of the problem **as written** is `4/3 + 6 = 7.3333…`;
`10` is the exact optimum of the *different* problem `min x_1 + x_2` on the same rows. Measured a second time
through the binding path, which is the one that matters because a LaTeX statement carries symbols and not digits:
`\min_x a x_1 + x_2` on the same rows → `a = "1/3"` gives `value 10` (truth `7.3333…`), `a = "2/3"` gives
`value 11` (truth `8/3 + 6 = 8.6667…`). `bind` delivered both as exact rational text with `exact: true`; `run`
read them as `1` and `2`. In both cases `x` is the correct argmin — scaling one coefficient does not move that
vertex — so the solution looks alive and only the objective value lies. (An earlier probe of this section used
`\max a x + b y s.t. x+y ≤ 1` with `a = 1/7, b = 1/2` and read `value 1` against a truth of `1/2`. It no longer
reproduces on the 1045-line module for a reason of its own: `y` is now classified as a *parameter* rather than a
decision, so `bind` refuses the call with `missing: ["y"]`. The defect is unchanged, the witness moved.)
A number that is the optimum of an adjacent problem is worse than a refusal, because a refusal is
legible in the report and this is not: it is what a "digital twin" would print.
Why it survived the gate: measured over `tools/problem-lift-check.js` (21 checks), of 12 `pipeline(tex, bindings)`
call sites 11 pass `{}` and the twelfth passes integers (`{ m_i: 1, b_i: 1, B: 3 }`, line 191); the only check
that asserts on `1/3` (`coefficients stay exact rationals`, line 303) inspects `schema.rows[].coeffs` and never
calls `run`; the two live-corpus checks (lines 252 and 314) call `run(bind(schema, {}))` and one of them asserts
`solved === 0` — it is green *because* no arithmetic is reached. So `21 checks, 0 failed` and "the value path is
untested" are both true at once.
Fix shape: multiply through by the denominators (an LP optimum is invariant under a positive scaling of one row,
so a row-scaled exact integer system plus a recorded divisor is enough), or carry rationals into
`SynthOptimize`; and the two-line gate — bind `a = "1/3"`, assert `|value − exact| < 1e-9`. `TZ_V16.md` AC13.

**7.9.3 The engine contract, re-measured for the record.** `U.SynthOptimize.linprog({c,A,b})` **maximises**
`c·x` s.t. `A x ≤ b`, `x ≥ 0`, and returns `{ok, status, x, objective, iterations, phase1}` — the key is
`objective`, not `value`, and there is no `ub` channel: `linprog({c:[1],A:[[1]],b:[5],ub:[2]})` answers `x=5`.
`U.SynthOptimize.qpBox({H,g,lo,hi})` minimises `½xᵀHx+gᵀx` on the box and returns
`{ok, status:"converged", x, objective, iterations}` (`H=2I, g=−2·1` → `x=[1,1]`, `objective −2`). Infeasible and
unbounded are distinguished (`{A:[[1]],b:[−1]}` → `status "infeasible", phase1 1`; `{c:[1],A:[[-1]],b:[0]}` →
`"phase2-unbounded"`), so `run()`'s hint "a missing bound, not a solver fault" on an unbounded answer is
correct — and it is the free-decision split (`x = x⁺ − x⁻`, reported in `assumed[]`) that turns a lost domain
line into an unbounded program, which is the right place for the diagnosis.

**7.9.4 Shipping and gate state, because the docs disagreed — then the repository caught up.**
`assets/synth/problem-lift.js` (1045 lines, 63 939 B, mtime 10:53:51, `sha256 463d61c3…` matching
`assets-manifest.json`) is loaded by `synthesis.html` (`?v=160`) and by
`u3ve-synthesis-standalone.html`, and `tools/gates.sh` runs `node_gate "problem-lift" problem-lift-check.js`
(line 55). When this section was first written the module was **untracked in git**
(`?? assets/synth/problem-lift.js`) — a shipped page referencing a file a fresh clone would not have, while
`package.py --check` regenerated from the working tree and passed anyway. That hole closed at 11:11:
`git log -- assets/synth/problem-lift.js` ends at `1ca3f53` ("problem-lift, optimize: a stage may not accept the
previous stage's output as its own"), `git show HEAD:assets/synth/problem-lift.js | sha256sum` equals the
working-tree hash, and the four extra `atlas-system-check` sites (38 → 42) plus three kernel sites (28 → 31) are
committed at `356db73`/`349861c`. `HEAD` and this tree now agree on 42 / 31 / 21; a clean `6c13242` still reads
38 / 28, which is correct for *that* tree and is why AC1 names both.


---

---

## 24. 2026-12-14 — the binding metric was a measurement artefact, and the missing layer is a declaration

Measured, not inferred:

- The France dataset bank is **not** empty: 21 files, 261 series entries, **0 entries with empty `points`**,
  25 746 points, in both `data/bank/datasets/` and `web/data/bank/datasets/`. The shipped fixture carries
  446 real values across its 21 rows. §12.3's claim that the fixture rows have empty `points` was false.
- Yet the honest binding count for the fixture is **zero**: `parameters_with_value 0`, `parameters_reachable 0`.
  The atlas ships the numbers and never ships *which number answers which symbol*.
- The previously reported `reachable 2` / `partial` / `binding_share 0.057` was produced by a substring test:
  `A_s` normalises to `as`, which occurs inside a dataset title token. `C_i`, `Q`, `SO` matched the same way.
  A heuristic that fires on accidental substrings converts an open loop into an apparently 6% closed one.
- Fix applied in `assets/synth/atlas-system.js` (stage `data`): verdict and `binding_share` follow the
  **exact** count only (parameter equals a dataset id, a declared field name, or a series label). Token
  resemblance is reported separately as `parameters_suggestive` + `suggestions`, and suggestions can never
  raise the verdict.
- Suggestions are now produced by the existing `U.Bindings` evidence engine (v14), not by a second local
  heuristic: `propose`/`decide` rank candidates with reasons, and its rule — *"the node references this
  dataset" is scope evidence, not identity evidence* — is exactly what the atlas needs, because an OPF node
  points at one consumption row while its formulas name `p_t, q_t, s_i, E_i`. A commit happens only through
  the bindings ledger (`applyLedger`/`confirm`), so a human judgement becomes declared evidence once.
- Panel consequence: `atlas-system-ui.js` renders a "parameter → series candidates" table. Without it, the
  honest `open-loop` verdict gives the reader nothing to act on.

Ontological reading. The atlas distinguishes **data** (values exist), **metadata** (values are named and
located) and **semantics** (a value is *the* value of *this* quantity in *this* equation). France has data and
metadata; semantics exists only in the head of whoever wrote `c_g`. No synthesis engine can recover that
layer from text similarity — it must be authored, one declaration per (node, parameter, dataset field).
That single artefact is what turns the atlas from a problem catalogue into a computable twin, and it is
cheaper than any new solver work: v16's engines already refuse to invent it.

## 25. 2026-12-15 — the compiler merged; §6.1b is a fence, and the "334" denominator had a name

`assets/synth/problem.js` + `tools/problem-check.js` are in the tree (`v17/problem-compiler-green`,
1339fba), `node_gate "problem"` runs in `tools/gates.sh`, pages load the compiler before
`atlas-synth.js`. What the merge settled, measured rather than asserted:

- **the parked §6.1b failure (`truth(share >= 0.5)`, FR 0.408) was a wish on both ends.** 0.5 was never
  measured and 0.408 was measured against a *different* denominator than the branch reported. The
  branch's own numbers — 38.0 / 45.8 / 53.6 % of 334 fragments (259 nodes) — reproduce exactly under
  the **loose `s\.?\s*t\.?` marker**, the very recognition defect FINDINGS §7 recorded as fixed: the
  loose marker admits 23 copies of `\kappa^{\ast}_{g}` ("ast" contains "st") and 23 extra nodes, so
  127/334 = 38.0 % while the strict corpus gives the same 127 at 40.8 %. **The compiled set never
  changed; the denominator did.** "53.6 % of the letters mode" is the same artefact: 179/311 = 57.6 %.
  Rule extracted: a yield without the recognition rule that produced its denominator is unfalsifiable.
- **§6.1b is now a regression fence, not a threshold.** Three named modes with their literal sets
  printed on every run — `none` (atlas alone), `derived` (`fr-index-sets.json`, `g`=15 RTE types),
  `letters` (`{c,g,i,j,k,s,t}=1..3` from `problem-index-letters.json`, labelled **FABRICATED** in the
  output and in the file). FR 127/153/179 of 311, NL 6/8/10 of 18, fixture 8/12/16 of 31; spec-rows
  40.0 % / 80.3 % / 79.0 % in FR. Each line prints `FENCE holds (f=N); X points below the ADR §6.1
  ≥ 90 % target — fence is a regression floor, not a waiver`. Floors move only with re-measurement.
- **§8 defects (a) and (b) fixed in the compiler** (comments at the sites; before/after in ADR §8):
  form 4 spec rows 16 → 2 at `|g|=15`; `unsized` for form 3 `g` → `-`; note "none of the 5 row(s)
  survived" → "re-decided after index expansion: 61/61 row(s) read, 0 refused; kind LP"; and the
  138/342 FR index-sum refusals that named no remedy now all name the `indexSets` key (342/342).
- **two new properties gate what the old threshold could not:** §6.1e (720 fragment×mode pairs: no
  supplied set lowers a reading or revokes a kind) and §6.1f (no `sum_expanded` without a supplied
  set; no READ row keeps an unexpanded sum; a sized letter never returns as unsized). These are what
  "never invent a cardinality" becomes when it is executable instead of prose.
