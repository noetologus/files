import unittest
from ftp.engine import compose


def p(pid, name="power", unit="kW", scale="min15"):
    return {"id": pid, "ports": [{"name": name, "unit": unit, "scale": scale, "role": "out"}]}


def q(pid, name="power", unit="kW", scale="min15"):
    return {"id": pid, "ports": [{"name": name, "unit": unit, "scale": scale, "role": "in"}]}


class ComposeTests(unittest.TestCase):
    def test_composed(self):
        self.assertEqual(compose(p("A"), q("B"))["status"], "COMPOSED")

    def test_unit_conflict_is_not_averaged(self):
        out = compose(p("A", unit="kW"), q("B", unit="kWh"))
        self.assertEqual(out["status"], "UNIT-CONFLICT")
        self.assertTrue(out["conflicts"])

    def test_scale_coarsening_needs_aggregate(self):
        out = compose(p("A", scale="min15"), q("B", scale="h"))
        self.assertEqual(out["status"], "SCALE-ADAPTER-REQUIRED")
        self.assertEqual(out["adapters"][0]["operator"], "AGGREGATE")

    def test_scale_finement_needs_project(self):
        out = compose(p("A", scale="h"), q("B", scale="min15"))
        self.assertEqual(out["adapters"][0]["operator"], "PROJECT")

    def test_no_coupling(self):
        self.assertEqual(compose(p("A", name="x"), q("B", name="y"))["status"], "NO-COUPLING")


if __name__ == "__main__":
    unittest.main()
