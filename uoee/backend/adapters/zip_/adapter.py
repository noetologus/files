"""ZIP-пакет: лимиты §15.3, запрет traversal/абсолютных путей, список модулей."""
from __future__ import annotations

import hashlib
import io
import json
import zipfile
from typing import Any, Iterator

from backend.adapters.base import AdapterSpec, BaseAdapter, local_name
from backend.core.errors import err
from backend.ir.builder import RawEdge, RawObject
from backend.workers.limits import limits as limits_policy
from backend.ports.adapter import (
    DependencyDecl,
    DetectResult,
    Diagnostic,
    ExportArtifact,
    InspectResult,
    LossItem,
    LossReport,
    ParseOptions,
    ParseResult,
    SourceRef,
    Statement,
    ValidationRunModel,
)


def readme(doc: Any, manifest: dict[str, Any]) -> str:
    """README пакета: состав, контрольные суммы и правило офлайн-проверки."""
    lines = ["UOEE export package", "=" * 20, "",
             f"revision: {doc.revision_id}", f"ir_version: {doc.ir_version}",
             f"content_hash: {doc.content_hash}", f"objects: {len(doc.objects)}",
             f"edges: {len(doc.edges)}", "", "files:"]
    lines += [f"  {item['path']}  {item['bytes']} B  sha256={item['sha256']}" for item in manifest["files"]]
    lines += ["", "Проверка: sha256sum каждого файла должен совпасть с manifest.json.",
              "Пакет не требует сети: модель, таблица и манифест лежат рядом."]
    return "\n".join(lines) + "\n"


class ZipAdapter(BaseAdapter):
    """Контейнер ZIP: распаковка с лимитами, манифест, без исполнения содержимого."""

    spec = AdapterSpec(
        id="zip", version="1.0.0", formats=["zip"], standard_versions=["ZIP (PKWARE)"],
        supported=["multi_file", "nested_dirs", "manifest"], partial=["nested_archives"],
        unsupported=["encrypted_archives"], completeness=1.0, reverse_export="full",
        reasoning_profile=None,
    )

    def detect_format(self, src: SourceRef) -> DetectResult:
        """Определяет ZIP по расширению и сигнатуре PK."""
        data = self.read_source(src)[:4]
        lowered = src.filename.lower()
        if lowered.endswith((".xlsx", ".xlsm", ".docx", ".pptx", ".odt", ".ods", ".epub")):
            raise err("UOEE-E1001", format_id=src.filename)
        if not lowered.endswith(".zip") and data[:2] != b"PK":
            raise err("UOEE-E1001", format_id=src.filename)
        return DetectResult(format_id="zip", format_version="2.0",
                            confidence=0.99 if lowered.endswith(".zip") else 0.9,
                            model_kind="information_model", evidence=["сигнатура PK"])

    def _entries(self, src: SourceRef) -> list[dict[str, Any]]:
        data = self.read_source(src)
        limits = limits_policy()
        try:
            archive = zipfile.ZipFile(io.BytesIO(data))
        except zipfile.BadZipFile as exc:
            raise err("UOEE-E1002", line=1, detail=f"повреждённый ZIP: {exc}") from exc
        infos = archive.infolist()
        if len(infos) > limits.max_zip_files:
            raise err("UOEE-E4001", what="файлов в ZIP", value=str(len(infos)))
        total = sum(info.file_size for info in infos)
        if total > limits.max_zip_unpacked:
            raise err("UOEE-E4001", what="распакованный размер", value=str(total))
        if len(data) and total / max(1, len(data)) > limits.max_zip_ratio:
            raise err("UOEE-E4002", ratio=round(total / max(1, len(data)), 1))
        entries: list[dict[str, Any]] = []
        for info in infos:
            name = info.filename
            if name.startswith(("/", "\\")) or ".." in name.replace("\\", "/").split("/"):
                raise err("UOEE-E4003", path=name)
            if info.is_dir():
                continue
            payload = archive.read(info)
            entries.append({"name": name, "size": len(payload), "sha256": hashlib.sha256(payload).hexdigest(),
                            "text": payload.decode("utf-8", errors="replace")[:20000]})
        return entries

    def inspect_source(self, src: SourceRef) -> InspectResult:
        """Осмотр пакета: файлы, общий размер."""
        entries = self._entries(src)
        return InspectResult(files=len(entries), namespaces=[], estimated_elements=len(entries),
                             dependencies=[e["name"] for e in entries], warnings=[])

    def extract_metadata(self, src: SourceRef) -> dict[str, Any]:
        """Метаданные пакета."""
        entries = self._entries(src)
        return {"format_id": "zip", "files": len(entries), "sha256": src.sha256,
                "total_size": sum(e["size"] for e in entries)}

    def parse_native(self, src: SourceRef, opt: ParseOptions) -> ParseResult:
        """Сохраняет манифест и текстовые превью файлов."""
        entries = self._entries(src)
        native_ref = f"zip-{src.sha256[:16]}"
        payload = json.dumps({"entries": entries}, ensure_ascii=False).encode("utf-8")
        self.ctx.native.save(native_ref, adapter_id=self.id, format_id="zip", media="application/zip",
                             meta={"sha256": src.sha256, "files": len(entries)}, payload=payload)
        return ParseResult(native_model_ref=native_ref, elements_count=len(entries),
                           statements_count=len(entries), unknown_constructs=[])

    def validate_native(self, native_ref: str) -> ValidationRunModel:
        """Проверка пакета: наличие файлов и уникальность имён."""
        record = self.ctx.native.load(native_ref)
        entries = json.loads(record.payload.decode("utf-8")).get("entries", [])
        names = [entry["name"] for entry in entries]
        findings: list[Diagnostic] = []
        if not entries:
            findings.append(Diagnostic(code="UOEE-E1004", severity="error", message_ru="Пакет пуст."))
        if len(names) != len(set(names)):
            findings.append(Diagnostic(code="UOEE-E3002", severity="warning",
                                       message_ru="В пакете есть файлы с одинаковыми именами."))
        return ValidationRunModel(engine="zipfile", profile=None,
                                  status="warning" if findings else "valid", findings=findings,
                                  covered_constructs=["zip"], not_covered=[])

    def extract_dependencies(self, native_ref: str) -> list[DependencyDecl]:
        """Файлы пакета как зависимости."""
        record = self.ctx.native.load(native_ref)
        entries = json.loads(record.payload.decode("utf-8")).get("entries", [])
        return [DependencyDecl(target_iri=entry["name"], resolution="local_copy", sha256=entry["sha256"])
                for entry in entries]

    def iter_statements(self, native_ref: str) -> Iterator[Statement]:
        """Файлы пакета как утверждения."""
        record = self.ctx.native.load(native_ref)
        for entry in json.loads(record.payload.decode("utf-8")).get("entries", []):
            yield Statement(s=entry["name"], p="zip:sha256", o=entry["sha256"], o_kind="literal")

    def project_to_ir(self, native_ref: str, profile: str) -> Iterator[RawObject | RawEdge]:
        """Проекция: пакет → модуль, файлы → концепты."""
        record = self.ctx.native.load(native_ref)
        entries = json.loads(record.payload.decode("utf-8")).get("entries", [])
        package_iri = f"urn:uoee:zip:{record.meta.get('sha256', '')[:16]}"
        yield RawObject(canonical_type="Module", native_id=package_iri, native_type="zip:package",
                        payload={"manifest": [entry["name"] for entry in entries],
                                 "guarantee_level": "G0", "extraction_rules": {"kind": "zip"}},
                        namespace_iri="urn:uoee:zip", preferred_label="Пакет ZIP",
                        signature=[package_iri], native_locator="zip")
        for entry in entries:
            iri = f"{package_iri}#{entry['name']}"
            yield RawObject(canonical_type="Concept", native_id=iri, native_type="zip:entry",
                            payload={"iri": iri, "path": entry["name"], "size": entry["size"],
                                     "sha256": entry["sha256"]},
                            namespace_iri="urn:uoee:zip", preferred_label=local_name(entry["name"]),
                            signature=[iri, package_iri], deps_hard=[package_iri],
                            native_locator=f"zip:{entry['name']}")
            yield RawEdge(kind="dependency", src=iri, dst=package_iri, native_predicate="in_package",
                          interpretation="файл пакета")

    def export_native(self, ir_revision: str, target_format: str) -> ExportArtifact:
        """Экспорт настоящего ZIP-пакета: модель в трёх синтаксисах, таблица, манифест, README."""
        import base64

        from backend.adapters.rdf.export import export_document
        from backend.adapters.tabular import element_csv, element_table

        doc = self.ir_document(ir_revision)
        members: dict[str, bytes] = {
            "model.ttl": export_document(doc, "rdf.turtle").content.encode("utf-8"),
            "model.jsonld": export_document(doc, "rdf.jsonld").content.encode("utf-8"),
            "elements.csv": element_csv(doc).encode("utf-8"),
            "elements.json": json.dumps(element_table(doc)[1], ensure_ascii=False,
                                        indent=1).encode("utf-8"),
        }
        manifest = {
            "profile": "uoee.zip/1.0",
            "revision_id": doc.revision_id,
            "ir_version": doc.ir_version,
            "content_hash": doc.content_hash,
            "files": [{"path": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
                      for name, data in sorted(members.items())],
        }
        members["manifest.json"] = json.dumps(manifest, ensure_ascii=False, indent=1).encode("utf-8")
        members["README.txt"] = readme(doc, manifest).encode("utf-8")
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for name, data in members.items():
                archive.writestr(name, data)
        payload = buffer.getvalue()
        return ExportArtifact(format_id="zip", filename="export.zip",
                              content_b64=base64.b64encode(payload).decode("ascii"),
                              sha256=hashlib.sha256(payload).hexdigest(),
                              media_type="application/zip")

    def loss_report(self, native_ref: str, ir_revision: str) -> LossReport:
        """Отчёт о потерях: бинарное содержимое не переносится в IR."""
        record = self.ctx.native.load(native_ref)
        entries = json.loads(record.payload.decode("utf-8")).get("entries", [])
        items = [LossItem(category="binary_content", detail=f"Файл {entry['name']} хранится только как ссылка",
                          criticality="low") for entry in entries if not entry["name"].endswith(
                              (".ttl", ".owl", ".json", ".csv", ".ofn", ".xml", ".html"))]
        return LossReport(adapter_id=self.id, native_ref=native_ref, ir_revision=ir_revision,
                          lossless=not items, items=items,
                          summary={"files": len(entries), "binary": len(items)},
                          notes=["Каждый файл импортируется отдельно своим адаптером."])
