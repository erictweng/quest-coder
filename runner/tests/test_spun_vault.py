"""Region 2, the Spun Vault: lockpick budgets fail slow searches, the edge cases bite, references pass."""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.quest_runner_cli import budget_limit, budget_unit, case_budget  # noqa: E402
from runner.quest_runner import run_submission  # noqa: E402
from scripts.private_pack import generated_pack  # noqa: E402

SERVER = json.loads((ROOT / "content/server/spun-vault-binary-search.json").read_text())
BY_ID = {c["id"]: c for c in [*SERVER["quests"], SERVER["boss"]]}

SCAN = {
    "vault-keepers-ledger": "def find_chest(nums, target):\n    for i in range(len(nums)):\n        if nums[i] == target:\n            return i\n    return -1\n",
    "vault-find-the-seam": "def find_seam(nums):\n    for i in range(1, len(nums)):\n        if nums[i] < nums[i - 1]:\n            return i\n    return 0\n",
    "vault-smooth-stretch": "def next_half(nums, lo, hi, target):\n    mid = (lo + hi) // 2\n    for i in range(lo, hi + 1):\n        if nums[i] == target:\n            return 'found' if i == mid else ('left' if i < mid else 'right')\n",
    "boss-mimic-king": "class Solution:\n    def search(self, nums, target):\n        for i, v in enumerate(nums):\n            if v == target:\n                return i\n        return -1\n",
}
STRICT_TRAP = BY_ID["boss-mimic-king"]["solution"]["code"].replace("if nums[lo] <= nums[mid]:", "if nums[lo] < nums[mid]:")
TWO_PASS = """class Solution:
    def search(self, nums, target):
        lo, hi = 0, len(nums) - 1
        while lo < hi:
            mid = (lo + hi) // 2
            if nums[mid] > nums[hi]:
                lo = mid + 1
            else:
                hi = mid
        seam = lo
        lo, hi = (seam, len(nums) - 1) if nums[seam] <= target <= nums[-1] else (0, seam - 1)
        while lo <= hi:
            mid = (lo + hi) // 2
            if nums[mid] == target:
                return mid
            if nums[mid] < target:
                lo = mid + 1
            else:
                hi = mid - 1
        return -1
"""


class SpunVaultTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pack = generated_pack("spun-vault-binary-search")
        cls.challenges = {c["id"]: c for c in cls.pack["challenges"]}

    def grade(self, source: str, challenge_id: str):
        challenge = self.challenges[challenge_id]
        tests = challenge["tests"]["submit"]
        return run_submission(source, tests, quest_id=challenge_id, entrypoint=challenge["entrypoint"],
                              budget_limit=budget_limit(challenge, tests), budget_unit=budget_unit(challenge),
                              budget_for=case_budget(challenge), timeout_ms=2000, mode="submit")

    def test_every_quest_is_lockpick_budgeted_and_has_a_big_hidden_vault(self):
        for challenge_id, challenge in self.challenges.items():
            self.assertEqual(budget_unit(challenge), "array_open", challenge_id)
            self.assertTrue(any(len(t["input"]["nums"]) == 1000 for t in challenge["tests"]["submit"]), challenge_id)

    def test_references_pass_within_lockpicks(self):
        for challenge_id, item in BY_ID.items():
            with self.subTest(challenge_id):
                result = self.grade(item["solution"]["code"], challenge_id)
                self.assertTrue(result["passed"], [(c["status"], c["budget"]) for c in result["cases"] if not c["passed"]])

    def test_a_full_scan_runs_out_of_lockpicks(self):
        for challenge_id, source in SCAN.items():
            with self.subTest(challenge_id):
                result = self.grade(source, challenge_id)
                self.assertFalse(result["passed"])
                self.assertIn("over_budget", {c["status"] for c in result["cases"]})

    def test_run_basic_already_shows_a_scan_running_out(self):
        """12 chests, 10 lockpicks: scanning to a far chest or a forged number fails the public Run cases too."""
        for challenge_id, source in SCAN.items():
            challenge = self.challenges[challenge_id]
            tests = challenge["tests"]["run"]
            result = run_submission(source, tests, entrypoint=challenge["entrypoint"], budget_limit=budget_limit(challenge, tests),
                                    budget_unit="array_open", budget_for=case_budget(challenge), mode="run")
            with self.subTest(challenge_id):
                self.assertEqual(result["status"], "over_budget")

    def test_the_two_chest_trap_catches_a_strict_comparison(self):
        result = self.grade(STRICT_TRAP, "boss-mimic-king")
        self.assertFalse(result["passed"])
        self.assertIn("wrong_answer", {c["status"] for c in result["cases"]})

    def test_find_the_seam_then_search_also_fits(self):
        self.assertTrue(self.grade(TWO_PASS, "boss-mimic-king")["passed"])

    def test_smooth_stretch_answers_match_positions(self):
        for test in self.challenges["vault-smooth-stretch"]["tests"]["submit"]:
            i = test["input"]
            index, mid = i["nums"].index(i["target"]), (i["lo"] + i["hi"]) // 2
            self.assertTrue(i["lo"] <= index <= i["hi"])
            self.assertEqual(test["expected"], "found" if index == mid else ("left" if index < mid else "right"))

    def test_hard_coding_the_public_examples_fails_submit(self):
        hard = "class Solution:\n    def search(self, nums, target):\n        return {14: 1, 50: -1, 18: 9}.get(target, -1)\n"
        self.assertFalse(self.grade(hard, "boss-mimic-king")["passed"])


if __name__ == "__main__":
    unittest.main()
