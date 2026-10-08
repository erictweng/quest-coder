"""Call budget (`budget.unit: "call"`): too much repeated work stops a case early with its own status.

The Forest boss (LC 70 Climbing Stairs, n <= 45) turns it on: memo, loop and bottom-up answers use at most ~90 calls,
naive recursion needs about 2.3 billion calls at n = 45 and is stopped at the limit instead of running into the 2 s
wall-time guard. Plain wrong answers, real infinite loops and missing base cases keep their old statuses.
"""
from __future__ import annotations

import json
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.private_pack import PrivatePackError, validate_private_pack  # noqa: E402
from runner.quest_runner import (  # noqa: E402
    DEFAULT_CALL_BUDGET,
    TRACKED_NAMES,
    budget_limit,
    budget_unit,
    execute_case,
    run_challenge,
    run_submission,
)
from runner.service.app import redact_hidden_cases  # noqa: E402
from scripts.private_pack import FOREST_SLUG, generated_pack  # noqa: E402

SERVER = json.loads((ROOT / "content/server/forest-of-patience-climbing-stairs.json").read_text())
PUBLIC = json.loads((ROOT / "content/public/forest-of-patience-climbing-stairs.json").read_text())
BOSS_ID = "boss-old-bramblehorn"
LIMIT = 10_000
M = "class Solution:\n    def climbStairs(self, n: int) -> int:\n"

REFERENCES = {
    "pack reference (two-value loop)": SERVER["boss"]["solution"]["code"],
    "bottom-up list": M + "        dp = [1] * (n + 1)\n        for i in range(2, n + 1):\n            dp[i] = dp[i - 1] + dp[i - 2]\n        return dp[n]\n",
    "memo helper": M + "        memo = {}\n        def ways(k):\n            if k <= 1:\n                return 1\n            if k in memo:\n                return memo[k]\n            memo[k] = ways(k - 1) + ways(k - 2)\n            return memo[k]\n        return ways(n)\n",
    "memo method": "class Solution:\n    def climbStairs(self, n, memo=None):\n        if memo is None:\n            memo = {}\n        if n <= 2:\n            return n\n        if n not in memo:\n            memo[n] = self.climbStairs(n - 1, memo) + self.climbStairs(n - 2, memo)\n        return memo[n]\n",
}
NAIVE = "class Solution:\n    def climbStairs(self, n: int) -> int:\n        if n <= 2:\n            return n\n        return self.climbStairs(n - 1) + self.climbStairs(n - 2)\n"
NAIVE_HELPER = M + "        def ways(k):\n            if k <= 1:\n                return 1\n            return ways(k - 1) + ways(k - 2)\n        return ways(n)\n"
WRONG_FAST = M + "        return n\n"
INFINITE_LOOP = M + "        steps = 1\n        while steps > 0:\n            steps += 1\n"
NO_BASE_CASE = M + "        return self.climbStairs(n - 1) + self.climbStairs(n - 2)\n"
SWALLOWS_THE_STOP = M + "        def ways(k):\n            if k <= 1:\n                return 1\n            try:\n                return ways(k - 1) + ways(k - 2)\n            except:\n                return 0\n        return ways(n)\n"


def naive_calls(n: int) -> int:
    """Calls NAIVE makes for n (base n <= 2): 2·F(n) - 1."""
    a, b = 1, 1  # F(1), F(2)
    for _ in range(n - 2):
        a, b = b, a + b
    return 2 * (b if n >= 2 else 1) - 1


class CallBudgetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pack = generated_pack(FOREST_SLUG)
        cls.boss = next(c for c in cls.pack["challenges"] if c["id"] == BOSS_ID)

    def grade(self, source: str, mode: str = "submit", isolate: bool = False):
        tests = self.boss["tests"][mode]
        replay = next(case for case in tests if case["id"] == self.boss["tests"]["replayCaseId"])
        return run_challenge(source, self.boss, SERVER["runtime"], tests, replay_test=replay, mode=mode, isolate=isolate, total_budget_ms=5_500)

    def test_the_boss_has_a_call_budget_and_the_quests_keep_theirs(self):
        self.assertEqual(SERVER["boss"]["budget"], {"enabled": True, "unit": "call", "absoluteLimit": LIMIT, "failureMode": "hard_fail"})
        self.assertEqual(PUBLIC["boss"]["budget"], SERVER["boss"]["budget"])
        self.assertEqual(self.boss["budget"], SERVER["boss"]["budget"])
        budgets = {quest["id"]: quest["budget"] for quest in SERVER["quests"]}
        self.assertEqual(budgets["patience-pip-nests"], {"enabled": False, "unit": "line_step", "failureMode": "hard_fail"})
        # The Forest ladder's memo lessons (Ulla 1137, Mallow 746) use the same call budget; see test_forest_bramblehorn.
        self.assertEqual(budgets["patience-ulla-moths"]["unit"], "call")
        self.assertEqual(budgets["patience-mallow-thorns"]["unit"], "call")
        self.assertEqual(budget_unit(self.boss), "call")
        self.assertEqual(budget_limit(self.boss, self.boss["tests"]["submit"]), LIMIT)
        self.assertEqual(budget_limit({"budget": {"enabled": True, "unit": "call"}}, []), DEFAULT_CALL_BUDGET)
        self.assertIsNone(budget_limit({"budget": {"enabled": False, "unit": "call", "absoluteLimit": 5}}, []))
        self.assertIn({"n": 45}, [case["input"] for case in self.boss["tests"]["submit"]])

    def test_memo_loop_and_bottom_up_pass_every_case_with_large_headroom(self):
        for name, source in REFERENCES.items():
            with self.subTest(name):
                result = self.grade(source)
                self.assertTrue(result["passed"], (result["status"], [c["error"] for c in result["cases"]]))
                used = max(case["budget"]["used"] for case in result["cases"])
                # At most ~90 calls at n = 45: more than 100x below the limit.
                self.assertLessEqual(used * 100, LIMIT, (name, used))
                for case in result["cases"]:
                    self.assertEqual(case["budget"]["unit"], "call")
                    self.assertFalse(case["budget"]["exceeded"])
                self.assertTrue(self.grade(source, mode="run")["passed"])
        # Every n the boss allows, not just the drawn cases.
        for name, source in REFERENCES.items():
            worst = max(execute_case(source, {"n": n}, entrypoint="Solution().climbStairs", trace=False, timeout_ms=2000, max_events=3000, call_limit=LIMIT)["callCount"] for n in range(1, 46))
            self.assertLessEqual(worst, 90, name)

    def test_naive_recursion_passes_run_but_submit_stops_early_with_repeated_work(self):
        self.assertTrue(self.grade(NAIVE, mode="run")["passed"])
        self.assertGreater(naive_calls(45), 2_000_000_000)  # what n = 45 would really cost
        self.assertEqual(naive_calls(19), 8_361)
        started = time.monotonic()
        result = self.grade(NAIVE)
        elapsed = time.monotonic() - started
        self.assertFalse(result["passed"])
        self.assertEqual(result["status"], "repeated_work")
        # Stopped by the call count, far before the 2 s wall-time guard (which took ~4.4 s before).
        self.assertLess(elapsed, 2.0)
        failing = [case for case in result["cases"] if case["status"] == "repeated_work"]
        self.assertIn(45, [self.boss["tests"]["submit"][result["cases"].index(case)]["input"]["n"] for case in failing])
        for case in failing:
            n = self.boss["tests"]["submit"][result["cases"].index(case)]["input"]["n"]
            self.assertGreater(naive_calls(n), LIMIT, n)
            self.assertEqual(case["budget"], {"enabled": True, "limit": LIMIT, "used": LIMIT + 1, "unit": "call", "exceeded": True})
            error = case["error"]
            self.assertEqual((error["calls"], error["limit"]), (LIMIT + 1, LIMIT))
            self.assertRegex(error["repeatedCall"], r"^climbStairs\([12]\)$")
            self.assertGreater(error["repeatedCount"], 1_000)
            self.assertIn(f"was worked out {error['repeatedCount']:,} times", error["message"])
            self.assertIn("stopped after 10,001 calls (limit 10,000)", error["message"])
        for case in result["cases"]:
            if case["status"] == "passed":
                n = self.boss["tests"]["submit"][result["cases"].index(case)]["input"]["n"]
                self.assertLessEqual(naive_calls(n), LIMIT, n)
                self.assertEqual(case["budget"]["used"], naive_calls(n))
        # A failed Submit replays the first failing case, which stops the same way.
        self.assertEqual(result["replay"]["status"], "repeated_work")
        self.assertTrue(result["execution"]["replayFailed"])

    def test_the_isolated_worker_reports_the_same_stop(self):
        local = self.grade(NAIVE_HELPER)
        isolated = self.grade(NAIVE_HELPER, isolate=True)
        self.assertEqual(isolated["status"], "repeated_work")
        strip = lambda result: [(c["status"], c["budget"], c["error"]) for c in result["cases"]]  # noqa: E731
        self.assertEqual(strip(local), strip(isolated))
        self.assertEqual(isolated["cases"][[c["status"] for c in isolated["cases"]].index("repeated_work")]["error"]["repeatedCall"], "ways(1)")

    def test_wrong_answers_infinite_loops_and_missing_base_cases_keep_their_status(self):
        self.assertEqual(self.grade(WRONG_FAST)["status"], "wrong_answer")
        self.assertEqual(self.grade(WRONG_FAST, mode="run")["status"], "wrong_answer")
        loop = self.grade(INFINITE_LOOP, mode="run")
        self.assertEqual(loop["status"], "loop_guard")
        self.assertEqual(loop["cases"][0]["error"]["kind"], "loop_guard")
        # Infinite recursion hits Python's recursion limit long before 10,000 calls: still a crash, not repeated work.
        crash = self.grade(NO_BASE_CASE, mode="run")
        self.assertEqual(crash["status"], "runtime_error")
        self.assertIn("RecursionError", crash["cases"][0]["error"]["message"])
        self.assertEqual(self.grade(SERVER["boss"]["starterCode"], mode="run")["status"], "wrong_answer")

    def test_catching_the_stop_does_not_escape_it(self):
        result = self.grade(SWALLOWS_THE_STOP)
        self.assertFalse(result["passed"])
        self.assertEqual(result["status"], "repeated_work")

    def test_comprehensions_and_generators_are_not_counted_as_calls(self):
        source = M + "        rows = [k for k in range(n)]\n        total = sum(1 for _ in rows)\n        def step(k):\n            return k + 1\n        return step(total) - 1\n"
        out = execute_case(source, {"n": 30}, entrypoint="Solution().climbStairs", trace=False, timeout_ms=2000, max_events=3000, call_limit=LIMIT)
        self.assertIsNone(out["error"])
        self.assertEqual(out["callCount"], 2)  # climbStairs + step
        # Exactly at the limit is fine; one call more stops the case.
        loop = M + "        def same(k):\n            return k\n        for _ in range(n):\n            same(1)\n        return n\n"
        ok = execute_case(loop, {"n": 9}, entrypoint="Solution().climbStairs", trace=False, timeout_ms=2000, max_events=3000, call_limit=10)
        self.assertIsNone(ok["error"])
        self.assertEqual(ok["callCount"], 10)
        over = execute_case(loop, {"n": 10}, entrypoint="Solution().climbStairs", trace=False, timeout_ms=2000, max_events=3000, call_limit=10)
        self.assertEqual(over["error"]["kind"], "repeated_work")
        self.assertEqual((over["error"]["repeatedCall"], over["error"]["repeatedCount"]), ("same(1)", 10))

    def test_lists_and_memo_dicts_do_not_make_calls_different(self):
        source = "def f(cost, i, memo):\n    if i <= 1:\n        return 0\n    return f(cost, i - 1, memo) + f(cost, i - 2, memo)\n"
        out = execute_case(source, {"cost": [1, 2, 3], "i": 30, "memo": {}}, entrypoint="f", trace=False, timeout_ms=2000, max_events=3000, call_limit=500)
        self.assertEqual(out["error"]["kind"], "repeated_work")
        self.assertRegex(out["error"]["repeatedCall"], r"^f\(…, [01], …\)$")

    def test_no_call_budget_means_no_counting_and_unchanged_results(self):
        result = run_submission(NAIVE, [{"id": "a", "input": {"n": 10}, "expected": 89}], entrypoint="Solution().climbStairs", mode="run")
        self.assertTrue(result["passed"])
        self.assertEqual(result["cases"][0]["budget"], {"enabled": False, "limit": None, "used": 0, "unit": "array_read", "exceeded": False})

    def test_hidden_repeated_work_is_redacted_except_for_the_replayed_case(self):
        result = self.grade(NAIVE)
        safe = redact_hidden_cases(result, "submit")
        shown = safe["execution"]["replayCaseIndex"]
        for index, case in enumerate(safe["cases"]):
            if case["status"] != "repeated_work":
                continue
            if index == shown:
                self.assertTrue(case["revealed"])
                self.assertGreater(case["error"]["repeatedCount"], 1)
            else:
                self.assertEqual(case["error"], {"kind": "repeated_work", "message": "The code worked out the same values over and over on a hidden case."})
                self.assertTrue(case["budget"]["exceeded"])

    def test_private_pack_validation_accepts_call_budgets_only_with_a_limit(self):
        validate_private_pack(self.pack)
        broken = json.loads(json.dumps(self.pack))
        boss = next(c for c in broken["challenges"] if c["id"] == BOSS_ID)
        del boss["budget"]["absoluteLimit"]
        with self.assertRaises(PrivatePackError):
            validate_private_pack(broken)

    def test_cost_is_recorded_for_replays(self):
        self.assertIn("cost", TRACKED_NAMES)
        source = "class Solution:\n    def minCostClimbingStairs(self, cost):\n        a, b = 0, 0\n        for i in range(2, len(cost) + 1):\n            a, b = b, min(b + cost[i - 1], a + cost[i - 2])\n        return b\n"
        out = execute_case(source, {"cost": [4, 9, 2]}, entrypoint="Solution().minCostClimbingStairs", trace=True, timeout_ms=2000, max_events=3000)
        self.assertEqual(out["actual"], 6)
        self.assertIn([4, 9, 2], [event["vars"].get("cost") for event in out["events"] if event["kind"] == "line"])


if __name__ == "__main__":
    unittest.main()
