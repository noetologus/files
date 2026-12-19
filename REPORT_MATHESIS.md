# REPORT_MATHESIS — implementation report

## 1. What was delivered

A new layer on top of U3VE v24:

- **`captain/`** — the operating folder for agent sessions: contract, method,
  playbook, compendium, prompts, schemas, checklists, cases, research, templates.
- **`mathesis.html`** — a three-pane studio: intake, report, handoff.
- **`assets/mathesis/`** — eight deterministic modules:
  `lexicon.js`, `ontology.js`, `graph.js`, `causal.js`, `equations.js`,
  `reasoning.js`, `mathesis.js`, `ui.js`.
- **`tools/mathesis-check.js`** — 77 contract checks, including the TZ v21 invariants.
- **`tools/build-mathesis-standalone.py`** — offline artifact.
- **`TZ_MATHESIS.md`, `RESEARCH_MATHESIS.md`, `REPORT_MATHESIS.md`** — spec,
  research and report.

---

## 2. What the engine does

### Phase 1 — Collect

- Tokenizes EN/RU prose, separates nouns/verbs/adjectives/adverbs.
- Extracts subject–verb–object relations with sentence evidence.
- Builds a hypergraph and a sparse object matrix (adjacency + coordinate list).
- Types the domain into a small upper ontology, assigns units and evidence,
  generates competency questions and coverage metrics.
- Builds a sparse structure graph with PageRank, components and cycles.

### Phase 2 — Model

- Signs causal edges, finds feedback loops and leverage points.
- Generates equation candidates with assumptions, missing terms and confidence.
- Produces a `u3ve.bank/1.0` draft with `given:false` generated parameters.
- Runs the synthesis kernel: structure, units, conflicts, diagnosis, solve.
- Computes dimensionless groups via a small Buckingham-Pi/nullspace routine.
- Generates archetypes, contradictions, SCAMPER/inversion moves and a
  decision matrix.
- Reports the mathematization ladder and a next-action plan.

---

## 3. Key fixes and design decisions

- **Calibration honesty:** generated parameters are `given:false`; a default is
  not a measurement. Level 5 requires determined structure **and** data bound.
- **Constraint handling:** a constraint over known values is not a structural
  equation; `assets/synth/graph.js` now filters known-only rows. This fixed a
  false "overdetermined" verdict on Mathesis banks.
- **Unit handling:** gain units are parenthesized (`EUR/(EUR/MWh)`), emission
  uses a valid mass unit (`t`), and unitless targets are skipped rather than
  treated as dimensionless.
- **ASCII symbols:** Cyrillic labels are transliterated for the bank; labels
  remain human-readable in the report.
- **Handoff:** `u3ve.mathgen.pending` is imported by `synthesis.html`;
  `u3ve.synth.pending` is the main-stand ModelSpec channel.
- **Theme-aware UI:** hardcoded dark panels were removed so Paper/Arctic/Sand/
  Lilac remain readable.

---

## 4. Verification

### 4.1 Mathesis contract

```
node tools/mathesis-check.js
MATHESIS CHECK PASSED · 77 checks, 0 failed
```

Coverage includes lexicon, ontology, graph, causal loops, equation candidates,
bank normalization, ASCII symbols, dimensionless groups, ladder, plan, reasoning,
exports, empty input, determinism, no random/eval, calibration honesty, and the
TZ v21 invariants: leaf-only ranges, noun-only identifiers, self-reference
suppression, and explicit-only units.

### 4.2 Full gates

```
bash tools/gates.sh --fast
ALL GATES PASSED
```

Node gates: lint, smoke, sim, universal, modular, ingest, data, synthesis, nexus,
atlas-synth, latex, graph, kernel, mathesis.

Packaging: standalone freshness for index/synthesis/nexus/mathesis, manifest +
coverage, embed bundle freshness.

Browser gates are separate (`--fast` skips 7); the Mathesis page was smoke-tested
in Chromium: sample runs, tabs switch, report renders.

### 4.3 Artifacts

- `u3ve-mathesis-standalone.html` — offline studio.
- `u3ve-model-stand-v24.zip` / `.tar.gz` — full delivery.
- `assets-manifest.json` — every module with sha256 and reachability.

Final sizes and SHA-256 are recorded in the delivery message and
`DELIVERY_MATHESIS.md`.

---

## 5. Known limitations

1. **Lexicon is heuristic.** No full parser, anaphora, negation scope or
   multiword term induction. Evidence and diagnostics expose this.
2. **Equation templates are a scaffold.** They are candidate generators, not a
   domain law library. A domain expert must validate the form.
3. **No automatic data binding in the Mathesis UI.** The bank supports datasets, but the
   Mathesis UI does not yet import CSV/JSON series.
4. **No causal discovery from data.** Causal direction comes from language and
   is marked as a hypothesis.
5. **No RDF/OWL/SHACL export yet.** JSON is the runtime contract.
6. **No Modelica/FMI export yet.** The equation subset is not mapped.
7. **Browser E2E is not in `--fast`.** Manual Chromium smoke was performed.
8. **No claim of a universal digital twin.** The ladder reports the honest level.

---

## 6. What a user should do next

1. Read `captain/README.md` and `captain/CAPTAIN.md`.
2. Run `mathesis.html` on a real brief.
3. Fill `captain/TEMPLATES/source-ledger.csv` before trusting the ontology.
4. Use `captain/PLAYBOOK.md` at the blocked gate.
5. Send the bank to `synthesis.html`; if the kernel says underdetermined, design
   the measurement named in the plan.
6. Only call it a twin after out-of-sample validation.

---

## 7. Roadmap

- v15.1: `@entity/@relation/@goal/@constraint/@unit/@data` directives; CSV/JSON
  data adapter; value-of-information ranking.
- v15.2: RDF/OWL/SHACL export; causal discovery adapter; better NLP.
- v15.3: Modelica/FMI export; Bayesian calibration; robust decision module.
- v16: multi-agent deliberation; twin synchronization and versioning.

---

## 8. Conclusion

The product is not a "genius button". It is a **disciplined mathematization
machine**: it turns language into a typed, causal, dimensional candidate model,
then tells you exactly what is missing before the model deserves to be called a
digital twin. That honesty is the feature.
