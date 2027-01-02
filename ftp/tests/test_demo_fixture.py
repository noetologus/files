import unittest
from ftp.certificate import run_demo


class DemoCertificateTests(unittest.TestCase):
    def test_expected_demo_vector(self):
        c = run_demo()
        self.assertEqual(c["summary"]["questions"], 40)
        self.assertEqual(c["summary"]["strict_vetoes"], 0)
        self.assertEqual(c["summary"]["conditional_vetoes"], 6)
        self.assertEqual(c["summary"]["mr2"], 0)
        self.assertEqual(c["summary"]["rejected"], 1)
        self.assertEqual(c["summary"]["llm_calls"], 0)
        self.assertFalse(c["mismatches"], c["mismatches"])
        self.assertTrue(all(x["ok"] for x in c["per_instance"]), c["per_instance"])


if __name__ == "__main__":
    unittest.main()
