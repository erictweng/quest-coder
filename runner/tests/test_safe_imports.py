"""Imports a pack allows (runtime.importsAllowed): stand-in modules with listed names only, on every grading path.

Packs that allow nothing keep refusing every import. A pack that allows modules gets the LeetCode staples
(collections, heapq, bisect, ...) but never the real module object, so nothing it holds reaches sys, os or a
module's own globals. Frame attributes are refused by name because a generator's frame leads to real globals.
"""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner import quest_runner  # noqa: E402
from runner.private_pack import PrivatePackError, validate_private_bundle  # noqa: E402
from runner.quest_runner import SAFE_MODULES, allowed_imports, execute_case, execute_case_isolated, run_challenge  # noqa: E402

ALL = tuple(SAFE_MODULES)


def run(source: str, imports=ALL, isolated: bool = False, **inputs):
    options = dict(entrypoint="Solution().solve", trace=False, timeout_ms=2000, max_events=100, imports=imports)
    return (execute_case_isolated if isolated else execute_case)(source, inputs, **options)


def solution(body: str, header: str = "") -> str:
    return header + "class Solution:\n    def solve(self, nums):\n" + "".join(f"        {line}\n" for line in body.splitlines())


class SafeImportTests(unittest.TestCase):
    def assert_refused(self, source: str, message: str, imports=ALL):
        result = run(source, imports, nums=[1])
        self.assertIsNotNone(result["error"], source)
        self.assertIn(message, result["error"]["message"], source)

    def test_packs_that_allow_nothing_still_refuse_every_import(self):
        self.assert_refused(solution("return 1", "import heapq\n"), "imports are disabled", imports=())
        self.assert_refused(solution("return 1", "from typing import List\n"), "imports are disabled", imports=())

    def test_the_staples_work_in_every_import_form(self):
        cases = {
            "from collections import Counter\n": "return Counter(nums).most_common(1)[0][0]",
            "import collections\n": "return collections.Counter(nums).most_common(1)[0][0]",
            "import heapq as hq\n": "h = list(nums)\nhq.heapify(h)\nreturn hq.heappop(h)",
            "from bisect import bisect_left\n": "return bisect_left(sorted(nums), 2)",
            "from functools import lru_cache\n": "@lru_cache(None)\ndef f(i):\n    return 0 if i < 0 else nums[i] + f(i - 1)\nreturn f(len(nums) - 1)",
            "from itertools import accumulate\n": "return list(accumulate(nums))[-1]",
            "import math\n": "return math.gcd(*nums) + math.isqrt(16)",
            "from operator import add\n": "return add(nums[0], nums[1])",
            "from typing import List, Optional\n": "x: List[int] = list(nums)\nreturn x[0]",
            "from collections import deque, defaultdict\n": "q = deque(nums)\nd = defaultdict(int)\nd[q.popleft()] += 1\nreturn len(d)",
        }
        for header, body in cases.items():
            with self.subTest(header=header.strip()):
                result = run(solution(body, header), nums=[2, 2, 3])
                self.assertIsNone(result["error"], result["error"])

    def test_new_builtins(self):
        result = run(solution("return [chr(97), divmod(7, 2)[0], list(map(abs, nums)), next(iter(nums)), isinstance(7, int)]"), nums=[-1])
        self.assertIsNone(result["error"], result["error"])
        self.assertEqual(result["actual"], ["a", 3, [1], -1, True])

    def test_modules_outside_the_list_are_refused(self):
        for header in ("import os\n", "import sys\n", "from importlib import import_module\n", "import collections.abc\n", "from . import x\n"):
            with self.subTest(header=header.strip()):
                self.assert_refused(solution("return 1", header), "is not available here")

    def test_a_pack_can_allow_fewer_modules(self):
        self.assert_refused(solution("return 1", "import heapq\n"), "you can import collections", imports=("collections",))
        self.assertIsNone(run(solution("return 1", "import collections\n"), ("collections",), nums=[1])["error"])

    def test_names_outside_the_list_are_refused(self):
        for header in ("from heapq import merge\n", "from operator import attrgetter\n", "from operator import methodcaller\n",
                       "from collections import *\n", "from functools import wraps\n"):
            with self.subTest(header=header.strip()):
                self.assert_refused(solution("return 1", header), "is not available here")

    def test_a_stand_in_holds_only_its_listed_names(self):
        for body in ("return collections._sys", "return collections.abc", "return collections._collections_abc"):
            with self.subTest(body=body):
                result = run(solution(body, "import collections\n"), nums=[1])
                self.assertIsNotNone(result["error"], body)
                self.assertIn("has no attribute", result["error"]["message"], result["error"])
        self.assert_refused(solution("return heapq.heappush.__self__", "import heapq\n"), "dunder attribute access is disabled")

    def test_frames_are_refused_by_name(self):
        for attr in ("gi_frame", "f_globals", "tb_frame", "f_back", "cr_frame"):
            with self.subTest(attr=attr):
                self.assert_refused(solution(f"g = (x for x in nums)\nreturn g.{attr}"), f"{attr} access is disabled")

    def test_the_isolated_worker_gets_the_same_imports(self):
        source = solution("return Counter(nums)[2]", "from collections import Counter\n")
        self.assertEqual(run(source, isolated=True, nums=[2, 2, 3])["actual"], 2)
        refused = run(source, imports=(), isolated=True, nums=[2])
        self.assertIn("imports are disabled", refused["error"]["message"])

    def test_run_challenge_reads_imports_allowed_from_the_pack_runtime(self):
        challenge = {"id": "c", "entrypoint": "Solution().solve", "budget": {"enabled": False},
                     "tests": {"run": [{"id": "a", "input": {"nums": [3, 1, 2]}, "expected": 1}], "replayCaseId": "a"}}
        source = solution("h = list(nums)\nheapify(h)\nreturn h[0]", "from heapq import heapify\n")
        tests = challenge["tests"]["run"]
        for isolate in (False, True):
            with self.subTest(isolate=isolate):
                ok = run_challenge(source, challenge, {"timeLimitMs": 2000, "timelineEventCap": 300, "importsAllowed": ["heapq"]},
                                   tests, replay_test=tests[0], mode="run", isolate=isolate, total_budget_ms=None)
                self.assertTrue(ok["passed"], ok["cases"])
                refused = run_challenge(source, challenge, {"timeLimitMs": 2000, "timelineEventCap": 300},
                                        tests, replay_test=tests[0], mode="run", isolate=isolate, total_budget_ms=None)
                self.assertFalse(refused["passed"])

    def test_unknown_modules_in_a_pack_are_a_pack_error(self):
        with self.assertRaises(ValueError):
            allowed_imports(["os"])
        fixture = json.loads((ROOT / "runner/tests/fixtures/non-production-private-pack.json").read_text())
        pack = next(p for p in fixture["packs"] if p["slug"] == "problems-two-pointers")
        for bad in (["os"], "heapq", ["heapq", "heapq"], [1]):
            with self.subTest(bad=bad), self.assertRaises(PrivatePackError):
                validate_private_bundle({**pack, "runtime": {**pack["runtime"], "importsAllowed": bad}})
        validate_private_bundle({**pack, "runtime": {**pack["runtime"], "importsAllowed": ["heapq", "collections"]}})

    def test_every_listed_name_exists_in_this_python(self):
        import importlib
        for module, names in SAFE_MODULES.items():
            if module == "typing":
                continue
            real = importlib.import_module(module)
            for name in names:
                self.assertTrue(hasattr(real, name), f"{module}.{name}")
        self.assertNotIn("merge", SAFE_MODULES["heapq"])
        self.assertFalse(set(SAFE_MODULES["operator"]) & {"attrgetter", "methodcaller"})
        self.assertIn("gi_frame", quest_runner.BLOCKED_ATTRIBUTES)


if __name__ == "__main__":
    unittest.main()
