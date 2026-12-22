"""Authored golden corpus: 18 strata x 25 documents (TZ111 §10).

Importing this package registers every stratum in ``model.STRATA``.
``tools/build-golden-corpus.py`` turns them into ``fixtures/golden_corpus.json``.
"""
from .model import STRATA, Item  # noqa: F401
from . import strata_a, strata_b, strata_c, strata_d, strata_e, strata_n  # noqa: F401  (registration side effect)

# Document order fixes the G-001..G-400 identifiers and the corpus hash.
STRATUM_ORDER = (
    "simple_quant", "technical_spec", "production", "finance",
    "logistics", "energy", "physics", "dynamics",
    "graph", "contradictory", "timeseries", "ambiguous",
    "no_numbers", "tables", "mixed_lang", "corrupted", "en_basic", "nl_basic",
)
