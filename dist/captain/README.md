# CAPTAIN — the operating folder for every agent session

**Product:** U3VE **Mathesis** — applied philosophy, ontology engineering and
mathematical modeling as one deterministic pipeline.

**Promise:** take a messy question, a company brief, an asset description or a
pile of documents; produce a **typed ontology**, a **signed causal graph**, a
**draft equation bank**, a **kernel verdict**, a **mathematization ladder** and a
set of **testable high-leverage moves**. The output is a model, not a story.

**Non-promise:** Mathesis does not turn every domain into a perfect digital twin.
It tells you exactly how far the evidence allows you to go, and what the next
measurement must be. A twin requires closed structure **and** bound data.

---

## 1. The one rule

> **No claim without provenance. No equation without a unit or an explicit
> "unit unknown". No twin without data. No decision without uncertainty.**

Every artifact in this folder exists to enforce that rule.

---

## 2. Start every session in 60 seconds

1. Read `CAPTAIN.md` (the contract) and `CHECKLISTS.md` (the gates).
2. Write the **decision question** and the **boundary** in `TEMPLATES/intake.md`.
3. Start the source ledger: one row per source, with date, owner, access and
   evidence grade. Never merge a claim into the ontology without a source row.
4. Run the text through `mathesis.html` (or the headless `U.Mathesis.analyze`)
   to get the first lexicon, ontology, causal graph and ladder.
5. Open `PLAYBOOK.md` at the phase where the ladder is blocked.
6. Do not jump to equations while the ontology is untyped or the causal graph is
   unsigned. The ladder is deliberately monotone.

---

## 3. Folder map

| File | What it is | When to read it |
|---|---|---|
| `CAPTAIN.md` | One-page operating contract, roles, red flags | first |
| `METHOD.md` | The unified system: phases, gates, artifacts, formal definitions | before a full engagement |
| `PLAYBOOK.md` | Step-by-step moves, including what to do when stuck | during the work |
| `COMPENDIUM.md` | The separate textbook of methods and concepts | when choosing a method |
| `PROMPTS.md` | Copy-paste prompts for collection, ontology, causal, equations, critique, decision | every phase |
| `SCHEMAS.md` | JSON contracts produced by the engine | when integrating or reviewing |
| `CHECKLISTS.md` | Acceptance gates and red-team questions | before declaring done |
| `CASES.md` | Worked examples: energy node, company, policy | for calibration |
| `RESEARCH.md` | Literature and standards map with links | for justification |
| `TEMPLATES/` | Intake, source ledger, ontology sheet, model card, decision brief, experiment card | at the start of each artifact |

---

## 4. The CAPTAIN cycle

```
C  Context & competency questions
A  Actors, artifacts and affordances
P  Processes and relations (lexicon + hypergraph)
T  Typed ontology (upper → domain → task)
A  Assumptions and causal graph (signed, loop-aware)
I  Invariants, units, equations and constraints
N  Numerical twin, validation and decision
```

The first letters spell **CAPTAIN**. The order is not decoration: each letter
is a gate. You may iterate, but you may not skip a gate and call the result a
twin.

---

## 5. The mathematization ladder

| Level | Name | What must be true | What it is not |
|---:|---|---|---|
| 0 | Narrative | A question and at least one source exist | not a model |
| 1 | Lexicon | Terms, relations and evidence are extracted | not an ontology |
| 2 | Ontology | Classes are typed; competency questions exist | not a causal claim |
| 3 | Causal | Edges are signed; loops and leverage points are visible | not an equation |
| 4 | Candidate model | Equations, units, constraints and a bank draft exist | not calibrated |
| 5 | Calibrated twin | Structure is closed and data is bound | not a decision |
| 6 | Decision twin | Objective, constraints, uncertainty and moves exist | not a guarantee |

The engine reports the **highest contiguous level**. A missing gate stops the
ladder; it does not get rounded up.

---

## 6. What the engine produces

- `u3ve.lexicon/1.0` — terms, relations, hyperedges, sparse object matrix.
- `u3ve.ontology/1.0` — upper/domain classes, aliases, units, evidence, CQs.
- `u3ve.structuregraph/1.0` — adjacency, coordinate matrix, PageRank, components, cycles.
- `u3ve.causal/1.0` — signed edges, feedback loops, stocks/flows, leverage points.
- `u3ve.equations/1.0` — candidate equations, assumptions, missing terms, dimensionless groups.
- `u3ve.mathgen/1.0` — the full report, ladder, plan and diagnostics.
- A `u3ve.bank/1.0` draft that can be sent to `synthesis.html` and then to the main stand.

The JSON contracts are documented in `SCHEMAS.md`.

---

## 7. How to use the program

Open `mathesis.html` from the stand. Paste a domain text, choose a sample, or
load a brief. The studio has six report tabs:

- **Overview** — ladder, gates, next actions, object graph.
- **Lexicon** — terms and subject-verb-object relations.
- **Ontology** — typed classes, units, evidence, competency questions.
- **Causal** — signed edges, feedback loops, leverage points.
- **Equations** — candidates, assumptions, dimensionless groups, bank draft.
- **Reasoning** — archetypes, contradictions, high-leverage moves, assumption audit.

Handoff buttons:

- **Send bank to Synthesis** → `synthesis.html` imports `u3ve.mathgen.pending`.
- **Open in main stand** → stores a `u3ve.synth.pending` ModelSpec.
- **Copy bank / Export report JSON** → for review, tests and versioning.

Measured input:

```text
@param price = 20 EUR/MWh
@param gain_* = 0.5
@data load = 48,52,61,58
```

A `@param` is marked as a measurement. Use it only when you have a source; the
ladder treats it as data and will close the twin gate.

Headless use:

```js
const report = U3VE.Mathesis.analyze(text);
console.log(report.ladder.level, report.plan.summary);
const bank = U3VE.Mathesis.toBank(report);
```

---

## 8. What this folder is not

- It is not a pile of prompts. `PROMPTS.md` is subordinate to `METHOD.md`.
- It is not a claim that ontology is truth. It is a disciplined representation
  with provenance and confidence.
- It is not a substitute for domain measurement. It is a machine for telling
  you which measurement matters next.
- It is not a "genius button". The reasoning layer produces **testable moves**;
  the decision layer ranks them; the experiment layer kills the bad ones.

---

## 9. Minimum acceptance for a session

A session may claim "Mathesis complete" only when:

- [ ] the decision question and boundary are written;
- [ ] every source has a ledger row and an evidence grade;
- [ ] the ontology has typed classes and at least 5 competency questions;
- [ ] the causal graph has signed edges and the loops are named;
- [ ] every equation has a unit, a source or an explicit `unit unknown`;
- [ ] the kernel verdict is recorded (determined / underdetermined / overdetermined);
- [ ] the ladder level is reported without rounding up;
- [ ] the next measurement or experiment is named with a kill criterion;
- [ ] the decision brief states uncertainty and what would change the decision.

If any box is open, the output is a **working model**, not a twin.
