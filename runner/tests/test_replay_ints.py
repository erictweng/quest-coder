"""Replays record every whole-number local, whatever the player named it (prev2/prev1, one/two, x/y...).

Before, only TRACKED_NAMES (a, b, i, n, dp, memo, ...) reached the timeline, so a correct loop written with
`prev2, prev1` recorded nothing but `n` and the staircase couldn't show the climb. Now every int local is recorded
on traced events (the replay case only), with bounds: bool is excluded, private/dunder names and `self` are skipped,
at most MAX_EXTRA_INT_VARS extra ints per event in the code's own variable order, ints a browser can't hold exactly are
left out, and a whole-replay allowance stops extra ints before they can grow a trace toward the output cap.
"""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.browser_run import run_public  # noqa: E402
from runner.quest_runner import (  # noqa: E402
    MAX_EXTRA_INT_CHARS,
    MAX_EXTRA_INT_VARS,
    TRACKED_NAMES,
    Recorder,
    execute_case,
    run_submission,
)

PUBLIC = json.loads((ROOT / "content/public/forest-of-patience-climbing-stairs.json").read_text())
M = "class Solution:\n    def climbStairs(self, n: int) -> int:\n"
PREV2_PREV1 = M + (
    "        prev2, prev1 = 1, 1\n"
    "        for _ in range(2, n + 1):\n"
    "            current = prev1 + prev2\n"
    "            prev2 = prev1\n"
    "            prev1 = current\n"
    "        return prev1\n"
)
ONE_TWO = M + "        one, two = 1, 1\n        for k in range(2, n + 1):\n            one, two = two, one + two\n        return two\n"


def traced(source: str, inputs: dict, entrypoint: str = "Solution().climbStairs", max_events: int = 3000) -> dict:
    return execute_case(source, inputs, entrypoint=entrypoint, trace=True, timeout_ms=2000, max_events=max_events)


def names_seen(events: list) -> set:
    return {name for event in events for name in (event.get("vars") or {})}


class RecordIntsTests(unittest.TestCase):
    def test_prev2_prev1_loop_records_the_players_own_names(self) -> None:
        events = traced(PREV2_PREV1, {"n": 5})["events"]
        self.assertTrue({"prev2", "prev1", "current", "n"} <= names_seen(events))
        # The pair is visible pass by pass, so a scene can follow (1, 1) -> (1, 2) -> (2, 3) -> (3, 5) -> (5, 8).
        pairs = []
        for event in events:
            v = event.get("vars") or {}
            if "prev2" in v and "prev1" in v and (not pairs or pairs[-1] != (v["prev2"], v["prev1"])):
                pairs.append((v["prev2"], v["prev1"]))
        self.assertEqual(pairs[0], (1, 1))
        self.assertEqual(pairs[-1], (5, 8))
        for (x, y) in [(1, 2), (2, 3), (3, 5)]:
            self.assertIn((x, y), pairs)

    def test_forest_boss_replay_through_the_browser_entry_records_them_too(self) -> None:
        # run_public is what Pyodide calls for Run basic: same engine, same recording.
        result = json.loads(run_public(PREV2_PREV1, json.dumps(PUBLIC["boss"]), json.dumps(PUBLIC["runtime"])))
        self.assertTrue(result["passed"])
        self.assertTrue({"prev2", "prev1"} <= names_seen(result["replay"]["events"]))
        one_two = json.loads(run_public(ONE_TWO, json.dumps(PUBLIC["boss"]), json.dumps(PUBLIC["runtime"])))
        self.assertTrue({"one", "two", "k"} <= names_seen(one_two["replay"]["events"]))

    def test_bool_is_not_recorded_but_ints_are(self) -> None:
        source = "def f(n):\n    done = False\n    flag = True\n    count2 = 0\n    while not done:\n        count2 += 1\n        done = count2 >= n\n    return count2\n"
        events = traced(source, {"n": 3}, entrypoint="f")["events"]
        seen = names_seen(events)
        self.assertIn("count2", seen)
        self.assertNotIn("done", seen)
        self.assertNotIn("flag", seen)

    def test_private_names_self_functions_lists_and_huge_ints_are_skipped(self) -> None:
        source = (
            "class Solution:\n"
            "    def climbStairs(self, n):\n"
            "        _hidden = 7\n"
            "        __dunder = 8\n"
            "        helper = len\n"
            "        nums2 = [1, 2, 3]\n"
            "        table = {1: 2}\n"
            "        huge = 2 ** 60\n"
            "        ok = 4\n"
            "        return ok\n"
        )
        seen = names_seen(traced(source, {"n": 2})["events"])
        self.assertIn("ok", seen)
        for name in ("_hidden", "__dunder", "_Solution__dunder", "helper", "nums2", "table", "huge", "self"):
            self.assertNotIn(name, seen, name)

    def test_tracked_names_still_record_lists_and_dicts(self) -> None:
        source = M + "        dp = [1] * (n + 1)\n        memo = {}\n        for i in range(2, n + 1):\n            dp[i] = dp[i - 1] + dp[i - 2]\n        return dp[n]\n"
        events = traced(source, {"n": 4})["events"]
        last = [e["vars"] for e in events if e.get("vars")][-1]
        self.assertEqual(last["dp"], [1, 1, 2, 3, 5])
        self.assertEqual(last["memo"], {})

    def test_cap_keeps_the_first_ints_in_code_order(self) -> None:
        names = [f"v{k:02d}" for k in range(MAX_EXTRA_INT_VARS + 6)]
        body = "".join(f"    {name} = {k}\n" for k, name in enumerate(names))
        source = "def f(n):\n" + body + "    return n\n"
        events = traced(source, {"n": 1}, entrypoint="f")["events"]
        for event in events:
            extra = [name for name in (event.get("vars") or {}) if name not in TRACKED_NAMES]
            self.assertLessEqual(len(extra), MAX_EXTRA_INT_VARS)
        final = [e for e in events if e["kind"] == "line"][-1]["vars"]
        self.assertEqual(final["n"], 1)  # tracked, not counted against the cap
        self.assertEqual([name for name in final if name != "n"], names[:MAX_EXTRA_INT_VARS])

    def test_whole_replay_allowance_bounds_the_extra_ints(self) -> None:
        # 16 long names on every event of a capped run: without the allowance ~3,000 x 16 x 50 chars.
        longs = [f"a_rather_long_counter_name_{k:02d}" for k in range(MAX_EXTRA_INT_VARS)]
        setup = "".join(f"    {name} = 1000000000 + {k}\n" for k, name in enumerate(longs))
        source = "def f(n):\n" + setup + "    while True:\n        n += 1\n"
        result = traced(source, {"n": 0}, entrypoint="f", max_events=3000)
        events = result["events"]
        self.assertEqual(len(events), 3000)
        extra_chars = sum(len(name) + len(str(value)) + 4 for e in events for name, value in (e.get("vars") or {}).items() if name not in TRACKED_NAMES)
        self.assertLessEqual(extra_chars, MAX_EXTRA_INT_CHARS)
        self.assertLess(len(json.dumps(events)), 1_000_000)
        # Tracked names keep coming after the allowance is spent.
        self.assertIn("n", events[-1]["vars"])

    def test_nothing_is_recorded_outside_the_replay_case(self) -> None:
        tests = [{"id": f"c{k}", "input": {"n": k}, "expected": [1, 1, 2, 3, 5, 8][k]} for k in range(1, 6)]
        result = run_submission(PREV2_PREV1, tests, entrypoint="Solution().climbStairs", mode="run", replay_test=tests[-1])
        for case in result["cases"]:
            self.assertEqual(case["events"], [], case["caseId"])
        self.assertIn("prev1", names_seen(result["replay"]["events"]))

    def test_untraced_reads_skip_the_variable_walk(self) -> None:
        recorder = Recorder(enabled=False)
        recorder.read("nums", 0, 5)
        self.assertEqual(recorder.events, [])
        self.assertEqual(recorder.extra_int_chars, MAX_EXTRA_INT_CHARS)

    def test_hidden_expected_values_never_reach_the_recorded_variables(self) -> None:
        # The engine runs code without the expected value; a failing Submit replays the failed case, and only its
        # closing outcome event may carry `expected`. No variable anywhere holds the hidden answer.
        secret = 987_654_321
        source = M + "        guess, other = 1, 1\n        for _ in range(n - 1):\n            guess, other = other, guess + other\n        return other\n"
        tests = [{"id": "public", "input": {"n": 3}, "expected": 3}, {"id": "hidden", "input": {"n": 4}, "expected": secret}]
        # isolate=True: the worker-process path production Submit uses.
        result = run_submission(source, tests, entrypoint="Solution().climbStairs", mode="submit", isolate=True)
        self.assertEqual(result["replay"]["caseId"], "hidden")
        for event in result["replay"]["events"]:
            if event["kind"] == "outcome":
                continue
            self.assertNotIn(secret, list((event.get("vars") or {}).values()))
            self.assertNotIn("expected", event)
        self.assertTrue({"guess", "other"} <= names_seen(result["replay"]["events"]))


if __name__ == "__main__":
    unittest.main()
