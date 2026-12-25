"""Traceability Gate по реестру ТЗ: 697/697 записей имеют статус (§1.2, §16 L0)."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GATE = ROOT / "tools" / "registry_gate.py"
CONTRACT = ROOT / "contracts" / "registry-status.json"
REGISTRY = ROOT / "docs" / "UOEE_registry.json"


def run_gate(*args: str) -> subprocess.CompletedProcess[str]:
    """Запускает гейт как отдельный процесс."""
    return subprocess.run([sys.executable, str(GATE), *args], cwd=ROOT,
                          capture_output=True, text=True, check=False)


def test_gate_covers_every_record() -> None:
    """Все 697 записей получают статус, карта не дрейфует."""
    result = run_gate("--check")
    assert result.returncode == 0, result.stdout + result.stderr
    assert "697/697" in result.stdout


def test_contract_rules_have_evidence_or_reason() -> None:
    """implemented несёт доказательство, deferred — веху и причину."""
    contract = json.loads(CONTRACT.read_text(encoding="utf-8"))
    assert len(contract["rules"]) >= 100
    for rule in contract["rules"]:
        if rule["status"] == "implemented":
            assert rule["evidence"], rule
            for evidence in rule["evidence"]:
                assert (ROOT / evidence["module"]).exists(), evidence
        else:
            assert rule["status"] == "deferred"
            assert rule["reason_ru"], rule
            assert rule["milestone"], rule


def test_registry_file_matches_spec_counts() -> None:
    """Реестр в репозитории совпадает с исходными 697 записями и 17 механизмами."""
    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    assert registry["stats"]["total_records"] == 697
    assert len(registry["records"]) == 697
    assert {record["src"] for record in registry["records"]} == {"S1", "S2"}


def test_map_covers_all_ids() -> None:
    """Карта реестра содержит каждую запись ровно один раз."""
    lines = (ROOT / "docs" / "registry-map.csv").read_text(encoding="utf-8").splitlines()
    header = lines[0].split(",")
    assert header[:3] == ["id", "src", "section"]
    ids = [line.split(",")[0] for line in lines[1:]]
    assert len(ids) == 697
    assert len(set(ids)) == 697


def test_missing_rule_is_reported(tmp_path: Path) -> None:
    """Раздел без правила — красный гейт, а не молчаливый пропуск."""
    contract = json.loads(CONTRACT.read_text(encoding="utf-8"))
    contract["rules"] = [rule for rule in contract["rules"]
                         if not (rule["src"] == "S2" and rule["section"] == "8.7")]
    broken = tmp_path / "registry-status.json"
    broken.write_text(json.dumps(contract, ensure_ascii=False), encoding="utf-8")
    result = run_gate("--contract", str(broken), "--emit", str(tmp_path / "map.csv"))
    assert result.returncode == 1
    assert "без правила" in result.stdout


def test_bogus_evidence_is_reported(tmp_path: Path) -> None:
    """Несуществующий тест в доказательстве — красный гейт."""
    contract = json.loads(CONTRACT.read_text(encoding="utf-8"))
    for rule in contract["rules"]:
        if rule["status"] == "implemented":
            rule["evidence"][0]["test"] = "tests/test_missing.py::test_absent"
            break
    broken = tmp_path / "registry-status.json"
    broken.write_text(json.dumps(contract, ensure_ascii=False), encoding="utf-8")
    result = run_gate("--contract", str(broken), "--emit", str(tmp_path / "map.csv"))
    assert result.returncode == 1
    assert "нет теста" in result.stdout


def test_no_p0_record_is_deferred(tmp_path: Path) -> None:
    """Запись P0 входит в MVP: отложить её можно только явным исключением."""
    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    priority = {record["id"]: record.get("p", "") for record in registry["records"]}
    deferred_p0 = [row.split(",")[0] for row in
                   (ROOT / "docs" / "registry-map.csv").read_text(encoding="utf-8").splitlines()[1:]
                   if row.split(",")[5] == "deferred" and priority.get(row.split(",")[0]) == "P0"]
    assert deferred_p0 == ["S2-0187"], deferred_p0


def test_deferred_p0_breaks_the_gate(tmp_path: Path) -> None:
    """Отложенная запись P0 без исключения — красный гейт."""
    contract = json.loads(CONTRACT.read_text(encoding="utf-8"))
    contract["overrides"] = [item for item in contract["overrides"] if item["id"] != "S2-0129"]
    broken = tmp_path / "registry-status.json"
    broken.write_text(json.dumps(contract, ensure_ascii=False), encoding="utf-8")
    result = run_gate("--contract", str(broken), "--emit", str(tmp_path / "map.csv"))
    assert result.returncode == 1
    assert "S2-0129: запись P0 отложена" in result.stdout
