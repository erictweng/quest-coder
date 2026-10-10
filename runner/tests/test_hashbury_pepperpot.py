"""Hashbury errand 7, Chef Pepperpot (hashbury-pepperpot): the reference passes Run and Submit on the real runner,
plausible wrong answers fail (division is blocked before anything runs on the boss), and every case stays within the
scene cards' inputs. Harness: runner/tests/hashbury_grading.py."""
from __future__ import annotations

import unittest

from runner.tests import hashbury_grading as H

WRONG_ANSWER = {"wrong_answer"}
TOO_SLOW = {"loop_guard", "over_budget"}
BLOCKED = {"source_blocked"}


def ints(values, low, high, n_low, n_high):
    assert type(values) is list and n_low <= len(values) <= n_high and all(type(x) is int and low <= x <= high for x in values)


def sign_inputs(case):
    assert set(case) == {"nums"}
    ints(case["nums"], -100, 100, 1, 1000)


def tally_inputs(case):
    assert set(case) == {"nums"}
    ints(case["nums"], -1_000_000, 1_000_000, 1, 1000)


def shelf_inputs(case):
    assert set(case) == {"nums"}
    ints(case["nums"], -1000, 1000, 1, 10_000)


def spice_inputs(case):
    assert set(case) == {"nums"}
    nums = case["nums"]
    ints(nums, -30, 30, 2, 100_000)
    low, high = -2**31, 2**31 - 1
    prefix = [1]
    for x in nums:
        prefix.append(prefix[-1] * x)
        assert low <= prefix[-1] <= high, "prefix products fit in 32 bits"
    suffix = 1
    for i in range(len(nums) - 1, -1, -1):
        assert low <= prefix[i] * suffix <= high, "answers fit in 32 bits"
        suffix *= nums[i]
        assert low <= suffix <= high, "suffix products fit in 32 bits"


S = "class Solution:\n    def arraySign(self, nums):\n"
T = "class Solution:\n    def runningSum(self, nums):\n"
P = "class Solution:\n    def pivotIndex(self, nums):\n"
X = "class Solution:\n    def productExceptSelf(self, nums):\n"


class PepperpotErrandTests(H.ErrandGradingTests):
    SLUG = "hashbury-pepperpot"
    INPUTS = {"hashbury-pepperpot-1822": sign_inputs, "hashbury-pepperpot-1480": tally_inputs, "hashbury-pepperpot-724": shelf_inputs, "boss-pepperpot-238": spice_inputs}
    WRONG = {
        "hashbury-pepperpot-1822": {
            "the_product_itself": (S + "        p = 1\n        for x in nums:\n            p *= x\n        return p\n", WRONG_ANSWER),
            "bool_not_sign": (S + "        p = 1\n        for x in nums:\n            p *= x\n        return p > 0\n", WRONG_ANSWER),
            "ignores_zero": (S + "        sign = 1\n        for x in nums:\n            if x < 0:\n                sign = -sign\n        return sign\n", WRONG_ANSWER),
        },
        "hashbury-pepperpot-1480": {
            "excludes_own_number": (T + "        out, running = [], 0\n        for x in nums:\n            out.append(running)\n            running += x\n        return out\n", WRONG_ANSWER),
            "final_total_only": (T + "        return sum(nums)\n", WRONG_ANSWER),
        },
        "hashbury-pepperpot-724": {
            "pivot_on_the_left": (P + "        total, left = sum(nums), 0\n        for i, x in enumerate(nums):\n            left += x\n            if left == total - left:\n                return i\n        return -1\n", WRONG_ANSWER),
            "last_balance": (P + "        total, left, found = sum(nums), 0, -1\n        for i, x in enumerate(nums):\n            if left == total - left - x:\n                found = i\n            left += x\n        return found\n", WRONG_ANSWER),
            "value_not_position": (P + "        total, left = sum(nums), 0\n        for i, x in enumerate(nums):\n            if left == total - left - x:\n                return x\n            left += x\n        return -1\n", WRONG_ANSWER),
        },
        "boss-pepperpot-238": {
            "divides": (X + "        p = 1\n        for x in nums:\n            p *= x\n        return [p // x for x in nums]\n", BLOCKED),
            "fresh_product_per_jar": (X + "        out = []\n        for i in range(len(nums)):\n            p = 1\n            for j in range(len(nums)):\n                if j != i:\n                    p *= nums[j]\n            out.append(p)\n        return out\n", TOO_SLOW),
            "includes_own_jar": (X + "        out, left = [1] * len(nums), 1\n        for i in range(len(nums)):\n            left *= nums[i]\n            out[i] = left\n        right = 1\n        for i in range(len(nums) - 1, -1, -1):\n            out[i] *= right\n            right *= nums[i]\n        return out\n", WRONG_ANSWER),
        },
    }


if __name__ == "__main__":
    unittest.main()
