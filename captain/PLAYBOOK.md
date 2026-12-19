# PLAYBOOK — how to run a Mathesis engagement

This is the operational sequence. It assumes one agent session and one domain
owner. For a multi-week engagement, repeat the loop per decision, not per
document.

---

## 0. Before you touch the keyboard

Write these five lines in `TEMPLATES/intake.md`:

1. **Decision question** — a question whose answer changes an action.
2. **Boundary** — what is inside, what is exogenous, what is out of scope.
3. **Owner** — who decides, who pays, who can veto.
4. **Success test** — what would make the answer useful; what would falsify it.
5. **Red line** — ethical, legal or safety constraint that cannot be optimized away.

If you cannot write them, the task is not ready for modeling. Ask.

---

## 1. Collect without drowning

### 1.1 Build the source ledger

Use `TEMPLATES/source-ledger.csv`. One row per source:

```csv
id,type,title,owner,date,access,grade,claims,conflicts,notes
S001,contract,Grid connection agreement,operator,2024-03-01,internal,B,"capacity 120 MW; curtailment clause",,"signed PDF"
S002,interview,Control-room lead,operator,2024-04-12,consent,C,"peak load 96 MW; manual curtailment",S001,"30 min"
```

### 1.2 Snowball and saturate

- Start with the canonical document set.
- Ask each interviewee: "Who else would disagree with you?"
- Stop when three new sources produce no new terms, no new relation and no new
  conflict. Record the saturation point.

### 1.3 Grade and triangulate

- Grade A/B/C/D/E.
- A load-bearing claim needs two independent sources or an explicit
  `single-source` flag.
- Record contradictions verbatim. Do not average them.

### 1.4 Negative evidence

Make a list of what should exist but does not: missing meters, absent contracts,
undefined responsibilities. Missing data is a finding and often the best
leverage point.

---

## 2. Lexicon pass

Paste the corpus into `mathesis.html` or call:

```js
const report = U3VE.Mathesis.analyze(corpus);
```

Inspect the **Lexicon** tab:

- Are the important nouns present? If not, the corpus is too narrow.
- Are the verbs meaningful? If not, rewrite the sentences with explicit verbs.
- Are adjectives/qualities separated from objects? If not, add a glossary.
- Is the graph sparse? A density near 1 means the text is generic; collect
  specific relations.

Do not edit the ontology yet. First improve the **source sentences**.

### 2.1 The sentence pattern that works

Use explicit subject–verb–object sentences:

- `A increases B.`
- `A reduces B by ...`
- `A limits B to ...`
- `A requires B.`
- `A is composed of B and C.`
- `A is defined as B.`
- `A targets B.`

Avoid nominalizations: "the improvement of efficiency" hides the actor and the
mechanism. Rewrite as "the control loop increases efficiency".

---

## 3. Ontology pass

Open the **Ontology** tab. For each class ask:

1. Is it **rigid** (a kind) or **anti-rigid** (a role/phase)? Do not put roles
   under kinds.
2. Is it a **part** or a **subtype**? A turbine is a part of a plant, not a kind
   of plant.
3. Does it have a **unit**? If it is a quantity, declare it.
4. Does it have **evidence**? If not, mark it as an assumption.
5. Is it **decision-relevant**? If not, move it to the domain layer and out of
   the task layer.

Write 5–12 competency questions:

- What determines X?
- How does A affect B?
- What limits Y?
- What is the value of Z?
- Which components make up W?
- What happens if we intervene on V?
- Which actor controls U?
- What would make the answer wrong?

Mark each as `answerable by data`, `answerable by equation`, `answerable by
expert`, or `not answerable with current evidence`.

---

## 4. Causal pass

Open the **Causal** tab.

1. Check the **sign** of each edge against the source sentence.
2. Downgrade associations to `association` if no mechanism is stated.
3. Name the **confounders** and **colliders** in a note. If a third variable
   drives both ends, the edge is not causal.
4. Enumerate loops. A positive loop needs a gain and a delay before it can
   explain overshoot. A negative loop needs a set point and a response time.
5. Rank leverage points. Prefer rules/goals over parameters if the decision
   allows it; parameters are easy to tweak but rarely change the system.

### 4.1 Causal test

For each important edge ask:

> If I intervened on the source and held everything else fixed, would the
> target change through this mechanism?

If the answer is "maybe", the edge is a hypothesis. Keep it, mark it, and design
the experiment that would settle it.

---

## 5. Equation pass

Open the **Equations** tab.

1. Start with **invariants**: mass, energy, money, inventory, probability.
2. Add **definitions**: profit, cost, revenue, efficiency, utilization.
3. Add **constitutive laws** only inside their validity range.
4. Add **constraints**: capacity, budget, emissions, safety.
5. Add **objectives**: maximize/minimize with a named owner.
6. Check units. If a unit is unknown, write `unit unknown`; do not let the engine
   treat it as dimensionless.
7. Check the kernel: determined, underdetermined, overdetermined.
8. For every free variable, choose: measure it, fix it, or add an equation.
9. For every parameter, ask whether the data can identify it. If not, fix it
   from a source or report a weak direction.

### 5.1 Equation quality rubric

| Criterion | Pass |
|---|---|
| Dimensional | both sides have the same dimension |
| Limiting cases | finite, sensible at 0 and ∞ |
| Sign | matches the causal edge |
| Range | validity interval stated |
| Identifiability | parameter can be estimated or is fixed |
| Provenance | source or explicit assumption |
| Simplicity | no term without a decision-relevant role |

---

## 6. Twin pass

1. Bind data: at least one measured series or parameter with a source.
2. Calibrate; record method and loss.
3. Validate out of sample; record score and residual structure.
4. Quantify uncertainty.
5. Write the model card (`TEMPLATES/model-card.md`).
6. Run the ladder again. If it is still level 4, do not call it a twin.

---

## 7. Decision pass

1. Write the objective and the feasible set.
2. Generate options:
   - morphological box (source, conversion, storage, control, governance);
   - SCAMPER on the top leverage point;
   - inversion: remove or reverse the strongest edge;
   - analogy: map the system archetype to a known pattern.
3. Score options in a transparent matrix: impact, feasibility, evidence, cost.
4. Keep the Pareto front; do not collapse to one number too early.
5. Stress-test the recommendation: worst case, regret, info-gap.
6. Design the first experiment:
   - intervention;
   - duration;
   - signal;
   - baseline;
   - kill criterion;
   - review date.
7. Write the decision brief (`TEMPLATES/decision-brief.md`).

---

## 8. What to do when stuck

| Symptom | Likely cause | Move |
|---|---|---|
| No terms | corpus too generic | collect a concrete operating document |
| Terms but no relations | nominalizations | rewrite with verbs |
| Relations but no types | missing domain glossary | add a type table |
| Types but no causal edges | verbs are descriptive | ask "what changes what?" |
| Causal edges but no equations | no conservation/definition | start with balance and accounting identities |
| Equations but underdetermined | missing measurements | design the cheapest discriminating measurement |
| Equations but overdetermined | redundant/conflicting data | find the conflict; do not average |
| Twin but no decision | no objective | write the decision question again |
| Decision but no confidence | no uncertainty | report intervals and failure modes |

### 8.1 The "five whys" for a missing relation

Ask why the relation is absent:
1. Is the term missing? → collect.
2. Is the verb missing? → rewrite.
3. Is the relation non-causal? → mark association.
4. Is it institutionally hidden? → interview.
5. Is it genuinely absent? → record negative evidence.

---

## 9. Session timeboxes

### 90 minutes

- 10 min frame
- 25 min collect + ledger
- 15 min lexicon
- 15 min ontology + CQs
- 15 min causal
- 10 min ladder + next action

Output: level 2–4, a clear next measurement. Do not attempt a twin.

### 1 day

- Morning: frame, collect, lexicon, ontology.
- Afternoon: causal, equations, kernel, model card.
- Last hour: adversarial review + decision brief draft.

Output: level 4–5 candidate, a validation plan.

### 1 week

- Day 1: frame + source ledger.
- Day 2: lexicon + ontology + CQs.
- Day 3: causal + confounders.
- Day 4: equations + units + identifiability.
- Day 5: data binding + calibration.
- Day 6: validation + uncertainty.
- Day 7: decision brief + red team + review.

Output: level 5–6 if data supports it; otherwise a funded measurement plan.

---

## 10. Handoff to the stand

- `Send bank to Synthesis` stores `u3ve.mathgen.pending`; `synthesis.html`
  imports it, solves, and can open the main stand.
- The bank is a draft. If the kernel says underdetermined, the stand will show
  it; do not hide it with default values.
- Keep the report JSON next to the model card; it is the audit trail.
