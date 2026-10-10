"""Hashbury errand plumbing on the runner side: the test-only fixture pack, the `hashbury` marker check and the
per-errand hidden-case convention. No real Hashbury pack exists yet; the fixture never reaches production."""
from __future__ import annotations

import json
import os
import random
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.private_pack import (  # noqa: E402
    ALLOWED_PACKS, PACK_DIR_ENV, PRIVATE_PACK_ENV, TEST_PACKS_ENV, PrivatePackError, allowed_packs, load_private_packs, validate_private_bundle,
)
from scripts.build_pack_projections import validate_hashbury, validate_server_source  # noqa: E402
from scripts.private_pack import hidden_case_generator  # noqa: E402

BUNDLE = ROOT / "runner/tests/fixtures/non-production-private-pack.json"
FIXTURE_SERVER = ROOT / "tests/fixtures/hashbury/hashbury-fixture.json"
FIXTURE_IDS = frozenset({"hashbury-fixture-a", "hashbury-fixture-b", "boss-hashbury-fixture"})


def flag(on: bool, **extra: str):
    env = {k: v for k, v in os.environ.items() if k not in (TEST_PACKS_ENV, PACK_DIR_ENV)}
    if on:
        env[TEST_PACKS_ENV] = "1"
    env.update(extra)
    return mock.patch.dict(os.environ, env, clear=True)


class FixturePackTests(unittest.TestCase):
    def test_without_the_flag_the_fixture_is_invisible(self):
        with flag(False):
            self.assertNotIn("hashbury-fixture", load_private_packs(BUNDLE))
            self.assertEqual(allowed_packs(BUNDLE), ALLOWED_PACKS)
        self.assertNotIn("hashbury-fixture", ALLOWED_PACKS)

    def test_with_the_flag_the_fixture_is_gradable_with_its_own_ids(self):
        with flag(True):
            self.assertIn("hashbury-fixture", load_private_packs(BUNDLE))
            self.assertEqual(allowed_packs(BUNDLE)["hashbury-fixture"], FIXTURE_IDS)

    def test_the_flag_never_applies_to_the_production_folder(self):
        with flag(True, **{PACK_DIR_ENV: "/app/packs"}):
            self.assertNotIn("hashbury-fixture", load_private_packs(BUNDLE))

    def test_a_test_pack_needs_the_labelled_fixture_bundle_and_public_cases_only(self):
        raw = json.loads(BUNDLE.read_text())
        test_pack = next(p for p in raw["packs"] if p["slug"] == "hashbury-fixture")
        unlabelled = {"schemaVersion": raw["schemaVersion"], "packs": [test_pack]}
        with flag(True):
            self.assertEqual(validate_private_bundle(unlabelled), {})
            secret = json.loads(json.dumps(test_pack))
            secret["challenges"][0]["tests"]["submit"].append({"id": "hidden", "input": {}, "expected": 2})
            with self.assertRaises(PrivatePackError):
                validate_private_bundle({**raw, "packs": [secret]})

    def test_the_fixture_grades_through_the_real_runner_cli(self):
        server = json.loads(FIXTURE_SERVER.read_text())
        env = {"PATH": os.environ.get("PATH", ""), "PYTHONPATH": str(ROOT), "PYTHONDONTWRITEBYTECODE": "1", PRIVATE_PACK_ENV: str(BUNDLE), TEST_PACKS_ENV: "1"}

        def run(source: str, challenge_id: str, env=env):
            payload = {"source": source, "packSlug": "hashbury-fixture", "challengeId": challenge_id, "mode": "submit"}
            proc = subprocess.run([sys.executable, "runner/quest_runner_cli.py"], cwd=ROOT, input=json.dumps(payload).encode(), capture_output=True, env=env, timeout=30)
            return proc.returncode, (json.loads(proc.stdout) if proc.returncode == 0 else proc.stderr.decode())

        for challenge in [*server["quests"], server["boss"]]:
            code, result = run(challenge["solution"]["code"], challenge["id"])
            self.assertEqual(code, 0, result)
            self.assertTrue(result["passed"], (challenge["id"], result.get("status")))
        code, result = run("def has_repeat(nums):\n    return False\n", "boss-hashbury-fixture")
        self.assertEqual(code, 0, result)
        self.assertFalse(result["passed"])
        # Without the flag the runner refuses the fixture outright.
        code, _ = run(server["boss"]["solution"]["code"], "boss-hashbury-fixture", env={k: v for k, v in env.items() if k != TEST_PACKS_ENV})
        self.assertNotEqual(code, 0)


class MarkerTests(unittest.TestCase):
    def test_fixture_server_pack_passes_the_projection_checks(self):
        validate_server_source(json.loads(FIXTURE_SERVER.read_text()), FIXTURE_SERVER)

    def test_marker_rules(self):
        validate_hashbury({"hashbury": {"n": 9}, "status": "validated"}, "x")
        validate_hashbury({"status": "validated"}, "x")
        for bad in ({"n": 0}, {"n": 10}, {"n": "1"}, {"n": True}, {"n": 1, "lane": 2}, [1], None):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate_hashbury({"hashbury": bad, "status": "preview"}, "x")
        with self.assertRaises(ValueError):
            validate_hashbury({"hashbury": {"n": 1}, "island": {"kind": "side", "after": 1}, "status": "preview"}, "x")
        with self.assertRaises(ValueError):
            validate_hashbury({"hashbury": {"n": 1}, "status": "draft"}, "x")


class HiddenCaseConventionTests(unittest.TestCase):
    def test_an_errand_adds_a_file_not_a_registry_line(self):
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, "hashbury_demo.py").write_text(
                "def hidden_cases(challenge_id, public_inputs, rng):\n"
                "    return [({'nums': [1, 1]}, True), ({'nums': [1, 2]}, False), ({'nums': [1, 1]}, True), ({'nums': [9]}, False)]\n"
            )
            generate = hidden_case_generator("hashbury-demo", Path(tmp))
            cases = generate("boss-demo", [{"nums": [9]}], random.Random(1))
            self.assertEqual([c["input"] for c in cases], [{"nums": [1, 1]}, {"nums": [1, 2]}], "public and repeated inputs are dropped")
            self.assertTrue(all(c["id"].startswith("p-") for c in cases))
            self.assertIsNone(hidden_case_generator("hashbury-missing", Path(tmp)))

    def test_existing_regions_keep_their_generators(self):
        for slug in ALLOWED_PACKS:
            self.assertIsNotNone(hidden_case_generator(slug), slug)


if __name__ == "__main__":
    unittest.main()
