"""Tutorial Island · optional side boss, the Numerology Goblin: references pass, hard-coded examples fail Submit, adding
the digits only once / forgetting 0 in the shortcut / checking the snipped copy fail, unfilled starter code fails, other
correct styles (strings, recursion, Grizzle's secret with its 0 guard) pass."""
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

SLUG = "tutorial-island-numerology-goblin"
SERVER = json.loads((ROOT / f"content/server/{SLUG}.json").read_text())
BY_ID = {c["id"]: c for c in [*SERVER["quests"], SERVER["boss"]]}
ARGS = {"goblin-peek-last-coin": ["n"], "goblin-snip": ["n"], "goblin-digit-stew": ["n"], "goblin-tax-form": ["n"],
        "goblin-digits-divide": ["num"], "boss-shrinking-spell": ["num"]}
BOSS = BY_ID["boss-shrinking-spell"]["solution"]["code"]


def hard_coded(challenge_id: str) -> str:
    """Looks the public examples' answers up: passes Run, must fail Submit."""
    challenge = BY_ID[challenge_id]
    args = ARGS[challenge_id]
    known = [([case["input"][a] for a in args], case["expected"]) for case in challenge["tests"]["run"]]
    return (f"def {challenge['entrypoint']}({', '.join(args)}):\n"
            f"    known = {known!r}\n"
            f"    for given, answer in known:\n"
            f"        if [{', '.join(args)}] == given:\n"
            f"            return answer\n"
            f"    return 0\n")


class NumerologyGoblinTests(unittest.TestCase):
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

    def statuses(self, result) -> dict:
        return {c["caseId"]: c["status"] for c in result["cases"]}

    def test_island_slot_and_economy(self):
        self.assertEqual(SERVER["status"], "validated")
        self.assertEqual(SERVER["island"], {"kind": "side", "after": 1})
        self.assertEqual([q["rewards"] for q in SERVER["quests"]], [{"xp": 2, "gold": 1}, {"xp": 3, "gold": 1}, {"xp": 5, "gold": 2}, {"xp": 6, "gold": 2}, {"xp": 8, "gold": 2}])
        self.assertEqual(SERVER["boss"]["rewards"], {"xp": 56, "gold": 19})
        self.assertEqual(SERVER["boss"].get("rewards", {}).get("shards", 0), 0)
        self.assertEqual(SERVER["rewards"]["questline"], {"xp": 80, "gold": 27, "questShare": 0.3})
        self.assertEqual(SERVER["quests"][0]["unlock"]["requiresQuestIds"], ["boss-big-pick"])

    def test_fill_in_quests_mark_their_lines_and_the_boss_opens_blank(self):
        for quest in SERVER["quests"]:
            self.assertIn("# ✏️ your line here", quest["starterCode"], quest["id"])
        boss_lines = [line for line in SERVER["boss"]["starterCode"].splitlines() if line.strip()]
        self.assertEqual(boss_lines, ["def add_digits(num: int) -> int:"])

    def test_the_shortcut_is_only_in_the_boss_solution_after_the_loops(self):
        for challenge_id, item in BY_ID.items():
            visible = json.dumps({k: v for k, v in item.items() if k != "solution"}) + item["solution"]["code"]
            self.assertNotIn("% 9", visible, challenge_id)
            if challenge_id != "boss-shrinking-spell":
                self.assertNotIn("% 9", item["solution"]["explanation"], challenge_id)
        explanation = SERVER["boss"]["solution"]["explanation"]
        self.assertIn("while num >= 10", BOSS)
        self.assertLess(explanation.index("inner loop"), explanation.index("Grizzle's secret"))
        self.assertIn("1 + (num - 1) % 9", explanation)

    def test_every_challenge_has_hidden_cases_with_edges(self):
        for challenge_id, challenge in self.challenges.items():
            private = len(challenge["tests"]["submit"]) - len(challenge["tests"]["run"])
            self.assertGreaterEqual(private, 5, challenge_id)
        boss_inputs = {t["input"]["num"] for t in self.challenges["boss-shrinking-spell"]["tests"]["submit"]}
        self.assertTrue({0, 9, 10, 18, 2**31 - 1} <= boss_inputs)
        divide_inputs = [t["input"]["num"] for t in self.challenges["goblin-digits-divide"]["tests"]["submit"]]
        self.assertTrue(all("0" not in str(num) for num in divide_inputs))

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

    def test_common_mistakes_fail(self):
        # Adding the digits only once: 38 → 11, not 2. Already fails on Run.
        once = BOSS.replace("    while num >= 10:\n", "    if num >= 10:\n")
        self.assertNotEqual(once, BOSS)
        self.assertEqual(self.statuses(self.grade(once, "boss-shrinking-spell", "run"))["spell-38"], "wrong_answer")
        self.assertFalse(self.grade(once, "boss-shrinking-spell")["passed"])
        # Grizzle's secret without its 0 guard: 0 would come back as 9.
        unguarded = "def add_digits(num: int) -> int:\n    return 1 + (num - 1) % 9\n"
        self.assertEqual(self.statuses(self.grade(unguarded, "boss-shrinking-spell", "run"))["spell-zero"], "wrong_answer")
        # A stew that never starts fresh each round keeps the old total.
        stale = "def add_digits(num: int) -> int:\n    total = 0\n    while num >= 10:\n        while num > 0:\n            total += num % 10\n            num = num // 10\n        num = total\n    return num\n"
        self.assertFalse(self.grade(stale, "boss-shrinking-spell")["passed"])
        # Forgetting the snip: n never shrinks, the runner stops the loop.
        no_snip = BY_ID["goblin-digit-stew"]["solution"]["code"].replace("        n = n // 10\n", "")
        self.assertEqual(self.grade(no_snip, "goblin-digit-stew", "run")["status"], "loop_guard")
        # A product that starts at 0 stays 0.
        zero_product = BY_ID["goblin-tax-form"]["solution"]["code"].replace("product = 1", "product = 0")
        self.assertFalse(self.grade(zero_product, "goblin-tax-form", "run")["passed"])
        # Checking the snipped copy instead of the whole number: 121 counts 3.
        copy_check = BY_ID["goblin-digits-divide"]["solution"]["code"].replace("if num % digit == 0", "if n % digit == 0")
        self.assertEqual(self.statuses(self.grade(copy_check, "goblin-digits-divide", "run"))["divide-121"], "wrong_answer")

    def test_other_correct_ways_to_write_it_pass(self):
        variants = {
            "goblin-peek-last-coin": "def last_digit(n):\n    return int(str(n)[-1])\n",
            "goblin-snip": "def drop_last_digit(n):\n    return int(str(n)[:-1] or 0)\n",
            "goblin-digit-stew": "def digit_sum(n):\n    return sum(int(c) for c in str(n))\n",
            "goblin-tax-form": "def subtract_product_and_sum(n):\n    p, s = 1, 0\n    for c in str(n):\n        p *= int(c)\n        s += int(c)\n    return p - s\n",
            "goblin-digits-divide": "def count_digits(num):\n    return sum(1 for c in str(num) if num % int(c) == 0)\n",
            "boss-shrinking-spell": "def add_digits(num: int) -> int:\n    return 0 if num == 0 else 1 + (num - 1) % 9\n",
        }
        for challenge_id, source in variants.items():
            with self.subTest(challenge_id):
                self.assertTrue(self.grade(source, challenge_id)["passed"])
        recursive = "def add_digits(num):\n    if num < 10:\n        return num\n    return add_digits(sum(int(c) for c in str(num)))\n"
        self.assertTrue(self.grade(recursive, "boss-shrinking-spell")["passed"])

    def test_the_replay_shrinks_9875_in_three_rounds(self):
        result = self.grade(BOSS, "boss-shrinking-spell", "run")
        self.assertEqual(result["replay"]["caseId"], "spell-9875")
        self.assertEqual(result["replay"]["arguments"]["num"], 9875)
        self.assertEqual(result["replay"]["actual"], 2)

    def test_the_region_file_is_small(self):
        data = gzip.compress(json.dumps(self.pack, separators=(",", ":")).encode(), mtime=0)
        self.assertLess(len(data), 8_000)


if __name__ == "__main__":
    unittest.main()
