# SYNTH_V15_LITERATURE — methods dossier for a deterministic model synthesizer

Repo: `/root/projects/stand1` (U3VE model stand), branch of record `master`, HEAD `9ab1a4f`. Kernel grounding: `assets/expr.js` (lexer/Pratt parser/AST/closure evaluator, binders `sum(i,lo,hi,body)`/`prod`, `varsOf`, `funcsOf`, `tryCompile`), `assets/synth/bank.js` (`U.SynthesisBank.normalize/analyze/fromText/projections`; symbols with `role ∈ {parameter, independent, output, given…}`, `equations[{id,lhs,rhs,kind,target,vars}]`, `constraints`, `datasets`, `given` flag), `assets/synth/graph.js` (`U.ModelGraph.incidence / match / dm / blocks / analyzeBank / residualPlan / numericJacobian / svd / identifiability / estimate / leastSquares / solveLinear`), `assets/synth/diagnose.js` (`U.SynthDiagnose.report` layers `ingest / structure / identifiability / fit / data` + `actions[].fix`), `assets/synth/solver.js` (`U.SynthesisSolver.solve`, damped Newton + line search), `assets/nexus/units.js` (`U.NexusUnits`, dimension vectors over `DIM_KEYS = [M,L,T,I,Th,N,J,Cur]`, `dimOf`, `checkEquation`, `unitDim`), `assets/nexus/typed.js` (`U.NexusIR`: components/ports/connections), `assets/nexus/ontology.js` (`U.NexusOntology`: domains with `potential`/`flow` units, port kinds `flow|bus|line|…`), `assets/nexus/assembler.js` (`U.NexusAssembler.assemble: model → {symbols, equations, states, parameters, outputs, constraints, diagnostics}`), `assets/nexus/dae.js` (`U.NexusDAE.solve/initial`), `assets/nexus/conflicts.js` (`U.NexusConflicts.detect/minimal`), `assets/nexus/structure.js` (`U.NexusStructure.analyze`: matching + DM + a Pantelides-ish pass + Tarjan BLT blocks). Invariants INV-1…INV-8 (`TZ_V14.md:71-78`); decisions ADR-013…ADR-017 (`ADR_INDEX.md:162-215`).

## Source provenance (read this first)

Every link below was **retrieved** on 2026-12-14 through one of four channels; the retrieval is what licences the claim: arXiv Atom API (`export.arxiv.org/api/query`, title+authors+abstract pulled), Crossref REST (`api.crossref.org/works/{doi}` resolved exactly, plus `query.bibliographic` / `query.title` searches), OpenAlex (`api.openalex.org/works?search=`, used for DOI discovery and then re-resolved through Crossref), and direct HTTP GET of official documentation pages with the status code recorded.

Six citations named in the task brief could **not** be verified through any channel. They are listed here, marked `UNVERIFIED`, and are never quoted for content — a verified substitute is used instead.

| named in the brief | what the search actually returned | verified substitute used in this dossier |
|---|---|---|
| P. Son et al., *Dimensional Analysis in Fluid Mechanics*, JFM 2018 | no such title/author pair in Crossref (`query.bibliographic`), OpenAlex (author `Son`), or arXiv; the neighbouring JFM DOIs `10.1017/jfm.2018.636`, `10.1017/jfm.2018.635`, `10.1017/jfm.2018.569` each resolve, but to unrelated papers (cross-flow control, squeeze films, Taylor dynamos) | Bakarji–Callaham–Brunton–Kutz, arXiv `2202.04643`, jour. DOI `10.1038/s43588-022-00355-5`; Fukami–Goto–Taira, arXiv `2402.17990` / `10.1017/jfm.2024.211` |
| Bethke et al., ICLR 2020, *Towards a formalisation of dimensional analysis* | absent from Crossref, OpenAlex and arXiv (`au:"Bethke"` → no such title) | Constantine–del Rosario–Iaccarino, arXiv `1708.04303`; Villar–Yao–Hogg–Blum-Smith–Dumitrascu, arXiv `2204.00887` |
| Krenn et al., *β-Pi* / *Assumption-Lean Regression with Buckingham Pi*, AAAI 2022 | arXiv `ti:"b-Pi"` → B-meson decays only; `all:"assumption-lean" AND all:"Buckingham"` → empty; Crossref returns unrelated assumption-lean regression papers | Bakarji et al. `10.1038/s43588-022-00355-5` (same programme, verified venue), Podina et al. arXiv `2411.15919` |
| STRIPAT (Bellu et al.) | `all:"STRIPAT"` in arXiv → empty; Crossref finds only a Chinese city's CO₂ decoupling acrostic | DAISY via Saccomani–Audoly–Bellu–D'Angiò, `10.1016/j.compbiomed.2010.02.004` and `10.1109/MED.2008.4602152` |
| SIAD (Ligon–Bell) | Crossref/OpenAlex return no Ligon–Bell identifiability paper; "Ligon" in this literature resolves to **GenSSI** | Ligon–Fröhlich–Chiş–Banga–Balsa-Canto–Hasenauer, *GenSSI 2.0*, `10.1093/bioinformatics/btx735` |
| SETG / Suggestive Expression Tree (Gathmann et al. 2021) | not in Crossref title search nor arXiv | Kammerer–Kronberger–Burlacu–Winkler(–Affenzeller), arXiv `2109.13895` — same Linz group, and its abstract explicitly claims a **deterministic** SR algorithm |
| Ballardini et al. 2021, identifiability ranking | no record found | Brun–Reichert–Künsch `10.1029/2000wr900350`; Machado et al. `10.1016/j.envsoft.2009.05.001`; Tuncer–Le `10.1016/j.mbs.2018.02.004` |
| SmallAN, DAISP, GenSA(identifiability flavour), StrInv, SAIGA | none resolvable; `GenSA` on CRAN is *Generalized Simulated Annealing* (`10.32614/cran.package.gensa`) — a different thing, and stochastic | the tool families are covered by `10.1093/bioinformatics/btu006` (Raue/Karlsson/**Saccomani**/Jirstrand/Timmer, three-approach comparison) and `10.1371/journal.pone.0027755` (Chis/Banga/Balsa-Canto critical comparison), plus Pogudin's Maple SI application `10.1145/3493492.3493497` |

Doc URLs actually fetched today (HTTP 200 unless noted): `docs.sympy.org/latest/modules/solvers/solvers.html`, `…/polys/reference.html`, `…/matrices/matrices.html`, `…/simplify/simplify.html`, `…/core.html`, `sundials.readthedocs.io/en/latest/ida/`, `build.openmodelica.org/Documentation/OpenModelica.Scripting.html`, `web.casadi.org/` (200; `web.casadi.org/theory/` → 404), `github.com/SciML/StructuralIdentifiability.jl`, `github.com/pogudingleb/SIAN`, `symfit.readthedocs.io/en/stable/`, `gplearn.readthedocs.io/en/stable/`, `modelica.org/documents/ModelicaSpec34.pdf`, `en.wikipedia.org/wiki/{Dulmage–Mendelsohn_decomposition, Bond_graph,Buckingham_pi_theorem,Fisher_information_matrix,Cramér–Rao_bound,Schur_complement}`. Dead today: `docs.sympy.org/latest/modules/solvers/polysys.html` (404), `openmodelica.org/doc/OpenModelicaUsersGuide/latest/…` (404), `casadi.readthedocs.io` (404), `strinv.sourceforge.io` (404), `ida.biocad.org` (unreachable).

## §0 Abstract — ten capabilities the kernel must gain, and the source that justifies each

The kernel today answers "is this bank solvable and is this fit trustworthy". v15 must answer "what model does this bank of fragments imply, is it identifiable, what would make it identifiable, and with what guarantee". Each capability below is stated with the single source that licenses it.

1. **Identifiability verdict per parameter as a fibre, not a boolean** (`locally-identifiable`,
   orbit `{+√k, −√k}`, plus the combinations that *are* determined) ← arXiv `2507.19884`
   (Rey Barreiro–Baberuxki–Mebratie–Villaverde–Seiler): *"discrete symmetries are the origin of
   parameters which are structurally locally identifiable, but not globally"*; and
   `10.1371/journal.pone.0110261` (Meshkat–Kuo–DiStefano) for reporting identifiable combinations.
2. **Algebraic elimination over a bank (input–output relations without derivatives)** ← arXiv
   `2111.00991` / `10.1137/22M1469067` (Dong–Goodbrake–Harrington–Pogudin, projection-based
   elimination), `10.1002/cpa.21921` (Hong–Ovchinnikov–Pogudin–Yap: an algebraic criterion that
   *"yields a deterministic algorithm"*), `10.3390/a14090255` (Gerbet–Röbenack: Gröbner/ideal
   approach needs no differential algebra for polynomial systems).
3. **Practical identifiability with intervals that mean something** ← `10.1093/bioinformatics/btp358`
   (Raue et al., profile likelihood detects structural *and* practical non-identifiability), arXiv
   `2004.00231` / `10.1007/s11222-021-10012-y` (deterministic trust-region profiling),
   `10.1016/j.coisb.2021.03.005` (Wieland et al., definitions).
4. **A deterministic "measure these k quantities" recommendation with a provable bound** ←
   `10.1007/BF01588971` (Nemhauser–Wolsey–Fisher: greedy on monotone submodular is
   `(1−1/e)`-optimal), Fedorov optimal-experiment theory (`10.2307/2334826`,
   `10.1137/1.9780898719109`), observability-based placement in power grids
   (`10.1109/tpwrs.2014.2356797`, `10.1016/S1474-6670(17)48111-0`).
5. **Dimensionally-consistent candidate generation as a hard prior** ← arXiv `2202.04643` /
   `10.1038/s43588-022-00355-5` (Bakarji–Callaham–Brunton–Kutz, Buckingham-π learning), arXiv
   `2204.00887` (Villar et al.: units equivariance as an exact group action), arXiv `1708.04303`
   (Constantine et al.: the π set is *not unique* — hence the canonicalisation requirement),
   arXiv `2411.15919` and `2503.19043` (DA cuts SR cost and lifts recovery to 91.6 % on Feynman-AI).
6. **Exhaustive, deterministic symbolic regression with semantic de-duplication** ← arXiv
   `2109.13895` (Kammerer–Kronberger–Burlacu–Winkler: *"a deterministic symbolic regression algorithm
   … uses a context-free grammar"*), survey arXiv `2512.15920`.
7. **One fixed model-selection score (BIC/MDL + coverage penalty + total tie-break order)** ←
   `10.1214/aos/1176344136` (Schwarz), arXiv `2507.13033` (Desmond: exhaustive SR + MDL removes both
   the unknown failure probability and the unjustified selection assumptions), arXiv `2304.06333`
   (Bartlett et al.: non-uniform structural prior).
8. **Typed-port graph → equation bank, and ARRs as falsification residuals** ←
   `10.1007/978-1-84882-882-7_6` (Borutzky, causality + equation generation),
   `10.1016/0016-0032(85)90064-x` (Bos–Tiernego), `10.1016/j.ifacol.2017.08.208` (Lunze, ARRs by
   elimination), `10.1016/j.simpat.2005.05.003` and `10.7148/2006-0166` (diagnostic bond graphs;
   evaluating ARRs **without** a symbolic engine), `10.36001/phmconf.2010.v2i1.1946` (diagnosability).
9. **Structural DAE index reduction and a deterministic, block-local solve order** ←
   `10.1137/0909014` (Pantelides), `10.1023/a:1021998624799` + arXiv `1411.4129` (Pryce Σ-method:
   offsets *"imply a block-triangular form"*), `10.1137/0914043` (dummy derivatives),
   `10.1137/S1064827595289996` (consistent initialisation).
10. **Guaranteed parameter intervals and projection onto named observables** ←
    `10.1016/0096-3003(83)90001-2` (interval Newton), `10.1007/978-3-642-58988-1_13`
    (Kieffer–Walter bounded-error estimation), `10.1007/978-3-540-39422-8_23` (affine vs interval
    accuracy); `10.1137/0205021` (Rose–Tarjan–Lueker elimination orderings) +
    `10.1016/S0004-3702(99)00059-4` (Dechter bucket elimination / induced width) for the reduction,
    Schur complement definition verified at `en.wikipedia.org/wiki/Schur_complement`.



---

## §1 Structural identifiability for ALGEBRAIC parameterised systems

**Distinguish three questions the kernel currently conflates into one boolean.** (i) *Structural/observational*: with infinitely precise data, is θ determined at all? (ii) *Global vs local*: is it determined **uniquely**, or only up to a finite set of conjugates (`a = ±√k`, `θ ↔ 1/θ`, permutation symmetries)? (iii) *Parameter reduction*: if θ is not determined, which **combinations** of θ are? `ModelGraph.identifiability` answers only (i)-ish, via numeric rank of a central-difference Jacobian (`assets/synth/graph.js:307-355`), and reports `identifiable | partially-identifiable | unidentifiable`. That is a rank statement about the fit at one θ, not a statement about the model — which is precisely INV-3 ("структурная квадратность ≠ идентифицируемость").

### 1.1 Methods, stated as input → output

| method | input | output | deterministic | complexity | notes for an algebraic (non-ODE) bank |
|---|---|---|---|---|---|
| **Generating series / Taylor-coefficient count** (Vajda lineage; comparison in `10.1093/bioinformatics/btu006`) | ODE + outputs, symbolic coefficients | rank of the map θ → first *k* Taylor coefficients; `k` grows until it stabilises | yes (symbolic) | exponential in `k`; unusable without a CAS | for a purely algebraic bank the "series" degenerates: there is no time, so the coefficient count reduces to the **algebraic** elimination below. Do not implement this here. |
| **DAISY** (Saccomani–Audoly–Bellu–D'Angiò, `10.1016/j.compbiomed.2010.02.004`, `10.1109/MED.2008.4602152`; differential-algebra framing in Margaria–Riccomagno–Chappell–Wynn `10.1016/S0025-5564(01)00079-7`) | polynomial/rational ODE model, known inputs & measured outputs | per-parameter verdict: *globally identifiable / locally identifiable (not global) / not identifiable*, plus the non-identifiable combination relation | yes (differential algebra, characteristic set) | high (differential Gröbner); fails on medium models | we take its **verdict vocabulary**, not its engine |
| **Differential/algebraic Gröbner & characteristic sets, projection-based elimination** (Dong–Goodbrake–Harrington–Pogudin, arXiv `2111.00991`, jour. `10.1137/22M1469067`) | model as polynomial system with inputs/outputs/states/parameters | a description of the **differential-algebraic relations among the I/O variables** (input-output equations), then identifiability from their coefficients | the elimination is deterministic; the *ranking/selection* is where cost explodes | singly-exponential in the number of variables; the paper's point is that projection beats general-purpose elimination by orders of magnitude | **this is the one to imitate**: our case is the degenerate, easier one — no derivatives at all, so it is plain polynomial elimination (ideal projection / lex Gröbner), which is what `bank.js` equations already are |
| **Algebraic-geometry via ideals & Gröbner bases, no differential algebra** (Gerbet–Röbenack, `10.3390/a14090255`) | polynomial state-space system | local/global identifiability results from distinguishability | yes | Gröbner cost | confirms: for algebraic banks you do not need differential machinery at all |
| **Global identifiability criterion + SIAN** (Hong–Ovchinnikov–Pogudin–Yap, `10.1002/cpa.21921`) | ODE model | decides global identifiability; theory gives a **deterministic** algorithm, the released tool randomises with a bounded error probability | deterministic variant: yes; SIAN: no (randomised, probability-of-correctness bounded) | heavy, but the paper's contribution is tractability | read for: *"we rigorously derive an algebraic criterion for global identifiability (this is an analytic property), which yields a deterministic algorithm"* — i.e. randomness is an optimisation, never a necessity |
| **Discrete-symmetry identification** (Rey Barreiro–Baberuxki–Mebratie–Villaverde–Seiler, arXiv `2507.19884`) | control/ODE model, measured outputs | detects parameters that are **locally but not globally** identifiable and *characterises the symmetry group* acting on them; verified abstract: *"discrete symmetries are the origin of parameters which are structurally locally identifiable, but not globally"* | yes (the symmetry test is algebraic) | moderate; group is finite and small for realistic banks | **the cheapest route to the right verdict shape for this kernel** — see 1.2 |
| **Identifiable-combination extraction** (Meshkat–Kuo–DiStefano, `10.1371/journal.pone.0110261`; Eisenberg–Hayashi subset profiling, arXiv `1307.2298`) | non-identifiable model + its I/O equations | the maximal set of parameter **combinations** that *are* identifiable | yes (combinatorial search over subsets, can be made deterministic by fixed order) | `2^p` naive, prunable by rank monotonicity | directly actionable for `diagnose.js` actions: instead of "parameter a is unidentifiable", say "**a/b is identifiable — measure or fix the ratio**" |
| **Local identifiability via parameter-state symmetries** (Borgqvist–Browning–Ohlsson–Baker, arXiv `2603.11387`); Lie symmetries (Massonis–Villaverde, `10.3390/sym12030469`) | ODE model | identifiable combinations = universal invariants of the symmetry group | yes for the linear/first-order cases | — | out of scope for v15 (needs the differential structure we don't have), but it is why "identifiable ⇔ invariant of the symmetry group" is the right conceptual frame |

### 1.2 The cheapest **sound** way to report "identifiable up to a finite group"

Do not implement Gröbner bases in ES5. The kernel already has everything needed for a *finitely-many-solutions* verdict, and it costs one extra linear-algebra pass:

1. **Structural pre-filter (free).** `ModelGraph.match` + `dm`: if the block containing θ is
   column-deficient, no amount of data helps — report `structurally-unidentifiable` and stop.
   Exact, graph-only, already present.
2. **Local rank test (present).** `numericJacobian` + `svd` at a candidate θ̂: `rank == p` ⇒ θ is
   *locally* identifiable (finite fibre, by the implicit function theorem; this is exactly what the
   rank statement licenses and nothing more).
3. **Fibre enumeration via a deterministic sign/branch scan — this is the new part.** The
   non-uniqueness of algebraic models is dominated by a handful of *decidable* branch structures,
   each of which the kernel can enumerate without a CAS:
   - **Sign symmetry**: substitute `x ↦ −x` for every `x` appearing only under an even-power or
     `sqrt` node in the AST (`Expr.parse` gives node types; `varsOf` gives support). If all
     equations are invariant under the substitution, the orbit `{+√k, −√k}` is exact and the group is
     `Z₂`. Generalise: for each symbol, collect the exponent multiset of its occurrences; a
     common divisor `d > 1` of all exponents (after normalising `sqrt(x) → x^(1/2)`) yields a
     `d`-fold or `Z_d` ambiguity.
   - **Reciprocal/permutation symmetry**: normalise each equation into a canonical sorted term list
     (a "signature string"), then test whether a **fixed transposition of parameter names** maps the
     signature multiset onto itself. Two parameters with equal signatures are in one orbit. Cost:
     `O(p²)` signature comparisons, `p` = number of parameters.
   - **Residual-orbit confirmation**: for each candidate generator `g` found above, evaluate the
     residual vector `r(θ̂)` and `r(g·θ̂)` (reuse `residualPlan` items). If `‖r(g·θ̂)‖ ≤ tol·‖r(θ̂)‖`
     for **every** data window in scope, the orbit is real, not an artefact of local structure.
     This is sound in the only sense available numerically: it is verified against the model, not
     assumed (INV-1).
4. **Verdict object**: instead of `verdict: "identifiable"`, emit

   ```
   { status: "locally-identifiable", fibre: [{a: 1.42}, {a: -1.42}],
     group: { type: "Z2", generator: "a -> -a", verified: "residual-orbit" },
     invariants: ["a^2"],                       // what IS determined, per §1.1 last-but-one row
     orbits: [["a","b"]],                        // permutation-coupled parameters
     method: "sign-exponent + residual-orbit" }
   ```

   `invariants` (identifiable combinations) is the honest deliverable; `fibre` is the price of
   not fixing a branch; and `verified` states how the group was established, which is what INV-7
   demands of any displayed number.

5. **Complexity**: step 1 `O(E·V)`; step 2 `O(m·p²)` (already paid today); step 3 `O(p·E)` AST
   scans + `O(#generators · residuals)` evaluations. For an Atlas bank of 400 equations × 20
   parameters × 4096 rows this is a few hundred thousand evaluations — seconds, not minutes.

**What this does NOT claim:** it does not prove there are *no other* solutions of the algebraic system (only full elimination does). State that as a limitation string in the verdict — the kernel's honesty contract is worth more than a false universal.

---

## §2 Practical identifiability

`ModelGraph.identifiability` gives a rank and a crude `1/σ` "uncertainty". That is a linearisation statement at one point; it says nothing about whether the data window *practically* pins θ.

| method | input | output | deterministic | cost | use here |
|---|---|---|---|---|---|
| **Profile likelihood** (Raue, Kreutz, Maiwald, Bachmann, Schilling, Klingmüller, Timmer, *Bioinformatics* 25:1923–1929 (2009), DOI `10.1093/bioinformatics/btp358`; Crossref abstract, verbatim: *"We suggest an approach that exploits the profile likelihood. It enables to detect structural non-identifiabilities, which manifest in functionally related model parameters. Furthermore, practical non-identifiabilities are detected, that might arise due to limited amount and quality of experimental data. Last but not least confidence intervals can be derived… can be used for experimental planning and for model reduction."*) | residuals `r(θ)`, one θᵢ | for a grid of θᵢ values, `min_{θ₋ᵢ} SSR(θ)` → curve → CI where `ΔSSR ≤ χ²_{1−α,1}` | **yes**, if the inner minimiser is deterministic (damped Newton `solver.js:81` already is) and the outer grid is fixed | `|grid| × inner LS`, each inner LS ≈ current `leastSquares` (60 iterations × p² normal equations) | **the right CI mechanism for v15.** Structural non-identifiability shows as a *flat* profile; practical as a *wide but finite* one. Same machinery distinguishes them. |
| **Robust profile via trust region** (Fischer–Lewis, arXiv `2004.00231`, jour. `10.1007/s11222-021-10012-y`) | penalised/profile objective, box bounds | CI endpoints without a naive constrained solver blowing up | yes (deterministic trust-region steps) | same order as LS | verified abstract: *"we address this problem by computing profile likelihood confidence intervals via a trust-region approach, where steps computed based on local approximations are constrained to regions where these approximations are sufficiently"* accurate — take the **step rule and the failure semantics**, not the code: it exists precisely because naïve profiling misleads |
| **Fisher information / Cramér–Rao** (`en.wikipedia.org/wiki/Fisher_information_matrix`, `…/Cramér–Rao_bound`; FIM-driven reduction in Machado et al. `10.1016/j.envsoft.2009.05.001`) | J at θ̂, noise variance σ² | `CRLB = (JᵀJ/σ²)⁻¹` ⇒ per-parameter standard errors, `det(FIM)` as a scalar design score | **yes** (one SVD + one inverse of a p×p SPD matrix) | `O(m p² + p³)` | already 90 % present: `numericJacobian` gives J, `svd` gives the pseudo-inverse path. Missing only σ² (must be **declared**, never invented — INV-1) and the eigen-decomposition of `FIM⁻¹` for the ellipse |
| **Wald intervals** | θ̂, `se_i` | `θ̂ ± z·se_i` | yes | `O(1)` | keep as the cheap badge; label it `linearised` and forbid it when the profile is non-convex |
| **Identifiability ranking / model reduction by profiling** (Maiwald et al., `10.1371/journal.pone.0162366` — *"Driving the model to its limit: profile likelihood based model reduction"*; Brun–Reichert–Künsch `10.1029/2000wr900350`; Tuncer–Le `10.1016/j.mbs.2018.02.004`) | model + data | per-parameter rank of "worth estimating"; fixed/free partition that keeps SSR within tolerance | yes (grid + deterministic inner LS) | `p ×` profiling | **this is the answer to "which parameters to fix so the model closes"** and it feeds `diagnose.actions` directly |
| MCMC / Bayesian posterior sampling | — | — | **no** | — | excluded: INV-5 byte-reproducibility and "no network, no external libs" make an MCMC-based identifiability report unusable as evidence |
| Multi-start global optimisation | — | — | **no** unless the start set is fixed | — | acceptable only as a *deterministic grid* of starts, never RNG |

**Deterministic set chosen for v15:** FIM/CRLB (immediate), profile likelihood with a fixed θ grid and the existing damped-Newton inner solver, Wald as the cheap display, and profile-based ranking to decide fix-vs-estimate. No MCMC, no random restarts, no bootstrapping.

---

## §3 Experiment / observation completion ("measure these 2 quantities")

**The problem in kernel terms.** `dm()` already names the *structurally* missing symbols (`gapReport → unknownsWithoutValue`, `assets/synth/graph.js:196-213`, exposed as `analyzeBank().gap`), and `identifiability().parameters_ranked` names numerically invisible parameters. Neither answers *"which single additional measurement raises the rank most"*. That is a set-selection problem, and the theory says it is a **monotone submodular** one, so a deterministic greedy is within `1 − 1/e` of optimal — which is the strongest guarantee obtainable cheaply.

| mechanism | input | output | deterministic | cost | verdict for us |
|---|---|---|---|---|---|
| **Greedy submodular maximisation** (Nemhauser–Wolsey–Fisher, `10.1007/BF01588971`: for monotone submodular `f`, greedy returns `S` with `f(S) ≥ (1−1/e)·f(OPT)`) | ground set `C` of candidate measured symbols; `f(S) = rank(J|_{columns/rows activated by S})` | ordered list `S*`, `|S*| = k`, with per-step marginal gain | **yes** — no RNG, ties broken by lexicographic symbol order | `O(k · |C| · cost(rank))`; rank via existing `svd` | **adopt.** Rank of a Jacobian restricted to an active row set is monotone and submodular (rank functions of matrices are the textbook submodular example), so the guarantee applies to the *relaxed* problem; report it as a bound, not as optimality |
| **D-optimality / A-optimality experiment design** (Fedorov's theory, review `10.2307/2334826`; Pukelsheim, *Optimal Design of Experiments*, SIAM `10.1137/1.9780898719109`; convex/relaxed formulations throughout the optimal-design literature) | candidate design points/sensors, FIM `M(ξ)=Σ w_i f_i f_iᵀ` | weights `w ≥ 0, Σw = 1` maximising `det M` (D) or `−tr M⁻¹` (A) | continuous relaxation yes (deterministic Frank-Wolfe); exact integer design is NP-hard | `O(|C| p²)` per exchange step | **adopt as the *score*, not as the solver**: use `Δ log det(JᵀJ + λI)` as the marginal gain inside the greedy. It is smooth, scale-free, and deterministic — better behaved than raw rank, which is a step function and gives zero gradient for the first useful sensor |
| **Observability-Gramian / FIM-based sensor placement in power & network systems** (Qi–Sun–Kang, `10.1109/tpwrs.2014.2356797`, empirical observability Gramian for PMU placement; Maquin–Luong–Ragot, `10.1016/S1474-6670(17)48111-0`, *Observability Analysis and Sensor Placement*; Bartos–Kerkez river-network placement `10.1002/essoar.10504108.1`) | dynamic model, candidate measurement locations | selected set maximising a Gramian/FIM criterion | yes (their heuristics are greedy) | `O(k·|C|·sim)` | domain-adjacent (energy nodes!), use for the *narrative* and for candidate pruning by graph distance |
| **Sparse sensing for linear/quadratic observations** (compressed-sensing-flavoured placement) | measurement operator | minimal row subset retaining rank | yes | greedy or ILP | subsumed by the rank-gain greedy; the sparsity prior adds nothing we can compute honestly without a solver |
| **Mutual information / information gain ranking** | predictive variance with vs without measurement | `IG(c) = ½ log( σ²_before / σ²_after )` | yes | `O(|C| · p²)` | equivalent to the log-det gain for Gaussian linearisation; cheaper to explain to a user — **use this wording in the UI** |
| Structural (graph-only) completion | DM under-determined block, incidence | minimum set of symbols to *assign* (input-ise) to make the block square | **yes, exactly** | Hopcroft–Karp on the residual block | **must run first**: it is exact and free, and it tells you the *minimum number* of extra measurements, i.e. the `k` to hand to the greedy. `gapReport` already produces the list; it just doesn't rank it |

### 3.1 The deterministic recipe (implementable in one file)

```
augment(bank, struct, ident, candidates, k):
  # 0. k is not a parameter, it is a theorem: k = |unmatchedVariables of the under-determined block|
  #    (structural minimum). Cap at min(k, 4) for the UI.
  S ← ∅ ; F ← rows already measured (datasets/symbols with given=true)
  for step in 1..k:
     best ← null
     for c in candidates sorted by (symbol order):           # deterministic tie-break
        Δ ← logdet( Jᵀ(F ∪ {c rows of c}) + λI ) − logdet( JᵀF + λI )   # λ = 1e-9·tr/p, fixed
        gain_rank ← rank(J(F ∪ {c})) − rank(J(F))                        # reported alongside
        if (gain_rank, Δ) > (best.gain_rank, best.Δ) lexicographically: best ← {symbol:c, …}
     if best.gain_rank == 0 and best.Δ < ε: break          # honest: nothing helps; report why
     S ← S ∪ best ; F ← F ∪ rows(best.symbol)
  return { needed: k, chosen: S, rank_after, residual_gap: k − |S|,
           bound: "greedy ≥ (1−1/e)·optimal for the log-det surrogate",
           fix: "declare symbol X as given / attach a dataset" }     # INV-4 requires .fix
```

Determinism: fixed candidate order, fixed λ, no randomised SVD (`svd` here is a fixed-order Jacobi sweep), `logdet` from the same sweep's singular values ⇒ byte-identical (INV-5). Soundness caveat to put in the report: rank gain is computed on a **linearisation at θ̂**, so it is practical, not structural; the structural half (`k`, and the *which symbols could ever help* filter) comes free from DM and is what makes the recommendation defensible before any data exists.

---

## §4 Buckingham π as a hard prior for candidate-law generation

**What we already own and what is missing.** `assets/nexus/units.js` is a full dimension algebra: `DIM_KEYS = [M,L,T,I,Th,N,J,Cur]`, `dim()`/`addDim()`/`scaleDim()`/`sameDim()`, a unit parser, `dimOf(ast, ctx)` walking the Expr AST, and `checkEquation(lhs, rhs, symbols)` returning `{ok, reason, lhs, rhs}`. `U.NexusOntology` gives every port a `domain`, a `kind` (flow/bus/line), `potential`/`flow` units, and every symbol a `unit` + `quantity`. **The dimension matrix exists implicitly as per-symbol vectors; the π-space (its integer nullspace) is never computed, and nothing uses it to _generate_ anything.** That gap is the whole of §4.

### 4.1 Methods, as input → output

| method | input | output | determinism | cost | repo mapping |
|---|---|---|---|---|---|
| **Buckingham π as an integer nullspace** (statement verified at `en.wikipedia.org/wiki/Buckingham_pi_theorem`, HTTP 200) | `n` variables with unit signatures, `k` base dimensions | dimension matrix `D ∈ Z^{k×n}`; nullspace basis `Π ∈ Z^{n×(n−k)}` ⇒ `n−k` independent groups; any law `f(x)=0` ⇔ `g(π)=0` | **yes, exactly** — fraction-free integer elimination | `O(k·n²)`; exponents stay ≤ 4 in energy models, so rationals never blow up | new `U.DimSpace.groups(units)` on top of `NexusUnits.unitDim` + `ModelGraph.solveLinear` |
| **Relevance / non-uniqueness filtering of the π set** (Constantine–del Rosario–Iaccarino, arXiv `1708.04303`: *"Classical dimensional analysis has two limitations: (i) the computed dimensionless groups are not unique, and (ii) the analysis does not measure relative importance of the dimensionless groups"*; their two algorithms are a response surface and a finite-difference sweep over controllable independent variables*) | group set + evaluations at a controlled design | a unique, *relevant* subset, ordered by sensitivity | deterministic once the design grid is fixed (their two algorithms are response-surface and finite-difference based) | `O(#designs)` model calls | `U.DimSpace.rank(groups, sens)` fed from `numericJacobian` gradients — no new simulator |
| **Units-equivariant learning** (Villar–Yao–Hogg–Blum-Smith–Dumitrascu, arXiv `2204.00887`: units equivariance is *"the exact symmetry that follows from the requirement that relationships among measured quantities of physics relevance must obey self-consistent dimensional scalings"*; they express it as a non-compact group action, build a dimensionless input, then infer there) | raw variables + unit signatures | a model that rescales correctly under unit change **by construction** | yes (re-parameterisation, not sampling) | unchanged | the correctness argument for §4.2 — cite it in the ADR, no code |
| **π-space regression** (Bakarji–Callaham–Brunton–Kutz, arXiv `2202.04643` = `10.1038/s43588-022-00355-5`, *"an automated approach using the symmetric and self-similar structure of available measurement data to discover the dimensionless groups that best collapse this data"*; application-level: Fukami–Goto–Taira `10.1017/jfm.2024.211`, arXiv `2402.17990`) | variables, data | regressed law in π-space; the basis itself chosen for parsimony | their basis *search* has stochastic variants → **take only the deterministic π-basis + deterministic regression** | regression cost only | `U.DimSpace.regress` = existing `leastSquares` on transformed features |
| **DA as an SR accelerator** (Podina–Darooneh–Grewal–Kohandel, arXiv `2411.15919`: *"nondimensionalizing datasets reduces the number of input variables, simplifies the search space, and ensures that derived equations are physically meaningful"*; Bruneton, arXiv `2503.19043`, builds a DA engine into SR and reports 91.6 % exact recovery on Feynman-AI — *"surpassing all previous SR methods by over 20 percentage points"*) | grammar + units | pruned grammar, smaller space | yes (pre-filtering) | linear in grammar size | the default use: **prune**, do not regress in π-space by default |

### 4.2 Generating only dimensionally-consistent terms

Write candidate generation as a **typed bottom-up enumeration** over the AST node kinds that `Expr` already produces, so the synthesizer emits ASTs, not strings (which keeps `compile`/ `varsOf`/`funcsOf`/`residualPlan` reusable unchanged):

```
judgement:  Γ ⊢ e : d        Γ = symbol → dim vector, from bank.symbols[k].unit via NexusUnits.unitDim

  c                         ⊢ 1                     (numeric literal is dimensionless)
  x ∈ Γ                     ⊢ Γ(x)
  e1 + e2 , e1 − e2         ⊢ d    iff dim(e1) = dim(e1') = d      ← kills most of the tree
  e1 * e2                   ⊢ addDim(d1,d2,+1)
  e1 / e2                   ⊢ addDim(d1,d2,−1)
  e ^ p                     ⊢ scaleDim(d,p)   (p ∈ {integers, halves}; reject otherwise)
  sin|cos|tan|exp|ln|log|log10|log2|sinh|cosh|tanh|asin|acos|atan(e)   ⊢ 1  iff NexusUnits.dimensionless(d)
  sqrt(e) ⊢ d/2 ;  abs|sign|step|floor|ceil|round(e) ⊢ d
  min|max|clamp|lerp|smoothstep|hypot  ⊢ common d of args (hypot: d; lerp: d of a,b)
  sum(i,lo,hi,body)         ⊢ dim(body)·dim(i)  — and index bounds must be dimensionless
  lhs = rhs                 ⊢ well-formed iff dim(lhs) = dim(rhs)   (== NexusUnits.checkEquation)
```

Prune at *construction* time, not at acceptance time: when an `+` sees two distinct `d`, the subtree is never generated. That is what makes an exhaustive search affordable (§5).

Two hardening details specific to this kernel:

- **Missing units silently pass.** `dimOf` returns `{ok:true, dim: dim({}), known:false}` for a
  symbol with no `unit` (`assets/nexus/units.js:233-236`, inside `dimOf` from `:226`). An Atlas-derived bank where 60 % of
  symbols carry no unit would therefore be judged dimensionally trivially consistent. The generator
  must treat `known:false` as *unknown dimension* — generate candidates for every plausible `d`,
  and **report the count** of unknown-unit atoms (INV-6: coverage measured and declared).
- **π-basis canonicalisation.** If atoms are π-monomials `∏ x_i^{Π_ij}` instead of raw symbols, the
  basis must be normalised, or two runs on the same bank give different term sets (INV-5 violation).
  Fix it by: (a) columns ordered by symbol name; (b) basis vectors reduced to lexicographically
  smallest integer form (one Hermite step); (c) `Π` sign convention `+1` on the pivot entry.
  This is the concrete antidote to the non-uniqueness Constantine et al. name.

### 4.3 Pruning an existing grammar / repairing an existing bank

For banks that already have equations (the Atlas case) use dimensions as filter + advisor: `checkEquation` per equation → `consistent | inconsistent | unknown-unit` partition; for each `inconsistent`, solve `D·q = d_lhs − d_rhs` over *only the symbols present in that equation* and offer `"multiply RHS by <symbol> [Pa·s]"` as the `fix` string. Derived, not invented (INV-1), and actionable (INV-4).

---

## §5 Deterministic / exhaustive symbolic regression + model selection

### 5.1 Search mechanisms

| approach | input | output | determinism | cost |
|---|---|---|---|---|
| **Exhaustive enumeration with syntactic constraints + semantic de-duplication** (Kammerer–Kronberger–Burlacu–Winkler–Affenzeller, arXiv `2109.13895`; verified abstract: *"we introduce a deterministic symbolic regression algorithm specifically designed to address these issues. The algorithm uses a context-free grammar to produce models that are parameterized by a non-linear least squares local optimization procedure"* — the fitted-parameters-by-local-LS design is exactly what `solver.js`/`leastSquares` already are, so the analogy with this kernel is structural, not decorative) | CFG, depth/size bounds, feature set, data | the complete set of semantically-distinct models up to the bound, each LS-fitted | **yes** — order is structural; the paper's contribution is that *semantic* dedup (identical fitted behaviour ⇒ one representative) beats syntactic dedup | `O(|Σ|^Nmax)` before pruning; the paper guarantees finiteness of the enumeration *"by structural restrictions as well as a caching mechanism for detecting semantically equivalent solutions"*, and *"Enumeration order is established via heuristics designed to improve search efficiency"*. The practical depth bound (`Nmax ≈ 12–16`) is **our estimate from the fit cost in §5.3**, not a figure taken from the paper |
| SETG-style *suggestive* enumeration — **UNVERIFIED** citation, see §Provenance | data, operators | a restricted operator/monomial set per target, containing the true model with high probability | deterministic given thresholds | linear in data | adopt the *idea*, drop the citation: §4.2 already gives an **exact** (not probabilistic) restriction, because we have units rather than statistics |
| GP (`gplearn.readthedocs.io/en/stable/`, 200), simulated annealing (GenSA CRAN `10.32614/cran.package.gensa`), MCTS deep SR (Kamienny–Lample–Lamprier–Virgolin, arXiv `2302.11223`) | — | — | **no** (population RNG / temperature / rollouts) | — | rejected: violates INV-5, offers no completeness statement (see §13) |
| Identifiability-first model reduction (Massonis–Villaverde–Banga, `10.1371/journal.pcbi.1011014`, *"distilling identifiable and interpretable dynamic models from biological data"*; Maiwald et al. profile-likelihood reduction `10.1371/journal.pone.0162366`) | candidate set + identifiability filter | the reduced model that stays identifiable and fits within tolerance | yes, given a fixed candidate set | `#candidates ×` filter | **pipeline order matters**: filter by identifiability *before* ranking by accuracy |

### 5.2 One fixed, computable ranking formula

Desmond (arXiv `2507.13033`) is the reason to prefer MDL here: verified abstract says traditional algorithms have *"an unknown (and likely significant) probability of failing to find any given good function"* and suffer from *"ambiguity and poorly-justified assumptions in their function-selection procedure"*, and the proposal is *"exhaustive search and model selection by the minimum description length principle, which allows accuracy and complexity to be directly traded off"*. Schwarz gives the concrete penalty (`10.1214/aos/1176344136`); Bartlett–Desmond–Ferreira (arXiv `2304.06333`) add that the structural prior must be non-uniform (*"a human will naturally prefer the \"simpler\" expression … This suggests a non-uniform prior on functions, which is, however, rarely considered within a symbolic regression (SR) framework"*).

Everything below is computable from values `leastSquares` already returns:

```
n_eff = fit.rows_used                        (NOT rows_total)
p     = number of fitted free parameters     (literals that were optimised count)
k     = AST node count of lhs+rhs (binders sum/prod counted as 4 nodes)
logL  = -(n_eff/2) * ( ln(2*pi*SSR/n_eff) + 1 )        # Gaussian i.i.d. residuals
BIC   = k*ln(n_eff) - 2*logL                           # Schwarz structure penalty
DUP   = 2*(#distinct symbols + #distinct functions)*ln(n_eff)   # explicit non-uniform prior
PEN   = gamma * (1 - coverage) * n_eff                 # gamma := 4.0, fixed in the module
score = roundTo(BIC + DUP + PEN, 1e-6)
```

`coverage` is `fit.coverage` (`assets/synth/graph.js` — `used / plan.items.length`); `gamma` is a **declared constant, never per-case tuned** (an ad-hoc weight is a hidden random seed).

**Tie-break ladder — a total order, which is what makes the report byte-reproducible (INV-5):**

1. lower `score`;
2. fewer AST nodes `k`;
3. fewer distinct symbols;
4. dimension-consistent (`NexusUnits.checkEquation.ok`) before not;
5. fewer transcendental calls (`Expr.funcsOf` counts);
6. lexicographic on the canonical string form: operands of `+`/`*` sorted, `a−b → a + (−1)*b`,
   `a/b → a * b^(-1)`, `^` exponent normalised;
7. lexicographic on the source equation/node id.

Compare step 1 on `toPrecision(10)` strings, not `===` — mirrors the existing convention `singular: s.map(x => Number(x.toPrecision(8)))` in `identifiability()`.

### 5.3 What a candidate is, and the budget

A candidate is a *pair* (skeleton AST, fit): `Expr.tryCompile` → `residualPlan` (ADR-016 — a law unrolls per data row, an aggregate stays single; **a generated candidate must be labelled law/aggregate by construction**, else it is solvable but not fittable) → `leastSquares` → `identifiability` gate → `score`. Candidates with `trusted === false` stay in the table, flagged; deleting them silently would break INV-6.

Budget: with §4.2 pruning, a typical energy bank yields 8–25 atoms; depth ≤ 4, ≤ 12 nodes, ≤ 3 atoms per law → ~10⁴–10⁵ skeletons pre-dedup, ~10²–10³ post; each needs one LS fit (60 iterations, p ≤ 4) → 10⁶–10⁷ AST evaluations ≈ tens of seconds. Acceptable behind an explicit user action, **not** inside `SynthDiagnose.report`. So `U.Synth.run(bank, {budget:{maxNodes, maxCandidates, maxMs}})` returns also `plan_executed` and `truncated: true|false` — the user sees what was *not* searched.


---

## §6 Bond graphs: typed-port graph → equation bank → ARR residuals

**State.** ADR-015 (`ADR_INDEX.md:179-187`) chose potential/flow pairs as "the minimal bond-graph semantics" and explicitly deferred a full port-Hamiltonian state space. `NexusOntology` carries per-domain `potential`/`flow` units, port `kind ∈ {flow, bus, line, …}` and port `sign`; `NexusAssembler.assemble(model)` already emits balance equations from topology (flow sums at a bus, `Line` with `p_b = −p_a`) and returns `{symbols, equations, states, parameters, outputs, constraints, diagnostics, stats}`. **Missing: causal-path traversal, a general junction→equation generator for user-added fragments, and ARRs.** `assets/nexus/structure.js` analyses the equation *system*, not the graph.

### 6.1 Deterministic junction → equation generation

| step | input | output | determinism / cost |
|---|---|---|---|
| 1. **causality assignment** | junction graph (0-junction: common effort, summed flows; 1-junction: common flow, summed efforts), storage elements, sources | each bond gets a causality stroke; every element has exactly one "output" variable | fixed priority: sources → imposed; `C`/`I` prefer **integration** causality; remaining conflicts resolved in bond-index order; an element forced to derivative causality ⇒ diagnostic `bg.non-collocated`. `O(B)` |
| 2. constitutive laws | element type + `NexusOntology.types[t].params` | one equation per element (`q = C·de/dt`, `e = I⁻¹∫f dt`, `f = e/R`, converter/gyrator ratios) | string/AST templated, `O(E)` |
| 3. junction laws | junctions | `Σ flows = 0` at 0-junctions, `Σ efforts = 0` at 1-junctions, signs from port `sign` (this is what `assembler.js` already does for buses) | `O(J)` |
| 4. solve order | causal graph | BLT ordering — reuse `ModelGraph.blocks` (Tarjan SCC over matched variables) | `O(V+E)`, already implemented |
| 5. **bank emission** | 1–4 | `u3ve.bank/1.0` object: symbols with `unit` from the domain, equations `{id, lhs, rhs, kind: "balance"\|"constitutive"\|"output", vars, provenance:{source:"graph", ref: componentId}}` | the piece ADR-015 left unwritten |

Verified prior art for the whole chain: Borutzky, *Analysis of Causal Bond Graph Models*, in *Bond Graph Methodology* (`10.1007/978-1-84882-882-7_6`, pp. 223–303) — causality, constraint/graph-theoretic analysis and equation generation; Bos–Tiernego, *Formula manipulation in the bond graph modelling and simulation of large mechanical systems* (`10.1016/0016-0032(85)90064-x`) — the classical demonstration that topology + symbolic manipulation yields the equation set automatically; Gawthrop, *Bond-Graph Modelling and Causal Analysis of Biomolecular Systems* (`10.1007/978-3-319-47434-2_16`) — a modern, restrained treatment of causality suitable for a small implementation.

### 6.2 ARRs as residual generators — and we already have the block that produces them

An **analytical redundancy relation** is a constraint involving only measured/known variables, obtained by eliminating every unmeasured variable from a subset of model equations; evaluating it on data yields a residual that should be zero and whose deviation localises a fault or a modelling error. Sources: Lunze, *A method to get analytical redundancy relations for fault diagnosis* (`10.1016/j.ifacol.2017.08.208`, elimination-of-unmeasured-variables formulation); Samantaray, Medjaher, Ould Bouamama, Staroswiecki, Dauphin-Tanguy, *Diagnostic bond graphs for online fault detection and isolation* (`10.1016/j.simpat.2005.05.003`); Borutzky, *Residual bond graph sinks for numerical evaluation of ARRs in model-based diagnosis* (`10.7148/2006-0166` — how to **run** an ARR without a symbolic engine, which is exactly our constraint); Termeche et al., *Augmented ARRs to improve fault isolation* (`10.1016/j.mechatronics.2018.07.008`); Frisk, Bregón, Åslund, Krysander, Pulido, *Diagnosability analysis considering causal interpretations for differential constraints* (`10.36001/phmconf.2010.v2i1.1946`) — structural diagnosability, i.e. "can this sensor set isolate anything at all".

**Recipe (no CAS, one SVD):** the over-determined DM part is the ARR source by definition.

```
inc ← incidence(eqs, known);  m ← match(inc);  dec ← dm(inc, m)
over ← dec.overdetermined            # eq(over) > vars(over) ⇒ falsifiable content (surplusOf)
J  ← numericJacobian(residualPlan over rows restricted to over.eq, θ = unknowns of over)
ν  ← left null-space basis of J      # = columns of U from svd(Jᵀ) with σ ≈ 0
for each ν:  arr = { support: over.eq, coefficients: round(ν,6),
                     violated: rows where |νᵀ r| > tol·scale }
minimal ← NexusConflicts.minimal(bank, arr.support, isViolated)    # already implemented, O(n²)
```

Emit into `conflicts.js` as `conflict.redundancy-violated` with the minimal support set, so the product can say *"these 3 equations over-constrain these 2 symbols and the data contradicts them by 4.2 % — here is the smallest subset that is mutually inconsistent"*. This turns the existing `redundantEquations` count (currently a number nobody can act on) into an INV-4 action, and it is the mechanism behind "the model can be falsified by data", which `gapReport` already promises in its summary string — *“N equation(s) more than unknowns — the model can be falsified by data”* (`assets/synth/graph.js:208-211`).

---

## §7 Structural analysis of DAEs, index reduction, solve order

**State.** `assets/nexus/structure.js` already does: unknown selection by role → adjacency → maximum matching → DM → *"a structural Pantelides pass (differentiation count / high-index diagnosis)"* → Tarjan SCC/BLT; it returns `pantelides: {differentiated, index: 1 + differentiated.length, highIndex, derivativeEquations}` and warns `structure.high-index` ("Only index-1 semi-explicit systems are solved in v13"). `U.NexusDAE` exposes `solve/initial/checkConstraints/metrics`. **Missing: the *consequences* of that analysis** — no differentiation rewrite, no dummy-derivative substitution, no consistency verdict on `initial`, no per-block solve order.

| method | input | output | determinism | cost | repo mapping |
|---|---|---|---|---|---|
| **Pantelides scheme** (Pantelides, `10.1137/0909014`, SIAM J. Sci. Stat. Comput. 9(1988) — verified title *The Consistent Initialization of Differential-Algebraic Systems*; the paper introduces the constraint-differentiation scheme that later became the standard index-reduction step) | DAE `F(x,ẋ,t)=0` | index-reduced system: repeatedly differentiate the equations whose partial Jacobian w.r.t. the current unknown set is structurally singular, until square | yes, with fixed equation order | worst case exponential in added derivatives; ≤ 3 rounds in practice | `structure.js` already counts; add `U.DaeReduce.expand(system)` returning the rewritten equation list **with provenance** (`"differentiated once from eq X"`) |
| **Σ-method / structural index and offsets** (Pryce, `10.1023/a:1021998624799`, BIT 41:364–394; Tan–Nedialkov–Pryce, arXiv `1411.4129`) | incidence + derivative structure | offset vectors `(w_i, s_j)`, the Σ* sparsity pattern, and a **fine block-triangular form**; arXiv `1411.4129`: *"The Σ-method … produces offset vectors from which the sparsity pattern of a system Jacobian is derived. This pattern implies a block-triangular form (BTF) of the DAE"* | yes (deterministic assignment via matching) | `O(n²·#passes)` | gives the *theorem* that `blocks()` output is a legitimate solve order — cite in the ADR for §7 recipe |
| **Dummy derivatives** (Mattsson–Söderlind, `10.1137/0914043`, SIAM J. Sci. Comput. 14(1993):588) | differentiated system, derivative variables appearing linearly | index-1 system: replace `\dot{x}_k` by algebraic dummy `x̃_k`, declare it an unknown | yes; a scan + one matching test | `O(n²)` | **right scope for v15**: our banks are algebraic + `role:"derivative"` symbols (`NexusOntology` battery: `d_soc`, `of:"soc"`). A dummy pass handles index-2 leftovers without differentiating any nonlinear term |
| **Consistent initialisation** (Brown–Hindmarsh–Petzold, `10.1137/S1064827595289996`; Pantelides' formulation) | guess `(x0, ẋ0)` | values satisfying the reduced DAE and, optionally, the constraint derivatives | yes — fixed-damping least-squares projection | 1–2 LS solves | `NexusDAE.initial` must return `{consistent, violation: ‖F(x0,ẋ0)‖, adjusted}` instead of trusting the user's `initial` |
| **Structural regularisation / conversion** (Tan–Nedialkov–Pryce, `10.1007/s10543-017-0655-z`; McKenzie–Pryce–Nedialkov–Tan, `10.1016/j.ifacol.2015.05.184`) | non-regular structural pattern | regularised system, same solution set | yes | matching passes | the documented fallback when `dm()` yields an over-determined block that is *not* consistent-redundant |
| Modelica/OpenModelica index reduction (fetched docs: `build.openmodelica.org/Documentation/OpenModelica.Scripting.html`, HTTP 200; Modelica Spec 3.4 PDF, HTTP 200) | flat model | reduced + sorted equation system (`checkModel`, `dumpDesignStructure`) | yes | — | **imitate the reporting shape** (`over/under-determined`, `alias`, `sorted`), not the pipeline |

**The deterministic solve order (the payoff).** From `match()` and `blocks()` (Tarjan SCC, already returned in reverse topological order with `equations: [...]` sorted ascending):

```
for b in topological_order(blocks):
    vars_b ← matched variables of b, sorted by symbol name
    if every equation in b has a declared target and the block is acyclic:
        → evalExplicit (solver.js:67), no linear algebra
    elif |vars_b| == |eqs_b|:
        → damped Newton restricted to vars_b (solver.js:81), seeded at symbol.value
    else:
        → report block as uncloseable and name the missing symbols (already gapReport's job)
    freeze solved symbols as `given` for later blocks   # INV-2: frozen ≠ measured → keep `given:false`
```

Locality is the whole point: a divergent block fails **inside a named scope** instead of poisoning a global Newton iteration, and the result is reproducible because the order is structural rather than dependent on conditioning (`INV-5`).


---

## §8 Model reduction for algebraic banks ("collapse 400 equations into the closed model of these 5 observables")

**Framing.** The user question is not "solve the system" but *"what is the closed relation among these named outputs, given everything else in the bank?"* Algebraically that is **elimination of the complement**: project the ideal / linear system onto the observable set, and report what survives. The kernel already has a related but weaker thing: `SynthesisBank.projections(bank, opts)` (`assets/synth/bank.js:361`, exported as `projections`) enumerates 2-axis × output *views* scored heuristically — it chooses what to **plot**, not what to **eliminate**. v15 needs an elimination engine, and it needs to keep `projections()` as the view layer.

| mechanism | input | output | determinism | cost |
|---|---|---|---|---|
| **Elimination orderings for sparse systems: minimum degree / nested dissection** (Rose–Tarjan–Lueker, `10.1137/0205021`, *Algorithmic Aspects of Vertex Elimination on Graphs* — the original minimum-degree analysis, chordal completion, `O(n+m)` perfect elimination on chordal graphs) | variable–equation incidence graph | a permutation minimising fill-in; elimination proceeds in that order | yes: break ties by smallest symbol name ⇒ unique ordering | near-linear on sparse graphs; fill-in controls the equation growth | **the backbone** of the recipe below |
| **Schur complement** (definition + properties verified at `en.wikipedia.org/wiki/Schur_complement`, HTTP 200) | block partition `[[A11,A12],[A21,A22]]`, with `A11` invertible | reduced system on the retained variables: `S = A22 − A21·A11⁻¹·A12`, right-hand side `b2 − A21 A11⁻¹ b1` | yes (given the partition and `solveLinear`, both present) | `O(n³)` dense, sparse-aware with the ordering above | exactly "eliminate the interior, keep the observables" |
| **Bucket elimination** (Dechter, `10.1016/S0004-3702(99)00059-4`, *"Bucket elimination: A unifying framework for reasoning"*) | functions/relations over variables + an ordering | variable eliminated one bucket at a time; the induced width `w*` bounds the complexity of **every** exact inference task | yes (deterministic given ordering) | exponential in induced width, linear otherwise | the right *theoretical* lens: report `w*` so the user knows whether the reduction is cheap or hopeless before starting |
| **Balanced truncation / Gramian-based reduction** (Przybilla–Voigt, `10.1080/13873954.2024.2328662`, *Model Reduction of Parametric Differential-Algebraic Systems by Balanced Truncation*; Sandberg `10.1109/acc.2008.4587229`) | dynamic/DAE model + observability Gramians | a low-order model with an `H∞` error bound | yes | Lyapunov solves — too heavy, and it needs a *dynamic* model with a stable operating point | **rejected for v15** (§13): our banks are algebraic; keep it as a future option for the Nexus time domain |
| **Structurally minimal realisation / identifiable reduction** (Villaverde–Barreiro–Papachristodoulou, `10.1371/journal.pcbi.1005153`; Massonis–Villaverde–Banga `10.1371/journal.pcbi.1011014`) | model, unidentifiable parameters | a reduced model whose parameter set is identifiable, with the reduction justified structurally | yes | matching + reparameterisation | this is *parameter* reduction; combine with the variable elimination below — same DM machinery, different target set |

### 8.1 The deterministic recipe

Input: `bank` (≈400 equations), `O = [o1..o5]` named observables. Output: a **residual bank in canonical form over `O` only**, plus an honest statement of what was lost.

```
1  classify variables (all deterministic, name-ordered):
     OUT     = O                        (keep)
     GIVEN   = symbols with given===true and datasets  (inputs, may appear in the result)
     ELIM    = everything else          (targets of elimination)
2  build inc ← incidence(eqs, GIVEN ∪ OUT-as-known? NO: keep OUT unknown) and m ← match(inc)
3  decompose ← dm(inc, m)
     - equations in the under-determined part that touch ELIM ⇒ those ELIM variables are
       *not* eliminable: the projection will be conditional. Record `assumptions`.
4  order ELIM: for v in ELIM (repeatedly)
       choose v minimizing degree(v) = |equations containing v, excluding OUT| ;
       tie-break by symbol name            ← minimum-degree (Rose–Tarjan–Lueker)
   equivalently: use blocks() topological order first (block-triangular ⇒ free elimination),
   then minimum degree inside each block.  Compute induced width w* (bucket elimination) and
   report it: w* ≤ 3 ⇒ honest closed form; w* > 8 ⇒ say "reduction not attempted, block too dense".
5  eliminate in that order, one variable at a time, choosing the pivot equation by rule:
       prefer kind === "explicit"/target === v equations (bank.js sets `target`);
       else prefer the equation with fewest remaining ELIM variables; else lowest id.
     linear  → substitute solved expression (solveLinear on the 1×1 case);
     nonlinear → keep the equation, mark v as "implicitly eliminated" and emit
                 a `canonical: "implicit"` residual; DO NOT invent a closed form (INV-1).
6  result = { equations: [residuals over OUT ∪ GIVEN], eliminated: [...], free_parameters: [...],
              canonical_form: "explicit"|"implicit"|"conditional",
              lost: [equations dropped because they only constrained eliminated variables],
              w_star, fidelity: {rows_reproduced, max_deviation} }   # §8.2
7  re-solve the reduced bank with the existing solver and compare outputs (next step).
```

**8.2 Fidelity check — non-negotiable, and cheap.** After reduction, evaluate the original bank and the reduced bank on the *same* sampled scopes (reuse `Synth.sample`/`bindings.js` machinery): `maxDeviation = max |z_orig − z_reduced|`, `agreement = fraction of samples with deviation ≤ tol`. Report both. A reduction without a fidelity number is a guess; with it, it is a *derived model with measured loss* (INV-7: no number without a trust marker; INV-5: the sample set is a fixed grid, not random).

---

## §9 Validated numerics: guaranteed parameter intervals

`identifiability()` reports `uncertainty: 1/σ` — a linearised, single-scale number with no guarantee. `NexusAnalysis.uncertainty` samples parameters (`assets/nexus/analysis.js`), which is Monte-Carlo unless the sample grid is fixed. Neither supports the sentence "θ ∈ [a,b] is guaranteed".

| scheme | input | output | determinism | cost | soundness |
|---|---|---|---|---|---|
| **Interval arithmetic + interval Newton** (Hansen–Greenberg, `10.1016/0096-3003(83)90001-2`, *An interval Newton method*, Appl. Math. Comput. 12(1983) | interval box `X`, `F`, interval extension `F'` (slope/midpoint-radius) | a **contracted box** `X⁺ = X ∩ N(X)`; if `X⁺ ⊂ interior(X)` ⇒ exactly one zero in `X`; if `X⁺ ∩ X = ∅` ⇒ no zero | yes (fixed subdivision order) | `O(n²)` per Newton step + subdivision growth; usable for `n ≤ 5` | guaranteed, requires inclusion monotonicity — **must use outward-rounded intervals** (`Math.fround` won't save you; use directed rounding via `1 − ε` inflation, the standard safe workaround in JS) |
| **Affine arithmetic** (Stolfi–de Figueiredo lineage; verified comparative statement: Shou–Lin–Martin–Wang, `10.1007/978-3-540-39422-8_23`, *"Modified Affine Arithmetic Is More Accurate than Centered Interval Arithmetic or Affine Arithmetic"*, LNCS 2003) | affine forms `â = a₀ + Σ aᵢεᵢ` | bounds with **correlation tracked** ⇒ much tighter than naive IA for repeated variables | yes | `O(n_sym)` per op, noise-symbol set grows | reduces but does not remove overestimation; needs a symbol-merge policy when the noise set exceeds a cap (report the merge as a widening) |
| **Set-membership / bounded-error parameter estimation** (Kieffer–Walter, `10.1007/978-3-642-58988-1_13`, *Interval Analysis for Guaranteed Nonlinear Parameter Estimation*; Walter–Kieffer, `10.1016/S1474-6670(17)34770-5`) | model, parameter box, bounded measurement errors | the **feasible parameter set** outer-bounded by a union of boxes; each surviving box is guaranteed to contain no inconsistency | yes (SIVIA-style bisection has a fixed order) | exponential in `p`; `p ≤ 4` realistic, `p ≤ 6` with pruning | the right notion for our UI: "these are the parameters not ruled out by the data" — a *set*, not a point ± σ |
| **Branch-and-bound with interval bounds** | objective + box | guaranteed global bracket on each θᵢ | yes | expensive | same family; use only as the escalation when interval Newton doesn't contract |
| MAEL / Taylor models | — | — | — | — | **UNVERIFIED** in any channel searched; not recommended — the interval-Newton + bisection combination above achieves the practical need with ~150 lines |

### 9.1 Simplest sound scheme for dependency-free ES5

Represent an interval as `{lo, hi}` with three primitives and one rule:

```
midpoint-radius: [c−r, c+r] computed as c ± r*(1+ε) with ε = 2⁻⁵² per outward rounding
add/sub/mul/div: standard 4-case min/max on endpoints, then inflate by (1+ε)
dependency rule: a variable may appear in at most ONE atom per expression;
                 repeated occurrences must be lifted to an affine form (§9.2) or the result
                 is reported as `guarantee: "heuristic"` — never as `guaranteed`.
```

Algorithm (20 lines):
1. `X⁰` = declared parameter box (`bank.symbols[k].min/max` — already normalised by `bank.js:255-269` (an unbounded parameter gets a declared `min/max`, which is a *range*, not a measurement),
   and crucially `given===false` distinguishes a *declared range* from a *measurement*: INV-2).
2. Interval-Newton operator `N(X) = m(X) − [F'(X)]⁻¹ F(m(X))` using the **slope form**
   `[F']_ij = (F_i(x⁺) − F_i(x⁻))/(x⁺_j − x⁻_j)` with the other coordinates fixed at midpoints —
   computable with the existing `Expr.compile` closures, no symbolic derivative needed.
3. If `N(X) ⊄ X`: bisect the widest coordinate, push both halves onto a FIFO queue (deterministic
   order), repeat, cap at `2^12` boxes; if `N(X) ∩ X = ∅`, discard (guaranteed no solution there).
4. Output `{ box, status: "unique-solution-in" | "excluded" | "inconclusive", reason }` per box,
   and the union as the answer. **`inconclusive` is a first-class result**, and the honest UI text is
   "not ruled out by the data", never "estimated".

Determinism: fixed midpoint convention, fixed outward-inflation constant, fixed bisection coordinate choice (widest, tie → lowest name), fixed queue discipline ⇒ byte-identical (INV-5).

---

## §10 Engine APIs to imitate (not to depend on)

What the mature tools expose — and the verdict shape the kernel should adopt.

| engine | primary input model | what the API hands back | fetched doc |
|---|---|---|---|
| **SymPy** | `Expr` objects; systems via `solve` / `solve_poly_system`; `sympy.polys` `Poly` and `groebner`; `Matrix.jacobian` / `.rank` / `.nullspace` (all four verified present on the fetched pages) | solution rules `{sym: expr}` or a list of solution tuples for polynomial systems; a `Poly`-level Gröbner basis for elimination experiments; matrix rank/nullspace as the structural primitives | `docs.sympy.org/latest/modules/solvers/solvers.html` (200), `polys/reference.html` (200), `matrices/matrices.html` (200). Note: `modules/solvers/polysys.html` now 404s; the solvers page carries `solve_poly_system` |
| **StructuralIdentifiability.jl** | ODE system + measured outputs + input set | the entry point is `assess_identifiability(model)` (verified in the fetched README, 5 mentions), which answers **about each parameter** rather than about the model; README wording: *"Fast and automatic structural identifiability software for ODE systems"* (repo API description, verified) | `github.com/SciML/StructuralIdentifiability.jl` (200) + its `README.md` (raw, `master` branch); docs landing `docs.sciml.ai/StructuralIdentifiability/stable/` (200); tutorial arXiv `2605.18910` |
| **Maple SI application / SIAN / Pogudin tooling** | ODE model (SBML/plain) | list per parameter: globally identifiable / locally identifiable / not identifiable + the I/O equations | `github.com/pogudingleb/SIAN` (200); `10.1145/3493492.3493497` (*Maple application for structural identifiability analysis of ODE models*); `10.1002/cpa.21921` (SIAN paper, deterministic algorithm + randomised speed-up) |
| **GenSSI / DAISY** | SBML / rational ODE | identifiability **type** per parameter (global/local/non) plus, where the answer is negative, the relation among parameters that is not identifiable | `10.1093/bioinformatics/btx735` (GenSSI 2.0), `10.1093/bioinformatics/btr431` (GenSSI), `10.1016/j.compbiomed.2010.02.004` (DAISY case studies), comparison `10.1093/bioinformatics/btu006`, `10.1371/journal.pone.0027755` |
| **OpenModelica / Modelica** | acausal component model (`connect`, domains) | `checkModel` → structured per-class diagnostics (verified on the fetched scripting page, together with `instantiateModel` and `translateModel`); the translation stage is what does index reduction and equation sorting — imitate the *reporting granularity*, not the pipeline | `build.openmodelica.org/Documentation/OpenModelica.Scripting.html` (200); `modelica.org/documents/ModelicaSpec34.pdf` (200). The old `OpenModelicaUsersGuide/latest/*` paths now 404 — link the scripting reference instead |
| **CasADi** | MX/SX expression graph (build once, evaluate N times) | expression-graph `Function` objects with `jacobian()` and an `nlpsol` / MX-SX workflow (all three strings verified present on the fetched homepage) — i.e. **a graph object + autodiff, not string evaluation** | `web.casadi.org/` (200); `10.1007/s12532-018-0139-4` |
| **SUNDIALS (IDA/KINSOL/CVODE)** | residual function `F(t,y,y')=0` + sparse Jacobian callbacks | an explicitly documented constants/status page in the IDA manual ("IDA Constants", verified in the fetched navigation) — **failure semantics are part of the documented API**, not an exception | `sundials.readthedocs.io/en/latest/ida/` (200; per-function `ida_core_link.html` sub-paths 404 today); `10.1145/1089014.1089020` |
| **symfit / gplearn** (APIs we already resemble) | symbolic expression with `Parameters` declared; or a GP population | symfit: a declarative model with named parameters, and a `Fit` result object; gplearn: an estimator with `fit`/`predict` over a population. i.e. **the fit, the parameters and their diagnostics arrive as one object** (docs pages fetched; individual diagnostic names not re-verified today) | `symfit.readthedocs.io/en/stable/` (200 — landing page only; deeper `pages/*.html` paths 404 today), `gplearn.readthedocs.io/en/stable/` (200) |

### 10.1 The common verdict shape (what v15 must emit)

Strip the eight engines to their intersection:

```
verdict = {
  model:     { equations, symbols(role,unit,given), inputs, outputs, parameters },   // we have it
  structure: { square|over|under, blocks, unmatched*, index },                       // we have it
  per_parameter: [ { name,
                     structural: "global" | "local" | "finite-fibre" | "non-identifiable",
                     orbit:      [ ...conjugates... ] ,
                     invariants: [ "a*b", ... ],      // combinations that ARE determined
                     practical:  { ci: [lo,hi], method: "profile"|"wald"|"interval" },
                     guarantee:  "validated" | "linearised" | "heuristic",
                     fix:        "measure <symbol>" | "fix this" | "drop this" } ],
  residuals: [ { id, support, coefficients, violated } ],   // §6.2 ARRs
  reduction: { canonical_form, w_star, lost[], fidelity },  // §8.1
  report:    { deterministic: true, truncated: bool, coverage: number }  // INV-5/6
}
```

Three design rules taken from the engines, not invented: (a) **verdicts are keyed per parameter, never a single system boolean** (SI.jl's `assess_identifiability` is called per model and answers about its parameters; DAISY/GenSSI report a *type* per parameter); (b) the **method that produced a number travels with the number** — SUNDIALS documents return codes as part of the API (its IDA section has a dedicated "IDA Constants" page, retrieved), symfit exposes fit diagnostics alongside parameter values in its module documentation; this is INV-7 expressed as an API; (c) **failure is a value, not an exception** (SUNDIALS/CasADi return status objects rather than raising; Desmond arXiv `2507.13033` makes the same methodological point for SR — a search must be able to state that it did not find, which is exactly what "exhaustive with a declared budget" buys).


---

## §11 Comparative table — candidate mechanisms

Cost = implementation effort in this codebase (S ≈ ≤150 lines, M ≈ 150–500, L ≈ 500+, XL = needs a CAS-grade symbolic core). "Value" = contribution to *bank of fragments → one trustworthy model*.

| # | mechanism | impl cost | deterministic | value | INV protected | source anchor |
|---|---|---|---|---|---|---|
| 1 | DM decomposition + Hopcroft–Karp (exists) | — done | exact | structural closure, names missing symbols | INV-2, INV-4 | `assets/synth/graph.js:31-160`; DM background `en.wikipedia.org/wiki/Dulmage%E2%80%93Mendelsohn_decomposition` (200, URL-encoded en-dash) |
| 2 | Numeric-Jacobian rank identifiability (exists) | — done | yes (fixed h, fixed Jacobi sweeps) | practical, data-conditioned | INV-3, INV-7 | `graph.js:280-354` |
| 3 | **Sign/exponent + residual-orbit fibre scan** | S | yes | replaces boolean with `finite group / ±√k` verdict | INV-1, INV-3, INV-5 | arXiv `2507.19884`; `10.1371/journal.pone.0110261` |
| 4 | **Polynomial projection / lex elimination over the bank** | M–L | yes | true *structural* identifiability of algebraic fragments | INV-1, INV-3 | `10.1137/22M1469067`; `10.3390/a14090255`; `10.1002/cpa.21921` |
| 5 | Identifiable-combination extraction (subset rank) | M | yes (rank monotone ⇒ prune) | converts "unidentifiable" into "estimate a·b" | INV-4 | `10.1371/journal.pone.0110261`; arXiv `1307.2298` |
| 6 | **FIM / Cramér–Rao covariance** | S | yes | per-parameter standard errors, `det FIM` design score | INV-7 | `10.1016/j.envsoft.2009.05.001`; FIM/CRLB reference pages (200) |
| 7 | **Profile likelihood CI** | M | yes (fixed grid + damped Newton) | separates structural flatness from practical width | INV-1, INV-7 | `10.1093/bioinformatics/btp358`; arXiv `2004.00231` |
| 8 | MCMC / Bayesian posterior | M | **no** | good science, unusable evidence here | breaks INV-5 | rejected (§13) |
| 9 | **Greedy log-det rank augmentation ("measure these 2")** | M | yes | the single most product-visible capability | INV-4, INV-5 | `10.1007/BF01588971`; `10.1109/tpwrs.2014.2356797`; `10.1016/S1474-6670(17)48111-0` |
| 10 | Full D-optimal design (Fedorov exchange / convex) | M | mostly (exchange needs fixed start) | better designs than greedy, but no theorem we can show the user | INV-4 | `10.2307/2334826`; `10.1137/1.9780898719109` |
| 11 | **Dimension matrix + canonical π-basis** | S | yes (integer nullspace + normalisation) | hard prior; kills unit-inconsistent laws | INV-1, INV-5 | `en.wikipedia.org/wiki/Buckingham_pi_theorem` (200); arXiv `1708.04303` |
| 12 | **Typed bottom-up grammar enumeration** | M | yes | generates only consistent candidates; complete within bounds | INV-1, INV-5, INV-6 | arXiv `2109.13895`; arXiv `2411.15919`; arXiv `2503.19043` |
| 13 | Genetic programming / annealing / MCTS SR | S (lib) | **no** | finds plausible formulas, cannot certify the search | breaks INV-5, INV-1 | `gplearn` docs (200); rejected (§13) |
| 14 | **BIC/MDL + coverage penalty + 7-level tie-break** | S | yes (total order) | one defensible ranking, reproducible | INV-5, INV-7 | `10.1214/aos/1176344136`; arXiv `2507.13033`; arXiv `2304.06333` |
| 15 | **Junction/causal-path → equation bank generator** | M | yes | Nexus graph becomes a *source of equations*, not of pictures | INV-1 (provenance), INV-6 | `10.1007/978-1-84882-882-7_6`; `10.1016/0016-0032(85)90064-x`; `10.1007/978-3-319-47434-2_16` |
| 16 | **ARR extraction from the over-determined DM block** | S–M | yes | falsifiability becomes a per-residual action | INV-4, INV-7 | `10.1016/j.ifacol.2017.08.208`; `10.1016/j.simpat.2005.05.003`; `10.7148/2006-0166` |
| 17 | **Pantelides + dummy-derivative rewrite with provenance** | M | yes | high-index systems become solvable, and we know which equations we added | INV-1, INV-2 | `10.1137/0909014`; `10.1137/0914043`; `10.1023/a:1021998624799` |
| 18 | Consistent-initialisation projection | S | yes | kills the "solver diverges at t=0" class | INV-7 | `10.1137/S1064827595289996` |
| 19 | **Block-local solve order from `blocks()`** | S | yes (structural, not conditioning-dependent) | robustness + reproducibility of the whole cascade | INV-5 | arXiv `1411.4129`; `10.1016/j.ifacol.2015.05.184` |
| 20 | **Minimum-degree elimination + Schur complement projection onto observables** | M | yes | "400 equations → closed model of 5 observables" | INV-1, INV-5 | `10.1137/0205021`; `10.1016/S0004-3702(99)00059-4`; Schur complement page (200) |
| 21 | Balanced truncation / Gramian MOR | L | yes | error bounds, but needs a stable linear dynamic model — wrong shape for algebraic banks | — | `10.1080/13873954.2024.2328662`; rejected (§13) |
| 22 | **Interval Newton + bisection (validated intervals)** | M | yes | the only *guaranteed* statement the product can make | INV-1, INV-7 | `10.1016/0096-3003(83)90001-2`; `10.1007/978-3-642-58988-1_13` |
| 23 | Affine arithmetic instead of IA | M | yes | tighter than IA for reused variables | INV-7 | `10.1007/978-3-540-39422-8_23` |
| 24 | Reduction-fidelity re-evaluation on a fixed grid | S | yes | turns model reduction from assertion into measurement | INV-6, INV-7 | (internal: `Synth.sample`, `bindings.js`) |

Priority for v15, by (value ÷ cost) subject to keeping INV-5 intact: **9 → 14/12 → 3 → 11 → 20 → 7/6 → 16 → 19 → 22 → 15 → 17 → 5 → 4**. Items 4 and 21 are deliberately last, not dropped: 4 is the only route to a *proof* of structural identifiability, 21 is a future Nexus-time-domain item.

---

## §12 Recommended v15 module layout

All new files under `assets/synth/`, same IIFE pattern as the existing ones, ES5 syntax only (`var`, `function`, no arrow/template/class/`let`), no `eval`/`Function`, no network, no DOM in the analysis core (INV-8), attached to `U = global.U3VE`, exported exactly like `U.ModelGraph = { … , version: "u3ve.graph/1.0" }`. Every public function returns a fresh object and must be a pure function of `(bank, data, options)`, so a repeated call is byte-identical (INV-5).

```
assets/synth/ident.js        — U.Ident
assets/synth/measure.js      — U.Measure
assets/synth/dimspace.js     — U.DimSpace
assets/synth/grammar.js      — U.Grammar
assets/synth/select.js       — U.Select
assets/synth/reduce.js       — U.Reduce
assets/synth/guarantee.js    — U.Guarantee
assets/synth/synth.js        (exists) — U.Synth orchestrator, extended
```

### U.Ident — structural identifiability, fibres, combinations
```
U.Ident = {
  supportExponents: function(ast, name) -> {ints:[…], halves:[…], evenOnly:bool, underSqrt:bool},
  signSymmetries:   function(bank, params) -> [{symbol, order:int, evidence:"exponents"}],
  permutationOrbits:function(bank, params) -> [[name,…]]            // canonical-signature matching,
  fiberCandidates:  function(bank, theta, symmetries) -> [thetaVec,…],
  fiberConfirm:     function(bank, scope, thetas, tol) -> {kept:[…], rejected:[…], residuals:[…]},
  combinations:     function(J, names, opts) -> [{expr:"a*b", rank:int, members:[…]}],
  verdict:          function(bank, opts) -> { per_parameter:[{name, structural, orbit, invariants,
                                                              method, fix}], summary },
  version: "u3ve.ident/1.0" }
```
consumes: `bank` (`u3ve.bank/1.0`), `ModelGraph.residualPlan` items, `ModelGraph.svd`; returns: §10.1 `per_parameter` block.

### U.Measure — "measure these k quantities"
```
U.Measure = {
  candidates:   function(bank, struct) -> [names]         // symbols present in equations, given=false,
                                                          // plus data-fed series not yet referenced
  jacobianFor:  function(bank, scope, names, activeRows) -> J,
  logdetGain:   function(J, Jbase, lambda) -> number,     // lambda fixed = 1e-9*tr/p
  rankGain:     function(J, Jbase, tol) -> int,
  greedy:       function(bank, opts) -> { k_structural, chosen:[{symbol, gain_rank, gain_logdet,
                                          rationale, fix}], rank_after, bound, exhausted:bool },
  version: "u3ve.measure/1.0" }
```
`k_structural` from `ModelGraph.dm().unmatchedVariables.length`; `bound` string quotes the `1 − 1/e` result explicitly, so the UI cannot over-claim optimality.

### U.DimSpace — units as a hard prior
```
U.DimSpace = {
  matrix:    function(bank, names) -> {rows: DIM_KEYS, cols: names, D: int[][], unknown:[names]},
  nullspace: function(D) -> {Pi:int[][], groups:[{expr, monomial}], canonical:bool},
  atoms:     function(bank, opts) -> [{name, dim:int[8], known:bool, unit:string}],
  signature: function(dimVector) -> string,               // "M1 L2 T-3" for hash-consing
  repair:    function(bank, equation) -> {ok, reason, suggestion:"multiply RHS by <sym>[unit]"},
  coverage:  function(bank) -> {with_unit:int, without_unit:int, fraction:number},
  version: "u3ve.dimspace/1.0" }
```
built on `U.NexusUnits` (`unitDim`, `dimOf`, `checkEquation`, `dimensionless`, `DIM_KEYS`). `coverage` output feeds INV-6 reporting — an unadorned bank must say so.

### U.Grammar — deterministic candidate generation
```
U.Grammar = {
  config:  {maxDepth:int, maxNodes:int, maxAtoms:int, ops:[…], transcendental:[…]},  // frozen table
  generate:function(atoms, targetDim, cfg) -> [astSkeleton]   // typed, pruned at construction
  dedup:   function(skeletons, semantics) -> [astSkeleton]    // semantic key = rounded behaviour
  label:   function(ast) -> "law" | "aggregate",              // hasAggregator, graph.js:440
  canon:   function(ast) -> string,                           // §5.2 tie-break key
  version: "u3ve.grammar/1.0" }
```
Returns ASTs (`{t:"bin"|"var"|"num"|"call", …}`) so `Expr.evaluate` and `residualPlan` consume them without re-parsing (faster and keeps `Expr` as the single AST authority).

### U.Select — ranking and reporting
```
U.Select = {
  score:  function(candidate, fit, dims) -> {bic, dup, pen, total:number},   // §5.2 constants exposed
  order:  function(list) -> [candidate],                                     // the 7-level ladder
  table:  function(list, opts) -> {rows:[…], truncated:bool, budget_used},
  version: "u3ve.select/1.0" }
```

### U.Reduce — projection onto observables
```
U.Reduce = {
  classify:  function(bank, observables) -> {out:[…], given:[…], elim:[…]},
  ordering:  function(inc, elim) -> {order:[names], width:int},   // min-degree + induced width
  eliminate: function(bank, order, observables) -> {equations:[…], canonical_form, lost:[…],
                                                    assumptions:[…]},
  schur:     function(A, b, keep, drop) -> {S:number[][], c:number[]},
  fidelity:  function(bank, reduced, samples) -> {max_deviation, agreement, samples:int},
  version: "u3ve.reduce/1.0" }
```

### U.Guarantee — validated intervals
```
U.Guarantee = {
  IA:  {add:fn, sub:fn, mul:fn, div:fn, pow:fn, eps:2^-52},      // outward-rounded
  evalInterval: function(ast, box) -> interval,                   // walk Expr AST with IA
  slope:        function(items, X, j) -> interval,                // slope form, no symbolic diff
  newton:       function(items, X0, opts) -> {boxes:[{lo:[…],hi:[…],status}], examined:int,
                                              truncated:bool},
  version: "u3ve.guarantee/1.0" }
```
`status ∈ {unique-solution-in, excluded, inconclusive}` and `guarantee: "validated" | "heuristic"` travel on every number (INV-7).

### Orchestration and gates

```
U.Synth.synthesize(bank, opts) -> {
   plan: {atoms, candidates_generated, dedup_kept, fits_run, truncated},
   ranking: [ U.Select rows ],
   ident:  U.Ident.verdict,  measure: U.Measure.greedy,
   reduce: U.Reduce.fidelity, guarantee: U.Guarantee.newton (optional, p<=4),
   report: {coverage, deterministic:true, schema:"u3ve.synth/1.0"} }
```
Hook into `U.SynthDiagnose.report` as two **new layers** (`synthesis`, `redundancy`) appended to `out.order`, never replacing existing ones — `diagnose.js:80` (`report`) already wraps every layer in try/catch (`:88`, `:110`, `:126`) so a new layer cannot break the existing verdicts. Add actions in `actions()` with `fix` strings per INV-4. New gate scripts `tools/synth-check.js` (asserting: same bank → byte-identical JSON; every candidate dimension-consistent or flagged; `Measure.greedy` rank strictly increases per chosen symbol; `Guarantee` never returns `unique-solution-in` for an empty box) — mirroring the existing `tools/graph-check.js` contract, which loads `U3VE.Bindings/ModelGraph/SynthDiagnose` into a `vm` context with no DOM.

ADR to write alongside: **ADR-018 — synthesis is an exhaustive, typed enumeration with a declared budget** (grammar §4.2, selection §5.2, budget/truncation §5.3) and **ADR-019 — identifiability verdicts are fibres plus invariants, never booleans** (§1.2). Both must state the limitation clause from §1.2 step 5.


---

## §13 Rejected ideas (attractive, wrong for this kernel)

1. **Genetic programming / simulated annealing / MCTS symbolic regression** (`gplearn` 200,
   GenSA CRAN `10.32614/cran.package.gensa`, arXiv `2302.11223`). *Why attractive:* it is the
   dominant SR paradigm and libraries exist. *Why rejected:* population RNG, tournament selection
   and temperature schedules mean two runs on the same bank give different models — INV-5 dies, and
   with it the product's core promise ("тот же банк → байт-идентичный отчёт"). Worse, it cannot
   answer "did you look everywhere?"; `leastSquares.trusted` currently means something precisely
   because no such claim is being made. Replace with §5 exhaustive enumeration + declared budget.
2. **MCMC / Bayesian posterior identifiability** (posterior sampling, ABC). *Why attractive:* it
   gives honest-looking credible intervals and copes with non-identifiability gracefully.
   *Why rejected:* non-deterministic, needs `Math.random` or a PRNG (which we could fix, but then
   the answer depends on a seed we must surface as a first-class uncertainty — that is not
   "guaranteed", it is "reproducible randomness"), and its verdict depends on priors we have no
   source for (INV-1). Profile likelihood + interval Newton give the same practical statements with
   certificates instead of samples.
3. **Gröbner / characteristic-set engine in JS** (differential algebra, DAISY-style).
   *Why attractive:* it is the only mechanism that *proves* global identifiability.
   *Why rejected for v15:* needs a rational polynomial core (multivariate division, S-polynomials,
   coefficient blow-up), roughly 1500–3000 lines before it becomes reliable, and it must interoperate
   with the binder AST (`sum/prod`) which has no polynomial semantics. The verified literature
   itself shows the cost problem: `10.1137/22M1469067` exists because elimination is
   *"prohibitively expensive for medium to large systems"*. Keep it as the v16 candidate for the
   `law` subset only (no binders, ≤ 12 variables), behind §1.2's cheaper fibre scan.
4. **Balanced truncation / Gramian model reduction** (`10.1080/13873954.2024.2328662`,
   `10.1109/acc.2008.4587229`). *Why attractive:* it is the textbook answer to "collapse a big model"
   and comes with an error bound. *Why rejected:* it requires a *linear dynamic* realisation about an
   operating point and Lyapunov solves; our banks are algebraic, parameterised, and their whole value
   is in nonlinearity (`a·x²`, `interp`, binders). §8's structure-preserving elimination keeps the
   result readable as equations; a truncated Gramian model is not.
5. **Regressing in π-space as the default synthesis mode** (`10.1038/s43588-022-00355-5`,
   arXiv `2402.17990`). *Why attractive:* provably consistent, dimension-reduced, and impressive on
   benchmarks. *Why rejected as default:* dimensionless groups are a *representation*, not a model —
   an inverse transform of a fitted group law returns a formula the user cannot read against their own
   declared symbols, and the basis is non-unique (arXiv `1708.04303`), so different bases ⇒ different
   answers ⇒ INV-5 needs an explicit canonicalisation just to survive. Use π-space as the *atom set*
   inside `U.Grammar` (§4.2), never as the output space.
6. **Using `Expr.FUNCS.interp`/dataset interpolation inside generated candidates.**
   *Why attractive:* Atlas series data is right there. *Why rejected:* an interpolator fitted on the
   same rows used to fit the parameters is a leakage machine — the Jacobian then measures the
   interpolant, not the law, and `rmse` collapses. Interpolation belongs to *inputs* of a candidate,
   and then only declared as `given`; a generated law must not be allowed to consume its own
   residuals. (Same failure family as ADR-016: fitting an object that silently ate the data.)
7. **ML "equation discovery" services / remote solvers.** Excluded by the brief and by INV-8 (kernel
   must not depend on DOM or network). Recorded here so the boundary stays explicit.

---

## §14 Open questions, ranked by price-of-not-knowing

1. **Do Atlas-bank symbols carry units often enough for §4 to be a *hard* prior?** If fewer than half
   the atoms have a `unit`, dimensional pruning degenerates to no pruning and the enumeration cost
   explodes. *Measure first:* `U.DimSpace.coverage(bank)` over the live France payload; the answer
   decides whether v15 ships `Grammar` (units rich) or `Ident`+`Measure` only (units sparse).
   Unblocks: everything in §4/§5.
2. **How many distinct law shapes does the Atlas corpus actually need?** If 90 % of estimable
   fragments are linear-in-parameters (`y = a·x`, `y = a·x + b`, `Σ`-aggregates), a closed form for
   linear LS (one `solveLinear`, no iterations) replaces `leastSquares` in the inner loop and buys a
   10–50× budget, making the exhaustive search real rather than token. *Cheap to test:* count
   parameter-degree classes over `data/payload` math items. Unblocks: §5.3 budget, §9 feasibility.
3. **What is the correct `tol` semantics for rank across this kernel's scales?** `identifiability`
   uses `s[i] > tol*sMax` with `tol = 1e-8`, while `numericJacobian` uses `h = max(|θ|·1e-5, 1e-8)`.
   For energy-scale quantities (10³ MW vs 10⁻³ efficiency) the finite-difference floor can dominate
   the derivative, silently manufacturing rank. Need an experiment: synthetic collinear bank with
   known rank vs scaled magnitudes. Unblocks: trust in every verdict, and the `1−1/e` claim in §3.
4. **Are there real `a = ±√k` cases in the shipped banks, or is the fibre problem always continuous?**
   §1.2 is designed for finite fibres; if the actual failure mode is *continuous* non-identifiability
   (sloppiness, `1/θ ↔ θ` families), the fibre scan reports "finite" where the truth is a manifold,
   which would be a *worse* lie than the current boolean. Test: run `Ident.signSymmetries` +
   `permutationOrbits` on the 39 overlay nodes and check whether the non-identifiable directions are
   isolated or parametric. Unblocks: §12 `U.Ident` scope.
5. **Does the over-determined DM block ever survive real data, or is it always a modelling error?**
   §6.2's ARRs assume redundancy is *legitimate* (a law tested by data). If in practice every
   over-determined block comes from duplicate Atlas fragments, ARR residuals will report duplicates,
   not falsifications, and the feature needs a de-duplication front stage. Unblocks: §6.2 priority
   vs. `NexusConflicts` extension.
6. **How expensive is a *per-candidate* residual plan?** Each generated skeleton needs its own
   `residualPlan` unrolling (up to 4096 rows). If plan construction is O(rows × eqs) rather than
   amortised, the fit loop collapses into planning cost — needs a micro-benchmark before committing
   to candidate counts in §5.3. Unblocks: whether v15 caches plans by AST shape (a memo keyed on
   `U.Grammar.canon`, which is already deterministic).
7. **What guarantee can we actually show a regulator?** §9 gives validated intervals only for
   `p ≤ 4–5` with bisection. If the product's thesis is "trustworthy model of a business/energy
   system", we must know the largest `p` for which a non-empty guaranteed box is achievable on
   realistic noise, or state that guarantees are scoped to sub-blocks. Unblocks: the honesty ceiling
   of the whole v15 story.

## Appendix — verified reference index (all ids resolved on 2026-12-14)

**arXiv** (`export.arxiv.org/api/query?id_list=`, abstract retrieved): `2507.19884` Rey Barreiro, Baberuxki, Mebratie, Villaverde, Seiler · `2507.13033` Desmond · `2304.06333` Bartlett, Desmond, Ferreira · `2512.15920` Bartlett, Desmond, Ferreira, Kronberger · `2109.13895` Kammerer, Kronberger, Burlacu, Winkler, Affenzeller · `2111.00991` Dong, Goodbrake, Harrington, Pogudin · `2202.04643` Bakarji, Callaham, Brunton, Kutz · `2402.17990` Fukami, Goto, Taira · `2204.00887` Villar, Yao, Hogg, Blum-Smith, Dumitrascu · `1708.04303` Constantine, del Rosario, Iaccarino · `2411.15919` Podina, Darooneh, Grewal, Kohandel · `2503.19043` Bruneton · `2004.00231` Fischer, Lewis · `2302.11223` Kamienny, Lample, Lamprier, Virgolin · `1307.2298` Eisenberg, Hayashi · `2603.11387` Borgqvist, Browning, Ohlsson, Baker · `2605.18910` Alsammani · `1411.4129` Pryce, Nedialkov, Tan.

**DOIs, each resolved by exact `api.crossref.org/works/{doi}` lookup.** DAE and structure: `10.1137/0909014` · `10.1137/0914043` · `10.1137/S1064827595289996` · `10.1023/a:1021998624799` · `10.1016/j.ifacol.2015.05.184` · `10.1007/s10543-017-0655-z`. Identifiability: `10.1002/cpa.21921` · `10.1137/22M1469067` · `10.3390/a14090255` · `10.1016/j.aam.2023.102519` · `10.1145/3493492.3493497` · `10.1016/j.compbiomed.2010.02.004` · `10.1109/MED.2008.4602152` · `10.1016/S0025-5564(01)00079-7` · `10.1093/bioinformatics/btu006` · `10.1371/journal.pone.0027755` · `10.1093/bioinformatics/btx735` · `10.1093/bioinformatics/btr431` · `10.1371/journal.pcbi.1005153` · `10.1371/journal.pcbi.1011014` · `10.3390/sym12030469` · `10.1371/journal.pone.0110261` · `10.1109/iciecs.2010.5678297` · `10.1016/b978-0-08-034929-9.50008-x` · `10.1007/978-3-642-61823-9_8`. Practical identifiability: `10.1093/bioinformatics/btp358` · `10.1371/journal.pone.0162366` · `10.1007/s11222-021-10012-y` · `10.1016/j.coisb.2021.03.005` · `10.1029/2000wr900350` · `10.1016/j.envsoft.2009.05.001` · `10.1016/j.mbs.2018.02.004`. Design and placement: `10.1007/BF01588971` · `10.2307/2334826` · `10.1137/1.9780898719109` · `10.1109/tpwrs.2014.2356797` · `10.1016/S1474-6670(17)48111-0` · `10.1002/essoar.10504108.1`. Reduction and algorithms: `10.1214/aos/1176344136` · `10.1137/0205021` · `10.1016/S0004-3702(99)00059-4` · `10.1080/13873954.2024.2328662` · `10.1109/acc.2008.4587229` · `10.1007/978-1-84882-882-7_6` · `10.1007/978-3-319-47434-2_16` · `10.1016/0016-0032(85)90064-x` · `10.1016/j.ifacol.2017.08.208` · `10.1016/j.simpat.2005.05.003` · `10.7148/2006-0166` · `10.1016/j.mechatronics.2018.07.008` · `10.36001/phmconf.2010.v2i1.1946`. Validated numerics: `10.1016/0096-3003(83)90001-2` · `10.1007/978-3-642-58988-1_13` · `10.1016/S1474-6670(17)34770-5` · `10.1007/978-3-540-39422-8_23`. Engines and dimensions: `10.1007/s12532-018-0139-4` · `10.1145/1089014.1089020` · `10.32614/cran.package.gensa` · `10.1038/s43588-022-00355-5` · `10.1017/jfm.2024.211`.

**Official pages fetched (status)**: SymPy `docs.sympy.org/latest/modules/` — `solvers/solvers.html`, `polys/reference.html`, `matrices/matrices.html`, `simplify/simplify.html`, `core.html` all 200; `solvers/polysys.html` 404 (its content is on the solvers page). OpenModelica: `build.openmodelica.org/Documentation/OpenModelica.Scripting.html` 200, but `openmodelica.org/doc/OpenModelicaUsersGuide/latest/*` 404. `modelica.org/documents/ModelicaSpec34.pdf`
200. `sundials.readthedocs.io/en/latest/ida/` 200. `web.casadi.org/` 200 (`/theory/`, `/api/` 404). `github.com/SciML/StructuralIdentifiability.jl` 200 · `github.com/pogudingleb/SIAN` 200 · `symfit.readthedocs.io/en/stable/` 200 · `gplearn.readthedocs.io/en/stable/` 200 · `en.wikipedia.org/wiki/` `Buckingham_pi_theorem`, `Bond_graph`, `Dulmage–Mendelsohn_decomposition`, `Schur_complement`, `Fisher_information_matrix`, `Cramér–Rao_bound`, `Structural_identifiability` 200. Unreachable today, hence the substitutes in §Provenance: `strinv.sourceforge.io`, `structuralidentifiability.github.io`, `genssi.biomods.eu`, `saccomani.dem.unipd.it/daisy`.

**Re-verification performed on this file after writing**: the 60 distinct DOIs it names were
extracted by pattern and re-resolved through `api.crossref.org/works/{doi}` on 2026-12-14. 54
returned a record directly; the 6 that did not were truncated by the extraction pattern because
Elsevier encodes volume/year inside parentheses (`10.1016/0016-0032(85)90064-x`,
`10.1016/0096-3003(83)90001-2`, `10.1016/S0004-3702(99)00059-4`,
`10.1016/S0025-5564(01)00079-7`, `10.1016/S1474-6670(17)48111-0`,
`10.1016/S1474-6670(17)34770-5`) and each was resolved separately in the same session with the
titles reported in §1–§9. No DOI in this file is unverified; no paper is quoted for content beyond
the passages marked as retrieved abstracts.
