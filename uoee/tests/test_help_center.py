"""Help Center §26.3: девять разделов, подстановка глоссария и клавиш, поиск."""
from __future__ import annotations

import json
from pathlib import Path

CONTRACTS = Path(__file__).resolve().parents[1] / "contracts"


def test_center_has_nine_sections(client) -> None:  # noqa: ANN001 - фикстура pytest
    """API отдаёт ровно девять разделов с непустым содержимым."""
    response = client.get("/api/v1/help/center")
    assert response.status_code == 200
    payload = response.json()
    assert [section["id"] for section in payload["sections"]] == [
        "quickstart", "scenarios", "operations", "glossary", "formats",
        "validation", "shortcuts", "faq", "limits"]
    for section in payload["sections"]:
        assert section["items"], section["id"]
        assert section["title_ru"] and section["title_en"]


def test_glossary_and_shortcuts_are_injected(client) -> None:  # noqa: ANN001
    """Глоссарий и клавиши приходят из контрактов, а не дублируются в тексте."""
    payload = client.get("/api/v1/help/center").json()
    glossary_contract = json.loads((CONTRACTS / "glossary.json").read_text(encoding="utf-8"))
    keymap = json.loads((CONTRACTS / "keymap.json").read_text(encoding="utf-8"))
    sections = {section["id"]: section for section in payload["sections"]}
    assert sections["glossary"]["count"] == len(glossary_contract["terms"])
    assert sections["shortcuts"]["count"] == len(keymap["shortcuts"]) == 20
    combos = {item["title_ru"] for item in sections["shortcuts"]["items"]}
    assert "Ctrl+K" in combos and "F1" in combos and "Ctrl+S" in combos


def test_center_search_filters_sections(client) -> None:  # noqa: ANN001
    """Поиск по справке сужает разделы и не ломает счётчики."""
    payload = client.get("/api/v1/help/center", params={"q": "извлеч"}).json()
    sections = {section["id"]: section for section in payload["sections"]}
    assert sections["faq"]["count"] < 32
    assert all(sections[sid]["count"] == len(sections[sid]["items"])
               for sid in sections)


def test_center_actions_exist_in_contract() -> None:
    """Каждая кнопка раздела ведёт к действию из контракта — мёртвых кнопок нет."""
    center = json.loads((CONTRACTS / "help-center.json").read_text(encoding="utf-8"))
    actions = json.loads((CONTRACTS / "ui-actions.json").read_text(encoding="utf-8"))["actions"]
    used = {item["act"] for section in center["sections"]
            for item in section["items"] if item.get("act")}
    assert used
    assert used <= set(actions)
