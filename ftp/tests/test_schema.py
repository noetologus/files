import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class SchemaShapeTests(unittest.TestCase):
    def test_schema_and_registry_shape(self):
        schema = json.loads((ROOT / "ftp/schema/atlas.ftp-1.0.json").read_text())
        registry = json.loads((ROOT / "ftp/atlas.ftp-1.0.json").read_text())
        self.assertEqual(schema["$id"], "atlas.ftp/1.0")
        self.assertEqual(registry["basis"], "PB/2.0")
        self.assertEqual(registry["version"], "FTP/1.0")
        self.assertEqual(len(registry["atoms"]), 76)
        self.assertEqual(len(registry["patterns"]), 20)
        self.assertEqual(len(registry["operators"]), 12)
        for atom in registry["atoms"]:
            for key in ("id", "type", "unit", "scale", "q"):
                self.assertIn(key, atom)
        for pattern in registry["patterns"]:
            for key in ("id", "l", "lens", "requires", "provides", "premises", "vetoes", "operators", "ports", "status"):
                self.assertIn(key, pattern)


if __name__ == "__main__":
    unittest.main()
