"""Сборка IR из «сырых» объектов адаптеров: uid, хеши, рёбра, висячие ссылки."""
from __future__ import annotations

import re

from dataclasses import dataclass, field
from typing import Any, Callable, Iterable

from backend.core.identity import uuid7
from backend.ir.models import IRDocument, IREdge, IRObject, make_edge, make_object, now_iso


@dataclass
class RawObject:
    """Сырой объект от адаптера (без системных полей)."""

    canonical_type: str
    native_id: str
    native_type: str
    payload: dict[str, Any] = field(default_factory=dict)
    namespace_iri: str | None = None
    preferred_label: str | None = None
    alternative_labels: list[str] = field(default_factory=list)
    description: str | None = None
    annotations: dict[str, Any] = field(default_factory=dict)
    signature: list[str] = field(default_factory=list)
    deps_hard: list[str] = field(default_factory=list)
    deps_soft: list[str] = field(default_factory=list)
    role_flags: list[str] = field(default_factory=list)
    native_payload_ref: str | None = None
    native_locator: str | None = None


@dataclass
class RawEdge:
    """Сырое ребро: ссылки заданы native_id (IRI)."""

    kind: str
    src: str
    dst: str
    native_predicate: str
    interpretation: str = ""
    properties: dict[str, Any] = field(default_factory=dict)
    weight: float | None = None
    participants: list[str] = field(default_factory=list)


@dataclass
class BuildResult:
    """Результат сборки: документ, висячие ссылки, дубликаты идентичности."""

    document: IRDocument
    dangling: list[dict[str, Any]] = field(default_factory=list)
    duplicates: list[str] = field(default_factory=list)
    objects: dict[str, IRObject] = field(default_factory=dict)


SCHEME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9+.\-]*:")
STANDARD_NAMESPACES = ("http://www.w3.org/1999/02/22-rdf-syntax-ns#", "http://www.w3.org/2000/01/rdf-schema#",
                       "http://www.w3.org/2002/07/owl#", "http://www.w3.org/2001/XMLSchema#")


class IRBuilder:
    """Собирает IR-документ, разрешая ссылки по native_id."""

    def __init__(self, *, source_model_id: str, source_revision_id: str, profile: str,
                 prov_ref_factory: Callable[[str | None], str] | None = None) -> None:
        self.source_model_id = source_model_id
        self.source_revision_id = source_revision_id
        self.profile = profile
        self._prov_ref_factory = prov_ref_factory or (lambda _loc: uuid7())
        self.objects: list[IRObject] = []
        self.edges: list[IREdge] = []
        self._by_native: dict[str, IRObject] = {}
        self._by_identity: dict[str, IRObject] = {}
        self._ns_iri: dict[str, str] = {}
        self.duplicates: list[str] = []
        self.dangling: list[dict[str, Any]] = []
        self._pending_edges: list[RawEdge] = []
        self.locators: dict[str, str | None] = {}
        # Одна метка времени на документ: 20 399 вызовов `datetime.now` на импорт 10k.
        self._stamp = now_iso()

    def add(self, raw: RawObject) -> IRObject:
        """Добавляет объект; повторный identity_key сливается (сигнатуры объединяются)."""
        prov_ref = self._prov_ref_factory(raw.native_locator)
        obj = make_object(
            canonical_type=raw.canonical_type,
            native_id=raw.native_id,
            native_type=raw.native_type,
            semantic_profile=self.profile,
            payload=raw.payload,
            source_model_id=self.source_model_id,
            source_revision_id=self.source_revision_id,
            provenance_ref=prov_ref,
            namespace_iri=raw.namespace_iri,
            preferred_label=raw.preferred_label,
            alternative_labels=raw.alternative_labels,
            description=raw.description,
            annotations=raw.annotations,
            signature=raw.signature or [raw.native_id],
            deps_hard=raw.deps_hard,
            deps_soft=raw.deps_soft,
            role_flags=raw.role_flags,
            native_payload_ref=raw.native_payload_ref,
            created_at=self._stamp,
        )
        if raw.namespace_iri:
            self._ns_iri[obj.internal_uid] = raw.namespace_iri
        existing = self._by_identity.get(obj.identity_key)
        if existing is not None:
            merged = sorted(set(existing.signature) | set(obj.signature))
            if merged != existing.signature:
                existing.signature = merged
                from backend.core.identity import content_hash as _ch

                existing.content_hash = _ch(existing.to_dict())
            self.duplicates.append(obj.identity_key)
            return existing
        self._by_identity[obj.identity_key] = obj
        self._by_native.setdefault(obj.native_id, obj)
        self.objects.append(obj)
        self.locators[obj.internal_uid] = raw.native_locator
        return obj

    def add_edge(self, raw: RawEdge) -> None:
        """Регистрирует ребро; разрешение ссылок — на этапе build."""
        self._pending_edges.append(raw)

    def uid_for(self, native_id: str) -> str | None:
        """Возвращает uid по native_id или None."""
        obj = self._by_native.get(native_id)
        return obj.internal_uid if obj else None

    def _external_placeholder(self, native_id: str) -> None:
        """Создаёт узел внешней зависимости, чтобы ребро не терялось (§13)."""
        if not native_id or native_id.startswith('"') or native_id.startswith("_:") or not SCHEME_RE.match(native_id):
            return
        if native_id.startswith(STANDARD_NAMESPACES):
            return
        if native_id in self._by_native:
            return
        self.add(RawObject(
            canonical_type="ImportDependency", native_id=native_id, native_type="external_reference",
            payload={"target_iri": native_id, "resolution": "unresolved", "external": True},
            native_locator=f"external:{native_id}", preferred_label=native_id, signature=[native_id],
        ))

    def build(self, revision_id: str) -> BuildResult:
        """Финализирует документ: разрешает рёбра и зависимости."""
        for raw in self._pending_edges:
            for side in (raw.src, raw.dst):
                if side and side not in self._by_native:
                    self._external_placeholder(side)
        uid_map = {o.native_id: o.internal_uid for o in self.objects}
        edges: list[IREdge] = []
        for raw in self._pending_edges:
            src = uid_map.get(raw.src)
            dst = uid_map.get(raw.dst)
            if src is None or dst is None:
                self.dangling.append(
                    {"src": raw.src, "dst": raw.dst, "kind": raw.kind,
                     "missing": raw.src if src is None else raw.dst}
                )
                continue
            edges.append(
                make_edge(
                    kind=raw.kind,
                    src_uid=src,
                    dst_uid=dst,
                    native_predicate=raw.native_predicate,
                    interpretation=raw.interpretation,
                    provenance_ref=self._by_native[raw.src].provenance_ref,
                    properties=raw.properties,
                    weight=raw.weight,
                    participants=[uid_map[p] for p in raw.participants if p in uid_map],
                )
            )
        namespaces = {str(o.payload.get("iri") or ""): o.internal_uid
                      for o in self.objects if o.canonical_type == "Namespace"}
        for obj in self.objects:
            iri = self._ns_iri.get(obj.internal_uid)
            if iri and iri in namespaces:
                obj.namespace_id = namespaces[iri]
        for obj in self.objects:
            obj.deps_hard = sorted({uid_map[d] for d in obj.deps_hard if d in uid_map})
            obj.deps_soft = sorted({uid_map[d] for d in obj.deps_soft if d in uid_map})
        doc = IRDocument(revision_id=revision_id, objects=self.objects, edges=edges)
        return BuildResult(document=doc, dangling=self.dangling, duplicates=sorted(set(self.duplicates)),
                           objects={o.internal_uid: o for o in self.objects})


def iter_raw_objects(items: Iterable[RawObject]) -> Iterable[RawObject]:
    """Потоковый итератор (совместимость с генераторами адаптеров)."""
    yield from items
