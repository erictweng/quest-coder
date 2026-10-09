"""scripts/audit_runner_verdicts.py picks its "type twin" variants from the public answers' exact kinds."""
from __future__ import annotations

import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("audit_runner_verdicts", ROOT / "scripts/audit_runner_verdicts.py")
audit = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(audit)


def challenge(*answers, signature="f(x) -> int"):
    return {
        "entrypoint": "f",
        "signature": signature,
        "solution": {"code": "def f(x):\n    return x\n"},
        "starterCode": "def f(x):\n    pass\n",
        "tests": {"run": [{"id": f"c{i}", "input": {"x": a}, "expected": a} for i, a in enumerate(answers)]},
    }


class TwinSelection(unittest.TestCase):
    def test_only_zero_and_one_answers_get_the_bool_twin(self):
        names = set(audit.variants(challenge(1)))
        self.assertIn("int_as_bool_when_0_1", names)
        self.assertIn("int_as_float", names)
        self.assertTrue({"int_as_bool_when_0_1", "int_as_float"} <= set(audit.variants(challenge(0, 1, 1))))

    def test_other_ints_or_bools_do_not(self):
        for answers in ((0, 2), (1, 7), (True, 1), (True, False)):
            with self.subTest(answers=answers):
                self.assertNotIn("int_as_bool_when_0_1", audit.variants(challenge(*answers)))
        self.assertIn("bool_as_int", audit.variants(challenge(True, False)))
        self.assertNotIn("int_as_float", audit.variants(challenge(True, False)))

    def test_the_real_pack_that_qualifies(self):
        pack = json.loads((ROOT / "content/server/tutorial-island-picky-dragon.json").read_text())
        quest = next(q for q in pack["quests"] if q["id"] == "dragon-chests-wanted")
        self.assertEqual([case["expected"] for case in quest["tests"]["run"]], [1])
        self.assertIn("int_as_bool_when_0_1", audit.variants(quest))


if __name__ == "__main__":
    unittest.main()
