#!/usr/bin/env python3
"""R1.4: write a per-document policy delta between two trees.

    # in the baseline worktree
    git worktree add /tmp/base <rev>
    cd /tmp/base && python3 tools/policy-delta.py dump --out /tmp/base.json --rev <rev>
    # in the current tree
    python3 tools/policy-delta.py dump --out /tmp/current.json --rev HEAD
    python3 tools/policy-delta.py diff /tmp/base.json /tmp/current.json \
        --out artifacts/corpus/policy_delta.json

The diff records which documents moved, in which direction and with which
entities; `manual_review` lists the ten a reviewer must read first.
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from s2m_atlas.eval.policy_delta import main  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(main())
