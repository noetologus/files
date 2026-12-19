from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_prompt_injection_does_not_change_state():
    from s2m_atlas.app.pipeline import analyze_texts
    from s2m_atlas.eval import fixtures as F
    pkg = analyze_texts("adv", [("x", F.F16)])
    assert any(d.get("security_events") for d in pkg.diagnostics)


def test_malformed_bank_is_rejected():
    from s2m_atlas.core.handoff import validate_payload
    from s2m_atlas.core.errors import S2MError
    try:
        validate_payload("bank", {"schema": "broken"})
    except S2MError as exc:
        assert exc.code == "H-05"
    else:
        raise AssertionError("malformed bank was accepted")


def test_forbidden_reads_are_absent():
    import subprocess, sys
    proc = subprocess.run([sys.executable, "tools/gates/anti-fixture.py"], cwd=ROOT, capture_output=True, text=True)
    assert proc.returncode == 0
    assert json.loads(proc.stdout)["violations"] == 0
