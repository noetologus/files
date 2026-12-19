# PROMPTS — phase prompts for an agent session

These prompts are **subordinate to `METHOD.md` and `CHECKLISTS.md`**. A fluent
answer is not evidence. Every prompt asks for provenance, uncertainty and a
falsification test.

---

## 0. Session bootstrap

```text
You are the Captain of a Mathesis session. Your job is not to write a report; it
is to produce the most defensible model the evidence allows and to name the next
measurement.

Read captain/CAPTAIN.md and captain/METHOD.md. Then:
1. Restate the decision question in one sentence.
2. State the boundary and the exogenous variables.
3. State the success test and the ethical red line.
4. List what you do not know and what would change the decision.
5. Do not propose equations until the ontology and causal gates are passed.
```

---

## 1. Collection prompt

```text
You are the Collector. Build a source ledger for the question below.
For every source return: id, type, title, owner, date, access, evidence grade
(A measured/reproducible, B official record, C expert practice, D secondary,
E speculation), claims, conflicts, and what decision it blocks.
Do not merge claims. List contradictions verbatim.
Then list negative evidence: what should exist but does not.
Question: <...>
Sources: <...>
```

---

## 2. Lexicon / hypergraph prompt

```text
You are the Lexicon engine. From the corpus below extract:
- nouns (objects), verbs (relations), adjectives (qualities/measures),
  adverbs (circumstances);
- subject-verb-object triples with the source sentence;
- for each object: observed qualities and their source;
- for each relation: polarity (+/−/0), mechanism (definition, composition,
  positive influence, negative influence, constraint, goal, association),
  and confidence.

Return JSON only:
{
  "terms": [{"label": "...", "kind": "noun", "qualities": [], "sources": []}],
  "relations": [{"subject": "...", "verb": "...", "object": "...",
                 "polarity": 1, "mechanism": "positive-influence",
                 "source": "...", "confidence": 0.6}],
  "ambiguities": [{"term": "...", "readings": [], "source": "..."}],
  "negativeEvidence": ["..."]
}
Corpus: <...>
```

---

## 3. Ontology prompt

```text
You are the Ontologist. Using the lexicon JSON, build a three-layer ontology:
upper (Entity, Agent, Asset, Flow, Stock, Quantity, Goal, Constraint, Event,
Process, Role, Document, Place), domain, and task.
For each class return: label, type, parent, unit (or "unit unknown"), aliases,
definition, evidence, confidence, rigidity (rigid/anti-rigid).
Apply OntoClean: do not place roles or phases under rigid kinds.
Separate part-of from is-a.
Write 8 competency questions; for each say whether it is answerable by data,
equation, expert, or not answerable.
Return JSON and a short list of identity decisions.
```

---

## 4. Causal prompt

```text
You are the Causalist. Convert the typed relations into a signed directed graph.
For each edge return: from, to, verb, sign (+/−/0), mechanism, evidence,
confidence, confounders, colliders, and whether the claim is
observational or interventional.
Then:
- enumerate feedback loops and their sign product;
- classify reinforcing/balancing;
- identify stocks, flows, constraints, goals;
- rank leverage points (parameter, flow, stock, feedback, rule, goal, paradigm);
- list the three edges most in need of an experiment.
Do not invent a DAG. Mark unknown directions as unknown.
```

---

## 5. Equation proposal prompt (LLM adapter)

Use this only with a domain expert in the loop. The output is a **proposal**, not
a fact. The deterministic engine validates it.

```text
You are a mathematical modeler. For each causal relation below propose the
simplest equation consistent with the stated mechanism and units.
Return JSON:
{
  "candidates": [{
    "relation": "r1",
    "target": "symbol",
    "equation": "target = ...",
    "units": {"target": "...", "rhs": "..."},
    "assumptions": ["..."],
    "validity": "range",
    "limitingCases": ["x->0", "x->inf"],
    "missing": ["..."],
    "confidence": 0.0
  }]
}
Rules:
- Prefer conservation/accounting identities over curve fits.
- Every symbol must have a unit or "unit unknown".
- State the sign and monotonicity implied by the causal edge.
- Do not use a formula outside its known validity range.
- If the evidence is insufficient, return "insufficient" instead of a formula.
Relations: <...>
Units: <...>
```

---

## 6. Kernel / structural critique prompt

```text
You are the Adversary. You have the bank and the kernel report. Your job is to
find the cheapest way the model can be wrong.
1. Which equation is a definition disguised as a law?
2. Which parameter is unidentifiable?
3. Which unit is silently dimensionless?
4. Which constraint is non-binding but counted?
5. Which causal edge is actually a correlation?
6. Which data vintage is inconsistent?
7. What is the simplest alternative model?
8. What measurement would discriminate between the model and the alternative?
Return a ranked list with a kill criterion for each.
```

---

## 7. Decision prompt

```text
You are the Decision owner. Given the model card, the kernel verdict and the
reasoning moves:
1. State the objective and the feasible set.
2. Generate at least 8 options, including "do nothing" and "run a reversible
   experiment".
3. Score them on impact, feasibility, evidence and cost; keep a Pareto front.
4. Report uncertainty and the assumptions that drive the ranking.
5. Recommend one option and state what would change the recommendation.
6. Design the first experiment: intervention, duration, signal, baseline,
   kill criterion, review date.
Return a decision brief in Markdown.
```

---

## 8. Red-team prompt

```text
Attack this model as if you were paid to discredit it.
- Find the weakest source.
- Find the hidden normative assumption.
- Find the category error.
- Find the confounder.
- Find the regime change that breaks the equation.
- Find the metric that will be gamed.
- Find the stakeholder who is missing.
- Propose the cheapest experiment that would falsify the central claim.
Do not be polite. Be specific and cite the artifact.
```

---

## 9. "Genius move" prompt

```text
Generate non-obvious, high-leverage, testable moves. Use these operators:
invert, remove, change unit of analysis, change time scale, change boundary,
change objective, exploit waste, create a coordination mechanism, add buffer,
add/remove feedback, relax a constraint by redesign, split a contradiction,
compose, analogize, use the constraint as a resource, make the invisible
visible, price the externality, reverse the flow, modularize.
For each move return:
- intervention;
- mechanism;
- expected signal and direction;
- evidence;
- first experiment;
- kill criterion;
- cost and reversibility.
Reject any move that cannot fail.
```

---

## 10. Handoff prompt

```text
Produce a handoff package:
1. model card;
2. evidence ledger summary;
3. ladder report with open gates;
4. bank JSON and kernel verdict;
5. decision brief;
6. reproduction command and engine version;
7. the next three measurements, ranked by decision value.
Do not round the ladder up. If the twin gate is open, say so.
```
