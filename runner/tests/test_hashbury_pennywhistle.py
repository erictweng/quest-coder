"""Hashbury errand 3, Old Pennywhistle (hashbury-pennywhistle): the reference passes Run and Submit on the real runner,
plausible wrong answers fail, and every case stays within the scene cards' inputs. Harness: runner/tests/hashbury_grading.py."""
from __future__ import annotations

import unittest

from runner.tests import hashbury_grading as H

WRONG_ANSWER = {"wrong_answer"}
TOO_SLOW = {"loop_guard", "over_budget"}
BIG = 10**9


def ints(values, low, high, n_low, n_high):
    assert type(values) is list and n_low <= len(values) <= n_high and all(type(x) is int and low <= x <= high for x in values)


def tags_inputs(case):
    assert set(case) == {"nums"}
    ints(case["nums"], 1, 100, 1, 100)


def gaps_inputs(case):
    assert set(case) == {"nums", "k"}
    ints(case["nums"], 1, 100, 2, 200)
    assert type(case["k"]) is int and 1 <= case["k"] <= 99


def nearby_inputs(case):
    assert set(case) == {"nums", "k"}
    ints(case["nums"], -BIG, BIG, 1, 100_000)
    assert type(case["k"]) is int and 0 <= case["k"] <= 100_000


def change_inputs(case):
    assert set(case) == {"nums", "target"}
    nums, target = case["nums"], case["target"]
    ints(nums, -BIG, BIG, 2, 10_000)
    assert type(target) is int and -BIG <= target <= BIG
    seen, pairs = {}, 0
    for x in nums:
        pairs += seen.get(target - x, 0)
        seen[x] = seen.get(x, 0) + 1
    assert pairs == 1, "exactly one pair of different positions"


T = "class Solution:\n    def numIdenticalPairs(self, nums):\n"
G = "class Solution:\n    def countKDifference(self, nums, k):\n"
N = "class Solution:\n    def containsNearbyDuplicate(self, nums, k):\n"
S = "class Solution:\n    def twoSum(self, nums, target):\n"


class PennywhistleErrandTests(H.ErrandGradingTests):
    SLUG = "hashbury-pennywhistle"
    INPUTS = {
        "hashbury-pennywhistle-1512": tags_inputs,
        "hashbury-pennywhistle-2006": gaps_inputs,
        "hashbury-pennywhistle-219": nearby_inputs,
        "boss-pennywhistle-1": change_inputs,
    }
    WRONG = {
        "hashbury-pennywhistle-1512": {
            "both_orders": (T + "        return sum(1 for i in range(len(nums)) for j in range(len(nums)) if i != j and nums[i] == nums[j])\n", WRONG_ANSWER),
            "matching_items_not_pairs": (T + "        return sum(1 for x in nums if nums.count(x) > 1)\n", WRONG_ANSWER),
            "off_by_one_formula": (T + "        counts = {}\n        for x in nums:\n            counts[x] = counts.get(x, 0) + 1\n        return sum(c * (c + 1) // 2 for c in counts.values())\n", WRONG_ANSWER),
        },
        "hashbury-pennywhistle-2006": {
            "only_larger_later": (G + "        seen = {}\n        pairs = 0\n        for x in nums:\n            pairs += seen.get(x - k, 0)\n            seen[x] = seen.get(x, 0) + 1\n        return pairs\n", WRONG_ANSWER),
            "distinct_prices": (G + "        values = set(nums)\n        return sum(1 for x in values if x + k in values)\n", WRONG_ANSWER),
        },
        "hashbury-pennywhistle-219": {
            "strict_gap": (N + "        last = {}\n        for i, x in enumerate(nums):\n            if x in last and i - last[x] < k:\n                return True\n            last[x] = i\n        return False\n", WRONG_ANSWER),
            "first_copy_only": (N + "        first = {}\n        for i, x in enumerate(nums):\n            if x in first and i - first[x] <= k:\n                return True\n            if x not in first:\n                first[x] = i\n        return False\n", WRONG_ANSWER),
            "checks_every_window": (N + "        for i in range(len(nums)):\n            for j in range(i + 1, min(len(nums), i + k + 1)):\n                if nums[i] == nums[j]:\n                    return True\n        return False\n", TOO_SLOW),
        },
        "boss-pennywhistle-1": {
            "compares_every_pair": (S + "        for i in range(len(nums)):\n            for j in range(i + 1, len(nums)):\n                if nums[i] + nums[j] == target:\n                    return [i, j]\n        return []\n", TOO_SLOW),
            "prices_not_positions": (S + "        seen = {}\n        for i, x in enumerate(nums):\n            if target - x in seen:\n                return [target - x, x]\n            seen[x] = i\n        return []\n", WRONG_ANSWER),
            "same_item_twice": (S + "        where = {x: i for i, x in enumerate(nums)}\n        for i, x in enumerate(nums):\n            if target - x in where:\n                return [i, where[target - x]]\n        return []\n", WRONG_ANSWER),
            "tuple_not_list": (S + "        seen = {}\n        for i, x in enumerate(nums):\n            if target - x in seen:\n                return (seen[target - x], i)\n            seen[x] = i\n", WRONG_ANSWER),
        },
    }


if __name__ == "__main__":
    unittest.main()
