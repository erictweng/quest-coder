"""Tutorial Island · Questline 1, the Picky Dragon: references pass, hard-coded examples fail Submit, a count that
never restarts per chest fails, unfilled starter code fails, other correct styles (>=, sum, max) pass."""
from __future__ import annotations

import gzip
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.quest_runner_cli import budget_limit, budget_unit, case_budget  # noqa: E402
from runner.quest_runner import run_submission  # noqa: E402
from scripts.private_pack import generated_pack  # noqa: E402

SLUG = "tutorial-island-picky-dragon"
SERVER = json.loads((ROOT / f"content/server/{SLUG}.json").read_text())
BY_ID = {c["id"]: c for c in [*SERVER["quests"], SERVER["boss"]]}
ARG = {"dragon-count-one-chest": "chest", "dragon-ooh-shiny": "totals", "dragon-whole-queue": "accounts", "boss-big-pick": "accounts"}
BOSS = BY_ID["boss-big-pick"]["solution"]["code"]


def hard_coded(challenge_id: str) -> str:
    """Looks the public examples' answers up: passes Run, must fail Submit."""
    challenge = BY_ID[challenge_id]
    arg = ARG[challenge_id]
    known = [(case["input"][arg], case["expected"]) for case in challenge["tests"]["run"]]
    default = 0 if isinstance(known[0][1], int) else []
    return (f"def {challenge['entrypoint']}({arg}):\n"
            f"    known = {known!r}\n"
            f"    for given, answer in known:\n"
            f"        if {arg} == given:\n"
            f"            return answer\n"
            f"    return {default!r}\n")


class PickyDragonTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pack = generated_pack(SLUG)
        cls.challenges = {c["id"]: c for c in cls.pack["challenges"]}

    def grade(self, source: str, challenge_id: str, mode: str = "submit"):
        challenge = self.challenges[challenge_id]
        tests = challenge["tests"]["submit" if mode == "submit" else "run"]
        replay = next(t for t in challenge["tests"]["run"] if t["id"] == challenge["tests"]["replayCaseId"])
        return run_submission(source, tests, quest_id=challenge_id, entrypoint=challenge["entrypoint"],
                              budget_limit=budget_limit(challenge, tests), budget_unit=budget_unit(challenge),
                              budget_for=case_budget(challenge), timeout_ms=2000, mode=mode, replay_test=replay)

    def test_island_slot_and_economy(self):
        self.assertEqual(SERVER["status"], "validated")
        self.assertEqual(SERVER["island"], {"kind": "questline", "order": 1})
        self.assertEqual([q["rewards"] for q in SERVER["quests"]], [{"xp": 3, "gold": 1}, {"xp": 4, "gold": 1}, {"xp": 5, "gold": 2}, {"xp": 6, "gold": 2}])
        self.assertEqual([q["difficulty"] for q in SERVER["quests"]], [1, 1, 2, 2])
        self.assertEqual(SERVER["boss"]["rewards"], {"xp": 42, "gold": 14})
        self.assertEqual(SERVER["quests"][0]["unlock"]["requiresQuestIds"], [])

    def test_fill_in_quests_mark_their_lines_and_the_boss_opens_blank(self):
        for quest in SERVER["quests"]:
            self.assertIn("# ✏️ your line here", quest["starterCode"], quest["id"])
        boss_lines = [line for line in SERVER["boss"]["starterCode"].splitlines() if line.strip()]
        self.assertEqual(boss_lines, ["def maximum_wealth(accounts: list[list[int]]) -> int:"])

    def test_every_challenge_with_an_input_has_hidden_cases_and_a_big_one(self):
        for challenge_id, arg in ARG.items():
            challenge = self.challenges[challenge_id]
            private = len(challenge["tests"]["submit"]) - len(challenge["tests"]["run"])
            self.assertGreaterEqual(private, 5, challenge_id)
            self.assertTrue(any(len(t["input"][arg]) == 50 for t in challenge["tests"]["submit"]), challenge_id)
        # The boss follows LeetCode: every pouch holds 1 to 100 coins.
        for case in self.challenges["boss-big-pick"]["tests"]["submit"]:
            self.assertTrue(all(1 <= coins <= 100 for chest in case["input"]["accounts"] for coins in chest), case["id"])

    def test_references_pass_submit(self):
        for challenge_id, item in BY_ID.items():
            with self.subTest(challenge_id):
                result = self.grade(item["solution"]["code"], challenge_id)
                self.assertTrue(result["passed"], [(c["caseId"], c["status"], c["error"]) for c in result["cases"] if not c["passed"]])

    def test_hard_coded_examples_pass_run_but_fail_submit(self):
        for challenge_id in ARG:
            with self.subTest(challenge_id):
                source = hard_coded(challenge_id)
                self.assertTrue(self.grade(source, challenge_id, "run")["passed"])
                self.assertFalse(self.grade(source, challenge_id)["passed"])

    def test_untouched_starter_code_fails(self):
        for challenge_id, item in BY_ID.items():
            with self.subTest(challenge_id):
                result = self.grade(item["starterCode"], challenge_id, "run")
                self.assertFalse(result["passed"])
                self.assertIn(result["status"], {"compile_error", "wrong_answer", "runtime_error", "off_end_read"})

    def test_a_count_that_never_restarts_fails(self):
        # total = 0 outside the chest loop: the second villager's count starts where the first stopped.
        boss = BOSS.replace("    richest = 0\n    for chest in accounts:\n        total = 0\n", "    richest = 0\n    total = 0\n    for chest in accounts:\n")
        self.assertNotEqual(boss, BOSS)
        run = self.grade(boss, "boss-big-pick", "run")
        self.assertFalse(run["passed"])
        self.assertEqual({c["caseId"]: c["status"] for c in run["cases"]}["pick-queue"], "wrong_answer")
        queue = BY_ID["dragon-whole-queue"]["solution"]["code"].replace("        total = 0           # fresh count for every chest\n", "")
        self.assertFalse(self.grade("def chest_totals(accounts):\n    totals = []\n    total = 0\n" + queue.split("totals = []\n", 1)[1], "dragon-whole-queue", "run")["passed"])
        # Comparing inside the pouch loop (before the chest is fully counted) still finds the right answer, but
        # returning the LAST chest instead of the richest doesn't.
        last = BOSS.replace("        if total > richest:\n            richest = total\n", "        richest = total\n")
        self.assertFalse(self.grade(last, "boss-big-pick")["passed"])

    def test_other_correct_ways_to_write_it_pass(self):
        variants = {
            "dragon-count-one-chest": "def chest_total(chest):\n    return sum(chest)\n",
            "dragon-ooh-shiny": "def richest_total(totals):\n    richest = totals[0]\n    for t in totals:\n        if t >= richest:\n            richest = t\n    return richest\n",
            "dragon-whole-queue": "def chest_totals(accounts):\n    return [sum(chest) for chest in accounts]\n",
            "boss-big-pick": "def maximum_wealth(accounts: list[list[int]]) -> int:\n    return max(sum(chest) for chest in accounts)\n",
        }
        for challenge_id, source in variants.items():
            with self.subTest(challenge_id):
                self.assertTrue(self.grade(source, challenge_id)["passed"])

    def test_the_replay_is_the_mid_complex_queue(self):
        result = self.grade(BOSS, "boss-big-pick", "run")
        self.assertEqual(result["replay"]["caseId"], "pick-queue")
        self.assertEqual(result["replay"]["arguments"]["accounts"], [[3, 2, 1], [1, 1, 2], [4, 1, 4], [2, 7]])
        self.assertEqual(result["replay"]["actual"], 9)
        q1 = self.grade(BY_ID["dragon-chests-wanted"]["solution"]["code"], "dragon-chests-wanted", "run")
        self.assertTrue(q1["passed"])
        self.assertEqual(q1["replay"]["actual"], 1)

    def test_the_region_file_is_small(self):
        data = gzip.compress(json.dumps(self.pack, separators=(",", ":")).encode(), mtime=0)
        self.assertLess(len(data), 12_000)


if __name__ == "__main__":
    unittest.main()
