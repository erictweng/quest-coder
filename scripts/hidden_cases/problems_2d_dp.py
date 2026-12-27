"""Hidden Submit cases for the 2-D DP problem set (problems-2d-dp). GENERATED: do not edit.

Written by scripts/pylearn_import/import_pylearn.py from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at
c8ed347: every pylearn check that is not a public Run case, with pylearn's hand-written expected values (an
independent oracle: they come from the problem's tests, never from the reference solution). Large inputs are
pylearn's own expressions, or a smaller version (noted on the case) where pylearn's is over the runner's size cap.
Re-run the importer to change them; edit scripts/pylearn_import/overrides.py for anything hand-made."""
from __future__ import annotations

CASES = {
    "lc-62-unique-paths": [
        # a single cell
        ({'m': 1, 'n': 1}, 1),
        # one long row
        ({'m': 1, 'n': 100}, 1),
        # one long column
        ({'m': 100, 'n': 1}, 1),
        # square grid
        ({'m': 10, 'n': 10}, 48620),
        # over a billion paths
        ({'m': 17, 'n': 18}, 1166803110),
    ],
    "lc-72-edit-distance": [
        # from empty
        ({'word1': '', 'word2': 'abc'}, 3),
        # to empty
        ({'word1': 'abc', 'word2': ''}, 3),
        # same word
        ({'word1': 'kernel', 'word2': 'kernel'}, 0),
        # replace is one step, not two
        ({'word1': 'abc', 'word2': 'xyz'}, 3),
        # classic pair
        ({'word1': 'kitten', 'word2': 'sitting'}, 3),
        # two 40 letter words
        ({'word1': 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'word2': 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'}, 40),
    ],
    "lc-97-interleaving-string": [
        # one side empty
        ({'s1': '', 's2': 'dog', 's3': 'dog'}, True),
        # s3 too long
        ({'s1': 'a', 's2': 'b', 's3': 'abb'}, False),
        # s3 too short
        ({'s1': 'ab', 's2': 'c', 's3': 'ab'}, False),
        # both could supply the next letter
        ({'s1': 'aab', 's2': 'aac', 's3': 'aacaab'}, True),
        # right letters, impossible order
        ({'s1': 'ab', 's2': 'cd', 's3': 'dcab'}, False),
        # long strings of the same letter
        ({'s1': 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 's2': 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaabc', 's3': 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaacb'}, False),
    ],
    "lc-309-best-time-to-buy-and-sell-stock-with-cooldown": [
        # two rising days
        ({'prices': [1, 5]}, 4),
        # cooldown blocks buying right after a sale
        ({'prices': [1, 4, 2, 4]}, 3),
        # holding longer beats selling early
        ({'prices': [1, 3, 2, 6]}, 5),
        # flat prices
        ({'prices': [3, 3, 3, 3]}, 0),
        # skip a small gain to take a big one
        ({'prices': [1, 2, 0, 9]}, 9),
        # largest input
        ({"prices": [0, 1000, 0] * 1666 + [0, 1000]}, 1_667_000),
    ],
    "lc-494-target-sum": [
        # a zero counts twice
        ({'nums': [0], 'target': 0}, 2),
        # several zeros
        ({'nums': [0, 0, 0, 1], 'target': 1}, 8),
        # target larger than the total
        ({'nums': [1, 2], 'target': 100}, 0),
        # wrong parity
        ({'nums': [1, 2], 'target': 2}, 0),
        # 20 numbers, 21 different targets (1 of 21)
        ({'nums': [50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50], 'target': -1000}, 1),
        # 20 numbers, 21 different targets (6 of 21)
        ({'nums': [50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50], 'target': -500}, 15504),
        # 20 numbers, 21 different targets (11 of 21)
        ({'nums': [50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50], 'target': 0}, 184756),
        # 20 numbers, 21 different targets (16 of 21)
        ({'nums': [50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50], 'target': 500}, 15504),
        # 20 numbers, 21 different targets (21 of 21)
        ({'nums': [50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50], 'target': 1000}, 1),
    ],
    "lc-518-coin-change-ii": [
        # one coin equal to the amount
        ({'amount': 10, 'coins': [10]}, 1),
        # coin larger than the amount
        ({'amount': 3, 'coins': [5]}, 0),
        # order must not be counted twice
        ({'amount': 5, 'coins': [2, 1]}, 3),
        # unsorted coins
        ({'amount': 5, 'coins': [5, 1, 2]}, 4),
        # large amount with many combinations
        ({'amount': 1000, 'coins': [1, 2, 5, 10, 20, 50, 100, 200]}, 321335886),
    ],
    "lc-1143-longest-common-subsequence": [
        # example: identical strings
        ({'text1': 'abc', 'text2': 'abc'}, 3),
        # repeated letters are used once each
        ({'text1': 'aaaa', 'text2': 'aa'}, 2),
        # order matters
        ({'text1': 'abc', 'text2': 'cba'}, 1),
        # taking the first match is wrong
        ({'text1': 'xabc', 'text2': 'abcx'}, 3),
        # shorter string first
        ({'text1': 'abcba', 'text2': 'abcbcba'}, 5),
        # two strings of 200 letters
        ({'text1': 'abababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab', 'text2': 'babababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababa'}, 199),
    ],
    "lc-10-regular-expression-matching": [
        # dot star matches anything
        ({'s': 'xyz', 'p': '.*'}, True),
        # star must give a character back
        ({'s': 'aaa', 'p': 'a*a'}, True),
        # dot star then a letter
        ({'s': 'abcd', 'p': '.*c'}, False),
        # pattern tail of empty stars
        ({'s': 'a', 'p': 'ab*c*'}, True),
        # a star in the middle of a long word
        ({'s': 'mississippi', 'p': 'mis*is*p*.'}, False),
        # the same word with one more letter allowed
        ({'s': 'mississippi', 'p': 'mis*is*ip*.'}, True),
        # stars that match nothing at the start
        ({'s': 'aab', 'p': 'c*a*b'}, True),
        # many stars with no match
        ({'s': 'aaaaaaaaaaaaaaaaaaaa', 'p': 'a*a*a*a*a*a*a*a*a*b'}, False),
    ],
    "lc-115-distinct-subsequences": [
        # t longer than s
        ({'s': 'ab', 't': 'abc'}, 0),
        # order matters
        ({'s': 'ba', 't': 'ab'}, 0),
        # repeated letters on both sides
        ({'s': 'aabb', 't': 'ab'}, 4),
        # upper and lower case differ
        ({'s': 'Aa', 't': 'a'}, 1),
        # a very large count
        ({'s': 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 't': 'aaaaaaaaaaaaaaa'}, 155117520),
    ],
    "lc-312-burst-balloons": [
        # only zero
        ({'nums': [0]}, 0),
        # zeros between values
        ({'nums': [5, 0, 5]}, 30),
        # popping the smallest first is not always best
        ({'nums': [3, 1, 5, 8]}, 167),
        # 50 balloons
        ({'nums': [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100]}, 48010100),
    ],
    "lc-329-longest-increasing-path-in-a-matrix": [
        # one row, decreasing
        ({'matrix': [[9, 7, 4, 1]]}, 4),
        # one column with a break
        ({'matrix': [[1], [2], [3], [0]]}, 3),
        # no diagonal moves
        ({'matrix': [[1, 0], [0, 2]]}, 2),
        # no wrapping between rows
        ({'matrix': [[0, 0, 1], [2, 0, 0]]}, 2),
        # extreme values
        ({'matrix': [[0, 2147483647]]}, 2),
        # 60 by 60 grid, far too many paths to walk one by one
        ({"matrix": [[r + c for c in range(60)] for r in range(60)]}, 119),
    ],
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in CASES:
        raise ValueError(f"unknown problems-2d-dp challenge {challenge_id}")
    return [(dict(case), expected) for case, expected in CASES[challenge_id]]
