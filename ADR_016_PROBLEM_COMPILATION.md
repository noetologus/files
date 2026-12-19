# ADR-016 — A decision problem is compiled, not parsed as an equation

**Status:** proposed (v17 target). Written from a measurement on the live France payload, 2026-12-13.

## 1. The measurement that forces this ADR

`ident.js` used to certify a parameter as a *phantom* (invisible to the model) whenever no row
contradicted that claim. Rows the parser refused were counted as confirming. That was made honest
in c6ed8cf: exactness now requires the mentioning rows to be **read**.

Honesty exposed the real defect. On `N2G03`, the node the identifiability panel is calibrated on,
the phantom list is empty and the undecided list has **14 parameters**, because **10 of its 40
observable rows do not parse**. Measured across the live payload:

| quantity | value |
|---|---|
| nodes carrying math | 1010 |
| LaTeX rows | 2943 |
| rows mentioning an objective word (`\min`/`\max`/`\sup`/`\inf`) | 924 rows, 655 nodes |
| **rows with an objective AND a literal `s.t.` — the real compilation target** | **311 rows, 236 nodes** |
| **distinct problem FORMS behind those rows** | **8** (each repeated across 15–91 nodes) |
| observable rows that cannot be differentiated (inside problem nodes) | 3047 |
| dominant failure shapes | empty atoms `sum( )*q`, dropped `\bigl\|` sizing, fused constraint chains |

> **Correction made on 2026-12-13, after implementing this ADR.** The first revision of this table
> said "655 of 1010 nodes are optimization statements" and §6 demanded a ≥ 90 % compile yield. Both
> were wrong, and the second one was a defect in the specification, not in the implementation.
>
> The 655 counted nodes that *mention* an objective word, which is an idiom proxy: `\min(L,G)` and
> `\arg\max_t` appear inside ordinary **definitions**. The statements that are actually a problem —
> objective **and** a literal `s.t.` — number **311 rows across 236 nodes**.
>
> And the yield bar was unreachable for a reason the payload imposes, not the compiler: no per-node
> field carries a fleet cardinality (`kids`, `ds`, `fbs`, `mdls`, `ev` are the only arrays), so a row
> like `0 ≤ P_g ≤ P̄_g` **cannot** be sized from the atlas. Refusing it is correct behaviour.
>
> Measured yield on the honest 311-row corpus, index sets supplied: **5 of 8 forms**, 179 of 311 rows.
> Per form, with how many nodes each is copied onto:
>
> | form | rows | nodes | kind | rows read | unsized index |
> |---|---|---|---|---|---|
> | dispatch `\min_{\Delta P^g}` | 26 | 26 | LP | 16/16 | `g` |
> | two-stage recourse `\min_x ... \sum_s p_s Q(x,s)` | 56 | 56 | LP | 6/6 | `s` |
> | risk `\mathcal R=\sum_s p_s L_s` | 53 | 53 | LP | 5/5 | `i`,`s` |
> | MPC `\min_{u_{0\|T}} \sum_t \|y_t-\bar y\|_Q^2` | 26 | 26 | LP | 4/16 | `t` |
> | `\max_x` with `\sum_i` | 18 | 18 | MILP | 1/10 | `i` |
> | `\min_x \sum_g c_g(P^g_t)` | 26 | 26 | unknown | 6/11 | `ell`,`g` |
> | stochastic `\max_{u_t} \mathbb E[\sum_t ...]` | 91 | 91 | unknown | 24/28 | `t` |
> | unit-commitment `\min_{\{p_{i,t}\}}` | 15 | 15 | unknown | 3/31 | `i`,`it` |
>
> §6.1 is restated below accordingly.

So roughly **a fifth** of the French math-bearing nodes (236 of 1010) are **not** systems of
equations at all. They are decision problems:
`\min_x \sum_g c_g P^g_t \quad \text{s.t.} \quad \sum_g P^g_t = P^{load}_t,\; 0 \le P^g_t \le \bar P^g`.
The remaining four fifths are equations and definitions, where the school-algorithm synthesis
applies as designed.

**The 8-vs-311 ratio is the most consequential number in this ADR.** The atlas does not contain 236
different optimization models; it contains about eight templates, copied across nodes. Work is
therefore O(8) constructs to teach the compiler, not O(311) rows to debug — and the correct
denominator for any coverage claim is **forms**, because a per-row percentage makes eight repeated
templates look like broad coverage while telling the reader nothing about the parser's reach.

## 2. Ontology: why an optimization statement is a different kind of being

The bank has one container for both, and the container decides what a row *is*.

| | equation / definition | optimization statement |
|---|---|---|
| what it asserts | a relation that holds | a **selection rule** over admissible worlds |
| truth value | true / false | not true-false; **satisfied / violated**, and only *after* a solution is chosen |
| variables | free to take any value the model allows | partitioned: **decision** (chosen by the problem) vs **parameter** (given) vs **data** |
| identity | its solution set | its **(objective, constraints, decision set, direction)** 4-tuple |
| what "solving" means | compute a value / eliminate | search over a feasible set |
| rank / identifiability | defined on the Jacobian | **not defined** — the unknowns are outputs of an optimizer, not roots of a system |
| failure mode | wrong number | infeasible / unbounded, which has no analogue in an equation |
| correct kernel question | "is this parameter determined?" | "is the **argmin** unique, and which data does it depend on?" |

The decisive difference: an equation's meaning is its **solution set**; a problem's meaning is its
**argmin mapping** (data → decision). Collapsing the second into the first is what produced 3047
"unparsable equations": `\min` has no operand to differentiate, `\text{s.t.}` is punctuation, and
`0 \le P \le \bar P` is not a relation to evaluate but a *feasible set* to project onto.

`atlas-system.classifyProblem` already recognizes this class (LP / QP / MILP / stochastic / dynamic)
and `problem-lift` already raises the problem-level question. What is missing is the **compilation**
step between classification and solution.

## 3. Decision: introduce a problem compiler as a first-class artifact

**Decision.** A decision problem is compiled into a `ProblemSpec` — a data record, not an
evaluation — and the solver consumes the spec. A LaTeX row that classifies as a problem never
enters `bank.equations` as an observable; it enters `bank.problems`, and identifiability, rank and
phantom claims must not be computed over rows that were never read as equations.

`ProblemSpec` (schema `u3ve.problem/1.0`):

```
{ kind: "LP" | "QP" | "MILP" | "stochastic-LP" | "dynamic-LP" | "unknown",
  direction: "minimise" | "maximise",
  decisions: [{ name, domain: "continuous" | "binary" | "integer", lower, upper, indexed_by }],
  objective: { expr, sense, terms: [{coef, var}] },        // exact coefficients where provable
  constraints: [{ id, lhs, op, rhs, row_kind: "linkage" | "capacity" | "balance" | "bounds" }],
  parameters: [{ name, role: "cost" | "data" | "unknown", provenance }],
  provenance: { node, tex_fragment, record_ids },
  integrity: { dropped_atoms, unresolved, notes } }        // loss is recorded, never silent
```

and three pure functions:

1. `compileProblem(tex, ctx) -> ProblemSpec` — splits the statement into objective / constraints,
   normalises `\sum_g` bounds to explicit index sets, keeps `\bigl\|` norm bars as atoms instead of
   dropping them, and **records every token it could not read** in `integrity`.
2. `solveProblem(spec) -> { status, solution, duals, objective, basis, infeasible_reason }` —
   delegates to the existing `optimize.linprog` / `optimize.qpBox`; `status` ∈
   `optimal | infeasible | unbounded | not-compiled`.
3. `problemVerdict(spec, solved) -> { unique_argmin, sensitive_to, invisible_to, what_to_measure }`
   — the analogue of identifiability *for a problem*: which data changes the argmin, which declared
   parameters provably never do (exact, via the same symbolic core), and what measurement would
   make the decision reproducible.

## 4. Consequences

- The 14 undecided parameters on `N2G03` stop being a parser gap reported as a modelling gap and
  become a **compilation gap** with a named cause and a named owner row.
- `identifiable / unidentifiable` is no longer claimed for a bank whose rows were never equations;
  the panel says `not-a-system` and routes to the problem verdict. A claim the artifact cannot
  support is not printed.
- Fused constraint chains (`s.t. a = b, c <= d, e >= f` in one record) are split into per-constraint
  records with their own `row_kind`, so capacity limits and balance equations are distinguishable
  in the graph instead of collapsing into one opaque atom.
- Feasibility becomes reportable: an atlas can now say *which* nodes describe an infeasible
  dispatch problem, which is a business finding, not an error string.
- Loss stays visible: `integrity.dropped_atoms > 0` forbids `status: "optimal"` and caps the verdict
  at `optimal-under-reading`, so a solution computed from a partial transcription cannot outrank
  the reading it came from.
- Compatibility: `bank.equations` keeps its meaning for real equations; `bank.problems` is additive.
  Consumers that do not know it behave as today. `u3ve.problem/1.0` is versioned, and `ProblemSpec`
  is JSON so the standalone artifact inlines it like any other payload.

## 5. What is explicitly rejected

- **A general nonlinear solver.** Two thirds of the atlas is LP/QP; a general solver would be the
  least verifiable component in a product whose contract is *exactness where it can be exact*.
  `optimize.js` is retained and delegated to, not replaced.
- **Silent best-effort parsing of `\min` as an equation.** Today's behaviour: invent `min(...) = g(x)`,
  which is neither the goal nor a row. A fabricated equation is worse than a refused one because it
  is checkable only by the person who already understands the input.
- **Letting the LLM compile.** Contradicts ADR-001/002 (AI is not the source of mathematical truth;
  parse, never eval). The compiler is deterministic; the agent may *propose* a spec and must submit it
  through the same gate as a human's.
- **Dropping `\text{s.t.}` handling into the LaTeX ingest only.** `atlas-synth` has its own fallback
  converter, so the fix belongs at the bank layer, or the two paths disagree and the panel shows one
  opinion while the headless gate shows another.

## 6. Verification (the gate is the specification)

`tools/problem-check.js`, deterministic and offline:

1. ~~`compileProblem` on the 655 real France problem fragments: >= 90 % yield `kind != "unknown"` and
   a non-empty `constraints`; every failure carries a `reason` that names the construct.~~
   **Restated after measurement (2026-12-13).** The bar was unreachable for a reason the payload imposes,
   not the compiler: a fleet cardinality that is not in the atlas cannot be compiled into a finite
   feasible set, and inventing one is exactly the fabrication §5 forbids. The checkable form:
   - corpus = the live rows carrying an objective **and a literal** `s.t.` (**311 rows, 236 nodes,
     8 distinct forms**), never the 924-row idiom proxy — the denominator must count *forms*;
   - every refused row carries a `cause` **and** a `why` naming the construct, and where sizing would
     help it names the exact `indexSets` key to supply;
   - rows accounted for = rows read + rows refused, with no remainder — an unexplained gap is a defect;
   - yield is **published per corpus as a measured number** (`forms compiled / forms`, and
     `rows read / rows`), never averaged and never stated as a coverage promise, so the atlas shows
     which problems it can decide instead of implying reach it does not have.
   ~~Baseline as of `v17-wip/problem-compiler`: **5 of 8 forms**, 179 of 311 rows.~~ **Corrected
   2026-12-15 (§8): that pair was measured on invented index sets and is not reproducible from any file.**
   The published baselines are now the three measured modes of `tools/problem-check.js` §6.1b, each
   printed with its literal sets on every gate run, and each held by a regression fence (a floor that
   the build may not go below, explicitly *not* a claim of reach):

   | mode | what it supplies | FR | NL | fixture |
   |---|---|---|---|---|
   | `none` | nothing — the atlas alone | 127/311 frags (40.8 %), 3/8 forms | 6/18 (33.3 %), 2/7 | 8/31 (25.8 %), 1/6 |
   | `derived` | `fr-index-sets.json` (`g`=15 RTE types) | 153/311 (49.2 %), **4/8 forms**, rows 2000/2491 | 8/18 (44.4 %), 3/7 | 12/31 (38.7 %), 2/6 |
   | `letters` | `{c,g,i,j,k,s,t}=1..3`, **fabricated** (`problem-index-letters.json`) | 179/311 (57.6 %), 5/8 forms | 10/18 (55.6 %), 4/7 | 16/31 (51.6 %), 3/6 |

   The forms that do not compile are exactly those whose cardinality is missing (`t`, `i`, `s`, `ell`,
   `it`) — a data gap, logged in `data/fixtures/fr-index-sets.json` as `refused`, not a parser bug.
   Reaching the withdrawn ≥ 90 % would require real time and scenario axes in the payload; §8 measures
   the distance on every run instead of asserting a number nobody measured.
2. `solveProblem` on `N2G03`'s compiled dispatch problem reproduces the objective value that
   `optimize.linprog` reports for the hand-written equivalent table — the compiled path and the
   hand path agree, so the compiler is not a second opinion.
3. `problemVerdict` proves, exactly, that a declared cost parameter the objective never mentions is
   invisible to the decision, and refuses to claim it when a constraint row could not be read.
4. No `bank.equations` row contains `\min`/`\max`/`\text{s.t.}` text after compilation — the class
   that is not a system is not measured as one.
5. `integrity.dropped_atoms > 0` => no `optimal` status anywhere in the artifact.
6. The fence lives in `tools/problem-check.js` as `FENCE` + `MODES`: every corpus×mode line prints
   `frags N/M compiled = x % | forms k/n | spec rows read r/R = y % | provenance`, asserts `N ≥ floor`
   and `r ≥ floor`, and prints the remaining distance to the old §6.1 target. §6.1e asserts §6.6's
   non-destructive property across every real fragment × every mode (720 pairs, 2026-12-15: none
   lowered), and §6.1f asserts the anti-invention property: with no sets supplied, `sum_expanded` is 0
   in all three corpora and no READ row carries an unexpanded `sum(...)` — the compiler never
   manufactures a cardinality; the `letters` mode is reproducible only from its own fixture file.
7. **Non-destructive degradation (added from a regression found while implementing this).** Supplying an
   index set whose letter also names a *decision variable* must not corrupt a row that already compiled.
   Passing `{y:[1], x:[1]}` once rewrote `A_s y_s = b_s - G_s x` into `A_1*1_1 = b_1-G_1*1`: the
   statement lost a `kind` it had earned and gained an `unparsable`. After the guard, the same input
   refuses **by name** (`index-sum`) and leaves the expression intact. The gate asserts that no index
   set, of any content, can lower the number of read rows below the no-sets baseline for the same
   fragment — supplying a wrong hint may fail to help, but may never make the reading worse.

## 7. Open questions ranked by cost-of-ignorance

1. ~~Are the 655 problem statements *the same* problem per node (copies, like `problems()` counts) or
   genuinely different dispatch models?~~ **Answered on 2026-12-13 by measurement, and it changes the
   plan more than anything else in this ADR.** The 311 problem rows reduce to **8 distinct
   whitespace-normalised forms**, and **every one of them is a copy**: the most common is stamped on 91
   nodes, the least on 15. Zero singletons. The atlas therefore holds roughly eight decision-model
   *templates* instantiated across nodes, not 236 models. Consequences: the compiler needs 8 constructs
   rather than a corpus of fixes; coverage must be reported per **form**, since a per-row number lets
   eight templates masquerade as broad reach; and the eight templates belong in the ontology as named
   artifacts (`dispatch`, `two-stage recourse`, `risk measure`, `MPC`, `unit commitment`, …) that nodes
   *reference*, instead of each node carrying its own LaTeX copy — which is what makes an atlas answer
   "which of my problems share a structure?" at all.
2. ~~Do the constraint rows carry index sets that survive the fragmenter?~~ **Answered: yes, the index
   *letters* survive** — every refusal names its letter correctly (`g`, `t`, `s`, `i`, `ell`), so
   `\sum_g` is not silently flattened and no compiled LP is dimensionally wrong by accident. What is
   missing is the **cardinality**, which no payload field carries. The failure mode is therefore the
   benign one (an honest `index-sum` refusal) rather than the dangerous one (a plausible LP of the
   wrong size), and the fix belongs to the atlas authoring layer, not to the compiler.
3. Is the objective's `\text{s.t.}` split always binary, or do some statements nest (stochastic
   two-stage)? Affects whether `kind` is a scalar or a list.
4. ~~Does the Netherlands atlas use the same LaTeX idiom?~~ **Answered on 2026-12-13 by measurement:**
   `/root/projects/france/data/raw/nl-top-payload.json` carries 39 nodes, 20 of them with `tex`, and
   **18 of those 20 (90 %) mention `\min`/`\max`/`s.t.`** — the same idiom as France, and `data/fixtures/nl-shape-note.md`
   already states the payload contract is shared. So the compiler needs no per-atlas dialect table at
   the syntax level; the France numbers are representative of the class, not of one country. What does
   differ is density (NL is 39 nodes vs FR 1559), so the compiler must be tested on the *small* real
   atlas too, where one bad fragment is a much larger share of the result.

## 8. Addendum (2026-12-15): the index-set bridge, and why §6.1's baseline is 4 and not 5

`tools/build-index-sets.py` → `data/fixtures/fr-index-sets.json` is the bridge the §6.1 restatement
asked for: it derives the fleet axis from the real RTE capacity dumps on local disk instead of
refusing it, and `tools/index-sets-check.js` pins every value to a raw record. Measured against that
fixture (method and full table in `data/fixtures/fr-index-sets.README.md`):

- **`g` was derivable and §6.1's "no per-node field carries a fleet cardinality" is right about the
  payload but wrong about the repository** — the cardinality exists outside it (15 production types,
  179 units). The payload itself has 0 `code_eic` strings in 1810 nodes, so no join was possible and
  none was claimed; `g` is the type vocabulary.
- **the §6.1 baseline "5 of 8 forms, 179 of 311 rows" is a measurement made on invented sets.** With
  only sets that raw records support the number is **4 of 8, 153 of 311**. The entire gap is the
  26 MPC rows of one form, and it needs a `t` that no capacity file contains.
- **`t`, `i`, `s`, `ell` remain refused, and that refusal is the deliverable.** `t` has no source at
  all in either dump (one annual window; `values[].start_date` is a commissioning date). Slicing the
  unrelated 15-minute `generation_mix` dump into a 24-slot axis was tested: it *reduces* the reading
  (form 0 loses its 2 readable rows outright), so §6.6's non-destructive property catches it — but
  the invented `{g,t,s,i,ell}=1..3` set that reproduces "5" passes §6.6 while still being fabricated.
  A gate that only forbids making things worse cannot police making things up; that is why the
  fixture carries a `refused` block instead of a passing number.
- **the yield metric measures the caller's typing, not the atlas.** The same 24-slot axis, written
  once with real RTE ISO window labels and once as `1..24`, scores **8 → 6 rows read (and fails §6.6)**
  against **8 → 78 rows read (and passes §6.6)**. Cardinality identical, formatting different. Any
  published yield must therefore state the literal set supplied, not just its size; `forms compiled /
  forms` alone is gameable by someone who never looks at the data.
- **one form compiling is not one form deciding.** The `g`-unblocked dispatch LP is `kind: LP,
  read 61/61` and still `solveProblem → not-compiled` with all **35 declared parameters unbound**.
  Sizing the fleet fixed the dimension, not the arithmetic.
- **two compiler defects surfaced by the bridge — FIXED 2026-12-15 in this file's own module.**
  (a) `indexUsed` (problem.js:2183-2189) treats any identifier whose `_`-segments contain a supplied
  letter as a use of that index, so the MPC row `g(x_t,u_t) \le \xi_t` — where `g` is a *function
  symbol* — is fanned out once per fleet member: row count 2 → 16 at `|g|=15`, 65 at `|g|=64`.
  Renaming `g(` to `h(` in the same fragment returns it to 2, which isolates the cause.
  **Fix:** an index use now requires the letter to be a whole `_`-segment of a multi-segment
  identifier (`c_g`, `P_g_t`); a bare `g`, and anything an explicit `\sum_g` covers, still counts.
  Measured after the fix: form 4 rows 16 → 2 with `|g|=15` (`tools/index-sets-measure.js`), while the
  yield stays 153/311 in the derived mode and 179/311 in the letters mode — the fence records both.
  (b) After expansion the kind is re-decided but the diagnostics are not: `spec.counts` reads `read: 61,
  refused: 0` while `spec.classification.note` still says "none of the 5 row(s) survived the read"
  and `spec.unsized_indices` still lists `g`. A report that quotes the note quotes the pre-expansion
  fragment.
  **Fix:** `unsized_indices` reuses the pre-expansion list that already removed the sized letters
  (measure now prints `unsized: -` for form 3), and a note contradicted by the row counts is replaced
  by one computed from them (`re-decided after index expansion: 61/61 row(s) read, 0 refused; kind LP`).
- **a third refusal-text gap closed with it:** 138 of the 342 France `index-sum` refusals named the
  letter but not the remedy — `\sum_\tau`-style sums took the "hides a sum" branch, which never said
  `indexSets`. Every `index-sum` refusal now names the key to supply (measured: 342/342 FR, 21/21 NL,
  35/35 fixture).
- **§6.1's framing survives, its number does not.** The gate is still "publish the yield, refuse by
  name, never invent a cardinality"; the published baseline for the France corpus is now **4/8 forms,
  153/311 rows with derived sets**, and the honest residual is a missing time axis, not a parser gap.
