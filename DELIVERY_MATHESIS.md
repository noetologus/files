# DELIVERY_MATHESIS — what to open and what to verify

## Start here

1. `captain/README.md` — the 60-second session start and folder map.
2. `captain/CAPTAIN.md` — the operating contract and four laws.
3. `mathesis.html` — paste a domain text and run.
4. `TZ_MATHESIS.md` — the technical specification.
5. `REPORT_MATHESIS.md` — what was implemented and what is limited.

## URLs (local server)

- `http://127.0.0.1:12000/mathesis.html`
- `http://127.0.0.1:12000/u3ve-mathesis-standalone.html`
- `http://127.0.0.1:12000/synthesis.html`
- `http://127.0.0.1:12000/index.html`

## Verify

```bash
node tools/mathesis-check.js
bash tools/gates.sh --fast
python3 tools/package.py --check
```

Expected: `MATHESIS CHECK PASSED · 77 checks, 0 failed`; `ALL GATES PASSED`;
`PACKAGE CHECK PASSED`.

## Artifacts

| Artifact | Bytes | SHA-256 |
|---|---:|---|
| `u3ve-model-stand-v24.zip` | 20.06 MiB | see the delivery message |
| `u3ve-model-stand-v24.tar.gz` | 19.79 MiB | see the delivery message |
| `u3ve-solver-plus-v24.zip` | 24.84 MiB | see the delivery message |
| `u3ve-mathesis-standalone.html` | 1.35 MiB | see `assets-manifest.json` |

The manifest `assets-manifest.json` records every shipped JS module with its
sha256, the pages that load it and the standalone artifacts that embed it. The
zip and tar hashes are reported in the delivery message because a file cannot
contain the hash of the archive that contains it.

## Scope of the delivery

- The v24 stand, Synthesis Studio, Nexus and Atlas are unchanged in behavior.
- Mathesis adds a new page, a new engine layer, a new captain folder, a new gate
  and a new standalone artifact.
- The ladder is honest: a bank with defaulted parameters is a **candidate
  model**, not a calibrated twin. Use `@param` only for measured values.

## Known limitations

- Heuristic lexicon (no full parser).
- Candidate equations, not a domain law library.
- No automatic CSV/JSON import in the UI yet.
- No RDF/OWL/Modelica export yet.
- Browser E2E is separate from `--fast`; manual Chromium smoke was performed.
