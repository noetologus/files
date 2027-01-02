# IRMI P0.1 — Migration Map

**Baseline:** U3VE v26 working tree, before IRMI changes.
**Mode:** additive core; no Atlas rewrite, no second knowledge graph.
**Branch:** `irmi/p0.1` is the intended branch name; this workspace delivered on the current v26 branch without rewriting history.

| Existing module | Actual functionality | Dependencies | Decision | Reason |
|---|---|---|---|---|
| `assets/problem/prb.js` | 16 PRB categories, 9-component deviation profile, DDD/distinctions, validation | none | KEEP | Correct reality vocabulary; IRMI reuses its categories and does not replace PRB. |
| `assets/problem/pocs.js` | Coordinate basis / problem profile | ontology, text | KEEP | Orthogonal presentation layer; IRMI does not force POCS into every build. |
| `assets/problem/ufkb.js` | 8 research levels, theory passports, patterns, operators | none | EXTEND (reference only) | Keep as knowledge catalogue; IRMI adds the 12-family Formal Basis and ModelSpec without deleting the existing catalogue. |
| `assets/problem/math-structures.js` | Math-structure matrix and structures | ufkb, pocs | KEEP | Unique constructions remain available to the problem workbench. |
| `assets/problem/pfsae.js` | PRB × UFKB alignment and canonical-node positioning | prb, ufkb, ontology | KEEP / EXTEND | Preserve its portfolio positioning; IRMI Linker is a different object (model ports), so no duplicate verdict matrix is added. |
| `assets/problem/alignment.js` | Problem-to-Atlas node alignment | ontology | KEEP | Atlas references remain the single source of canonical entities. |
| `assets/problem/ensemble.js` | Ranking / tensor view | portfolio | KEEP | Ranking is not replaced by IRMI. |
| `assets/problem/portfolio.js` | Typed portfolio graph | ontology | KEEP | IRMI consumes Problem refs; it does not create a second portfolio graph. |
| `assets/problem/gates.js` | Prototype readiness and traceability | portfolio, pfsae | KEEP / EXTEND | IRMI adds its own acceptance gate; old readiness semantics remain. |
| `assets/problem/ftp.js` + `ftp/` | Executable side B: atoms, patterns, vetoes, questions | Python stdlib / no DOM | KEEP | FTP v1.0 answers “what is missing”; IRMI answers “which model can be built”. They are complementary. |
| `assets/problem/ontology.js` | Instance/portfolio normalization and validation | basis, pocs, pfsae | FIX | Added preservation of the additive `instance.ftp` marking; no schema break. |
| `assets/problem/export.js` | Portfolio artifact and Markdown report | all problem modules | EXTEND | Added optional `artifact.ftp`; no existing key removed. |
| `assets/problem/ui.js` | Problem workspace presentation | problem modules | EXTEND | Added FTP registry/live marking; no existing view removed. |
| `assets/solver/solver-core.js` | Numerical solve/optimize/simulate/estimate | synth bank | KEEP | IRMI Runner does not reimplement it; the P0.1 reference runner is intentionally small and replaceable by a U3VE adapter. |
| `assets/domain/canonical-json.js`, `fnv1a.js` | Stable serialization/hash for handoffs | none | KEEP | Reused by IRMI BuildPlan/RunRecord hashing. |
| `assets/irmi/pes.js` | PES scaffold (not a replacement for Ensemble) | problem records | ADD | Provides deterministic minimum-basis/active-discovery aids without rewriting the existing Ensemble. |
| `assets/irmi/reality.js` | P0.2 typed Reality Basis | problem records, Atlas nodes, mathgen, PFSAE | ADD | 8+2 dimensions, provenance, validator, signature, DDD, audit; no second graph. |
| `assets/irmi/formal.js` | P0.2 evidence-based formal alignment | Reality Record + registry | ADD | 27 patterns/70 theories, six fit components, H1–H6, status ladder, questions and TZ fragment. |
| `data/irmi/formal-registry.json` | formal data registry | patterns/theories/features | ADD | Data-only adaptation of `dual_basis_registry_v02.json`; no engine code copied. |
| `tools/gates.sh` | Quality gate suite | all tools | EXTEND | Added `irmi` and `ftp` gates; no existing gate removed. |
| `tools/package.py` | Delivery archive | index + manifest | EXTEND | Ships `assets/irmi`, `data/irmi`, `out/irmi`, `irmi.html`, IRMI docs. |
| `assets/s2m_atlas` / Python engine | v25 engine, handoff, fixtures | Python | KEEP | Not rewritten; IRMI P0.1 is a browser-side typed core and is not claimed as a replacement. |

## Deliberate non-actions

- No second Atlas entity/relation store: IRMI Lens stores only `focus_refs` and evidence references.
- No pair-compatibility matrix: Linker computes each BuildPlan.
- No stored `integration_level`: the strategy is derived from edges.
- No automatic zero for missing parameters.
- No automatic causal claim from correlation.
- No new database, graph platform or LLM dependency.
- No removal of FTP, PFS AE, POCS, MathStructures or old solver paths.

## Compatibility

Existing pages and tests remain loadable. IRMI is additive: new files under `assets/irmi/`, new page `irmi.html`, new docs, new demo data. The only touched existing contracts are additive fields (`required_connections`, `instance.ftp`) and the new `IRMI` nav link.
