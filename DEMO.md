# DEMO V22 — архетип → синтез в synthesis.html

Основной пользовательский путь — не CLI, а панель **V22 · ARCHETYPE SYNTHESIS** на
` synthesis.html`:

1. открыть `synthesis.html`;
2. выбрать архетип **A60**;
3. выбрать узел **G45G_FR_solar**;
4. нажать **Synthesize archetype**.

На экране появляются:

- `ok · 13 series · 12 equations`;
- **Unit provenance**: `rte-fr-actual-generation-per-type`, expected `МВт`, series `МВт`, unknown `0`;
- **Deriver identity**: `TOTAL = Σ parts`, `certified: identity`, `residual 0`;
- таблица из 13 CV-рядов.

Ссылка на страницу:

https://work-1-jigychibdufpdifw.prod-runtime.all-hands.dev/synthesis.html

Скриншот результата:

https://work-1-jigychibdufpdifw.prod-runtime.all-hands.dev/v22-synthesis.png

## Browser E2E

`tools/synthesis-e2e.py` делает те же действия через Chromium и проверяет DOM:

```text
STATUS: ok · 13 series · 12 equations
REPORT: Unit provenance · rte-fr-actual-generation-per-type · expected МВт · series МВт · unknown 0
Deriver identity · TOTAL=... · certified: identity · residual 0
ROWS: 13
SYNTHESIS E2E PASSED
```

## CLI (только smoke, не доказательство готовности)

```bash
./demo_v22.sh /tmp/demo_v22.json
```

```text
V22 SYNTHESIS OK · A60 · G45G_FR_solar · 13 series · 12 equations · identity=1 · units=МВт · wrote /tmp/demo_v22.json
```

CLI вызывает тот же `assets/synth/v22-archetype-synth.js`, который использует страница.
