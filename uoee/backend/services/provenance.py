"""Сервис происхождения: запись цепочки и её проверка (Test G)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.core.identity import uuid7
from backend.core.provenance import GENESIS, compute_entry_hash, verify_chain
from backend.db.bulk import insert_rows
from backend.db.models import IRObjectRow, Model, ProvRecord, ProvStatement, Revision, Source


def _iso(value: datetime) -> str:
    """Каноническая ISO-8601 форма (UTC, микросекунды, Z) — одинаковая при записи и проверке."""
    return value.astimezone(timezone.utc).replace(tzinfo=None).isoformat(timespec="microseconds") + "Z"


def _as_dt(value: str) -> datetime:
    """Преобразует ISO-8601 в datetime (для колонки БД)."""
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return datetime.now(timezone.utc)


class ProvenanceService:
    """Пишет prov_record/prov_statement с цепочкой хешей."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def _last(self) -> ProvRecord | None:
        return self.session.execute(
            select(ProvRecord).order_by(ProvRecord.seq.desc()).limit(1)
        ).scalar_one_or_none()

    def record(self, *, subject_kind: str, subject_uid: str | None = None, revision_id: str | None = None,
               source_id: str | None = None, native_locator: str | None = None,
               operation_id: str | None = None, agent: str = "uoee", actor: str = "agent") -> str:
        """Добавляет запись происхождения и возвращает её id."""
        last = self._last()
        prev_hash = last.entry_hash if last else GENESIS
        seq = (last.seq + 1) if last else 1
        entry = {
            "id": uuid7(),
            "revision_id": revision_id,
            "subject_uid": subject_uid,
            "subject_kind": subject_kind,
            "source_id": source_id,
            "native_locator": native_locator,
            "operation_id": operation_id,
            "agent": agent,
            "actor": actor,
            "ts": _iso(datetime.now(timezone.utc)),
        }
        entry_hash = compute_entry_hash(prev_hash, entry)
        row = ProvRecord(**{**entry, "ts": _as_dt(str(entry["ts"]))}, prev_hash=prev_hash,
                         entry_hash=entry_hash, seq=seq)
        self.session.add(row)
        self.session.flush()
        return str(entry["id"])

    def record_batch(self, entries: Iterable[dict[str, Any]]) -> list[str]:
        """Пакетная запись с непрерывной цепочкой (для больших импортов)."""
        last = self._last()
        prev_hash = last.entry_hash if last else GENESIS
        seq = (last.seq + 1) if last else 1
        ids: list[str] = []
        rows: list[dict[str, Any]] = []
        batch_ts = _iso(datetime.now(timezone.utc))
        for entry in entries:
            item = {
                "id": entry.get("id") or uuid7(),
                "revision_id": entry.get("revision_id"),
                "subject_uid": entry.get("subject_uid"),
                "subject_kind": entry.get("subject_kind", "element"),
                "source_id": entry.get("source_id"),
                "native_locator": entry.get("native_locator"),
                "operation_id": entry.get("operation_id"),
                "agent": entry.get("agent", "uoee"),
                "actor": entry.get("actor", "agent"),
                "ts": _iso(_as_dt(entry["ts"])) if entry.get("ts") else batch_ts,
            }
            digest = compute_entry_hash(prev_hash, item)
            rows.append({**item, "ts": _as_dt(str(item["ts"])), "prev_hash": prev_hash,
                         "entry_hash": digest, "seq": seq})
            ids.append(str(item["id"]))
            prev_hash = digest
            seq += 1
        if rows:
            insert_rows(
                self.session, ProvRecord.__table__,
                ("id", "revision_id", "subject_uid", "subject_kind", "source_id", "native_locator",
                 "operation_id", "agent", "actor", "ts", "prev_hash", "entry_hash", "seq"),
                [(row["id"], row["revision_id"], row["subject_uid"], row["subject_kind"],
                  row["source_id"], row["native_locator"], row["operation_id"], row["agent"],
                  row["actor"], row["ts"], row["prev_hash"], row["entry_hash"], row["seq"])
                 for row in rows],
            )
            self.session.flush()
        return ids

    def add_statement(self, prov_id: str, *, subject: str, predicate: str, object_: str,
                      graph: str | None = None, native_locator: str | None = None) -> None:
        """Добавляет утверждение уровня элемента (statement-level provenance)."""
        self.session.add(ProvStatement(id=uuid7(), prov_id=prov_id, subject=subject, predicate=predicate,
                                       object=object_, graph=graph, native_locator=native_locator))

    def chain(self, revision_id: str | None = None) -> list[dict[str, Any]]:
        """Возвращает цепочку записей (по ревизии или всю)."""
        query = select(ProvRecord).order_by(ProvRecord.seq)
        if revision_id:
            query = query.where(ProvRecord.revision_id == revision_id)
        rows = self.session.execute(query).scalars().all()
        return [
            {
                "id": row.id,
                "revision_id": row.revision_id,
                "subject_uid": row.subject_uid,
                "subject_kind": row.subject_kind,
                "source_id": row.source_id,
                "native_locator": row.native_locator,
                "operation_id": row.operation_id,
                "agent": row.agent,
                "actor": row.actor,
                "ts": _iso(row.ts) if row.ts else "",
                "prev_hash": row.prev_hash,
                "entry_hash": row.entry_hash,
            }
            for row in rows
        ]

    def verify(self, revision_id: str | None = None) -> dict[str, Any]:
        """Проверяет целостность цепочки.

        Хеши связаны сквозь всю журнальную последовательность, поэтому для ревизии
        проверяется префикс до её последней записи, а счётчик отражает только её записи.
        """
        full = self.chain()
        if not revision_id:
            ok, broken = verify_chain(full)
            return {"valid": ok, "broken_id": broken, "entries": len(full), "scope": "global"}
        indices = [index for index, entry in enumerate(full) if entry["revision_id"] == revision_id]
        if not indices:
            return {"valid": True, "broken_id": None, "entries": 0, "scope": "revision"}
        ok, broken = verify_chain(full[: indices[-1] + 1])
        return {"valid": ok, "broken_id": broken, "entries": len(indices), "scope": "revision"}

    def statements_for(self, prov_id: str) -> list[dict[str, Any]]:
        """Утверждения, привязанные к записи."""
        rows = self.session.execute(
            select(ProvStatement).where(ProvStatement.prov_id == prov_id)
        ).scalars().all()
        return [
            {"subject": r.subject, "predicate": r.predicate, "object": r.object,
             "graph": r.graph, "native_locator": r.native_locator}
            for r in rows
        ]

    def trace_element(self, uid: str) -> dict[str, Any]:
        """Цепочка элемент → файл → native_id → ревизия → утверждение → все преобразования."""
        row = self.session.execute(
            select(ProvRecord).where(ProvRecord.subject_uid == uid)
        ).scalars().first()
        if row is None:
            # У объекта может не быть отдельной записи происхождения (например,
            # элемент, созданный операцией над ревизией): цепочку восстанавливаем
            # по самой строке IR, чтобы элемент всё равно вёл к файлу-источнику.
            return self._trace_from_element(uid)
        element = self.session.execute(
            select(IRObjectRow).where(IRObjectRow.internal_uid == uid)
        ).scalars().first()
        return {
            "found": True,
            "element": uid,
            "prov_id": row.id,
            "source_id": row.source_id,
            "native_locator": row.native_locator,
            "revision_id": row.revision_id,
            "operation_id": row.operation_id,
            "entry_hash": row.entry_hash,
            "native_id": element.native_id if element else "",
            "source": self._source(row.source_id),
            "statements": self._statements(row, element),
            "revisions": self._revision_trail(element.native_id if element else ""),
        }

    def _trace_from_element(self, uid: str) -> dict[str, Any]:
        """Цепочка происхождения без ProvRecord: элемент → ревизия → модель → файл.

        Ревизии, созданные операциями, наследуют источник от предка: идём по
        parent_revision_id и на каждом шаге ищем запись происхождения для того же
        native_id внутри этой ревизии (глобальный поиск по native_id дал бы чужой
        файл: IRI вроде owl:Class повторяются в разных моделях).
        """
        element = self.session.execute(
            select(IRObjectRow).where(IRObjectRow.internal_uid == uid)
        ).scalars().first()
        if element is None:
            return {"found": False, "element": uid}
        revision = self.session.get(Revision, element.revision_id)
        source_id: str | None = None
        native_locator = ""
        for _depth in range(50):
            if revision is None:
                break
            record = self.session.execute(
                select(ProvRecord)
                .join(IRObjectRow, IRObjectRow.internal_uid == ProvRecord.subject_uid)
                .where(IRObjectRow.revision_id == revision.id,
                       IRObjectRow.native_id == element.native_id)
            ).scalars().first()
            if record is not None:
                source_id = record.source_id
                native_locator = record.native_locator or ""
                revision = self.session.get(Revision, record.revision_id) or revision
                break
            model = self.session.get(Model, revision.model_id)
            if model is not None and model.source_id:
                source_id = model.source_id
                break
            if not revision.parent_revision_id:
                break
            revision = self.session.get(Revision, revision.parent_revision_id)
        return {
            "found": True,
            "element": uid,
            "prov_id": None,
            "source_id": source_id,
            "native_locator": native_locator or (element.native_payload_ref or ""),
            "revision_id": element.revision_id,
            "operation_id": revision.operation_id if revision is not None else None,
            "entry_hash": element.content_hash,
            "native_id": element.native_id,
            "source": self._source(source_id),
            "statements": self._statements_by_subject(element),
            "revisions": self._revision_trail(element.native_id),
            "derived": True,
        }

    def _source(self, source_id: str | None) -> dict[str, Any]:
        """Файл-источник элемента: имя, sha256 и профиль импорта."""
        if not source_id:
            return {}
        source = self.session.get(Source, source_id)
        if source is None:
            return {"id": source_id}
        return {"id": source.id, "filename": source.filename, "sha256": source.sha256,
                "size": source.size, "adapter_id": source.adapter_id,
                "import_profile": source.import_profile}

    def _statements(self, row: ProvRecord, element: IRObjectRow | None) -> list[dict[str, Any]]:
        """Утверждения элемента: записанные явно, иначе — из lossless-слоя ревизии.

        Для элемента-утверждения это само утверждение, для производного элемента —
        утверждения ревизии с тем же субъектом, то есть его источник в файле.
        """
        explicit = self.statements_for(row.id)
        if explicit or element is None:
            return explicit
        payload = element.payload if isinstance(element.payload, dict) else {}
        if "s" in payload and "p" in payload:
            return [{"subject": str(payload["s"]), "predicate": str(payload["p"]),
                     "object": str(payload.get("o", "")), "graph": payload.get("graph"),
                     "native_locator": row.native_locator}]
        return self._statements_by_subject(element)

    def _statements_by_subject(self, element: IRObjectRow) -> list[dict[str, Any]]:
        """Утверждения ревизии, где субъект совпадает с native_id элемента."""
        rows = self.session.execute(
            select(IRObjectRow).where(IRObjectRow.revision_id == element.revision_id,
                                      IRObjectRow.canonical_type == "Statement")
        ).scalars()
        found: list[dict[str, Any]] = []
        for candidate in rows:
            payload = candidate.payload if isinstance(candidate.payload, dict) else {}
            subject = str(payload.get("s", "")).strip("<>")
            if subject != element.native_id:
                continue
            found.append({"subject": str(payload["s"]), "predicate": str(payload["p"]),
                          "object": str(payload.get("o", "")), "graph": payload.get("graph"),
                          "native_locator": f"stmt:{candidate.internal_uid}"})
            if len(found) >= 20:
                break
        return found

    def _revision_trail(self, native_id: str) -> list[dict[str, Any]]:
        """Все преобразования: ревизии, где встречается тот же native_id."""
        if not native_id:
            return []
        rows = self.session.execute(
            select(ProvRecord)
            .join(IRObjectRow, IRObjectRow.internal_uid == ProvRecord.subject_uid)
            .where(IRObjectRow.native_id == native_id)
            .order_by(ProvRecord.seq)
        ).scalars().all()
        trail: list[dict[str, Any]] = []
        for row in rows:
            item = {"revision_id": row.revision_id, "operation_id": row.operation_id,
                    "prov_id": row.id, "entry_hash": row.entry_hash}
            if item not in trail:
                trail.append(item)
        return trail
