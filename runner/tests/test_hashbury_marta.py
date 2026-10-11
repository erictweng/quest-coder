"""Hashbury errand 5, Big Marta (hashbury-marta): the reference passes Run and Submit on the real runner, plausible
wrong answers fail (the menu board grades in any order, each label once), and every case stays within the scene
cards' inputs. Harness: runner/tests/hashbury_grading.py."""
from __future__ import annotations

import unittest

from runner.tests import hashbury_grading as H

WRONG_ANSWER = {"wrong_answer"}
BIG = 10**9


def ints(values, low, high, n_low, n_high):
    assert type(values) is list and n_low <= len(values) <= n_high and all(type(x) is int and low <= x <= high for x in values)


def counts(values):
    out = {}
    for v in values:
        out[v] = out.get(v, 0) + 1
    return out


def votes_inputs(case):
    assert set(case) == {"nums"}
    ints(case["nums"], -BIG, BIG, 1, 50_000)
    assert 2 * max(counts(case["nums"]).values()) > len(case["nums"]), "a majority is guaranteed"


def photo_inputs(case):
    assert set(case) == {"heights"}
    ints(case["heights"], 1, 100, 1, 100)


def spike_inputs(case):
    assert set(case) == {"arr"}
    ints(case["arr"], -1000, 1000, 1, 1000)


def menu_inputs(case):
    assert set(case) == {"nums", "k"}
    ints(case["nums"], -10_000, 10_000, 1, 100_000)
    tally = sorted(counts(case["nums"]).values(), reverse=True)
    k = case["k"]
    assert type(k) is int and 1 <= k <= len(tally)
    assert k == len(tally) or tally[k - 1] > tally[k], "the winning group is unambiguous"


V = "class Solution:\n    def majorityElement(self, nums):\n"
P = "class Solution:\n    def heightChecker(self, heights):\n"
U = "class Solution:\n    def uniqueOccurrences(self, arr):\n"
M = "class Solution:\n    def topKFrequent(self, nums, k):\n"
TALLY = "        counts = {}\n        for x in nums:\n            counts[x] = counts.get(x, 0) + 1\n"


class MartaErrandTests(H.ErrandGradingTests):
    SLUG = "hashbury-marta"
    INPUTS = {"hashbury-marta-169": votes_inputs, "hashbury-marta-1051": photo_inputs, "hashbury-marta-1207": spike_inputs, "boss-marta-347": menu_inputs}
    WRONG = {
        "hashbury-marta-169": {
            "first_vote": (V + "        return nums[0]\n", WRONG_ANSWER),
            "largest_label": (V + "        return max(nums)\n", WRONG_ANSWER),
            "count_not_dish": (V + TALLY + "        return max(counts.values())\n", WRONG_ANSWER),
        },
        "hashbury-marta-1051": {
            "adjacent_descents": (P + "        return sum(1 for i in range(1, len(heights)) if heights[i] < heights[i - 1])\n", WRONG_ANSWER),
            "matches_not_mismatches": (P + "        ordered = sorted(heights)\n        return sum(1 for a, b in zip(heights, ordered) if a == b)\n", WRONG_ANSWER),
        },
        "hashbury-marta-1207": {
            "labels_unique": (U + "        return len(set(arr)) == len(arr)\n", WRONG_ANSWER),
            "ignores_single_orders": (U + "        counts = {}\n        for x in arr:\n            counts[x] = counts.get(x, 0) + 1\n        repeated = [c for c in counts.values() if c > 1]\n        return len(set(repeated)) == len(repeated)\n", WRONG_ANSWER),
        },
        "boss-marta-347": {
            "biggest_labels": (M + "        return sorted(set(nums), reverse=True)[:k]\n", WRONG_ANSWER),
            "counts_not_labels": (M + TALLY + "        return sorted(counts.values(), reverse=True)[:k]\n", WRONG_ANSWER),
            "repeats_a_label": (M + TALLY + "        return sorted(nums, key=lambda x: -counts[x])[:k]\n", WRONG_ANSWER),
            "echoes_every_slip": (M + "        return nums\n", WRONG_ANSWER),   # the biggest result: must still grade, not 502
        },
    }


if __name__ == "__main__":
    unittest.main()
