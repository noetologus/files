# TZ_MATHESIS — technical specification

**Product:** U3VE Mathesis — applied philosophy and mathematization foundry.
**Version:** 21.0 (Mathesis layer on top of the v24 synthesis kernel; TZ v21 invariants implemented).
**Status:** implemented, deterministic, browser-native, no build step.

---

## 1. Purpose

Create a reusable **captain folder** and a **program** that take a domain
question or corpus and produce, in order:

1. a source-attributed lexicon and hypergraph;
2. a typed ontology with competency questions;
3. a sparse object graph and a signed causal graph;
4. auditable equation candidates with units and assumptions;
5. a draft `SynthesisBank` and a kernel verdict;
6. a mathematization ladder with open gates and next actions;
7. testable high-leverage decision moves.

The product must be usable by any agent session as a **methodological operating
system**, not as a one-off demo. The folder is `captain/`; the program is
`mathesis.html` plus `assets/mathesis/*`.

---

## 2. Non-goals

- It does not claim to turn every domain into a calibrated digital twin.
- It does not replace domain measurement, legal review or ethical judgement.
- It does not execute source text or LLM output.
- It does not require a server, a database or a network.
- It does not hide an open gate behind a default parameter.

---

## 3. Users and jobs

| User | Job | Success |
|---|---|---|
| Agent session | start with a method, not a blank prompt | reaches a level and a next action |
| Domain analyst | turn documents into a model | typed ontology + causal map + candidates |
| Modeler | get a bank draft | bank + kernel verdict + missing measurements |
| Decision owner | see options and uncertainty | decision brief + experiment + kill criterion |
| Reviewer | audit the claim | provenance, units, kernel report, ladder |

---

## 4. Architecture

```
mathesis.html
  ├─ assets/theme.js, style.css, themes.css, mathesis.css
  ├─ assets/expr.js                     (safe expression parser)
  ├─ assets/nexus/units.js              (quantity calculus)
  ├─ assets/synth/bank.js               (bank normalization)
  ├─ assets/synth/solver.js             (numeric solve)
  ├─ assets/synth/synth.js              (ModelSpec handoff)
  ├─ assets/synth/{bindings,graph,diagnose,units,conflicts,kernel}.js
  └─ assets/mathesis/
       ├─ lexicon.js       Phase 1: tokens, terms, relations, hypergraph
       ├─ ontology.js      Phase 1: upper/domain/task, CQs, units
       ├─ graph.js         Phase 1: sparse graph, PageRank, components, cycles
       ├─ causal.js        Phase 2: signed edges, loops, roles, leverage
       ├─ equations.js     Phase 2: candidates, bank draft, Buckingham groups
       ├─ reasoning.js     Phase 2: archetypes, contradictions, moves
       ├─ mathesis.js      orchestrator, ladder, plan, exports
       └─ ui.js            studio UI
```

Layer rules:

- `lexicon` does not import ontology or UI.
- `ontology` depends on lexicon shape only.
- `graph` depends on ontology classes/relations.
- `causal` depends on ontology/graph.
- `equations` depends on ontology/causal and optionally `SynthesisBank`.
- `mathesis` is the only orchestrator.
- `ui` is the only DOM layer.
- No module calls the network; no module uses `eval`, `new Function` or
  `Math.random`.

---

## 5. Phase 1 — Collect

### 5.1 Inputs

- prose, bullet lists, interview notes, contracts, asset descriptions;
- optional structured term lists;
- optional datasets (future adapter; the bank supports them).

### 5.2 Lexicon

- Unicode tokenizer (EN/RU), stopwords, suffix heuristics.
- Kinds: noun, verb, adjective, adverb.
- Relation: nearest noun before/after a verb, noun-compound head selection.
- Quality layer: adjectives attached to nouns; adverbs attached to relations.
- Hypergraph: one hyperedge per relation.
- Sparse matrix: adjacency list + coordinate list.
- Evidence: sentence id and excerpt on every relation.

### 5.3 Ontology

- Upper types: Entity, Agent, Asset, Flow, Stock, Quantity, Goal, Constraint,
  Event, Process, Role, Document, Place.
- Domain cues: lexical regex table; confidence 0.46 for untyped, 0.7 for typed.
- Units: cue table; `""` means unknown.
- Aliases and evidence union.
- Competency questions generated from relations and types.
- Coverage: typed ratio, linked ratio, evidence count, CQ count.
- Verdict: `ok` if ≥3 classes, typed ratio ≥0.35, ≥1 relation.

### 5.4 Structure graph

- Nodes = classes; edges = relations.
- Adjacency + reverse + coordinate matrix.
- Degree, in/out degree, PageRank (20 fixed iterations, damping 0.85).
- Components, cycles (bounded length), bridge proxy.
- Counts and density.

---

## 6. Phase 2 — Model

### 6.1 Causal layer

- Sign: `+1` positive influence, `-1` negative/constraint, `0` definition or
  composition.
- Mechanism: definition, composition, positive-influence, negative-influence,
  constraint, association.
- Loops: DFS, max length 8, sign product, reinforcing/balancing.
- Roles: stock, flow, constraint, goal, quantity, agent, asset, entity.
- Leverage score: `2*out − in + (goal|constraint ? 2 : 0)`.
- Conservative: unsigned edges are reported as unsigned, not forced.

### 6.2 Equation layer

Templates:

| Mechanism | Candidate |
|---|---|
| definition | `b = a` |
| composition | `a = b` (whole = part; add parts) |
| constraint | `a <= cap_b` |
| positive influence | `b = offset + gain*a` |
| negative influence | `b = max(0, offset - gain*a)` |
| association | `b = gain*a` |

Rules:

- Every candidate carries assumptions, missing terms and confidence.
- Symbols are ASCII transliterations; no Cyrillic identifiers in the bank.
- `given:false` on all generated symbols: a default is not a measurement.
- Bank is normalized through `SynthesisBank` when available.
- Dimensionless groups: dimension matrix over `NexusUnits.DIM_KEYS`, nullspace,
  exponent vectors, formula strings.

### 6.2.1 TZ v21 invariants (implemented)

1. **Leaf-only ranges.** `autoInferRanges()` computes every equation target and
   never emits `in [a, b]` for a symbol that is the left side of an active row.
   Such an intermediate stays `role:"output"`, `given:false`, `range:false`;
   Synthesis therefore sees `y = f(x)` without a competing `y in [...]` and
   does not report `solution.conflict`.
2. **Noun-only identifiers.** `ensureTerm()` admits nouns only. Adjectives
   (`-ый/-ий/-ой/-ая/-яя/-ое/-ее/-ую/-юю`), adverbs (`-о/-е`), possessive and
   demonstrative pronouns, and the introductory-phrase stop list are rejected
   or attached as attributes. In `<adjective> + <noun>` the noun is the base;
   a one-sentence same-root relation is dropped with
   `lexicon.self-reference` unless an explicit recurrence cue is present.
3. **Explicit units only.** `unitFor()` uses exact dictionary heads and a
   non-physical vocabulary guard. A term with no `@param`/`@data` unit and no
   direct physical match stays dimensionless (`""`), never `km`/`kg` guessed
   from transliteration.

Acceptance is executable: `node tools/mathesis-check.js` covers the leaf-range,
morphology, self-reference and unit cases (77 checks).

### 6.3 Kernel

- Uses `U.SynthKernel.analyze(bank)` when available.
- Structure verdict: determined / underdetermined / overdetermined.
- Units, conflicts, diagnosis, solve.
- Constraint over known values is excluded from structural rows (graph fix).
- Kernel errors are reported, never swallowed.

### 6.4 Reasoning

- Archetypes: stock–flow, reinforcing, balancing, bottleneck, game,
  optimization, network, queue.
- Contradictions: opposite effects on the same pair; goal vs constraint.
- Morphological dimensions: source, conversion, storage, control, governance.
- SCAMPER on top leverage points.
- Inversions of top edges.
- Assumption audit from equation candidates.
- Decision matrix: impact 0.4, feasibility 0.3, evidence 0.2, cost 0.1.
- Pareto flag: score within 0.08 of best.
- Every move needs an experiment and a kill criterion (UI text + template).

### 6.5 Ladder

| Level | Gate |
|---:|---|
| 0 | sentences > 0 |
| 1 | terms ≥ 3 and relations ≥ 1 |
| 2 | ontology.ok |
| 3 | causal.ok |
| 4 | ≥1 equation and bank analysis ok |
| 5 | structure determined **and** data bound **and** units ok **and** conflicts ok |
| 6 | level 5 **and** goal/constraint present **and** moves > 0 |

`dataBound` is true only for datasets or symbols with `given:true` and a source
matching `measure|observ|sample|sensor|atlas|data`. Defaulted parameters do not
count.

---

## 7. API

### 7.1 `U.Mathesis.analyze(text, opts) -> report`

Options: `{ depth: "standard"|"strict", id, title }`.

Optional directives (one per line, stripped before the lexicon):

```text
@param price = 20 EUR/MWh
@param gain_* = 0.5          # wildcard: every symbol matching gain_*
@data price = 20,22,25,21    # attaches a measured series to the bank
@note source: SCADA export 2024-01
```

A `@param` value is marked `given:true` with `source:"measurement"`; this is the
only way the UI can reach level 5 without a separate data adapter. Do not use it
for guessed values — the ladder will believe you.

Report fields:

- `schema`, `ok`, `text`, `phases.collect`, `phases.model`;
- `ladder` (level, label, score, gates, next, twinReady, decisionReady);
- `plan` (order, actions, summary);
- `counts`, `diagnostics`, `version`.

### 7.2 Exports

- `toBank(report)` → `u3ve.bank/1.0` draft or null.
- `toModelSpec(report)` → ModelSpec via `U.Synthesis.toModel` if available.
- `toSynthesis(report)` → stores `u3ve.mathgen.pending`.
- `toMarkdown(report)` → human report.

### 7.3 Module APIs

- `U.MathesisLexicon.analyze`, `.classify`, `.polarity`, `.mechanism`.
- `U.MathesisOntology.build`, `.toText`, `.typeFor`, `.unitFor`.
- `U.MathesisGraph.build`, `.toDot`.
- `U.MathesisCausal.build`, `.signOf`, `.roleOf`.
- `U.MathesisEquations.build`, `.ident`, `.dimensionlessGroups`, `.nullspace`.
- `U.MathesisReasoning.build`, `.archetypes`, `.contradictions`, `.morphological`, `.scamper`.

---

## 8. UI

### 8.1 Layout

- Three panes: intake, report, artifacts.
- Six report tabs: Overview, Lexicon, Ontology, Causal, Equations, Reasoning.
- Ladder with seven gates, next actions, object graph.
- Handoff buttons: Synthesis, main stand, copy bank, export JSON.

### 8.2 Accessibility

- Skip link, aria-labels, keyboard-focusable buttons, semantic tables.
- No color-only status: text `PASS/OPEN` next to color.
- Theme-aware backgrounds (Paper/Arctic/Sand/Lilac readable).

### 8.3 Failure behavior

- Empty input: level 0, explicit diagnostics, no crash.
- No relations: ontology may exist, causal gate open.
- No bank: handoff buttons explain the missing axes.
- Kernel error: shown in plan/diagnostics.

---

## 9. Integration

### 9.1 Stand navigation

`index.html`, `synthesis.html`, `nexus.html` link to `mathesis.html`.

### 9.2 Synthesis handoff

Mathesis stores a bank under `u3ve.mathgen.pending`; `synthesis.html` init reads
and removes it, then loads the bank. The synthesis kernel can solve it or expose
the open structure.

### 9.3 Main stand handoff

`U.Synthesis.toModel` produces a ModelSpec; `u3ve.synth.pending` is read by
`index.html` and registered as a transient custom model.

### 9.4 Standalone

`tools/build-mathesis-standalone.py` inlines CSS/JS into
`u3ve-mathesis-standalone.html`; `tools/package.py` includes it.

---

## 10. Quality and tests

- `tools/mathesis-check.js` — 52 deterministic checks:
  lexicon, ontology, graph, causal, equations, ladder, plan, reasoning, exports,
  empty input, determinism, no random/eval, ASCII symbols, calibration honesty.
- Existing gates: lint, smoke, sim, universal, modular, ingest, data, synthesis,
  nexus, atlas-synth, latex, graph, kernel.
- Packaging: standalone freshness, manifest coverage, docs presence.
- Browser smoke: page loads, sample runs, tabs switch, handoff stores key.

Acceptance:

- `node tools/mathesis-check.js` → 52/52.
- `bash tools/gates.sh --fast` → ALL GATES PASSED.
- Standalone fresh.
- ZIP `testzip()` → None.

---

## 11. Performance and limits

- Browser-native, no build step.
- Bounded: 400 sentences, 500 terms, 800 relations, 160 equations, 240 symbols.
- Deterministic: no RNG, fixed PageRank iterations, sorted output.
- Lexicon is heuristic, not a full parser. It will miss multiword terms,
  anaphora and negation scope; the evidence and diagnostics expose this.
- Equation templates are a scaffold, not a domain law library.
- Kernel structure is only as good as the bank; constraints are not equations.

---

## 12. Roadmap

### v15.1 (next)

- Extend the directive block from `@param`/`@data`/`@note` to `@entity`,
  `@relation`, `@goal`, `@constraint`, `@unit` for precise hand-authored models.
- Data adapter: CSV/JSON files → `bank.datasets`, with units and provenance.
- Value-of-information ranking for the next measurement.

### v15.2

- RDF/OWL/SHACL export; SKOS glossary.
- Causal discovery adapter (PC/GES) with a deterministic seed.
- Better noun-phrase and negation handling; multilingual lemmatizer.

### v15.3

- Modelica/FMI export for the equation subset that maps cleanly.
- Bayesian calibration and posterior predictive checks.
- Scenario generator and robust decision module.

### v16

- Multi-agent deliberation: collector, ontologist, causalist, modeler, adversary
  with explicit artifacts and votes.
- Twin synchronization protocol and model versioning.
- Evidence graph with contradiction resolution workflows.

---

## 13. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Overclaiming a twin | hard level-5 gate; data-bound check; report says "candidate" |
| LLM hallucinated equations | deterministic validation; units/structure/limits; provenance |
| Ontology theater | competency questions; typed ratio; orphan list |
| Causal overreach | signs only when language supports; association label |
| Unit confusion | `unit unknown` is explicit; kernel unit check |
| Default parameters counted as data | `given:false` + source filter |
| Constraint counted as equation | graph filter for known-only rows |
| Browser-only limitation | JSON export and headless `analyze` |
| Heuristic lexicon errors | diagnostics, evidence, strict mode, human review |

---

## 14. Definition of done

- [ ] `mathesis.html` loads and runs the three samples.
- [ ] `U.Mathesis.analyze` returns a deterministic report.
- [ ] Ladder refuses level 5 without data.
- [ ] Bank handoff to Synthesis works.
- [ ] `captain/` contains the full operating system.
- [ ] 77 checks pass; all gates pass; package includes the layer.
- [ ] Documentation states limitations and next steps.
