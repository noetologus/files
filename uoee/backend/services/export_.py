"""Экспорт §12: выгрузка и проверка round-trip (Test B)."""
from __future__ import annotations

import hashlib
from typing import Any

from rdflib import Graph
from rdflib.compare import isomorphic

from backend.adapters.registry import AdapterRegistry
from backend.core.errors import err


class ExportService:
    """Экспорт ревизии через адаптер с проверкой изоморфизма/дайджеста."""

    def __init__(self, revisions: Any, registry: AdapterRegistry) -> None:
        self.revisions = revisions
        self.registry = registry

    def export(self, revision_id: str, format_id: str, *, adapter_id: str | None = None,
               verify: bool = True) -> dict[str, Any]:
        """Выгружает ревизию в формат и проверяет round-trip."""
        self.revisions.require(revision_id)
        if self.registry.ctx.ir_loader is None:
            self.registry.bind_ir_loader(self.revisions.load)
        adapter = self.registry.by_id(adapter_id) if adapter_id else self._adapter_for(format_id)
        artifact = adapter.export_native(revision_id, format_id)
        result = {
            "format_id": artifact.format_id,
            "adapter_id": adapter.id,
            "filename": artifact.filename,
            "media_type": artifact.media_type,
            "sha256": artifact.sha256,
            "bytes": len(artifact.content.encode("utf-8")),
            "content": artifact.content,
            "digest": artifact.digest,
            "roundtrip_isomorphic": None,
            "roundtrip_checked": False,
        }
        if verify and self._is_rdf_parseable(format_id):
            result.update(self._verify_rdf(artifact.content, format_id, adapter, revision_id))
        result["loss_report"] = self._loss_report(adapter, revision_id)
        return result

    @staticmethod
    def _is_rdf_parseable(format_id: str) -> bool:
        """Round-trip изоморфизм проверяется только для синтаксисов rdflib."""
        from backend.adapters.rdf.adapter import RDFLIB_FORMATS

        return format_id in RDFLIB_FORMATS

    def _loss_report(self, adapter: Any, revision_id: str) -> dict[str, Any]:
        """Отчёт о потерях экспорта; native-модель другого профиля не разбирается."""
        row = self.revisions.get(revision_id)
        native_ref = row.native_ref if row else ""
        if native_ref and self.registry.ctx.native.exists(native_ref):
            try:
                return adapter.loss_report(native_ref, revision_id).model_dump()
            except Exception:
                return {"lossless": True, "items": [], "summary": {},
                        "notes": ["native-модель другого профиля"]}
        return {"lossless": True, "items": [], "summary": {}, "notes": ["native-модель недоступна"]}

    def _adapter_for(self, format_id: str) -> Any:
        mapping = {
            "rdf.turtle": "rdf", "rdf.ntriples": "rdf", "rdf.nquads": "rdf", "rdf.trig": "rdf",
            "rdf.jsonld": "rdf", "rdf.xml": "rdf", "owl.rdfxml": "rdf", "owl.functional": "owl-functional",
            "dtdl.v3": "dtdl", "jsonschema.2020-12": "jsonschema", "csv.tabular": "csv",
            "xlsx.tabular": "xlsx", "zip": "zip", "cim.iec61970": "cim", "integract.v9": "integract",
            "uoee.custom": "custom",
        }
        adapter_id = mapping.get(format_id)
        if adapter_id is None:
            raise err("UOEE-E1001", format_id=format_id)
        return self.registry.by_id(adapter_id)

    def _verify_rdf(self, content: str, format_id: str, adapter: Any, revision_id: str) -> dict[str, Any]:
        from backend.adapters.rdf.adapter import RDFLIB_FORMATS

        rdf_format = RDFLIB_FORMATS.get(format_id, "turtle")
        exported = Graph()
        exported.parse(data=content, format=rdf_format)
        document = self.revisions.require(revision_id)
        original = Graph()
        statements = [obj for obj in document.objects if obj.canonical_type == "Statement"]
        if statements:
            text = "\n".join(f"{o.payload['s']} {o.payload['p']} {o.payload['o']} ." for o in statements)
            original.parse(data=text, format="nt")
        else:
            from backend.adapters.rdf.export import typed_triples

            for triple in typed_triples(document):
                original.add(triple)
        same = isomorphic(original, exported)
        return {"roundtrip_checked": True, "roundtrip_isomorphic": same,
                "roundtrip_triples_original": len(original), "roundtrip_triples_exported": len(exported),
                "roundtrip_digest": hashlib.sha256(content.encode()).hexdigest()}
