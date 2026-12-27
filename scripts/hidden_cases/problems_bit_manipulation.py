"""Hidden Submit cases for the Bit Manipulation problem set (problems-bit-manipulation). GENERATED: do not edit.

Written by scripts/pylearn_import/import_pylearn.py from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at
c8ed347: every pylearn check that is not a public Run case, with pylearn's hand-written expected values (an
independent oracle: they come from the problem's tests, never from the reference solution). Large inputs are
pylearn's own expressions, or a smaller version (noted on the case) where pylearn's is over the runner's size cap.
Re-run the importer to change them; edit scripts/pylearn_import/overrides.py for anything hand-made."""
from __future__ import annotations

CASES = {
    "lc-136-single-number": [
        # the answer is zero
        ({'nums': [5, 0, 5]}, 0),
        # negative answer
        ({'nums': [2, -7, 2]}, -7),
        # a value and its negative
        ({'nums': [-3, 3, -3]}, 3),
        # 29 999 values (smaller than pylearn's: pylearn pairs 14,999 values; 7,999 pairs (15,999 values) fit the runner's 150 KB input cap)
        ({"nums": list(range(-4_000, 3_999)) * 2 + [30_000]}, 30_000),
    ],
    "lc-190-reverse-bits": [
        # example: nearly all ones
        ({'n': 4294967293}, 3221225471),
        # all 32 bits set
        ({'n': 4294967295}, 4294967295),
        # highest bit moves to the bottom
        ({'n': 2147483648}, 1),
        # leading zeros are part of the number
        ({'n': 2}, 1073741824),
    ],
    "lc-191-number-of-1-bits": [
        # example: almost all ones
        ({'n': 2147483645}, 30),
        # largest input
        ({'n': 2147483647}, 31),
        # highest power of two
        ({'n': 1073741824}, 1),
        # an even number
        ({'n': 6}, 2),
    ],
    "lc-268-missing-number": [
        # example: unsorted
        ({'nums': [9, 6, 4, 2, 3, 5, 7, 0, 1]}, 8),
        # one element, one is missing
        ({'nums': [0]}, 1),
        # zero is missing from a longer list
        ({'nums': [3, 1, 2]}, 0),
        # largest input
        ({"nums": [i for i in range(10_000, -1, -1) if i != 1234]}, 1234),
    ],
    "lc-338-counting-bits": [
        # n is 1
        ({'n': 1}, [0, 1]),
        # ends on a power of two
        ({'n': 8}, [0, 1, 1, 2, 1, 2, 2, 3, 1]),
        # ends just before a power of two
        ({'n': 7}, [0, 1, 1, 2, 1, 2, 2, 3]),
        # largest input (smaller than pylearn's: pylearn uses n = 100,000; the answer is n + 1 numbers, and 30,000 keeps the reply under the runner's 1 MB output cap)
        ({"n": 30_000}, [bin(i).count("1") for i in range(30_001)]),
    ],
    "lc-7-reverse-integer": [
        # negative single digit
        ({'x': -7}, -7),
        # overflow above the range
        ({'x': 1534236469}, 0),
        # overflow below the range
        ({'x': -1563847412}, 0),
        # largest input
        ({'x': 2147483647}, 0),
        # smallest input
        ({'x': -2147483648}, 0),
        # just inside the range
        ({'x': 1463847412}, 2147483641),
        # just inside the negative range
        ({'x': -1463847412}, -2147483641),
    ],
    "lc-371-sum-of-two-integers": [
        # opposites cancel
        ({'a': -1, 'b': 1}, 0),
        # both negative
        ({'a': -2, 'b': -3}, -5),
        # negative result
        ({'a': 5, 'b': -8}, -3),
        # positive result from a negative
        ({'a': -7, 'b': 1000}, 993),
        # smallest values
        ({'a': -1000, 'b': -1000}, -2000),
        # largest values
        ({'a': 1000, 'b': 1000}, 2000),
    ],
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in CASES:
        raise ValueError(f"unknown problems-bit-manipulation challenge {challenge_id}")
    return [(dict(case), expected) for case, expected in CASES[challenge_id]]
