# Project memory — U3VE / «ДаБазис»

- «ДаБазис» basket product: `basis.html` + `assets/basis/*` (core, OPE adapter, Atlas adapter, store, export, demo, UI). Contract/TZ: `TZ_BASIS_BASKET_V1.md`; analysis: `audits/07_BASIS_BASKET_ANALYSIS.md`.
- Gate: `node tools/basis-check.js` (115 static + runtime; EPRP 28 checks). Registered in `package.json`, `tools/gates.sh`.
- Aggregate layer: `assets/basis/basis-aggregate.js` (`u3ve.basis.aggregate/1.0`) reads the basket as one emergent object: left/right basis, Galois `F ⊣ G`, formal-concept clusters, Betti B0/B1/B2, transversal matroid, sheaf H0/H1, colimit. TZ: `TZ_BASIS_AGGREGATE_V1.md`.
- Atlas intake: `assets/atlas/atlas-portfolio.js` reads `atlas.portfolio/1.0` from `u3ve.atlas.portfolio`, highlights tree nodes, shows aggregate summary from `u3ve.atlas.aggregate`, opens external portfolio nodes via `U.Atlas.showExternal`; `basis.html?from=atlas` imports back. `atlas.html` has `?portfolio=1` drawer.
- Browser gate: `tools/basis-aggregate-e2e.py` (registered in `tools/gates.sh`) proves aggregate view → Atlas portfolio → external node.
- OPE-0.3 core is `ope_engine_v03.js` + `dual_basis_registry_v02.json`; processor `Atlas_ontologicheskiy_protsessor.html` supports `?node=<nodeId>` deep link.
- EPRP 1.0: `assets/basis/basis-positioning.js` (8 lenses, positions), `basis-discovery.js` (ensemble/local/right basis/readiness/frontier), `u3ve.eprp.handoff/1.0`; Atlas intake `validateEprp/acceptEprp`. TZ: `TZ_EPRP_V1.md`.
- Basket invariants: 8 independent score axes; score >=4 requires basis text; 4 neighbour states add/reject/defer/request-data; rejection needs reason; seal writes digest; exports `u3ve.basis/1.0`, `atlas.portfolio/1.0`, brief, solver handoff. `importPortfolio` is merge-only (skips existing nodeIds with `E-DUP-NODE`) and records `basket.atlasPortfolio` provenance.
- Release: `python3 tools/dabazis-release.py --version X` builds `dabazis-results-vX.zip` (full snapshot + dist + nested stand archives) and `dabazis-work-vX.zip` (deployable set). Latest `dabazis-v1.4.0` at commit `78aff44`; work 12.3 MiB, results 207.5 MiB.
- Assembly layer: `assets/basis/basis-assembly.js` (`u3ve.model.assembly/1.0`) joins coupled-group drafts, refuses symbol/param/unit/status collisions, emits `unitCheck`; `basis-twin.js` indexes evidence and assemblies. Stand Bundle deep link: `index.html?tab=bundle`.
- `tools/package.py` stages files from the git index: `git add` changed files before packaging. `dist/` is gitignored; rebuild with `python3 tools/deploy-site.py --dest dist --zip dist.zip --force`.
- Playwright bundled browser absent in this environment; use `U3VE_CHROMIUM=/usr/bin/chromium` for `tools/theme-consistency.py` and browser checks.
- `tools/theme-consistency.py` and `tools/interface-check.py` include `basis.html`; keep them in sync when adding pages.
