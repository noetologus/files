# fr-index-sets.json — what the RTE capacity dumps can and cannot size

Fixture: `data/fixtures/fr-index-sets.json` · generator: `tools/build-index-sets.py` ·
gate: `tools/index-sets-check.js` · this table: `node tools/index-sets-measure.js`.

Purpose: ADR-016 §6.1 says the three France problem forms that refuse to compile do so because
**no per-node payload field carries a fleet cardinality**, so `0 ≤ P_g ≤ P̄_g` cannot be sized.
This fixture tests that claim against the one place such a cardinality could genuinely live:
the raw RTE installed-capacity dumps in `/root/projects/france/data/raw/`.

Measured on `/root/projects/france/data/payload/payload.json` (1810 nodes, 311 LaTeX rows that
carry an objective **and** a literal `s.t.`, across 236 nodes, reducing to 8 distinct forms).
`/tmp/fr-live-payload.json` was present during this work and yields the identical 311 / 236 / 8
triple, as does the live payload file itself; `data/fixtures/fr-payload-subset.json` is a 64-node
subset (31 rows, 6 forms) and is not what these numbers come from.

Compiler: `git show v17-wip/problem-compiler:assets/synth/problem.js` (a164f3e) plus
`assets/expr.js` and `assets/synth/{bank,symbolic,units,optimize}.js`, extracted to a temp dir —
`assets/synth/*` belongs to another agent and was not written to. The measure tool takes
`--compiler <dir>` for exactly that reason, and **SKIPS with a reason** when the compiler is not
in the tree, rather than failing on a neighbour's unmerged file.

## The measured effect

"before" = `compileProblem(tex, {})`, "after" = `compileProblem(tex, {indexSets: doc.sets})`
where `doc.sets` is the one set this fixture derives (`g`, 15 members).

| # | form (head) | corpus rows | before | after | rows read | verdict |
|---|---|---|---|---|---|---|
| 0 | `\max_{u_t} \mathbb{E}[\sum_t …]` | 91 | unknown | unknown | 2/4 → 2/4 | unsized `t`; `g` irrelevant |
| 1 | `\min_x c'x + \sum_s p_s Q(x,s)` | 56 | LP | LP | 2/2 → 2/2 | already compiled; needs `s` |
| 2 | `\mathcal{R}=\sum_s p_s L_s …` | 53 | LP | LP | 1/3 → 1/3 | already compiled; needs `i`,`s` |
| 3 | `\min_{\Delta P^g} \sum_g c_g \Delta P^g_t` | 26 | **unknown** | **LP** | 0/5 → **61/61** | **unblocked by `g`** |
| 4 | `\min_{u_{0\|T}} \sum_t \|y_t-\bar y\|_Q^2` | 26 | unknown | unknown | 0/2 → 0/16 | the letter `g` collides with the MPC function symbol `g(·,·)` — see below |
| 5 | `\min_x \sum_g c_g(P^g_t)` | 26 | unknown | unknown | 2/4 → 2/4 | needs `ell` as well; `g` alone changes nothing |
| 6 | `\max_x \sum_i m_i x_i`, `x_i ∈ {0,1}` | 18 | MILP | MILP | 0/3 → 0/3 | already has a kind; needs `i` |
| 7 | `\min_{\{p_{i,t}\}} \sum_{i,t} \lambda_t p_{i,t}` | 15 | unknown | unknown | 1/4 → 1/4 | needs `i` and `t` jointly (`it`) |

**Yield: 3 → 4 of 8 forms; covered corpus rows 127 → 153 of 311; spec rows read 8 → 69.**

One form converts. That is the honest yield, and it is smaller than the ADR's stated baseline —
see the next section, because the difference is the finding. The four forms that stay refused are
0, 4, 5 and 7; their unsized letters are `t` (0, 4), `ell`+`g` (5) and `i`/`it` (7), and only form 5
would be partly helped by `g` — supplied alone it changes nothing, because its balance row also
sums over `ell`.

### The row-count inflation on form 4 is the compiler, not the data — FIXED 2026-12-15

> **Update 2026-12-15.** The compiler merged and `indexUsed` no longer treats an applied function as
> an index use (see ADR-016 §8, `assets/synth/problem.js` FIX(a)). Measured with this fixture after the
> fix (`node tools/index-sets-measure.js`): form 4 spec rows **16 → 2** at `|g|=15`, and the table
> below is now a record of the defect, not a property of the tree. The honest yield is unchanged
> (**4 of 8 forms, 153 of 311 rows**) — the fix removes inflation, it does not add a compiled form,
> because the extra rows were refused anyway; what it changes is that a form's row count stops being
> a function of a set the form never uses.
Supplying an unrelated letter must be inert. It is not. Row count on the MPC form, against
`|g|` = n:

| sets | form 4 spec rows | cause |
|---|---|---|
| none, or `{q:1..15}`, or `{g:[1]}` | 2 | index-sum:2 |
| `{g:[1,2]}` | 3 | index-sum:3 |
| `{g:1..5}` | 6 | index-sum:6 |
| `{g:1..15}` | 16 | index-sum:16 |
| `{g:1..64}` | 65 | index-sum:65 |

n − 1 extra rows, always refused, never readable — so no wrong LP is produced, but the row count of
one form becomes a function of a set that form never uses. Mechanism, read and tested at the source:

`compileProblem` fans every row out over the caller's sets in `expandRow` (problem.js:2111-2151),
whose test for "this row is written against index `ix`" is `indexUsed` (problem.js:2183-2189):

```js
var re = /[A-Za-z][A-Za-z0-9_]*/g, m;
while ((m = re.exec(text))) if (m[0].split("_").indexOf(ix) >= 0) return true;
```

Any identifier whose `_`-segments contain the letter counts as a use of that index. The MPC form's
constraint is `g(x_t,u_t) \le \xi_t`, where `g` is a **function symbol**; the token `g` matches, the row
is classified as written against the fleet, and it is duplicated |g| ways. Decisive test: the same
form with `g(` renamed to `h(` yields 2 rows instead of 16 under the identical `{g:1..15}` — the
inflation is the name, not the statement. Nothing in `indexUsed` distinguishes a bound index from a
letter used as an operator, and unlike `namesOf` (problem.js:1522) it never consults the decision
list. `resolvePatterns` is downstream of this and not the cause.

Two candidate fixes, both small and both the compiler owner's call: require the matched token to be
followed by something other than `(`, or restrict `indexUsed` to letters that appear as a segment of
a *declared decision* name. This is reported rather than patched because `assets/synth/problem.js` is
owned by another agent. `tools/index-sets-measure.js` deliberately does not assert against it — a
bridge fixture must not pin a neighbour's bug into a passing gate — but it prints the per-form row
count on every run, so the inflation is visible the moment it changes.

## Why this is 4 and the ADR says 5

ADR-016 §6.1 records the baseline as "5 of 8 forms" measured **with index sets supplied** — the
note that restates the gate, and §1 of the ADR, both say 5. Reproduced here with the invented
3-point sets the ADR text names, `{g:[1,2,3], t:[1,2,3]}`:

```
node tools/index-sets-measure.js --compiler /tmp/c --sets /tmp/adr-g3t3.json
  3 | … | LP | 15/15 | g |
  4 | … | LP |  3/12 | t | unparsable:9
forms with a kind: 3 → 5 of 8 | rows read: 8 → 30
```

So the "5" is real but bought with an invented time axis: form 4 is MPC over `t`, and its horizon is
not in the capacity dumps — and note that even the invented axis leaves 9 of its 12 rows
`unparsable`, i.e. the form earns a kind it cannot substantiate. With only the sets raw records
support, the ceiling is **4 of 8**, and the remaining forms (`t`, `i`, `s`, `ell`) stay refused. The
`refused` block of the fixture names, per letter, the field that was looked at.

The arithmetic pins it exactly. The ADR's "179 of 311 rows" is the corpus coverage of the forms that
come back with a kind, and it decomposes as 56+53+26+26+18 — forms 1, 2, 3, 4, 6. The honest set is
56+53+26+18 = **153**, forms 1, 2, 3, 6. The whole gap between 179 and 153 is the 26 MPC rows of
form 4, which need a sized `t` that no RTE capacity record contains. So the ADR baseline and this
fixture disagree by exactly one form, and that form is the one whose index set would be invented.
Form 4 is not a parser bug and no bridge file sizes it honestly.

Worse, supplying `t` is not merely unproven — it makes the reading **worse**, which ADR-016 §6.6
forbids. A real 24-slot axis (the 84 distinct 15-minute windows of the third RTE dump,
`generation_mix_15min_time_scale`, sliced to 24) measured four ways:

| sets | forms with a kind | spec rows read | what happens |
|---|---|---|---|
| `g=15` only (this fixture) | 3 → **4** | 8 → **69** | form 3 compiles, 61/61 rows read |
| `t=24` (ISO labels) only | 3 → 3 | 8 → **6** | form 0: 2/4 → 0/72, `index-sum` becomes `unparsable:72` |
| `g=15` + `t=24` (ISO labels) | 3 → 4 | 8 → 66 | form 3 falls from LP-61/61 to LP-60/84 (`unparsable:24`); form 4 → 0/384 |
| `t=24` (numeric labels `1..24`) | 3 → **4** | 8 → **78** | form 4 converts instead; form 0 unchanged at 2/4 |

The last row is the one that indicts the metric. A 24-slot axis carrying the *same cardinality*,
written as `1..24` rather than as real RTE ISO windows, moves the yield from 3 to 4 and the rows-read
from 6 to 78. Nothing about the data changed — only the string formatting of a fabricated label — so
"forms with a kind" and "rows read" are measures of how the caller typed the axis, not of whether the
atlas knows the axis. That is the strongest available argument for publishing `refused.t` instead of a
number.

An axis multiplies a row pattern whose algebra already fails, so the ISO-labelled `t` is strictly
worse than no `t`: it lowers the rows-read of forms nobody asked it to touch. Both ISO rows **fail
`tools/index-sets-measure.js`'s §6.6 assertion** (exit 1, "form 0 lost readable rows: 2 → 0"), which
is the check that makes this table re-runnable rather than anecdote — and the numeric-label row
*passes* it while being no more true. So `refused.t`
says "absent", not "deferred".

## What is derived, and what `g` is emitted as

`g` = **ordinal positions 1…15** over the sorted production-type vocabulary of
`capacities_per_production_type[0].values[*].type`, with the identity of every position kept in
`provenance.g.members` (`{position, type}`). Not the RTE strings themselves — measured on form 3:

| `g` supplied | kind returned | decision slots | rows read |
|---|---|---|---|
| `["BIOMASS", …, "WIND_ONSHORE"]` (verbatim) | `unknown` | **0** | 61/61 |
| `["biomass", …, "wind_onshore"]` (folded) | `LP` | **7 of 15** | 61/61 |
| `[1, …, 15]` (ordinal — what the fixture emits) | `LP` | **15** | 61/61 |

Verbatim fails because `familyKey` lower-cases before comparing (problem.js:2198), so `NUCLEAR`
never equals the folded segment `nuclear`; the rows expand but no slot is harvested and the
statement is refused `decision-unbound`. Folded is the dangerous row: it **compiles** and reports
`LP` while `isSlotOf` (problem.js:1930) accepts only a single `[A-Za-z0-9]+` tail, so
`hydro_pumped_storage` and the other seven multi-segment types silently drop out — a 15-generator
fleet optimised over 7 columns. Ordinals carry the cardinality the file states and get the
dimension right.

The 179-unit fleet is **not** emitted as a set: `normalizeIndexSets` applies `v.slice(0, MAX_INDEX)`
with `MAX_INDEX = 64` (problem.js:2078), so a unit-level `g` would arrive as a 64-generator LP that
nobody wrote down. The count is reported in `cardinality.production_units_total` instead, and no
EIC list ships — the live payload contains no `code_eic` at all (measured: 0 occurrences of
`code_eic`, 0 of the `17W…` prefix in 1810 nodes), so there is nothing to join unit codes to, and
`/root/projects/france/data/geo/eic-geo.json` named in the task brief is not on disk.

Form 3 compiles but does not **solve**: `solveProblem` returns `not-compiled`, and the reason lists
**35 unbound parameters, every one of the 35 the spec declares** — `DeltaP_bar`, `DeltaP_under`,
`F_bar`, `Phi`, `c_1…c_15`, `Delta_P_t_1…Delta_P_t_15`. `spec.parameters` carries no `value` key for
any of them (measured: 0 of 35 have a value). Sizing the fleet fixed the dimension; the numeric
costs and limits still have no source. Capacity *values* do exist in the dumps (NUCLEAR 62990.0 MW,
FOSSIL_GAS 10870.63, HYDRO_PUMPED_STORAGE 5046.05, …) but they belong to *types*, while the statement
prices `c_g` and bounds `P̄_g` on the fleet; mapping a type capacity onto a per-node dispatch bound is
an interpretation this fixture declines to make, and it would not raise the yield — it would change
what the compiled LP silently means.

Two further measured caveats on the one form that converted, so "LP, 61/61 rows" is read honestly:

- the LP's column count is **not** 15. `expandRow` substitutes an index *before* parsing, so
  `P_t = Σ_g P_{t,g}` (written for t={1,2}) becomes `P_t = P_{t,1} + … + P_{t,15}` and 15 new
  families — `Delta_P_t_1` … `Delta_P_t_15` — are born as *parameters* (role `cost`), not decisions.
  The fleet family `Delta_P_g` is duplicated per member in the bounds, so the fleet does bind, but
  the objective that prices it is folded through a parameter and does not reference any slot
  (objective terms naming a decision slot: **0 of 15**). The compiled LP is wider and shaggier than
  "15 generators", and it will not solve until someone gives its 35 coefficients values;
- `unsized_indices` still reports `g` after supplying `g`, and `spec.classification.note` still reads
  *"none of the 5 row(s) survived the read: unreadable"* while `spec.counts` says `read: 61, refused: 0`.
  The kind is re-decided after expansion (problem.js:1460 → `finalizeSpec`), the note is not: the
  diagnostic strings a reader would quote were computed on the pre-expansion 5 rows. Cosmetic in this
  case, dangerous if a report quotes the note instead of the counts.

## Reproduce

```
python3 tools/build-index-sets.py                     # writes the fixture (byte-stable)
node tools/index-sets-check.js                        # 9 checks: counts, traceability, refusals
node tools/index-sets-measure.js                     # prints the table, from the tree's compiler
#   --compiler <dir> is still there to measure a foreign build (e.g. git show
#   v17-wip/problem-compiler:assets/synth/problem.js > /tmp/c/problem.js, the parked version
#   that inflated form 4); with no problem.js in the tree the gate self-skips with a reason.
node tools/index-sets-measure.js --sets /tmp/adr-g3t3.json   # reproduces the ADR's invented-set "5"
```

`index-sets-measure.js` asserts two properties and prints everything else: no form may lose readable
rows when a set is supplied, and no form may lose a kind it had earned (ADR-016 §6.6). The invented
`{g,t,s,i,ell}=1..3` input **passes** those two assertions — it never makes a reading worse — while
the real-timestamp axis **fails** them (form 0: 2 readable rows → 0). So §6.6 catches the genuinely
destructive case and is silent on the merely fabricated one, which is what `index-sets-check.js` and
this file's `refused` block are for: the compiler cannot tell a supplied set that is real from one
that was typed by hand.

## What this changes for ADR-016

Nothing in the compiler, and nothing in §6.1's shape. Two claims are affected and both are the ADR's
to correct, not mine to edit from this side of the ownership boundary:

1. the §6.1 baseline "**5 of 8 forms**, 179 of 311 rows" is a measured number from **fabricated**
   index sets; measured against data the atlas actually holds it is **4 of 8, 153 of 311**;
2. §7.2 says the missing cardinality "no payload field carries". That is **still true and unrefuted** —
   `data/payload/payload.json` has no fleet dimension (and, measured here, no `code_eic` string at all:
   0 occurrences in 1810 nodes, so the EIC join the task brief assumed does not exist on this payload).
   The refinement is that the cardinality exists **outside** the payload, in the raw RTE dumps, and
   this fixture is the bridge that carries `g` across. Only `g` bridges: `t` has no source in those
   dumps at all, `i`/`ell` would be truncated or wrong, and the one form `g` unblocks still will not
   solve, because the numeric `c_g` / `P̄_g` the statement names are not in any of these files.
