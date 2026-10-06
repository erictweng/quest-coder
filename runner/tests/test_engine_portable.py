"""The engine also runs in the browser (Pyodide): no `resource`, no SIGALRM, no subprocesses.

These tests load a fresh copy of the engine with those hidden and check it still grades and still
stops runaway loops (through the tracer deadline instead of the alarm).
"""
from __future__ import annotations

import builtins
import importlib
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HIDDEN = {"resource", "subprocess", "runner.bounded_subprocess"}


def load_browser_like_engine():
    real_import = builtins.__import__

    def fake_import(name, *args, **kwargs):
        if name in HIDDEN:
            raise ImportError(f"No module named {name!r}")
        return real_import(name, *args, **kwargs)

    saved = {name: sys.modules.pop(name) for name in ("runner.quest_runner", "runner.browser_run") if name in sys.modules}
    try:
        with mock.patch.object(builtins, "__import__", fake_import), mock.patch.object(sys, "platform", "emscripten"):
            engine = importlib.import_module("runner.quest_runner")
            browser = importlib.import_module("runner.browser_run")
    finally:
        for name in ("runner.quest_runner", "runner.browser_run"):
            sys.modules.pop(name, None)
        sys.modules.update(saved)
    return engine, browser


def public_challenge(slug: str, challenge_id: str):
    pack = json.loads((ROOT / f"content/public/{slug}.json").read_text())
    challenge = next(c for c in pack["quests"] + [pack["boss"]] if c["id"] == challenge_id)
    return challenge, pack["runtime"]


class BrowserLikeEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine, cls.browser = load_browser_like_engine()

    def test_optional_modules_are_really_absent(self):
        self.assertIsNone(self.engine.resource)
        self.assertIsNone(self.engine.subprocess)
        self.assertFalse(self.engine.HAS_ALARM)

    def test_reference_solution_passes_run_with_a_replay(self):
        challenge, runtime = public_challenge("spun-vault-binary-search", "boss-mimic-king")
        source = json.loads((ROOT / "content/server/spun-vault-binary-search.json").read_text())["boss"]["solution"]["code"]
        result = json.loads(self.browser.run_public(source, json.dumps(challenge), json.dumps(runtime)))
        self.assertTrue(result["passed"], result["status"])
        self.assertEqual(result["execution"]["mode"], "run")
        self.assertEqual(result["execution"]["replayCaseId"], challenge["tests"]["replayCaseId"])
        self.assertGreater(len(result["replay"]["events"]), 5)
        self.assertEqual(result["cases"][0]["summary"]["memoryKb"], 0)

    def test_an_infinite_loop_is_stopped_by_the_tracer_deadline(self):
        challenge, runtime = public_challenge("forest-of-patience-climbing-stairs", "boss-old-bramblehorn")
        source = "class Solution:\n    def climbStairs(self, n):\n        while True:\n            n += 1\n"
        result = json.loads(self.browser.run_public(source, json.dumps(challenge), json.dumps({**runtime, "timeLimitMs": 300})))
        self.assertEqual(result["status"], "loop_guard")
        self.assertEqual(result["cases"][0]["error"]["message"], "execution exceeded wall-time guard")

    def test_blocked_source_is_still_refused(self):
        challenge, runtime = public_challenge("forest-of-patience-climbing-stairs", "boss-old-bramblehorn")
        result = json.loads(self.browser.run_public("import os\n", json.dumps(challenge), json.dumps(runtime)))
        self.assertFalse(result["passed"])
        self.assertIn("imports are disabled", result["cases"][0]["error"]["message"])


if __name__ == "__main__":
    unittest.main()
