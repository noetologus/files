"""Import smoke test: every package module has a real importer (gate G-06)."""
from s2m_atlas.core import ambiguity, changeset, handoff, hashing, llm, ports
from s2m_atlas.core.mir import models as mir_models, schemas as mir_schemas
from s2m_atlas.adapters import fs, llm_generic, llm_replay, ocr_stub, store_memory, store_sqlite
from s2m_atlas.app import cli, report, store
from s2m_atlas.eval import acceptance, audit, fixtures, gates, generate, lab, metrics, mutate, wilson
from s2m_atlas.feedback import evi, gap2query, gaps, impact, stopping
from s2m_atlas.math import (buckingham, conflicts, constraints, dim, dm, identifiability, ladder,
                            num, optimize, over, planner, solver, wilson as math_wilson)
from s2m_atlas.s2m import (archetypes, context, degrade, latent, law_templates, s00_ingest, s01_lang,
                           s02_morph, s03_syntax, s04_coref, s05_frames, s06_scope, s07_quant,
                           s08_time, s09_reltype, s10_qualia, s11_explicit, s11_formalize,
                           s12_assemble, text)


def test_modules_import():
    assert mir_models and mir_schemas and archetypes and optimize and over
