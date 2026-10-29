"""The runner's region allowlist, the server content and the private pack loader agree."""
from __future__ import annotations

import json
import math
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.private_pack import ALLOWED_PACKS, PrivatePackError, load_private_pack, load_private_packs, validate_private_bundle  # noqa: E402
from runner.quest_runner import default_open_budget, run_submission  # noqa: E402

FIXTURE = ROOT / "runner/tests/fixtures/non-production-private-pack.json"


def server_packs():
    return [json.loads(path.read_text()) for path in sorted((ROOT / "content/server").glob("*.json"))]


class PackRegistryTests(unittest.TestCase):
    def test_allowlist_matches_server_content(self):
        content = {pack["slug"]: frozenset(c["id"] for c in [*pack["quests"], *([pack["boss"]] if "boss" in pack else [])]) for pack in server_packs()}
        self.assertEqual(ALLOWED_PACKS, content)

    def test_v1_single_pack_still_loads_as_a_bundle_of_one(self):
        single = json.loads(FIXTURE.read_text())["packs"][0]
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "pack.json"
            path.write_text(json.dumps(single))
            self.assertEqual(list(load_private_packs(path)), ["forest-of-patience-climbing-stairs"])
            self.assertEqual(load_private_pack("forest-of-patience-climbing-stairs", path)["slug"], "forest-of-patience-climbing-stairs")

    def test_ci_fixture_bundle_covers_every_region(self):
        self.assertEqual(sorted(load_private_packs(FIXTURE)), sorted(ALLOWED_PACKS))

    def test_bundle_rules(self):
        single = json.loads(FIXTURE.read_text())["packs"][0]
        self.assertEqual(list(validate_private_bundle({"schemaVersion": "quest-private-packs.v2", "packs": [single]})), [single["slug"]])
        for bad in (
            {"schemaVersion": "quest-private-packs.v2", "packs": []},
            {"schemaVersion": "quest-private-packs.v2", "packs": [single, single]},
            {"schemaVersion": "quest-private-packs.v2", "packs": [{**single, "slug": "made-up-region"}]},
            {"schemaVersion": "quest-private-packs.v9", "packs": [single]},
        ):
            with self.subTest(bad=str(bad)[:60]), self.assertRaises(PrivatePackError):
                validate_private_bundle(bad)

    def test_a_region_missing_from_the_bundle_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "pack.json"
            path.write_text(json.dumps(json.loads(FIXTURE.read_text())["packs"][0]))
            with self.assertRaises(PrivatePackError):
                load_private_pack("some-other-region", path)


SEARCH = """def search(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if nums[mid] == target:
            return mid
        if nums[lo] <= nums[mid]:
            if nums[lo] <= target < nums[mid]:
                hi = mid - 1
            else:
                lo = mid + 1
        else:
            if nums[mid] < target <= nums[hi]:
                lo = mid + 1
            else:
                hi = mid - 1
    return -1
"""
SCAN = """def search(nums, target):
    for i in range(len(nums)):
        if nums[i] == target:
            return i
    return -1
"""


class OpenBudgetTests(unittest.TestCase):
    """array_open: a lockpick per distinct chest opened; looking at an open chest again is free."""

    def cases(self):
        big = list(range(3, 3003, 3))
        big = big[613:] + big[:613]
        return [
            {"id": "small", "input": {"nums": [40, 47, 55, 63, 71, 84, 96, 5, 12, 18, 23, 31], "target": 18}, "expected": 9},
            {"id": "two", "input": {"nums": [61, 14], "target": 14}, "expected": 1},
            {"id": "big", "input": {"nums": big, "target": big[402]}, "expected": 402},
            {"id": "forged", "input": {"nums": big, "target": 4}, "expected": -1},
        ]

    def run_with(self, source):
        return run_submission(source, self.cases(), entrypoint="search", budget_unit="array_open",
                              budget_for=lambda test: default_open_budget(len(test["input"]["nums"])), mode="submit")

    def test_budget_formula(self):
        self.assertEqual(default_open_budget(12), 2 * math.ceil(math.log2(13)) + 2)
        self.assertEqual(default_open_budget(1000), 22)

    def test_binary_search_fits_and_rereads_are_free(self):
        result = self.run_with(SEARCH)
        self.assertTrue(result["passed"], [(c["caseId"], c["status"], c["budget"]) for c in result["cases"]])
        for case in result["cases"]:
            self.assertEqual(case["budget"]["unit"], "array_open")
            self.assertLessEqual(case["budget"]["used"], case["budget"]["limit"])
        small = result["cases"][0]["budget"]
        self.assertEqual(small["limit"], default_open_budget(12))

    def test_a_scan_runs_out_of_lockpicks_on_the_big_vault(self):
        result = self.run_with(SCAN)
        statuses = {case["caseId"]: case["status"] for case in result["cases"]}
        self.assertEqual(statuses["big"], "over_budget")
        self.assertEqual(statuses["forged"], "over_budget")
        self.assertEqual(result["status"], "over_budget")

    def test_replay_read_events_carry_the_opened_count(self):
        result = self.run_with(SEARCH)
        reads = [e for e in result["replay"]["events"] if e.get("kind") == "read"]
        self.assertTrue(reads)
        self.assertEqual(reads[-1]["openedCount"], len({e["ref"]["index"] for e in reads}))


if __name__ == "__main__":
    unittest.main()
