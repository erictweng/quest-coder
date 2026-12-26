"""Hidden Submit cases for the Binary Search problem set (problems-binary-search). GENERATED: do not edit.

Written by scripts/pylearn_import/import_pylearn.py from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at
c8ed347: every pylearn check that is not a public Run case, with pylearn's hand-written expected values (an
independent oracle: they come from the problem's tests, never from the reference solution). Large inputs are
pylearn's own expressions, or a smaller version (noted on the case) where pylearn's is over the runner's size cap.
Re-run the importer to change them; edit scripts/pylearn_import/overrides.py for anything hand-made."""
from __future__ import annotations

CASES = {
    "lc-74-search-a-2d-matrix": [
        # one cell, not found
        ({'matrix': [[5]], 'target': -5}, False),
        # one row
        ({'matrix': [[1, 4, 7, 9]], 'target': 9}, True),
        # one column
        ({'matrix': [[1], [4], [7]], 'target': 4}, True),
        # below the smallest and above the largest (1 of 2)
        ({'matrix': [[1, 2], [3, 4]], 'target': 0}, False),
        # below the smallest and above the largest (2 of 2)
        ({'matrix': [[1, 2], [3, 4]], 'target': 5}, False),
        # values at the limits
        ({'matrix': [[-10000, 0], [1, 10000]], 'target': 10000}, True),
    ],
    "lc-875-koko-eating-bananas": [
        # unsorted piles
        ({'piles': [30, 11, 23, 4, 20], 'h': 6}, 23),
        # one pile, rounding up
        ({'piles': [10], 'h': 3}, 4),
        # more hours than bananas gives speed 1
        ({'piles': [2, 3], 'h': 1000000000}, 1),
        # one banana
        ({'piles': [1], 'h': 1}, 1),
        # leftover time in an hour cannot move to another pile
        ({'piles': [1, 1, 1, 2], 'h': 4}, 2),
        # huge piles and few hours (smaller than pylearn's: pylearn uses 10,000 piles; the reference's 30 passes over them took 0.6 s of the 2 s case limit in the runner (which counts every read))
        ({"piles": [1_000_000_000] * 4_000, "h": 4_000}, 1_000_000_000),
    ],
    "lc-4-median-of-two-sorted-arrays": [
        # first list empty
        ({'nums1': [], 'nums2': [1]}, 1.0),
        # second list empty, even count
        ({'nums1': [2, 3], 'nums2': []}, 2.5),
        # all of one list comes before the other
        ({'nums1': [7, 8, 9], 'nums2': [1, 2, 6]}, 6.5),
        # very different lengths
        ({'nums1': [100], 'nums2': [1, 2, 3, 4, 5, 6, 7, 8, 9]}, 5.5),
        # duplicates across both lists
        ({'nums1': [2, 2, 2], 'nums2': [2, 2]}, 2.0),
        # values at the limits
        ({'nums1': [-1000000], 'nums2': [1000000]}, 0.0),
    ],
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in CASES:
        raise ValueError(f"unknown problems-binary-search challenge {challenge_id}")
    return [(dict(case), expected) for case, expected in CASES[challenge_id]]
