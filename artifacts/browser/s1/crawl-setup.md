# Browser crawl

| page | controls | OK | NOOP | ERROR | BLOCKED |
|---|---|---|---|---|---|
| mathesis.html | 32 | 31 | 0 | 1 | 0 |
| synthesis.html | 124 | 124 | 0 | 0 | 0 |
| solver.html | 41 | 39 | 2 | 0 | 0 |
| nexus.html | 68 | 68 | 0 | 0 | 0 |

## Findings

- **ERROR** `mathesis.html` · DEEP PARSE · SERVER (button) — error: Failed to load resource: the server responded with a status of 404 (File not found)
- **NOOP** `solver.html` · Sweep variable (select) — select has 1 option(s)
- **NOOP** `solver.html` · Output variable (select) — select has 1 option(s)
