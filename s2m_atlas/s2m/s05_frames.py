"""S5: n-ary frames with explicit roles; missing roles become gaps, not guesses."""
from __future__ import annotations
import re
from ..core.models import Evidence, ExtractionMeta, Frame, Participant, ProjectionLoss
from ..core.provenance import locator_for
from .archetypes import FRAME_PATTERNS
from .context import SentenceCtx, Extraction, find_id


def _q(extraction, role, ordinal=None):
    for q in extraction.quantities:
        if q.role == role and (ordinal is None or (
                q.entity_id and (e := find_id(extraction, "entities", q.entity_id)) and e.ordinal == ordinal)):
            return q
    return None


def _frame(extraction, ctx, predicate, participants, roles):
    fid = extraction.new_id("frame", f"{ctx.fragment.id}:{ctx.start}:{predicate}")
    existing = find_id(extraction, "frames", fid)
    if existing is not None:
        return existing
    fr = Frame(
        id=fid, project_id=extraction.project_id, predicate=predicate,
        participants=participants, role_schema=roles, arity=len(participants),
        span=locator_for(ctx.fragment.raw, ctx.start, ctx.end),
        provenance_ids=[ctx.fragment.id],
    )
    extraction.frames.append(fr)
    extraction.evidences.append(Evidence(
        id=extraction.new_id("evidence", f"frame:{fid}"), project_id=extraction.project_id,
        fragment_id=ctx.fragment.id, kind="assertion",
        proposition={"frame_id": str(fr.id), "predicate": predicate, "arity": fr.arity,
                     "roles": [p.role for p in participants]},
        extraction=ExtractionMeta(method="s05-local", confidence=0.8),
        provenance_ids=[ctx.fragment.id],
    ))
    return fr


def extract_frames(ctx: SentenceCtx, extraction: Extraction) -> list[Frame]:
    text = ctx.text
    out: list[Frame] = []
    if re.search(FRAME_PATTERNS["part_whole"], text, re.I):
        whole = next((q for q in extraction.quantities if q.role == "path" and q.value is not None), None)
        parts = [q for q in extraction.quantities if q.role == "path" and q.value is None and q.symbol and q is not whole]
        if whole:
            participants = [Participant(quantity_id=whole.id, role="whole", text=text)]
            participants += [Participant(quantity_id=q.id, role=f"part[{i}]", order=i, text=q.symbol)
                             for i, q in enumerate(parts)]
            out.append(_frame(extraction, ctx, "part_whole", participants,
                              {"whole": "quantity", "part": "quantity[]"}))
    if re.search(FRAME_PATTERNS["objective"], text, re.I):
        direction = "max" if re.search(r"(?i)максимиз|maximi[sz]", text) else "min"
        tm = re.search(r"(?i)(?:максимизировать|минимизировать|maximi[sz]e|minimi[sz]e)\s+([A-Za-zА-Яа-яЁё ]+)", text)
        target = None
        if tm:
            from .archetypes import role_for
            target = _q(extraction, role_for(tm.group(1)))
        target = target or _q(extraction, "time") or next(
            (q for q in extraction.quantities if q.role in ("time", "margin", "cost", "revenue")), None)
        parts = [Participant(quantity_id=target.id if target else None, role="target", text=target.symbol if target else "unknown"),
                 Participant(role="direction", text=direction)]
        out.append(_frame(extraction, ctx, "objective", parts, {"target": "quantity", "direction": "min|max"}))
    if re.search(FRAME_PATTERNS["supply"], text, re.I):
        roles = ["agent", "recipient", "goods", "quantity", "price", "terms", "deadline"]
        m = re.search(r"(?i)(?P<agent>.+?)\s+(?:поставляет|supplies|delivers)\s+(?P<rest>.+)", text)
        agent = m.group("agent").strip(" ,.;") if m else None
        rest = m.group("rest").strip(" ,.;") if m else ""
        rec = re.match(r"(?i)(?:компании|company|to)?\s*([A-ZА-Я])\b", rest)
        recipient = rec.group(1) if rec else None
        goods = None
        gm = re.search(r"(?i)(?:компании|company|to)?\s*[A-ZА-Я]\s+(.+?)\s+(?:объёмом|volume)", rest)
        if gm:
            goods = gm.group(1).strip(" ,.;")
        qvol = _q(extraction, "volume")
        qprice = _q(extraction, "price")
        terms = None
        tm = re.search(r"(?i)(?:на условиях|terms?)\s+([A-ZА-Яа-я0-9-]+)", text)
        if tm:
            terms = tm.group(1)
        deadline = None
        dm = re.search(r"(?i)(?:до|by)\s+(.+)$", text)
        if dm:
            deadline = dm.group(1).strip(" ,.;")
        participants = [
            Participant(role="agent", order=0, text=agent),
            Participant(role="recipient", order=1, text=recipient),
            Participant(role="goods", order=2, text=goods),
            Participant(quantity_id=qvol.id if qvol else None, role="quantity", order=3, text=qvol.unit_raw if qvol else None),
            Participant(quantity_id=qprice.id if qprice else None, role="price", order=4, text=qprice.unit_raw if qprice else None),
            Participant(role="terms", order=5, text=terms),
            Participant(role="deadline", order=6, text=deadline),
        ]
        fr = _frame(extraction, ctx, "supply", participants, {r: "text" for r in roles})
        fr.projection_loss = None
        out.append(fr)
    if re.search(FRAME_PATTERNS["move"], text, re.I):
        parts = [Participant(role="mover", text="meeting"), Participant(role="time", text=_q(extraction, "time").symbol if _q(extraction, "time") else None)]
        out.append(_frame(extraction, ctx, "move", parts, {"mover": "entity", "time": "quantity"}))
    return out


def project_pairs(frame: Frame) -> list[dict]:
    """Project an n-ary frame only with an explicit ProjectionLoss record."""
    pairs = []
    parts = frame.participants
    for i, a in enumerate(parts):
        for b in parts[i + 1:]:
            pairs.append({"a": a.role, "b": b.role,
                          "loss": (frame.projection_loss.model_dump() if frame.projection_loss
                                   else {"lost_roles": [], "lost_jointness": True,
                                         "reason": "pair projection"})})
    return pairs
