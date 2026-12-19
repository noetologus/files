# SCHEMAS — contracts produced by Mathesis

All artifacts are JSON, deterministic, versioned and provenance-bearing. The
engine never executes source text. The schemas below are the stable contract;
new fields are additive.

---

## 1. `u3ve.lexicon/1.0`

```json
{
  "schema": "u3ve.lexicon/1.0",
  "text": "source text",
  "sentences": [{"id": "s1", "text": "..."}],
  "terms": {
    "plant": {
      "id": "plant", "label": "plant", "surface": "plant",
      "kind": "entity", "count": 4,
      "attributes": {"__rel_produces": 1, "critical": 1},
      "sentences": ["s1"], "synonyms": []
    }
  },
  "relations": [{
    "id": "r1", "verb": "produces", "subject": "plant", "object": "emission",
    "polarity": 1, "mechanism": "positive-influence",
    "qualities": [], "circumstances": [], "sentence": "s1",
    "evidence": "...", "confidence": 0.62
  }],
  "hyperedges": [{"id": "h0", "relation": "r1", "subject": "plant", "object": "emission"}],
  "matrix": {
    "nodes": ["emission", "plant"],
    "index": {"emission": 0, "plant": 1},
    "adjacency": {"plant": [{"to": "emission", "weight": 1, "verbs": ["produces"]}]},
    "coo": [{"subject": "plant", "object": "emission", "verbs": ["produces"], "weight": 1}],
    "nnz": 1
  },
  "counts": {"sentences": 1, "terms": 2, "relations": 1, "edges": 1},
  "diagnostics": []
}
```

Invariants:
- `hyperedges.length === relations.length`.
- `matrix.nnz === matrix.coo.length`.
- Every relation with a subject/object points to a term id.
- `confidence` is in `[0, 1]`.

---

## 2. `u3ve.ontology/1.0`

```json
{
  "schema": "u3ve.ontology/1.0",
  "upper": {"Entity": {"parent": null}, "Asset": {"parent": "Entity"}},
  "classes": {
    "plant": {
      "id": "plant", "label": "plant", "type": "Asset", "parent": "Entity",
      "layer": "domain", "unit": "MW", "aliases": [],
      "attributes": ["critical"], "evidence": ["s1"], "count": 4,
      "confidence": 0.7, "provenance": {"source": "lexicon", "term": "plant"}
    }
  },
  "relations": [{
    "id": "r1", "from": "plant", "to": "emission", "verb": "produces",
    "mechanism": "positive-influence", "polarity": 1,
    "evidence": "...", "confidence": 0.62
  }],
  "competencyQuestions": [{
    "id": "cq1", "question": "How does plant affect emission?",
    "kind": "influence", "entities": ["plant", "emission"],
    "answered": false, "source": "r1"
  }],
  "coverage": {"entities": 2, "typed": 2, "typed_ratio": 1.0, "cqs": 1},
  "orphans": [], "diagnostics": [], "ok": true
}
```

Invariants:
- Every relation endpoint exists in `classes`.
- `typed_ratio` is computed, not asserted.
- `unit` is a string or `""`; `""` means unknown, not dimensionless.

---

## 3. `u3ve.structuregraph/1.0`

```json
{
  "schema": "u3ve.structuregraph/1.0",
  "nodes": ["emission", "plant"],
  "edges": [{"from": "plant", "to": "emission", "verb": "produces", "weight": 1}],
  "adjacency": {"plant": [{"to": "emission", "weight": 1}]},
  "matrix": {"rows": 2, "cols": 2, "nnz": 1, "entries": [{"i": 1, "j": 0, "w": 1}]},
  "degree": {"plant": 1, "emission": 1},
  "pagerank": {"plant": 0.5, "emission": 0.5},
  "components": [["emission", "plant"]],
  "cycles": [],
  "counts": {"nodes": 2, "edges": 1, "components": 1, "density": 0.5}
}
```

Invariants:
- `matrix.nnz === edges.length`.
- `pagerank` values are finite and sum to approximately 1.
- `components` partition `nodes`.

---

## 4. `u3ve.causal/1.0`

```json
{
  "schema": "u3ve.causal/1.0",
  "edges": [{"from": "price", "to": "cost", "verb": "increases", "sign": 1,
             "mechanism": "positive-influence", "confidence": 0.62}],
  "loops": [{"id": "loop1", "nodes": ["demand", "price"], "sign": -1,
             "polarity": "balancing", "length": 2, "confidence": 0.62}],
  "byRole": {"stock": [], "flow": ["cost"], "constraint": [], "goal": []},
  "leverage": [{"id": "price", "role": "quantity", "score": 2, "reason": "network position"}],
  "counts": {"edges": 1, "loops": 1, "reinforcing": 0, "balancing": 1},
  "ok": true
}
```

Invariants:
- `sign ∈ {-1, 0, 1}`.
- Loop `polarity` is `reinforcing` for positive product, `balancing` for negative.
- Every loop node exists in the graph.

---

## 5. `u3ve.equations/1.0`

```json
{
  "schema": "u3ve.equations/1.0",
  "candidates": [{
    "id": "cand-r1", "relation": "r1", "source": "price", "target": "cost",
    "mechanism": "positive-influence", "confidence": 0.62,
    "assumptions": ["local linearity around the operating point"],
    "missing": ["nonlinear terms if the range is wide"],
    "equations": [{"id": "cand-r1-e1", "target": "cost",
      "lhs": "cost", "rhs": "offset_r1 + gain_r1*price", "kind": "assignment"}],
    "constraints": [], "symbols": []
  }],
  "bank": {"schema": "u3ve.bank/1.0", "symbols": {}, "equations": []},
  "dimensionlessGroups": [{"id": "pi1", "exponents": [-1, 1], "formula": "capacity^-1 * load^1"}],
  "counts": {"candidates": 1, "equations": 1, "constraints": 0, "groups": 1},
  "diagnostics": []
}
```

Invariants:
- Every candidate has a source relation.
- Every equation has a target and a provenance.
- A constraint is not counted as a structural equation if all its variables are
  known (the kernel filter).
- `bank` is a valid `u3ve.bank/1.0` if `SynthesisBank` is available.

---

## 6. `u3ve.mathgen/1.0`

```json
{
  "schema": "u3ve.mathgen/1.0",
  "ok": true,
  "text": "...",
  "phases": {
    "collect": {"lexicon": {}, "ontology": {}, "graph": {}},
    "model": {"causal": {}, "equations": {}, "kernel": {}, "reasoning": {}}
  },
  "ladder": {
    "level": 4, "label": "Candidate model", "score": 0.75,
    "gates": [{"level": 0, "id": "narrative", "ok": true, "detail": "..."}],
    "next": "Calibrated twin", "twinReady": false, "decisionReady": false,
    "dataBound": false, "determined": true
  },
  "plan": {"order": ["bind data"], "actions": [], "summary": "bind data"},
  "counts": {"terms": 15, "relations": 6, "classes": 15, "edges": 6, "equations": 5},
  "diagnostics": []
}
```

Invariants:
- `ladder.level` is the highest contiguous passing gate.
- `ok` is true only at level ≥ 4.
- `twinReady` is false unless structure is determined **and** data is bound.
- `plan.order` is non-empty.

---

## 7. Bank draft `u3ve.bank/1.0`

The draft is produced by `SynthesisBank.normalize`. Key rules:

- `symbols[id].role ∈ {independent, parameter, constant, output, unknown}`.
- `given === false` means "defaulted, not measured".
- `equations[].target` is the solved variable; implicit equations have `target: ""`.
- `constraints` are inequalities, not structural equations.
- `provenance` points to the Mathesis relation and sentence.

---

## 8. Handoff keys

| Key | Producer | Consumer |
|---|---|---|
| `u3ve.mathgen.pending` | Mathesis "Send bank to Synthesis" | `synthesis.html` init |
| `u3ve.synth.pending` | Synthesis / Mathesis "Open in main stand" | `index.html` catalog loader |

The handoff is versioned by the `schema` field; a consumer must reject an unknown
major version rather than guess.
