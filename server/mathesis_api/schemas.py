"""Request contracts for the public API."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

Lang = Literal["auto", "ru", "nl", "en"]
Depth = Literal["standard", "strict"]


class AnalyzeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=200_000)
    lang: Lang = "auto"
    depth: Depth = "standard"
    report: dict[str, Any] | None = None
    bank: dict[str, Any] | None = None
    save: bool | None = None
    client_version: str | None = Field(default=None, max_length=64)
    max_tokens: int = Field(default=2500, ge=100, le=10000)


class ValidateRequest(BaseModel):
    bank: dict[str, Any]
    save: bool = False


class BankCreate(BaseModel):
    bank: dict[str, Any]
    text: str = ""
    lang: Lang = "auto"


class FeedbackCreate(BaseModel):
    run_id: str | None = None
    rating: int = Field(default=0, ge=-1, le=5)
    notes: str = Field(default="", max_length=8000)
    corrected_bank: dict[str, Any] | None = None
