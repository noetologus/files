# U3VE v25 delivery

## Products

| product | single file | archive |
|---|---|---|
| Stand | `u3ve-standalone.html` | `u3ve-stand-v25.zip` |
| Solver | `u3ve-solver-standalone.html` | `u3ve-solver-v25.zip` |
| Solver Plus (HiGHS embedded) | `u3ve-solver-plus-standalone.html` | `u3ve-solver-plus-single-v25.zip` |
| Full base delivery | — | `u3ve-model-stand-v25.zip` / `.tar.gz` |
| Full plus delivery | — | `u3ve-solver-plus-v25.zip` / `.tar.gz` |

All pages are static and offline-first. No server, no eval and no network are
required at runtime.

## What changed in v25

### Stand
- Scenario comparison now covers outputs and indicators, not only parameters:
  A/B values, absolute delta, percent delta, changed-parameter count and a
  warning when A and B belong to different models.
- Audit package export (`u3ve.stand.audit/1.0`) carries the model identity,
  parameters, indicators, validation, scene specification and every saved
  experiment in one JSON file.

### Solver
- Every result carries `u3ve.solver.certificate/1.0`: finite values, equation
  residuals, constraint satisfaction, root uniqueness, objective/trajectory/fit
  checks and a deterministic FNV-1a digest.
- `SolverCore.verify(problem, result)` recomputes the evidence independently.
- `SolverCore.compare(a, b)` returns a value/objective delta table for two
  pinned runs.
- The UI exposes the certificate, Verify, Pin A / Pin B, comparison and a
  Markdown report export.
- Built-in engine provenance is `v25`; Solver Plus still uses the pinned HiGHS
  1.16.1 WASM and verifies both SHA-256 pins before instantiation.

## Verification

```bash
node tools/solver-check.js        # 37 checks
node tests/run.js                 # 110 checks
bash tools/gates.sh --fast        # all fast gates
python3 tools/package.py --check
```

`releases/SHA256SUMS` pins every delivered archive and standalone page.
