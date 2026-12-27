"""Hidden Submit cases for the Math & Geometry problem set (problems-math-geometry). GENERATED: do not edit.

Written by scripts/pylearn_import/import_pylearn.py from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at
c8ed347: every pylearn check that is not a public Run case, with pylearn's hand-written expected values (an
independent oracle: they come from the problem's tests, never from the reference solution). Large inputs are
pylearn's own expressions, or a smaller version (noted on the case) where pylearn's is over the runner's size cap.
Re-run the importer to change them; edit scripts/pylearn_import/overrides.py for anything hand-made."""
from __future__ import annotations

CASES = {
    "lc-66-plus-one": [
        # a single nine grows
        ({'digits': [9]}, [1, 0]),
        # all nines grow
        ({'digits': [9, 9, 9]}, [1, 0, 0, 0]),
        # carry stops in the middle
        ({'digits': [1, 2, 9, 9]}, [1, 3, 0, 0]),
        # 100 digits stay exact
        ({'digits': [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]}, [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2]),
    ],
    "lc-202-happy-number": [
        # a single digit that is happy
        ({'n': 7}, True),
        # a single digit that is not
        ({'n': 2}, False),
        # power of ten
        ({'n': 1000000000}, True),
        # largest input
        ({'n': 2147483647}, False),
    ],
    "lc-43-multiply-strings": [
        # single digits with carry
        ({'num1': '9', 'num2': '9'}, '81'),
        # zeros inside the result
        ({'num1': '101', 'num2': '101'}, '10201'),
        # different lengths
        ({'num1': '999999999', 'num2': '1000'}, '999999999000'),
        # far beyond 64 bits
        ({'num1': '123456789012345678901234567890', 'num2': '987654321098765432109876543210'}, '121932631137021795226185032733622923332237463801111263526900'),
        # 200 digits each
        ({'num1': '99999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999', 'num2': '99999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999'}, '9999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999800000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001'),
    ],
    "lc-54-spiral-matrix": [
        # a single cell
        ({'matrix': [[-100]]}, [-100]),
        # a single row
        ({'matrix': [[1, 2, 3]]}, [1, 2, 3]),
        # a single column
        ({'matrix': [[1], [2], [3]]}, [1, 2, 3]),
        # repeated values
        ({'matrix': [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]}, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
        # one inner row left over
        ({'matrix': [[1, 2, 3, 4, 5], [6, 7, 8, 9, 10], [11, 12, 13, 14, 15]]}, [1, 2, 3, 4, 5, 10, 15, 14, 13, 12, 11, 6, 7, 8, 9]),
        # one inner column left over
        ({'matrix': [[1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12]]}, [1, 2, 3, 6, 9, 12, 11, 10, 7, 4, 5, 8]),
    ],
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in CASES:
        raise ValueError(f"unknown problems-math-geometry challenge {challenge_id}")
    return [(dict(case), expected) for case, expected in CASES[challenge_id]]
