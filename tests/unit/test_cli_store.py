"""The CLI and the project store: every subcommand, every error path.

The gate and lab subcommands run the whole gate suite, so they are exercised by
`python -m s2m_atlas gates` and not here.  Everything else runs against a
temporary `S2M_HOME`, which is the same code path the shell uses.
"""
from __future__ import annotations

import json

import pytest

from s2m_atlas.app import cli, store
from s2m_atlas.core.errors import S2MError

TEXT = "Насос подаёт воду в резервуар. Давление воды 4 бар.\n"


@pytest.fixture()
def home(tmp_path, monkeypatch):
    root = tmp_path / "home"
    root.mkdir()
    monkeypatch.setattr(store, "ROOT", root)
    return root


def _ingest(home, tmp_path, name="demo"):
    source = tmp_path / "doc.txt"
    source.write_text(TEXT, encoding="utf-8")
    return store.ingest(name, [source])


def test_ingest_stores_one_entry_per_digest(home, tmp_path):
    result = _ingest(home, tmp_path)
    assert result["added"] and result["project"] == "demo"
    again = store.ingest("demo", [tmp_path / "doc.txt"])
    assert again["added"] == [] and again["total"] == result["total"]


def test_ingest_reads_a_directory(home, tmp_path):
    folder = tmp_path / "docs"
    folder.mkdir()
    (folder / "a.txt").write_text("Цех выпускает изделия.\n", encoding="utf-8")
    (folder / "b.txt").write_text("Склад хранит изделия.\n", encoding="utf-8")
    result = store.ingest("dir", [folder])
    assert len(result["added"]) == 2


def test_ingest_rejects_a_missing_file(home, tmp_path):
    with pytest.raises(S2MError) as exc:
        store.ingest("demo", [tmp_path / "absent.txt"])
    assert exc.value.code == "E-UNREADABLE"


def test_run_saves_a_package_and_verify_accepts_it(home, tmp_path):
    _ingest(home, tmp_path)
    pkg = store.run("demo", tier="B")
    assert pkg.fragments and pkg.quantities
    assert (home / "demo" / "package.json").is_file()
    result = store.verify(store.load_package("demo"))
    assert result["ok"] is True
    assert {c["gate"] for c in result["checks"]} >= {"provenance", "references", "arity"}


def test_run_without_sources_is_refused(home):
    with pytest.raises(S2MError) as exc:
        store.run("empty")
    assert exc.value.code == "E-UNREADABLE"


def test_load_package_without_run_is_refused(home):
    with pytest.raises(S2MError) as exc:
        store.load_package("absent")
    assert exc.value.code == "E-REF"


def test_verify_reports_each_defect(home):
    package = {"manifest": {"project": "x"},
               "fragments": [{"id": "f1", "raw": "abc", "locator": {"start": 5, "end": 2}}],
               "evidences": [{"id": "e1", "fragment_id": "f-absent"}],
               "frames": [{"id": "fr1", "arity": 2, "participants": ["a"]}],
               "formulas": [{"id": "fo1", "filters": {"passed": False}, "rejected_reason": "units"}]}
    result = store.verify(package)
    assert result["ok"] is False
    by_gate = {c["gate"]: c for c in result["checks"]}
    assert by_gate["provenance"]["bad"]
    assert by_gate["references"]["missing"]
    assert by_gate["arity"]["bad"] == ["fr1"]
    assert by_gate["formula_filters"]["rejected"][0]["reason"] == "units"


def test_cli_ingest_run_verify_gaps(home, tmp_path, capsys):
    source = tmp_path / "doc.txt"
    source.write_text(TEXT, encoding="utf-8")
    assert cli.main(["ingest", str(source), "--project", "demo"]) == 0
    capsys.readouterr()
    assert cli.main(["run", "--project", "demo"]) == 0
    summary = json.loads(capsys.readouterr().out)
    assert summary["project"] == "demo" and summary["frontier"]
    assert cli.main(["verify", "--project", "demo"]) == 0
    assert json.loads(capsys.readouterr().out)["ok"] is True
    assert cli.main(["gaps", "--project", "demo"]) == 0
    assert "gaps" in json.loads(capsys.readouterr().out)


def test_cli_report_writes_every_format(home, tmp_path, capsys):
    _ingest(home, tmp_path)
    store.run("demo")
    for fmt, suffix in (("md", ".md"), ("json", ".json"), ("html", ".html")):
        out = tmp_path / f"report{suffix}"
        assert cli.main(["report", "--project", "demo", "--format", fmt,
                         "--out", str(out)]) == 0
        assert out.read_text(encoding="utf-8")
    assert cli.main(["report", "--project", "demo"]) == 0
    assert capsys.readouterr().out.strip()


def test_cli_audit_passes_on_the_tree(capsys):
    assert cli.main(["audit"]) == 0
    assert json.loads(capsys.readouterr().out)["ok"] is True


def test_cli_turns_an_error_into_one_line_json(capsys):
    assert cli.main(["run", "--project", "absent"]) == 1
    payload = json.loads(capsys.readouterr().err)
    assert payload["code"] == "E-UNREADABLE"


def test_cli_requires_a_subcommand():
    with pytest.raises(SystemExit):
        cli.main([])


def test_cli_gates_and_accept_format_a_result(monkeypatch, capsys):
    # The gate suite itself is covered by its own gate; here the CLI formatting
    # is under test, so the runner is replaced by a synthetic result.
    fake = {"checks": [{"id": "G-1", "gate": "syntax", "ok": True},
                       {"id": "G-2", "gate": "layering", "ok": True,
                        "status": "SKIP", "skip": "playwright absent"},
                       {"id": "G-30", "gate": "golden+Wilson", "ok": True,
                        "detail": {"documents": 400, "strata": 16, "run_id": "abc",
                                   "human_verification": "N/A"}}],
            "passed": 2, "skipped": 1, "failed": 0, "total": 3, "ok": True}
    monkeypatch.setattr(cli.gates, "run_all", lambda fast=False: fake)
    assert cli.main(["gates", "--fast"]) == 0
    out = capsys.readouterr().out
    assert "[PASS] syntax" in out and "[SKIP] layering (playwright absent)" in out
    assert "gates: 2 passed, 1 skipped, 0 failed, 3 total" in out
    assert cli.main(["accept"]) == 0
    card = json.loads(capsys.readouterr().out)
    assert card["structural_gates"] == "PASS" and card["production_ready"] is False
    assert "400 authored documents" in card["golden_corpus"]
    assert card["human_gate"] == "N/A"

    failed = {**fake, "ok": False, "failed": 1}
    monkeypatch.setattr(cli.gates, "run_all", lambda fast=False: failed)
    assert cli.main(["gates"]) == 1
    assert cli.main(["accept"]) == 1


def test_cli_lab_reports_every_config(monkeypatch, capsys):
    fake = {"checks": [], "passed": 52, "skipped": 0, "failed": 0, "total": 52, "ok": True}
    monkeypatch.setattr(cli.gates, "run_all", lambda fast=False: fake)
    assert cli.main(["lab", "--config", "A"]) == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["requested"] == "A"
    assert payload["lab"]["A"]["status"] == "SKIP"
    assert payload["lab"]["B"]["mode"] == "offline-local"
    assert payload["lab"]["C"]["mode"] == "offline-hybrid-simulated"
    assert payload["lab"]["D"]["gates_passed"] == 52


def test_cli_turns_a_missing_file_into_one_line_json(monkeypatch, capsys):
    def boom(_args):
        raise FileNotFoundError("absent.txt")

    monkeypatch.setattr(cli, "_cmd_gaps", boom)
    assert cli.main(["gaps", "--project", "x"]) == 1
    assert json.loads(capsys.readouterr().err)["code"] == "E-UNREADABLE"
