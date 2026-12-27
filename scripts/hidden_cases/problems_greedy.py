"""Hidden Submit cases for the Greedy problem set (problems-greedy). GENERATED: do not edit.

Written by scripts/pylearn_import/import_pylearn.py from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at
c8ed347: every pylearn check that is not a public Run case, with pylearn's hand-written expected values (an
independent oracle: they come from the problem's tests, never from the reference solution). Large inputs are
pylearn's own expressions, or a smaller version (noted on the case) where pylearn's is over the runner's size cap.
Re-run the importer to change them; edit scripts/pylearn_import/overrides.py for anything hand-made."""
from __future__ import annotations

CASES = {
    "lc-45-jump-game-ii": [
        # one jump covers everything
        ({'nums': [9, 1, 1, 1]}, 1),
        # always jumping the full distance is wrong
        ({'nums': [3, 1, 9, 1, 1, 1]}, 2),
        # jumping to the largest value is wrong
        ({'nums': [3, 3, 1, 2, 1, 1]}, 2),
        # zeros to jump over
        ({'nums': [2, 0, 2, 0, 0]}, 2),
        # 10 000 positions
        ({"nums": [1000] * 9999 + [0]}, 10),
    ],
    "lc-53-maximum-subarray": [
        # all negative: the run cannot be empty
        ({'nums': [-3, -1, -2]}, -1),
        # the smallest value alone
        ({'nums': [-10000]}, -10000),
        # worth crossing a negative
        ({'nums': [8, -19, 5, -4, 20]}, 21),
        # best run at the start
        ({'nums': [4, 5, -20, 3]}, 9),
        # largest input (smaller than pylearn's: pylearn repeats the pair 49,999 times; 9,999 fit the runner's 150 KB input cap)
        ({"nums": [2, -1] * 9_999 + [1, 1]}, 10_001),
    ],
    "lc-55-jump-game": [
        # cannot move at all
        ({'nums': [0, 1]}, False),
        # jumps over zeros
        ({'nums': [2, 0, 0]}, True),
        # the longest jump is not the best one
        ({'nums': [3, 0, 8, 0, 0, 0, 0, 0, 0]}, True),
        # a zero just before the end
        ({'nums': [1, 1, 0, 1]}, False),
        # jump longer than the list
        ({'nums': [100000, 0, 0]}, True),
        # largest input, end is out of reach
        ({"nums": list(range(9998, -1, -1)) + [0]}, False),
    ],
    "lc-134-gas-station": [
        # one station that fails
        ({'gas': [3], 'cost': [4]}, -1),
        # start at the last station
        ({'gas': [0, 0, 6], 'cost': [2, 2, 1]}, 2),
        # biggest single surplus is not the start
        ({'gas': [5, 0, 4, 0], 'cost': [1, 5, 1, 2]}, 2),
        # 100 000 stations (smaller than pylearn's: pylearn uses 100,000 stations; 15,000 fit the runner's 150 KB input cap)
        ({"gas": [1] * 14_999 + [2], "cost": [1] * 14_998 + [2, 1]}, 14_999),
    ],
    "lc-678-valid-parenthesis-string": [
        # one open bracket
        ({'s': '('}, False),
        # a star before cannot close a later open
        ({'s': '*('}, False),
        # closing first, counts alone look fine
        ({'s': '())(*'}, False),
        # a star must open
        ({'s': '*)'}, True),
        # many stars with no solution
        ({'s': '**************************************************('}, False),
    ],
    "lc-763-partition-labels": [
        # same letter repeated
        ({'s': 'aaaaa'}, [5]),
        # first letter returns at the end
        ({'s': 'abcda'}, [5]),
        # a later letter stretches the piece
        ({'s': 'abacbcd'}, [6, 1]),
        # longest input
        ({'s': 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaabbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'}, [250, 250]),
    ],
    "lc-846-hand-of-straights": [
        # length does not divide
        ({'hand': [1, 2, 3, 4], 'groupSize': 3}, False),
        # overlapping runs with repeats
        ({'hand': [1, 2, 2, 3, 3, 4], 'groupSize': 3}, True),
        # too many copies of one card
        ({'hand': [1, 1, 2, 2, 2, 3], 'groupSize': 3}, False),
        # equal cards are not consecutive
        ({'hand': [4, 4], 'groupSize': 2}, False),
        # far apart values
        ({'hand': [1000000000, 0, 1, 999999999], 'groupSize': 2}, True),
    ],
    "lc-1899-merge-triplets-to-form-target-triplet": [
        # one triplet that is not the target
        ({'triplets': [[1, 2, 2]], 'target': [2, 2, 2]}, False),
        # a matching value inside a triplet that overshoots does not count
        ({'triplets': [[5, 1, 9], [1, 5, 1]], 'target': [5, 5, 1]}, False),
        # three different sources
        ({'triplets': [[7, 1, 1], [1, 8, 1], [1, 1, 9], [10, 10, 10]], 'target': [7, 8, 9]}, True),
        # one value never appears
        ({'triplets': [[1, 2, 2], [2, 1, 2]], 'target': [2, 2, 3]}, False),
        # 100 000 triplets (smaller than pylearn's: pylearn uses 100,000 triplets; 10,000 fit the runner's 150 KB input cap)
        ({"triplets": [[1000, 1, 1], *[[1, 1, 1]] * 9_998, [1, 1000, 1000]], "target": [1000, 1000, 1000]}, True),
    ],
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in CASES:
        raise ValueError(f"unknown problems-greedy challenge {challenge_id}")
    return [(dict(case), expected) for case, expected in CASES[challenge_id]]
