"""Hidden Submit cases for the Intervals problem set (problems-intervals). GENERATED: do not edit.

Written by scripts/pylearn_import/import_pylearn.py from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at
c8ed347: every pylearn check that is not a public Run case, with pylearn's hand-written expected values (an
independent oracle: they come from the problem's tests, never from the reference solution). Large inputs are
pylearn's own expressions, or a smaller version (noted on the case) where pylearn's is over the runner's size cap.
Re-run the importer to change them; edit scripts/pylearn_import/overrides.py for anything hand-made."""
from __future__ import annotations

CASES = {
    "lc-252-meeting-rooms": [
        # one meeting
        ({'intervals': [[1, 2]]}, True),
        # back to back is fine
        ({'intervals': [[5, 10], [1, 5]]}, True),
        # same start time
        ({'intervals': [[1, 3], [1, 2]]}, False),
        # clash between meetings that are not neighbours in the input
        ({'intervals': [[4, 6], [8, 9], [1, 5]]}, False),
        # largest input
        ({"intervals": [[2 * i, 2 * i + 1] for i in range(9999, -1, -1)]}, True),
    ],
    "lc-56-merge-intervals": [
        # input is not sorted
        ({'intervals': [[8, 10], [2, 6], [1, 3]]}, [[1, 6], [8, 10]]),
        # one interval holds the others
        ({'intervals': [[1, 10], [2, 3], [4, 5]]}, [[1, 10]]),
        # a chain joins into one
        ({'intervals': [[7, 9], [1, 4], [3, 8]]}, [[1, 9]]),
        # later start listed first
        ({'intervals': [[1, 4], [0, 0]]}, [[0, 0], [1, 4]]),
        # largest input, nothing overlaps
        ({"intervals": [[i, i] for i in range(9999, -1, -1)]}, [[i, i] for i in range(10_000)]),
    ],
    "lc-57-insert-interval": [
        # goes before everything
        ({'intervals': [[3, 4]], 'newInterval': [0, 1]}, [[0, 1], [3, 4]]),
        # goes after everything
        ({'intervals': [[3, 4]], 'newInterval': [8, 9]}, [[3, 4], [8, 9]]),
        # fits in a gap
        ({'intervals': [[1, 2], [8, 9]], 'newInterval': [4, 5]}, [[1, 2], [4, 5], [8, 9]]),
        # touching end points are joined
        ({'intervals': [[1, 5]], 'newInterval': [5, 7]}, [[1, 7]]),
        # touching the start of the next interval
        ({'intervals': [[6, 8]], 'newInterval': [3, 6]}, [[3, 8]]),
        # inside an existing interval
        ({'intervals': [[1, 5]], 'newInterval': [2, 3]}, [[1, 5]]),
        # swallows every interval
        ({'intervals': [[1, 2], [4, 5], [8, 9]], 'newInterval': [0, 20]}, [[0, 20]]),
    ],
    "lc-253-meeting-rooms-ii": [
        # back to back shares a room
        ({'intervals': [[5, 10], [1, 5]]}, 1),
        # three at the same time
        ({'intervals': [[1, 5], [1, 5], [1, 5]]}, 3),
        # a long meeting clashes with many that do not clash
        ({'intervals': [[1, 10], [2, 3], [4, 5], [6, 7]]}, 2),
        # reuse the room that frees up first
        ({'intervals': [[0, 5], [1, 10], [6, 7]]}, 2),
        # same start, different ends
        ({'intervals': [[9, 10], [4, 9], [4, 17]]}, 2),
        # largest input, all at once
        ({"intervals": [[i, 20_000 - i] for i in range(10_000)]}, 10_000),
    ],
    "lc-435-non-overlapping-intervals": [
        # example: touching is allowed
        ({'intervals': [[1, 2], [2, 3]]}, 0),
        # the earliest start is the one to remove
        ({'intervals': [[0, 10], [1, 2], [3, 4], [5, 6]]}, 1),
        # the shortest is not always worth keeping
        ({'intervals': [[1, 5], [4, 6], [5, 9]]}, 1),
        # negative values
        ({'intervals': [[-5, -1], [-3, 0], [0, 2]]}, 1),
        # several to remove
        ({'intervals': [[1, 100], [11, 22], [1, 11], [2, 12]]}, 2),
        # largest input, a chain that only touches (smaller than pylearn's: pylearn chains 100,000 intervals; 9,000 fit the runner's 150 KB input cap)
        ({"intervals": [[i, i + 1] for i in range(4_499, -4_501, -1)]}, 0),
    ],
    "lc-1851-minimum-interval-to-include-each-query": [
        # answers keep the query order
        ({'intervals': [[5, 7]], 'queries': [7, 1, 5]}, [3, -1, 3]),
        # repeated queries
        ({'intervals': [[1, 2]], 'queries': [2, 2]}, [2, 2]),
        # a short interval that has already ended
        ({'intervals': [[1, 2], [1, 10]], 'queries': [5]}, [10]),
        # latest start is not the smallest
        ({'intervals': [[1, 20], [3, 6], [4, 30]], 'queries': [5]}, [4]),
        # 5000 intervals and 5000 queries
        ({"intervals": [[i, 10_000_000 - i] for i in range(1, 5001)], "queries": list(range(6000, 11000))}, [10_000_000 - 9999] * 5000),
    ],
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in CASES:
        raise ValueError(f"unknown problems-intervals challenge {challenge_id}")
    return [(dict(case), expected) for case, expected in CASES[challenge_id]]
