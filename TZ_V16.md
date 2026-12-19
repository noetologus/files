# TZ V16 — the atlas as one system

Status: implemented in v16.0 (layer + two UI panels + gates + delivery).
Base: v15.0. Audit: `AUDIT_V15.md`. Research: `RESEARCH_V16.md`. Report: `REPORT_V15.md`.

## 1. Why

The user's task, as stated: synthesise a mathematical model from the scattered formula fragments the user
supplies, the way a school problem is solved — read the text, build a bank of variables/values and a bank of
relations, solve the system, find a solution. v16 applies this to the ontology of complexity nodes of the
France/Netherlands energy-problem atlas: every node carries free-form LaTeX, and the layer must decide whether
those fragments, taken together, form a system you can solve.

v15 solved one bank. v16 asks the question the school analogy hides: a pile of fragments from many nodes is
not a system until the fragment bank is turned into an equation system, and that transformation has a cost the
layer must report rather than bury.

## 2. Core finding: one merged BANK is not one SYSTEM

Verified in code (`assets/synth/atlas-system.js`, check `tools/atlas-system-check.js`):

- The atlas payload declares links **only** as parent→child taxonomy edges: `{"s","t"}` with no relation type.
  There is no node-to-node physical relation anywhere in the data.
- Cross-node coupling therefore comes only from the assumption that "equal symbol names denote the same
  quantity". The merge step makes that assumption explicit in its report (`merge.assumption`), and the panel
  prints it. The layer never treats name equality as a fact.
- Consequently the number of "systems" in the atlas is a function of the naming assumption, not of physics.

Reproduced with `node /tmp/repro_atlas.js` over `assets/synth/atlas-system.js` (same loader as
`tools/atlas-system-check.js`):

Measured with the same module set `synthesis.html` loads, ingest channel included (see `FINDINGS_V16.md`
for the correction this replaced — an earlier table quoted 30% parse failure from a bare-TeX harness):

| corpus (source) | nodes with relations / total | relation records | distinct statements | restatements | decision problems | symbols (merged) | systems (merged) | systems (name merging off) | non-scalar | conversion defects | 1/2-letter placeholders |
|---|---|---|---|---|---|---|---|---|---|---|---|
| full France `france/data/payload/payload.json` | 1010 / 1810 | 8450 | 156 | 6554 | 1477 recs / 8 forms | 398 | 14 | 2417 | 263 | 0 | 131 |
| shipped `data/fixtures/fr-payload-subset.json` | 47 / 64 | 462 | 83 | 211 | 147 recs / 6 forms | 243 | 8 | 89 | 21 | 0 | 64 |

2026-12-14 correction (decision → reason → consequence): this table used to read 8312 records / 183 distinct /
7782 restatements / 380 non-scalar / 15 systems (full) and 453 / 102 / 317 / 35 / 9 (subset). Two separate
changes moved it, and they must not be conflated. Reason (a): `assets/ingest/ingest-latex.js` at 6a1037a treats
`s.t.` as punctuation, so one-line optimisation statements split into their rows and 138 further relation
records surface from the same TeX (8312 → 8450 full, 453 → 462 subset); measured with the pre-split converter on
the same frozen payload snapshot the record count is still 8312 / 453. Reason (b): the decision-problem carrier
(§3.1) removes 1477 records from the equation graph, which is what turns 185 distinct / 7849 restatements / 380
non-scalar / 16 systems into 156 / 6554 / 263 / 14. Consequence: the un-lifted ledger is *not* a field of the
report — it is a counterfactual, reproduced by loading `atlas-system.js` with `BIND_RE`/`ST_RE` replaced by a
never-matching pattern (probe recorded in `FINDINGS_V16.md` §7.2) — while the two numbers that the report does
carry for the same assumption are `sensitivity.scope_name_components` (14) and
`sensitivity.scope_node_components` (2417). The ledger invariant (§10) and the graph-exclusion invariant (§10)
are enforced by checks 18 and 19; nothing about the old behaviour is asserted any more.

Three readings of that table, in the order the layer prints them:

- **The gap between 14 and 2417 systems is the price of the name-merge assumption.** Cross-node coupling is
  created by naming, not declared by the atlas; both numbers are shown side by side, never merged.
- **The bank is 98.2% echo.** 8450 records hold 156 distinct statements plus 8 decision-problem forms; 6554
  records are copies. Counting records as constraints made `ModelGraph` report blocks as *overdetermined* that
  are merely duplicated, and made one block hold 162 distinct statements welded by the symbols of optimisation
  statements (measured: C0-A reads 139 distinct / 5766 records / 324 symbols / 879 nodes once problems are
  lifted, 162 / 6811 / 348 / 922 when they are not). The headline verdict was inverted by a counting bug, so the
  layer dedupes by (operator, lhs, rhs) and keeps multiplicity as `copies` — corroboration, never a constraint.
- **There are 0 conversion defects.** The converter is not the weak point; the missing carriers are: the matrix
  carrier (263 records after the lift, 380 before it — all one family: Newton-Raphson Jacobians and piecewise
  laws) and the decision-problem lift (§12).

## 3. Entity model

| entity | meaning |
|---|---|
| Fragment | raw text/LaTeX as the user supplies it; keeps provenance (source node, `id`). |
| Relation | one parsed fragment. Kinds: `assignment`, `constraint`, `bound`. An ordered operator (`<`, `<=`, `>`, `>=`) is a `bound` and is never treated as an equality. |
| Symbol | `name`, `unit`, `role`, `value`, `declared-by`, `nodes` (which nodes assert it). |
| Bank | per node; `selfOnly` — a descendant does not inherit its ancestors' relations. |
| System | one connected component of the variable↔relation bipartite graph (union-find). |
| Verdict | `determined` / `underdetermined` / `overdetermined` / `needs-inversion` / `resolved-and-tested`. |
| Evidence | a dataset row, a measurement, or a source URL that a number can be traced to. |

### 3.1 Carriers (normative, added 2026-12-14)

2026-12-14 decision: a relation record is classified into exactly one **carrier**, and the carrier set is
closed: `equation` / `constraint` / `measurement` / `definition` / **`decision-problem`** / `non-scalar law`.
Reason: measured on the France production payload, the dominant carrier of the atlas is not an equation but a
one-line optimisation statement (8450 relation records, 1477 of them decision problems over 236 nodes —
17.5%; on the shipped subset 147/462 = 31.8%). A decision problem is a different ontological object: its bound
symbols are **choices**, its rows delimit a **feasible set**, and its solution is an **optimiser run**, not
constraint propagation. Feeding one to the equation graph welds every symbol it mentions into one component.
Consequence: `decision-problem` is a first-class carrier with its own stage (`problems()`), its own ledger line
and its own lift contract (§12); it is never a row of the equation graph. Every record must land in exactly one
bucket (§10), and the closed carrier set is what makes that summation meaningful.

| carrier | identity test | solved by |
|---|---|---|
| equation | an asserted equality between two scalar expressions | `propagate` / `solver` (substitution) |
| constraint / bound | an ordered relation; never read as an equality | feasibility check, not solution |
| measurement | a symbol with a value plus an evidence source | lookup, no solving |
| definition | a name introduced by the statement itself (`:=`, an assignment of a new symbol) | expansion |
| decision-problem | a binder (`\min \max \sup \inf \arg\min \arg\max`, or `min_`/`max_` in ASCII) **and** a constraint keyword (`s.t.`, `subject to`, `such that`) | an optimiser (`SynthOptimize`), after the lift (§12) |
| non-scalar law | matrix/vector/piecewise notation with no scalar target representation | matrix layer (not shipped) |

2026-12-14 measured census of the carrier set on the production payload (8450 records, exclusive):
`equation` **5977** (70.7%), `decision-problem` **1477** (17.5%), `constraint`/`bound` **996** (11.8%:
`<=` 598, `>=` 256, `>` 140, `<` 2), `non-scalar law` **263** (a flag on records that also fail to parse as
scalars, counted inside the equation/constraint totals by the classifier and carved out by the ledger),
`unparsable` **0**, `pure checks` **0**. The two views reconcile exactly: 5977 + 996 = 6973 =
156 distinct + 6554 restatements + 263 non-scalar, and 6973 + 1477 = 8450 (§10), so the carrier census and the
ledger are the same partition seen by two different tests. Two carriers of the closed set are **empty** and are
listed as normative
placeholders, not as measured buckets: `measurement` (0 of 398 merged symbols carries a value, so nothing in
France is asserted as a measured number — see §12.3, `data.verdict == open-loop`) and `definition` (no record
operator distinguishes it; all 398 symbols are declared by a node, so "definition" collapses into `equation`).
Consequence for v17: either those two carriers acquire an executable identity test (a value with a source URL,
a `:=`-style introducing operator) or they must be removed from the set, because a closed carrier set with two
uninhabitable members makes the accounting law of §10 look more complete than the ontology is.

2026-12-14 decision: recognition requires **both** markers, not one. Reason: measured, 2895 of 8450 records carry
a binder and only 1477 also carry a constraint keyword; the 1418 remaining (16 distinct texts) are laws that use
`min`/`max`/`arg min` as a *function* and are genuine equations — measured biggest examples:
`\Delta y_t = y_t - y_{t-1},\ t^{*}=\arg\max_t|\Delta y_t-\overline{\Delta y}|` (462 records),
`\lambda=\arg\min_{P_g}\sum_g c_g(P_g)\ \Rightarrow\ c_g'(P^{*}_g)=\lambda+\sum_\ell\mu_\ell…` (273),
`\bar p^{DER}_k=\min\{\min_{\ell\in\Omega(k)}\Delta\bar V_\ell/(\partial V_\ell/\partial p),…\}` (147),
`HC(t)=\min_{c\in\mathcal C}(x_c^{max}-x_c(t))/a_c,\ \mathbb E[HC]=\int HC(t)f(t)dt` (98).
Consequence: a binder alone never lifts a record; `min()` as a function stays in the equation graph. The
constraint keyword must be a **marker**, not a letter pair: measured on the payload, a loose `s\.?\s*t\.?`
captured 23 further records whose only "s t" came from `\ast_{g}` (the joint-coverage definition
`\kappa^{\ast}_{g}=\max_{p<q\in g}|E_p\cap E_q|/|E_p\cup E_q|`) and inflated the problem count to 1500 with a
9th form — a physical identity quietly reclassified as a decision problem.

## 4. Invariants (one-liners, each with the check that enforces it)

| invariant | enforcing check |
|---|---|
| No number appears that is not in a bank or a dataset. | `solve()` only emits values that exist in `merged.symbols[].values` or a dataset row; check 22. |
| A bound is never a numeric conflict. | ordered constraints are counted as `bounds`, never as a contradiction; check 23. |
| Unit disagreement splits a symbol rather than merging it. | `merge` records a `split` and keeps `A::load` / `B::load` apart; check 6. |
| Conflicting asserted values for one name surface as a contradiction. | `merge.counts.conflicts` > 0 and a `symbol.value` conflict is emitted; check 8. |
| A digital-twin claim requires identifiability + solution evidence. | ladder gate 5 refuses `twin` without `identified` or `no-parameters ∧ solTested ∧ solClean`; `assets/mathesis/mathesis.js`. |
| Every relation record is accounted for by exactly one bucket (§10). | sum of the seven buckets == records, and zero overlap; check 18 (`every relation record is accounted for exactly once`). |
| A decision problem is never a row of the equation graph (§10). | no problem record reaches any component, and the lift/ledger identity holds; check 19 (`a decision problem never enters the equation graph`). |
| A block closed only on sketches is not a model (§11). | `determined_firm` counts only blocks closed on faithful statements; checks 29–31. |
| A parameter with no value cannot improve the data verdict (§12.3). | `data.verdict` is `open-loop` unless a named parameter resolves; checks 33–37. |

## 5. Mathematikation ladder (as implemented in `assets/mathesis/mathesis.js`)

| level | gate id | open condition |
|---|---|---|
| 0 | narrative | `lexicon.counts.sentences > 0` |
| 1 | lexicon | `terms ≥ 3 && relations ≥ 1` |
| 2 | ontology (typed) | `!!ontology.ok` |
| 3 | causal | `!!causal.ok` |
| 4 | candidate model | `eqCount ≥ 1 && analysis.ok` |
| 5 | twin | `determined && data && units.ok && conflicts.ok && !solConflict && (idStatus === "identified" \|\| (idStatus === "no-parameters" && solTested && solClean))` |
| 6 | decision | gate 5, plus `goals+constraints > 0 && reasoning.counts.moves > 0 && solClean` |

Gate 5 (twin) and gate 6 (decision) were tightened in v16: they demand identifiability **and** solution
evidence, not merely that structure/data/units are present. A thin ontology cannot be reported as a digital
twin.

## 6. What v16 delivers vs v15

| v15 | v16 |
|---|---|
| one bank → one report | the whole atlas → a report that decomposes it into systems |
| name equality used silently | the merge assumption stated in the report and in the UI |
| fragments parsed or dropped | unparsable relations counted as defects with a reason string |
| components implicit | bipartite-union-find components, merged and un-merged counts |
| "system" as a loose term | a `System` entity with its own verdict and evidence |
| every relation read as an equation | a closed carrier set incl. **decision-problem** (§3.1), with its own stage, ledger line and lift contract (§9–§12) |
| `distinct + restatements == joined` | the seven-bucket accounting law, exclusive per record, as an acceptance criterion (§10, AC9) |
| verdicts taken at face value | faithfulness tracked per statement, `determined_firm` as the only honest headline (§11, AC10) |
| "digital twin" reachable from structure | `data` stage measuring stated-vs-computable; 0 of 9 declared datasets shipped, verdict `open-loop` (§12.3) |

Out of scope for v16: typed relation links (a data-model change, not a solver change), a full operator-aware
TeX subset, ODE/PDE solving of fragments, and any claim that an `underdetermined` verdict describes the world
rather than the current bank.

## 7. Files

- `assets/synth/atlas-system.js` — the layer: collect / merge / problems / components / solve / data / analyze.
- `assets/synth/atlas-system-ui.js` — the ATLAS AS ONE SYSTEM panel logic.
- `assets/atlas/atlas-payload.js` — generated by `tools/build-atlas-payload.py` from the JSON fixture
  (standalone artifacts inline scripts only; the JSON stays the single source of truth).
- `tools/atlas-system-check.js` — 42 checks at HEAD of this worktree (was 24 in the v16.0 delivery text; +14 for
  the decision layer, faithfulness and the data stage, +4 more for the binding-confirmation loop measured
  2026-12-14). Measured: 38 check sites are committed at `6c13242`, the other 4 are in the working tree, so a
  clean checkout of `6c13242` reports 38 and this worktree reports 42 — both are correct for their tree.
- `tools/problem-lift-check.js` — 21 checks (`PROBLEM-LIFT CHECK PASSED · 21 checks, 0 failed`), wired into
  `tools/gates.sh` as `node_gate "problem-lift" problem-lift-check.js` (line 55).
- `assets/synth/problem-lift.js` — 1045 lines / 63 939 B, mtime 10:53:51, `U.ProblemLift.lift / bind / run / explain`.
  **Corrected 2026-12-14 (twice, which is the point):** the note below was written while the module was untracked
  and unloaded; by 10:25 it was loaded by `synthesis.html` (`?v=160`) and `u3ve-synthesis-standalone.html` and
  listed in `assets-manifest.json` (`sha256 ee4141d4…`, 62 789 B). It then grew again at 10:53 — the manifest now
  carries `sha256 463d61c3…`, 63 939 B, matching the file byte-for-byte, and `python3 tools/package.py --check`
  reports `PACKAGE CHECK PASSED · 94 js modules with sha256, 4 artifacts fresh`.
  **Third correction, same day at 11:11:** the untracked state ended — `assets/synth/problem-lift.js` and
  `tools/problem-lift-check.js` are committed at `1ca3f53` ("a stage may not accept the previous stage's output
  as its own"), and the four extra `atlas-system-check` sites landed at `356db73`, so `git show HEAD:...` now
  returns the same `463d61c3…` blob this document measures. Every §12.4 figure had to be re-measured against the
  new bytes while I was writing them, because the module moved twice mid-session — that is the reason each claim
  below carries its sha, not just its date.
- `synthesis.html` — panels `05 · KERNEL` (`#kernel-run`) and `06 · ATLAS AS ONE SYSTEM` (`#asys-run`).

History of that claim, kept because it is the reason the package check matters: the note written at 08:20–08:55
on this worktree read "(652 lines, `U.ProblemLift.lift / bind / run / explain`) exists in the working tree but is
loaded by no shipped page — `python3 tools/package.py --check` fails with `[FAIL] modules no shipped page loads:
assets/synth/problem-lift.js`". That was true when written and is false now; `synthesis.html`, the standalone
artifact and the manifest were updated after it, and `AC8` passes. A claim about generated artifacts must carry
the revision it was measured at. §12 describes the contract of a module that is now shipped to the browser.

## 8. Acceptance criteria

| AC | executable check | expected |
|---|---|---|
| AC1 | `node tools/atlas-system-check.js` | `ATLAS-SYSTEM CHECK PASSED · 42 checks, 0 failed` on this worktree and on `HEAD` since `356db73`/`1ca3f53` (11:11); 38 on a clean `6c13242` (§7). The number is a property of the tree, the pass is not negotiable |
| AC1b | `node tools/atlas-system-check.js /root/projects/france/data/payload/payload.json` | same count, on the production payload (measured 2026-12-14: 42 checks, 0 failed) |
| AC2 | `node tools/lint.js` | LINT PASSED |
| AC3 | `node tools/mathesis-check.js` | 57 checks pass |
| AC4 | `node tools/kernel-check.js` | 31 checks pass (28 at `6c13242`, +3 committed at `356db73`) |
| AC5 | `node tools/synthesis-check.js` | 14 checks pass |
| AC6 | `node tools/atlas-synth-check.js` | 27 checks pass |
| AC6b | `node tools/latex-check.js` | 33 checks pass (the `s.t.`-splits-into-rows converter) |
| AC6c | `node tools/problem-lift-check.js` | 21 checks pass (`PROBLEM-LIFT CHECK PASSED · 21 checks, 0 failed`) |
| AC7 | `python3 tools/synthesis-e2e.py` | PASSED, covers the two new panels |
| AC8 | `python3 tools/package.py` | package + `--check` PASSED (measured: 94 js modules with sha256, 4 artifacts fresh) |
| AC9 | §10 ledger identity on the production payload | 156 + 6554 + 1477 + 263 + 0 + 0 + 0 == 8450, each record in exactly one bucket |
| AC10 | §11 honesty bar on the production payload | `components.counts.determined == 2` and `determined_firm == 0`; the report never prints "2 determinate systems" without that qualifier |
| AC11 | payload identity is quoted with every figure | the numbers in §9–§12 are pinned to `/root/projects/france/data/payload/payload.json`. Measured on two revisions — md5 `1a652fb5…` (`meta.generated 2026-12-14 10:15 UTC`) and md5 `c8bb2078…` (`07:33 UTC`) — the ledger is identical on both (8450 / 156 / 6554 / 1477 / 263 / 0 / 0, 8 forms, 236 nodes, 14 components, determined 2, firm 0, faithful 49), so the figures survive a regeneration; a figure without its `meta.generated` is nonetheless unverifiable, not merely old |
| AC12 | no invented index cardinality reaches a schema | `index_sums[].to` may be a number only when the TeX bound was numeric; measured at HEAD the reader default leaks `to:"24"` into **6 of 8** France forms (9 of 13 `index_sums`: P1 2/3, P2 1/1, P3 2/2, P4 1/2, P5 2/2, P6 1/1) and 4 of 6 fixture forms, while `provenance.index_spaces` in the same schema says `kind:"unbounded"` — so the criterion is currently **open**; it is the first v17 gate (`FINDINGS_V16.md` §7.9.1) |
| AC13 | exactness survives `run`, not only the schema | a coefficient of `1/3` must produce `|value − exact| < 1e-9`; measured at HEAD `run` returns `value 10` for `\min_x \frac13 x_1 + x_2 s.t. x_1+x_2≥10, 0≤x_1≤4, 0≤x_2≤9` (true value `4/3+6 = 7.333…`; `parseFloat("1/3") === 1`, `problem-lift.js:910/912/916/918`), and the 21-check gate cannot see it because no check binds a fraction and reads a value — **open** (`FINDINGS_V16.md` §7.9.2) |

## 9. Decision layer as implemented (measured)

Stages: `collect → merge → problems → components → solve → data → explain`
(`assets/synth/atlas-system.js`, `U.AtlasSystem`). `problems(merged)` runs **before** `components`, and
`isProblem(r)` caches the verdict on the record so that calling `components()` without `problems()` cannot
silently re-include problems — call order must not decide the ledger.

Measured on the France production payload (`/root/projects/france/data/payload/payload.json`,
md5 `c8bb2078…`, `meta.generated 2026-12-14 07:33 UTC`, 1810 nodes / 1010 carrying math), HEAD 6c13242:

| form | class | direction | decision | records | nodes | objectives | constraints |
|---|---|---|---|---|---|---|---|
| P0 two-stage stochastic programme | stochastic LP | minimise | `x` | 392 | 56 | 280 | 112 |
| P1 risk-constrained allocation (`R(a) ≤ R̄`) | stochastic LP | minimise | `a` | 265 | 53 | 159 | 106 |
| P2 redispatch LP | LP | minimise | `ΔP^g` | 260 | 26 | 52 | 208 |
| P3 economic dispatch LP | LP | minimise | `x` | 182 | 26 | 78 | 104 |
| P4 EV-charging LP | LP | minimise | unnamed | 135 | 15 | 15 | 120 |
| P5 knapsack | MILP | maximise | `x` | 126 | 18 | 90 | 36 |
| P6 storage arbitrage | LP (see §9.1) | maximise | `u_t` | 91 | 91 | 91 | 0 |
| P7 MPC | QP (dynamic) | minimise | unnamed | 26 | 26 | 26 | 0 |

Totals: **8 forms, 1477 records over 236 nodes** = 17.5% of 8450 records; by class stochastic LP 657, LP 668,
MILP 126, QP (dynamic) 26. On the shipped fixture (`data/fixtures/fr-payload-subset.json`, 462 records):
6 forms, 147 records, 19 nodes, by class stochastic LP 56 / LP 87 / QP (dynamic) 4.

Every form names the engine that *would* solve it and the gap that blocks it
(`problems.items[].engine`, `.needs`): `SynthOptimize.linprog (needs coefficient matrix)` ×4,
`SynthOptimize.qpBox (needs quadratic form)`, `scenario enumeration (not shipped)` ×2,
`branch and bound (not shipped)`. `ready` is never claimed: measured, `run()` resolves for 0 of 8 forms (§12.2).

### 9.1 Class labels are one revision behind the statements (§FINDINGS 7.5)

2026-12-14 finding: P6 (`\max_{u_t}\ \mathbb{E}[…] - c^{deg}\sum_t|u_t|`) is labelled **LP** because the
stochastic test `/\\mathbb\{E\\}|…/` demands the braced form and the payload writes bare `\mathbb{E}`. Measured
with that one escape fixed: stochastic LP 748 / LP 577 (657 + 91 = 748, 668 − 91 = 577; forms, records, nodes and
every other figure unchanged). The classes the layer ships are therefore a floor on stochasticity, and the
specification for v17 is: **a form whose objective or constraint mentions an expectation, a scenario sum or a
chance constraint is stochastic regardless of how the expectation is spelled**, and the class must be derived
from the statement's structure rather than from a regex over its TeX surface. Until then no acceptance criterion
may quote a class count as a taxonomy of the atlas.

## 10. Accounting law (hard acceptance criterion, not a statistic)

2026-12-14 decision: the ledger must close **exactly**, and each record must sit in **exactly one** bucket.
Reason: the previous release reported `distinct + restatements == relations_joined` (check 17) and had no term for problems, so 1477 decision records were absorbed into the equation buckets — the sum
still closed while the classification lied. Exclusivity is what makes the identity mean anything: measured on
this payload, if a record is allowed to be both "joined" and non-scalar/unparsable, the two-term identity still
"holds" while **69 records are counted twice** (bucket sum 8519 against 8450 records). Consequence: the
acceptance test is now the seven-bucket identity below, asserted per corpus (check 18), plus graph
exclusion (check 19):

```
distinct + restatements + problems + non_scalar + unparsable + pure_checks + unjoined == relation_records
156       + 6554         + 1477    + 263        + 0          + 0          + 0         == 8450        [full]
83        + 211          + 147     + 21         + 0          + 0          + 0         == 462         [fixture]
```

and, decomposing the effect of the lift (full payload, measured): the 1477 lifted records come out of the
equation buckets 1:1 — distinct −29, restatements −1295, non_scalar −117, pure_checks −36, Σ = −1477 — and two
components disappear because every record in them was a problem statement: `C4-DeltaP_bar` (208 records, 5
symbols `DeltaP_bar, DeltaP_under, Delta_P_g, F_bar, Phi` — the redispatch LP alone) and `C5-Delta_C_i`
(71 records — the risk-constraint and knapsack statements). Components 16 → 14, C0-A
6811 → 5766 records / 162 → 139 distinct / 348 → 324 symbols / 922 → 879 nodes.

Rules encoded: `unparsable == 0` (a record the engine cannot read is a defect, never a bucket to hide in);
`pure_checks` are counted separately from equations; a bucket may not be emptied to make the sum close.

## 11. Faithfulness bar: "no faithful closed model yet"

2026-12-14 decision: a block is reported as a **model** only if it is closed on *faithful* statements — those
the bank compiled without dropping or guessing anything (`verdict == embedded`, no `latex.*` loss reason).
Reason, measured on the full payload: of 156 distinct statements only **49** are faithful (31.4%); **107** are
sketches — the TeX→expression translation swallowed a norm, flattened a subscript, dropped a text run or met an
unknown command. Both blocks whose equation/unknown arithmetic balances (`C7-T_rep`, 33 nodes; `C9-S_N`, 24
nodes) have `faithful_relations == 0` and `trust == 0`; their records arrive with reasons
`expr.incomplete, latex.char_dropped, latex.implication_split, latex.integral, latex.unknown_command` and with
**an empty right-hand side** — the "square system, each unknown has exactly one equation" verdict is produced by
one name per record, not by a model. Bank verdict distribution over 8450 records: `spec_only 5830`,
`embedded 2388`, `rejected 232`. Consequence: `counts.determined_firm == 0`, and the honest headline for the
atlas is **1 bank · 156 distinct statements · 8 decision-problem forms · 0 faithful closed models**. The claim
"2 determinate systems" is arithmetic about the compiler, not substance about France's grid; it may not be
printed without the qualifier (checks 29–31; AC10).

## 12. Problem lift: input/output contract (the next required layer)

### 12.1 Contract

`min_x c'x s.t. Ax ≤ b` is a *statement*; a solver consumes *numbers*. The lift is the layer between them, and
its contract is:

```
lift(problem, {records, statement})  -> schema  | {ok:false, error}   # never throws on real data
  schema.decisions[]     {name, domain, tex}              <- from the binder, not guessed
  schema.rows[]          {kind: linear|index-sum|nonlinear|unresolved|identity|parameter-bound,
                          coeffs{decision: exact rational/param product}, op, rhs, provenance}
  schema.parameters[]    names that must be supplied      <- every coefficient the TeX cannot know
  schema.index_sums[]    {index, kind: numeric|set|symbolic|unbounded|unparsed, needs}
  schema.blockers[]      {gap, why}                        <- named gaps, not suppressed
  schema.structure_ready boolean                           <- true only if rows and decision are readable
bind(schema, bindings)   -> prepared | {ok:false, unresolved[], missing[]}   # every parameter must resolve
run(prepared, opts)      -> {ok, value, x, active[], residuals[]} | {ok:false, gap}
```

Required inputs the layer must **name as gaps** rather than invent: (i) coefficient values for every
`schema.parameters[]` entry, (ii) index-space cardinalities for every `index_sums[]` entry that is not
`numeric`, (iii) domains (`x ∈ {0,1}`, `0 ≤ p ≤ p̄`) as bounds the engine can consume, (iv) a data binding that
maps a parameter to a series id in the payload. Exactness rule: coefficients are carried as `U.Symbolic`
rationals end-to-end (`1/3` stays `1/3`); floats appear only in the arrays handed to `SynthOptimize` and in
recomputed residuals. **Measured 2026-12-14: this rule is enforced in `bind` and silently broken in `run` — see
§12.4.** Direction rule, corrected against the engine instead of against a line number: `SynthOptimize.linprog`
**maximises** `c·x` subject to `A x ≤ b`, `x ≥ 0` (`optimize.js:3`, the header contract; the earlier statement
in this file said it minimises and cited `optimize.js:100`, which is a phase-I comment — corrected 2026-12-14,
measured: `linprog({c:[2,3],A:[[1,1]],b:[1]})` returns `x=[0,1], objective 3`). `run()` therefore negates a
stated minimisation (`problem-lift.js:952, 974`) and negates the value back, which is right; the schema carries
`direction` so no caller has to remember it.

Engine inputs, measured rather than assumed: `linprog` reads **only** `c`, `A`, `b` — `ub` is accepted and
ignored (`linprog({c:[1],A:[[1]],b:[5],ub:[2]})` → `x=5`), so a domain like `0 ≤ p ≤ p̄` must be materialised as
`A`-rows before the call, which is what `run()` does for declared domains and for free decisions (split
`x = x⁺ − x⁻`) but not for an interval that arrives as prose. `qpBox` takes `{H, g, lo, hi}` (not `Q, c, lb,
ub`): `qpBox({H:[[2,0],[0,2]],g:[-2,-2],lo:[0,0],hi:[10,10]})` → `x=[1,1], objective −2, status converged`.

### 12.2 Measured state of the lift (prototype, 8 of 8 forms blocked)

Running the in-flight `U.ProblemLift` against the 8 production forms: **`structure_ready == false` for all 8**
(line 779 is the only assignment, and every form carries at least one `index-sum` row); `bind({})` reports
unresolved parameters for all 8, **5 to 32 each** (P0 15, P1 19, P2 32, P3 16, P4 13, P5 5, P6 26, P7 18 — the
count is `missing + rejected + holes`, so a row whose coefficient is a parameter multiplies: P2 has 15 missing
names and 17 per-row holes). Corrected 2026-12-14: the earlier text in this section said "3–15 unresolved
parameters each (P0 10, P2 6, P5 3, P7 15)", which mixed the `schema.parameters[]` length (5–18) with the
unresolved total and quoted P2/P7 against the wrong corpus. Three gap families, all structural, all named in
code — measured over the 8 forms: `unbound-parameters` 8/8, `index-space` 8/8, `no-decision` 4/8 (P3–P5, P7),
`nonlinear-rows` 3/8 (P3, P5, P6):

- `index-space` — a LaTeX sum carries no cardinality. Measured on the payload's math items (`node.math[].items[]`
  `.tex`, 2943 items): **3016** `\sum` occurrences, of which **697 have no subscript at all**, **2249 have a
  subscript but no upper bound**, and **70 have both bounds written** — but **0 of those 70 are numeric at both
  ends**: the three shapes present are `t=0..n` (×40), `t=0..T` (×26), `i=1..n` (×4). So the correct statement,
  replacing "only 70 are expandable as written", is **0 expandable as written** (§10, §12.4): every bounded sum
  in the corpus ends at a symbol. Over the 8450 relation records the same grammar test gives 9137 occurrences,
  154 with a bound pair written, 0 numeric at both ends; inside the 8 distinct problem statements, 17
  occurrences, 1 with a bound pair (`t=0..T`, P7), 0 numeric. An expansion driven by the reader's `24` default
  would optimise over a cardinality nobody wrote (P0 needs `|S|`, P2 `|g|`, P7 `T`) — and it does leak into the
  schema: see §12.4.
- `no-decision` — for P3–P5 and P7 the leading binder never survives to the rows (`\min_{x}\ \sum_i …` with the
  decision written only inside an unexpanded sum), so the lift reports `decisions[] == []` while
  `declared_decisions[]` still names the binder, and `run()` would have nothing to build columns from.

That is the honest boundary of v16: the atlas states 8 decision problems and the stand can now prove, row by
row, exactly which numbers are missing to run them.

Actual key names, measured against the shipped module rather than against this sketch:
`lift()` returns `schema / ok / copies / problem / class / direction / decisions / rows / declared_decisions /
unreferenced_binders / declared_domains / provenance{source, statement, notes, nested, index_spaces, cross} /
counts{records, records_declared, objectives, linear, index_sums, nonlinear, unresolved, parameter_only,
fragments} / parameters / index_sums / fragment_symbols / blockers / structure_ready / explain`. A row carries
`role` (`objective` / `constraint`), `kind` (`linear` / `index-sum` / `nonlinear` / `unresolved` / `identity` /
`parameter-bound` / `fragment`), `op`, `coeffs{decision: "1/3"}`, `coeff_src{decision:{numbers[], params[],
tier}}`, `constant`, `constant_params`, `decisions`, `needs_params`, `copies`, `node`, `record`, `tex`, `reason`.
`bind()` returns `{ok, bound[], missing[], rejected[], holes[], counts, note}` and `run()` returns
`{ok, status, iterations, direction, value, objective_constant, x[], active[], residuals[], assumed[], columns,
rows_used, rows_dropped, dropped, note}` on success or `{ok:false, gap:{gap, why, …}}` on refusal. `schema.rhs`
and `schema.provenance` per row do not exist — the right-hand side is normalised into `constant` and `op`.

### 12.3 Data stage (shipped at 6c13242) — the binding half

`analyze().data` measures the distance from a stated problem to an evaluable one, taking the parameter names
from the statements themselves (50 distinct names across the 8 forms on the full payload). Measured:

| corpus | nodes w/ math | nodes declaring `ds` | datasets declared | datasets shipped | series rows | problem parameters | with value | reachable | verdict |
|---|---|---|---|---|---|---|---|---|---|
| full France | 1010 | 11 | 9 | **0** | **0** | 50 | **0** | **0** | `open-loop` |
| shipped fixture | 47 | 7 | 9 | 9 | 21 | 35 | 0 | **0** | `open-loop` |

Measured again 2026-12-14 after removing the name-guessing that inflated that row: the fixture reports
`parameters_reachable 0`, `parameters_suggestive 2` (`s`, `t` — index letters, not quantities). The previous
`2 / partial / 5.7%` came from a substring test matching `A_s`→"as" against a dataset title token. Any
binding share produced that way is a measurement artefact, so `u3ve.atlassystem.data/1.0` now reports the
exact count and the candidate list separately.

Consequence, and this corrects the brief's premise: the production payload ships **no numbers at all**
(`payload.series` is an empty dict, `data/payload/hm.json` is `{}`), and the 9 dataset ids that 11 nodes declare
appear in `data.declared_missing` verbatim. The rows the lift needs exist, but in the France *dataset bank* —
measured `/root/projects/france/data/bank/datasets/*.json`: **21 files, 261 series entries (192 distinct ids),
all 261 carrying points, 25 746 points total**; the fixture's 21 `series` entries are the 21 bank files'
headers carrying 446 real values between them. **Corrected 2026-12-14:** the claim that those entries carry
empty `points` is false — measured directly, `/root/projects/france/data/bank/datasets/*.json` and
`/root/projects/france/web/data/bank/datasets/*.json` each hold 21 files, 261 series entries, **0 entries with
empty `points`, 25 746 points in total**, and the fixture's
21 rows carry 446 non-empty `values`. The fixture reaches only `open-loop` for a different reason, and the reason
matters more than the number: `parameters_with_value == 0` (corrected 2026-12-14: this sentence previously said
`partial`, which was the pre-fix substring artefact; measured on the fixture at HEAD, `verdict open-loop`,
`binding_share 0`, `parameters_reachable 0`, `parameters_suggestive 2`). The series rows are there, but nothing in the atlas
says *which* series answers *which* parameter — `atlas-system.js` stage `data` can only match a parameter name
against a series token (`seriesTokens`, a prefix heuristic), and 33 of 35 France parameters (A_s, F_bar, Phi,
Delta_P_imb_t …) have no token relation to a dataset title. So the binding gap is a **missing declaration**, not
missing data: the corpus needs a parameter→series mapping (per node, per dataset field), which the atlas does
not carry. That is why the fix below is a mapping schema and not a data loader. So the missing
layer is not "a scenario generator from nowhere": it is (a) the payload-side binding of bank datasets into
`payload.series`, (b) the coefficient extraction named in §12.1, (c) an index-space declaration from the atlas.
Until (a)–(c) exist, `data.verdict == open-loop` is the correct headline for the whole atlas, and any "digital
twin" claim for France is false by measurement, not by taste.

### 12.4 Three measured leaks in the lift (2026-12-14, HEAD of this worktree)

The lift refuses to solve 8 of 8 France forms, which is honest. It also does three things that are **not**
honest, and each is reproducible on a synthetic statement, so none of them depends on France:

1. **The reader's default bound leaks into the schema.** `ingest-latex.js:617` writes
   `hiNode = boundNode(hiTxt || "24", "24", ctx)` when a sum has a subscript and no superscript, and
   `lift()` copies that into `index_sums[].to`. Measured: **6 of 8 production forms** carry a `to === "24"`
   (9 `index_sums` entries in total — P1 2, P2 1, P3 2, P4 1, P5 2, P6 1), and on the fixture **4 of 6** forms
   (5 entries), while the same schema's own `provenance.index_spaces` correctly reports those indices as
   `unbounded`. So the schema contradicts itself: `structure_ready == false` because `indexSums` is non-zero,
   yet the invented cardinality is already sitting in the row data. It does not reach a solver today because
   `run()` refuses an `index-sum` objective first (measured: P2 with **all 15 parameters bound** returns
   `gap: no-optimisable-objective`), but the moment a form has a scalar objective and an indexed constraint the
   `24` becomes 24 columns of a matrix nobody wrote. **AC12** is open.
2. **`run()` truncates rationals to their leading digits.** `problem-lift.js:910, 912, 916, 918` build the
   numeric arrays with `parseFloat(src.numbers[0])` and `parseFloat(bmap[p])`, and `parseFloat("1/3") === 1`.
   Measured on the gate's own problem `\min_x \frac{1}{3}x_1 + x_2 s.t. x_1+x_2 ≥ 10, 0≤x_1≤4, 0≤x_2≤9`: `run`
   returns `status optimal`, `value 10`, `x = [x_1 4, x_2 6]` — the exact optimum of the same rows read as
   `x₁ + x₂`; the true value is `4/3 + 6 = 7.3333…`. Measured a second time through the *binding* path, which is
   the path that matters, since a LaTeX statement carries symbols not digits: `\min_x a x_1 + x_2` on the same
   rows, with `a = "1/3"` bound → `value 10` (truth `7.3333…`, error +36%); with `a = "2/3"` → `value 11`
   (truth `8/3 + 6 = 8.6667…`, error +27%) — in both cases the bound arrives as the exact rational text `"1/3"` /
   `"2/3"` (`bind` reports `exact: true`) and is destroyed at the last step. The `x` returned is the correct
   *argmin* in these cases — a monotone scaling of one coefficient does not move this vertex — so the answer
   looks alive while its value belongs to a different problem. This is why §12.1's exactness rule says
   *end-to-end*: `bind` enforces it and `run` breaks it silently. **AC13** is open.
3. **The gate cannot see 2, because no check binds a fraction and reads a value.** Measured over
   `tools/problem-lift-check.js` (21 checks, 1045-line module, sha `463d61c3…`): 12 `pipeline(tex, bindings)`
   call sites, 11 of them pass `{}`, the twelfth passes integers (`{ m_i: 1, b_i: 1, B: 3 }`, line 191); the only
   check that touches `1/3` — `coefficients stay exact rationals`, line 303 — asserts on
   `schema.rows[].coeffs`/`coeff_src` text and never calls `run`; the two live-corpus checks (lines 252, 314)
   call `run(bind(schema, {}))` and assert `solved === 0`, i.e. they are *green precisely because no arithmetic
   is ever reached*. So `PROBLEM-LIFT CHECK PASSED · 21 checks, 0 failed` is true *and* the value path is
   untested — a contract gap, not a test flake. The minimal closing test is two lines: bind `a = "1/3"` and
   assert `|value − 22/3| < 1e-9`.

Also measured, for completeness of the engine contract: `SynthOptimize.linprog` distinguishes
`infeasible` (`x ≤ −1, x ≥ 0` → `{ok:false, status:"infeasible", phase1:1}`) from
`phase2-unbounded` (`max x s.t. −x ≤ 0`), and `run()` maps the latter to the gap `engine-refused` with the hint
"a missing bound, not a solver fault" — that hint is correct as written, because the free-decision split
(`x = x⁺ − x⁻`, reported in `assumed[]`) is what turns a bounded prose domain into an unbounded one when the
domain line is lost.

## 13. Слой связывания параметр ↔ ряд: канал, приоритеты, контракт (2026-12-14)

Измеренный дефект §12.3 исправлен в обе стороны: банк Франции полон (21 датасет, 261 ряд, 25 746 точек),
но **объявленного соответствия** «символ задачи ↔ ряд данных» нет ни в payload, ни в атласе. Единственный
способ это закрыть — авторизованное утверждение. Механизм утверждения добавлен в слой; саму карту пишет
источник данных (Франция) или читатель (панель).

### 13.1 Форма в payload (источник истины для всех потребителей)

```jsonc
{
  "nodes": [...], "series": [...],
  "bindings": [
    { "symbol": "C_i",                  // символ как он написан в math узла (или базовое имя ряда)
      "dataset": "rte-fr-consolidated-power-consumption",  // id строки в payload.series
      "field": "value",                 // необязательно; если ряд со структурированными точками
      "reason": "узел N2G03 измеряет потребление" }        // обязательно для ревью
  ]
}
```

| свойство | требование | почему |
|---|---|---|
| `bindings[]` отсутствует | норма для текущего France-payload; слой обязан вернуть `open-loop`, а не выдумывать связь | отсутствие утверждения — факт, а не пробел для эвристики |
| `symbol` | совпадает со строкой `math.items[].expr` | иначе связывание непроверяемо человеком |
| `dataset` | id, присутствующий в `payload.series` | несуществующий id фиксируется как `declared_missing` (уже есть) |
| `reason` | непустая строка | связывание без причины нельзя оспорить при смене источника |
| индексация | `C_i` связывается с рядом, у которого объявлен `index: "i"`; несоответствие — конфликт | индексное пространство — отдельный слой (§12.2) |

### 13.2 Приоритеты (зафиксированы регрессией `a declared map in the payload closes the loop without any click`)

1. `payload.bindings` — факт корпуса, переносимый: сайт, API-сервер и другой стенд получают замкнутый цикл
   без локальных решений.
2. `opts.bindings` (judgement читателя, панель пишет в `localStorage` под `u3ve.bindings.<payload id>`) —
   дополняет, но **не переопределяет** корпус: попытка override попадает в `data.binding_conflicts`
   и не меняет `parameters_reachable`. Молчаливое переопределение сделало бы число зависимым от того,
   кто открыл браузер.
3. Ничего из этого не даёт `plan()`/`decide()`: `declared by node ds` — доказательство области, а не
   идентичности, и коммита не производит (`allowScope: false` в атлас-стадии).

### 13.3 Что обязан отчитаться слой

`data.counts.parameters_reachable` (только точное/объявленное), `parameters_suggestive` (похожесть имени,
не влияет на вердикт), `data.committed[]`, `data.bindings[]` (кандидаты с `reasons`),
`data.declared_bindings`, `data.binding_conflicts[]`, `verdict ∈ open-loop | partial | closed-loop`.

### 13.4 Обязанности Франции (вне этого репо, ведётся дочерней сессией)

- `scripts/build_payload.py`: `series` из `data/bank/datasets/*.json` детерминированно
  (сортировка по имени файла), currently `meta_in.get("series", {})` → всегда пустой dict при 21 файле банка.
- `data/bank/quantities.json` (новый, минимально достаточный): карта §13.1 для 35 параметров, которые
  объявляют 6 задач; начинать с 7 узлов, объявивших `ds`. Формат — такой же, как `bindings[]` выше,
  конвертер в payload тривиален.
- Порядок прогонов репо сохраняется: `build_site.py` → `overlay_seed.py` → pytest.

## 14. Замер на живом payload Франции (2026-12-14, ветка `3626d66`)

Прогон `U.AtlasSystem.analyze` на настоящем `data/payload/payload.json` (не фикстуре):

| слой | измерено |
|---|---|
| узлы | 1810, из них 1010 с `math`, 11 объявляют `ds`, 9 датасетов объявлено и присутствуют |
| связи | 8450 записей → 398 символов, 6554 повторения, 156 различных, 49 faithful, 107 speculative |
| вердикты компонент | 12 underdetermined, 2 determined, **0 determined_firm** |
| задачи | 8 (LP×4, stochastic LP×2, MILP, QP) / 1477 записей / 236 узлов / 6973 pure-equation records |
| данные | `series` 21 (канон, 24 точки) · `parameters_reachable 0` · `suggestive 5` · **verdict open-loop** |
| время | 5.6 с на полный атлас, 0 unparsable |

Три вывода, каждый — с проверкой:

1. **Атлас читается машиной полностью**: `relations_unparsable = 0`, `relations_unjoined = 0`. Узкое место
   не парсинг и не объём данных, а отсутствие двух утверждений: значение параметра и соответствие
   «символ ↔ ряд». Это подтверждается контрастом: тот же payload + `bindings[]` → `partial`, reachable > 0
   (регрессия `a declared map in the payload closes the loop without any click`).
2. **Ни одна задача не решается по честной причине**: `bind()` отказывает `unbound-parameters` со списком
   недостающих имён (для P0 — 15: `A_s, G_s, Q, b_s, c_top, n_S_S, p_s, s, y_b…`). Отказ — корректный
   результат слоя: значений в атласе нет, выдумать их нельзя.
3. **`determined_firm = 0` при `determined = 2`** — две компоненты формально замкнуты, но без твёрдых
   (объявленных числом) опор; это ровно тот случай, где решатель дал бы ответ из воздуха.

### 14.1 Дефекты, найденные только на живых данных (фикстура их не воспроизводила)

- `ProblemLift.run(liftOutput)` при пропущенном `bind()` отвечал `ok:true, status:"optimal", value:0`.
  Причина: lift и prepared несли одинаковые `rows/decisions`, guard `!prepared.rows` стадии не различал.
  Исправление: `bind()` штамдует `u3ve.problemlift.prepared/1.0`, `run()` отказывает иначе
  (`gap:"not-prepared"`). Регрессия в `tools/problem-lift-check.js`.
  **Правило:** если выход стадии N структурно годится на вход стадии N+2, порядок должен быть записан
  в данных, а не в внимании вызывающего кода.
- `U.SynthOptimize.linprog`: фаза II возвращала искусственную переменную в базис (её приведённая стоимость
  выглядела улучшающей) → `min 3x1+2x2, x1+x2>=10` отвечал `x=[0,0], value 0, optimal`, хотя фаза I уже
  нашла допустимую `(4,6)`. Входящие колонки ограничены настоящими переменными; недопустимая задача
  теперь докладывается недопустимой.
- `ProblemLift.lift(p, {records: <не массив>})` падал `TypeError` (в `problems.top` поле `records` — счётчик).
  Рефакт: не-массив трактуется как пустое множество, отказ остаётся строкой. Панель обязана брать строки
  из `p.records_of` (носится при задаче), а не из `rep.merge.relations` — отчёт связи не публикует.

## 15. Audit of §14 (2026-12-14, 11:20 — written against `HEAD 134ce3a`, payload md5 `c8bb2078…`, `meta.generated 2026-12-14 07:33 UTC`)

§14 arrived in the repository at 11:12 (`d3c776d`), after §7–§12 and `FINDINGS_V16.md` §7.9 in this session had
already been measured, and it is labelled "ветка `3626d66`". `git cat-file -t 3626d66` says **Not a valid object
name** here, and §14's own numbers say it was not run on any tree I can reach. This section does not retract §14 —
it states which of its claims reproduce and which do not, because the document is the audit trail and an
unreproducible table is a defect in the audit trail regardless of whether the code is right.

| §14 claim | measured at `HEAD 134ce3a` | verdict |
|---|---|---|
| узлы 1810, 1010 с `math`, **11 объявляют `ds`**, **9 датасетов объявлено и присутствуют** | 1010 with math ✓; `data.counts.nodes_declaring_datasets` **11** ✓; `datasets_declared` **9** ✓ but `datasets_present_in_payload` **0**, not 9 | the first three reproduce; **"присутствуют" is false** — `data.declared_missing` lists all 9 ids verbatim |
| связи 8450 → 398 символов, 6554 повторения, 156 различных, 49 faithful, **107 speculative** | `merge.counts.relations 8450`, `symbols 398`, `components.counts.relations_restatements 6554`, `relations_distinct 156`, `relations_faithful 49`, `relations_speculative 107` — all six are printed fields, not derived | reproduces exactly |
| вердикты: 12 underdetermined, 2 determined, 0 firm | `components.counts.by_verdict` = `{underdetermined: 12, determined: 2}`, `determined_firm 0` ✓ — the two are `C7-T_rep` (33 nodes) and `C9-S_N` (24 nodes), both `faithful_relations 0`, `trust 0` | reproduces |
| задачи 8 / 1477 / 236 / 6973 pure-equation | 8 / 1477 / 236 ✓; 6973 = 156 + 6554 + 263 ✓ | reproduces |
| **данные: `series` 21 (канон, 24 точки), suggestive 5** | `data.counts.series_in_payload` **0**, `parameters_with_value` **0**, `parameters_reachable` **0**, `parameters_suggestive` **0**, `suggestions []`, `verdict open-loop` ✓ | **does not reproduce.** 21 is the count of files in the France *dataset bank* (`/root/projects/france/data/bank/datasets`, 261 series entries); `suggestive 5` contradicts §12.3 of this document, which measures `suggestive 0` with `binding_share 0` |
| время 5.6 с, 0 unparsable | `analyze()` 5.4 с; `relations_unparsable 0`, `relations_unjoined 0` ✓ | reproduces (timing is machine noise) |
| P0 refusal list "**15**: `A_s, G_s, Q, b_s, c_top, n_S_S, p_s, s, y_b…`" | lift of `problems.top[P0]` with `records_of`: 10 parameters, `bind({})` missing **10**: `A_s, G_s, Q, b_s, c_top, n_S_S, p_s, s, y_bar, y_s` | names ✓, count ✗ — **10, not 15**. §12.2's per-form table (`missing 10 / 17 / 15 / 16 / 13 / 5 / 17 / 18`) is the measured series; the `15` in §14 is its third term (P2), read as P0 |
| §14.1 defect: `run(liftOutput)` returned `ok:true, status:"optimal", value:0` | fixed by `1ca3f53` (prepared-stamp guard, `gap:"not-prepared"`); `tools/problem-lift-check.js` asserts the stage-order contract, 21 checks green | the entry is a **fixed** defect, and the fix is committed — §12.4's AC13 (rational truncation) is a *different* open one and is not affected by it |

What this changes for the reader of §14: its third conclusion (`determined_firm = 0 при determined = 2`) and its
first conclusion (`relations_unparsable = 0`, the bottleneck is assertion not parsing) both stand — those are the
parts of §14 that agree with §9–§12. What must not be quoted from §14 is the data row: `payload.series` is empty
(measured 0 keys on the file this document pins), the 9 declared datasets are **missing**, not present, and the
`21 (канон, 24 точки)` figure belongs to the France bank, not to the payload. `AC11` exists for exactly this
reason: a figure without its `meta.generated` and its field path is unverifiable, and here two rows of the same
table disagree about the same file an hour apart.
