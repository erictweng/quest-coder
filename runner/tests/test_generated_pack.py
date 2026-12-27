"""The production pack generator: valid packs, correct oracle, and private cases that catch hard-coding."""
from __future__ import annotations

import gzip
import json
import os
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.private_pack import BUNDLE_SCHEMA, load_private_pack, load_private_packs  # noqa: E402
from scripts.private_pack import generated_pack, ways  # noqa: E402

MAX_SUBMIT_WORKERS = 18  # the biggest one-process bosses: 17 cases + the traced replay
SERVER_PACK = json.loads((ROOT / "content/server/forest-of-patience-climbing-stairs.json").read_text())
SOLUTIONS = {item["id"]: item["solution"]["code"] for item in [*SERVER_PACK["quests"], SERVER_PACK["boss"]]}


class GeneratedPrivatePackTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.path = Path(cls.tmp.name) / "pack.json"
        result = subprocess.run([sys.executable, "scripts/private_pack.py", "generate-cases", str(cls.path)], cwd=ROOT, capture_output=True, text=True, timeout=30)
        assert result.returncode == 0, result.stderr
        cls.cli_output = result.stdout
        cls.bundle = json.loads(gzip.decompress(cls.path.read_bytes()))
        cls.pack = next(pack for pack in cls.bundle["packs"] if pack["slug"] == SERVER_PACK["slug"])

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def run_cli(self, source: str, challenge_id: str, mode: str = "submit", pack_slug: str | None = None):
        env = {**os.environ, "QUEST_CODER_PRIVATE_PACK_PATH": str(self.path)}
        payload = {"source": source, "packSlug": pack_slug or self.pack["slug"], "challengeId": challenge_id, "mode": mode}
        result = subprocess.run([sys.executable, "runner/quest_runner_cli.py"], cwd=ROOT, env=env, input=json.dumps(payload), text=True, capture_output=True, timeout=20)
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def test_oracle_matches_known_route_counts(self):
        self.assertEqual([ways(n) for n in range(8)], [1, 1, 2, 3, 5, 8, 13, 21])
        self.assertEqual(ways(45), 1836311903)

    def test_bundle_holds_every_server_region(self):
        self.assertEqual(self.bundle["schemaVersion"], BUNDLE_SCHEMA)
        regions = sorted(json.loads(path.read_text())["slug"] for path in (ROOT / "content/server").glob("*.json"))
        self.assertEqual(sorted(load_private_packs(self.path)), regions)

    def test_pack_is_valid_owner_only_and_never_printed(self):
        load_private_pack(SERVER_PACK["slug"], self.path)
        self.assertEqual(stat.S_IMODE(self.path.stat().st_mode), 0o600)
        # No case data (JSON objects/arrays or large answers) appears in the CLI output.
        self.assertNotIn("{", self.cli_output)
        self.assertNotIn("[", self.cli_output)
        self.assertNotIn(str(ways(45)), self.cli_output)
        self.assertIn("contents not printed", self.cli_output)

    def test_run_suite_is_public_and_submit_adds_new_private_cases(self):
        public = {item["id"]: item["tests"]["run"] for item in [*SERVER_PACK["quests"], SERVER_PACK["boss"]]}
        for challenge in self.pack["challenges"]:
            tests = challenge["tests"]
            self.assertEqual(tests["run"], public[challenge["id"]])
            private = tests["submit"][len(tests["run"]):]
            self.assertEqual(len(private), 8, challenge["id"])
            public_inputs = [case["input"] for case in tests["run"]]
            self.assertTrue(all(case["input"] not in public_inputs for case in private))
            self.assertIn(tests["replayCaseId"], {case["id"] for case in tests["run"]})

    def test_private_cases_respect_quest_constraints(self):
        by_id = {c["id"]: c["tests"]["submit"] for c in self.pack["challenges"]}
        months = [case["input"]["n"] for case in by_id["patience-pip-nests"]]
        self.assertTrue(all(0 <= n <= 30 for n in months))
        self.assertIn(30, months)                                  # plain recursion still has to finish month 30
        self.assertIn(1, months)                                   # a base case
        nights = [case["input"]["n"] for case in by_id["patience-ulla-moths"]]
        self.assertTrue(all(0 <= n <= 37 for n in nights))
        self.assertIn(37, nights)                                  # billions of calls without a ledger
        stairs = [case["input"]["cost"] for case in by_id["patience-mallow-thorns"]]
        self.assertTrue(all(2 <= len(cost) <= 500 and all(0 <= c <= 999 for c in cost) for cost in stairs))
        self.assertTrue(any(len(cost) == 500 for cost in stairs))  # the longest staircase
        self.assertIn([0, 0], stairs)                              # free steps: the answer can be 0
        self.assertTrue(all(1 <= case["input"]["n"] <= 45 for case in by_id["boss-old-bramblehorn"]))

    def test_every_reference_solution_passes_the_generated_pack(self):
        for pack in self.bundle["packs"]:
            server = json.loads((ROOT / f"content/server/{pack['slug']}.json").read_text())
            for item in [*server["quests"], *([server["boss"]] if "boss" in server else [])]:
                with self.subTest(item["id"]):
                    payload = self.run_cli(item["solution"]["code"], item["id"], pack_slug=pack["slug"])
                    self.assertTrue(payload["passed"], payload.get("status"))

    def test_no_submit_spawns_more_worker_processes_than_the_deadline_allows(self):
        # Each Submit case runs in a fresh worker process (two for a round trip: encode, then decode), plus the traced
        # replay (also two for a round trip), all inside the 5.5 s whole-Submit deadline. A worker costs ~0.2 s to start, so past ~18 processes a
        # correct answer can run out of time on a busy machine (Coo's boss did at 29). Pack fewer, richer cases instead.
        for pack in self.bundle["packs"]:
            for challenge in pack["challenges"]:
                with self.subTest(challenge["id"]):
                    per_case = 2 if "roundTrip" in (challenge.get("grading") or {}) else 1
                    self.assertLessEqual((len(challenge["tests"]["submit"]) + 1) * per_case, MAX_SUBMIT_WORKERS)

    def test_forest_reference_solutions_pass(self):
        for challenge_id, source in SOLUTIONS.items():
            with self.subTest(challenge_id):
                payload = self.run_cli(source, challenge_id)
                self.assertTrue(payload["passed"], payload.get("status"))

    def test_hard_coding_the_public_examples_fails_submit(self):
        hardcoded = "class Solution:\n    def climbStairs(self, n: int) -> int:\n        return {2: 2, 5: 8, 10: 89}.get(n, 0)\n"
        self.assertTrue(self.run_cli(hardcoded, "boss-old-bramblehorn", mode="run")["passed"])
        self.assertFalse(self.run_cli(hardcoded, "boss-old-bramblehorn")["passed"])

    def test_generator_refuses_to_overwrite(self):
        result = subprocess.run([sys.executable, "scripts/private_pack.py", "generate-cases", str(self.path)], cwd=ROOT, capture_output=True, text=True, timeout=30)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("refusing to overwrite", result.stderr)

    def test_each_generation_draws_different_private_ids(self):
        other = generated_pack()
        ids = lambda pack: {case["id"] for c in pack["challenges"] for case in c["tests"]["submit"][len(c["tests"]["run"]):]}
        self.assertFalse(ids(self.pack) & ids(other))


if __name__ == "__main__":
    unittest.main()


class GeneratedPackSizeTest(unittest.TestCase):
    def test_generated_pack_is_gzipped_and_every_region_fits_its_file(self):
        # Production bakes one <slug>.json.gz per region into the runner image (not one Secret Manager secret), so the
        # limit is per region: each must stay well under region_limit (48 KiB a region, 64 KiB a problem in a problem
        # set) so a new hidden case never trips a deploy.
        from scripts.private_pack import region_bytes, region_limit
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "pack.json"
            subprocess.run([sys.executable, "scripts/private_pack.py", "generate-cases", str(path)], cwd=ROOT, check=True, capture_output=True)
            data = path.read_bytes()
            self.assertEqual(data[:2], b"\x1f\x8b")
            bundle = json.loads(gzip.decompress(data))
            self.assertEqual(bundle["schemaVersion"], "quest-private-packs.v2")
            for pack in bundle["packs"]:
                self.assertLess(len(region_bytes(pack)), region_limit(pack) * 0.9, pack["slug"])

