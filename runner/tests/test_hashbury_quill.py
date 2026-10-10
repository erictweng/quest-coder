"""Hashbury errand 4, Postmaster Quill (hashbury-quill): the reference passes Run and Submit on the real runner,
plausible wrong answers fail (any-order answers grade with their comparators), and every case stays within the scene
cards' inputs. Harness: runner/tests/hashbury_grading.py."""
from __future__ import annotations

import unittest

from runner.tests import hashbury_grading as H

LOWER = set("abcdefghijklmnopqrstuvwxyz")
WRONG_ANSWER = {"wrong_answer"}


def labels_inputs(case):
    assert set(case) == {"words"}
    words = case["words"]
    assert type(words) is list and 1 <= len(words) <= 100
    assert all(type(w) is str and 1 <= len(w) <= 10 and set(w) <= LOWER for w in words)


def teams_inputs(case):
    assert set(case) == {"groupSizes"}
    sizes = case["groupSizes"]
    assert type(sizes) is list and 1 <= len(sizes) <= 500
    assert all(type(s) is int and 1 <= s <= len(sizes) for s in sizes)
    assert all(sizes.count(s) % s == 0 for s in set(sizes)), "a valid grouping exists"


def mail_inputs(case):
    assert set(case) == {"strs"}
    strs = case["strs"]
    assert type(strs) is list and 1 <= len(strs) <= 10_000
    assert all(type(w) is str and 0 <= len(w) <= 100 and set(w) <= LOWER for w in strs)


R = "class Solution:\n    def removeAnagrams(self, words):\n"
P = "class Solution:\n    def groupThePeople(self, groupSizes):\n"
A = "class Solution:\n    def groupAnagrams(self, strs):\n"


class QuillErrandTests(H.ErrandGradingTests):
    SLUG = "hashbury-quill"
    INPUTS = {"hashbury-quill-2273": labels_inputs, "hashbury-quill-1282": teams_inputs, "boss-quill-49": mail_inputs}
    WRONG = {
        "hashbury-quill-2273": {
            "any_earlier_kept_word": (R + "        seen, kept = set(), []\n        for w in words:\n            key = ''.join(sorted(w))\n            if key not in seen:\n                kept.append(w)\n                seen.add(key)\n        return kept\n", WRONG_ANSWER),
            "exact_match_only": (R + "        kept = [words[0]]\n        for w in words[1:]:\n            if w != kept[-1]:\n                kept.append(w)\n        return kept\n", WRONG_ANSWER),
            "sorted_letters_returned": (R + "        kept = [''.join(sorted(words[0]))]\n        for w in words[1:]:\n            if ''.join(sorted(w)) != kept[-1]:\n                kept.append(''.join(sorted(w)))\n        return kept\n", WRONG_ANSWER),
        },
        "hashbury-quill-1282": {
            "one_group_per_size": (P + "        groups = {}\n        for person, size in enumerate(groupSizes):\n            groups.setdefault(size, []).append(person)\n        return list(groups.values())\n", WRONG_ANSWER),
            "one_based_people": (P + "        buckets, out = {}, []\n        for person, size in enumerate(groupSizes):\n            buckets.setdefault(size, []).append(person + 1)\n            if len(buckets[size]) == size:\n                out.append(buckets.pop(size))\n        return out\n", WRONG_ANSWER),
            "tuples": (P + "        buckets, out = {}, []\n        for person, size in enumerate(groupSizes):\n            buckets.setdefault(size, []).append(person)\n            if len(buckets[size]) == size:\n                out.append(tuple(buckets.pop(size)))\n        return out\n", WRONG_ANSWER),
        },
        "boss-quill-49": {
            "letter_set_key": (A + "        sacks = {}\n        for w in strs:\n            sacks.setdefault(''.join(sorted(set(w))), []).append(w)\n        return list(sacks.values())\n", WRONG_ANSWER),
            "drops_repeated_words": (A + "        sacks = {}\n        for w in strs:\n            group = sacks.setdefault(''.join(sorted(w)), [])\n            if w not in group:\n                group.append(w)\n        return list(sacks.values())\n", WRONG_ANSWER),
            "seal_labels_not_words": (A + "        sacks = {}\n        for w in strs:\n            sacks.setdefault(''.join(sorted(w)), []).append(w)\n        return [[key] for key in sacks]\n", WRONG_ANSWER),
            "dict_values_not_list": (A + "        sacks = {}\n        for w in strs:\n            sacks.setdefault(''.join(sorted(w)), []).append(w)\n        return sacks.values()\n", WRONG_ANSWER),
        },
    }


if __name__ == "__main__":
    unittest.main()
