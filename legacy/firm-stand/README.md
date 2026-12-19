# ATLAS — Universal Model Stand (working prototype)

A dependency-free web prototype of the idea described in
`насколько реальна и оправдана идея создания универсального стенда математических моделей присущих конкретной фирме.docx`.

It demonstrates one specific claim: **a single runtime can turn any Atlas model
node into an interactive, firm-specific demonstration** — parameters, indicators,
charts and a 3D parameter landscape — without writing a separate app per node.

## Run

```bash
python3 -m http.server 12000 --bind 0.0.0.0
```

Open `http://localhost:12000/` (or the work-host URL mapped to port 12000).

No build step, no npm install, no runtime dependencies. Fonts are loaded from
Google Fonts; everything else is local.

## What works

- **Overview** — concept, Atlas figures, five-stage pipeline, five firm cards.
- **Dossier** — real Dutch energy firms, public-profile text, pain hypotheses,
  TF-IDF matching against 36 Atlas nodes, model portfolio, unique stand ID.
- **Stand** — five models from different mathematical families on one runtime:
  - merit-order electricity price (optimisation landscape)
  - offshore wind power curve & AEP (parametric surface)
  - district-heating degree-day model (time series / load duration)
  - electrolyser output & LCOH (cost surface)
  - PV output & yield (response surface)
  - live sliders, computed indicators, two SVG charts, interactive 3D surface,
    model spec JSON.
- **Pipeline** — six animated stages with a run log and produced artefacts.
- **Architecture** — layer diagram, module contract, honest feasibility table,
    what the demo proves and does not prove.
- **Offer** — personalised email preview with a unique reference and a
  compliance note. Nothing is sent.

## Files

```
index.html            shell, nav, modal, error overlay
assets/style.css      design system (dark holographic instrument)
assets/expr.js        safe expression parser (no eval)
assets/atlas.js       36 Atlas nodes + TF-IDF matcher + model aggregation
assets/models.js      five model modules, params + compute + sources
assets/firms.js       firm dossiers, stand identity, pipeline, offer template
assets/charts.js      dependency-free SVG line/bar charts
assets/scene3d.js     canvas-2D 3D surface renderer (U3VE-mini)
assets/app.js         views, state, routing, live stand updates
ANALYSIS.md           feasibility audit and implementation blueprint (Russian)
```

## Design of the contract

Every model exposes:

```
params[]  ->  { indicators[], charts[], surface }
```

The renderer only knows this contract. It builds sliders from `params`, indicator
cards from `indicators`, SVG charts from `charts`, and the 3D scene from
`surface`. That is why merit order, wind, heat, hydrogen and PV all run on the
same page.

## Honesty boundaries

This is a **demonstration prototype**, not the production Atlas:

- firm research and ENTSO-E ingestion are simulated;
- matching is TF-IDF, not embeddings;
- no email is sent;
- no multi-tenant isolation or deployment;
- no automatic AI model synthesis;
- model parameters are illustrative and source-cited, not client data.

The firms are real and their public domain language is used for matching. The
models are standard energy-system models. Nothing here claims a pre-existing
client product.
