# COMPENDIUM — methods, concepts and operational moves

This is the **textbook** companion to `METHOD.md`. It is intentionally broader
than the engine: the engine implements a conservative subset; a human or an LLM
can use the rest. Every entry says what the method is for, what it needs, what it
produces and where it fails.

Use the **selection matrix** at the end before choosing a method. Do not run a
method because it is fashionable.

---

## 1. Collection and evidence

### 1.1 Source ledger and provenance

**For:** making every claim traceable.
**Inputs:** documents, interviews, datasets, logs.
**Output:** a table with id, type, owner, date, access, grade, claims, conflicts.
**Limit:** a ledger does not validate truth; it makes disagreement visible.

**Operational move:** assign an evidence grade A–E. A claim without a row is an
assumption, not a fact.

### 1.2 Snowball sampling and saturation

**For:** discovering the source universe.
**Move:** start from canonical sources; ask each source who else knows; stop when
three new sources add no new term, relation or conflict.
**Limit:** snowball over-samples the connected; deliberately seek the outsider.

### 1.3 Triangulation

**For:** reducing single-source error.
**Move:** require two independent sources for structural claims; if impossible,
mark `single-source` and design a measurement.
**Limit:** two sources can share the same bias. Independence must be argued, not
assumed.

### 1.4 Delphi and expert elicitation

**For:** turning tacit expertise into distributions.
**Move:** anonymous rounds, controlled feedback, median + interquartile range;
ask for a range and a rationale, not a point.
**Limit:** group pressure and false consensus; keep dissent.

### 1.5 Analysis of Competing Hypotheses (ACH)

**For:** intelligence-style hypothesis testing.
**Move:** list hypotheses; list evidence; mark consistent/inconsistent; seek the
evidence that discriminates; choose the hypothesis with the least inconsistency,
not the most confirmations.
**Limit:** depends on the evidence list; missing evidence is invisible.

### 1.6 Grounded theory

**For:** discovering categories from qualitative data without imposing a schema.
**Move:** open coding → axial coding → selective coding; constant comparison;
theoretical saturation.
**Limit:** slow; can produce a taxonomy with no causal structure.

### 1.7 Data profiling and quality dimensions

**For:** knowing whether data can carry a model.
**Dimensions:** completeness, accuracy, consistency, timeliness, uniqueness,
validity, lineage.
**Move:** profile before modeling; record missingness mechanisms (MCAR/MAR/MNAR).
**Limit:** quality scores are not causal.

### 1.8 Document and contract analysis

**For:** extracting obligations, constraints and actors.
**Move:** annotate parties, rights, duties, deadlines, penalties, quantities,
definitions; convert to deontic constraints.
**Limit:** legal language is intentionally ambiguous; get counsel.

---

## 2. Ontology and knowledge representation

### 2.1 Ontology Development 101 (Noy & McGuinness)

**For:** a first domain ontology.
**Move:** determine domain/scope → reuse → enumerate terms → define classes and
hierarchy → define properties/facets → define instances → check.
**Limit:** a class hierarchy is not a causal model.

### 2.2 METHONTOLOGY

**For:** a managed ontology lifecycle.
**Move:** specification → conceptualization → formalization → implementation →
maintenance.
**Limit:** heavyweight for a one-week engagement; scale it down.

### 2.3 NeOn

**For:** ontology networks and reuse.
**Move:** scenarios, glossary of terms, ontology requirements, reuse plan,
localization, modularization.
**Limit:** reuse can import someone else's assumptions.

### 2.4 OntoClean

**For:** avoiding taxonomic errors.
**Meta-properties:** rigidity, identity, unity, dependence.
**Move:** roles/phases are anti-rigid; do not place them under rigid kinds.
**Limit:** meta-properties require philosophical judgement.

### 2.5 Competency questions

**For:** testing whether the ontology is fit for purpose.
**Move:** write 5–12 questions the ontology must answer; for each, give a query
path or mark it unanswerable.
**Limit:** a CQ can be answerable and still irrelevant to the decision.

### 2.6 Upper ontologies (BFO, DOLCE, UFO)

**For:** principled distinctions between continuants, occurrents, qualities,
roles and dispositions.
**Move:** borrow distinctions, not the whole ontology.
**Limit:** metaphysical commitments can be heavier than the domain needs.

### 2.7 OWL, RDF, SHACL, SKOS

**For:** machine-readable semantics and validation.
**Move:** OWL for class/property axioms; SHACL for closed-world validation;
SKOS for vocabularies.
**Limit:** OWL open-world reasoning will not tell you that a measurement is
missing.

### 2.8 Ologs and applied category theory

**For:** a rigorous, diagrammatic ontology with functorial mappings.
**Move:** objects = types, arrows = functional relations, commutative diagrams =
path equivalences; migrate data along functors.
**Limit:** category theory does not choose the right model; it exposes structure.

### 2.9 Mereology and part–whole

**For:** distinguishing `part-of` from `is-a`.
**Move:** test transitivity, reflexivity, antisymmetry; a turbine is part of a
plant, not a kind of plant.
**Limit:** social/organizational parts are often conventional, not physical.

### 2.10 Semiotics and terminology

**For:** separating sign, concept, referent and use.
**Move:** build a glossary with definition, synonyms, antonyms, unit, source and
examples; disambiguate homonyms.
**Limit:** definitions can be stipulative; check community usage.

---

## 3. Systems, enterprise and process modeling

### 3.1 Soft Systems Methodology (Checkland)

**For:** messy situations with multiple worldviews.
**Move:** rich picture → CATWOE → root definitions → conceptual models →
comparison with reality → feasible/desirable changes.
**Limit:** not a numerical model; excellent for G0/G1.

### 3.2 Viable System Model (Beer)

**For:** organizational viability and control.
**Move:** identify System 1–5 (operations, coordination, control, intelligence,
policy); check recursion and variety balance.
**Limit:** diagnostic, not predictive.

### 3.3 Cynefin

**For:** choosing the right decision mode.
**Move:** clear → complicated → complex → chaotic; match method to domain.
**Limit:** a sense-making framework, not a measurement.

### 3.4 System dynamics

**For:** stocks, flows, delays, feedback, overshoot.
**Move:** causal loop diagram → stock–flow diagram → equations → simulation →
policy tests.
**Limit:** parameter uncertainty and aggregation; not for micro-detail.

### 3.5 Design Structure Matrix (DSM)

**For:** dependencies and sequencing.
**Move:** list elements; mark dependencies; reorder to minimize feedback;
identify clusters and interfaces.
**Limit:** static; does not capture dynamics.

### 3.6 IDEF0 / IDEF3

**For:** function and process decomposition.
**Move:** inputs, controls, outputs, mechanisms; process precedence.
**Limit:** verbose; weak on quantitative behavior.

### 3.7 DEMO (Design & Engineering Methodology for Organizations)

**For:** enterprise ontology: actors, roles, transactions, commitments.
**Move:** transaction axiom, composition axiom, distinction axiom; model
coordination and production acts.
**Limit:** requires organizational access and training.

### 3.8 ArchiMate / TOGAF

**For:** enterprise architecture layers.
**Move:** business → application → technology; motivation layer for goals and
requirements.
**Limit:** architecture is not causal dynamics.

### 3.9 SysML / MBSE

**For:** system engineering with requirements, structure, behavior, parametrics.
**Move:** requirements → block definition → internal block → activity/state →
parametric diagram; trace to verification.
**Limit:** heavyweight; parametric solvers are separate.

### 3.10 OPM (Object-Process Methodology)

**For:** objects and processes in one diagram.
**Move:** objects (static) and processes (transform objects); zoom in/out.
**Limit:** less quantitative than SysML parametrics.

### 3.11 Value chain / business model canvas / JTBD

**For:** commercial context.
**Move:** map activities, value proposition, customer jobs, pains, gains, revenue
and cost logic.
**Limit:** descriptive; needs causal and financial equations.

---

## 4. Causal inference

### 4.1 Structural Causal Models and do-calculus (Pearl)

**For:** distinguishing observation from intervention.
**Move:** draw a DAG; write structural equations; use back-door/front-door/
do-calculus; estimate with adjustment or instruments.
**Limit:** the DAG is an assumption; unmeasured confounding can break it.

### 4.2 Causal discovery

**For:** generating candidate DAGs from data.
**Move:** PC/GES/FCI/LiNGAM; test conditional independences; orient v-structures.
**Limit:** faithfulness and sufficiency assumptions; finite-sample errors.

### 4.3 Signed digraphs and loop analysis

**For:** qualitative stability and feedback.
**Move:** sign edges; compute loop products; positive loops reinforce, negative
loops balance; check stability conditions.
**Limit:** qualitative only; magnitudes matter.

### 4.4 Bayesian networks

**For:** probabilistic reasoning with evidence.
**Move:** variables, CPTs, evidence propagation; sensitivity analysis.
**Limit:** DAG and CPTs are assumptions; structure learning is hard.

### 4.5 Fuzzy cognitive maps

**For:** participatory causal maps with weights.
**Move:** concepts, signed weights, activation rule; scenario simulation.
**Limit:** weights are elicited, not identified.

### 4.6 Quasi-experimental designs

**For:** causal claims without randomization.
**Methods:** difference-in-differences, instrumental variables, regression
discontinuity, synthetic control, event study, propensity score.
**Limit:** each has assumptions that must be argued and tested.

### 4.7 Counterfactual and potential outcomes

**For:** defining the estimand.
**Move:** treatment, outcome, potential outcomes, assignment mechanism; write
the estimand before choosing the estimator.
**Limit:** impossible to validate individual counterfactuals.

---

## 5. Mathematical modeling

### 5.1 Conservation and balance laws

**For:** the backbone of almost every physical/economic model.
**Move:** define stock, inflow, outflow, source, sink; write
`dStock/dt = inflow − outflow + source − sink`; check units and boundary.
**Limit:** requires a clear boundary and a consistent accounting period.

### 5.2 Dimensional analysis and Buckingham Pi

**For:** reducing variables and finding similarity.
**Move:** list variables and dimensions; form the dimension matrix; find its
nullspace; build dimensionless groups; test scale invariance.
**Limit:** dimensionless groups are necessary, not sufficient; the functional
form remains unknown.

### 5.3 Similarity and scaling laws

**For:** transferring results between scales.
**Move:** geometric, kinematic, dynamic similarity; power laws; allometric
scaling.
**Limit:** scaling can break at thresholds and regime changes.

### 5.4 Bond graphs and port-Hamiltonian models

**For:** multi-domain energy storage and exchange.
**Move:** effort/flow pairs, 0/1 junctions, transformers, gyrators; energy
conservation; port-Hamiltonian `dx/dt = (J−R)∇H + Bu`.
**Limit:** requires domain expertise; not for institutional systems.

### 5.5 Modelica / FMI

**For:** declarative, multi-domain, acausal models and tool exchange.
**Move:** components, connectors, equations; export FMU; co-simulate.
**Limit:** toolchain complexity; initialization and DAE index issues.

### 5.6 ODE / PDE / SDE / DAE

**For:** dynamic systems.
**Move:** choose state, derive balance, close with constitutive laws, check
stiffness, index and boundary conditions; solve and validate.
**Limit:** parameter and structural uncertainty; numerical stability.

### 5.7 Agent-based models

**For:** heterogeneous actors, emergence, networks.
**Move:** agents, state, rules, interaction topology, scheduler; calibrate with
macro patterns; sensitivity analysis.
**Limit:** many parameters; validation is hard; do not confuse simulation with
explanation.

### 5.8 Queueing and service models

**For:** waiting, utilization, capacity.
**Move:** arrival process, service distribution, number of servers, discipline;
compute utilization, waiting, queue length.
**Limit:** stationarity assumptions; real systems burst.

### 5.9 Petri nets and discrete-event simulation

**For:** concurrency, resources, deadlock.
**Move:** places, transitions, tokens; reachability, invariants; DES for timing.
**Limit:** state explosion; calibration.

### 5.10 Graph and network models

**For:** propagation, centrality, communities, resilience.
**Move:** build graph, choose centrality, percolation, diffusion, max-flow,
matching; test robustness.
**Limit:** topology is not causality; edges need semantics.

### 5.11 Optimization

**For:** decisions under constraints.
**Move:** variables, objective, constraints, feasible set; LP/MILP/QP/NLP;
duality and sensitivity; Pareto front.
**Limit:** wrong objective or omitted constraint gives an optimal wrong answer.

### 5.12 Optimal control and dynamic programming

**For:** decisions over time.
**Move:** state, control, dynamics, cost, constraints; HJB, LQR, MPC, RL.
**Limit:** model error; computational cost; stability.

### 5.13 SINDy and sparse equation discovery

**For:** discovering dynamics from data.
**Move:** build candidate library; sparse regression; cross-validate; check
stability and physical plausibility.
**Limit:** needs rich data; noise and missing variables break it.

### 5.14 Symbolic regression

**For:** discovering compact formulas.
**Move:** genetic programming or sparse priors; Pareto of accuracy vs complexity;
dimensional constraints.
**Limit:** overfitting; non-uniqueness; extrapolation risk.

### 5.15 Bayesian inference and state estimation

**For:** calibration with uncertainty.
**Move:** priors, likelihood, posterior; MCMC/variational; Kalman/particle filter;
posterior predictive checks.
**Limit:** prior sensitivity; computational cost; model misspecification.

### 5.16 Digital twin standards

**For:** interoperability and lifecycle.
**References:** ISO 23247 (manufacturing digital twin framework), DTDL
(Azure Digital Twins Definition Language), IEC 63278 (Asset Administration
Shell), W3C WoT (Thing Description), NGSI-LD.
**Move:** separate physical asset, digital twin, data, services; define
identity, model, telemetry, commands and synchronization.
**Limit:** standards define interfaces, not truth; a twin still needs validation.

### 5.17 Discrete choice and demand models

**For:** behavior under price/quality changes.
**Move:** logit/probit, nested logit, mixed logit; willingness to pay; elasticity.
**Limit:** stated vs revealed preference; market equilibrium.

### 5.18 Game theory and mechanism design

**For:** strategic actors.
**Move:** players, strategies, payoffs, equilibrium; incentive compatibility;
auctions and contracts.
**Limit:** rationality assumptions; multiple equilibria.

### 5.19 Input–output and social accounting

**For:** economy-wide flows.
**Move:** sectors, transaction matrix, Leontief inverse, multipliers.
**Limit:** linear fixed coefficients; aggregation.

### 5.20 Financial modeling

**For:** value, cash flow, risk.
**Move:** accounting identities, discounted cash flow, scenario/sensitivity,
Monte Carlo, balance sheet and cash flow consistency.
**Limit:** forecast uncertainty; accounting manipulation.

---

## 6. Decision, creativity and design

### 6.1 TRIZ

**For:** resolving technical contradictions.
**Move:** state the contradiction (improve A worsens B); use the contradiction
matrix and 40 principles; ideal final result; substance-field analysis.
**Limit:** analogical, not a proof; requires translation to the domain.

### 6.2 Morphological analysis (Zwicky)

**For:** systematic option generation.
**Move:** dimensions → options per dimension → cross-consistency matrix →
feasible combinations → evaluate.
**Limit:** combinatorial explosion; use consistency screening.

### 6.3 SCAMPER

**For:** structured ideation.
**Move:** Substitute, Combine, Adapt, Modify, Put to other use, Eliminate,
Reverse.
**Limit:** quantity over quality; pair with evaluation.

### 6.4 Inversion and pre-mortem

**For:** finding failure modes.
**Move:** assume the project failed; write the story; invert the causes; add
controls.
**Limit:** negative bias; use with opportunity analysis.

### 6.5 Analogical transfer

**For:** importing a solution from another domain.
**Move:** map source and target relations (not surface features); check the
mapping; transfer the mechanism; test.
**Limit:** false analogies; structural similarity must be argued.

### 6.6 Assumption audit

**For:** exposing hidden premises.
**Move:** list every assumption; classify factual/normative/logical; ask what
would falsify it; rank by decision impact.
**Limit:** can become endless; focus on load-bearing assumptions.

### 6.7 QFD (House of Quality)

**For:** linking customer needs to technical characteristics.
**Move:** needs, importance, characteristics, relationship matrix, roof
(correlations), targets.
**Limit:** subjective scoring; static.

### 6.8 AHP / multi-criteria decision analysis

**For:** transparent trade-offs.
**Move:** hierarchy, pairwise comparisons, consistency ratio, weights, scores.
**Limit:** rank reversal; inconsistent judgements.

### 6.9 Pareto and multi-objective optimization

**For:** no single scalar objective.
**Move:** enumerate/optimize; keep non-dominated set; show trade-off; choose with
preferences.
**Limit:** the Pareto front can be large; preferences still needed.

### 6.10 Robust optimization and info-gap

**For:** deep uncertainty.
**Move:** uncertainty sets; worst-case/regret; info-gap robustness function.
**Limit:** conservative; requires a plausible uncertainty set.

### 6.11 Theory of Constraints

**For:** throughput improvement.
**Move:** identify the constraint; exploit; subordinate; elevate; repeat.
**Limit:** assumes a stable bottleneck; can move.

### 6.12 OODA / OODA loop

**For:** fast decision cycles.
**Move:** observe, orient, decide, act; shorten the loop; update.
**Limit:** not a model; can glorify speed over reflection.

### 6.13 Double Diamond / design thinking

**For:** problem framing and solution search.
**Move:** discover, define, develop, deliver; diverge/converge.
**Limit:** can stay at the level of workshops; require artifacts and tests.

### 6.14 Jobs-to-be-Done

**For:** customer demand.
**Move:** job, desired outcome, pains, gains, alternatives; outcome-driven
innovation.
**Limit:** qualitative; needs market data.

---

## 7. Metaphysics, epistemology and philosophy of science

These are not decoration. Each one changes a modeling decision.

### 7.1 Ontology

**Question:** what exists in the domain, and what is the identity condition?
**Use:** prevents category errors and duplicate entities.
**Risk:** reification of a convenient label.

### 7.2 Mereology

**Question:** what is a part of what?
**Use:** composition, aggregation, boundaries, emergence.
**Risk:** confusing part–whole with subclass.

### 7.3 Causation

**Question:** what makes something a cause?
**Positions:** regularity, counterfactual, interventionist, mechanistic,
probabilistic.
**Use:** choose the causal claim you can defend; the engine is
interventionist/counterfactual in spirit.
**Risk:** correlation dressed as mechanism.

### 7.4 Dispositions and affordances

**Question:** what can an entity do in an environment?
**Use:** capabilities, failure modes, actor–environment fit.
**Risk:** teleology without mechanism.

### 7.5 Process philosophy

**Question:** is the domain made of things or processes?
**Use:** events, flows, becoming, temporal boundaries.
**Risk:** losing stable identity.

### 7.6 Critical realism

**Question:** what real mechanisms generate the observed events?
**Use:** stratified reality (real, actual, empirical), retroduction, explanation.
**Risk:** unfalsifiable mechanisms.

### 7.7 Pragmatism

**Question:** what difference does a belief make in practice?
**Use:** decision-relevant modeling; truth as warranted assertability.
**Risk:** short-termism.

### 7.8 Falsification (Popper)

**Question:** what observation would refute the model?
**Use:** kill criteria, out-of-sample tests, adversarial data.
**Risk:** auxiliary hypotheses can always rescue a theory (Duhem–Quine).

### 7.9 Research programmes (Lakatos)

**Question:** what is the hard core and the protective belt?
**Use:** distinguish a model's core assumptions from adjustable auxiliaries.
**Risk:** degenerating programmes.

### 7.10 Paradigms (Kuhn)

**Question:** what anomalies accumulate before a model changes?
**Use:** track model revisions and regime changes.
**Risk:** relativistic misuse.

### 7.11 Hermeneutics

**Question:** how does context change meaning?
**Use:** interpretation of documents, interviews, local vocabulary.
**Risk:** infinite interpretation; need evidence.

### 7.12 Semiotics

**Question:** what does a sign mean, to whom, in what code?
**Use:** terminology, indicators, dashboards, incentives.
**Risk:** sign–referent confusion.

### 7.13 Cybernetics and variety

**Question:** can the controller absorb the variety of the environment?
**Use:** Ashby's law, feedback, control, VSM.
**Risk:** functionalism; ignores power.

### 7.14 Autopoiesis and enactivism

**Question:** how does a system reproduce its own organization?
**Use:** boundaries, self-reference, viability.
**Risk:** metaphor without operationalization.

### 7.15 Category theory and sheaves

**Question:** what structure is preserved under translation?
**Use:** functors between ontologies, ologs, compositionality, local-to-global
consistency (sheaves).
**Risk:** abstraction without domain content.

### 7.16 Dialectics

**Question:** what contradiction drives change?
**Use:** thesis–antithesis–synthesis; tension as a design variable.
**Risk:** forced triads; ignore evidence.

---

## 8. "Genius moves" as operators

"Genius" is not a mystical property. It is a **non-obvious, high-leverage,
testable move**. The engine generates candidates with these operators:

1. **Invert** the strongest relation or goal.
2. **Remove** the assumed necessary component; what function must replace it?
3. **Change the unit of analysis** (actor → transaction → system).
4. **Change the time scale** (fast loop vs slow loop).
5. **Change the boundary** (make an externality internal).
6. **Change the objective** (from output to resilience).
7. **Exploit a waste** (heat, data, capacity, by-product).
8. **Create a market/coordination mechanism** where a hierarchy fails.
9. **Add a buffer** where variability dominates.
10. **Add a feedback loop** where open-loop control fails.
11. **Remove a feedback loop** that causes oscillation.
12. **Relax a constraint** by changing the design, not the parameter.
13. **Split a contradiction** into different times/places/actors.
14. **Compose** two weak solutions into one strong one.
15. **Translate** a mechanism from another domain (analogy).
16. **Use the constraint as a resource** (bottleneck as control point).
17. **Make the invisible visible** (measure the unmeasured).
18. **Price the externality** (align incentives).
19. **Reverse the flow** (consumer as producer).
20. **Modularize** to reduce coupling.

Each move must be written as:

```
If we <intervention>, then <mechanism> should change <signal> by <direction>,
within <time>, because <evidence>. We will kill it if <observation>.
```

---

## 9. Method selection matrix

| Task | First choice | Second choice | Avoid |
|---|---|---|---|
| Messy stakeholder situation | SSM, rich picture | Cynefin, VSM | premature equations |
| Large document corpus | source ledger, lexicon, ontology | ACH, Delphi | LLM summary as truth |
| Organizational design | DEMO, VSM, ArchiMate | DSM, value chain | physics equations |
| Physical asset / energy | conservation, bond graph, Modelica | system dynamics, SINDy | generic regression only |
| Market/behavior | discrete choice, elasticity | game theory, ABM | purely physical model |
| Operational bottleneck | queueing, DES, Theory of Constraints | DSM | static averages |
| Risk and uncertainty | Bayesian networks, Monte Carlo | info-gap, robust optimization | point estimates |
| Policy | causal inference, system dynamics | input–output, ABM | correlation dashboard |
| Product/customer | JTBD, QFD | morphological, SCAMPER | ontology without demand |
| Strategy under deep uncertainty | scenarios, robust decision | real options, info-gap | single forecast |
| Scientific discovery | SINDy, symbolic regression | Bayesian model selection | curve fitting without mechanism |
| Digital twin | ISO 23247/DTDL + calibration | FMI/Modelica | dashboard called twin |

---

## 10. Anti-patterns

- **Taxonomy without a question.** A beautiful ontology that answers nothing.
- **Arrow worship.** A causal diagram with no identification strategy.
- **Equation first.** A formula looking for a problem.
- **Dashboard twin.** Telemetry without a model or validation.
- **Precision without uncertainty.** More decimals than evidence.
- **LLM oracle.** Fluent text treated as measurement.
- **Complexity as status.** More parameters than data.
- **Stakeholder theater.** Workshops with no decision rights.
- **Frozen model.** No version, no data vintage, no review date.
- **Unfalsifiable genius.** A move that cannot fail.

---

## 11. A minimal reading list

- Pearl, *Causality* (2009); Pearl, Glymour & Jewell, *Causal Inference in Statistics*.
- Spirtes, Glymour & Scheines, *Causation, Prediction, and Search*.
- Forrester, *Industrial Dynamics*; Sterman, *Business Dynamics*.
- Checkland, *Systems Thinking, Systems Practice*.
- Beer, *Brain of the Firm*; Ashby, *An Introduction to Cybernetics*.
- Noy & McGuinness, *Ontology Development 101*.
- Gómez-Pérez et al., *Ontological Engineering*; Suárez-Figueroa et al., *NeOn*.
- Guarino & Welty, "Evaluating Ontological Decisions with OntoClean".
- Spivak, *Category Theory for the Sciences*; Fong & Spivak, *An Invitation to Applied Category Theory*.
- Brunton, Proctor & Kutz, "Discovering Governing Equations from Data" (SINDy).
- Karnopp, Margolis & Rosenberg, *System Dynamics: Modeling and Simulation of Mechatronic Systems*.
- van der Schaft & Jeltsema, *Port-Hamiltonian Systems Theory*.
- Modelica Association, *Modelica Language Specification*; FMI standard.
- ISO 23247; Azure Digital Twins DTDL; IEC 63278 AAS; W3C WoT.
- Altshuller, *Creativity as an Exact Science*; Zwicky, *Discovery, Invention, Research*.
- Saaty, *The Analytic Hierarchy Process*; Ben-Tal & Nemirovski, *Robust Optimization*.
- Popper, *Conjectures and Refutations*; Lakatos, *The Methodology of Scientific Research Programmes*.
- Bhaskar, *A Realist Theory of Science*; Dewey, *Logic: The Theory of Inquiry*.
- Toulmin, *The Uses of Argument*; Heuer, *Psychology of Intelligence Analysis*.
