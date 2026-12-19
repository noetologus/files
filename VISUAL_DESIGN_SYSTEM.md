# Visual Design System

The interface is an instrument panel for a dark laboratory: a serif title, monospaced
metadata, a restrained cyan signal, and a large stage that is allowed to dominate.

## Tokens

The token layer lives in `assets/themes.css`; component CSS reads semantic variables,
never hard-coded theme colours.

```css
/* midnight base */
--bg:#071018; --bg2:#0b1a24;
--panel:rgba(9,18,26,.82); --panel2:rgba(12,24,34,.92);
--line:rgba(94,242,255,.14); --line2:rgba(94,242,255,.3);
--ink:#eef7fb; --muted:#9fb6c6; --dim:#7d94a4;
--cyan:#59e6ff; --amber:#ffb15c; --green:#3ddc97; --pink:#ff6b9d; --violet:#a78bfa;
--neon-core:#f4feff; --neon-color:var(--cyan); --neon-halo:rgba(89,230,255,.5);
```

Semantics: cyan = primary signal and active state; amber = warning, inferred range, reference
series; green = pass / feasible; pink = fail / end state; violet = tertiary accent.
Ten themes are available: `midnight`, `neon-cyan`, `neon-magenta`, `neon-emerald`,
`neon-solar`, `graphite` (dark) and `paper`, `arctic`, `sand`, `lilac` (light).
Light themes keep the plot viewport dark so canvas labels stay legible.

## Typography

| Role | Family | Size | Use |
|---|---|---|---|
| Display | Instrument Serif / Georgia | 34–52 px | model title, modal title |
| Section | mono, uppercase | 10.5–12 px, letter-spacing .12–.2em | eyebrows, card heads, axis labels |
| Body | Archivo / system-ui | 15 px / 1.6 | explanations, validation details |
| Label | mono, uppercase | 10–12 px | controls, chips, badges |
| Data | IBM Plex Mono / monospace | 10–13 px | numbers, ranges, table cells |

The three families are loaded from an optional Google Fonts stylesheet; the CSS declares
local fallbacks so the layout and hierarchy survive without it.

Serif is reserved for names. Do not set body copy in serif. Mono is for metadata, never for
long prose. Functional text never goes below 10 px; `tools/ui-theme-audit.py` enforces the
floor and measures WCAG contrast on every theme.

## Neon

Neon is a dark-theme layer only: a near-white core, a coloured tube layer and a wide halo.
Use `--neon-text-shadow` for h1/brand/active tabs, never for body copy. Light themes set
`--neon-text-shadow:none`; glow is not used as a substitute for contrast.

## Layout

* top bar: 70 px, brand, runtime status, family/model count, support/architecture/compose;
* shell: 300 px catalog rail, flexible workspace, 340 px parameter/indicator rail;
* workspace scrolls independently; the stage keeps a 16:9-ish aspect ratio;
* charts sit in a two-column grid under the stage;
* tabs sit below the charts; clicking a tab scrolls the tab panel into view;
* mobile (<1100 px): one column, catalog becomes a horizontal strip.

## Components

* **card / panel** — 1 px `--line`, 5–6 px radius, translucent panel fill;
* **pill** — mono uppercase, 8–9 px, colour-coded status;
* **button** — ghost by default; primary is cyan fill with dark text; actions are compact;
* **slider** — native range, cyan accent, value on the right, min/max below;
* **data table** — mono head, thin separators, right-aligned numbers;
* **tabs** — mono uppercase, cyan underline for active;
* **score ring** — 74 px circle, percentage in mono, green/amber/pink border by status;
* **check row** — dot + label + detail; pass green, warn amber, fail pink;
* **support table** — 7 columns, status pill, dense but readable;
* **dependency SVG** — three columns: inputs, expressions, outputs; cubic edges;
* **modal** — fixed overlay, 720–980 px panel, internal scroll;
* **toast** — short confirmation at the bottom, auto-dismiss.

## Data visualization

Charts use the signal palette in this order: cyan, amber, green, pink, violet. Grid lines are
`rgba(94,242,255,.06)`; axes labels are mono 8 px; a filled series uses a 0.12–0.18 alpha fill.
Contours use cyan strokes on a dark heatmap; the colour bar is thin and labelled with min/max.
No chart uses more than five series.

## 3D scene

* background: `--bg` with the global radial gradients;
* floor grid: `rgba(94,242,255,.06)`, 8 divisions;
* axis letters: mono, dim, at the projected ends;
* open surfaces: height colour map from the model, painter's algorithm, wireframe option;
* closed surfaces: z-buffer rasterizer, per-vertex gradient normals, lit shading
  `[8+92s, 64+126s, 88+118s]`, opacity 1.0;
* key light direction `(-0.4, 0.6, -0.7)`; shade is clamped to `[0.32, 1.0]`;
* camera: yaw/pitch/zoom, pitch sign chosen so positive z is up; auto-rotate is slow.

## Motion

Auto-rotation only. Tab panels scroll smoothly into view. No bouncing, no parallax, no
decorative loaders that hide computation. The scene re-renders on interaction, not on a timer
except for auto-rotation.

## Accessibility

Contrast is high on the dark background; native range inputs keep keyboard support; focus
states are visible. Known gap: there is no explicit `prefers-reduced-motion` switch for
auto-rotation yet. Add one before claiming WCAG conformance.

## Do / don't

* Do let the stage be large and quiet.
* Do keep labels mono and short.
* Don't use more than one accent colour in a single component.
* Don't use the serif for UI labels.
* Don't hide a warning behind a tooltip; the validation tab is the source of truth.

## v4 components

### Catalog tree

* node header: caret, accent dot, short title, count;
* family header: caret, glyph, label, count;
* model row: title, two-line formula, favorite star and `ƒ` action;
* sections `PINNED` and `RECENT` before the tree;
* search field and filter chips `all / sim / math / ★`;
* focus ring and `aria-expanded` / `aria-current` states.

### Simulation targets

* checkbox rows with name, current value and optional `surface` badge;
* `all / none / invert` mini buttons;
* amber warning box when the selected target is the surface axis;
* `Surface Y axis` select;
* `Baseline ghost` toggle;
* `SIM` badge on parameter rows, mirrored between `PARAMETERS` and `SIMULATION`.

### Baseline ghost

* amber dashed lines, low opacity;
* never replaces the main surface;
* built only when current parameters differ from defaults.

### Embed

* `?embed=1` hides the shell;
* `?embed=1&catalog=1` shows a 250 px catalog rail and keeps the grid intact;
* on narrow screens the rail becomes a compact top block.
