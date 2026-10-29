"""Problem set · Graphs (problems-graphs): LeetCode 200, Number of Islands, on the real runner path.

The pack is freshly generated with scripts/private_pack.py (public Run cases + scripts/hidden_cases/problems_graphs.py),
validated like the mounted pack, and graded in isolated workers under the whole-Submit deadline (TOTAL_BUDGET_MS).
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
from scripts.hidden_cases.problems_graphs import MAX_ISLAND, count_islands, largest_island  # noqa: E402
from scripts.private_pack import check_region_size, generated_pack  # noqa: E402

SLUG = "problems-graphs"
ID = "lc-200-number-of-islands"
FIXTURE = ROOT / "runner/tests/fixtures/non-production-private-pack.json"
SERVER = json.loads((ROOT / f"content/server/{SLUG}.json").read_text())
PUBLIC = json.loads((ROOT / f"content/public/{SLUG}.json").read_text())
QUEST = SERVER["quests"][0]
HEAD = "class Solution:\n    def numIslands(self, grid: List[List[str]]) -> int:\n"
RECURSIVE_DFS = HEAD + """        rows, cols = len(grid), len(grid[0])
        def sink(r, c):
            if r < 0 or c < 0 or r >= rows or c >= cols or grid[r][c] != "1":
                return
            grid[r][c] = "0"
            sink(r + 1, c)
            sink(r - 1, c)
            sink(r, c + 1)
            sink(r, c - 1)
        count = 0
        for r in range(rows):
            for c in range(cols):
                if grid[r][c] == "1":
                    count += 1
                    sink(r, c)
        return count
"""
BFS_DEQUE_FREE = HEAD + """        rows, cols = len(grid), len(grid[0])
        count = 0
        for r in range(rows):
            for c in range(cols):
                if grid[r][c] == "1":
                    count += 1
                    grid[r][c] = "0"
                    queue = [(r, c)]
                    head = 0
                    while head < len(queue):
                        i, j = queue[head]
                        head += 1
                        for x, y in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                            if 0 <= x < rows and 0 <= y < cols and grid[x][y] == "1":
                                grid[x][y] = "0"
                                queue.append((x, y))
        return count
"""
WRONG = {
    # Diagonal neighbours joined: the checkerboard and the public diagonals case become one island.
    "diagonals_connect": RECURSIVE_DFS.replace("            sink(r, c - 1)\n", "            sink(r, c - 1)\n            sink(r + 1, c + 1)\n            sink(r - 1, c - 1)\n            sink(r + 1, c - 1)\n            sink(r - 1, c + 1)\n"),
    # Every land cell counted (no walk): right only when every island is one cell.
    "counts_land_cells": HEAD + "        return sum(row.count(\"1\") for row in grid)\n",
    # Only looks right and down from the island's first cell: misses land that hangs back to the left.
    "walks_right_and_down_only": RECURSIVE_DFS.replace("            sink(r - 1, c)\n", "").replace("            sink(r, c - 1)\n", ""),
    # Edges wrap around like a globe.
    "edges_wrap": HEAD + """        rows, cols = len(grid), len(grid[0])
        def sink(r, c):
            r, c = r % rows, c % cols
            if grid[r][c] != "1":
                return
            grid[r][c] = "0"
            sink(r + 1, c)
            sink(r - 1, c)
            sink(r, c + 1)
            sink(r, c - 1)
        count = 0
        for r in range(rows):
            for c in range(cols):
                if grid[r][c] == "1":
                    count += 1
                    sink(r, c)
        return count
""",
}


class ProblemsGraphsPackTests(unittest.TestCase):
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

    def test_pack_shape_is_an_open_problem_set_without_boss_or_story(self):
        self.assertEqual(SERVER["problemSet"], {"category": "Graphs"})
        for key in ("boss", "story", "island", "hashbury", "review"):
            self.assertNotIn(key, SERVER)
        self.assertEqual([q["id"] for q in SERVER["quests"]], [ID])
        self.assertEqual(ALLOWED_PACKS[SLUG], frozenset({ID}))
        self.assertEqual(QUEST["unlock"]["requiresQuestIds"], [])
        self.assertEqual(QUEST["rewards"], {"xp": 40, "gold": 15})
        self.assertEqual(QUEST["difficulty"], 2)
        self.assertEqual(QUEST["entrypoint"], "Solution().numIslands")
        self.assertEqual(QUEST["starterCode"], HEAD + "        pass\n")
        self.assertEqual(QUEST["presentation"], "interactive")
        self.assertEqual((QUEST["leetcode"]["number"], QUEST["leetcode"]["slug"], QUEST["leetcode"]["difficulty"]), (200, "number-of-islands", "Medium"))
        self.assertNotIn("story", QUEST)

    def test_public_projection_keeps_the_leetcode_text_and_drops_solution_and_hint_text(self):
        quest = PUBLIC["quests"][0]
        self.assertEqual(quest["leetcode"], QUEST["leetcode"])
        self.assertNotIn("solution", quest)
        self.assertTrue(all(set(h) == {"id", "cost"} for h in quest["hints"]))
        self.assertNotIn(QUEST["solution"]["code"], json.dumps(PUBLIC))

    def test_run_cases_are_the_two_leetcode_examples_plus_the_diagonals_case(self):
        run = QUEST["tests"]["run"]
        self.assertEqual([c["id"] for c in run], ["example-1", "example-2", "diagonals-dont-connect"])
        self.assertEqual([c["expected"] for c in run], [1, 3, 3])
        for case in run:
            self.assertEqual(count_islands(case["input"]["grid"]), case["expected"], case["id"])
        self.assertIn('["1","1","1","1","0"]', QUEST["leetcode"]["examples"][0]["input"].replace(" ", ""))

    def test_hidden_cases_cover_the_edges_within_constraints_and_keep_islands_small(self):
        hidden = self.challenge["tests"]["submit"][len(self.challenge["tests"]["run"]):]
        grids = [case["input"]["grid"] for case in hidden]
        self.assertEqual(len(hidden), 12)  # each case is a worker process: 15 per Submit with the public cases
        for case in hidden:
            grid = case["input"]["grid"]
            self.assertTrue(1 <= len(grid) <= 300 and all(1 <= len(row) <= 300 and len(row) == len(grid[0]) for row in grid))
            self.assertTrue(all(cell in ("0", "1") and type(cell) is str for row in grid for cell in row))
            self.assertEqual(case["expected"], count_islands(grid))
            self.assertLessEqual(largest_island(grid), MAX_ISLAND)
        self.assertIn([["1"]], grids)
        self.assertIn([["0"]], grids)
        self.assertTrue(any(len(g) == 1 and len(g[0]) > 1 for g in grids), "a single row")
        self.assertTrue(any(len(g[0]) == 1 and len(g) > 1 for g in grids), "a single column")
        self.assertTrue(any(all(c == "0" for row in g for c in row) and len(g) > 1 for g in grids), "all water")
        self.assertTrue(any(all(c == "1" for row in g for c in row) and len(g) > 1 for g in grids), "all land")
        self.assertGreaterEqual(max(len(g) * len(g[0]) for g in grids), 20_000, "one large grid")
        check_region_size(self.pack)

    def test_reference_and_a_recursive_dfs_pass_submit_within_the_runner_budget(self):
        for name, source in (("reference", QUEST["solution"]["code"]), ("recursive dfs", RECURSIVE_DFS), ("bfs", BFS_DEQUE_FREE)):
            with self.subTest(name=name):
                result, seconds = self.grade(source)
                self.assertTrue(result["passed"], [(c["caseId"], c["status"], c.get("error")) for c in result["cases"] if c["status"] != "passed"])
                self.assertLess(seconds, TOTAL_BUDGET_MS / 1000 * 0.6, f"{name} took {seconds:.2f}s")
                self.assertLess(len(json.dumps(result)), 500_000)
                print(f"\n  {name}: Submit {seconds:.2f}s, {len(self.challenge['tests']['submit'])} cases, {len(json.dumps(result))} bytes", file=sys.stderr)

    def test_reference_passes_run(self):
        result, _ = self.grade(QUEST["solution"]["code"], mode="run")
        self.assertTrue(result["passed"])

    def test_plausible_wrong_answers_fail_submit(self):
        for name, source in WRONG.items():
            with self.subTest(name=name):
                result, _ = self.grade(source)
                self.assertFalse(result["passed"], name)
                self.assertLess(len(json.dumps(result)), 900_000, name)

    def test_ci_fixture_holds_only_the_public_run_cases(self):
        fixture = next(p for p in json.loads(FIXTURE.read_text())["packs"] if p["slug"] == SLUG)
        (challenge,) = fixture["challenges"]
        self.assertEqual(challenge["tests"]["run"], QUEST["tests"]["run"])
        self.assertEqual(challenge["tests"]["submit"], QUEST["tests"]["run"])
        self.assertEqual(challenge["tests"]["replayCaseId"], QUEST["tests"]["replayCaseId"])
        self.assertEqual(challenge["signature"], QUEST["signature"])


if __name__ == "__main__":
    unittest.main()
