"""FastAPI entry point for the optional Mathesis deep-analysis backend."""
from __future__ import annotations

import hashlib
import json
import time
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import desc, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from . import db as database
from . import enrich as deep_enrich
from . import library, mathcheck, mathesis_node
from .config import get_settings
from .models import AnalysisRun, BankRecord, Feedback
from .schemas import AnalyzeRequest, BankCreate, FeedbackCreate, ValidateRequest


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    settings.ensure_dirs()
    database.init_db()
    yield


settings = get_settings()
app = FastAPI(
    title="Mathesis Deep Analysis",
    version=settings.api_version,
    description="Optional multilingual NLP and symbolic verification layer for the offline Mathesis stand.",
    lifespan=lifespan,
)
origins = list(settings.cors_origins)
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


def _bank_from_report(report: dict | None) -> dict | None:
    if not isinstance(report, dict):
        return None
    phases = report.get("phases") or {}
    model = phases.get("model") or {}
    equations = model.get("equations") or {}
    return equations.get("bank")


def _checksum(bank: dict) -> str:
    payload = json.dumps(bank, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _save(session: Session, *, text: str, report: dict | None, bank: dict | None,
          deep: dict, diagnostics: list, lang: str, mode: str, client_version: str | None,
          latency_ms: float) -> tuple[str, str | None]:
    run = AnalysisRun(
        text_hash=deep_enrich.text_hash(text), text=text, lang=lang, mode=mode,
        client_version=client_version, report=report, bank=bank, deep=deep,
        diagnostics=diagnostics, latency_ms=latency_ms,
    )
    session.add(run)
    session.flush()
    bank_id = None
    if bank:
        checksum = _checksum(bank)
        existing = session.scalar(select(BankRecord).where(BankRecord.checksum == checksum))
        if existing is None:
            existing = BankRecord(checksum=checksum, schema=str(bank.get("schema") or "u3ve.bank/1.1"),
                                  payload=bank, run_id=run.id)
            session.add(existing)
            session.flush()
        bank_id = existing.id
    session.commit()
    return run.id, bank_id


@app.get("/api/version")
def version() -> dict:
    return {
        "name": "Mathesis Deep Analysis",
        "version": settings.api_version,
        "contract": "u3ve.bank/1.1",
        "offline_first": True,
        "languages": ["ru", "nl", "en"],
    }


@app.get("/api/health")
def health() -> dict:
    ok, error = database.db_ok()
    status = library.status()
    return {
        "ok": ok,
        "api_version": settings.api_version,
        "database": {"ok": ok, "error": error, **status["database"]},
        "library": status["library"],
        "models": status["models"],
        "node": status["node"],
        "packages": status["packages"],
    }


@app.get("/api/library/status")
def library_status() -> dict:
    return library.status()


@app.post("/api/analyze")
async def analyze(request: AnalyzeRequest, session: Session = Depends(database.get_session)) -> dict:
    started = time.perf_counter()
    text = request.text.strip()
    report, bank = request.report, request.bank
    source = "client"
    if report is None and bank is None:
        try:
            result = await mathesis_node.analyze(text, request.depth)
        except mathesis_node.NodeUnavailable as exc:
            raise HTTPException(status_code=503, detail={
                "code": "node.unavailable",
                "message": str(exc),
                "hint": "Install Node and run from the repository root, or send report/bank from the browser.",
            }) from exc
        report, bank = result.get("report"), result.get("bank")
        source = "node"
    if bank is None:
        bank = _bank_from_report(report)
    enriched = deep_enrich.enrich(text, report, bank, request.lang, request.max_tokens)
    latency = round((time.perf_counter() - started) * 1000, 1)
    run_id = bank_id = None
    saved = False
    save_error = ""
    should_save = settings.save_runs if request.save is None else request.save
    if should_save:
        try:
            run_id, bank_id = _save(
                session, text=text, report=report, bank=bank, deep=enriched["deep"],
                diagnostics=enriched["validation"].get("diagnostics", []),
                lang=enriched["lang"] or "auto", mode=request.depth,
                client_version=request.client_version, latency_ms=latency,
            )
            saved = True
        except SQLAlchemyError as exc:
            session.rollback()
            save_error = str(exc)
    return {
        "ok": enriched["ok"],
        "source": source,
        "run_id": run_id,
        "bank_id": bank_id,
        "saved": saved,
        "save_error": save_error,
        "lang": enriched["lang"],
        "model": enriched["model"],
        "report": report,
        "bank": bank,
        "deep": enriched["deep"],
        "validation": enriched["validation"],
        "summary": enriched["summary"],
        "latency_ms": latency,
    }


@app.post("/api/enrich")
async def enrich_only(request: AnalyzeRequest, session: Session = Depends(database.get_session)) -> dict:
    if request.report is None and request.bank is None:
        raise HTTPException(status_code=422, detail="report or bank is required for /api/enrich")
    return await analyze(request, session)


@app.post("/api/validate")
def validate(request: ValidateRequest) -> dict:
    return mathcheck.validate_bank(request.bank)


@app.post("/api/banks")
def create_bank(request: BankCreate, session: Session = Depends(database.get_session)) -> dict:
    checksum = _checksum(request.bank)
    existing = session.scalar(select(BankRecord).where(BankRecord.checksum == checksum))
    if existing is not None:
        return {"ok": True, "id": existing.id, "checksum": checksum, "created": False}
    record = BankRecord(checksum=checksum, schema=str(request.bank.get("schema") or "u3ve.bank/1.1"),
                        payload=request.bank)
    session.add(record)
    session.commit()
    return {"ok": True, "id": record.id, "checksum": checksum, "created": True}


@app.get("/api/banks/{bank_id}")
def get_bank(bank_id: str, session: Session = Depends(database.get_session)) -> dict:
    record = session.get(BankRecord, bank_id)
    if record is None:
        raise HTTPException(status_code=404, detail="bank not found")
    return {"ok": True, "id": record.id, "checksum": record.checksum,
            "schema": record.schema, "bank": record.payload,
            "created_at": record.created_at.isoformat() if record.created_at else None}


@app.get("/api/runs")
def runs(limit: int = Query(default=20, ge=1, le=200),
         session: Session = Depends(database.get_session)) -> dict:
    rows = session.scalars(select(AnalysisRun).order_by(desc(AnalysisRun.created_at)).limit(limit)).all()
    return {
        "ok": True,
        "items": [{
            "id": row.id,
            "created_at": row.created_at.isoformat() if isinstance(row.created_at, datetime) else row.created_at,
            "lang": row.lang, "mode": row.mode, "latency_ms": row.latency_ms,
            "text_preview": (row.text or "")[:240],
            "terms": len((row.bank or {}).get("symbols") or {}),
            "equations": len((row.bank or {}).get("equations") or []),
        } for row in rows],
    }


@app.post("/api/feedback")
def feedback(request: FeedbackCreate, session: Session = Depends(database.get_session)) -> dict:
    row = Feedback(run_id=request.run_id, rating=request.rating, notes=request.notes,
                   corrected_bank=request.corrected_bank)
    session.add(row)
    session.commit()
    return {"ok": True, "id": row.id}


if __name__ == "__main__":  # pragma: no cover
    import uvicorn
    uvicorn.run("mathesis_api.app:app", host="127.0.0.1", port=8000, reload=False)
