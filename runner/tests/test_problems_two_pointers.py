"""Problem set · Two Pointers (problems-two-pointers): LeetCode 11, Container With Most Water, on the real runner path.

The first problem ported from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at c8ed347: Royce's wording, his checks as
the hidden cases. The pack is freshly generated with scripts/private_pack.py, validated like the mounted pack, and
graded in isolated workers under the whole-Submit deadline (TOTAL_BUDGET_MS).
"""
from __future__ import annotations

import json
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.private_pack import ALLOWED_PACKS, validate_private_bundle  # noqa: E402
from runner.quest_runner import run_challenge  # noqa: E402
from runner.quest_runner_cli import TOTAL_BUDGET_MS  # noqa: E402
from scripts.hidden_cases.problems_two_pointers import brute_force  # noqa: E402
from scripts.private_pack import check_region_size, generated_pack  # noqa: E402

SLUG = "problems-two-pointers"
ID = "lc-11-container-with-most-water"
FIXTURE = ROOT / "runner/tests/fixtures/non-production-private-pack.json"
SERVER = json.loads((ROOT / f"content/server/{SLUG}.json").read_text())
PUBLIC = json.loads((ROOT / f"content/public/{SLUG}.json").read_text())
QUEST = SERVER["quests"][0]
HEAD = "class Solution:\n    def maxArea(self, height: List[int]) -> int:\n"
BRUTE_FORCE = HEAD + """        best = 0
        for i in range(len(height)):
            for j in range(i + 1, len(height)):
                best = max(best, min(height[i], height[j]) * (j - i))
        return best
"""
WRONG = {
    # pylearn's "usual mistake": move the taller line instead of the shorter one.
    "moves_the_taller_line": QUEST["solution"]["code"].replace("height[left] < height[right]", "height[left] > height[right]"),
    # pylearn's other usual mistake: the two tallest lines always win.
    "two_tallest_win": HEAD + """        order = sorted(range(len(height)), key=lambda i: height[i])
        a, b = order[-1], order[-2]
        return min(height[a], height[b]) * abs(a - b)
""",
    # Right answer, O(n^2): runs out of time on the large hidden input.
    "brute_force_too_slow": BRUTE_FORCE,
}


class ProblemsTwoPointersPackTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pack = generated_pack(SLUG)
        validate_private_bundle(cls.pack)
        cls.challenge = cls.pack["challenges"][0]

    def grade(self, source: str, mode: str = "submit"):
        tests = self.challenge["tests"][mode]
        replay = next(t for t in self.challenge["tests"]["submit"] if t["id"] == self.challenge["tests"]["replayCaseId"])
        started = time.perf_counter()
        result = run_challenge(source, self.challenge, self.pack["runtime"], tests, replay_test=replay, mode=mode, isolate=True, total_budget_ms=TOTAL_BUDGET_MS)
        return result, time.perf_counter() - started

    def test_pack_shape_and_pylearn_credit(self):
        self.assertEqual(SERVER["problemSet"], {"category": "Two Pointers"})
        for key in ("boss", "story", "island", "hashbury", "review"):
            self.assertNotIn(key, SERVER)
        self.assertEqual(ALLOWED_PACKS[SLUG], frozenset({ID}))
        self.assertEqual(QUEST["entrypoint"], "Solution().maxArea")
        self.assertEqual(QUEST["starterCode"], HEAD + "        pass\n")
        self.assertEqual((QUEST["leetcode"]["number"], QUEST["leetcode"]["slug"], QUEST["leetcode"]["difficulty"]), (11, "container-with-most-water", "Medium"))
        self.assertIn("Royce Kim (pylearn)", SERVER["metadata"]["authors"])
        self.assertIn("MIT", SERVER["metadata"]["sourceInspiredBy"])

    def test_public_projection_drops_solution_and_hint_text(self):
        quest = PUBLIC["quests"][0]
        self.assertNotIn("solution", quest)
        self.assertTrue(all(set(h) == {"id", "cost"} for h in quest["hints"]))
        self.assertNotIn(QUEST["solution"]["code"], json.dumps(PUBLIC))

    def test_every_expected_value_matches_the_brute_force_oracle(self):
        for case in self.challenge["tests"]["submit"]:
            height = case["input"]["height"]
            self.assertTrue(2 <= len(height) <= 100_000 and all(0 <= h <= 10_000 for h in height), case["id"])
            if len(height) <= 1_000:
                self.assertEqual(brute_force(height), case["expected"], case["id"])
        self.assertEqual(len(self.challenge["tests"]["submit"]), 11)  # 3 public + 8 hidden
        check_region_size(self.pack)

    def test_reference_passes_submit_and_run_within_the_runner_budget(self):
        result, seconds = self.grade(QUEST["solution"]["code"])
        self.assertTrue(result["passed"], [(c["caseId"], c["status"], c.get("error")) for c in result["cases"] if c["status"] != "passed"])
        self.assertLess(seconds, TOTAL_BUDGET_MS / 1000 * 0.6, f"took {seconds:.2f}s")
        self.assertLess(len(json.dumps(result)), 500_000)
        print(f"\n  reference: Submit {seconds:.2f}s, {len(self.challenge['tests']['submit'])} cases, {len(json.dumps(result))} bytes", file=sys.stderr)
        self.assertTrue(self.grade(QUEST["solution"]["code"], mode="run")[0]["passed"])

    def test_plausible_wrong_answers_fail_submit(self):
        for name, source in WRONG.items():
            with self.subTest(name=name):
                result, seconds = self.grade(source)
                self.assertFalse(result["passed"], name)
                self.assertLess(len(json.dumps(result)), 900_000, name)
                self.assertLess(seconds, TOTAL_BUDGET_MS / 1000, name)
                failed = [(c["caseId"], c["status"]) for c in result["cases"] if c["status"] != "passed"]
                print(f"\n  {name}: {seconds:.2f}s, failed {failed}", file=sys.stderr)

    def test_ci_fixture_holds_only_the_public_run_cases(self):
        fixture = next(p for p in json.loads(FIXTURE.read_text())["packs"] if p["slug"] == SLUG)
        (challenge,) = fixture["challenges"]
        self.assertEqual(challenge["tests"]["run"], QUEST["tests"]["run"])
        self.assertEqual(challenge["tests"]["submit"], QUEST["tests"]["run"])
        self.assertEqual(challenge["signature"], QUEST["signature"])


if __name__ == "__main__":
    unittest.main()
