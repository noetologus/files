# Repository notes

## What this is

Static prototype of a universal mathematical-model stand for the Atlas.
No build step and no dependencies. Serve the directory:

```bash
python3 -m http.server 12000 --bind 0.0.0.0
```

## Architecture

- `assets/models.js` — the model registry. Each module has `params[]`, `compute(p)`
  and returns `{ indicators[], charts[], surface }`. Keep this contract stable.
- `assets/app.js` — views and state. `renderStand()` creates one `Scene3D` and
  `updateStand()` recomputes on slider input (debounced 40 ms).
- `assets/scene3d.js` — canvas-2D 3D surface. `setSurface({x,y,z,marker,...})`.
- `assets/charts.js` — SVG charts. `Charts.line(opts)`, `Charts.bar(opts)`.
- `assets/atlas.js` — 36 nodes + TF-IDF matcher. In production replace with
  embeddings + reranker + a human-reviewed gold set; the UI stays the same.
- `assets/firms.js` — dossiers, `standId()`, `pipeline()`, `email()`.

## Conventions

- Vanilla ES5-style JS, IIFEs, no modules/bundler.
- Model IDs: `merit`, `wind`, `heat`, `h2`, `pv`.
- Adding a model: add an object to `Models.list` with the same fields and a
  `compute` function; add its Atlas node link in `atlas.js`; add a firm if needed.
- Never `eval` user/model expressions; use `Expr.compile()` in `expr.js`.
- Keep the honesty notes in the UI: this is a demo, not the production Atlas.

## Verification

```bash
for f in assets/*.js; do node --check "$f"; done
```

Then open the app, switch through all five models, move a slider, open a dossier,
run the pipeline and preview an offer.
