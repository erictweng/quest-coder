"""Forest of Patience · The Bet of Old Bramblehorn: the three teaching quests grade by real execution.

Quest 1 (recursion) must survive the deepest chain, Quest 2's lesson (memoization) is enforced by the runner's time
limit on row-30 forks, Quest 3 (bottom-up rows) reaches row 200 with margin, and hard-coded examples fail Submit.
"""
from __future__ import annotations

import json
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.quest_runner import run_submission  # noqa: E402
from scripts.private_pack import FOREST_SLUG, generated_pack, region_bytes  # noqa: E402

SERVER = json.loads((ROOT / "content/server/forest-of-patience-climbing-stairs.json").read_text())
BY_ID = {c["id"]: c for c in [*SERVER["quests"], SERVER["boss"]]}
TIME_LIMIT_MS = SERVER["runtime"]["timeLimitMs"]

CHAIN, LEDGER, ROWS, BOSS = "patience-squirrel-chain", "patience-owls-ledger", "patience-rows-of-roots", "boss-old-bramblehorn"
NO_LEDGER = "def root_paths(r, c, memo=None):\n    if c == 0 or c == r:\n        return 1\n    return root_paths(r - 1, c - 1) + root_paths(r - 1, c)\n"
LOOP_TOLL = "def acorn_toll(acorns):\n    total = 0\n    for pile in acorns:\n        total += pile\n    return total\n"
TOP_DOWN_ROWS = "def root_row(r):\n    memo = {}\n    def paths(i, j):\n        if j == 0 or j == i:\n            return 1\n        if (i, j) not in memo:\n            memo[(i, j)] = paths(i - 1, j - 1) + paths(i - 1, j)\n        return memo[(i, j)]\n    return [paths(r, j) for j in range(r + 1)]\n"
HARDCODED = {
    CHAIN: "def acorn_toll(acorns):\n    return {1: 3, 3: 8, 5: 13}.get(len(acorns), 0)\n",
    LEDGER: "def root_paths(r, c, memo=None):\n    return {(2, 1): 2, (6, 3): 20, (4, 2): 6}.get((r, c), 0)\n",
    ROWS: "def root_row(r):\n    return {0: [1], 2: [1, 2, 1], 5: [1, 5, 10, 10, 5, 1]}.get(r, [])\n",
}
# The lazy ones that are wrong, not just slow.
OFF_BY_ONE_ROWS = BY_ID[ROWS]["solution"]["code"].replace("range(1, r + 1)", "range(1, r)")
NO_BASE_CASE = "def acorn_toll(acorns):\n    return acorns[0] + acorn_toll(acorns[1:])\n"


class BramblehornTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pack = generated_pack(FOREST_SLUG)
        cls.challenges = {c["id"]: c for c in cls.pack["challenges"]}

    def grade(self, source: str, challenge_id: str, mode: str = "submit"):
        challenge = self.challenges[challenge_id]
        tests = challenge["tests"][mode]
        replay = next(case for case in tests if case["id"] == challenge["tests"]["replayCaseId"])
        return run_submission(source, tests, quest_id=challenge_id, entrypoint=challenge["entrypoint"], timeout_ms=TIME_LIMIT_MS, mode=mode, replay_test=replay)

    def test_ids_signatures_and_chain(self):
        self.assertEqual([q["id"] for q in SERVER["quests"]], [CHAIN, LEDGER, ROWS])
        self.assertEqual([q["entrypoint"] for q in SERVER["quests"]], ["acorn_toll", "root_paths", "root_row"])
        self.assertEqual(SERVER["quests"][0]["unlock"]["requiresQuestIds"], [])
        self.assertEqual(SERVER["quests"][1]["unlock"]["requiresQuestIds"], [CHAIN])
        self.assertEqual(SERVER["quests"][2]["unlock"]["requiresQuestIds"], [LEDGER])
        self.assertEqual(SERVER["boss"]["unlock"]["requiresQuestIds"], [CHAIN, LEDGER, ROWS])
        self.assertEqual(SERVER["boss"]["entrypoint"], "Solution().climbStairs")
        self.assertEqual([q["rewards"] for q in SERVER["quests"]], [{"xp": 15, "gold": 5}, {"xp": 30, "gold": 10}, {"xp": 45, "gold": 15}])
        self.assertIn("You plant the Seed.", SERVER["story"]["victoryText"])
        self.assertIn("I was going to do that.", SERVER["story"]["victoryText"])
        for word in ("neon", "Flash Jump", '"MP"'):
            self.assertNotIn(word, json.dumps(SERVER))
        for name in ("acorns", "rest", "r", "c", "row", "j", "memo", "prev"):
            self.assertIn(name, SERVER["scene"]["trackedVariables"])

    def test_every_reference_passes_submit_with_margin(self):
        for challenge_id, item in BY_ID.items():
            with self.subTest(challenge_id):
                started = time.monotonic()
                result = self.grade(item["solution"]["code"], challenge_id)
                elapsed = time.monotonic() - started
                self.assertTrue(result["passed"], result["status"])
                self.assertLess(max(case["summary"]["durationMs"] for case in result["cases"]), TIME_LIMIT_MS / 4, challenge_id)
                self.assertLess(elapsed, 5)

    def test_squirrel_chain_recursion_reaches_the_deepest_chain(self):
        # Chains stop at 50 squirrels: far below Python's recursion limit even with the runner's own frames.
        chains = [case["input"]["acorns"] for case in self.challenges[CHAIN]["tests"]["submit"]]
        self.assertEqual(max(len(chain) for chain in chains), 50)
        self.assertIn([], chains)
        self.assertTrue(self.grade(BY_ID[CHAIN]["solution"]["code"], CHAIN)["passed"])
        # Forgetting the base case crashes on the empty chain (real execution, not pattern matching).
        result = self.grade(NO_BASE_CASE, CHAIN)
        self.assertFalse(result["passed"])
        self.assertEqual(result["status"], "off_end_read")  # acorns[0] on the empty chain
        # A loop is also a correct toll: the quest teaches recursion, the grader checks answers.
        self.assertTrue(self.grade(LOOP_TOLL, CHAIN)["passed"])

    def test_owls_ledger_without_a_memo_runs_out_of_time_on_submit(self):
        # Run (public forks up to row 6) passes either way; the hidden row-30 forks need the ledger.
        self.assertTrue(self.grade(NO_LEDGER, LEDGER, mode="run")["passed"])
        forks = [(case["input"]["r"], case["input"]["c"]) for case in self.challenges[LEDGER]["tests"]["submit"]]
        self.assertIn((30, 15), forks)
        started = time.monotonic()
        result = self.grade(NO_LEDGER, LEDGER)
        elapsed_ms = (time.monotonic() - started) * 1000
        self.assertFalse(result["passed"])
        self.assertEqual(result["status"], "loop_guard")
        self.assertTrue(any(case["status"] == "loop_guard" for case in result["cases"]))
        self.assertGreaterEqual(elapsed_ms, TIME_LIMIT_MS * 0.9)  # it really ran into the wall-time guard
        # The memoised reference answers every fork in a few milliseconds.
        memo = self.grade(BY_ID[LEDGER]["solution"]["code"], LEDGER)
        self.assertTrue(memo["passed"])
        self.assertLess(max(case["summary"]["durationMs"] for case in memo["cases"]), 100)

    def test_rows_of_roots_reaches_row_200_and_a_top_down_memo_also_passes(self):
        tests = self.challenges[ROWS]["tests"]
        rows = [case["input"]["r"] for case in tests["submit"][len(tests["run"]):]]
        self.assertEqual(max(rows), 200)
        self.assertEqual(rows, sorted(rows), "hidden rows rise so a wrong answer replays the smallest failing row")
        result = self.grade(BY_ID[ROWS]["solution"]["code"], ROWS)
        self.assertTrue(result["passed"])
        self.assertLess(max(case["summary"]["durationMs"] for case in result["cases"]), 100)
        self.assertTrue(self.grade(TOP_DOWN_ROWS, ROWS)["passed"])
        wrong = self.grade(OFF_BY_ONE_ROWS, ROWS)
        self.assertFalse(wrong["passed"])
        self.assertEqual(wrong["status"], "wrong_answer")

    def test_hard_coding_the_public_examples_fails_submit(self):
        for challenge_id, source in HARDCODED.items():
            with self.subTest(challenge_id):
                self.assertTrue(self.grade(source, challenge_id, mode="run")["passed"])
                self.assertFalse(self.grade(source, challenge_id)["passed"])

    def test_untouched_starter_code_fails(self):
        for challenge_id, item in BY_ID.items():
            with self.subTest(challenge_id):
                self.assertFalse(self.grade(item["starterCode"], challenge_id)["passed"])

    def test_replay_cases_are_short_and_the_region_file_stays_small(self):
        for challenge_id, item in BY_ID.items():
            case = item["tests"]["run"][-1]
            result = run_submission(item["solution"]["code"], [case], quest_id=challenge_id, entrypoint=item["entrypoint"], mode="run", replay_test=case)
            self.assertLessEqual(len(result["replay"]["events"]), 120, challenge_id)
        self.assertLess(len(region_bytes(self.pack)), 24 * 1024)


if __name__ == "__main__":
    unittest.main()
