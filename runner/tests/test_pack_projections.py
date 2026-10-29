"""scripts/build_pack_projections.py: the `presentation`/`leetcode` and `problemSet` checks (lib/leetcode-text.ts mirrors
the LeetCode rules for the browser)."""
from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from scripts.build_pack_projections import challenges, public_projection, validate_presentation, validate_problem_set  # noqa: E402

GRAPHS = json.loads((ROOT / "content/server/problems-graphs.json").read_text())
FOREST = json.loads((ROOT / "content/server/forest-of-patience-climbing-stairs.json").read_text())


class PresentationTests(unittest.TestCase):
    def test_real_content_passes(self):
        for pack in (GRAPHS, FOREST):
            for challenge in challenges(pack):
                validate_presentation(challenge, challenge["id"])

    def test_bad_leetcode_text_is_refused(self):
        good = copy.deepcopy(GRAPHS["quests"][0])
        cases = {
            "raw html": lambda c: c["leetcode"]["statement"].__setitem__(0, "<p>Given</p>"),
            "unbalanced code": lambda c: c["leetcode"]["statement"].__setitem__(0, "a `b"),
            "unclosed sup": lambda c: c["leetcode"]["constraints"].__setitem__(0, "`10^{4`"),
            "bad slug": lambda c: c["leetcode"].__setitem__("slug", "Number of Islands"),
            "bad difficulty": lambda c: c["leetcode"].__setitem__("difficulty", "medium"),
            "unknown key": lambda c: c["leetcode"].__setitem__("html", "<b>x</b>"),
            "no examples": lambda c: c["leetcode"].__setitem__("examples", []),
            "leetcode without presentation": lambda c: c.pop("presentation"),
            "presentation without leetcode": lambda c: c.pop("leetcode"),
            "other presentation": lambda c: c.__setitem__("presentation", "story"),
        }
        for name, spoil in cases.items():
            with self.subTest(name=name):
                bad = copy.deepcopy(good)
                spoil(bad)
                with self.assertRaises(ValueError):
                    validate_presentation(bad, name)


class ProblemSetTests(unittest.TestCase):
    def test_real_problem_set_and_region_pass(self):
        validate_problem_set(GRAPHS, "graphs")
        validate_problem_set(FOREST, "forest")
        self.assertEqual([c["id"] for c in challenges(GRAPHS)], ["lc-200-number-of-islands"])

    def test_bad_problem_sets_are_refused(self):
        cases = {
            "boss": lambda p: p.__setitem__("boss", FOREST["boss"]),
            "story": lambda p: p.__setitem__("story", {}),
            "island": lambda p: p.__setitem__("island", {"kind": "side", "after": 1}),
            "extra marker key": lambda p: p["problemSet"].__setitem__("order", 1),
            "empty category": lambda p: p.__setitem__("problemSet", {"category": " "}),
            "no quests": lambda p: p.__setitem__("quests", []),
            "locked quest": lambda p: p["quests"][0]["unlock"].__setitem__("requiresQuestIds", ["boss-old-bramblehorn"]),
        }
        for name, spoil in cases.items():
            with self.subTest(name=name):
                bad = copy.deepcopy(GRAPHS)
                spoil(bad)
                with self.assertRaises(ValueError):
                    validate_problem_set(bad, name)

    def test_a_region_without_boss_is_refused(self):
        bad = copy.deepcopy(FOREST)
        del bad["boss"]
        with self.assertRaises(ValueError):
            validate_problem_set(bad, "forest without boss")

    def test_public_projection_keeps_leetcode_text_and_drops_solutions_and_hint_text(self):
        projected = public_projection(GRAPHS)
        quest = projected["quests"][0]
        self.assertNotIn("boss", projected)
        self.assertNotIn("solution", quest)
        self.assertEqual(quest["leetcode"], GRAPHS["quests"][0]["leetcode"])
        self.assertTrue(all("text" not in hint for hint in quest["hints"]))


if __name__ == "__main__":
    unittest.main()
