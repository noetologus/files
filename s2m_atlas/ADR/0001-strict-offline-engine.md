# ADR 0001: strict offline engine and honest gates

## Decision
The v25 engine runs all structural stages locally (TIER-B) and treats missing
evidence as an object (`Gap`, `Ambiguity`, `LatentItem`) rather than an
exception or an invented value.

## Consequences
- No network or LLM is required for `s2m gates`.
- A missing unit stays `unit_known=False`; it is not replaced by `1`.
- A contradiction is retained as a `Conflict` with no `mean` operation.
- Golden-corpus and human-verification metrics remain explicitly `SKIP` until
  the 400-text corpus and a human reviewer are available.
