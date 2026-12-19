# Engine licences — Solver Plus

The base stand ships no third-party numerical engine. The optional Solver Plus
layer ships HiGHS 1.16.1 under the MIT licence.

## HiGHS 1.16.1

- Project: HiGHS / highs-js
- Version: `highs@1.16.1`
- Licence: MIT
- Source: <https://github.com/ERGO-Code/highs-js>
- Upstream solver: <https://github.com/ERGO-Code/HiGHS>
- Copyright: Copyright (c) 2023 highs-js; Copyright (c) 2026 HiGHS
- Full licence text: `assets/engines/highs/LICENSE`
- Shipped files: `highs.wasm`, `highs.mjs`, `highs-adapter.mjs`
- Integrity pins: see `assets/engines/registry.json` and `ENGINE_SBOM.json`

The MIT text is reproduced in the engine directory and must remain with every
redistribution of the Solver Plus archive or the single-file
`u3ve-solver-plus-standalone.html`.

## No other engines in this build

NLopt, SUNDIALS, SymPy and Pyodide are not included. They are separate future
packages and need their own licence and SBOM entries before delivery.
