"""Grading contract: safe builtins, exact return types, pack-declared comparators, the round-trip grader, the
no-division source rule (blocked, nothing runs, no attempt), the recorder fast path, and pack validation.

Fixture challenges live in runner/tests/grading_fixtures.py (shared with the Pyodide parity test)."""
from __future__ import annotations

import copy
import gzip
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import grading_fixtures  # noqa: E402
from runner import quest_runner  # noqa: E402
from runner.private_pack import PrivatePackError, validate_private_bundle, validate_private_pack  # noqa: E402
from runner.quest_runner import (  # noqa: E402
    Recorder,
    _sanitize_execution,
    contract_case_problem,
    execute_case,
    grade_answer,
    grading_contract,
    return_shape,
    run_challenge,
    source_block,
)
from runner.service.app import redact_hidden_cases  # noqa: E402

RUNTIME = grading_fixtures.RUNTIME
FIXTURE_PACK = ROOT / "runner/tests/fixtures/non-production-private-pack.json"


def fixture(challenge_id: str) -> dict:
    return next(item for item in grading_fixtures.fixtures() if item["id"] == challenge_id)


def grade(source: str, challenge: dict, tests: list | None = None, *, isolate: bool = True, mode: str = "submit") -> dict:
    runtime = challenge.get("runtime", RUNTIME)
    challenge = grading_fixtures.challenge_only(challenge)
    tests = tests if tests is not None else challenge["tests"]["run"]
    return run_challenge(source, challenge, runtime, tests, replay_test=tests[0] if tests else None, mode=mode, isolate=isolate, total_budget_ms=5_500)


class FixtureVerdicts(unittest.TestCase):
    """Every fixture source gets its declared verdict, in worker processes (server) and in one process (browser).
    Round trips are graded only in worker processes: in one process the engine refuses before running anything."""

    def check(self, isolate: bool) -> None:
        for item in grading_fixtures.fixtures():
            for name, source in item["sources"].items():
                with self.subTest(challenge=item["id"], source=name, isolate=isolate):
                    if not isolate and "roundTrip" in item.get("grading", {}):
                        with mock.patch.object(quest_runner, "execute_case", side_effect=AssertionError("ran")), self.assertRaises(quest_runner.RoundTripNeedsServer):
                            grade(source["code"], item, isolate=False, mode="run")
                        continue
                    result = grade(source["code"], item, isolate=isolate, mode="run")
                    self.assertEqual(result["status"], source["want"], json.dumps(result.get("block") or [c.get("mismatch") for c in result["cases"]]))
                    failed = [case for case in result["cases"] if not case["passed"]]
                    if "mismatch" in source:
                        self.assertTrue(any(source["mismatch"] in (case.get("mismatch") or "") for case in failed), [case.get("mismatch") for case in failed])
                    if "phase" in source:
                        self.assertEqual(failed[0].get("phase"), source["phase"])

    def test_isolated_workers(self):
        self.check(isolate=True)

    def test_in_process_like_the_browser(self):
        self.check(isolate=False)


class SafeBuiltins(unittest.TestCase):
    def run_expr(self, expr: str, expected, want: str = "passed"):
        result = grade(f"def f(x):\n    return {expr}\n", {"id": "b", "entrypoint": "f"}, [{"id": "c", "input": {"x": [3, 1, 2]}, "expected": expected}])
        self.assertEqual(result["status"], want, result["cases"][0])
        return result

    def test_sorted_zip_ord(self):
        self.run_expr("sorted(x)", [1, 2, 3])
        self.run_expr("sorted(x, key=lambda v: -v)", [3, 2, 1])
        self.run_expr("[list(p) for p in zip(x, x[1:])]", [[3, 1], [1, 2]])
        self.run_expr("ord('a') + ord('z')", 219)
        # Everyday LeetCode builtins (added with SAFE_MODULES): chr, divmod, map, iter/next, round...
        self.run_expr("[chr(65), divmod(7, 2)[1], list(map(abs, [-1])), next(iter(x)), round(2.5)]", ["A", 1, [1], 3, 2])

    def test_sorted_still_counts_reads_on_the_input(self):
        execution = execute_case("def f(x):\n    return sorted(x)\n", {"x": [3, 1, 2]}, entrypoint="f", trace=False, timeout_ms=1000, max_events=10)
        self.assertEqual(execution["readCount"], 3)

    def test_imports_and_unsafe_names_stay_blocked(self):
        for source in ("import collections\ndef f(x):\n    return 1\n", "from collections import Counter\ndef f(x):\n    return 1\n",
                       "def f(x):\n    return __import__('os')\n", "def f(x):\n    return type(x)\n", "def f(x):\n    return open('x')\n"):
            with self.subTest(source=source):
                result = grade(source, {"id": "b", "entrypoint": "f"}, [{"id": "c", "input": {"x": []}, "expected": 1}])
                self.assertEqual(result["status"], "runtime_error")


class ExactTypes(unittest.TestCase):
    def verdict(self, returned: str, expected, signature: str | None = None, isolate: bool = True) -> dict:
        challenge = {"id": "t", "entrypoint": "f", **({"signature": signature} if signature else {})}
        return grade(f"def f(x):\n    return {returned}\n", challenge, [{"id": "c", "input": {"x": [1, 2]}, "expected": expected}], isolate=isolate)["cases"][0]

    def test_bool_int_float_tuple_list_are_distinct(self):
        for isolate in (True, False):
            for returned, expected, passes in [
                ("True", True, True), ("1", True, False), ("True", 1, False), ("0", False, False), ("False", 0, False),
                ("1.0", 1, False), ("1", 1.0, False), ("2", 2, True), ("[1, 2]", [1, 2], True), ("(1, 2)", [1, 2], False),
                ("[(1, 2)]", [[1, 2]], False), ("[[True]]", [[1]], False), ("{'a': 1}", {"a": 1}, True), ("{'a': True}", {"a": 1}, False),
                ("{1: 1}", {"1": 1}, False), ("x", [1, 2], True), ("set(x)", [1, 2], False), ("float('inf')", "inf", False),
                ("'None'", None, False), ("None", None, True), ("[None]", [None], True),
            ]:
                with self.subTest(returned=returned, expected=expected, isolate=isolate):
                    case = self.verdict(returned, expected, isolate=isolate)
                    self.assertEqual(case["passed"], passes, case)
                    if not passes:
                        self.assertEqual(case["status"], "wrong_answer")

    def test_type_notes_say_what_is_wrong(self):
        self.assertIn("tuple", self.verdict("(1, 2)", [1, 2])["mismatch"])
        self.assertIn("an int where this quest wants a bool", self.verdict("1", True)["mismatch"])
        self.assertIn("a bool (True/False) where this quest wants an int", self.verdict("True", 1)["mismatch"])
        self.assertNotIn("mismatch", self.verdict("3", 4))  # plain wrong value: no note

    def test_signature_tuple_is_required_where_promised(self):
        signature = "f(x: list[int]) -> tuple[int, int]"
        self.assertTrue(self.verdict("(1, 2)", [1, 2], signature)["passed"])
        self.assertIn("wants a tuple", self.verdict("[1, 2]", [1, 2], signature)["mismatch"])
        self.assertFalse(self.verdict("(True, 2)", [1, 2], signature)["passed"])
        self.assertTrue(self.verdict("[(1, 2)]", [[1, 2]], "f(x) -> list[tuple[int, int]]")["passed"])
        self.assertFalse(self.verdict("[[1, 2]]", [[1, 2]], "f(x) -> list[tuple[int, int]]")["passed"])
        self.assertTrue(self.verdict("(1, 2, 3)", [1, 2, 3], "f(x) -> tuple[int, ...]")["passed"])
        self.assertFalse(self.verdict("(1, 2)", [1, 2], "f(x) -> list[int]")["passed"])

    def test_return_shape_reads_every_signature_style(self):
        self.assertEqual(return_shape({"signature": "class Solution:\n    def f(self, n: int) -> int:"}), "any")
        self.assertEqual(return_shape({"signature": "take_step(x: int, y: int, step: str) -> tuple[int, int]"}), ["tuple", ["any", "any"]])
        self.assertEqual(return_shape({"signature": "def f() -> Optional[Tuple[int, int]]:"}), ["union", [["tuple", ["any", "any"]], "any"]])
        self.assertEqual(return_shape({"signature": "f() -> list[int]"}), "any")
        self.assertEqual(return_shape({"signature": "f() -> !!"}), "any")
        self.assertEqual(return_shape({}), "any")

    def test_fixture_pack_keeps_the_signatures_that_promise_tuples(self):
        fixture = json.loads(FIXTURE_PACK.read_text())
        private = {c["id"]: c for pack in fixture["packs"] for c in pack["challenges"]}
        checked = 0
        for path in sorted((ROOT / "content/server").glob("*.json")):
            pack = json.loads(path.read_text())
            for challenge in [*pack["quests"], *([pack["boss"]] if "boss" in pack else [])]:
                if return_shape(challenge) != "any":
                    self.assertEqual(private[challenge["id"]].get("signature"), challenge["signature"], challenge["id"])
                    checked += 1
        self.assertEqual(checked, 2)  # Sir Wobblesworth's take_step and walk_path

    def test_worker_type_report_is_untrusted(self):
        base = {"actual": 1, "error": None, "events": []}
        self.assertIsNone(_sanitize_execution(base)["typeIssue"])
        self.assertEqual(_sanitize_execution({**base, "typeIssue": "x" * 500})["typeIssue"], "x" * 300)
        for bad in (1, True, ["tuple"], {"a": 1}):
            with self.assertRaises(ValueError):
                _sanitize_execution({**base, "typeIssue": bad})

    def test_malformed_worker_output_is_a_runtime_error_not_a_pass(self):
        fake = mock.Mock(returncode=0, stdout=json.dumps({"actual": [1, 2], "typeIssue": 7, "error": None}).encode(), stderr=b"")
        with mock.patch.object(quest_runner, "run_bounded", return_value=fake):
            result = grade("def f(x):\n    return x\n", {"id": "t", "entrypoint": "f"}, [{"id": "c", "input": {"x": [1, 2]}, "expected": [1, 2]}])
        self.assertEqual(result["cases"][0]["status"], "runtime_error")
        self.assertIn("unreadable", result["cases"][0]["error"]["message"])


class Comparators(unittest.TestCase):
    def check(self, comparator: str, actual, expected, inputs=None, passes=True, **extra):
        contract = {**grading_contract({"id": "x", "entrypoint": "f", "grading": {"comparator": comparator, **extra}})}
        passed, note = grade_answer(contract, actual, expected, inputs or {}, None)
        self.assertEqual(passed, passes, (comparator, actual, expected, note))
        return note

    def test_unordered_groups(self):
        want = [["bat"], ["nat", "tan"], ["ate", "eat", "tea"]]
        self.check("unordered_groups", [["tea", "eat", "ate"], ["tan", "nat"], ["bat"]], want)
        self.check("unordered_groups", [["bat"], ["nat", "tan"]], want, passes=False)  # missing group
        self.check("unordered_groups", want + [["bat"]], want, passes=False)  # duplicate group
        self.check("unordered_groups", [["bat", "nat"], ["tan"], ["ate", "eat", "tea"]], want, passes=False)  # moved item
        self.check("unordered_groups", [["ab", "ba"]], [["ab", "ba", "ab"]], passes=False)  # lost a repeat
        self.check("unordered_groups", [[1, True]], [[1, 1]], passes=False)  # type coercion
        self.assertIn("list of groups", self.check("unordered_groups", "bat", want, passes=False))
        self.assertIn("Every group", self.check("unordered_groups", [("bat",)], want, passes=False))

    def test_unordered_groups_is_not_factorial(self):
        groups = [[f"w{g}-{i}" for i in range(5)] for g in range(4000)]
        shuffled = [list(reversed(group)) for group in reversed(groups)]
        started = time.perf_counter()
        self.check("unordered_groups", shuffled, groups)
        self.assertLess(time.perf_counter() - started, 2.0)

    def test_unordered_distinct(self):
        self.check("unordered_distinct", [2, 1], [1, 2])
        self.assertIn("more than once", self.check("unordered_distinct", [1, 1], [1, 2], passes=False))
        self.check("unordered_distinct", [1], [1, 2], passes=False)
        self.check("unordered_distinct", [1, 2, 3], [1, 2], passes=False)
        self.check("unordered_distinct", [True, 2], [1, 2], passes=False)
        self.check("unordered_distinct", [1.0, 2], [1, 2], passes=False)
        self.check("unordered_distinct", {"1": 1}, [1], passes=False)

    def test_unordered_pair(self):
        self.check("unordered_pair", [1, 0], [0, 1])
        self.check("unordered_pair", [0, 1], [0, 1])
        self.assertIn("different", self.check("unordered_pair", [1, 1], [1, 1], passes=False))
        self.check("unordered_pair", [0, 2], [0, 1], passes=False)
        self.assertIn("exactly two", self.check("unordered_pair", [0, 1, 2], [0, 1], passes=False))
        self.check("unordered_pair", [0], [0, 1], passes=False)
        self.assertIn("ints", self.check("unordered_pair", [False, True], [0, 1], passes=False))
        self.check("unordered_pair", [0.0, 1], [0, 1], passes=False)

    def test_group_partition_is_input_driven(self):
        sizes = {"groupSizes": [2, 2, 2, 2]}
        kw = {"sizesInput": "groupSizes"}
        self.check("group_partition", [[0, 1], [2, 3]], [[0, 1], [2, 3]], sizes, **kw)
        self.check("group_partition", [[3, 0], [2, 1]], [[0, 1], [2, 3]], sizes, **kw)  # a different valid partition
        self.assertIn("more than one group", self.check("group_partition", [[0, 1], [1, 3]], [], sizes, passes=False, **kw))
        self.assertIn("not in any group", self.check("group_partition", [[0, 1]], [], sizes, passes=False, **kw))
        self.assertIn("asked for a group of 2", self.check("group_partition", [[0, 1, 2, 3]], [], sizes, passes=False, **kw))
        self.assertIn("int", self.check("group_partition", [[0, True], [2, 3]], [], sizes, passes=False, **kw))
        self.assertIn("not one of the people", self.check("group_partition", [[0, 4], [2, 3]], [], sizes, passes=False, **kw))
        self.assertIn("non-empty", self.check("group_partition", [[0, 1], [2, 3], []], [], sizes, passes=False, **kw))
        self.assertIn("non-empty", self.check("group_partition", [(0, 1), [2, 3]], [], sizes, passes=False, **kw))
        self.check("group_partition", [[0, -1]], [], {"groupSizes": [2]}, passes=False, **kw)

    def test_browser_mode_comparator_reads_an_untouched_copy_of_the_input(self):
        source = "class Solution:\n    def groupThePeople(self, groupSizes):\n        groupSizes[0] = 1\n        groupSizes.append(1)\n        return [[0], [1]]\n"
        item = fixture("fixture-group-sizes")
        tests = [{"id": "c", "input": {"groupSizes": [2, 2]}, "expected": [[0, 1]]}]
        for isolate in (True, False):
            self.assertEqual(grade(source, item, tests, isolate=isolate)["status"], "wrong_answer")


class ContractValidation(unittest.TestCase):
    def test_bad_contracts_fail_closed(self):
        bad = [
            {"comparator": "loose"}, {"comparator": "exact", "extra": 1}, {"comparator": "group_partition"},
            {"comparator": "exact", "sizesInput": "groupSizes"}, {"forbid": ["modulo"]}, {"forbid": "division"}, {"forbid": ["division", "division"]},
            {"roundTrip": {"encode": "Codec().encode", "decode": "Codec().decode"}},
            {"roundTrip": {"encode": "Codec().encode", "decode": "Codec().decode(x)", "input": "strs"}},
            {"roundTrip": {"encode": "Codec().encode", "decode": "Codec().decode", "input": "s"}},
            {"roundTrip": {"encode": "Codec().encode", "decode": "Codec().decode", "input": "strs"}, "comparator": "unordered_distinct"},
            {"roundTrip": {"encode": "Other().encode", "decode": "Codec().decode", "input": "strs"}}, [], "exact",
        ]
        for grading in bad:
            with self.subTest(grading=grading), self.assertRaises(ValueError):
                grading_contract({"id": "x", "entrypoint": "Codec().encode", "grading": grading})
        with self.assertRaises(ValueError):
            grade("def f():\n    return 1\n", {"id": "x", "entrypoint": "f", "grading": {"comparator": "nope"}}, [{"id": "c", "input": {}, "expected": 1}])

    def test_default_is_exact(self):
        self.assertEqual(grading_contract({"id": "x", "entrypoint": "f"})["comparator"], "exact")
        self.assertEqual(grading_contract({"id": "x", "entrypoint": "f", "grading": {}})["forbid"], ())

    def test_expected_values_must_pass_their_own_comparator(self):
        def problem(grading, expected, **inputs):
            return contract_case_problem(grading_contract({"id": "x", "entrypoint": "Codec().encode", "grading": grading}), {"id": "c", "input": inputs, "expected": expected})

        self.assertIsNone(problem({"comparator": "unordered_pair"}, [0, 1]))
        self.assertIsNotNone(problem({"comparator": "unordered_pair"}, [1, 1]))
        self.assertIsNotNone(problem({"comparator": "unordered_distinct"}, [1, 1]))
        self.assertIsNotNone(problem({"comparator": "unordered_groups"}, [1, 2]))
        self.assertIsNone(problem({"comparator": "group_partition", "sizesInput": "g"}, [[0, 1]], g=[2, 2]))
        self.assertIsNotNone(problem({"comparator": "group_partition", "sizesInput": "g"}, [[0], [1]], g=[2, 2]))
        self.assertIsNotNone(problem({"comparator": "group_partition", "sizesInput": "g"}, [[0]], g="2"))
        rt = {"roundTrip": {"encode": "Codec().encode", "decode": "Codec().decode", "input": "strs"}}
        self.assertIsNone(problem(rt, ["a", ""], strs=["a", ""]))
        self.assertIsNotNone(problem(rt, ["a"], strs=["b"]))
        self.assertIsNotNone(problem(rt, [1], strs=[1]))
        self.assertIsNotNone(problem(rt, ["a"], strs=["a"], extra=1))

    def private_pack(self, **changes):
        bundle = json.loads(FIXTURE_PACK.read_text())
        pack = next(p for p in bundle["packs"] if p["slug"] == "forest-of-patience-climbing-stairs")
        challenge = next(c for c in pack["challenges"] if c["id"] == "patience-pip-nests")
        challenge.update(changes)
        return pack

    def test_private_packs_validate_the_contract(self):
        validate_private_pack(self.private_pack(grading={"forbid": ["division"]}))
        with self.assertRaises(PrivatePackError):
            validate_private_pack(self.private_pack(grading={"comparator": "sometimes"}))
        with self.assertRaises(PrivatePackError):
            validate_private_pack(self.private_pack(grading={"comparator": "unordered_pair"}))  # int answers aren't pairs
        validate_private_bundle(json.loads(FIXTURE_PACK.read_text()))

    def test_generated_packs_carry_grading_and_signature(self):
        sys.path.insert(0, str(ROOT / "scripts"))
        import private_pack as generator  # noqa: PLC0415

        server = generator.server_pack("tutorial-island-wobblesworth")
        server["quests"][0]["grading"] = {"forbid": ["division"]}
        skeleton = generator.skeleton_pack(server)
        first = skeleton["challenges"][0]
        self.assertEqual(first["grading"], {"forbid": ["division"]})
        self.assertEqual(first["signature"], server["quests"][0]["signature"])
        self.assertNotIn("grading", skeleton["challenges"][1])


class RoundTrip(unittest.TestCase):
    item = fixture("fixture-codec")

    def test_decoder_gets_only_the_encoded_str_in_a_fresh_worker(self):
        payloads = []
        real = quest_runner.run_bounded

        def spy(command, *, input_bytes, **kwargs):
            payloads.append(json.loads(input_bytes))
            return real(command, input_bytes=input_bytes, **kwargs)

        tests = [{"id": "c", "input": {"strs": ["a#b", "", "zz"]}, "expected": ["a#b", "", "zz"]}]
        with mock.patch.object(quest_runner, "run_bounded", side_effect=spy):
            result = grade(grading_fixtures.CODEC, self.item, tests, mode="run")
        self.assertTrue(result["passed"])
        fast = payloads[:2]  # the fast pass: encode then decode (the traced replay repeats both)
        self.assertEqual([p["entrypoint"] for p in fast], ["Codec().encode", "Codec().decode"])
        self.assertEqual(fast[0]["inputs"], {"strs": ["a#b", "", "zz"]})
        self.assertEqual(fast[1]["inputs"], {"s": "3#a#b0#2#zz"})
        for payload in payloads:
            self.assertNotIn("expected", payload)
        self.assertEqual(len(payloads), 4)

    def test_encode_failure_never_runs_decode(self):
        calls = []
        real = quest_runner.execute_case_isolated

        def spy(source, inputs, **kwargs):
            calls.append(kwargs["entrypoint"])
            return real(source, inputs, **kwargs)

        source = grading_fixtures.CODEC.replace('return "".join(str(len(s)) + "#" + s for s in strs)', "return 5")
        with mock.patch.object(quest_runner, "execute_case_isolated", side_effect=spy):
            result = grade(source, self.item, self.item["tests"]["run"][:1])
        self.assertEqual(result["cases"][0]["phase"], "encode")
        self.assertNotIn("Codec().decode", calls)

    def test_fake_worker_results_cannot_pass(self):
        """A worker that lies (non-str strip, a forged decode list of the wrong type) still fails in the parent."""
        tests = self.item["tests"]["run"][:1]
        for encoded, decoded in [({"actual": ["hi", "", "a#b"]}, None), ({"actual": "x"}, {"actual": ["hi", "", 3]}), ({"actual": "x"}, {"actual": "hi"})]:
            replies = [{"error": None, "events": [], **encoded}, {"error": None, "events": [], **(decoded or {})}]
            fakes = iter(mock.Mock(returncode=0, stdout=json.dumps(reply).encode(), stderr=b"") for reply in replies * 2)
            with self.subTest(encoded=encoded, decoded=decoded), mock.patch.object(quest_runner, "run_bounded", side_effect=lambda *a, **k: next(fakes)):
                self.assertEqual(grade(grading_fixtures.CODEC, self.item, tests)["status"], "wrong_answer")

    def test_decode_timeout_shares_the_submission_deadline(self):
        slow = grading_fixtures.CODEC.replace("        out = []\n", "        while True:\n            pass\n")
        started = time.monotonic()
        result = grade(slow, self.item)
        self.assertLess(time.monotonic() - started, 7.5)
        self.assertEqual(result["status"], "loop_guard")
        self.assertEqual(result["cases"][0]["phase"], "decode")
        self.assertTrue(all(case["status"] == "loop_guard" for case in result["cases"]))

    def test_replay_shows_both_phases(self):
        result = grade(grading_fixtures.CODEC, self.item, self.item["tests"]["run"][:1], mode="run")
        events = result["replay"]["events"]
        notes = [event for event in events if event["kind"] == "note"]
        self.assertEqual(notes[0]["phase"], "decode")
        self.assertEqual(notes[0]["value"], "2#hi0#3#a#b")
        self.assertEqual([event["i"] for event in events], list(range(len(events))))

    def test_state_on_engine_classes_does_not_survive_the_process_boundary(self):
        """Hanging state on a shared engine class (ListNode) would cross phases in one interpreter; the second worker
        process starts clean."""
        source = "class Codec:\n    def encode(self, strs):\n        ListNode.box = list(strs)\n        return 'x'\n\n    def decode(self, s):\n        return ListNode.box\n"
        result = grade(source, self.item)
        self.assertEqual(result["cases"][0]["status"], "runtime_error")
        self.assertEqual(result["cases"][0]["phase"], "decode")
        self.assertIn("box", result["cases"][0]["error"]["message"])

    def test_one_interpreter_refuses_before_running_anything(self):
        """The browser can't run two fresh processes: the engine refuses a round trip there, and the browser bridge
        answers `server_required` without touching the code (the page then asks the runner)."""
        challenge = grading_fixtures.challenge_only(self.item)
        with mock.patch.object(quest_runner, "execute_case", side_effect=AssertionError("ran")), \
                mock.patch.object(quest_runner, "build_namespace", side_effect=AssertionError("ran")):
            with self.assertRaises(quest_runner.RoundTripNeedsServer):
                run_challenge(grading_fixtures.CODEC, challenge, RUNTIME, challenge["tests"]["run"], replay_test=None, mode="run", isolate=False, total_budget_ms=5_500)
            from runner.browser_run import run_public  # noqa: PLC0415

            reply = json.loads(run_public("while True:\n    pass\n", json.dumps(challenge), json.dumps(RUNTIME)))
        self.assertEqual(reply, {"kind": "server_required", "reason": "round_trip", "executed": False})


class DivisionRule(unittest.TestCase):
    contract = grading_contract({"id": "x", "entrypoint": "f", "grading": {"forbid": ["division"]}})

    def block(self, source: str):
        return source_block(source, self.contract)

    def test_operators_and_exact_spans(self):
        for source, text, line, col in [
            ("x = a / b\n", "/", 1, 7), ("x = a // b\n", "//", 1, 7), ("x /= 2\n", "/=", 1, 3), ("x //= 2\n", "//=", 1, 3),
            ("y = (a) / (b)\n", "/", 1, 9), ("s = 'é/'; t = 'ü' + str(1 / 2)\n", "/", 1, 27), ("x = (a\n     // b)\n", "//", 2, 6),
            ("z = 1\nw = [i for i in range(4) if i / 2]\n", "/", 2, 31),
            # Astral characters: the editor (JavaScript) counts an emoji as 2 UTF-16 units; Python counts 1 character
            # and the AST counts 4 UTF-8 bytes. Columns follow the editor.
            ("x = '😀'; y = 8 / 2\n", "/", 1, 17), ("s = '😀😀é'\nt = 3 // 1  # 😀\nq = '𝄞'; q //= 1\n", "//", 2, 7),
            ("q = '𝄞'; q //= 1\n", "//=", 1, 13),
        ]:
            with self.subTest(source=source):
                block = self.block(source)
                self.assertEqual(block["code"], "division_forbidden")
                self.assertEqual((block["line"], block["col"], block["endCol"] - block["col"]), (line, col, len(text)))
                self.assertIn(f"`{text}`", block["message"])
                self.assertIn("no attempt was used", block["message"])

    def test_first_division_in_reading_order(self):
        block = self.block("def a():\n    return 4 // 2\n\nx = 1 / 2\n")
        self.assertEqual((block["line"], block["col"]), (2, 14))

    def test_text_that_is_not_an_operator_passes(self):
        for source in ("# a / b\nx = 1\n", "x = 'a/b // c'\n", 'def f():\n    """half / whole"""\n    return 1\n', "x = 2 ** -1\n", "x = 7 % 2\n", "x = '//='\n"):
            with self.subTest(source=source):
                self.assertIsNone(self.block(source))

    def test_fstring_division_is_blocked(self):
        block = self.block("x = 3\ny = f'{x / 2}'\n")
        self.assertEqual(block["line"], 2)

    def test_astral_columns_index_the_line_like_javascript(self):
        source = "x = '😀😀'; y = 8 // 2\n"
        block = self.block(source)
        line_utf16 = source.splitlines()[0].encode("utf-16-le")
        start, end = (block["col"] - 1) * 2, (block["endCol"] - 1) * 2
        self.assertEqual(line_utf16[start:end].decode("utf-16-le"), "//")

    def test_syntax_errors_take_the_compile_path(self):
        self.assertIsNone(self.block("x = (1 / 2\n"))

    def test_other_challenges_may_divide(self):
        self.assertIsNone(source_block("x = 1 / 2\n", grading_contract({"id": "y", "entrypoint": "f"})))

    def test_blocked_code_never_runs(self):
        calls = []
        with mock.patch.object(quest_runner, "execute_case_isolated", side_effect=lambda *a, **k: calls.append(1)), \
                mock.patch.object(quest_runner, "build_namespace", side_effect=lambda *a, **k: calls.append(1)):
            result = grade("while True:\n    pass\nx = 1 // 2\n", fixture("fixture-no-division"))
        self.assertEqual(calls, [])
        self.assertEqual(result["status"], "source_blocked")
        self.assertEqual((result["executed"], result["attemptDelta"], result["passed"], result["cases"], result["replay"]), (False, 0, False, [], None))

    def test_cli_and_service_return_the_block_for_run_and_submit(self):
        bundle = json.loads(FIXTURE_PACK.read_text())
        pack = next(p for p in bundle["packs"] if p["slug"] == "forest-of-patience-climbing-stairs")
        next(c for c in pack["challenges"] if c["id"] == "patience-pip-nests")["grading"] = {"forbid": ["division"]}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "pack.json.gz"
            path.write_bytes(gzip.compress(json.dumps(bundle).encode()))
            for mode in ("run", "submit"):
                request = {"source": "class Solution:\n    def fib(self, n):\n        return n // 1\n", "packSlug": pack["slug"], "challengeId": "patience-pip-nests", "mode": mode}
                proc = subprocess.run([sys.executable, str(ROOT / "runner/quest_runner_cli.py")], input=json.dumps(request).encode(), capture_output=True,
                                      env={"PATH": os.environ.get("PATH", ""), "QUEST_CODER_PRIVATE_PACK_PATH": str(path)}, timeout=30, check=True)
                result = json.loads(proc.stdout)
                self.assertEqual(result["kind"], "source_blocked")
                reply = redact_hidden_cases({**result, "smuggled": "x", "block": {**result["block"], "extra": 1}}, mode)
                self.assertEqual(set(reply), {"schemaVersion", "kind", "questId", "language", "status", "passed", "executed", "attemptDelta", "mode", "block", "cases", "replay"})
                self.assertEqual(set(reply["block"]), {"code", "message", "line", "col", "endLine", "endCol"})
                self.assertEqual((reply["block"]["line"], reply["block"]["col"]), (3, 18))
            # The same pack without the rule grades division normally.
            request["source"] = "class Solution:\n    def fib(self, n):\n        a, b = 0, 1\n        for _ in range(n):\n            a, b = b, a + b\n        return a // 1\n"
            proc = subprocess.run([sys.executable, str(ROOT / "runner/quest_runner_cli.py")], input=json.dumps({**request, "challengeId": "patience-ulla-moths", "source": request["source"].replace("fib", "tribonacci")}).encode(),
                                  capture_output=True, env={"PATH": os.environ.get("PATH", ""), "QUEST_CODER_PRIVATE_PACK_PATH": str(path)}, timeout=30, check=True)
            self.assertEqual(json.loads(proc.stdout)["schemaVersion"], "timeline.v0")

    def test_service_rejects_a_block_without_text(self):
        with self.assertRaises(ValueError):
            redact_hidden_cases({"kind": "source_blocked", "block": {"line": 1}}, "submit")

    def test_service_rejects_contradictory_blocks(self):
        good = quest_runner.source_blocked_result("q", "submit", {"code": "division_forbidden", "message": "m", "line": 1, "col": 1, "endLine": 1, "endCol": 2})
        self.assertEqual(redact_hidden_cases(good, "submit")["block"]["code"], "division_forbidden")
        for change in ({"executed": True}, {"attemptDelta": 1}, {"passed": True}, {"cases": [{"status": "passed"}]}, {"replay": {}}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                redact_hidden_cases({**good, **change}, "submit")

    def test_check_mode_runs_nothing_and_answers_ok_or_blocked(self):
        bundle = json.loads(FIXTURE_PACK.read_text())
        pack = next(p for p in bundle["packs"] if p["slug"] == "forest-of-patience-climbing-stairs")
        next(c for c in pack["challenges"] if c["id"] == "boss-old-bramblehorn")["grading"] = {"forbid": ["division"]}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "pack.json"
            path.write_text(json.dumps(bundle))
            env = {"PATH": os.environ.get("PATH", ""), "QUEST_CODER_PRIVATE_PACK_PATH": str(path)}

            def check(source: str, challenge_id: str = "boss-old-bramblehorn"):
                request = {"source": source, "packSlug": pack["slug"], "challengeId": challenge_id, "mode": "check"}
                proc = subprocess.run([sys.executable, str(ROOT / "runner/quest_runner_cli.py")], input=json.dumps(request).encode(), capture_output=True, env=env, timeout=30, check=True)
                return redact_hidden_cases(json.loads(proc.stdout), "check")

            # A module that would loop forever if it ran: the check answers at once either way.
            self.assertEqual(check("while True:\n    pass\n"), {"schemaVersion": "source_check.v1", "kind": "source_ok", "questId": "boss-old-bramblehorn", "executed": False})
            blocked = check("while True:\n    pass\nx = 1 // 2\n")
            self.assertEqual((blocked["kind"], blocked["mode"], blocked["block"]["line"]), ("source_blocked", "check", 3))
            self.assertEqual(check("x = 1 // 2\n", "patience-pip-nests")["kind"], "source_ok")  # no rule there
        with self.assertRaises(ValueError):
            redact_hidden_cases({"kind": "source_ok", "executed": True}, "check")


class RecorderFastPath(unittest.TestCase):
    WALK = grading_fixtures.TRANSPOSE_WALK

    def test_hundred_by_hundred_column_walk_is_fast(self):
        big = [[r * 100 + c for c in range(100)] for r in range(100)]
        tests = [{"id": "big", "input": {"matrix": big}, "expected": [list(col) for col in zip(*big)]}] * 3
        started = time.monotonic()
        result = grade(self.WALK, {"id": "m", "entrypoint": "Solution().transpose"}, tests)
        self.assertTrue(result["passed"], result["cases"][0])
        self.assertLess(time.monotonic() - started, 5.0)
        self.assertLess(max(case["summary"]["durationMs"] for case in result["cases"]), 1000)

    def test_counts_are_identical_traced_untraced_and_capped(self):
        matrix = [[r * 10 + c for c in range(10)] for r in range(10)]
        runs = [execute_case(self.WALK, {"matrix": matrix}, entrypoint="Solution().transpose", trace=trace, timeout_ms=2000, max_events=cap)
                for trace, cap in ((False, 3000), (True, 3000), (True, 5))]
        # len(matrix[0]) once, then matrix[r] for each of the 100 cells; 10 distinct rows.
        self.assertEqual({(run["readCount"], run["openedCount"]) for run in runs}, {(101, 10)})
        self.assertEqual(len(runs[2]["events"]), 5)
        self.assertTrue(any(event["kind"] == "read" and "value" in event for event in runs[1]["events"]))

    def test_traced_events_are_unchanged_until_the_cap(self):
        source = "def f(nums):\n    total = 0\n    for i in range(len(nums)):\n        total += nums[i]\n    return total\n"
        full = execute_case(source, {"nums": [4, 5, 6]}, entrypoint="f", trace=True, timeout_ms=1000, max_events=3000)["events"]
        capped = execute_case(source, {"nums": [4, 5, 6]}, entrypoint="f", trace=True, timeout_ms=1000, max_events=7)["events"]
        self.assertEqual(capped, full[:7])
        reads = [event for event in full if event["kind"] == "read"]
        self.assertEqual([event["value"] for event in reads], [4, 5, 6])

    def test_off_end_reads_are_still_classified_with_recording_off_or_full(self):
        source = "def f(nums):\n    return nums[len(nums)]\n"
        for trace, cap in ((False, 3000), (True, 1), (True, 3000)):
            with self.subTest(trace=trace, cap=cap):
                execution = execute_case(source, {"nums": [1, 2]}, entrypoint="f", trace=trace, timeout_ms=1000, max_events=cap)
                self.assertEqual(execution["error"]["kind"], "off_end_read")
                self.assertEqual(execution["error"]["line"], 2)

    def test_full_recorder_skips_frame_walk(self):
        recorder = Recorder(enabled=False)
        with mock.patch.object(quest_runner, "first_user_frame", side_effect=AssertionError("walked")):
            recorder.read("nums", 0, [1] * 1000)
        self.assertEqual((recorder.read_count, len(recorder.opened)), (1, 1))


class ExistingPacksUnchanged(unittest.TestCase):
    def test_every_reference_still_passes_its_public_run_cases_with_a_contract(self):
        for path in sorted((ROOT / "content/server").glob("*.json")):
            pack = json.loads(path.read_text())
            for challenge in [*pack["quests"], *([pack["boss"]] if "boss" in pack else [])]:
                with self.subTest(challenge=challenge["id"]):
                    contract = grading_contract(challenge)
                    if "grading" not in challenge:  # Hashbury errands declare theirs (any order, Codec, no division)
                        self.assertEqual(contract["comparator"], "exact")
                        self.assertEqual(contract["forbid"], ())
                    if contract["roundTrip"] is not None:
                        continue  # a round trip grades only in the runner's fresh workers (test_hashbury_coo)
                    tests = copy.deepcopy(challenge["tests"]["run"])
                    result = run_challenge(challenge["solution"]["code"], challenge, pack["runtime"], tests, replay_test=tests[-1], mode="run", isolate=False, total_budget_ms=5_500)
                    self.assertTrue(result["passed"], [(case["status"], case.get("mismatch")) for case in result["cases"]])


if __name__ == "__main__":
    unittest.main()
