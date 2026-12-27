"""NON-PRODUCTION test fixtures for the grading contract: invented challenges, not a quest pack, no hidden cases.

Shared by runner/tests/test_grading_contract.py (CPython, isolated workers and in-process) and
tests/unit/browser-grading-parity.test.ts (Pyodide), so Run in the browser and Run/Submit on the runner must agree on
every verdict here (a fixture may carry its own `runtime`, e.g. importsAllowed), except round trips, which only the runner grades (the browser refuses them and Run uses the
server). Each source names the status it must get, and optionally text its `mismatch` note must contain.

    python3 runner/tests/grading_fixtures.py           # the fixtures as JSON
    python3 runner/tests/grading_fixtures.py --grade   # every fixture graded by CPython with isolated workers
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

RUNTIME = {"timeLimitMs": 2000, "timelineEventCap": 3000}


def case(case_id: str, expected: Any, **inputs: Any) -> dict[str, Any]:
    return {"id": case_id, "input": inputs, "expected": expected}


def src(code: str, want: str, mismatch: str | None = None, phase: str | None = None) -> dict[str, Any]:
    out: dict[str, Any] = {"code": code, "want": want}
    if mismatch:
        out["mismatch"] = mismatch
    if phase:
        out["phase"] = phase
    return out


GROUP_ANAGRAMS = '''class Solution:
    def groupAnagrams(self, strs):
        groups = {}
        for word in strs:
            key = "".join(sorted(word))
            if key not in groups:
                groups[key] = []
            groups[key].append(word)
        return [group for group in groups.values()]
'''

TOP_K = '''class Solution:
    def topKFrequent(self, nums, k):
        counts = {}
        for x in nums:
            counts[x] = counts.get(x, 0) + 1
        ranked = sorted(counts, key=lambda x: -counts[x])
        return ranked[:k]
'''

TWO_SUM = '''class Solution:
    def twoSum(self, nums, target):
        seen = {}
        for i, x in enumerate(nums):
            if target - x in seen:
                return [seen[target - x], i]
            seen[x] = i
        return []
'''

GROUP_PEOPLE = '''class Solution:
    def groupThePeople(self, groupSizes):
        out = []
        open_groups = {}
        for person, size in enumerate(groupSizes):
            if size not in open_groups:
                open_groups[size] = []
            open_groups[size].append(person)
            if len(open_groups[size]) == size:
                out.append(open_groups[size])
                open_groups[size] = []
        return out
'''

CODEC = '''class Codec:
    def encode(self, strs):
        return "".join(str(len(s)) + "#" + s for s in strs)

    def decode(self, s):
        out = []
        i = 0
        while i < len(s):
            j = i
            while s[j] != "#":
                j += 1
            n = int(s[i:j])
            out.append(s[j + 1:j + 1 + n])
            i = j + 1 + n
        return out
'''

CODEC_FIXED_WIDTH = '''class Codec:
    def encode(self, strs):
        out = ""
        for s in strs:
            size = str(len(s))
            out += "0" * (8 - len(size)) + size + s
        return out

    def decode(self, s):
        out = []
        i = 0
        while i < len(s):
            n = int(s[i:i + 8])
            out.append(s[i + 8:i + 8 + n])
            i += 8 + n
        return out
'''

PRODUCT = '''class Solution:
    def productExceptSelf(self, nums):
        """Left products times right products; a docstring may say a / b."""
        out = [1] * len(nums)
        left = 1
        for i in range(len(nums)):
            out[i] = left
            left *= nums[i]
        right = 1
        for i in range(len(nums) - 1, -1, -1):
            out[i] *= right  # never "/" here: a/b in a comment is fine
            right *= nums[i]
        note = "a/b // c"
        return out
'''

DIVIDING = '''class Solution:
    def productExceptSelf(self, nums):
        total = 1
        for x in nums:
            total *= x
        return [total {op} x for x in nums]
'''

TRANSPOSE_WALK = '''class Solution:
    def transpose(self, matrix):
        out = []
        for c in range(len(matrix[0])):
            column = []
            for r in range(len(matrix)):
                column.append(matrix[r][c])
            out.append(column)
        return out
'''


def fixtures() -> list[dict[str, Any]]:
    codec_grading = {"roundTrip": {"encode": "Codec().encode", "decode": "Codec().decode", "input": "strs"}}
    # A round trip is two worker processes per case: keep the list short (8 cases + replay = 18 processes, see
    # test_generated_pack MAX_SUBMIT_WORKERS) so the reference doesn't run out of the 5.5 s deadline on a busy machine.
    codec_cases = [
        ["hi", "", "a#b"], [], [""], ["", ""], ["a,b", "#", "12#", "3#x", "0"],
        ["ü€😀", "\n", "\x00", "tab\there", "x", "x", "x"], ["#" * 200], ["7" * 199, ""],
    ]
    big = [[r * 100 + c for c in range(100)] for r in range(100)]
    return [
        {
            "id": "fixture-group-anagrams", "entrypoint": "Solution().groupAnagrams", "grading": {"comparator": "unordered_groups"},
            "tests": {"run": [
                case("mixed", [["bat"], ["nat", "tan"], ["ate", "eat", "tea"]], strs=["eat", "tea", "tan", "ate", "nat", "bat"]),
                case("empty-word", [[""]], strs=[""]),
                case("one", [["a"]], strs=["a"]),
                case("repeat", [["ab", "ba", "ab"]], strs=["ab", "ba", "ab"]),
            ], "replayCaseId": "mixed"},
            "sources": {
                "reference": src(GROUP_ANAGRAMS, "passed"),
                "everything_reversed": src(GROUP_ANAGRAMS.replace("return [group for group in groups.values()]", "return [list(reversed(g)) for g in reversed(list(groups.values()))]"), "passed"),
                "tuples": src(GROUP_ANAGRAMS.replace("return [group for group in groups.values()]", "return [tuple(g) for g in groups.values()]"), "wrong_answer", "tuple"),
                "dict_values": src(GROUP_ANAGRAMS.replace("return [group for group in groups.values()]", "return groups.values()"), "wrong_answer", "dict_values"),
                "missing_group": src(GROUP_ANAGRAMS.replace("return [group for group in groups.values()]", "return list(groups.values())[1:]"), "wrong_answer"),
                "duplicate_group": src(GROUP_ANAGRAMS.replace("return [group for group in groups.values()]", "return list(groups.values()) + list(groups.values())[:1]"), "wrong_answer"),
                "deduplicated_words": src(GROUP_ANAGRAMS.replace("groups[key].append(word)", "if word not in groups[key]:\n                groups[key].append(word)"), "wrong_answer"),
                "one_big_group": src("class Solution:\n    def groupAnagrams(self, strs):\n        return [list(strs)]\n", "wrong_answer"),
                "not_a_list": src("class Solution:\n    def groupAnagrams(self, strs):\n        return 'eat'\n", "wrong_answer", "list of groups"),
            },
        },
        {
            "id": "fixture-top-k", "entrypoint": "Solution().topKFrequent", "grading": {"comparator": "unordered_distinct"},
            "tests": {"run": [
                case("basic", [1, 2], nums=[1, 1, 1, 2, 2, 3], k=2),
                case("single", [7], nums=[7], k=1),
                case("all", [5, -1, 0], nums=[5, -1, 0, 5, -1, 0], k=3),
            ], "replayCaseId": "basic"},
            "sources": {
                "reference": src(TOP_K, "passed"),
                "reversed": src(TOP_K.replace("return ranked[:k]", "return list(reversed(ranked[:k]))"), "passed"),
                "duplicate_winner": src(TOP_K.replace("return ranked[:k]", "return ranked[:1] * k"), "wrong_answer", "more than once"),
                "missing": src(TOP_K.replace("return ranked[:k]", "return ranked[:k - 1] if k > 1 else []"), "wrong_answer"),
                "extra": src(TOP_K.replace("return ranked[:k]", "return ranked[:k + 1] if k < len(ranked) else ranked + [99]"), "wrong_answer"),
                "bool_for_one": src(TOP_K.replace("return ranked[:k]", "return [True if x == 1 else x for x in ranked[:k]]"), "wrong_answer", "bool"),
                "tuple": src(TOP_K.replace("return ranked[:k]", "return tuple(ranked[:k])"), "wrong_answer", "tuple"),
                "uses_sorted_and_zip": src("class Solution:\n    def topKFrequent(self, nums, k):\n        counts = {}\n        for x in nums:\n            counts[x] = counts.get(x, 0) + 1\n        pairs = sorted(zip([-counts[x] for x in counts], list(counts)))\n        return [x for _, x in pairs][:k]\n", "passed"),
            },
        },
        {
            "id": "fixture-two-sum", "entrypoint": "Solution().twoSum", "grading": {"comparator": "unordered_pair"},
            "tests": {"run": [
                case("basic", [0, 1], nums=[2, 7, 11, 15], target=9),
                case("middle", [1, 2], nums=[3, 2, 4], target=6),
                case("same-value", [0, 1], nums=[3, 3], target=6),
            ], "replayCaseId": "basic"},
            "sources": {
                "reference": src(TWO_SUM, "passed"),
                "reversed_pair": src(TWO_SUM.replace("return [seen[target - x], i]", "return [i, seen[target - x]]"), "passed"),
                "same_index_twice": src(TWO_SUM.replace("return [seen[target - x], i]", "return [i, i]"), "wrong_answer", "different"),
                "three_indices": src(TWO_SUM.replace("return [seen[target - x], i]", "return [seen[target - x], i, i]"), "wrong_answer", "exactly two"),
                "bools": src(TWO_SUM.replace("return [seen[target - x], i]", "return [bool(seen[target - x]), bool(i)] if i == 1 else [seen[target - x], i]"), "wrong_answer", "ints"),
                "tuple": src(TWO_SUM.replace("return [seen[target - x], i]", "return (seen[target - x], i)"), "wrong_answer", "tuple"),
                "wrong_pair": src(TWO_SUM.replace("return [seen[target - x], i]", "return [seen[target - x], i + 1]"), "wrong_answer"),
            },
        },
        {
            "id": "fixture-group-sizes", "entrypoint": "Solution().groupThePeople", "grading": {"comparator": "group_partition", "sizesInput": "groupSizes"},
            "tests": {"run": [
                case("lc-1", [[5], [0, 1, 2], [3, 4, 6]], groupSizes=[3, 3, 3, 3, 3, 1, 3]),
                case("pairs", [[0, 1], [2, 3]], groupSizes=[2, 2, 2, 2]),
                case("mixed", [[1], [0, 5], [2, 3, 4]], groupSizes=[2, 1, 3, 3, 3, 2]),
                case("alone", [[0]], groupSizes=[1]),
            ], "replayCaseId": "pairs"},
            "sources": {
                "reference": src(GROUP_PEOPLE, "passed"),
                "other_valid_partition": src(GROUP_PEOPLE.replace("for person, size in enumerate(groupSizes):", "for person, size in reversed(list(enumerate(groupSizes))):"), "passed"),
                "duplicate_person": src(GROUP_PEOPLE.replace("return out", "out[0] = out[0][:-1] + [out[-1][0]] if len(out) > 1 else out[0]\n        return out"), "wrong_answer"),
                "missing_person": src(GROUP_PEOPLE.replace("return out", "return out[1:]"), "wrong_answer"),
                "wrong_size": src(GROUP_PEOPLE.replace("return out", "return [[p for g in out for p in g]]"), "wrong_answer"),
                "bool_person": src(GROUP_PEOPLE.replace("return out", "return [[True if p == 1 else p for p in g] for g in out]"), "wrong_answer", "int"),
                "out_of_range": src(GROUP_PEOPLE.replace("return out", "return out + [[len(groupSizes)]]"), "wrong_answer", "not one of the people"),
                "empty_group": src(GROUP_PEOPLE.replace("return out", "return out + [[]]"), "wrong_answer", "non-empty"),
                "tuple_group": src(GROUP_PEOPLE.replace("return out", "return [tuple(g) for g in out]"), "wrong_answer", "tuple"),
                "string": src(GROUP_PEOPLE.replace("return out", "return str(out)"), "wrong_answer", "list of groups"),
            },
        },
        {
            "id": "fixture-codec", "entrypoint": "Codec().encode", "grading": codec_grading,
            "tests": {"run": [case(f"c{index}", strs, strs=strs) for index, strs in enumerate(codec_cases)], "replayCaseId": "c0"},
            "sources": {
                "reference": src(CODEC, "passed"),
                "fixed_width": src(CODEC_FIXED_WIDTH, "passed"),
                "comma_join": src("class Codec:\n    def encode(self, strs):\n        return ','.join(strs)\n\n    def decode(self, s):\n        return s.split(',')\n", "wrong_answer"),
                "encode_returns_list": src(CODEC.replace('return "".join(str(len(s)) + "#" + s for s in strs)', "return [s for s in strs]"), "wrong_answer", "encode must return a str", "encode"),
                "encode_returns_none": src(CODEC.replace('return "".join(str(len(s)) + "#" + s for s in strs)', "return None"), "wrong_answer", "encode must return a str", "encode"),
                "encode_returns_str_subclass": src("class Strip(str):\n    pass\n\n" + CODEC.replace('return "".join(str(len(s)) + "#" + s for s in strs)', 'return Strip("".join(str(len(s)) + "#" + s for s in strs))'), "wrong_answer", "Strip", "encode"),
                "decode_returns_tuple": src(CODEC.replace("        return out\n", "        return tuple(out)\n"), "wrong_answer", "tuple", "decode"),
                "decode_returns_ints": src(CODEC.replace("        return out\n", "        return [len(x) for x in out]\n"), "wrong_answer", "list of str", "decode"),
                "class_pocket": src("class Codec:\n    box = []\n\n    def encode(self, strs):\n        Codec.box = list(strs)\n        return 'x'\n\n    def decode(self, s):\n        return Codec.box\n", "wrong_answer"),
                "global_pocket": src("BOX = {}\n\nclass Codec:\n    def encode(self, strs):\n        BOX['last'] = list(strs)\n        return 'x'\n\n    def decode(self, s):\n        return BOX.get('last', [])\n", "wrong_answer"),
                "default_arg_pocket": src("class Codec:\n    def encode(self, strs, box=[]):\n        box.append(list(strs))\n        return 'x'\n\n    def decode(self, s, box=[]):\n        return box[-1] if box else []\n", "wrong_answer"),
                "encode_raises": src(CODEC.replace('return "".join(str(len(s)) + "#" + s for s in strs)', "raise ValueError('no ink')"), "runtime_error", None, "encode"),
                "decode_raises": src(CODEC.replace("        out = []\n", "        raise ValueError('torn')\n"), "runtime_error", None, "decode"),
                "encode_loops": src(CODEC.replace('return "".join(str(len(s)) + "#" + s for s in strs)', "while True:\n            pass"), "loop_guard", None, "encode"),
            },
        },
        {
            "id": "fixture-no-division", "entrypoint": "Solution().productExceptSelf", "grading": {"forbid": ["division"]},
            "tests": {"run": [
                case("basic", [24, 12, 8, 6], nums=[1, 2, 3, 4]),
                case("one-zero", [0, 0, 9, 0, 0], nums=[-1, 1, 0, -3, 3]),
                case("two-zeros", [0, 0, 0], nums=[0, 4, 0]),
            ], "replayCaseId": "basic"},
            "sources": {
                "reference_with_slashes_in_text": src(PRODUCT, "passed"),
                "slash": src(DIVIDING.format(op="/"), "source_blocked"),
                "floor": src(DIVIDING.format(op="//"), "source_blocked"),
                "slash_assign": src(PRODUCT.replace("left *= nums[i]", "left *= nums[i]\n            left /= 1"), "source_blocked"),
                "floor_assign": src(PRODUCT.replace("left *= nums[i]", "left *= nums[i]\n            left //= 1"), "source_blocked"),
                "dead_branch": src(PRODUCT.replace("        note = ", "        if False:\n            right = right / 2\n        note = "), "source_blocked"),
                "helper": src("def half(x):\n    return x // 2\n\n" + PRODUCT, "source_blocked"),
                "module_level_never_runs": src("while True:\n    pass\nx = 1 / 2\n" + PRODUCT, "source_blocked"),
                "astral_before_the_slash": src(PRODUCT.replace('note = "a/b // c"', 'note = "😀𝄞"; half = left // 2'), "source_blocked"),
                "fstring": src(PRODUCT.replace('note = "a/b // c"', 'note = f"{left / 2}"'), "source_blocked"),
                "reciprocal_power_not_blocked": src(PRODUCT.replace("note = ", "inverse = 2 ** -1\n        note = "), "passed"),
                "syntax_error_wins": src("class Solution:\n    def productExceptSelf(self, nums):\n        return (1 / 2\n", "compile_error"),
            },
        },
        {
            "id": "fixture-transpose", "entrypoint": "Solution().transpose",
            "tests": {"run": [
                case("square", [[1, 3], [2, 4]], matrix=[[1, 2], [3, 4]]),
                case("wide", [[1], [2], [3]], matrix=[[1, 2, 3]]),
                case("hundred", [list(column) for column in zip(*big)], matrix=big),
            ], "replayCaseId": "square"},
            "sources": {
                "uncached_column_walk": src(TRANSPOSE_WALK, "passed"),
                "zip": src("class Solution:\n    def transpose(self, matrix):\n        return [list(column) for column in zip(*matrix)]\n", "passed"),
                "zip_tuples": src("class Solution:\n    def transpose(self, matrix):\n        return list(zip(*matrix))\n", "wrong_answer", "tuple"),
            },
        },
        {
            "id": "fixture-exact-types", "entrypoint": "check",
            "tests": {"run": [
                case("yes", True, nums=[1, 2, 3]),
                case("no", False, nums=[3, 1]),
            ], "replayCaseId": "yes"},
            "sources": {
                "bool": src("def check(nums):\n    return list(nums) == sorted(nums)\n", "passed"),
                "int_for_bool": src("def check(nums):\n    return 1 if list(nums) == sorted(nums) else 0\n", "wrong_answer", "bool"),
                "import_blocked": src("import collections\ndef check(nums):\n    return True\n", "runtime_error"),
                "from_import_blocked": src("from collections import Counter\ndef check(nums):\n    return True\n", "runtime_error"),
                "dunder_import_blocked": src("def check(nums):\n    return __import__('os') is None\n", "runtime_error"),
            },
        },
        {
            "id": "fixture-exact-list", "entrypoint": "arrange",
            "tests": {"run": [
                case("three", [1, 2, 3], nums=[3, 1, 2]),
                case("empty", [], nums=[]),
            ], "replayCaseId": "three"},
            "sources": {
                "sorted": src("def arrange(nums):\n    return sorted(nums)\n", "passed"),
                "sorts_input_in_place": src("def arrange(nums):\n    nums.sort()\n    return nums\n", "passed"),
                "tuple": src("def arrange(nums):\n    return tuple(sorted(nums))\n", "wrong_answer", "tuple"),
                "list_subclass": src("class Shelf(list):\n    pass\n\ndef arrange(nums):\n    return Shelf(sorted(nums))\n", "wrong_answer", "Shelf"),
                "floats": src("def arrange(nums):\n    return [float(x) for x in sorted(nums)]\n", "wrong_answer", "float"),
                "set": src("def arrange(nums):\n    return set(nums)\n", "wrong_answer", "set"),
            },
        },
        {
            "id": "fixture-exact-count", "entrypoint": "letter_index",
            "tests": {"run": [
                case("a", 0, letter="a"),
                case("b", 1, letter="b"),
                case("z", 25, letter="z"),
            ], "replayCaseId": "b"},
            "sources": {
                "ord": src("def letter_index(letter):\n    return ord(letter) - ord('a')\n", "passed"),
                "bool_for_one": src("def letter_index(letter):\n    n = ord(letter) - ord('a')\n    return True if n == 1 else (False if n == 0 else n)\n", "wrong_answer", "bool"),
                "float": src("def letter_index(letter):\n    return float(ord(letter) - ord('a'))\n", "wrong_answer", "float"),
                "dict_with_int_key": src("def letter_index(letter):\n    return {ord(letter): 1}\n", "wrong_answer", "dict key"),
            },
        },
        {
            # A pack that allows imports (runtime.importsAllowed): the same stand-in modules in Pyodide and CPython.
            "id": "fixture-safe-imports", "entrypoint": "smallest",
            "runtime": {**RUNTIME, "importsAllowed": ["collections", "heapq", "typing"]},
            "tests": {"run": [
                case("a", 1, nums=[3, 1, 2]),
                case("b", -4, nums=[-4, 9]),
            ], "replayCaseId": "a"},
            "sources": {
                "heapq": src("import heapq\ndef smallest(nums):\n    h = list(nums)\n    heapq.heapify(h)\n    return heapq.heappop(h)\n", "passed"),
                "counter_and_typing": src("from collections import Counter\nfrom typing import List\ndef smallest(nums: List[int]) -> int:\n    return min(Counter(nums))\n", "passed"),
                "new_builtins": src("def smallest(nums):\n    return next(iter(sorted(map(int, nums))))\n", "passed"),
                "module_not_allowed": src("import bisect\ndef smallest(nums):\n    return min(nums)\n", "runtime_error"),
                "os": src("import os\ndef smallest(nums):\n    return min(nums)\n", "runtime_error"),
                "name_not_listed": src("from heapq import merge\ndef smallest(nums):\n    return min(nums)\n", "runtime_error"),
                "private_name": src("import collections\ndef smallest(nums):\n    return collections._sys\n", "runtime_error"),
                "frame": src("def smallest(nums):\n    g = (x for x in nums)\n    return g.gi_frame\n", "runtime_error"),
            },
        },
    ]


def challenge_only(fixture: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in fixture.items() if key not in ("sources", "runtime")}


def grade_all(isolate: bool = True) -> list[dict[str, Any]]:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from runner.quest_runner import run_challenge

    rows = []
    for fixture in fixtures():
        challenge = challenge_only(fixture)
        tests = challenge["tests"]["run"]
        replay = next(test for test in tests if test["id"] == challenge["tests"]["replayCaseId"])
        for name, source in fixture["sources"].items():
            result = run_challenge(source["code"], challenge, fixture.get("runtime", RUNTIME), tests, replay_test=replay, mode="run", isolate=isolate, total_budget_ms=5_500)
            rows.append({"challenge": fixture["id"], "source": name, "result": result})
    return rows


if __name__ == "__main__":
    if "--grade" in sys.argv[1:]:
        print(json.dumps(grade_all(isolate=True), ensure_ascii=False))
    else:
        print(json.dumps({"label": "NON-PRODUCTION grading-contract test fixtures", "runtime": RUNTIME, "fixtures": fixtures()}, ensure_ascii=False))
