import unittest
from ftp.invariants import check_invariants


class InvariantTests(unittest.TestCase):
    def test_all_invariants(self):
        result = check_invariants()
        self.assertTrue(result["ok"], [x for x in result["checks"] if not x["ok"]])
        self.assertEqual(result["counts"]["atoms"], 76)
        self.assertEqual(result["counts"]["patterns"], 20)
        self.assertEqual(result["counts"]["operators"], 12)


if __name__ == "__main__":
    unittest.main()
