"""Hashbury errand 1, Bramble (hashbury-bramble): the reference passes Run and Submit on the real runner, plausible
wrong answers fail, and every case stays within the scene cards' inputs. Harness: runner/tests/hashbury_grading.py."""
from __future__ import annotations

import unittest

from runner.tests import hashbury_grading as H

LETTERS = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ")
LOWER = set("abcdefghijklmnopqrstuvwxyz")
WRONG_ANSWER = {"wrong_answer"}
TOO_SLOW = {"loop_guard", "over_budget"}


def jewels_inputs(case):
    assert set(case) == {"jewels", "stones"}
    jewels, stones = case["jewels"], case["stones"]
    assert 1 <= len(jewels) <= 50 and set(jewels) <= LETTERS and len(set(jewels)) == len(jewels)
    assert 1 <= len(stones) <= 50 and set(stones) <= LETTERS


def pangram_inputs(case):
    assert set(case) == {"sentence"}
    assert 1 <= len(case["sentence"]) <= 1000 and set(case["sentence"]) <= LOWER


def repeat_inputs(case):
    assert set(case) == {"s"}
    s = case["s"]
    assert 2 <= len(s) <= 100 and set(s) <= LOWER and len(set(s)) < len(s)


def duplicate_inputs(case):
    assert set(case) == {"nums"}
    nums = case["nums"]
    assert 1 <= len(nums) <= 100_000 and all(type(x) is int and -10**9 <= x <= 10**9 for x in nums)


J = "class Solution:\n    def numJewelsInStones(self, jewels, stones):\n"
P = "class Solution:\n    def checkIfPangram(self, sentence):\n"
R = "class Solution:\n    def repeatedCharacter(self, s):\n"
D = "class Solution:\n    def containsDuplicate(self, nums):\n"


class BrambleErrandTests(H.ErrandGradingTests):
    SLUG = "hashbury-bramble"
    INPUTS = {
        "hashbury-bramble-771": jewels_inputs,
        "hashbury-bramble-1832": pangram_inputs,
        "hashbury-bramble-2351": repeat_inputs,
        "boss-bramble-217": duplicate_inputs,
    }
    WRONG = {
        "hashbury-bramble-771": {
            "ignores_case": (J + "        kinds = set(jewels.lower())\n        return sum(1 for s in stones if s.lower() in kinds)\n", WRONG_ANSWER),
            "counts_kinds_not_stones": (J + "        return len(set(stones) & set(jewels))\n", WRONG_ANSWER),
            "hard_coded_example": (J + "        return 3\n", WRONG_ANSWER),
        },
        "hashbury-bramble-1832": {
            "length_not_letters": (P + "        return len(sentence) >= 26\n", WRONG_ANSWER),
            "off_by_one": (P + "        return len(set(sentence)) >= 25\n", WRONG_ANSWER),
            "count_not_bool": (P + "        return len(set(sentence))\n", WRONG_ANSWER),
        },
        "hashbury-bramble-2351": {
            "first_letter_with_a_twin": (R + "        for c in s:\n            if s.count(c) > 1:\n                return c\n", WRONG_ANSWER),
            "position_not_letter": (R + "        seen = set()\n        for i, c in enumerate(s):\n            if c in seen:\n                return i\n            seen.add(c)\n", WRONG_ANSWER),
        },
        "boss-bramble-217": {
            "compares_every_pair": (D + "        for i in range(len(nums)):\n            for j in range(i + 1, len(nums)):\n                if nums[i] == nums[j]:\n                    return True\n        return False\n", TOO_SLOW),
            "neighbours_only": (D + "        return any(nums[i] == nums[i + 1] for i in range(len(nums) - 1))\n", WRONG_ANSWER),
            "returns_the_repeat": (D + "        seen = set()\n        for x in nums:\n            if x in seen:\n                return x\n            seen.add(x)\n        return False\n", WRONG_ANSWER),
        },
    }


if __name__ == "__main__":
    unittest.main()
