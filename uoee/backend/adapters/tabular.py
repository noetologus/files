"""Табличные адаптеры: CSV (диалект, кодировка) и XLSX (много листов, кириллица)."""
from __future__ import annotations

import csv
import hashlib
import io
import json
from typing import Any, Iterator

from backend.adapters.base import AdapterSpec, BaseAdapter
from backend.core.errors import err
from backend.ir.builder import RawEdge, RawObject
from backend.ir.models import payload_property
from backend.ports.adapter import (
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

PARENT_HINTS = ("parent", "родитель", "вышестоящий", "up")
ID_HINTS = ("id", "код", "code", "идентификатор", "key")
LABEL_HINTS = ("name", "название", "label", "наименование", "term", "термин")


def decode_text(data: bytes) -> str:
    """Определяет кодировку: UTF-8 (с BOM), затем Windows-1251."""
    for encoding in ("utf-8-sig", "cp1251"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise err("UOEE-E1003", filename="источник")


def pick(columns: list[str], hints: tuple[str, ...]) -> str | None:
    """Находит колонку по подсказкам (регистронезависимо)."""
    lowered = {column.lower().strip(): column for column in columns}
    for hint in hints:
        for key, original in lowered.items():
            if hint in key:
                return original
    return None


ELEMENT_COLUMNS = ["код", "название", "тип", "родитель"]
# Смысловые элементы модели; утверждения и аксиомы — производные, в плоскую таблицу не идут.
ELEMENT_TYPES = frozenset({"Class", "Individual", "ObjectProperty", "DataProperty", "AnnotationProperty",
                           "Datatype", "Concept", "Relation", "Test", "ValueSet"})


def semantic_elements(doc: Any) -> list[Any]:
    """Элементы модели без производных узлов: то, что имеет собственный идентификатор."""
    return [obj for obj in doc.objects if obj.canonical_type in ELEMENT_TYPES]


def element_table(doc: Any) -> tuple[list[str], list[dict[str, str]]]:
    """Плоская таблица модели: строки читаются обратно табличным адаптером."""
    parents: dict[str, str] = {}
    for obj in semantic_elements(doc):
        for parent in obj.payload.get("sub_class_of", []) or []:
            parents[str(obj.payload.get("iri") or obj.native_id)] = str(parent)
    rows = [{"код": obj.native_id, "название": obj.preferred_label or obj.native_id,
             "тип": obj.canonical_type,
             "родитель": parents.get(str(obj.payload.get("iri") or obj.native_id), "")}
            for obj in semantic_elements(doc)]
    return ELEMENT_COLUMNS, rows


def element_csv(doc: Any) -> str:
    """Таблица элементов в CSV: общий артефакт для CSV-экспорта и ZIP-пакета."""
    columns, rows = element_table(doc)
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=columns, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return buffer.getvalue()


class TabularAdapter(BaseAdapter):
    """Общая логика табличных источников: строки → концепты, колонки → свойства."""

    format_id = "csv.tabular"
    profile = "csv.tabular"

    def _rows(self, native_ref: str) -> tuple[list[str], list[dict[str, str]]]:
        record = self.ctx.native.load(native_ref)
        payload = json.loads(record.payload.decode("utf-8"))
        return payload["columns"], payload["rows"]

    def inspect_source(self, src: SourceRef) -> InspectResult:
        """Осмотр: число строк и колонок."""
        columns, rows = self._read(src)
        return InspectResult(files=1, namespaces=[self.profile], estimated_elements=len(rows),
                             dependencies=[], warnings=[])

    def extract_metadata(self, src: SourceRef) -> dict[str, Any]:
        """Метаданные таблицы."""
        columns, rows = self._read(src)
        return {"format_id": self.format_id, "columns": columns, "rows": len(rows), "sha256": src.sha256}

    def validate_native(self, native_ref: str) -> ValidationRunModel:
        """Проверка таблицы: непустые заголовки, дубликаты идентификаторов."""
        columns, rows = self._rows(native_ref)
        findings: list[Diagnostic] = []
        if not columns:
            findings.append(Diagnostic(code="UOEE-E1004", severity="error",
                                       message_ru="Таблица без заголовков."))
        id_column = pick(columns, ID_HINTS)
        if id_column:
            seen: set[str] = set()
            for row in rows:
                value = row.get(id_column, "")
                if value and value in seen:
                    findings.append(Diagnostic(code="UOEE-E3002", severity="warning",
                                               message_ru=f"Дубликат идентификатора {value} в колонке {id_column}."))
                    break
                seen.add(value)
        return ValidationRunModel(engine="uoee-tabular", profile=self.profile,
                                  status="warning" if findings else "valid", findings=findings,
                                  covered_constructs=["rows", "columns"], not_covered=["formulas"])

    def extract_dependencies(self, native_ref: str) -> list[Any]:
        """Табличные источники не имеют внешних зависимостей."""
        return []

    def iter_statements(self, native_ref: str) -> Iterator[Statement]:
        """Ячейки как утверждения (строка, колонка, значение)."""
        columns, rows = self._rows(native_ref)
        for index, row in enumerate(rows, start=2):
            for column in columns:
                yield Statement(s=f"row:{index}", p=f"column:{column}", o=row.get(column, ""), o_kind="literal")

    def project_to_ir(self, native_ref: str, profile: str) -> Iterator[RawObject | RawEdge]:
        """Проекция: колонки → свойства, строки → концепты, иерархия по родителю."""
        columns, rows = self._rows(native_ref)
        record = self.ctx.native.load(native_ref)
        namespace = str(record.meta.get("namespace", "urn:uoee:tabular"))
        id_column = pick(columns, ID_HINTS) or (columns[0] if columns else None)
        label_column = pick(columns, LABEL_HINTS) or id_column
        parent_column = pick(columns, PARENT_HINTS)
        for column in columns:
            column_iri = f"{namespace}#{column}"
            yield RawObject(
                canonical_type="DataProperty", native_id=column_iri, native_type="column",
                payload=payload_property(column_iri, "data", range_=["string"]),
                namespace_iri=namespace, preferred_label=column, signature=[column_iri],
                native_locator=f"column:{column}",
            )
        for index, row in enumerate(rows, start=2):
            key = (row.get(id_column, "") if id_column else "") or f"row-{index}"
            iri = f"{namespace}#{key}"
            yield RawObject(
                canonical_type="Concept", native_id=iri, native_type="row",
                payload={"iri": iri, "row": row, "row_number": index,
                         "empty_cells": [column for column in columns if not row.get(column)]},
                namespace_iri=namespace, preferred_label=row.get(label_column, "") or key,
                annotations={"source_row": index}, signature=[iri],
                native_locator=f"row:{index}",
            )
            if parent_column and row.get(parent_column):
                yield RawEdge(kind="hierarchy", src=iri, dst=f"{namespace}#{row[parent_column]}",
                              native_predicate=parent_column, interpretation="родительская строка")
            for column in columns:
                yield RawEdge(kind="logical_assertion", src=iri, dst=f"{namespace}#{column}",
                              native_predicate=f"column:{column}", interpretation="значение ячейки",
                              properties={"value": row.get(column, "")})

    def table(self, ir_revision: str) -> tuple[list[str], list[dict[str, str]]]:
        """Таблица ревизии: исходные строки, иначе таблица элементов (код/название/тип/родитель)."""
        doc = self.ir_document(ir_revision)
        rows = [obj for obj in doc.objects if obj.canonical_type == "Concept" and obj.native_type == "row"]
        columns = sorted({column for row in rows for column in row.payload.get("row", {})})
        if columns:
            return columns, [{column: row.payload.get("row", {}).get(column, "") for column in columns}
                             for row in sorted(rows, key=lambda r: r.payload.get("row_number", 0))]
        return element_table(doc)

    def export_native(self, ir_revision: str, target_format: str) -> ExportArtifact:
        """Экспорт обратно в CSV: колонки совпадают с подсказками импортёра."""
        columns, rows = self.table(ir_revision)
        buffer = io.StringIO()
        writer = csv.DictWriter(buffer, fieldnames=columns, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
        content = buffer.getvalue()
        return ExportArtifact(format_id="csv.tabular", filename="export.csv", content=content,
                              sha256=hashlib.sha256(content.encode()).hexdigest(), media_type="text/csv")

    def loss_report(self, native_ref: str, ir_revision: str) -> LossReport:
        """Отчёт о потерях: ячейки сохранены целиком в payload строки."""
        columns, rows = self._rows(native_ref)
        empty = sum(1 for row in rows for column in columns if not row.get(column))
        return LossReport(adapter_id=self.id, native_ref=native_ref, ir_revision=ir_revision,
                          lossless=True, items=[], summary={"rows": len(rows), "columns": len(columns),
                                                            "empty_cells": empty},
                          notes=["Формулы и стили таблиц не являются семантикой и не переносятся."])


class CsvAdapter(TabularAdapter):
    """CSV/TSV: определение диалекта, кодировки, пустых ячеек."""

    spec = AdapterSpec(
        id="csv", version="1.0.0", formats=["csv.tabular"], standard_versions=["RFC 4180"],
        supported=["header", "delimiter", "encoding", "empty_cells", "cyrillic"],
        partial=["quoted_newlines"], unsupported=["merged_cells"],
        completeness=0.95, reverse_export="full", reasoning_profile=None,
    )

    def detect_format(self, src: SourceRef) -> DetectResult:
        """Определяет CSV по расширению и диалекту."""
        if not src.filename.lower().endswith((".csv", ".tsv", ".txt")):
            raise err("UOEE-E1001", format_id=src.filename)
        sample = decode_text(self.read_source(src))[:8192]
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        except csv.Error:
            dialect = csv.excel
        return DetectResult(format_id="csv.tabular", format_version="RFC 4180", confidence=0.9,
                            model_kind="information_model", evidence=[f"разделитель {dialect.delimiter!r}"])

    def _read(self, src: SourceRef) -> tuple[list[str], list[dict[str, str]]]:
        text = decode_text(self.read_source(src))
        try:
            dialect = csv.Sniffer().sniff(text[:8192], delimiters=",;\t|")
        except csv.Error:
            dialect = csv.excel
        rows = list(csv.reader(io.StringIO(text), dialect))
        if not rows:
            raise err("UOEE-E1004", filename=src.filename)
        columns = [column.strip() for column in rows[0]]
        records = [
            {columns[i]: (row[i].strip() if i < len(row) else "") for i in range(len(columns))}
            for row in rows[1:]
            if any(cell.strip() for cell in row)
        ]
        return columns, records

    def parse_native(self, src: SourceRef, opt: ParseOptions) -> ParseResult:
        """Сохраняет таблицу как JSON (строки + колонки)."""
        columns, rows = self._read(src)
        native_ref = f"csv-{src.sha256[:16]}"
        payload = json.dumps({"columns": columns, "rows": rows}, ensure_ascii=False).encode("utf-8")
        self.ctx.native.save(native_ref, adapter_id=self.id, format_id="csv.tabular", media="text/csv",
                             meta={"sha256": src.sha256, "rows": len(rows),
                                   "namespace": f"urn:uoee:csv:{src.sha256[:8]}"}, payload=payload)
        return ParseResult(native_model_ref=native_ref, elements_count=len(rows),
                           statements_count=len(rows) * max(1, len(columns)), unknown_constructs=[])


class XlsxAdapter(TabularAdapter):
    """XLSX: много листов, кириллица, пустые ячейки (openpyxl)."""

    format_id = "xlsx.tabular"
    profile = "xlsx.tabular"
    spec = AdapterSpec(
        id="xlsx", version="1.0.0", formats=["xlsx.tabular"], standard_versions=["OOXML SpreadsheetML"],
        supported=["multi_sheet", "cyrillic", "empty_cells", "types"],
        partial=["formulas"], unsupported=["charts", "macros"],
        completeness=0.9, reverse_export="partial", reasoning_profile=None,
    )

    def export_native(self, ir_revision: str, target_format: str) -> ExportArtifact:
        """Экспорт в настоящий XLSX: лист «Элементы» с колонками код/название/тип/родитель."""
        import base64

        from openpyxl import Workbook

        columns, rows = self.table(ir_revision)
        book = Workbook()
        sheet = book.active
        sheet.title = "Элементы"
        sheet.append(columns)
        for row in rows:
            sheet.append([row.get(column, "") for column in columns])
        sheet.freeze_panes = "A2"
        for index, column in enumerate(columns, start=1):
            sheet.column_dimensions[chr(64 + index)].width = max(14, min(48, len(column) + 12))
        buffer = io.BytesIO()
        book.save(buffer)
        payload = buffer.getvalue()
        return ExportArtifact(
            format_id="xlsx.tabular", filename="export.xlsx",
            content_b64=base64.b64encode(payload).decode("ascii"),
            sha256=hashlib.sha256(payload).hexdigest(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

    def detect_format(self, src: SourceRef) -> DetectResult:
        """Определяет XLSX по расширению."""
        if not src.filename.lower().endswith((".xlsx", ".xlsm")):
            raise err("UOEE-E1001", format_id=src.filename)
        return DetectResult(format_id="xlsx.tabular", format_version="OOXML", confidence=0.99,
                            model_kind="information_model", evidence=["расширение .xlsx"])

    def _sheets(self, src: SourceRef) -> dict[str, tuple[list[str], list[dict[str, str]]]]:
        from openpyxl import load_workbook

        workbook = load_workbook(io.BytesIO(self.read_source(src)), read_only=True, data_only=True)
        result: dict[str, tuple[list[str], list[dict[str, str]]]] = {}
        for sheet in workbook.worksheets:
            rows = list(sheet.iter_rows(values_only=True))
            if not rows:
                result[sheet.title] = ([], [])
                continue
            columns = [str(cell).strip() if cell is not None else f"col_{i}" for i, cell in enumerate(rows[0])]
            records = []
            for row in rows[1:]:
                if all(cell is None or str(cell).strip() == "" for cell in row):
                    continue
                records.append({columns[i]: ("" if i >= len(row) or row[i] is None else str(row[i]).strip())
                                for i in range(len(columns))})
            result[sheet.title] = (columns, records)
        return result

    def _read(self, src: SourceRef) -> tuple[list[str], list[dict[str, str]]]:
        sheets = self._sheets(src)
        first = next(iter(sheets.values()), ([], []))
        return first

    def inspect_source(self, src: SourceRef) -> InspectResult:
        """Осмотр: листы и строки."""
        sheets = self._sheets(src)
        total = sum(len(rows) for _columns, rows in sheets.values())
        return InspectResult(files=1, namespaces=list(sheets), estimated_elements=total,
                             dependencies=[], warnings=[])

    def parse_native(self, src: SourceRef, opt: ParseOptions) -> ParseResult:
        """Сохраняет все листы в native-модель."""
        sheets = self._sheets(src)
        native_ref = f"xlsx-{src.sha256[:16]}"
        payload = json.dumps({"sheets": {name: {"columns": columns, "rows": rows}
                                         for name, (columns, rows) in sheets.items()}},
                             ensure_ascii=False).encode("utf-8")
        total = sum(len(rows) for _columns, rows in sheets.values())
        self.ctx.native.save(native_ref, adapter_id=self.id, format_id="xlsx.tabular",
                             media="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             meta={"sha256": src.sha256, "sheets": len(sheets), "rows": total,
                                   "namespace": f"urn:uoee:xlsx:{src.sha256[:8]}"}, payload=payload)
        return ParseResult(native_model_ref=native_ref, elements_count=total,
                           statements_count=total * 2, unknown_constructs=[])

    def _rows(self, native_ref: str) -> tuple[list[str], list[dict[str, str]]]:
        record = self.ctx.native.load(native_ref)
        payload = json.loads(record.payload.decode("utf-8"))
        first = next(iter(payload.get("sheets", {}).values()), {"columns": [], "rows": []})
        return first["columns"], first["rows"]

    def project_to_ir(self, native_ref: str, profile: str) -> Iterator[RawObject | RawEdge]:
        """Проекция: лист → класс, строка → концепт, колонки → свойства."""
        record = self.ctx.native.load(native_ref)
        payload = json.loads(record.payload.decode("utf-8"))
        namespace = str(record.meta.get("namespace", "urn:uoee:xlsx"))
        for sheet_name, sheet in sorted(payload.get("sheets", {}).items()):
            sheet_iri = f"{namespace}#{sheet_name}"
            yield RawObject(canonical_type="Class", native_id=sheet_iri, native_type="worksheet",
                            payload={"iri": sheet_iri, "sheet": sheet_name, "rows": len(sheet["rows"])},
                            namespace_iri=namespace, preferred_label=sheet_name, signature=[sheet_iri],
                            native_locator=f"sheet:{sheet_name}")
            id_column = pick(sheet["columns"], ID_HINTS) or (sheet["columns"][0] if sheet["columns"] else None)
            label_column = pick(sheet["columns"], LABEL_HINTS) or id_column
            parent_column = pick(sheet["columns"], PARENT_HINTS)
            for column in sheet["columns"]:
                column_iri = f"{sheet_iri}#{column}"
                yield RawObject(canonical_type="DataProperty", native_id=column_iri, native_type="column",
                                payload=payload_property(column_iri, "data", range_=["string"]),
                                namespace_iri=namespace, preferred_label=column, signature=[column_iri],
                                native_locator=f"sheet:{sheet_name}/column:{column}")
            for index, row in enumerate(sheet["rows"], start=2):
                key = (row.get(id_column, "") if id_column else "") or f"row-{index}"
                row_iri = f"{sheet_iri}#{key}"
                yield RawObject(
                    canonical_type="Concept", native_id=row_iri, native_type="row",
                    payload={"iri": row_iri, "sheet": sheet_name, "row": row, "row_number": index,
                             "empty_cells": [c for c in sheet["columns"] if not row.get(c)]},
                    namespace_iri=namespace, preferred_label=row.get(label_column, "") or key,
                    annotations={"source_row": index}, signature=[row_iri, sheet_iri],
                    native_locator=f"sheet:{sheet_name}/row:{index}",
                )
                yield RawEdge(kind="inheritance", src=row_iri, dst=sheet_iri, native_predicate="worksheet",
                              interpretation="строка листа")
                if parent_column and row.get(parent_column):
                    yield RawEdge(kind="hierarchy", src=row_iri, dst=f"{sheet_iri}#{row[parent_column]}",
                                  native_predicate=parent_column, interpretation="родительская строка")

    def loss_report(self, native_ref: str, ir_revision: str) -> LossReport:
        """Отчёт о потерях XLSX: стили и формулы не переносятся (не семантика)."""
        record = self.ctx.native.load(native_ref)
        payload = json.loads(record.payload.decode("utf-8"))
        rows = sum(len(sheet["rows"]) for sheet in payload.get("sheets", {}).values())
        return LossReport(adapter_id=self.id, native_ref=native_ref, ir_revision=ir_revision,
                          lossless=True, items=[], summary={"sheets": len(payload.get("sheets", {})),
                                                            "rows": rows},
                          notes=["Стили, формулы и диаграммы не являются семантикой модели."])
