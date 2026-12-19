# DEPLOY — U3VE v24 static artifact

## Artifact

`dist/` is a complete static site. It contains `index.html`, `synthesis.html`,
all local JS/CSS/JSON assets, the standalone artifacts and `deploy-manifest.json`.
`dist.zip` is the same tree for hosts that accept an archive.

The v24 stand runs entirely in the browser, including the Solver Workbench
(`solver.html`). There is no backend, no dev-server proxy and no required
environment variable.

```text
dist/                 235 files, 21.68 MiB
dist.zip              6.23 MiB
dist/deploy-manifest.json

dist.zip sha256:
c136c9a80723403a01de5d20dedb641a239eae06f31306f6b70d5b58a93ee63d
```

Build and verify:

```bash
python3 tools/deploy-site.py --dest dist --zip dist.zip --force
python3 tools/deploy-site.py --check dist
python3 tools/deploy-fresh-check.py
```

`--check` fails on a broken relative reference, an absolute filesystem path,
`localhost`, `127.0.0.1`, a `work-1-*.prod-runtime.all-hands.dev` URL or a
`file://` URL. The build sanitizes those references before hashing the manifest.

## Local verification without a dev server

```bash
python3 -m http.server 8765 --directory dist
# open http://127.0.0.1:8765/synthesis.html
```

Or:

```bash
npx serve dist
```

Then use the page:

1. open `synthesis.html`;
2. select archetype **A60**;
3. select node **G45G_FR_solar**;
4. press **Synthesize archetype**.

Expected on screen:

```text
STATUS: ok · 13 series · 12 equations
Unit provenance · rte-fr-actual-generation-per-type · expected МВт · series МВт · unknown 0
Deriver identity · TOTAL=... · certified: identity · residual 0
ROWS: 13
```

The checked artifact produced exactly this result from `http://127.0.0.1:8765/synthesis.html`
(see `v22-dist-synthesis.png`).

## Hosting

### Netlify

- drag-and-drop `dist/`, or
- `netlify deploy --dir dist --prod` after `netlify login`.

No build command is required. Publish directory: `dist`.

### Vercel

```bash
vercel --prod dist
```

No framework preset is required; it is a static directory.

### GitHub Pages

Publish the contents of `dist/` to the `gh-pages` branch (or configure Pages to
serve that folder). All page asset references are relative, so a project page
under `/<repo>/` works as well.

### Own server / nginx

Copy `dist/` to the web root:

```bash
rsync -a --delete dist/ user@host:/var/www/u3ve/
```

Minimal nginx block:

```nginx
server {
    listen 80;
    server_name example.com;
    root /var/www/u3ve;
    index index.html;
    location / { try_files $uri $uri/ =404; }
}
```

## Environment variables

None are required for the v22 scenario. `dist/` has no runtime proxy dependency.

Optional, only for the separate live-ENTSO-E Atlas feed: configure
`U3VE_CONFIG.entsoeProxy` in the host-specific config if that feature is used.
It is not used by `synthesis.html` or by the A60 scenario, and the static build
does not require it.

## Post-deploy check

```bash
curl -fsS https://your-host/synthesis.html | grep -q 'v22-panel'
curl -fsS https://your-host/assets/synth/v22-data.js | head -c 80
```

Open `/synthesis.html` and repeat A60 → G45G_FR_solar → **Synthesize archetype**.
The result must show 13 rows, `МВт`, `unknown 0` and `certified: identity`.

Do not use the OpenHands `work-1-*.prod-runtime.all-hands.dev` URL as a deployment:
that URL is only the development workspace. The deployable artifact is `dist/`.

## One-file archive

For a single upload, use `dist.zip` (235 files, 6.23 MiB). Its contents are the
site at the archive root; extract it directly into a web root. It was built from
the verified `dist/` tree.

```text
sha256: c136c9a80723403a01de5d20dedb641a239eae06f31306f6b70d5b58a93ee63d
```

The archive was extracted to a clean directory and served with
`python3 -m http.server`; the A60 → G45G_FR_solar scenario returned 13 rows,
`МВт`, `unknown 0` and `certified: identity`.

## Full final product archive

`u3ve-model-stand-v24.zip` is the base product archive:

- 686 files, 20.06 MiB archive;
- full source (`assets/`, `tools/`, `tests/`, `data/`, docs) without the 4 MiB
  HiGHS payload; the engine client and registry remain, so the page still runs
  and offers the built-in solver;
- `dist/` already built and verified;
- `DEPLOY.md`, `REPORT.md`, `PLAN.md`, `DEMO.md`;
- no `.git`, no nested ZIP/TAR archives.

The optional Solver Plus layer is `u3ve-solver-plus-v24.zip`: 695 files, 24.84 MiB archive. It adds the pinned HiGHS WASM,
module and adapter, the engine licence/SBOM records, and the one-file
`u3ve-solver-plus-standalone.html` (5.9 MiB) with the same payload embedded.
Use it when LP/MIP/QP must work offline in the delivered tree or when the
recipient needs a single self-contained HTML file.

The deploy-only archive `dist.zip` remains available when only the static site
is needed. Its 6.23 MiB size is compressed static HTML/JS/JSON (21.68 MiB
uncompressed), not a truncated product.
