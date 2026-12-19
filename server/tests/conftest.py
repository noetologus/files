import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server"))

_DATA = tempfile.mkdtemp(prefix="mathesis-test-")
os.environ["MATHESIS_DATA"] = _DATA
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_DATA) / 'test.db'}"
os.environ["MATHESIS_SAVE_RUNS"] = "1"
