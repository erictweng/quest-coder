"""Hidden Submit cases for the 1-D DP problem set (problems-1d-dp). GENERATED: do not edit.

Written by scripts/pylearn_import/import_pylearn.py from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at
c8ed347: every pylearn check that is not a public Run case, with pylearn's hand-written expected values (an
independent oracle: they come from the problem's tests, never from the reference solution). Large inputs are
pylearn's own expressions, or a smaller version (noted on the case) where pylearn's is over the runner's size cap.
Re-run the importer to change them; edit scripts/pylearn_import/overrides.py for anything hand-made."""
from __future__ import annotations

CASES = {
    "lc-91-decode-ways": [
        # zero must join the digit before it
        ({'s': '10'}, 1),
        # two zeros in a row
        ({'s': '100'}, 0),
        # 30 is too big to use the zero
        ({'s': '30'}, 0),
        # 27 cannot be one letter
        ({'s': '27'}, 1),
        # zeros in the middle
        ({'s': '11106'}, 2),
        # a 10 in the middle cannot be split
        ({'s': '2101'}, 1),
        # many ones
        ({'s': '111111111111111111111111111111111111111111111'}, 1836311903),
    ],
    "lc-139-word-break": [
        # a letter is missing from the words
        ({'s': 'ab', 'wordDict': ['a']}, False),
        # longest first word is the wrong cut
        ({'s': 'cars', 'wordDict': ['car', 'ca', 'rs']}, True),
        # shortest first word is the wrong cut
        ({'s': 'goalspecial', 'wordDict': ['go', 'goal', 'goals', 'special']}, True),
        # needs a mix of lengths
        ({'s': 'aaaaaaa', 'wordDict': ['aaaa', 'aaa']}, True),
        # many ways to cut, none work
        ({'s': 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab', 'wordDict': ['a', 'aa', 'aaa', 'aaaa', 'aaaaa', 'aaaaaa', 'aaaaaaa', 'aaaaaaaa', 'aaaaaaaaa', 'aaaaaaaaaa']}, False),
    ],
    "lc-152-maximum-product-subarray": [
        # two negatives make a positive
        ({'nums': [-2, 3, -4]}, 24),
        # odd count of negatives
        ({'nums': [2, -5, -2, -4, 3]}, 24),
        # answer comes after a zero
        ({'nums': [0, 2]}, 2),
        # a lone zero
        ({'nums': [0]}, 0),
        # three negative ones
        ({'nums': [-1, -1, -1]}, 1),
        # largest input
        ({"nums": [1] * 19_999 + [2]}, 2),
    ],
    "lc-198-house-robber": [
        # two houses: take the larger
        ({'nums': [4, 9]}, 9),
        # best choice skips two houses in a row
        ({'nums': [2, 1, 1, 2]}, 4),
        # taking the biggest value first is wrong
        ({'nums': [9, 10, 9]}, 18),
        # all zeros
        ({'nums': [0, 0, 0]}, 0),
        # largest input
        ({'nums': [400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400]}, 20000),
    ],
    "lc-213-house-robber-ii": [
        # two houses
        ({'nums': [1, 2]}, 2),
        # best total uses the last house
        ({'nums': [1, 2, 1, 10]}, 12),
        # best total uses the first house
        ({'nums': [10, 1, 2, 1]}, 12),
        # skips two houses in a row
        ({'nums': [1, 3, 1, 3, 100]}, 103),
        # largest input
        ({'nums': [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000]}, 50000),
    ],
    "lc-300-longest-increasing-subsequence": [
        # example: restarts lower
        ({'nums': [0, 1, 0, 3, 2, 3]}, 4),
        # one element
        ({'nums': [5]}, 1),
        # decreasing list
        ({'nums': [5, 4, 3, 2]}, 1),
        # negative values
        ({'nums': [-10, -5, -20, 0]}, 3),
        # starting at the smallest value is wrong
        ({'nums': [4, 5, 6, 1, 2]}, 3),
        # longer mixed list
        ({'nums': [3, 5, 6, 2, 5, 4, 19, 5, 6, 7, 12]}, 6),
        # a hundred increasing values
        ({'nums': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99]}, 100),
    ],
    "lc-322-coin-change": [
        # taking the largest coin first is not optimal
        ({'coins': [1, 3, 4], 'amount': 6}, 2),
        # taking the largest coin first gets stuck
        ({'coins': [5, 3], 'amount': 9}, 3),
        # a coin far larger than the amount
        ({'coins': [2147483647], 'amount': 2}, -1),
        # coins in no particular order
        ({'coins': [2, 5, 10, 1], 'amount': 27}, 4),
        # awkward coin values
        ({'coins': [186, 419, 83, 408], 'amount': 6249}, 20),
        # largest amount
        ({'coins': [1, 2, 5], 'amount': 10000}, 2000),
    ],
    "lc-416-partition-equal-subset-sum": [
        # two equal elements
        ({'nums': [7, 7]}, True),
        # odd total
        ({'nums': [1, 2, 4]}, False),
        # even total but no split
        ({'nums': [2, 2, 2]}, False),
        # largest-first greedy fails here
        ({'nums': [5, 5, 4, 3, 3]}, True),
        # 200 values with no split
        ({'nums': [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 1, 99]}, False),
    ],
    "lc-647-palindromic-substrings": [
        # even length palindromes
        ({'s': 'abba'}, 6),
        # overlapping odd palindromes
        ({'s': 'abab'}, 6),
        # two letters that differ
        ({'s': 'ab'}, 2),
        # long run of one letter
        ({'s': 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}, 20100),
    ],
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in CASES:
        raise ValueError(f"unknown problems-1d-dp challenge {challenge_id}")
    return [(dict(case), expected) for case, expected in CASES[challenge_id]]
