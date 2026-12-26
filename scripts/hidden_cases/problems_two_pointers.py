"""Hidden Submit cases for the Two Pointers problem set (problems-two-pointers). GENERATED: do not edit.

Written by scripts/pylearn_import/import_pylearn.py from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at
c8ed347: every pylearn check that is not a public Run case, with pylearn's hand-written expected values (an
independent oracle: they come from the problem's tests, never from the reference solution). Large inputs are
pylearn's own expressions, or a smaller version (noted on the case) where pylearn's is over the runner's size cap.
Re-run the importer to change them; edit scripts/pylearn_import/overrides.py for anything hand-made."""
from __future__ import annotations

CASES = {
    "lc-125-valid-palindrome": [
        # example: sentence with punctuation
        ({'s': 'A man, a plan, a canal: Panama'}, True),
        # example: not a palindrome
        ({'s': 'race a car'}, False),
        # only punctuation
        ({'s': '.,!?'}, True),
        # one character
        ({'s': 'x'}, True),
        # digits are kept: a digit and a letter differ
        ({'s': '0P'}, False),
        # digits that differ
        ({'s': '1a2'}, False),
        # underscore is not a letter or digit
        ({'s': 'ab_a'}, True),
        # the mismatch is in the middle
        ({'s': 'abcdba'}, False),
        # largest input, a palindrome with punctuation (smaller than pylearn's: pylearn uses about 200,000 characters; this keeps pylearn's mirrored pattern at 80,000)
        ({"s": "ab, " * 9_999 + "a" + " ,ba" * 9_999}, True),
    ],
    "lc-11-container-with-most-water": [
        # example: mixed heights
        ({'height': [1, 8, 6, 2, 5, 4, 8, 3, 7]}, 49),
        # example: two short lines
        ({'height': [1, 1]}, 1),
        # one line has height zero
        ({'height': [0, 5]}, 0),
        # all zeros
        ({'height': [0, 0, 0]}, 0),
        # the two tallest are not the best pair
        ({'height': [6, 1, 9, 9, 6]}, 24),
        # heights only rising
        ({'height': [1, 2, 3, 4, 5]}, 6),
        # heights only falling
        ({'height': [5, 4, 3, 2, 1]}, 6),
        # largest input (smaller than pylearn's: pylearn uses 100,000 lines; 20,000 keeps a failed Submit's replay under the runner's 1 MB output cap)
        ({"height": [10_000] * 20_000}, 10_000 * 19_999),
    ],
    "lc-15-three-sum": [
        # example: two triplets
        ({'nums': [-1, 0, 1, 2, -1, -4]}, [[-1, -1, 2], [-1, 0, 1]]),
        # example: no triplet
        ({'nums': [0, 1, 1]}, []),
        # example: all zeros
        ({'nums': [0, 0, 0]}, [[0, 0, 0]]),
        # one element cannot be used twice
        ({'nums': [-4, 2, 5]}, []),
        # repeated values give no repeated triplet
        ({'nums': [-2, 0, 0, 2, 2, -2]}, [[-2, 0, 2]]),
        # two equal values inside one triplet
        ({'nums': [-4, -2, 2, 2, 0]}, [[-4, 2, 2], [-2, 0, 2]]),
        # several pairs for the same first value
        ({'nums': [3, -5, 0, 4, 1, 5, 2]}, [[-5, 0, 5], [-5, 1, 4], [-5, 2, 3]]),
        # only positive numbers
        ({'nums': [1, 2, 3, 4]}, []),
        # a large input
        ({"nums": list(range(-40, 0)) + list(range(90_000, 91_500)) + [-100_000, 50_000, 50_000]}, [[-100_000, 50_000, 50_000]]),
    ],
    "lc-167-two-sum-ii-input-array-is-sorted": [
        # the same value twice
        ({'numbers': [1, 3, 3, 9], 'target': 6}, [2, 3]),
        # half the target cannot be used twice
        ({'numbers': [1, 3, 5], 'target': 6}, [1, 3]),
        # negative target
        ({'numbers': [-8, -5, 0, 4], 'target': -13}, [1, 2]),
        # values at both limits
        ({'numbers': [-1000, 7, 1000], 'target': 0}, [1, 3]),
        # largest input, answer at the very end (smaller than pylearn's: pylearn uses 30,000 numbers; 20,000 keeps a failed Submit's replay under the runner's 1 MB output cap)
        ({"numbers": [-1000] * 19_998 + [1, 2], "target": 3}, [19_999, 20_000]),
    ],
    "lc-42-trapping-rain-water": [
        # one bar
        ({'height': [7]}, 0),
        # two bars
        ({'height': [5, 5]}, 0),
        # only rising, so nothing is held
        ({'height': [1, 2, 3, 4]}, 0),
        # only falling, so nothing is held
        ({'height': [4, 3, 2, 1]}, 0),
        # tallest bar in the middle
        ({'height': [2, 0, 5, 0, 1]}, 3),
        # flat floor at zero
        ({'height': [0, 0, 0]}, 0),
        # equal peaks around a plateau
        ({'height': [3, 2, 2, 2, 3]}, 3),
        # largest input, one huge basin
        ({"height": [100_000] + [0] * 19_998 + [100_000]}, 1_999_800_000),
    ],
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in CASES:
        raise ValueError(f"unknown problems-two-pointers challenge {challenge_id}")
    return [(dict(case), expected) for case, expected in CASES[challenge_id]]
