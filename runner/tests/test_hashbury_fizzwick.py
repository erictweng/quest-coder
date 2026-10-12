"""Hashbury errand 2, Madame Fizzwick (hashbury-fizzwick): the reference passes Run and Submit on the real runner,
plausible wrong answers fail, and every case stays within the scene cards' inputs. Harness: runner/tests/hashbury_grading.py."""
from __future__ import annotations

import unittest

from runner.tests import hashbury_grading as H

LOWER = set("abcdefghijklmnopqrstuvwxyz")
WRONG_ANSWER = {"wrong_answer"}
TOO_SLOW = {"loop_guard", "over_budget"}


def lower_word(value, low, high):
    assert type(value) is str and low <= len(value) <= high and set(value) <= LOWER


def scoops_inputs(case):
    assert set(case) == {"s"}
    lower_word(case["s"], 1, 1000)


def labels_inputs(case):
    assert set(case) == {"s"}
    lower_word(case["s"], 1, 100_000)


def cutout_inputs(case):
    assert set(case) == {"ransomNote", "magazine"}
    lower_word(case["ransomNote"], 1, 100_000)
    lower_word(case["magazine"], 1, 100_000)


def recipe_inputs(case):
    assert set(case) == {"s", "t"}
    lower_word(case["s"], 1, 50_000)
    lower_word(case["t"], 1, 50_000)


E = "class Solution:\n    def areOccurrencesEqual(self, s):\n"
U = "class Solution:\n    def firstUniqChar(self, s):\n"
C = "class Solution:\n    def canConstruct(self, ransomNote, magazine):\n"
A = "class Solution:\n    def isAnagram(self, s, t):\n"


class FizzwickErrandTests(H.ErrandGradingTests):
    SLUG = "hashbury-fizzwick"
    INPUTS = {
        "hashbury-fizzwick-1941": scoops_inputs,
        "hashbury-fizzwick-387": labels_inputs,
        "hashbury-fizzwick-383": cutout_inputs,
        "boss-fizzwick-242": recipe_inputs,
    }
    WRONG = {
        "hashbury-fizzwick-1941": {
            "length_divides_evenly": (E + "        return len(s) % len(set(s)) == 0\n", WRONG_ANSWER),
            "counts_missing_letters_too": (E + "        counts = [s.count(c) for c in 'abcdefghijklmnopqrstuvwxyz']\n        return min(counts) == max(counts)\n", WRONG_ANSWER),
        },
        "hashbury-fizzwick-387": {
            "recounts_every_position": (U + "        for i in range(len(s)):\n            if s.count(s[i]) == 1:\n                return i\n        return -1\n", TOO_SLOW),
            "one_based_position": (U + "        counts = {}\n        for c in s:\n            counts[c] = counts.get(c, 0) + 1\n        for i, c in enumerate(s):\n            if counts[c] == 1:\n                return i + 1\n        return -1\n", WRONG_ANSWER),
            "letter_not_position": (U + "        counts = {}\n        for c in s:\n            counts[c] = counts.get(c, 0) + 1\n        for c in s:\n            if counts[c] == 1:\n                return c\n        return -1\n", WRONG_ANSWER),
        },
        "hashbury-fizzwick-383": {
            "letters_not_amounts": (C + "        return set(ransomNote) <= set(magazine)\n", WRONG_ANSWER),
            "substring": (C + "        return ransomNote in magazine\n", WRONG_ANSWER),
        },
        "boss-fizzwick-242": {
            "same_letter_set": (A + "        return set(s) == set(t)\n", WRONG_ANSWER),
            "same_length": (A + "        return len(s) == len(t)\n", WRONG_ANSWER),
            # The card's speed line (Eric, 2026-10-12): recounting each letter over the whole word times out on the
            # 50,000-letter hidden case.
            "recounts_every_letter": (A + "        if len(s) != len(t):\n            return False\n        for i in range(len(s)):\n            if s.count(s[i]) != t.count(s[i]):\n                return False\n        return True\n", TOO_SLOW),
        },
    }


if __name__ == "__main__":
    unittest.main()
