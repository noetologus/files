# RESEARCH_MATHESIS — research synthesis and design decisions

Full reference map: `captain/RESEARCH.md`. Full method textbook:
`captain/COMPENDIUM.md`. This document records the research conclusions that
changed the product.

---

## 1. The central finding

The hard problem is **not formula generation**. LLMs and domain experts can
propose equations. The hard problem is:

1. **Evidence**: which claims are measured, official, expert opinion or rumor?
2. **Representation**: are the terms typed, disambiguated and related?
3. **Causation**: is the arrow an intervention or a correlation?
4. **Identification**: can the available data distinguish the parameters?
5. **Decision**: does the model change an action under uncertainty?

Therefore the product is a **pipeline with gates**, not a formula generator.
The engine's most valuable output is often the **next measurement**, not a
number.

---

## 2. What was adopted

### From ontology engineering

- Competency questions (Grüninger & Fox; Noy & McGuinness) as the fitness test.
- OntoClean's rigidity/identity checks (Guarino & Welty) to avoid role/kind
  errors.
- Upper-layer distinctions (BFO/DOLCE/UFO) reduced to a small practical set:
  Agent, Asset, Flow, Stock, Quantity, Goal, Constraint, Event, Process, Role,
  Document, Place.
- OWL/SHACL as export/validation targets, not as a browser runtime.

### From systems and cybernetics

- Stocks, flows, delays and feedback (Forrester; Sterman).
- Requisite variety and control (Ashby; Beer) as a check on missing control
  loops.
- Soft Systems Methodology for the messy front end; Cynefin for method choice.
- System archetypes (Senge; Meadows) as a compact reasoning library.

### From causal inference

- Interventionist semantics (Pearl): an edge is a claim about `do(x)`, not about
  co-occurrence.
- Signed digraphs and loop polarity (Roberts; Puccia & Levins).
- Confounder/collider discipline; downgrade to association when the mechanism is
  absent.
- Quasi-experimental designs as the fallback when randomization is impossible.

### From mathematical modeling

- Conservation/accounting identities first.
- Dimensional analysis and Buckingham Pi as a reduction tool.
- Bond graphs/port-Hamiltonian for multi-domain energy systems.
- Modelica/FMI/ISO 23247/DTDL as interoperability and twin-lifecycle references.
- SINDy/symbolic regression only after mechanism-based candidates fail.

### From decision science

- TRIZ, morphological analysis, SCAMPER, inversion and analogical transfer as
  systematic option generators.
- AHP/MCDA, Pareto, robust optimization and info-gap for transparent choice.
- Theory of Constraints for throughput; OODA for cycle time.
- Every move must have a first experiment and a kill criterion.

### From philosophy

- Ontology and mereology to avoid category errors.
- Critical realism to ask what mechanism generates the observed events.
- Pragmatism to keep the model decision-relevant.
- Popper/Lakatos to separate the hard core from adjustable auxiliaries and to
  demand falsifiers.
- Hermeneutics/semiotics to treat terms and indicators as context-bound signs.

---

## 3. What was rejected

| Rejected | Why |
|---|---|
| "Build a giant universal ontology first" | unbounded, no decision, impossible to validate |
| "Let the LLM write the model" | no provenance, no identification, no units |
| "A dashboard with telemetry is a digital twin" | no calibration, no validation, no uncertainty |
| "One method fits all domains" | physical, institutional and aesthetic systems need different methods |
| "More parameters = more realistic" | identifiability collapses; complexity is not evidence |
| "Correlation graph = causal graph" | arrows without interventions are misleading |
| "The model is the answer" | the decision and the experiment are the answer |

---

## 4. Key design decisions

### D1 — Language-first, schema-second

The user's hypergraph idea is correct: preserve the domain's distinctions before
forcing a schema. The engine extracts nouns/verbs/adjectives/adverbs, builds a
hypergraph and projects a sparse object graph. The ontology is built **from** the
lexicon, not imposed on it.

### D2 — Quality layer separate from the object matrix

Adjectives and adverbs are stored in quality tables on terms/relations. The
sparse object matrix stays clean and fast. This is both a performance and a
conceptual decision: a quality is not an object.

### D3 — Conservative causality

The engine signs only what the language supports. It reports unsigned edges and
associations instead of inventing a DAG. This makes the causal gate honest.

### D4 — Equation candidates, not equations

Every candidate carries assumptions, missing terms, confidence and provenance.
The bank is a draft. The kernel decides whether it is structurally closed.

### D5 — Hard twin gate

Level 5 requires determined structure **and** bound data. Defaulted parameters
are `given:false` and do not count. This prevents "twin washing".

### D6 — Constraints are not structural equations

A constraint over known values is a feasibility check, not a row in the
equation–variable incidence graph. Counting it made every bank look
overdetermined; the graph now filters known-only rows.

### D7 — Decision moves are experiments

The reasoning layer produces options, but each option must have a mechanism, a
signal, an experiment and a kill criterion. "Genius" is testable, not merely
surprising.

### D8 — One captain folder, one program

The method is not scattered across prompts. `captain/` is the operating system;
`mathesis.html` is the executable front end; `assets/mathesis/*` is the engine.

---

## 5. Standards and sources used

### Ontology / knowledge

- W3C OWL 2, RDF, SHACL, SKOS, PROV-O, SOSA/SSN.
- Noy & McGuinness, *Ontology Development 101*.
- Gómez-Pérez et al., *Ontological Engineering*; Suárez-Figueroa et al., *NeOn*.
- Guarino & Welty, OntoClean.
- Spivak, *Category Theory for the Sciences*; Fong & Spivak, *Applied Category Theory*.

### Systems / enterprise

- Bertalanffy, *General System Theory*; Ashby, *An Introduction to Cybernetics*.
- Beer, *Brain of the Firm*; Checkland, *Systems Thinking, Systems Practice*.
- Forrester, *Industrial Dynamics*; Sterman, *Business Dynamics*.
- OMG SysML; The Open Group ArchiMate; DEMO; IDEF; DSM.

### Causality

- Pearl, *Causality*; Pearl, Glymour & Jewell, *Causal Inference in Statistics*.
- Spirtes, Glymour & Scheines, *Causation, Prediction, and Search*.
- Imbens & Rubin, *Causal Inference for Statistics, Social, and Biomedical Sciences*.
- Angrist & Pischke, *Mostly Harmless Econometrics*.

### Modeling / twin

- Modelica Language Specification; FMI standard.
- ISO 23247; Azure Digital Twins DTDL; IEC 63278 AAS; W3C WoT.
- Karnopp et al., *System Dynamics*; van der Schaft & Jeltsema, *Port-Hamiltonian Systems Theory*.
- Brunton, Proctor & Kutz, SINDy (PNAS 2016).
- Barenblatt, *Scaling, Self-similarity, and Intermediate Asymptotics*.

### Decision / creativity

- Altshuller, *Creativity as an Exact Science*; Zwicky, *Discovery, Invention, Research*.
- Eberle, *SCAMPER*; Saaty, *AHP*; Ben-Tal & Nemirovski, *Robust Optimization*.
- Ben-Haim, *Info-Gap Decision Theory*; Goldratt, *The Goal*.
- Heuer, *Psychology of Intelligence Analysis*; Toulmin, *The Uses of Argument*.

### Philosophy

- Popper, *Conjectures and Refutations*; Lakatos, *Methodology of Scientific Research Programmes*.
- Bhaskar, *A Realist Theory of Science*; Dewey, *Logic: The Theory of Inquiry*.
- Simons, *Parts*; Whitehead, *Process and Reality*; Gadamer, *Truth and Method*.

---

## 6. Open problems

1. Automated evidence grading without a domain expert.
2. Causal direction from text + sparse data without a DAG assumption.
3. Structural identifiability before data collection (value of information).
4. Representing institutional constraints (law, power, culture) in the same
   algebra as physical flows.
5. Validating LLM-proposed equations beyond dimensions and limiting cases.
6. Regime-change detection and twin versioning.
7. Participatory ontology at scale.
8. Quantifying the value of the next measurement in a browser-native engine.

These are roadmap items, not claims of v15.
