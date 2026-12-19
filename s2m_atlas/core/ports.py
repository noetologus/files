"""Ports keep the core free of I/O, clocks, seed providers and providers."""
from __future__ import annotations
from datetime import datetime
from typing import Protocol


class Clock(Protocol):
    def now(self) -> datetime: ...


class Seed(Protocol):
    def value(self) -> int: ...


class Morphology(Protocol):
    def analyse(self, token: str, lang: str) -> dict: ...


class LLMProvider(Protocol):
    def complete(self, request: dict) -> dict: ...
