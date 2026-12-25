"""Защита источника до разбора: XXE, удалённые контексты, внешние ссылки (§15.3).

Проверки работают на байтах и не зависят от парсера: даже если библиотека
захочет раскрыть сущность, до неё дело не дойдёт.
"""
from __future__ import annotations

import re

from backend.core.errors import err

XML_HEAD = re.compile(rb"<!(?:DOCTYPE|ENTITY)\b", re.IGNORECASE)
EXTERNAL_ENTITY = re.compile(rb"<!ENTITY\s+\S+\s+(?:SYSTEM|PUBLIC)\b", re.IGNORECASE)
REMOTE_CONTEXT = re.compile(rb'"@context"\s*:\s*"(?:https?|ftp)://', re.IGNORECASE)
REMOTE_CONTEXT_LIST = re.compile(rb'"@context"\s*:\s*\[\s*"(?:https?|ftp)://', re.IGNORECASE)
def assert_no_xxe(data: bytes, filename: str) -> None:
    """Запрещает DOCTYPE и внешние сущности в XML-источниках."""
    if not data.lstrip().startswith(b"<"):
        return
    head = data[:65536]
    if EXTERNAL_ENTITY.search(head) or XML_HEAD.search(head):
        raise err("UOEE-E4004", entity=_entity_name(head) or "DOCTYPE")


def _entity_name(head: bytes) -> str:
    match = re.search(rb"<!ENTITY\s+(\S+)", head, re.IGNORECASE)
    return match.group(1).decode("utf-8", "replace") if match else ""


def assert_no_remote_context(data: bytes, filename: str) -> None:
    """Запрещает удалённый JSON-LD контекст: сеть в воркере выключена."""
    if not data.lstrip().startswith((b"{", b"[")):
        return
    head = data[:262144]
    for pattern in (REMOTE_CONTEXT, REMOTE_CONTEXT_LIST):
        match = pattern.search(head)
        if match:
            raise err("UOEE-E4006", url=_url_after(head, match.start()))


def _url_after(head: bytes, position: int) -> str:
    match = re.search(rb"(?:https?|ftp)://[^\"'\]\s]+", head[position:])
    return match.group(0).decode("utf-8", "replace") if match else "remote"


def guard_source(data: bytes, filename: str) -> list[str]:
    """Применяет все проверки источника; возвращает список сработавших правил."""
    applied: list[str] = []
    if data.lstrip().startswith(b"<"):
        assert_no_xxe(data, filename)
        applied.append("xxe")
    elif data.lstrip().startswith((b"{", b"[")):
        assert_no_remote_context(data, filename)
        applied.append("remote_context")
    return applied
