# U3VE v30.2 — Workbench shipped, manifests truthful

v30.2 fixes the v30.1 packaging defect found in the live deploy audit.

## Fixed

- `workbench.html`, `assets/workbench.css` and all 14 Workbench modules are now
  generated into the archive's `dist/` and delivered.
- The archive's `dist/` is built from the staged archive, not copied from a
  tracked subset of the working tree.
- `deploy-manifest.json` is `u3ve.deploy/1.1`: it names its tree (`dist`) and
  hashes every file, including CSS.
- Root and `dist/` manifests are byte-identical.
- `?v=` tokens are recomputed on the sanitised dist tree, so `workbench.html`
  cannot ship a stale `assets/nexus/units.js?v=…`.

## New gate

`python3 tools/archive-check.py` opens the ZIP and verifies local links,
content hashes, manifest completeness, Workbench presence and manifest parity.
It runs in `tools/gates.sh` and in `tools/package.py --check`.

## Verify

```bash
python3 tools/archive-check.py
python3 tools/package.py --check
python3 tools/pre-release-check.py
```
