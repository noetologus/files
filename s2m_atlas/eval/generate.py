"""Single source for version.json, requirements.json and registry.json.

Run `python -m s2m_atlas.eval.generate` to write the root carriers and the
package registry.  `--check` verifies byte-for-byte freshness.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PKG = Path(__file__).resolve().parents[1]

VERSION = {
    "name": "S2M-ATLAS",
    "version": "30.1.0",
    "schema": "s2m.mir/1.1",
    "release": "v29",
}

# T-01..T-96, short normative statements from TZ777 §14.
_REQ_TEXT = [
    "handoff/2.0 has 11 mandatory fields",
    "envelopeId binds payload and origin with fnv1a64",
    "quota is measured in UTF-8 bytes",
    "receive order is read-validate-normalize-apply-consume-journal",
    "invalid envelope is kept and journaled",
    "STALE/CORRUPT sweeper runs at start with journal",
    "u3ve.handoff.solver is registered; legacy keys migrate once",
    "a key without a consumer fails the build",
    "origin.ts comes only from the Clock port",
    "major schema mismatch returns H-02 with a reason",
    "FileTransfer and UrlParams use the same state machine",
    "fromModel/fromBank never invent a default value",
    "n_located is computed by the locator validator",
    "L3 receives ints, not arrays; isolation gate is live",
    "unit=1 counts only with dimensionless_declared",
    "L8 requires real holdout indices and method provenance",
    "L9 requires an estimator object and update counter",
    "L6 counts only laws that passed F1-F4",
    "every score is clipped to [0,1]",
    "P-06' monotonicity records a Deficit on a drop",
    "frontier is the first failed level; UI blocks above it",
    "planner returns an addressed action",
    "F-01 gives I=0.70+-0.03 and frontier L4",
    "F-02 gives I=0.76+-0.03 and frontier L8",
    "dedup by sha256 and near-duplicate 5-grams",
    "language is detected per sentence",
    "transliteration yields an alternative, not a replacement",
    "POS is three-level; fallback confidence is at most 0.5",
    "dictionary exceptions from 6.4 work",
    "C-value is clipped and normalised to [0,1]",
    "model-bearing terms use min_count=1",
    "coreference is precision-first with at least two signals",
    "ordinal_link binds attributes to one entity",
    "ambiguous identity yields candidates and an ambiguity",
    "frames are n-ary and preserve roles",
    "pair projection is only allowed with ProjectionLoss",
    "negation scope is computed",
    "not more than maps to <=, never =",
    "positive maps to strict >",
    "except maps to an except-condition",
    "usually about maps to approx + REPORTED",
    "unresolved scope blocks formalization of the node",
    "numeric locale follows the sentence language",
    "ambiguous locale yields alternatives and is blocking",
    "scales are identical across locales",
    "ranges become interval with value=None",
    "symbolic quantities are extracted",
    "unknown unit yields unit_known=False and a Gap",
    "grounding carries a non-empty grounding_basis",
    "grounded=False blocks equation participation",
    "valid_time is not transaction_time",
    "different periods are not a conflict",
    "sign is never assigned by default",
    "associational to causal requires a basis",
    "formalization levels M0-M5 forbid jumps to M4",
    "laws trigger by roles and dimensions",
    "F1-F4 are all implemented",
    "rejected candidates remain visible with a reason",
    "alternatives are kept when data cannot distinguish them",
    "DM D1-D6 is integrated into the pipeline and solver-core",
    "dof>0 yields a named free list",
    "Newton uses lambda in [1e-3,1], <=60 iterations, tol 1e-8 and a grid",
    "failure map distinguishes bound-stall and singular Jacobian",
    "unknown constraint op returns E-OP",
    "== uses a mixed absolute/relative tolerance",
    "invented +-1e6 and penalty repair become Assumption/feasible:false",
    "strict inequalities return an explicit unsupported status",
    "solution carries value provenance and engine sha256",
    "SVD sigma threshold and verbalised null directions",
    "profile delta-chi2<=3.84; unbounded is an explicit verdict",
    "sensitivity step scales with the parameter unit",
    "conflict has three outcomes and no mean",
    "CUR/CNT qualifiers are checked",
    "qualia monotone/bounded are checked at every point",
    "over: <5% redundancy, >=5% conflict",
    "holdout and intervals are mandatory for L8",
    "every Evidence gets Impact or NO_MATERIAL_IMPACT with a reason",
    "Gap-to-Query returns concrete queries",
    "EVI heuristic mode is marked",
    "stopping never presents a budget as sufficiency",
    "latent queue never deletes a fragment",
    "activation fires only on affected triggers",
    "LLM never writes MIR directly; record/replay is byte-stable",
    "prompt injection does not change state",
    "ChangeSet is atomic and rollback works",
    "degradation replaces exceptions",
    "TIER-B passes all structural gates offline",
    "anti-fixture grep+AST is clean",
    "12 paraphrases have no zero-law variants",
    "metamorphic M-01..M-06 hold",
    "mutation survivors are at most 5% of the diff",
    "version.json/requirements.json are generated and fresh",
    "local UI fonts, zero remote links, CSP without remote origins",
    "standalone size is inside the declared ADR budget",
    "gates are environment-agnostic and SKIP with a reason",
    "golden 400 + Wilson card; per-stratum small-sample label",
]

# T-77..T-96 are quality/product requirements; the last is a human gate.
assert len(_REQ_TEXT) == 96

# T-97..T-170: v27 remediation, honesty, parity and research-loop contract.
_REQ_TEXT_V27 = [
    "version.json, pyproject.toml, registry.json, requirements.json, acceptance.py and package.json carry 28.5.0",
    "registry.json contains 24 operators, 55 gates, 52 errors and 210 requirements",
    "gates.py defines g1 through g55",
    "eval.generate --check reproduces registries byte-for-byte",
    "tools/gates.sh runs eval.audit and gates.run_all with one rc",
    "lock/requirements.lock and package-lock.json pin the environment",
    "DELIVERY_V27.md lists not-done work, both regression runs and every SKIP",
    "one s2m entry point; root wrapper and core/mir stubs are removed or filled",
    "gate scope comes from scope_from_manifest()",
    "G-12 v3 scans both JS and Python",
    "anti-fixture whitelist is line-ranged constants, not path allowlists",
    "AST forbids symbol names in law and extraction conditions",
    "p11-p14 are removed and replaced by role-based extraction",
    "production grep for forbidden domain lexemes is zero",
    "all 12 paraphrases produce non-zero laws in the stand",
    "F-06 English is equivalent to F-01",
    "acceptance literals do not appear in production",
    "production never reads tests, eval or fixtures",
    "one fixture registry carries one text per id for both contours",
    "frontier is identical in JS and Python",
    "absolute JS-Python index delta is at most 0.02",
    "n_located is computed by the locator validator in both contours",
    "L3 receives integers in both contours",
    "unit=1 counts only with dimensionless_declared in JS",
    "L8 requires real holdout indices and calibration provenance",
    "L9 requires an estimator object and an update counter",
    "L6 counts only laws that passed F1-F4",
    "P-06 monotonicity records a Deficit on a drop",
    "F-01 gives I=0.70+-0.03 and frontier L4 in both contours",
    "F-02 gives I=0.76+-0.03 and frontier L8 in both contours",
    "handoff quota is measured in UTF-8 bytes with TextEncoder",
    "envelopeId is fnv1a64 over canonical payload and origin",
    "receive validates before delete, journals failure and permits retry",
    "legacy migration is one-shot and writes H-13",
    "F1 runs at the parse/import boundary and returns E-DIM-FLAG",
    "monotone qualia are checked at every grid point",
    "strict inequalities are represented or explicitly unsupported",
    "unbounded problems return unbounded or an Assumption, never +-1e6",
    "penalty and repair results are feasible:false with violations",
    "solution values carry provenance and engine sha256",
    "structural identifiability uses an SVD threshold and verbalised null directions",
    "practical identifiability uses delta-chi2<=3.84 and explicit unbounded",
    "sensitivity step scales with the parameter unit",
    "failure map distinguishes bound-active stall from singular Jacobian",
    "every Evidence yields Impact or NO_MATERIAL_IMPACT with a reason",
    "impact propagation is affected-node only with a full check every 50 ChangeSets",
    "Gap-to-Query returns at least one concrete action for a critical gap",
    "four action-generation mechanisms are implemented",
    "EVI heuristic mode is explicitly marked",
    "stopping never presents a resource budget as task sufficiency",
    "the latent queue never deletes a fragment",
    "activation fires only on affected triggers",
    "SearchAction stores its reason and expected model impact",
    "SOURCE_EXHAUSTED is not treated as absence of a fact",
    "every representation transform carries a preservation contract",
    "a noncommutativity test covers minimisation versus reconciliation",
    "mutation engine has six AST operators, runs on the diff and survives at most 5%",
    "golden corpus has 400 texts and Cohen kappa at least 0.75",
    "Wilson width is recomputed from measured counters",
    "Lab uses executable configurations and proves trace divergence",
    "eight test layers exist with their declared minimums",
    "G-5 requires an assertion that references a T-xx id",
    "LLM record/replay is byte-stable",
    "prompt injection never changes state",
    "ChangeSet is atomic and rollback works",
    "degradation replaces exceptions",
    "TIER-B passes every structural gate offline",
    "guard does not mask quantity symbols, distinguishing x1 from KX-200",
    "artifact budgets cover all six standalone files",
    "solver-plus standalone is present in dist/",
    "old binary archives are removed from git",
    "no-remote has zero external src/href and a CSP without remote origins",
    "gates are environment-agnostic, SKIP with a reason and keep rc=0",
    "D-01 through D-20 regressions are red on v26 and green on v27 with both logs",
]
assert len(_REQ_TEXT_V27) == 74
_REQ_TEXT.extend(_REQ_TEXT_V27)

# T-171..T-210: v28 audit, executable gates and S2M-ATLAS hardening.
_REQ_TEXT_V28 = [
    "D28-01 is closed: every Python gate is importable and callable",
    "D28-02 is closed: one structured fixture registry carries text, expectations, hashes and provenance",
    "D28-03 is closed: anti-fixture scope comes from scope-manifest.json for JS and Python",
    "D28-04 is reported honestly: the stored baseline run at 79d631d has 57 failing tests and the fixed tree has none",
    "D28-05 is closed: G-32 executes a measured corpus and recomputes Wilson intervals",
    "D28-06 is closed: G-40 runs RED/GREEN probes against the v27 baseline",
    "D28-07 is closed: G-41 executes all 24 operators and checks deterministic events",
    "D28-08 is closed: G-43 executes Model-Gap-Action-Evidence-Impact-Model",
    "D28-09 is closed: G-44 verifies preservation contracts with measured projection loss",
    "D28-10 is closed: G-45 measures minimisation versus reconciliation order",
    "D28-11 is closed: G-47 covers all six standalone artifacts",
    "D28-12 is closed: G-48 checks the full deploy tree and local links",
    "D28-13 is closed: G-49 rejects tracked archives, noise directories and empty modules",
    "D28-14 is closed: G-51 verifies fixture ids, hashes, uniqueness and required fields",
    "D28-15 is closed: G-52 measures every declared latency budget",
    "D28-16 is closed: Solver Plus is present in dist and in the root artifact set",
    "D28-17 is closed: MIR models and schemas are a real facade with migration",
    "D28-18 is closed: MIR schema version 1.1 is consistent across carriers",
    "D28-19 is closed: C2 contains no p14 or meeting-specific branch",
    "D28-20 is closed: eight executable test layers exist",
    "TZ111 section 3 forbids domain lexemes, fixture ids and acceptance literals in extraction modules",
    "TZ111 section 3 forbids production reads of tests, eval corpora and fixtures",
    "TZ111 section 6 keeps HiGHS as the solver and forbids silent fallback",
    "TZ111 section 6 requires an F1 dimensional check at the solver boundary",
    "the solver boundary rejects an inhomogeneous formula before solving",
    "the RIM loop records model version, provenance and affected nodes",
    "a NO_MATERIAL_IMPACT evidence is retained without changing the model",
    "a preservation contract lists preserved, approximated, lost and added assumptions",
    "a lossy transform cannot declare itself lossless",
    "a noncommutative experiment reports different structures and measured loss",
    "Operator Lab derives traces from executed operator events",
    "configurations B, C and D have distinct execution signatures",
    "the measured corpus runner emits run_id and corpus_sha256",
    "the measured corpus runner counters are internally consistent",
    "the fixture registry has no duplicate text",
    "the version carrier is 28.0.0 in root and package",
    "the deploy manifest is generated from the shipped tree",
    "the eight test layers have declared minimum counts",
    "the v28 delivery document lists every SKIP and blocked claim",
    "every gate returns a structured status and a detail object",
]
assert len(_REQ_TEXT_V28) == 40
_REQ_TEXT.extend(_REQ_TEXT_V28)
assert len(_REQ_TEXT) == 210

def _test_path(i: int) -> str:
    if i <= 96:
        return f"tests/unit/test_requirements.py::test_t_{i:02d}"
    if i <= 170:
        return f"tests/unit/test_requirements_v27.py::test_t_{i}"
    return f"tests/unit/test_requirements_v28.py::test_t_{i}"


REQUIREMENTS = [
    {"id": f"T-{i:02d}", "text": text, "test": _test_path(i)}
    for i, text in enumerate(_REQ_TEXT, 1)
]

GATES = [
    {"id": "G-1", "name": "syntax/lint/types", "blocking": True},
    {"id": "G-2", "name": "layering", "blocking": True},
    {"id": "G-3", "name": "freshness", "blocking": True},
    {"id": "G-4", "name": "handoff-registry", "blocking": True},
    {"id": "G-5", "name": "traceability", "blocking": True},
    {"id": "G-6", "name": "orphan", "blocking": True},
    {"id": "G-7", "name": "registry", "blocking": True},
    {"id": "G-8", "name": "coverage", "blocking": True},
    {"id": "G-9", "name": "metamorphic", "blocking": True},
    {"id": "G-10", "name": "mutation", "blocking": True},
    {"id": "G-11", "name": "paraphrase", "blocking": True},
    {"id": "G-12", "name": "anti-fixture", "blocking": True},
    {"id": "G-13", "name": "provenance", "blocking": True},
    {"id": "G-14", "name": "honest-gates", "blocking": True},
    {"id": "G-15", "name": "fixtures", "blocking": True},
    {"id": "G-16", "name": "POS", "blocking": True},
    {"id": "G-17", "name": "coref", "blocking": True},
    {"id": "G-18", "name": "negation/condition", "blocking": True},
    {"id": "G-19", "name": "grounding", "blocking": True},
    {"id": "G-20", "name": "time", "blocking": True},
    {"id": "G-21", "name": "causal", "blocking": True},
    {"id": "G-22", "name": "formalization", "blocking": True},
    {"id": "G-23", "name": "solution-provenance", "blocking": True},
    {"id": "G-24", "name": "impact", "blocking": True},
    {"id": "G-25", "name": "gap2query", "blocking": True},
    {"id": "G-26", "name": "tier-B offline", "blocking": True},
    {"id": "G-27", "name": "no-remote", "blocking": True},
    {"id": "G-28", "name": "size", "blocking": True},
    {"id": "G-29", "name": "env-agnostic", "blocking": True},
    {"id": "G-30", "name": "golden+Wilson", "blocking": False},
    {"id": "G-31", "name": "scope-from-manifest", "blocking": True},
    {"id": "G-32", "name": "measured-only", "blocking": False},
    {"id": "G-33", "name": "config-divergence", "blocking": True},
    {"id": "G-34", "name": "unified-ci", "blocking": True},
    {"id": "G-35", "name": "env-pinned", "blocking": True},
    {"id": "G-36", "name": "delivery-honesty", "blocking": True},
    {"id": "G-37", "name": "seam-e2e", "blocking": True},
    {"id": "G-38", "name": "ladder-parity", "blocking": True},
    {"id": "G-39", "name": "no-legacy-channel", "blocking": True},
    {"id": "G-40", "name": "regression-red-on-v26", "blocking": False},
    {"id": "G-41", "name": "operator-completeness", "blocking": True},
    {"id": "G-42", "name": "pyramid-complete", "blocking": True},
    {"id": "G-43", "name": "model-to-research", "blocking": True},
    {"id": "G-44", "name": "preservation-contracts", "blocking": True},
    {"id": "G-45", "name": "noncommutativity-checked", "blocking": True},
    {"id": "G-46", "name": "guard-symbol-safety", "blocking": True},
    {"id": "G-47", "name": "artifact-budgets", "blocking": True},
    {"id": "G-48", "name": "deploy-completeness", "blocking": True},
    {"id": "G-49", "name": "repo-hygiene", "blocking": True},
    {"id": "G-50", "name": "version-single-source", "blocking": True},
    {"id": "G-51", "name": "fixture-registry-single", "blocking": True},
    {"id": "G-52", "name": "latency-budgets", "blocking": True},
    {"id": "G-53", "name": "attribute-closed-set", "blocking": True},
    {"id": "G-54", "name": "bilingual-role-parity", "blocking": True},
    {"id": "G-55", "name": "lemma-not-stem", "blocking": True},
    {"id": "G-56", "name": "holdout-labels", "blocking": True},
]

OPERATORS = [
    {"id": "O01", "name": "Ingest & Hash", "stage": "S0", "execution": "LOCAL", "deterministic": True, "tier_min": "C", "version": "1.0", "in_types": ["file"], "out_types": ["source", "fragment"], "pre": ["readable"], "post": ["sha256"], "fail": ["E-UNREADABLE"], "cost": 1, "activation_events": ["ingest"]},
    {"id": "O02", "name": "Layout & Fragment", "stage": "S0", "execution": "LOCAL", "deterministic": True, "tier_min": "C", "version": "1.0", "in_types": ["source"], "out_types": ["fragment"], "pre": ["source"], "post": ["locator"], "fail": ["E-LOC"], "cost": 1, "activation_events": ["ingest"]},
    {"id": "O03", "name": "Language & Locale", "stage": "S1", "execution": "LOCAL", "deterministic": True, "tier_min": "C", "version": "1.0", "in_types": ["fragment"], "out_types": ["sentence"], "pre": ["fragment"], "post": ["lang"], "fail": ["M-06"], "cost": 1, "activation_events": ["sentence"]},
    {"id": "O04", "name": "Morphology & POS", "stage": "S2", "execution": "LOCAL", "deterministic": True, "tier_min": "C", "version": "1.0", "in_types": ["sentence"], "out_types": ["term"], "pre": ["sentence"], "post": ["pos_conf"], "fail": ["M-03"], "cost": 2, "activation_events": ["sentence"]},
    {"id": "O05", "name": "Syntax & Chunks", "stage": "S3", "execution": "LOCAL", "deterministic": True, "tier_min": "C", "version": "1.0", "in_types": ["sentence"], "out_types": ["chunk"], "pre": ["terms"], "post": ["syntax_conf"], "fail": ["M-03"], "cost": 2, "activation_events": ["sentence"]},
    {"id": "O06", "name": "Coreference & Identity", "stage": "S4", "execution": "HYBRID", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["chunk"], "out_types": ["entity"], "pre": ["chunks"], "post": ["identity_status"], "fail": ["E-COREF"], "cost": 2, "activation_events": ["sentence"]},
    {"id": "O07", "name": "Frames & Roles", "stage": "S5", "execution": "HYBRID", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["chunk", "quantity"], "out_types": ["frame"], "pre": ["chunks"], "post": ["arity"], "fail": ["E-ARITY"], "cost": 3, "activation_events": ["sentence"]},
    {"id": "O08", "name": "Scope", "stage": "S6", "execution": "HYBRID", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["chunk"], "out_types": ["condition"], "pre": ["chunks"], "post": ["scope_resolved"], "fail": ["E-SCOPE"], "cost": 2, "activation_events": ["sentence"]},
    {"id": "O09", "name": "Numbers & Units", "stage": "S7", "execution": "LOCAL", "deterministic": True, "tier_min": "C", "version": "1.0", "in_types": ["sentence"], "out_types": ["quantity"], "pre": ["sentence"], "post": ["unit_known"], "fail": ["E-NUM", "E-UNIT"], "cost": 2, "activation_events": ["sentence"]},
    {"id": "O10", "name": "Grounding", "stage": "S7", "execution": "LOCAL", "deterministic": True, "tier_min": "C", "version": "1.0", "in_types": ["quantity"], "out_types": ["grounded_quantity"], "pre": ["quantity"], "post": ["grounding_basis"], "fail": ["E-GROUND"], "cost": 2, "activation_events": ["quantity"]},
    {"id": "O11", "name": "Time", "stage": "S8", "execution": "HYBRID", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["sentence"], "out_types": ["time_interval"], "pre": ["sentence"], "post": ["valid_time"], "fail": ["E-TIME"], "cost": 2, "activation_events": ["sentence"]},
    {"id": "O12", "name": "Relation Typing", "stage": "S9", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["sentence", "entity"], "out_types": ["relation"], "pre": ["entities"], "post": ["causal_class"], "fail": ["E-CAUSAL"], "cost": 2, "activation_events": ["sentence"]},
    {"id": "O13", "name": "Hypergraph", "stage": "S9", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["frame", "relation"], "out_types": ["hyperedge"], "pre": ["frames"], "post": ["roles"], "fail": ["E-ARITY"], "cost": 2, "activation_events": ["frame"]},
    {"id": "O14", "name": "Qualia & Constraints", "stage": "S10", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["sentence"], "out_types": ["constraint"], "pre": ["sentence"], "post": ["quote"], "fail": ["E-SCOPE"], "cost": 2, "activation_events": ["sentence"]},
    {"id": "O15", "name": "Formalization Ladder", "stage": "S11", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["quantity", "relation"], "out_types": ["formula"], "pre": ["grounded"], "post": ["formalization_level"], "fail": ["E-GROUND"], "cost": 3, "activation_events": ["law"]},
    {"id": "O16", "name": "Law Synthesis", "stage": "S11", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["frame", "quantity"], "out_types": ["law_candidate"], "pre": ["frames"], "post": ["basis"], "fail": ["E-DIM"], "cost": 3, "activation_events": ["law"]},
    {"id": "O17", "name": "Filters F1-F4", "stage": "S11", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["law_candidate"], "out_types": ["formula"], "pre": ["candidate"], "post": ["filters"], "fail": ["E-DIM", "E-DIM-Q", "E-INV", "E-LIM"], "cost": 2, "activation_events": ["law"]},
    {"id": "O18", "name": "Assembly & DM", "stage": "S12", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["formula"], "out_types": ["model"], "pre": ["formulas"], "post": ["blocks"], "fail": ["E-REF"], "cost": 4, "activation_events": ["model"]},
    {"id": "O19", "name": "Identifiability", "stage": "S12", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["model"], "out_types": ["ident_report"], "pre": ["model"], "post": ["status"], "fail": ["E-UNBOUNDED"], "cost": 4, "activation_events": ["model"]},
    {"id": "O20", "name": "Solve & Verify", "stage": "S12", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["model"], "out_types": ["solution"], "pre": ["model"], "post": ["residual"], "fail": ["E-STALL"], "cost": 5, "activation_events": ["model"]},
    {"id": "O21", "name": "Ladder & Planner", "stage": "S12", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["model"], "out_types": ["ladder"], "pre": ["model"], "post": ["frontier"], "fail": [], "cost": 2, "activation_events": ["model"]},
    {"id": "O22", "name": "Impact & Gaps", "stage": "feedback", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["evidence"], "out_types": ["impact", "gap"], "pre": ["evidence"], "post": ["reason"], "fail": [], "cost": 2, "activation_events": ["evidence"]},
    {"id": "O23", "name": "Gap to Query & EVI", "stage": "feedback", "execution": "HYBRID", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["gap"], "out_types": ["action"], "pre": ["gap"], "post": ["mode"], "fail": [], "cost": 2, "activation_events": ["gap"]},
    {"id": "O24", "name": "Package & Audit", "stage": "feedback", "execution": "LOCAL", "deterministic": True, "tier_min": "B", "version": "1.0", "in_types": ["research_package"], "out_types": ["report"], "pre": ["package"], "post": ["manifest"], "fail": [], "cost": 2, "activation_events": ["package"]},
]

ERRORS = {
    "E-LOC": "locator does not match raw source",
    "E-SCHEMA": "object failed schema validation",
    "E-REF": "reference to a missing id",
    "E-VERSION": "base_mir_version is stale",
    "E-DIM": "dimensions do not match",
    "E-DIM-Q": "dimension qualifiers do not match",
    "E-INV": "invariant violated",
    "E-LIM": "limit does not degenerate correctly",
    "E-UNIT": "unknown unit",
    "E-NUM": "unresolvable numeric locale",
    "E-SCOPE": "scope is unresolved",
    "E-COREF": "identity is unresolved",
    "E-GROUND": "quantity is not grounded",
    "E-ARITY": "arity lost without ProjectionLoss",
    "E-TIME": "valid_time substituted with transaction time",
    "E-CAUSAL": "unjustified promotion to causal",
    "E-OP": "unknown constraint operator",
    "E-CONFLICT": "contradiction object required",
    "E-REPLAY-MISS": "no cached response during replay",
    "E-BUDGET": "budget exhausted",
    "E-INJECTION": "instruction-like text found in data",
    "E-UNREADABLE": "source cannot be read",
    "E-UNBOUNDED": "optimization problem is unbounded",
    "E-STALL": "bound-active solver stall",
    "H-01": "channel is empty",
    "H-02": "schema is not supported",
    "H-03": "checksum mismatch",
    "H-04": "TTL expired",
    "H-05": "payload failed validation",
    "H-06": "kind is not registered",
    "H-07": "action is not registered",
    "H-08": "JSON does not parse",
    "H-09": "duplicate envelopeId",
    "H-10": "channel unavailable",
    "H-11": "quota exceeded",
    "H-12": "URL corrupt",
    "H-13": "identity mismatch",
    "H-14": "tier is not declared",
    "H-15": "legacy key migrated",
    "E-DIM-FLAG": "bank is missing the homogeneous flag",
    "E-STRICT": "strict inequality is unsupported",
    "E-PRESERVATION": "preservation contract is missing",
    "E-GUARD": "guard masked a quantity symbol",
    "G-SCOPE": "gate scope is not derived from the manifest",
    "G-METRIC": "metric is not backed by measured counters",
    "G-CONFIG": "operator configurations are identical",
    "G-PARITY": "JS and Python contours disagree",
    "M-01": "ingest failed",
    "M-02": "contour is not loaded",
    "M-03": "morphology fallback",
    "M-04": "syntax fallback",
    "M-05": "numeric ambiguity is blocking",
}


def registry() -> dict:
    return {
        "schema": "s2m.registry/2.0",
        "version": VERSION["version"],
        "operators": OPERATORS,
        "requirements": REQUIREMENTS,
        "gates": GATES,
        "errors": ERRORS,
    }


def _dump(value) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n"


def write(root: Path = ROOT) -> dict:
    files = {
        "version.json": _dump(VERSION),
        "requirements.json": _dump({"schema": "s2m.requirements/2.0",
                                     "version": VERSION["version"],
                                     "requirements": REQUIREMENTS}),
        "registry.json": _dump(registry()),
        "s2m_atlas/version.json": _dump(VERSION),
        "s2m_atlas/registry.json": _dump(registry()),
    }
    for name, text in files.items():
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_text(text, encoding="utf-8")
    return {"files": sorted(files), "requirements": len(REQUIREMENTS), "gates": len(GATES),
            "operators": len(OPERATORS)}


def check(root: Path = ROOT) -> dict:
    expected = {
        "version.json": _dump(VERSION),
        "requirements.json": _dump({"schema": "s2m.requirements/2.0",
                                     "version": VERSION["version"],
                                     "requirements": REQUIREMENTS}),
        "registry.json": _dump(registry()),
        "s2m_atlas/version.json": _dump(VERSION),
        "s2m_atlas/registry.json": _dump(registry()),
    }
    bad = [name for name, text in expected.items()
           if not (root / name).exists() or (root / name).read_text(encoding="utf-8") != text]
    return {"ok": not bad, "stale": bad, "requirements": len(REQUIREMENTS), "gates": len(GATES)}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="s2m-generate")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    result = check() if args.check else write()
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))
    return 0 if result.get("ok", True) else 1


if __name__ == "__main__":
    raise SystemExit(main())
