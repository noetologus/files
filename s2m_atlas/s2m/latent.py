"""Latent queue: unresolved fragments are retained and activated by triggers."""
from __future__ import annotations

from ..core.models import LatentItem, Trigger
from .context import Extraction


def queue(extraction: Extraction, fragment_id, signals: list[str] | None = None,
          triggers: list[Trigger] | None = None) -> LatentItem:
    lid = extraction.new_id("latent", str(fragment_id))
    existing = next((x for x in extraction.latent if x.id == lid), None)
    if existing:
        return existing
    item = LatentItem(
        id=lid, project_id=extraction.project_id, fragment_id=fragment_id,
        signals=signals or ["unresolved"],
        triggers=triggers or [Trigger(kind="new_entity", match={"fragment": str(fragment_id)})],
    )
    extraction.latent.append(item)
    return item


def activate(extraction: Extraction, event: dict, revision: int) -> list[LatentItem]:
    """Activate only items whose trigger kind matches the event."""
    kind = event.get("kind")
    activated: list[LatentItem] = []
    for item in extraction.latent:
        for trigger in item.triggers:
            if trigger.kind != kind:
                continue
            match = trigger.match or {}
            if any(k not in event or event.get(k) != v for k, v in match.items()):
                continue
            item.activation_history.append({
                "event": "activated", "kind": kind, "revision": f"rev-{revision}",
                "reason": event.get("reason", "matching trigger"),
            })
            activated.append(item)
            break
    return activated
