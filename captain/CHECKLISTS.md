# CHECKLISTS — acceptance gates and red-team questions

Use these as stop conditions. A checked box without an artifact is a lie.

---

## G0 — Frame

- [ ] Decision question is one sentence and changes an action.
- [ ] Boundary is explicit; exogenous variables are named.
- [ ] Owner and decision rights are named.
- [ ] Success test and failure test are written.
- [ ] Ethical/legal red lines are written.
- [ ] Reversibility and cost of the decision are known.
- [ ] A "do nothing" option exists.

## G1 — Evidence

- [ ] Every load-bearing claim has a source row.
- [ ] Source rows have type, owner, date, access and grade.
- [ ] Two independent sources for structural claims, or `single-source` flag.
- [ ] Contradictions are listed verbatim.
- [ ] Missing evidence is listed with the decision it blocks.
- [ ] Data vintage is consistent.
- [ ] Personal/confidential data is handled lawfully.

## G2 — Lexicon

- [ ] Nouns, verbs, adjectives and adverbs are separated.
- [ ] Every relation has a source sentence.
- [ ] Ambiguous terms have a disambiguation note.
- [ ] The object graph is sparse; density is reported.
- [ ] Negative evidence is listed.
- [ ] Nominalizations are rewritten as verbs where possible.

## G3 — Ontology

- [ ] Classes are typed (or explicitly `Entity` with a reason).
- [ ] Roles/phases are not placed under rigid kinds.
- [ ] Part–whole is separated from subclass.
- [ ] Units are declared or `unit unknown`.
- [ ] Aliases and identity decisions are recorded.
- [ ] 5+ competency questions, each with an answer path.
- [ ] Orphans are listed and explained.
- [ ] Every class has evidence or an explicit assumption.

## G4 — Causal

- [ ] Every edge has a sign, mechanism and source.
- [ ] Associations are marked as associations.
- [ ] Confounders and colliders are named or the edge is downgraded.
- [ ] Feedback loops are enumerated with polarity.
- [ ] Stocks, flows, constraints and goals are separated.
- [ ] Leverage points are ranked with a reason.
- [ ] At least one edge has a proposed discriminating experiment.

## G5 — Equations

- [ ] Conservation/accounting identities come before curve fits.
- [ ] Every equation has a target, expression, unit and source.
- [ ] Dimensional check passed or `unit unknown` marked.
- [ ] Limiting cases checked.
- [ ] Sign/monotonicity matches the causal edge.
- [ ] Validity range is stated.
- [ ] Kernel verdict is recorded.
- [ ] Every free variable has a measure/fix/equation plan.
- [ ] Every parameter has an identifiability status.

## G6 — Twin

- [ ] At least one independent data source is bound.
- [ ] Calibration and validation are separated by time/unit.
- [ ] Parameters are estimated, not defaulted.
- [ ] Uncertainty is reported.
- [ ] Residual structure is inspected.
- [ ] Out-of-sample score is reported.
- [ ] Failure modes and regime limits are written.
- [ ] Model card is frozen with version and data vintage.

## G7 — Decision

- [ ] Objective and feasible set are explicit.
- [ ] At least 8 options, including "do nothing" and "experiment".
- [ ] Decision matrix is transparent.
- [ ] Pareto front is shown.
- [ ] Robustness/regret/info-gap is shown.
- [ ] Recommendation states what would change it.
- [ ] First experiment has intervention, duration, signal, baseline, kill
      criterion and review date.
- [ ] The decision owner signs the trade-off.

---

## Red-team questions

1. What is the weakest source, and what happens if it is wrong?
2. Which equation is a definition disguised as a law?
3. Which parameter is unidentifiable but presented as calibrated?
4. Which unit is silently dimensionless?
5. Which constraint is counted as an equation?
6. Which causal arrow is a correlation?
7. Which stakeholder is missing?
8. Which metric will be gamed?
9. What regime change breaks the model?
10. What is the simplest alternative explanation?
11. What would a hostile expert say first?
12. What experiment would kill the central claim fastest?
13. What is the model's failure mode under missing data?
14. What is the decision if the model is wrong?
15. What is the cost of waiting one more week for data?

---

## Release checklist for the engine

- [ ] `node tools/mathesis-check.js` passes.
- [ ] `bash tools/gates.sh --fast` passes.
- [ ] Standalone artifacts are fresh.
- [ ] Package manifest includes the new modules and docs.
- [ ] ZIP `testzip()` returns `None`.
- [ ] Browser smoke test: Mathesis loads, runs, tabs switch, handoff works.
- [ ] No `eval`, `new Function`, `Math.random` in the engine.
- [ ] Every new module is reachable from a shipped page.
- [ ] Documentation states the ladder honestly (no twin without data).
