"""The S0-S12 orchestration. Pure deterministic core; all I/O is passed in."""
from __future__ import annotations
import re
from datetime import datetime, timezone
from typing import Iterable
from uuid import UUID

from ..core.canonical import canonical_json, sha256_text
from ..core.ids import project_id
from ..core.models import ReproManifest, ResearchPackage, Source, TimeInterval
from ..feedback.gaps import generate as generate_gaps
from ..feedback.impact import classify as classify_impact
from ..feedback.stopping import status as stopping_status
from ..math.conflicts import detect_conflicts
from ..s2m.context import Extraction, SentenceCtx
from ..s2m.s00_ingest import ingest_text
from ..s2m.s01_lang import detect
from ..s2m.s02_morph import extract_terms
from ..s2m.s04_coref import entities_from_sentence
from ..s2m.degrade import detect as detect_degradation, latent_for_fragment
from ..s2m.s05_frames import extract_frames
from ..s2m.s06_scope import scope_for
from ..s2m.s07_quant import demote_secondary, drop_modifier_entities, extract_quantities
from ..s2m.s08_time import extract_time
from ..s2m.s09_reltype import extract_relations
from ..s2m.s10_qualia import extract_qualitative
from ..s2m.s11_formalize import formalize
from ..s2m.law_templates import law_candidates
from ..s2m.s12_assemble import assemble
from ..s2m.text import split_sentences

FIXED_CLOCK = datetime(2024, 1, 1, tzinfo=timezone.utc)


def analyze_texts(project_name: str, texts: Iterable[tuple[str, str]], tier: str = "B",
                  seed: int = 42, acquired_at: datetime | None = None,
                  llm: bool = False) -> ResearchPackage:
    pid = project_id(project_name)
    now = acquired_at or FIXED_CLOCK
    effective_tier = tier
    ex = Extraction(pid, now)
    if tier == "A" and not llm:
        effective_tier = "B"
        ex.diagnostics.append({"stage": "TIER", "requested": "A", "effective": "B",
                               "reason": "no LLM provider configured; automatic downgrade"})
    seen_hashes: set[str] = set()
    seen_texts: list[tuple[str, object]] = []

    def near_duplicate(candidate: str) -> object | None:
        a = set(re.findall(r"\w+", candidate.lower()))
        for raw, src in seen_texts:
            b = set(re.findall(r"\w+", raw.lower()))
            if a and b and len(a & b) / len(a | b) >= 0.85:
                return src
        return None

    for title, text in texts:
        source, fragments, meta = ingest_text(pid, text, title, now, tier)
        if source.sha256 in seen_hashes:
            # Duplicate source: keep a source record, do not duplicate fragments.
            original = next(s for s in ex.sources if s.sha256 == source.sha256)
            source.parent_source_ids = [original.id]
            source.independence_group_id = original.independence_group_id
            ex.sources.append(source)
            continue
        prior = near_duplicate(text)
        if prior is not None:
            source.parent_source_ids = [prior.id]
            source.independence_group_id = prior.independence_group_id
            ex.sources.append(source)
            continue
        seen_hashes.add(source.sha256)
        seen_texts.append((text, source))
        ex.sources.append(source)
        ex.fragments.extend(fragments)
        lines = [ln for ln in text.splitlines() if ln.strip()]
        if len(lines) >= 3 and all(len(ln.split(",")) >= 2 for ln in lines) and all(
                all(re.fullmatch(r"[-+]?\d+(?:[.,]\d+)?", c.strip() or "x") for c in ln.split(",")) for ln in lines):
            ex.diagnostics.append({"stage": "S0", "table_header": False, "source": title,
                                   "gap_type": "definition"})
        if meta.get("injection"):
            ex.security_events.append({"kind": "E-INJECTION", "source": title,
                                       "action": "treated as data; no state change"})
    # S1-S3: per-sentence language and terms.
    for frag in ex.fragments:
        sent_records = []
        for sent in split_sentences(frag.raw):
            lr = detect(sent.text)
            ctx = SentenceCtx(frag, sent.text, sent.start, sent.end, lr.lang, lr.locale,
                              lr.translit_suspect, lr.mixed_script, bool(frag.noise_profile and frag.noise_profile.ocr_suspect))
            ex.sentences.append(ctx)
            sent_records.append({"text": sent.text, "start": sent.start, "end": sent.end,
                                 "lang": lr.lang, "locale": lr.locale,
                                 "translit_suspect": lr.translit_suspect, "mixed_script": lr.mixed_script})
        frag.sentences = sent_records
        frag.lang_detected = detect(frag.raw).lang
    ex.terms = extract_terms([c.text for c in ex.sentences])
    # S6 scope first, so constraints can reference condition ids.
    for i, ctx in enumerate(ex.sentences):
        scope_for(ctx, ex, str(i))
        detect_degradation(ctx, ex)
        entities_from_sentence(ctx, ex)
    # S7 two-pass: all quantities, then role quantities needed by frames/relations.
    for ctx in ex.sentences:
        extract_quantities(ctx, ex)
    demote_secondary(ex)
    law_candidates(ex)
    for ctx in ex.sentences:
        extract_frames(ctx, ex)
        extract_relations(ctx, ex)
        extract_qualitative(ctx, ex)
        extract_time(ctx, ex)
    # Attach source time slices to quantities; different slices are not conflicts.
    for q in ex.quantities:
        frag_ids = {str(x) for x in q.provenance_ids}
        recs = [r for r in ex.time_intervals if r["fragment_id"] in frag_ids]
        if len(recs) == 1:
            q.time_scope = TimeInterval.model_validate(recs[0]["interval"])
    for frag in ex.fragments:
        latent_for_fragment(frag, ex)
    # A later document may activate a latent item; the original is never deleted.
    position = {f.id: i for i, f in enumerate(ex.fragments)}
    for item in ex.latent:
        idx = position.get(item.fragment_id, -1)
        later = ex.fragments[idx + 1:] if idx >= 0 else []
        if later and ex.entities:
            item.activation_history.append({
                "event": "activated", "by_fragment": str(later[0].id),
                "revision": f"rev-{len(item.activation_history) + 1}",
                "reason": "new entity/relation arrived in a later source",
            })
    detect_conflicts(ex)
    # S11-S12
    formalize(ex)
    if ex.security_events:
        ex.diagnostics.append({"stage": "S0", "security_events": list(ex.security_events)})
    model = assemble(ex)
    generate_gaps(ex, model)
    classify_impact(ex)
    pkg = _package(ex, model, effective_tier, seed, llm)
    return pkg


def _package(ex: Extraction, model, tier: str, seed: int, llm: bool) -> ResearchPackage:
    def dump(items):
        return [x.model_dump(mode="json") for x in items]
    snapshot = {
        "sources": dump(ex.sources), "fragments": dump(ex.fragments),
        "evidences": dump(ex.evidences), "entities": dump(ex.entities),
        "quantities": dump(ex.quantities), "frames": dump(ex.frames),
        "relations": dump(ex.relations), "conditions": dump(ex.conditions),
        "constraints": dump(ex.constraints), "formulas": dump(ex.formulas),
        "conflicts": dump(ex.conflicts), "ambiguities": dump(ex.ambiguities),
        "gaps": dump(ex.gaps), "latent": dump(ex.latent), "terms": ex.terms,
        "diagnostics": ex.diagnostics, "alternatives": ex.alternatives,
    }
    manifest = ReproManifest(
        version="27.0.0", seed=seed, tier=tier, llm=llm,
        input_hashes=sorted({s.sha256 for s in ex.sources}),
        generated_at=ex.acquired_at, clock="fixed",
    )
    drop_modifier_entities(ex)
    pkg = ResearchPackage(
        project_id=ex.project_id, tier=tier, mir_snapshot=snapshot, models=[model],
        validations=[model.validation], ambiguities=ex.ambiguities, gaps=ex.gaps,
        impacts=ex.impacts, latent=ex.latent,
        trajectory=[{"stage": "S0-S12", "sources": len(ex.sources), "fragments": len(ex.fragments),
                     "sentences": len(ex.sentences), "quantities": len(ex.quantities),
                     "formulas": len(ex.formulas), "gaps": len(ex.gaps),
                     "frontier": model.ladder.frontier, "stopping": stopping_status(model)}],
        manifest=manifest, sources=ex.sources, fragments=ex.fragments, evidences=ex.evidences,
        entities=ex.entities, quantities=ex.quantities, frames=ex.frames, relations=ex.relations,
        conditions=ex.conditions, constraints=ex.constraints, formulas=ex.formulas,
        terms=ex.terms, rejected=ex.rejected, diagnostics=ex.diagnostics,
        alternatives=ex.alternatives,
    )
    manifest.canonical_sha256 = sha256_text(canonical_json(pkg.model_dump(mode="json")))
    return pkg
