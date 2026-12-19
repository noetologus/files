# AUDIT_V15 — audit of the v15 archive against master 3b85860

Date: 2026-12-14. Object: `u3ve-model-stand-v15 (1).zip` (the shipped v15 archive) audited against master
`3b85860` (S6/S7 solver + identifiability work). Method: extraction with Python `zipfile`, all node gates,
browser run, and reading the code. Every figure below was reproduced; nothing is asserted from the archive's
own reports alone.

## 1. Verdict

The v15 archive carried a genuinely useful kernel work (Mathesis, the ladder, the synth kernel modules) and a
serious integrity bug: it replaced the real France fixture with a synthetic file whose numbers nobody measured.
We ported the kernel work and refused the synthetic fixture. The real fixture stays byte-identical to master.

## 2. What was ported

- `mathesis.html` + the Mathesis nav link in `index.html` (`<a href="mathesis.html">Mathesis</a>`, line 56).
- The mathematization ladder (`assets/mathesis/mathesis.js`, gates 0–6).
- The synth kernel modules: `assets/synth/{linalg,exact,optimize,ode,discover,units,conflicts,kernel,kernel-ui}.js`.
- captain/research docs (present in the tree and in `tools/package.py` `DOCS`).
- Tooling integration in `tools/standalone_lib.py`, `tools/package.py`; `tools/gates.sh` gained `kernel` and
  `mathesis` node gates (lines 56–57); `tools/mathesis-check.js` lists the module set it exercises.

## 3. What was refused

The v15 archive replaced `data/fixtures/fr-payload-subset.json` with a synthetic file:

| field | v15 archive value |
|---|---|
| nodes | 60, named `NBLK/DEEP`-style (`NBLK01…`, etc.), ids mostly empty |
| series | `s0…sN` |
| links | `[]` |
| meta.title | `"FR synthetic subset"` |

Rejected because the stand was then verifying itself against numbers nobody measured while every downstream gate
still passed. The real fixture is retained and is byte-identical to master: md5
`463eef14af4c15989f3080679b719fdb` (git show HEAD → md5; matches the working tree). It has 64 nodes, 63
links, 21 RTE/Open-Meteo/CBS series, and `meta.source = /root/projects/france/data/payload/payload.json`.

The anti-regression is enforced in `tools/atlas-synth-check.js` as a provenance guard that asserts: `meta.title`
does not contain "synthetic", `meta.source` names `france/data/payload`, `links >= 60`, real series ids, and
epoch timestamps.

## 4. Fixes made during the merge

| file | defect | fix |
|---|---|---|
| `assets/synth/diagnose.js` | used nonexistent `U.Base` | now `U.Bindings.baseOf` (with fallback); line 49 |
| `assets/synth/propagate.js` | treated ordered constraints as equalities → false conflicts | `bounds` / `bounds_checked` / `infeasible`, verdict `resolved-and-tested` / `resolved-but-infeasible`; lines 215–362 |
| `assets/atlas/atlas-synth.js` | `op="="` on ordinary equations misread as a bound | constraint-ness comes only from an order operator or `kind`, never from the mere presence of `op`; line 534 |
| `assets/mathesis/mathesis.js` | ladder closed twin on structure/data/units/conflicts alone | gates 5/6 now demand identifiability + solution evidence; lines 161–167 |

## 5. A defect predating v15

`assets/synth/synth.css` carried a corrupted rule committed in v14 (`dc97daa`): the `.synth-small` selector was
nested inside the `.synth-diagnosis` declaration block, so it applied nowhere outside that wrapper.
`tools/lint.js` only checked `assets/style.css`, and only for brace counts — so the corruption survived two
releases.

Fixed; `tools/lint.js` now parses every shipped CSS file and fails on a selector nested inside a rule body
(lines 53–74). Verified by re-breaking the file (FAIL with the line number) and restoring it (PASS).

## 6. i18n parity

v15 archive and master both ship 29 languages (`LANGS` = 29 entries in `assets/i18n.js`); no gap.

## 7. Gate status after the merge (as measured)

| gate | result |
|---|---|
| `node tools/lint.js` | PASSED |
| `node tools/kernel-check.js` | 28 checks |
| `node tools/synthesis-check.js` | 14 checks |
| `node tools/atlas-synth-check.js` | 27 checks |
| `node tools/mathesis-check.js` | 57 checks PASSED |
| `node tools/atlas-system-check.js` | 24 checks |
| `python3 tools/synthesis-e2e.py` | PASSED including the new panels |

The earlier mathesis failure ("measured directives close the twin gate") is resolved by the propagate/gate fixes
in §4: a `@param` directive now bounds a value, it does not manufacture an equality conflict.
