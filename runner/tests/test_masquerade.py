"""Tutorial Island · Questline 3, the Masquerade Ball: references pass, hard-coded examples fail Submit, looking only
ahead of each guest (or stopping at the first new mask) fails, unfilled starter code fails, other correct styles
(count, get, comprehensions, enumerate) pass."""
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

SLUG = "tutorial-island-masquerade"
SERVER = json.loads((ROOT / f"content/server/{SLUG}.json").read_text())
BY_ID = {c["id"]: c for c in [*SERVER["quests"], SERVER["boss"]]}
ARGS = {"masq-mirror-spell": ["words"], "masq-how-many-dukes": ["guests", "mask"], "masq-tally-book": ["guests"],
        "masq-every-letter": ["sentence"], "masq-one-of-a-kind": ["guests"], "boss-prize-originality": ["s"]}
BOSS = BY_ID["boss-prize-originality"]["solution"]["code"]


def hard_coded(challenge_id: str) -> str:
    """Looks the public examples' answers up: passes Run, must fail Submit."""
    challenge = BY_ID[challenge_id]
    args = ARGS[challenge_id]
    known = [([case["input"][a] for a in args], case["expected"]) for case in challenge["tests"]["run"]]
    first = known[0][1]
    default = (False if isinstance(first, bool) else 0 if isinstance(first, int) else "" if isinstance(first, str)
               else {} if isinstance(first, dict) else [])
    return (f"def {challenge['entrypoint']}({', '.join(args)}):\n"
            f"    known = {known!r}\n"
            f"    for given, answer in known:\n"
            f"        if [{', '.join(args)}] == given:\n"
            f"            return answer\n"
            f"    return {default!r}\n")


class MasqueradeTests(unittest.TestCase):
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
        self.assertEqual(SERVER["island"], {"kind": "questline", "order": 3})
        self.assertEqual([q["rewards"] for q in SERVER["quests"]],
                         [{"xp": 3, "gold": 1}, {"xp": 4, "gold": 2}, {"xp": 6, "gold": 2}, {"xp": 8, "gold": 2}, {"xp": 9, "gold": 3}])
        self.assertEqual(SERVER["boss"]["rewards"], {"xp": 70, "gold": 23})
        self.assertEqual(SERVER["rewards"]["questline"]["xp"], 100)
        self.assertEqual(SERVER["rewards"]["questline"]["gold"], 33)
        self.assertEqual(SERVER["quests"][0]["unlock"]["requiresQuestIds"], ["boss-home-yet"])
        joust = json.loads((ROOT / "content/server/tutorial-island-royal-joust.json").read_text())
        self.assertEqual(joust["quests"][0]["unlock"]["requiresQuestIds"], ["boss-prize-originality"])

    def test_fill_in_quests_mark_their_lines_and_the_boss_opens_blank(self):
        for quest in SERVER["quests"]:
            self.assertIn("# ✏️ your line here", quest["starterCode"], quest["id"])
        boss_lines = [line for line in SERVER["boss"]["starterCode"].splitlines() if line.strip()]
        self.assertEqual(boss_lines, ["def first_uniq_char(s: str) -> int:"])
        # Quest 4 introduces set(); Quest 5 comes with Quest 3's tally book already written.
        self.assertIn("set(sentence)", BY_ID["masq-every-letter"]["solution"]["code"])
        self.assertIn("def tally(", BY_ID["masq-one-of-a-kind"]["starterCode"])

    def test_every_challenge_has_hidden_cases_and_the_boss_a_20000_guest_line(self):
        for challenge_id, challenge in self.challenges.items():
            private = len(challenge["tests"]["submit"]) - len(challenge["tests"]["run"])
            self.assertGreaterEqual(private, 6, challenge_id)
        boss = self.challenges["boss-prize-originality"]["tests"]["submit"]
        self.assertTrue(any(len(t["input"]["s"]) == 20_000 for t in boss))
        answers = [t["expected"] for t in boss]
        self.assertIn(-1, answers)
        self.assertIn(0, answers)
        self.assertTrue(any(a > 1000 for a in answers), "a one-of-a-kind guest at the very end of a long line")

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
        def statuses(result):
            return {c["caseId"]: c["status"] for c in result["cases"]}

        # Looking only AHEAD of each guest: the second A in "aabb" has no copy after it, but is a copy itself.
        ahead = "def first_uniq_char(s: str) -> int:\n    for i in range(len(s)):\n        if s[i] not in s[i + 1:]:\n            return i\n    return -1\n"
        run = self.grade(ahead, "boss-prize-originality", "run")
        self.assertEqual(statuses(run)["prize-pairs"], "wrong_answer")
        self.assertFalse(self.grade(ahead, "boss-prize-originality")["passed"])
        # One pass, stopping at the first mask not seen BEFORE: guest 0 always wins.
        one_pass = "def first_uniq_char(s: str) -> int:\n    seen = set()\n    for i in range(len(s)):\n        if s[i] not in seen:\n            return i\n        seen.add(s[i])\n    return -1\n"
        self.assertFalse(self.grade(one_pass, "boss-prize-originality", "run")["passed"])
        # Forgetting the -1.
        no_minus_one = BOSS.replace("    return -1\n", "")
        self.assertNotEqual(no_minus_one, BOSS)
        self.assertEqual(statuses(self.grade(no_minus_one, "boss-prize-originality", "run"))["prize-pairs"], "wrong_answer")
        # Handing back the mask instead of the position.
        letter = BOSS.replace("            return i\n", "            return s[i]\n")
        self.assertNotEqual(letter, BOSS)
        self.assertFalse(self.grade(letter, "boss-prize-originality", "run")["passed"])
        # Quest 1: the LAST palindrome instead of the first.
        last = "def first_palindrome(words):\n    answer = \"\"\n    for word in words:\n        if word == word[::-1]:\n            answer = word\n    return answer\n"
        self.assertFalse(self.grade(last, "masq-mirror-spell", "run")["passed"])
        # Quest 4: counting letters instead of different letters passes Run but not Submit.
        long_enough = "def check_if_pangram(sentence):\n    return len(sentence) >= 26\n"
        self.assertFalse(self.grade(long_enough, "masq-every-letter")["passed"])
        # Quest 5: "tally above 1" lists the copies, not the originals.
        copies = BY_ID["masq-one-of-a-kind"]["solution"]["code"].replace("if book[mask] == 1:", "if book[mask] > 1:")
        self.assertFalse(self.grade(copies, "masq-one-of-a-kind", "run")["passed"])

    def test_other_correct_ways_to_write_it_pass(self):
        variants = {
            "masq-mirror-spell": "def first_palindrome(words):\n    for i in range(len(words)):\n        if words[i] == \"\".join(reversed(words[i])):\n            return words[i]\n    return \"\"\n",
            "masq-how-many-dukes": "def count_mask(guests, mask):\n    return guests.count(mask)\n",
            "masq-tally-book": "def tally(guests):\n    book = {}\n    for mask in guests:\n        book[mask] = book.get(mask, 0) + 1\n    return book\n",
            "masq-every-letter": "def check_if_pangram(sentence):\n    return all(c in sentence for c in \"abcdefghijklmnopqrstuvwxyz\")\n",
            "masq-one-of-a-kind": "def one_of_a_kind(guests):\n    book = {m: guests.count(m) for m in set(guests)}\n    return [i for i, m in enumerate(guests) if book[m] == 1]\n",
            "boss-prize-originality": "def first_uniq_char(s: str) -> int:\n    for i, m in enumerate(s):\n        if s.count(m) == 1:\n            return i\n    return -1\n",
        }
        for challenge_id, source in variants.items():
            with self.subTest(challenge_id):
                result = self.grade(source, challenge_id)
                self.assertTrue(result["passed"], [(c["caseId"], c["status"]) for c in result["cases"] if not c["passed"]])

    def test_the_replay_is_loveleetcode(self):
        result = self.grade(BOSS, "boss-prize-originality", "run")
        self.assertEqual(result["replay"]["caseId"], "prize-loveleetcode")
        self.assertEqual(result["replay"]["arguments"]["s"], "loveleetcode")
        self.assertEqual(result["replay"]["actual"], 2)

    def test_the_region_file_is_small(self):
        data = gzip.compress(json.dumps(self.pack, separators=(",", ":")).encode(), mtime=0)
        self.assertLess(len(data), 20_000)


if __name__ == "__main__":
    unittest.main()
