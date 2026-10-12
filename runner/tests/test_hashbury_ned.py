"""Hashbury errand 9, Old Ned (hashbury-ned), the finale: the reference passes Run and Submit on the real runner,
plausible wrong answers fail, and every case stays within the scene cards' inputs. Harness: runner/tests/hashbury_grading.py."""
from __future__ import annotations

import unittest

from runner.tests import hashbury_grading as H

WRONG_ANSWER = {"wrong_answer"}
TOO_SLOW = {"loop_guard", "over_budget"}
BIG = 10**9


def lamps_inputs(case):
    assert set(case) == {"nums"}
    nums = case["nums"]
    assert type(nums) is list and 1 <= len(nums) <= 100_000 and all(type(x) is int and x in (0, 1) for x in nums)


def pegs_inputs(case):
    assert set(case) == {"nums"}
    nums = case["nums"]
    n = len(nums)
    assert type(nums) is list and 1 <= n <= 10_000 and all(type(x) is int and 0 <= x <= n for x in nums)
    assert len(set(nums)) == n, "all different, so exactly one of 0..n is missing"


def stones_inputs(case):
    assert set(case) == {"nums"}
    nums = case["nums"]
    assert type(nums) is list and 0 <= len(nums) <= 100_000 and all(type(x) is int and -BIG <= x <= BIG for x in nums)


L = "class Solution:\n    def findMaxConsecutiveOnes(self, nums):\n"
P = "class Solution:\n    def missingNumber(self, nums):\n"
S = "class Solution:\n    def longestConsecutive(self, nums):\n"


class NedErrandTests(H.ErrandGradingTests):
    SLUG = "hashbury-ned"
    INPUTS = {"hashbury-ned-485": lamps_inputs, "hashbury-ned-268": pegs_inputs, "boss-ned-128": stones_inputs}
    WRONG = {
        "hashbury-ned-485": {
            "total_lit_lamps": (L + "        return sum(nums)\n", WRONG_ANSWER),
            "forgets_the_last_block": (L + "        best = run = 0\n        for x in nums:\n            if x == 1:\n                run += 1\n            else:\n                best = max(best, run)\n                run = 0\n        return best\n", WRONG_ANSWER),
        },
        "hashbury-ned-268": {
            "range_stops_short": (P + "        n = len(nums)\n        return (n - 1) * n // 2 - sum(nums)\n", WRONG_ANSWER),
            "never_the_last_peg": (P + "        seen = set(nums)\n        for x in range(len(nums)):\n            if x not in seen:\n                return x\n        return 0\n", WRONG_ANSWER),
        },
        "boss-ned-128": {
            # The slow way fails (Eric, 2026-10-07 and 2026-10-12): the 10,000-stone hidden path makes walking it again
            # from every stone ~50M steps (about 9 s locally against the 2 s case limit), and its failed result stays
            # about 265 KB, far under the 1 MB cap.
            "walks_from_every_stone": (S + "        stones = set(nums)\n        best = 0\n        for x in nums:\n            n = 1\n            while x + n in stones:\n                n += 1\n            best = max(best, n)\n        return best\n", TOO_SLOW),
            "counts_different_stones": (S + "        return len(set(nums))\n", WRONG_ANSWER),
            "copies_break_the_run": (S + "        if not nums:\n            return 0\n        s = sorted(nums)\n        best = run = 1\n        for i in range(1, len(s)):\n            run = run + 1 if s[i] == s[i - 1] + 1 else 1\n            best = max(best, run)\n        return best\n", WRONG_ANSWER),
            "crashes_on_an_empty_bank": (S + "        s = sorted(set(nums))\n        best = run = 1\n        for i in range(1, len(s)):\n            run = run + 1 if s[i] == s[i - 1] + 1 else 1\n            best = max(best, run)\n        return best if s[0] is not None else 0\n", WRONG_ANSWER | {"runtime_error", "off_end_read"}),
        },
    }


if __name__ == "__main__":
    unittest.main()
