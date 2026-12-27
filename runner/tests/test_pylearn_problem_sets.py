"""Problem sets imported from roycekim99/pylearn (scripts/pylearn_import), on the real runner path.

Every pack whose quests credit pylearn is checked here, so a new pattern needs no new test file:
- shape: an open problem set, registered under exactly its quest ids, Royce credited, rewards by LeetCode difficulty;
- cases: at most MAX_CASES per Submit, every input under the size cap, the CI fixture holds the public cases only;
- grading: the reference passes Run and Submit within the budget, the starter code fails, and each problem's
  `too_slow` answer (overrides.py: correct but brute force) fails Submit on time alone, so the large case is real.
With PYLEARN_SRC pointing at a pylearn checkout, the importer must also reproduce every committed file exactly.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts/pylearn_import"))

import overrides  # noqa: E402
from runner.private_pack import ALLOWED_PACKS, validate_private_bundle  # noqa: E402
from runner.quest_runner import run_challenge  # noqa: E402
from runner.quest_runner_cli import TOTAL_BUDGET_MS  # noqa: E402
from scripts.private_pack import check_region_size, generated_pack  # noqa: E402

MAX_CASES = 15
MAX_CASE_BYTES = 150_000
TIME_FAILURES = {"loop_guard"}
FIXTURE = json.loads((ROOT / "runner/tests/fixtures/non-production-private-pack.json").read_text())


def pylearn_packs() -> list[dict]:
    packs = [json.loads(p.read_text()) for p in sorted((ROOT / "content/server").glob("problems-*.json"))]
    return [p for p in packs if any(q.get("leetcode", {}).get("credit", {}).get("project") == "pylearn" for q in p["quests"])]


PACKS = pylearn_packs()


class PylearnProblemSetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.generated = {pack["slug"]: generated_pack(pack["slug"]) for pack in PACKS}
        for bundle in cls.generated.values():
            validate_private_bundle(bundle)

    def grade(self, slug: str, challenge_id: str, source: str, mode: str = "submit"):
        bundle = self.generated[slug]
        challenge = next(c for c in bundle["challenges"] if c["id"] == challenge_id)
        tests = challenge["tests"][mode]
        replay = next(t for t in challenge["tests"]["submit"] if t["id"] == challenge["tests"]["replayCaseId"])
        started = time.perf_counter()
        result = run_challenge(source, challenge, bundle["runtime"], tests, replay_test=replay, mode=mode, isolate=True, total_budget_ms=TOTAL_BUDGET_MS)
        return result, time.perf_counter() - started

    def test_there_is_at_least_one_pylearn_pack(self):
        self.assertEqual(sorted(p["slug"] for p in PACKS), ["problems-1d-dp", "problems-2d-dp", "problems-advanced-graphs", "problems-backtracking", "problems-binary-search", "problems-bit-manipulation", "problems-graphs-pylearn", "problems-greedy", "problems-heap", "problems-intervals", "problems-math-geometry", "problems-sliding-window", "problems-stack", "problems-tries", "problems-two-pointers"])

    def test_shape_registration_credit_and_rewards(self):
        for pack in PACKS:
            self.assertEqual(set(pack["problemSet"]), {"category"})
            for key in ("boss", "story", "island", "hashbury", "review"):
                self.assertNotIn(key, pack)
            self.assertEqual(ALLOWED_PACKS[pack["slug"]], frozenset(q["id"] for q in pack["quests"]))
            public = json.loads((ROOT / f"content/public/{pack['slug']}.json").read_text())
            for quest, pub in zip(pack["quests"], public["quests"]):
                with self.subTest(quest=quest["id"]):
                    lc = quest["leetcode"]
                    self.assertEqual(lc["credit"], overrides.CREDIT)
                    self.assertEqual(quest["id"], f"lc-{lc['number']}-" + quest["id"].split("-", 2)[2])
                    self.assertEqual(quest["rewards"], overrides.REWARDS[lc["difficulty"]])
                    self.assertEqual(quest["unlock"]["requiresQuestIds"], [])
                    self.assertEqual(quest["starterCode"], quest["signature"] + "\n        pass\n")
                    self.assertNotIn("solution", pub)
                    self.assertTrue(all(set(h) == {"id", "cost"} for h in pub["hints"]))

    def test_case_counts_sizes_and_ci_fixture(self):
        for pack in PACKS:
            bundle = self.generated[pack["slug"]]
            check_region_size(bundle)
            fixture = next(p for p in FIXTURE["packs"] if p["slug"] == pack["slug"])
            for quest in pack["quests"]:
                with self.subTest(quest=quest["id"]):
                    challenge = next(c for c in bundle["challenges"] if c["id"] == quest["id"])
                    submit = challenge["tests"]["submit"]
                    self.assertLessEqual(len(submit), MAX_CASES)
                    self.assertGreater(len(submit), len(quest["tests"]["run"]), "has hidden cases")
                    for case in submit:
                        self.assertLessEqual(len(json.dumps(case["input"])), MAX_CASE_BYTES, case["id"])
                    ci = next(c for c in fixture["challenges"] if c["id"] == quest["id"])
                    self.assertEqual(ci["tests"]["run"], quest["tests"]["run"])
                    self.assertEqual(ci["tests"]["submit"], quest["tests"]["run"])
                    self.assertEqual(ci.get("grading"), quest.get("grading"))

    def test_reference_passes_run_and_submit_within_the_budget(self):
        for pack in PACKS:
            for quest in pack["quests"]:
                with self.subTest(quest=quest["id"]):
                    self.assertTrue(self.grade(pack["slug"], quest["id"], quest["solution"]["code"], "run")[0]["passed"])
                    result, seconds = self.grade(pack["slug"], quest["id"], quest["solution"]["code"])
                    self.assertTrue(result["passed"], [(c["caseId"], c["status"], c.get("error")) for c in result["cases"] if c["status"] != "passed"])
                    self.assertLess(seconds, TOTAL_BUDGET_MS / 1000 * 0.6, f"{seconds:.2f}s")
                    self.assertLess(len(json.dumps(result)), 900_000)

    def test_starter_code_fails_submit(self):
        for pack in PACKS:
            for quest in pack["quests"]:
                with self.subTest(quest=quest["id"]):
                    self.assertFalse(self.grade(pack["slug"], quest["id"], quest["starterCode"])[0]["passed"])

    def test_a_correct_but_too_slow_answer_fails_on_time_alone(self):
        for pack in PACKS:
            for quest in pack["quests"]:
                slow = overrides.PROBLEMS[quest["leetcode"]["number"]].get("too_slow")
                if not slow:
                    continue
                with self.subTest(quest=quest["id"]):
                    result, seconds = self.grade(pack["slug"], quest["id"], slow)
                    failed = [(c["caseId"], c["status"]) for c in result["cases"] if c["status"] != "passed"]
                    self.assertFalse(result["passed"], f"{quest['id']}: too_slow passed Submit")
                    self.assertTrue(failed and all(status in TIME_FAILURES for _, status in failed), failed)
                    self.assertLess(seconds, TOTAL_BUDGET_MS / 1000 + 1, f"{seconds:.2f}s")
                    self.assertLess(len(json.dumps(result)), 950_000)

    @unittest.skipUnless(os.environ.get("PYLEARN_SRC"), "set PYLEARN_SRC to a pylearn checkout to re-run the importer")
    def test_importer_reproduces_every_committed_file(self):
        uv = shutil.which("uv")
        self.assertIsNotNone(uv, "the importer runs pylearn on Python 3.12+ through uv")
        done = subprocess.run([uv, "run", "--no-project", "--python", "3.13", str(ROOT / "scripts/pylearn_import/import_pylearn.py"),
                               "--src", os.environ["PYLEARN_SRC"], "--check"], capture_output=True, text=True,
                              env={k: v for k, v in os.environ.items() if k != "PYTHONPATH"})
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)


if __name__ == "__main__":
    unittest.main()
