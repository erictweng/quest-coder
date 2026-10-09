"""Tutorial Island · Questline 2, Sir Wobblesworth: references pass, hard-coded examples fail Submit, checking only one
axis or "passed the doormat once" fails, unfilled starter code fails, other correct styles (counting, lookups) pass,
and the `(x, y)` answers must be the tuple their signature promises."""
from __future__ import annotations

import gzip
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.quest_runner_cli import budget_limit, budget_unit, case_budget  # noqa: E402
from runner.quest_runner import grading_contract, run_submission  # noqa: E402
from scripts.private_pack import generated_pack  # noqa: E402

SLUG = "tutorial-island-wobblesworth"
SERVER = json.loads((ROOT / f"content/server/{SLUG}.json").read_text())
BY_ID = {c["id"]: c for c in [*SERVER["quests"], SERVER["boss"]]}
ARGS = {"wobble-read-dance-card": ["card"], "wobble-so-many-lefts": ["card", "letter"], "wobble-one-step": ["x", "y", "step"],
        "wobble-whole-dance": ["path"], "boss-home-yet": ["moves"]}
BOSS = BY_ID["boss-home-yet"]["solution"]["code"]


def hard_coded(challenge_id: str) -> str:
    """Looks the public examples' answers up: passes Run, must fail Submit."""
    challenge = BY_ID[challenge_id]
    args = ARGS[challenge_id]
    # (x, y) answers are the tuple the signature promises (exact return types).
    known = [([case["input"][a] for a in args], tuple(case["expected"]) if isinstance(case["expected"], list) else case["expected"]) for case in challenge["tests"]["run"]]
    first = known[0][1]
    default = False if isinstance(first, bool) else 0 if isinstance(first, int) else (0, 0)
    return (f"def {challenge['entrypoint']}({', '.join(args)}):\n"
            f"    known = {known!r}\n"
            f"    for given, answer in known:\n"
            f"        if [{', '.join(args)}] == given:\n"
            f"            return answer\n"
            f"    return {default!r}\n")


class WobblesworthTests(unittest.TestCase):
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
                              budget_for=case_budget(challenge), timeout_ms=2000, mode=mode, replay_test=replay,
                              contract=grading_contract(challenge))

    def test_island_slot_and_economy(self):
        self.assertEqual(SERVER["status"], "validated")
        self.assertEqual(SERVER["island"], {"kind": "questline", "order": 2})
        self.assertEqual([q["rewards"] for q in SERVER["quests"]], [{"xp": 4, "gold": 1}, {"xp": 5, "gold": 2}, {"xp": 7, "gold": 2}, {"xp": 8, "gold": 3}])
        self.assertEqual([q["difficulty"] for q in SERVER["quests"]], [1, 2, 2, 3])
        self.assertEqual(SERVER["boss"]["rewards"], {"xp": 56, "gold": 19})
        self.assertEqual(SERVER["quests"][0]["unlock"]["requiresQuestIds"], ["boss-big-pick"])

    def test_fill_in_quests_mark_their_lines_and_the_boss_opens_blank(self):
        for quest in SERVER["quests"]:
            self.assertIn("# ✏️ your line here", quest["starterCode"], quest["id"])
        boss_lines = [line for line in SERVER["boss"]["starterCode"].splitlines() if line.strip()]
        self.assertEqual(boss_lines, ["def judge_circle(moves: str) -> bool:"])

    def test_every_challenge_has_hidden_cases_and_the_boss_a_20000_step_card(self):
        for challenge_id, challenge in self.challenges.items():
            private = len(challenge["tests"]["submit"]) - len(challenge["tests"]["run"])
            self.assertGreaterEqual(private, 5, challenge_id)
        self.assertTrue(any(len(t["input"]["moves"]) == 20_000 for t in self.challenges["boss-home-yet"]["tests"]["submit"]))
        answers = [t["expected"] for t in self.challenges["boss-home-yet"]["tests"]["submit"]]
        self.assertIn(True, answers)
        self.assertIn(False, answers)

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

    def test_common_boss_mistakes_fail(self):
        # Only checking one axis.
        one_axis = BOSS.replace("return x == 0 and y == 0", "return x == 0")
        self.assertNotEqual(one_axis, BOSS)
        self.assertFalse(self.grade(one_axis, "boss-home-yet")["passed"])
        # …already on Run: "RRDDLLU" ends home on x but one tile south.
        run = self.grade(one_axis, "boss-home-yet", "run")
        self.assertEqual({c["caseId"]: c["status"] for c in run["cases"]}["home-turnips"], "wrong_answer")
        # "Home at any point" instead of at the end: he passes the doormat mid-way on the replay card.
        anytime = ("def judge_circle(moves: str) -> bool:\n    x, y = 0, 0\n    for step in moves:\n"
                   "        if step == \"U\":\n            y = y + 1\n        elif step == \"D\":\n            y = y - 1\n"
                   "        elif step == \"R\":\n            x = x + 1\n        elif step == \"L\":\n            x = x - 1\n"
                   "        if x == 0 and y == 0:\n            return True\n    return False\n")
        self.assertFalse(self.grade(anytime, "boss-home-yet")["passed"])
        # Up and down swapped is still right for the boss (home is home), but wrong for Quest 3.
        swapped = BY_ID["wobble-one-step"]["solution"]["code"].replace("y = y + 1", "y = y - 9").replace("y = y - 1", "y = y + 1").replace("y = y - 9", "y = y - 1")
        self.assertFalse(self.grade(swapped, "wobble-one-step", "run")["passed"])

    def test_other_correct_ways_to_write_it_pass(self):
        variants = {
            "wobble-read-dance-card": "def count_steps(card):\n    return len(card)\n",
            "wobble-so-many-lefts": "def count_letter(card, letter):\n    return card.count(letter)\n",
            "wobble-one-step": "def take_step(x, y, step):\n    dx, dy = {'U': (0, 1), 'D': (0, -1), 'R': (1, 0), 'L': (-1, 0)}[step]\n    return x + dx, y + dy\n",
            "wobble-whole-dance": "def walk_path(path):\n    return (path.count('R') - path.count('L'), path.count('U') - path.count('D'))\n",
            "boss-home-yet": "def judge_circle(moves: str) -> bool:\n    return moves.count('U') == moves.count('D') and moves.count('L') == moves.count('R')\n",
        }
        for challenge_id, source in variants.items():
            with self.subTest(challenge_id):
                self.assertTrue(self.grade(source, challenge_id)["passed"])

    def test_the_pair_must_be_the_promised_tuple(self):
        # The signature (and the card) promise a tuple `(x, y)`; exact return types reject a list or True/False there.
        for challenge_id, source, note in [
            ("wobble-one-step", "def take_step(x, y, step):\n    x, y = take(x, y, step)\n    return [x, y]\n\ndef take(x, y, step):\n    return x + (step == 'R') - (step == 'L'), y + (step == 'U') - (step == 'D')\n", "wants a tuple"),
            ("wobble-whole-dance", "def walk_path(path):\n    return [path.count('R') - path.count('L'), path.count('U') - path.count('D')]\n", "wants a tuple"),
        ]:
            with self.subTest(challenge_id):
                result = self.grade(source, challenge_id, "run")
                self.assertEqual(result["status"], "wrong_answer")
                self.assertIn(note, result["cases"][0]["mismatch"])

    def test_the_replay_is_the_detour_card(self):
        result = self.grade(BOSS, "boss-home-yet", "run")
        self.assertEqual(result["replay"]["caseId"], "home-detour")
        self.assertEqual(result["replay"]["arguments"]["moves"], "UURDDLLR")
        self.assertIs(result["replay"]["actual"], True)

    def test_the_region_file_is_small(self):
        data = gzip.compress(json.dumps(self.pack, separators=(",", ":")).encode(), mtime=0)
        self.assertLess(len(data), 8_000)


if __name__ == "__main__":
    unittest.main()
