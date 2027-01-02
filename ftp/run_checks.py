#!/usr/bin/env python3
"""Single command gate for atlas.ftp/1.0: invariants + align + compose + demo."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ftp.certificate import write_outputs  # noqa: E402
from ftp.invariants import check_invariants  # noqa: E402


def main() -> int:
    inv = check_invariants()
    if not inv["ok"]:
        print("FTP CHECK FAILED · invariants: " + ", ".join(x["id"] for x in inv["checks"] if not x["ok"]))
        return 1
    cert = write_outputs()
    if cert["mismatches"] or not all(x["ok"] for x in cert["per_instance"]):
        print("FTP CHECK FAILED · certificate mismatch: " + repr(cert["mismatches"]))
        return 1
    suite = unittest.defaultTestLoader.discover(str(ROOT / "ftp" / "tests"), top_level_dir=str(ROOT))
    result = unittest.TextTestRunner(verbosity=0, stream=sys.stderr).run(suite)
    if not result.wasSuccessful():
        print("FTP CHECK FAILED · unit tests")
        return 1
    print(f"FTP CHECK PASSED · 11 invariants · {cert['summary']['questions']} questions · "
          f"{cert['summary']['conditional_vetoes']} conditional · {cert['summary']['strict_vetoes']} strict · "
          f"MR-2 {cert['summary']['mr2']}/{cert['summary']['instances'] - cert['summary']['rejected']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
