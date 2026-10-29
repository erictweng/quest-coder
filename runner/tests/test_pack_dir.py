"""S1: hidden tests baked into the runner image as one gzipped pack per region (QUEST_CODER_PACK_DIR)."""
from __future__ import annotations

import gzip
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from runner.private_pack import ALLOWED_PACKS, PACK_DIR_ENV, PRIVATE_PACK_ENV, PrivatePackError, load_pack_dir, region_pack_file  # noqa: E402
from runner.service import app  # noqa: E402

FIXTURE = ROOT / "runner/tests/fixtures/non-production-private-pack.json"
SECRET_LIMIT = 65_536


def pack_cli(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, "scripts/private_pack.py", *args], cwd=ROOT, capture_output=True, text=True, timeout=60)


class PackDirGeneration(unittest.TestCase):
    def test_generate_cases_dir_writes_one_gzipped_pack_per_region(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "packs"
            result = pack_cli("generate-cases-dir", str(out))
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("contents not printed", result.stdout)
            files = sorted(p.name for p in out.iterdir())
            self.assertEqual(files, sorted(f"{slug}.json.gz" for slug in ALLOWED_PACKS))
            for name in files:
                data = (out / name).read_bytes()
                self.assertEqual(data[:2], b"\x1f\x8b")
                self.assertEqual(json.loads(gzip.decompress(data))["schemaVersion"], "quest-private-pack.v1")
                # No longer a hard limit (nothing goes into Secret Manager), but keep one region modest.
                self.assertLess(len(data), SECRET_LIMIT)
            self.assertEqual(sorted(load_pack_dir(out)), sorted(ALLOWED_PACKS))
            again = pack_cli("generate-cases-dir", str(out))
            self.assertNotEqual(again.returncode, 0, "must refuse to overwrite existing packs")

    def test_split_bundle_turns_the_ci_fixture_into_a_pack_dir(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = pack_cli("split-bundle", str(FIXTURE), tmp)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(sorted(load_pack_dir(Path(tmp))), sorted(ALLOWED_PACKS))


class PackDirLoading(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        pack_cli("split-bundle", str(FIXTURE), str(self.dir))

    def tearDown(self):
        self.tmp.cleanup()

    def test_a_missing_region_fails_closed(self):
        (self.dir / "spun-vault-binary-search.json.gz").unlink()
        with self.assertRaisesRegex(PrivatePackError, "missing for region spun-vault-binary-search"):
            load_pack_dir(self.dir)

    def test_a_file_holding_another_region_is_rejected(self):
        forest = self.dir / "forest-of-patience-climbing-stairs.json.gz"
        vault = self.dir / "spun-vault-binary-search.json.gz"
        vault.write_bytes(forest.read_bytes())
        with self.assertRaisesRegex(PrivatePackError, "must hold exactly"):
            load_pack_dir(self.dir)

    def test_unknown_slugs_never_become_paths(self):
        for slug in ("../etc/passwd", "made-up", ""):
            with self.assertRaises(PrivatePackError):
                region_pack_file(self.dir, slug)

    def test_each_run_only_sees_its_own_region(self):
        with mock.patch.dict(os.environ, {PACK_DIR_ENV: str(self.dir)}):
            env = app.worker_env("spun-vault-binary-search")
            self.assertEqual(env[PRIVATE_PACK_ENV], str(self.dir / "spun-vault-binary-search.json.gz"))
            self.assertNotIn(PACK_DIR_ENV, env)
            self.assertEqual(app.loaded_regions(), sorted(ALLOWED_PACKS))


class PackDirService(unittest.TestCase):
    """The real service in folder mode grades both regions and lists them on /ready."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        pack_cli("split-bundle", str(FIXTURE), cls.tmp.name)
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            cls.port = probe.getsockname()[1]
        env = {k: v for k, v in os.environ.items() if k != PRIVATE_PACK_ENV}
        env.update({"QUEST_CODER_RUNNER_TOKEN": "test-token", "QUEST_CODER_RUNNER_PORT": str(cls.port), PACK_DIR_ENV: cls.tmp.name})
        cls.proc = subprocess.Popen([sys.executable, "runner/service/app.py"], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{cls.port}/health", timeout=0.2)
                break
            except Exception:
                time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        cls.proc.wait(timeout=5)
        cls.tmp.cleanup()

    def call(self, path, body=None):
        request = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=None if body is None else json.dumps(body).encode(),
                                         headers={"authorization": "Bearer test-token", "content-type": "application/json"}, method="GET" if body is None else "POST")
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                return response.status, json.load(response)
        except urllib.error.HTTPError as error:
            return error.code, json.load(error)

    def test_ready_lists_every_region(self):
        status, body = self.call("/ready")
        self.assertEqual((status, body["regions"]), (200, sorted(ALLOWED_PACKS)))

    def test_both_regions_grade_from_their_own_files(self):
        for slug in ALLOWED_PACKS:
            server = json.loads((ROOT / f"content/server/{slug}.json").read_text())
            # Problem sets have no boss: grade their last problem instead.
            challenge = server.get("boss") or server["quests"][-1]
            status, body = self.call("/v1/runs", {"source": challenge["solution"]["code"], "packSlug": slug, "challengeId": challenge["id"], "mode": "submit"})
            self.assertEqual(status, 200, body)
            self.assertTrue(body["passed"], slug)

    def test_startup_fails_closed_without_every_region(self):
        with tempfile.TemporaryDirectory() as tmp:
            pack_cli("split-bundle", str(FIXTURE), tmp)
            (Path(tmp) / "forest-of-patience-climbing-stairs.json.gz").unlink()
            env = {k: v for k, v in os.environ.items() if k != PRIVATE_PACK_ENV}
            env.update({"QUEST_CODER_RUNNER_TOKEN": "t", "QUEST_CODER_RUNNER_PORT": "0", PACK_DIR_ENV: tmp})
            result = subprocess.run([sys.executable, "runner/service/app.py"], cwd=ROOT, env=env, capture_output=True, text=True, timeout=20)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("hidden tests missing for region forest-of-patience-climbing-stairs", result.stderr)


if __name__ == "__main__":
    unittest.main()
