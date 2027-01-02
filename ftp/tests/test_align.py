import unittest
from ftp.engine import UNKNOWN, TRUE, align, ev3, load_fixture, load_registry, pattern_index


class AlignTests(unittest.TestCase):
    def setUp(self):
        self.r = load_registry()
        self.p = pattern_index(self.r)
        self.f = load_fixture()

    def test_missing_is_unknown_not_false(self):
        self.assertIs(ev3("has(gap_mask)", {}), UNKNOWN)

    def test_true_claim_fires_veto(self):
        inst = {"atoms": {"gap_mask": {"present": True, "resolution": "aggregate_only"}}, "claims": {}}
        self.assertIs(ev3("has(gap_mask) && gap_mask.resolution=='aggregate_only'", inst), TRUE)

    def test_unknown_is_conditional(self):
        inst = {"atoms": {"gap_mask": True}, "claims": {}}
        self.assertIs(ev3("has(gap_mask) && gap_mask.resolution=='aggregate_only'", inst), UNKNOWN)

    def test_demo_questions_are_addressed(self):
        cert = load_fixture()["instances"][0]
        v = align(cert, self.p[cert["pattern"]])
        self.assertEqual(v["status"], "UNDERDETERMINED")
        self.assertEqual([q["atom_id"] for q in v["questions"]], ["gap_mask", "calendar_features", "holdout_split"])

    def test_emergence_forces_aggregation(self):
        cert = self.f["instances"][0]
        v = align(cert, self.p[cert["pattern"]])
        self.assertEqual([x["patternId"] for x in v["forced"]], ["FP.AGGREGATION.CORRELATED"])
        self.assertEqual(len(v["forced"][0]["questions"]), 2)

    def test_rejected_is_not_aligned(self):
        self.assertTrue(self.f["instances"][-1]["rejected"])


if __name__ == "__main__":
    unittest.main()
