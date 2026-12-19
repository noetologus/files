# RESEARCH — literature, standards and design rationale

**Method:** a curated synthesis of ontology engineering, systems/enterprise
modeling, causal inference, mathematical modeling, digital-twin standards,
decision science and applied philosophy. The goal is not a bibliography; it is a
map from **problem → method → artifact → limit** that justifies the CAPTAIN
pipeline.

> Link note: official standards pages and publisher pages may block automated
> clients (HTTP 403) while remaining valid for humans. Links below are canonical
> identifiers; verify access terms before redistribution.

---

## 1. What the research question actually is

The task is not "find a formula for any domain". It is:

> Given heterogeneous, incomplete, partly conflicting evidence about a bounded
> domain, construct the most informative **typed, causal, dimensional model**
> that the evidence can support, and state exactly what is missing for a
> calibrated digital twin.

That decomposition yields five research fronts:

1. **Acquisition** — how to collect and grade evidence without drowning.
2. **Representation** — how to turn language into a typed ontology.
3. **Causation** — how to distinguish mechanism from correlation.
4. **Mathematization** — how to turn mechanisms into equations with units and
   identifiable parameters.
5. **Decision** — how to choose under uncertainty and learn from the choice.

---

## 2. Acquisition and evidence

| Approach | Core source | What it solves | Limit |
|---|---|---|---|
| Source criticism / provenance | W3C PROV-O, <https://www.w3.org/TR/prov-o/> | traceability of claims and transformations | provenance is not truth |
| Evidence grading | intelligence-analysis practice; Heuer, *Psychology of Intelligence Analysis* | separates measurement from opinion | grades are judgements |
| ACH | Heuer | discriminates competing hypotheses | evidence list can be incomplete |
| Delphi | Dalkey & Helmer; Linstone & Turoff | tacit expert distributions | group pressure |
| Grounded theory | Glaser & Strauss; Corbin & Strauss | categories from qualitative data | slow; no causal identification |
| Data quality | ISO 8000; DAMA-DMBOK | fitness of data for purpose | quality ≠ causality |
| FAIR data | Wilkinson et al., *Scientific Data* (2016), <https://doi.org/10.1038/sdata.2016.18> | reuse and provenance | not a modeling method |

Design consequence: **the source ledger is a first-class artifact**, not an
appendix. The engine's `provenance` fields are deliberately sparse but present
on every class, relation and equation.

---

## 3. Ontology and knowledge representation

| Approach | Core source | What it solves | Limit |
|---|---|---|---|
| Ontology Development 101 | Noy & McGuinness, 2001 | first domain ontology | taxonomy ≠ causation |
| METHONTOLOGY | Fernández-López, Gómez-Pérez & Juristo, 1997 | lifecycle and conceptualization | heavyweight |
| NeOn | Suárez-Figueroa et al., 2012 | reuse and ontology networks | imported assumptions |
| OntoClean | Guarino & Welty, 2002 | rigidity/identity errors | philosophical judgement |
| Competency questions | Grüninger & Fox, 1995; Uschold & Grüninger | fitness for purpose | relevance still needs a decision |
| OWL 2 | W3C, <https://www.w3.org/TR/owl2-overview/> | formal semantics | open-world; no missing-data alarm |
| SHACL | W3C, <https://www.w3.org/TR/shacl/> | closed-world validation | constraints only |
| SKOS | W3C, <https://www.w3.org/TR/skos-reference/> | vocabularies | not a domain ontology |
| BFO / DOLCE / UFO | Arp, Smith & Spear; Masolo et al.; Guizzardi | upper-level distinctions | metaphysical weight |
| Ologs / applied category theory | Spivak, 2012; Fong & Spivak, 2019 | functorial structure, data migration | does not choose the model |
| Mereology | Simons, *Parts* (1987) | part–whole vs subclass | social parts are conventional |

Design consequence: the engine uses a **small upper ontology** and a **typed
domain layer**, not a full OWL reasoner. It emits competency questions and
coverage metrics so an ontology cannot be "done" by assertion.

---

## 4. Systems, enterprise and process modeling

| Approach | Core source | What it solves | Limit |
|---|---|---|---|
| General systems theory | Bertalanffy, 1968 | boundary, open systems, feedback | too abstract alone |
| Cybernetics / variety | Ashby, 1956 | control, requisite variety | functionalist |
| VSM | Beer, 1972 | organizational viability | diagnostic, not predictive |
| SSM | Checkland, 1981 | multiple worldviews, messy problems | not numerical |
| System dynamics | Forrester, 1961; Sterman, 2000 | stocks, flows, delays, loops | aggregation/parameter uncertainty |
| Cynefin | Snowden & Boone, 2007 | method selection by domain type | sense-making, not measurement |
| DSM | Steward, 1981; Eppinger & Browning, 2012 | dependencies, sequencing | static |
| IDEF0/3 | NIST FIPS 183 | function/process decomposition | verbose, weak dynamics |
| DEMO | Dietz, 2006 | enterprise ontology, commitments | access/training |
| ArchiMate | The Open Group, <https://www.opengroup.org/archimate-forum> | enterprise architecture | not dynamics |
| SysML / MBSE | OMG SysML, <https://www.omg.org/spec/SysML/>; INCOSE | requirements–structure–behavior–parametrics | heavyweight |
| OPM | Dori, 2016 | objects and processes together | less quantitative |
| Value chain / BMC / JTBD | Porter; Osterwalder; Christensen | commercial context | descriptive |

Design consequence: the engine does **not** impose a single enterprise
methodology. It extracts the domain's own vocabulary and uses the upper types to
keep agents, assets, flows, stocks, goals and constraints separate.

---

## 5. Causation

| Approach | Core source | What it solves | Limit |
|---|---|---|---|
| Structural causal models / do-calculus | Pearl, *Causality* (2009) | intervention vs observation | DAG is an assumption |
| Causal discovery | Spirtes, Glymour & Scheines (2000); PC/GES/FCI | candidate structure from data | faithfulness/sufficiency |
| Potential outcomes | Rubin; Imbens & Rubin (2015) | estimand and identification | individual counterfactuals |
| Quasi-experiments | Angrist & Pischke (2009) | DiD, IV, RDD, synthetic control | design-specific assumptions |
| Bayesian networks | Pearl (1988); Koller & Friedman (2009) | probabilistic reasoning | CPT/DAG assumptions |
| Signed digraphs | Roberts (1976); Puccia & Levins (1985) | qualitative loop stability | magnitudes ignored |
| Fuzzy cognitive maps | Kosko (1986) | participatory causal maps | elicited weights |
| System archetypes | Senge (1990); Meadows (2008) | reusable feedback patterns | metaphor risk |

Design consequence: `causal.js` is **conservative**. It signs only what the
language supports, exposes unsigned edges, enumerates loops and ranks leverage.
It never claims a DAG is identified.

---

## 6. Mathematization

| Approach | Core source | What it solves | Limit |
|---|---|---|---|
| Conservation/balance | physics, accounting | backbone equations | boundary/period |
| Dimensional analysis | Buckingham (1914); Barenblatt (1996) | reduce variables, similarity | functional form unknown |
| Bond graphs | Paynter (1961); Karnopp et al. | multi-domain energy | domain expertise |
| Port-Hamiltonian | van der Schaft & Jeltsema (2014) | energy-based control | requires energy structure |
| Modelica | Modelica Association, <https://specification.modelica.org/> | acausal multi-domain models | toolchain/DAE |
| FMI | <https://fmi-standard.org/> | model exchange/co-simulation | initialization/index |
| ODE/PDE/SDE/DAE | standard applied math | dynamics | stiffness/uncertainty |
| Agent-based models | Epstein & Axtell (1996) | heterogeneity/emergence | calibration/validation |
| Queueing | Kendall; Gross & Harris | waiting/utilization | stationarity |
| Petri nets / DES | Petri (1962); Banks et al. | concurrency/resources | state explosion |
| Graph/network models | Newman (2010) | propagation/centrality | topology ≠ causality |
| Optimization | Boyd & Vandenberghe (2004) | decisions under constraints | wrong objective |
| Optimal control / MPC | Bertsekas; Rawlings et al. | decisions over time | model error |
| SINDy | Brunton, Proctor & Kutz (2016), <https://doi.org/10.1073/pnas.1517384113> | equation discovery | data quality |
| Symbolic regression | Schmidt & Lipson (2009); Cranmer (2023) | compact formulas | overfitting |
| Bayesian inference | Gelman et al. (2013) | calibration/uncertainty | priors/computation |
| Kalman/particle filters | Kalman (1960); Gordon et al. (1993) | state estimation | model mismatch |
| Digital twin standards | ISO 23247; DTDL; IEC 63278; W3C WoT | interoperability/lifecycle | interfaces ≠ truth |
| Discrete choice | McFadden (1974) | behavior/elasticity | stated vs revealed |
| Game theory | von Neumann & Morgenstern; Fudenberg & Tirole | strategic interaction | rationality/equilibria |
| Input–output | Leontief (1936) | economy-wide flows | linear coefficients |
| Financial modeling | accounting identities; DCF | value/risk | forecast uncertainty |

Design consequence: the equation layer starts from **invariants and
definitions**, then constitutive laws, then data-driven discovery. The
dimensionless-group generator is a small Buckingham-Pi implementation; it is a
scaffold, not a substitute for a domain model.

---

## 7. Digital twin standards and architecture

- **ISO 23247** — Digital twin framework for manufacturing; reference
  architecture, information model, synchronization. <https://www.iso.org/standard/78743.html>
- **DTDL** — Azure Digital Twins Definition Language; models, twins, relationships,
  telemetry, commands. <https://github.com/Azure/opendigitaltwins-dtdl>
- **IEC 63278** — Asset Administration Shell for Industrie 4.0.
- **W3C WoT** — Thing Description, binding templates, discovery.
  <https://www.w3.org/WoT/>
- **NGSI-LD** — context information model for digital twins.
- **FMI / Modelica** — model exchange and co-simulation.

A twin needs four separations:

1. **Asset** (physical/real) vs **twin** (digital model).
2. **Model** (structure/equations) vs **data** (telemetry/measurements).
3. **State** (current estimate) vs **parameters** (calibrated constants).
4. **Synchronization** (update policy) vs **validation** (out-of-sample test).

The Mathesis ladder encodes exactly these separations.

---

## 8. Decision and creativity

| Approach | Core source | What it solves | Limit |
|---|---|---|---|
| TRIZ | Altshuller (1984) | technical contradictions | analogical |
| Morphological analysis | Zwicky (1969) | systematic option space | combinatorial |
| SCAMPER | Eberle (1971) | structured ideation | quantity ≠ quality |
| Inversion / pre-mortem | Klein; Kahneman | failure modes | negative bias |
| Analogical transfer | Gentner (1983) | cross-domain solutions | false analogies |
| Assumption audit | Toulmin; critical thinking | hidden premises | endless |
| QFD | Akao (1990) | needs → characteristics | subjective |
| AHP / MCDA | Saaty (1980) | transparent trade-offs | rank reversal |
| Pareto | Pareto; multi-objective optimization | non-dominated choices | preferences still needed |
| Robust optimization | Ben-Tal & Nemirovski (2009) | deep uncertainty | uncertainty set |
| Info-gap | Ben-Haim (2006) | severe uncertainty | conservative |
| Theory of Constraints | Goldratt (1984) | throughput | moving bottleneck |
| OODA | Boyd | fast cycles | speed ≠ wisdom |
| Double Diamond | Design Council | framing/search | workshop theater |
| JTBD | Christensen et al. | customer demand | qualitative |

Design consequence: `reasoning.js` implements archetypes, contradiction
detection, morphological dimensions, SCAMPER prompts, inversions, assumption
audit and a transparent decision matrix. Each move must have an experiment and a
kill criterion.

---

## 9. Philosophy of science and metaphysics

| Concept | Source | Modeling consequence |
|---|---|---|
| Ontology | Aristotle; Quine; Bunge | decide what exists and its identity |
| Mereology | Simons | part–whole is not subclass |
| Causation | Hume; Mill; Pearl; Bhaskar | choose a defensible causal claim |
| Dispositions/affordances | Aristotle; Gibson | capabilities and failure modes |
| Process philosophy | Whitehead | events/flows vs things |
| Critical realism | Bhaskar | mechanisms behind observed events |
| Pragmatism | Peirce; Dewey | decision-relevant truth |
| Falsification | Popper | kill criteria |
| Research programmes | Lakatos | hard core vs protective belt |
| Paradigms | Kuhn | regime changes and anomalies |
| Hermeneutics | Gadamer | context and interpretation |
| Semiotics | Peirce; Saussure | sign/referent/use |
| Cybernetics | Ashby; Beer | feedback and variety |
| Autopoiesis | Maturana & Varela | system boundaries/viability |
| Category theory | Mac Lane; Spivak | structure-preserving translation |
| Sheaves | Goguen; Mac Lane & Moerdijk | local-to-global consistency |
| Dialectics | Hegel; Marx | contradiction as a design variable |

Design consequence: the engine does not pretend to settle metaphysics. It uses
these distinctions as **checks**: identity, part–whole, intervention, falsifier,
regime change, missing stakeholder, sign/referent confusion.

---

## 10. What the research implies for the product

1. **A single pipeline beats a method catalogue.** The user asked for a
   "captain folder", not a library. The catalogue is `COMPENDIUM.md`; the
   pipeline is `METHOD.md`.
2. **The bottleneck is evidence and identification, not formula generation.**
   LLMs are good at proposing candidate relations and equations; they are bad at
   knowing whether the data can identify them. The kernel is the differentiator.
3. **The digital-twin gate must be hard.** A dashboard with telemetry is not a
   twin. The ladder refuses to round up.
4. **The most valuable output is often the next measurement.** A level-4 model
   with a named discriminating experiment is more useful than a fake level-6
   twin.
5. **Systematic creativity is a search operator, not a mystique.** Inversion,
   removal, boundary change, waste exploitation and feedback redesign produce
   non-obvious moves; the decision matrix and kill criteria keep them honest.

---

## 11. Open research questions

- How to automate **source-quality grading** without a domain expert.
- How to learn **causal direction** from text plus sparse data without assuming
  a DAG.
- How to make **structural identifiability** usable before data collection.
- How to represent **institutional constraints** (law, culture, power) in the
  same algebra as physical flows.
- How to validate an **LLM-proposed equation** beyond dimensions and limiting
  cases.
- How to quantify the **value of information** of the next measurement in a
  browser-native, deterministic engine.
- How to handle **regime changes** and model versioning in a twin.
- How to make **participatory ontology** scale without turning into a committee.

These are roadmap items, not claims of the current version.
