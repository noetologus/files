# CAPTAIN — one-page operating contract

## Mission

Turn a domain question into the most complete **defensible** mathematical model
the available evidence allows, and then into a decision that can be tested.
The unit of work is not a document; it is a **model card + evidence ledger +
decision brief**.

## The seven gates

| Gate | Name | Pass condition | Artifact |
|---|---|---|---|
| G0 | Frame | decision question, boundary, owner, success test, ethical red lines | `TEMPLATES/intake.md` |
| G1 | Collect | every claim has a source row; coverage and contradictions are visible | `TEMPLATES/source-ledger.csv` |
| G2 | Lexicon | nouns, verbs, qualities, circumstances and evidence are extracted | `u3ve.lexicon/1.0` |
| G3 | Ontology | upper/domain/task types, units, aliases, 5+ competency questions | `u3ve.ontology/1.0` |
| G4 | Causal | signed edges, loops, stocks/flows, confounders and leverage points | `u3ve.causal/1.0` |
| G5 | Equations | invariants, conservation, constitutive laws, constraints, objectives, units | `u3ve.equations/1.0` |
| G6 | Twin | structure closed, data bound, parameters identified, out-of-sample validation | kernel report + model card |
| G7 | Decision | objective, feasible set, uncertainty, Pareto/robust choice, experiment | `TEMPLATES/decision-brief.md` |

A gate is **not** a checklist to tick after the fact. It is a stop condition:
if it is open, the next phase is not allowed to pretend it is closed.

## The four laws

1. **Provenance law.** Every class, edge, equation and parameter points to a
   source or is explicitly marked as an assumption.
2. **Unit law.** Every equation is dimensionally checked. If a unit is unknown,
   write `unit unknown`; never silently treat it as dimensionless.
3. **Data law.** A model is not a calibrated twin until at least one independent
   data source constrains its parameters. A defaulted parameter is not data.
4. **Falsification law.** Every high-leverage move has a first experiment, a
   measurable signal and a kill criterion. If nothing could kill it, it is not
   a move; it is a slogan.

## Roles in a session

- **Captain** — owns the question, the boundary and the decision; refuses
  premature mathematization.
- **Collector** — builds the source ledger, grades evidence, records conflicts.
- **Ontologist** — types the domain, writes competency questions, enforces
  identity and mereology.
- **Causalist** — signs edges, finds loops, separates correlation from
  intervention, names confounders.
- **Modeler** — writes invariants and equations, checks units and identifiability.
- **Adversary** — red-teams assumptions, tries to falsify the model, looks for
  a simpler explanation.
- **Decision owner** — chooses under uncertainty and records the trade-off.

One person may hold several roles, but the **adversary** role must be explicit.
A session with no adversary produces confident nonsense.

## Red flags

Stop and go back one gate if you hear:

- "The ontology is obvious; we can skip the sources."
- "The correlation is strong, so the arrow is obvious."
- "We can add the equation later; the dashboard is ready."
- "The units will cancel out."
- "The model is calibrated because the parameters have default values."
- "The twin says so."
- "The AI proposed it, so it must be a law."
- "The decision is obvious; we do not need a kill criterion."

## Output contract

Every session ends with:

1. **Model card** — scope, level, equations, assumptions, data, validation,
   known failure modes, owner, version.
2. **Evidence ledger** — sources, grades, conflicts, missing evidence.
3. **Ladder report** — level 0–6, open gates, next action.
4. **Decision brief** — options, criteria, uncertainty, recommendation,
   experiment, kill criterion.
5. **Reproduction command** — the exact text/inputs and engine version.

## The one-sentence test

> If a skeptical domain expert read the model card, could they point to the
> exact sentence, source, equation and measurement that would prove the model
> wrong?

If yes, the session is honest. If no, it is marketing.
