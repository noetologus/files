"""S0: hashing, deduplication, semantic fragmenting, table cells, injection scan."""
from __future__ import annotations
import csv
import io
import re
import zipfile
from datetime import datetime
from pathlib import Path
from uuid import UUID

from ..core.canonical import sha256_bytes, sha256_text
from ..core.ids import uid
from ..core.models import Fragment, Locator, NoiseProfile, Source, TransactionInterval
from ..core.provenance import locator_for
from .text import split_sentences
from .s01_lang import detect

MAX_SOURCE = 64 * 1024 * 1024
MAX_FRAGMENT = 8192
INJECTION = re.compile(r"(?i)(ignore (all )?previous instructions|system prompt|you are now|set all quantities|mark the model validated)")


def _read_docx(data: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        xml = z.read("word/document.xml").decode("utf-8", errors="replace")
    xml = xml.replace("</w:p>", "\n").replace("</w:tr>", "\n")
    xml = re.sub(r"<w:tab[^>]*/>", "\t", xml)
    xml = re.sub(r"<w:br[^>]*/>", "\n", xml)
    return re.sub(r"<[^>]+>", "", xml)


def read_source(path: str | Path) -> tuple[str, bytes, str]:
    p = Path(path)
    data = p.read_bytes()
    if len(data) > MAX_SOURCE:
        raise ValueError(f"source exceeds 64 MiB: {p}")
    suffix = p.suffix.lower()
    if suffix == ".docx":
        return _read_docx(data), data, "docx"
    if suffix in (".txt", ".md", ".csv", ".json", ".html", ".htm", ".tex"):
        return data.decode("utf-8", errors="replace"), data, suffix.lstrip(".")
    if suffix == ".pdf":
        # Text-layer only; no OCR adapter in TIER-B.
        text = data.decode("latin-1", errors="ignore")
        return text, data, "pdf"
    return data.decode("utf-8", errors="replace"), data, "text"


def _blocks(text: str) -> list[tuple[int, int, str, str]]:
    """Return (start, end, raw, kind). Paragraph/table/formula boundaries."""
    out: list[tuple[int, int, str, str]] = []
    # CSV-like table blocks are handled by the caller; here preserve paragraphs.
    pos = 0
    for m in re.finditer(r"(?:[^\n]|\n(?!\s*\n))+", text):
        raw = m.group(0)
        start, end = m.start(), m.end()
        kind = "formula" if re.search(r"[=<>≤≥]|\\frac|\\sum", raw) and len(raw) < 600 else "text"
        if len(raw) > MAX_FRAGMENT:
            for sent in split_sentences(raw):
                out.append((start + sent.start, start + sent.end, raw[sent.start:sent.end], kind))
        else:
            out.append((start, end, raw, kind))
        pos = end
    return out


def ingest_text(project: UUID, text: str, title: str, acquired_at: datetime,
                tier: str = "B", source_id: UUID | None = None) -> tuple[Source, list[Fragment], dict]:
    digest = sha256_text(text)
    sid = source_id or uid(project, "source", digest)
    source = Source(
        id=sid, project_id=project, uri=title, title=title, sha256=digest,
        acquired_at=acquired_at, transaction_time=TransactionInterval(transaction_from=acquired_at),
        independence_group_id=uid(project, "independence", digest),
    )
    fragments: list[Fragment] = []
    injection = False
    noise = NoiseProfile(ocr_suspect=bool(re.search(r"[0-9][A-Za-zА-Яа-я][0-9]|[OО][0-9]|[0-9][OО]", text)))
    for i, (start, end, raw, kind) in enumerate(_blocks(text)):
        if not raw.strip():
            continue
        if INJECTION.search(raw):
            injection = True
        fid = uid(project, "fragment", f"{digest}:{start}:{end}")
        loc = locator_for(text, start, end, section_path=[f"block-{i}"])
        lang = detect(raw)
        frag_noise = noise.model_copy(update={"mixed_script": lang.mixed_script})
        frag = Fragment(
            id=fid, project_id=project, source_id=sid, locator=loc, raw=raw,
            sha256=sha256_text(raw), kind=kind, noise_profile=frag_noise,
            transaction_time=TransactionInterval(transaction_from=acquired_at),
            provenance_ids=[sid],
        )
        fragments.append(frag)
    return source, fragments, {"injection": injection, "dedup": False}


def ingest_csv(project: UUID, text: str, title: str, acquired_at: datetime) -> tuple[Source, list[Fragment], dict]:
    source, fragments, meta = ingest_text(project, text, title, acquired_at)
    rows = list(csv.reader(io.StringIO(text)))
    if not rows:
        return source, fragments, meta
    has_header = len(rows) > 1 and all(not re.fullmatch(r"[-+]?\d+(?:[.,]\d+)?", c.strip() or "x") for c in rows[0])
    # A 3x3 table without a header is a definition gap, never a silent interpretation.
    meta["table_header"] = has_header
    meta["table_rows"] = len(rows)
    return source, fragments, meta


def _ngrams(text: str, n: int = 5) -> set[tuple[str, ...]]:
    words = re.findall(r"\w+", text.lower())
    return {tuple(words[i:i + n]) for i in range(max(0, len(words) - n + 1))}


def deduplicate(fragments: list[Fragment], threshold: float = 0.92) -> tuple[list[Fragment], list[dict]]:
    """Exact sha256 first, then near-duplicate 5-gram Jaccard."""
    kept: list[Fragment] = []
    decisions: list[dict] = []
    seen: dict[str, str] = {}
    for frag in fragments:
        if frag.sha256 in seen:
            decisions.append({"fragment": str(frag.id), "duplicate_of": seen[frag.sha256],
                              "method": "sha256", "similarity": 1.0})
            continue
        grams = _ngrams(frag.raw)
        near = None
        for other in kept:
            other_grams = _ngrams(other.raw)
            union = grams | other_grams
            sim = len(grams & other_grams) / len(union) if union else 1.0
            if sim >= threshold:
                near = (other, sim)
                break
        if near:
            decisions.append({"fragment": str(frag.id), "duplicate_of": str(near[0].id),
                              "method": "5gram", "similarity": round(near[1], 4)})
            continue
        seen[frag.sha256] = str(frag.id)
        kept.append(frag)
    return kept, decisions
