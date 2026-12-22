from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_cli_gates_entrypoint_is_importable():
    import subprocess, sys
    proc = subprocess.run([sys.executable, "-m", "s2m_atlas.cli", "--help"], cwd=ROOT, capture_output=True, text=True)
    assert proc.returncode == 0, proc.stderr


def test_standalone_artifacts_have_no_remote_sources():
    for name in ("u3ve-standalone.html", "u3ve-synthesis-standalone.html",
                 "u3ve-mathesis-standalone.html", "u3ve-nexus-standalone.html",
                 "u3ve-solver-standalone.html", "u3ve-solver-plus-standalone.html"):
        text = (ROOT / name).read_text(encoding="utf-8")
        assert not re.search(r'(?:src|href)="https?://', text), name
