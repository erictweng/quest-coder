"""Hashbury errand 6, Sir Coo (hashbury-coo): the reference passes Run and Submit on the real runner (the Codec boss is
a round trip: decode runs in a fresh worker with only the strip), plausible wrong answers fail, and every case stays
within the scene cards' inputs. Harness: runner/tests/hashbury_grading.py."""
from __future__ import annotations

import re
import unittest

from runner.tests import hashbury_grading as H

WRONG_ANSWER = {"wrong_answer"}


def strip_inputs(case):
    assert set(case) == {"command"}
    command = case["command"]
    assert type(command) is str and 1 <= len(command) <= 100 and re.fullmatch(r"(G|\(\)|\(al\))+", command)


def marks_inputs(case):
    assert set(case) == {"s"}
    s = case["s"]
    assert type(s) is str and 1 <= len(s) <= 1000 and re.fullmatch(r"([1-9]|1[0-9]#|2[0-6]#)+", s)


def pigeon_inputs(case):
    assert set(case) == {"strs"}
    strs = case["strs"]
    assert type(strs) is list and 0 <= len(strs) <= 200 and all(type(m) is str and len(m) <= 200 for m in strs)


I = "class Solution:\n    def interpret(self, command):\n"
F = "class Solution:\n    def freqAlphabets(self, s):\n"
LENGTH_PREFIX = "class Codec:\n    def encode(self, strs):\n        return ''.join(str(len(m)) + '#' + m for m in strs)\n\n"


class CooErrandTests(H.ErrandGradingTests):
    SLUG = "hashbury-coo"
    INPUTS = {"hashbury-coo-1678": strip_inputs, "hashbury-coo-1309": marks_inputs, "boss-coo-271": pigeon_inputs}
    WRONG = {
        "hashbury-coo-1678": {
            "drops_parentheses_only": (I + "        return command.replace('(', '').replace(')', '')\n", WRONG_ANSWER),
            "zero_for_o": (I + "        return command.replace('()', '0').replace('(al)', 'al')\n", WRONG_ANSWER),
            "token_list": (I + "        return [command]\n", WRONG_ANSWER),
        },
        "hashbury-coo-1309": {
            "ignores_hash_marks": (F + "        return ''.join('abcdefghijklmnopqrstuvwxyz'[int(c) - 1] for c in s if c != '#')\n", WRONG_ANSWER),
            "off_by_one_letter": (F + "        letters = 'abcdefghijklmnopqrstuvwxyz'\n        out, i = [], 0\n        while i < len(s):\n            if i + 2 < len(s) and s[i + 2] == '#':\n                out.append(letters[int(s[i:i + 2]) % 26])\n                i += 3\n            else:\n                out.append(letters[int(s[i]) % 26])\n                i += 1\n        return ''.join(out)\n", WRONG_ANSWER),
        },
        "boss-coo-271": {
            "comma_join": ("class Codec:\n    def encode(self, strs):\n        return ','.join(strs)\n\n    def decode(self, s):\n        return s.split(',')\n", WRONG_ANSWER),
            "hash_join": ("class Codec:\n    def encode(self, strs):\n        return '#'.join(strs)\n\n    def decode(self, s):\n        return s.split('#') if s else []\n", WRONG_ANSWER),
            "remembers_the_list": ("class Codec:\n    box = []\n\n    def encode(self, strs):\n        Codec.box = list(strs)\n        return 'x'\n\n    def decode(self, s):\n        return Codec.box\n", WRONG_ANSWER),
            "header_without_marker": ("class Codec:\n    def encode(self, strs):\n        return ''.join(str(len(m)) + m for m in strs)\n\n    def decode(self, s):\n        out, i = [], 0\n        while i < len(s):\n            n = int(s[i])\n            out.append(s[i + 1:i + 1 + n])\n            i += 1 + n\n        return out\n", WRONG_ANSWER | {"runtime_error"}),
            "encode_returns_list": ("class Codec:\n    def encode(self, strs):\n        return list(strs)\n\n    def decode(self, s):\n        return s\n", WRONG_ANSWER),
            "decode_returns_tuple": (LENGTH_PREFIX + "    def decode(self, s):\n        out, i = [], 0\n        while i < len(s):\n            j = s.index('#', i)\n            n = int(s[i:j])\n            out.append(s[j + 1:j + 1 + n])\n            i = j + 1 + n\n        return tuple(out)\n", WRONG_ANSWER),
        },
    }


if __name__ == "__main__":
    unittest.main()
