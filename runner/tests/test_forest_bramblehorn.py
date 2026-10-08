"""Forest of Patience LeetCode ladder: Pip (LC 509), Ulla (LC 1137), Mallow (LC 746), then Old Bramblehorn (LC 70).

Graded by real execution on a freshly generated pack. Pip's plain recursion is allowed to pass (n <= 30 on purpose);
Ulla's and Mallow's lessons are memoization, enforced by a per-case call budget: recounting without a ledger stops
early with `repeated_work` on Submit while the same code still passes Run. Recursion itself cannot be enforced (a loop
is also correct); the grader checks answers, the budget checks repeated work.
"""
from __future__ import annotations

import json
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.quest_runner import run_challenge, run_submission  # noqa: E402
from scripts.private_pack import FOREST_SLUG, generated_pack, region_bytes  # noqa: E402

SERVER = json.loads((ROOT / "content/server/forest-of-patience-climbing-stairs.json").read_text())
PUBLIC = json.loads((ROOT / "content/public/forest-of-patience-climbing-stairs.json").read_text())
BY_ID = {c["id"]: c for c in [*SERVER["quests"], SERVER["boss"]]}
TIME_LIMIT_MS = SERVER["runtime"]["timeLimitMs"]

PIP, ULLA, MALLOW, BOSS = "patience-pip-nests", "patience-ulla-moths", "patience-mallow-thorns", "boss-old-bramblehorn"
FIB_NAIVE = "class Solution:\n    def fib(self, n):\n        if n <= 1:\n            return n\n        return self.fib(n - 1) + self.fib(n - 2)\n"
FIB_LOOP = "class Solution:\n    def fib(self, n):\n        a, b = 0, 1\n        for _ in range(n):\n            a, b = b, a + b\n        return a\n"
FIB_NO_ZERO = "class Solution:\n    def fib(self, n):\n        if n <= 2:\n            return 1\n        return self.fib(n - 1) + self.fib(n - 2)\n"
TRIB_FORGETFUL = ("class Solution:\n    def tribonacci(self, n):\n        if n == 0:\n            return 0\n        if n <= 2:\n            return 1\n"
                  "        return self.tribonacci(n - 1) + self.tribonacci(n - 2) + self.tribonacci(n - 3)\n")
TRIB_MEMO_ARG = ("class Solution:\n    def tribonacci(self, n, memo=None):\n        if memo is None:\n            memo = {0: 0, 1: 1, 2: 1}\n"
                 "        if n not in memo:\n            memo[n] = self.tribonacci(n - 1, memo) + self.tribonacci(n - 2, memo) + self.tribonacci(n - 3, memo)\n"
                 "        return memo[n]\n")
TRIB_LOOP = "class Solution:\n    def tribonacci(self, n):\n        t = [0, 1, 1]\n        for _ in range(n):\n            t = [t[1], t[2], t[0] + t[1] + t[2]]\n        return t[0]\n"
TRIB_BAD_BASE = TRIB_MEMO_ARG.replace("{0: 0, 1: 1, 2: 1}", "{0: 0, 1: 1, 2: 2}")
STAIRS_NAIVE = ("class Solution:\n    def minCostClimbingStairs(self, cost):\n        def reach(i):\n            if i < 2:\n                return 0\n"
                "            return min(reach(i - 1) + cost[i - 1], reach(i - 2) + cost[i - 2])\n        return reach(len(cost))\n")
STAIRS_MEMO = ("class Solution:\n    def minCostClimbingStairs(self, cost):\n        memo = {}\n        def reach(i):\n            if i < 2:\n                return 0\n"
               "            if i not in memo:\n                memo[i] = min(reach(i - 1) + cost[i - 1], reach(i - 2) + cost[i - 2])\n            return memo[i]\n"
               "        return reach(len(cost))\n")
# Top-down from the bottom (LeetCode's other common shape): f(i) = cost[i] + min(f(i + 1), f(i + 2)).
STAIRS_MEMO_UP = ("class Solution:\n    def minCostClimbingStairs(self, cost):\n        memo = {}\n        def f(i):\n            if i >= len(cost):\n                return 0\n"
                  "            if i not in memo:\n                memo[i] = cost[i] + min(f(i + 1), f(i + 2))\n            return memo[i]\n        return min(f(0), f(1))\n")
STAIRS_TWO_MARKS = ("class Solution:\n    def minCostClimbingStairs(self, cost):\n        a, b = 0, 0\n        for i in range(2, len(cost) + 1):\n"
                    "            a, b = b, min(b + cost[i - 1], a + cost[i - 2])\n        return b\n")
# Greedy "always step onto the cheaper next step" is the near miss: right on [4, 9, 2], wrong on [10, 15, 20].
STAIRS_GREEDY = ("class Solution:\n    def minCostClimbingStairs(self, cost):\n        i = 0 if cost[0] <= cost[1] else 1\n        total = 0\n"
                 "        while i < len(cost):\n            total += cost[i]\n            if i + 2 >= len(cost):\n                break\n"
                 "            i = i + 1 if cost[i + 1] <= cost[i + 2] else i + 2\n        return total\n")
HARDCODED = {
    PIP: "class Solution:\n    def fib(self, n):\n        return {4: 3, 0: 0, 6: 8}.get(n, 0)\n",
    ULLA: "class Solution:\n    def tribonacci(self, n):\n        return {4: 4, 0: 0, 7: 24}.get(n, 0)\n",
    MALLOW: "class Solution:\n    def minCostClimbingStairs(self, cost):\n        return {3: 6 if cost[0] == 4 else 15, 10: 6}.get(len(cost), 0)\n",
}


class ForestLadderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pack = generated_pack(FOREST_SLUG)
        cls.challenges = {c["id"]: c for c in cls.pack["challenges"]}

    def grade(self, source: str, challenge_id: str, mode: str = "submit"):
        challenge = self.challenges[challenge_id]
        tests = challenge["tests"][mode]
        replay = next(case for case in tests if case["id"] == challenge["tests"]["replayCaseId"])
        return run_challenge(source, challenge, SERVER["runtime"], tests, replay_test=replay, mode=mode, isolate=False, total_budget_ms=20_000)

    def test_ids_signatures_chain_rewards_and_unchanged_boss(self):
        self.assertEqual([q["id"] for q in SERVER["quests"]], [PIP, ULLA, MALLOW])
        self.assertEqual([q["entrypoint"] for q in SERVER["quests"]], ["Solution().fib", "Solution().tribonacci", "Solution().minCostClimbingStairs"])
        self.assertEqual([q["title"] for q in SERVER["quests"]], ["Quest 1: Pip's Nests", "Quest 2: Ulla's Lantern Moths", "Quest 3: Mallow's Thorn Steps"])
        self.assertEqual([q["unlock"]["requiresQuestIds"] for q in SERVER["quests"]], [[], [PIP], [ULLA]])
        self.assertEqual(SERVER["boss"]["unlock"]["requiresQuestIds"], [PIP, ULLA, MALLOW])
        self.assertEqual(SERVER["boss"]["title"], "Boss: Old Bramblehorn")
        self.assertEqual(SERVER["boss"]["entrypoint"], "Solution().climbStairs")
        self.assertEqual(SERVER["boss"]["budget"], {"enabled": True, "unit": "call", "absoluteLimit": 10000, "failureMode": "hard_fail"})
        self.assertEqual([q["rewards"] for q in SERVER["quests"]], [{"xp": 15, "gold": 5}, {"xp": 30, "gold": 10}, {"xp": 45, "gold": 15}])
        self.assertEqual(SERVER["boss"]["rewards"], {"xp": 210, "gold": 70, "shards": 1})
        self.assertIn("I was going to do that.", SERVER["story"]["victoryText"])
        for q in SERVER["quests"]:
            self.assertTrue(q["starterCode"].startswith("class Solution:\n    def "), q["id"])
            self.assertTrue(q["starterCode"].rstrip().endswith("pass"), q["id"])
            # LeetCode number as a reference only; the wording is ours.
            self.assertIn("Inspired by LeetCode", q["problem"]["statement"])
        text = json.dumps(SERVER)
        for word in ("acorn", "root_paths", "root_row", "neon", "Flash Jump"):
            self.assertNotIn(word, text)
        # The public pack never carries references or hidden cases.
        public = json.dumps(PUBLIC)
        for q in [*SERVER["quests"], SERVER["boss"]]:
            self.assertNotIn(json.dumps(q["solution"]["code"]), public)

    def test_card_example_is_the_first_run_case(self):
        # Eric 2026-10-08: the question card's Example is one easy case that Run basic also checks.
        for q in SERVER["quests"]:
            method = q["entrypoint"].split(".")[-1]
            first = q["tests"]["run"][0]
            example = q["problem"]["examples"][0]
            self.assertEqual(example["input"], f"{method}({list(first['input'].values())[0]})", q["id"])
            self.assertEqual(example["output"], json.dumps(first["expected"]), q["id"])
        self.assertEqual([q["problem"]["examples"][0]["input"] for q in SERVER["quests"]], ["fib(4)", "tribonacci(4)", "minCostClimbingStairs([4, 9, 2])"])

    def test_every_reference_passes_submit_with_margin(self):
        # Mallow's 500-step staircases: every counted read of `cost` snapshots the tracked list variables (`cost`, `dp`),
        # so the runner's own bookkeeping is O(len) per read (~0.1 s untraced, ~0.4-0.6 s with the call budget on a
        # loaded machine). That is the runner's cost, not the player's; keep a 2x margin there, 4x everywhere else.
        for challenge_id, item in BY_ID.items():
            with self.subTest(challenge_id):
                started = time.monotonic()
                result = self.grade(item["solution"]["code"], challenge_id)
                self.assertTrue(result["passed"], result["status"])
                margin = 2 if challenge_id == MALLOW else 4
                self.assertLess(max(case["summary"]["durationMs"] for case in result["cases"]), TIME_LIMIT_MS / margin, challenge_id)
                self.assertLess(time.monotonic() - started, 8)

    def test_pip_plain_recursion_passes_month_30_and_a_loop_passes_too(self):
        months = [case["input"]["n"] for case in self.challenges[PIP]["tests"]["submit"]]
        self.assertIn(30, months)
        self.assertFalse(self.challenges[PIP]["budget"]["enabled"])
        for source in (FIB_NAIVE, FIB_LOOP):
            result = self.grade(source, PIP)
            self.assertTrue(result["passed"], result["status"])
        # A wrong base case is caught on the public Run cases (month 0).
        wrong = self.grade(FIB_NO_ZERO, PIP, mode="run")
        self.assertFalse(wrong["passed"])
        self.assertEqual(wrong["status"], "wrong_answer")

    def test_ulla_without_a_ledger_passes_run_but_stops_with_repeated_work_on_submit(self):
        self.assertTrue(self.grade(TRIB_FORGETFUL, ULLA, mode="run")["passed"])
        started = time.monotonic()
        result = self.grade(TRIB_FORGETFUL, ULLA)
        self.assertLess(time.monotonic() - started, 4, "the call budget stops it long before the time guard")
        self.assertFalse(result["passed"])
        self.assertEqual(result["status"], "repeated_work")
        failed = next(case for case in result["cases"] if case["status"] != "passed")
        self.assertEqual(failed["status"], "repeated_work")
        self.assertEqual(failed["error"]["limit"], 1000)
        self.assertRegex(failed["error"]["repeatedCall"], r"^tribonacci\(\d+\)$")
        self.assertGreater(failed["error"]["repeatedCount"], 1)
        for source in (BY_ID[ULLA]["solution"]["code"], TRIB_MEMO_ARG, TRIB_LOOP):
            self.assertTrue(self.grade(source, ULLA)["passed"])
        bad = self.grade(TRIB_BAD_BASE, ULLA, mode="run")
        self.assertFalse(bad["passed"])
        self.assertEqual(bad["status"], "wrong_answer")

    def test_mallow_without_marks_stops_with_repeated_work_and_memo_styles_reach_500_steps(self):
        stairs = [case["input"]["cost"] for case in self.challenges[MALLOW]["tests"]["submit"]]
        self.assertEqual(max(len(cost) for cost in stairs), 500)
        self.assertTrue(self.grade(STAIRS_NAIVE, MALLOW, mode="run")["passed"])
        result = self.grade(STAIRS_NAIVE, MALLOW)
        self.assertFalse(result["passed"])
        self.assertEqual(result["status"], "repeated_work")
        for source in (BY_ID[MALLOW]["solution"]["code"], STAIRS_MEMO, STAIRS_MEMO_UP, STAIRS_TWO_MARKS):
            graded = self.grade(source, MALLOW)
            self.assertTrue(graded["passed"], graded["status"])
        greedy = self.grade(STAIRS_GREEDY, MALLOW, mode="run")
        self.assertFalse(greedy["passed"])
        self.assertEqual(greedy["status"], "wrong_answer")

    def test_boss_naive_recursion_still_stops_with_repeated_work(self):
        naive = "class Solution:\n    def climbStairs(self, n):\n        if n <= 2:\n            return n\n        return self.climbStairs(n - 1) + self.climbStairs(n - 2)\n"
        self.assertTrue(self.grade(naive, BOSS, mode="run")["passed"])
        self.assertEqual(self.grade(naive, BOSS)["status"], "repeated_work")

    def test_hard_coding_the_public_examples_fails_submit(self):
        for challenge_id, source in HARDCODED.items():
            with self.subTest(challenge_id):
                self.assertTrue(self.grade(source, challenge_id, mode="run")["passed"])
                self.assertFalse(self.grade(source, challenge_id)["passed"])

    def test_untouched_starter_code_fails(self):
        for challenge_id, item in BY_ID.items():
            with self.subTest(challenge_id):
                self.assertFalse(self.grade(item["starterCode"], challenge_id)["passed"])

    def test_hidden_cases_rise_so_a_wrong_answer_replays_the_smallest(self):
        for challenge_id, key in ((PIP, lambda c: c["n"]), (ULLA, lambda c: c["n"]), (MALLOW, lambda c: len(c["cost"]))):
            tests = self.challenges[challenge_id]["tests"]
            hidden = [key(case["input"]) for case in tests["submit"][len(tests["run"]):]]
            self.assertEqual(len(hidden), 8, challenge_id)
            self.assertEqual(hidden, sorted(hidden), challenge_id)

    def test_replay_cases_are_short_and_the_region_file_stays_small(self):
        for challenge_id, item in BY_ID.items():
            case = item["tests"]["run"][-1]
            result = run_submission(item["solution"]["code"], [case], quest_id=challenge_id, entrypoint=item["entrypoint"], mode="run", replay_test=case)
            self.assertLessEqual(len(result["replay"]["events"]), 120, challenge_id)
        self.assertLess(len(region_bytes(self.pack)), 24 * 1024)


if __name__ == "__main__":
    unittest.main()
