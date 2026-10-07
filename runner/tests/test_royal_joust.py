"""Tutorial Island · Questline 4, the Royal Joust: references pass, hard-coded examples and wrong-order combos fail,
unfilled starter code fails, and the scroll quests can append/pop the list they're given."""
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

SLUG = "tutorial-island-royal-joust"
SERVER = json.loads((ROOT / f"content/server/{SLUG}.json").read_text())
BY_ID = {c["id"]: c for c in [*SERVER["quests"], SERVER["boss"]]}
ARG = {"joust-read-the-shout": "shout", "joust-write-it-down": "shouts", "joust-doesnt-count": "scroll",
       "joust-crowd-goes-wild": "scroll", "joust-combo": "scroll", "boss-grand-tournament": "operations"}
BOSS = BY_ID["boss-grand-tournament"]["solution"]["code"]


def hard_coded(challenge_id: str) -> str:
    """Returns the public examples' answers by looking the input up: passes Run, must fail Submit."""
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


class RoyalJoustTests(unittest.TestCase):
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
        self.assertEqual(SERVER["island"], {"kind": "questline", "order": 4, "finale": True})
        self.assertEqual([q["rewards"] for q in SERVER["quests"]], [{"xp": 4, "gold": 1}, {"xp": 5, "gold": 1}, {"xp": 7, "gold": 3}, {"xp": 9, "gold": 3}, {"xp": 11, "gold": 4}])
        self.assertEqual([q["difficulty"] for q in SERVER["quests"]], [1, 1, 2, 2, 3])
        self.assertEqual(SERVER["boss"]["rewards"], {"xp": 84, "gold": 28, "shards": 1})

    def test_fill_in_quests_mark_their_lines_and_the_boss_opens_blank(self):
        for quest in SERVER["quests"]:
            self.assertIn("# ✏️ your line here", quest["starterCode"], quest["id"])
        boss_lines = [line for line in SERVER["boss"]["starterCode"].splitlines() if line.strip()]
        self.assertEqual(boss_lines, ["def cal_points(operations: list[str]) -> int:"])

    def test_every_challenge_has_hidden_cases_and_a_big_one(self):
        for challenge_id, challenge in self.challenges.items():
            private = len(challenge["tests"]["submit"]) - len(challenge["tests"]["run"])
            self.assertGreaterEqual(private, 5, challenge_id)
            if challenge_id != "joust-read-the-shout":
                big = 1000 if challenge_id == "boss-grand-tournament" else 300
                self.assertTrue(any(len(t["input"][ARG[challenge_id]]) == big for t in challenge["tests"]["submit"]), challenge_id)

    def test_references_pass_submit(self):
        for challenge_id, item in BY_ID.items():
            with self.subTest(challenge_id):
                result = self.grade(item["solution"]["code"], challenge_id)
                self.assertTrue(result["passed"], [(c["caseId"], c["status"], c["error"]) for c in result["cases"] if not c["passed"]])

    def test_hard_coded_examples_pass_run_but_fail_submit(self):
        for challenge_id in BY_ID:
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

    def test_a_wrong_order_combo_fails(self):
        # Adding the two OLDEST lines (the front of the list) instead of the two newest (the top of the scroll).
        combo = BY_ID["joust-combo"]["solution"]["code"].replace("second = scroll[-2]\n    scroll.append(top + second)", "scroll.append(scroll[0] + scroll[1])")
        self.assertNotEqual(combo, BY_ID["joust-combo"]["solution"]["code"])
        run = self.grade(combo, "joust-combo", "run")
        self.assertFalse(run["passed"])
        self.assertEqual({c["caseId"]: c["status"] for c in run["cases"]}["combo-three"], "wrong_answer")
        boss = BOSS.replace("scroll[-1] + scroll[-2]", "scroll[0] + scroll[1]")
        self.assertNotEqual(boss, BOSS)
        result = self.grade(boss, "boss-grand-tournament", "run")
        self.assertFalse(result["passed"])
        self.assertEqual({c["caseId"]: c["status"] for c in result["cases"]}["tournament-day"], "wrong_answer")
        # Doubling the oldest line for D is the same mistake.
        self.assertFalse(self.grade(BOSS.replace("scroll[-1] * 2", "scroll[0] * 2"), "boss-grand-tournament")["passed"])

    def test_other_correct_ways_to_write_it_pass(self):
        variants = {
            "joust-doesnt-count": "def doesnt_count(scroll):\n    return scroll[:-1]\n",
            "joust-crowd-goes-wild": "def crowd_goes_wild(scroll):\n    return scroll + [scroll[-1] * 2]\n",
            "joust-combo": "def combo(scroll):\n    scroll += [scroll[-1] + scroll[-2]]\n    return scroll\n",
            "joust-write-it-down": "def write_it_down(shouts):\n    return [int(s) for s in shouts]\n",
            "boss-grand-tournament": (
                "def cal_points(operations: list[str]) -> int:\n    stack = []\n    total = 0\n    for op in operations:\n"
                "        if op == \"+\":\n            stack.append(stack[-1] + stack[-2])\n        elif op == \"D\":\n            stack.append(2 * stack[-1])\n"
                "        elif op == \"C\":\n            stack.pop()\n        else:\n            stack.append(int(op))\n"
                "    for score in stack:\n        total = total + score\n    return total\n"),
        }
        for challenge_id, source in variants.items():
            with self.subTest(challenge_id):
                self.assertTrue(self.grade(source, challenge_id)["passed"])

    def test_the_replay_is_the_mid_complex_tournament_day(self):
        result = self.grade(BOSS, "boss-grand-tournament", "run")
        self.assertEqual(result["replay"]["caseId"], "tournament-day")
        self.assertEqual(result["replay"]["arguments"]["operations"], ["5", "-2", "4", "C", "D", "9", "+", "+"])
        self.assertEqual(result["replay"]["actual"], 27)

    def test_the_region_file_is_small(self):
        data = gzip.compress(json.dumps(self.pack, separators=(",", ":")).encode(), mtime=0)
        self.assertLess(len(data), 8_000)


if __name__ == "__main__":
    unittest.main()
