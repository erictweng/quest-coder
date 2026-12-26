"""Hidden Submit cases for the Two Pointers problem set (problems-two-pointers): LeetCode 11, Container With Most Water.

Ported from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at c8ed347, 21_two_pointers/problems/container_with_most_water.py:
every check there that is not already a public Run case, with pylearn's hand-written expected values. The large input
is built here, not stored, so the pack stays small. Departure from pylearn: its large input is 100,000 lines; here it is
20,000 (all 10,000 high, answer 10,000 * 19,999). The runner's result echoes a case's arguments, and a failed Submit
replays that case with its arguments and trace events, all under the runner's 1 MB output cap: 100,000 lines made a
passing result about 700 KB and 30,000 made a failing one 910 KB. An O(n^2) answer still runs out of time at 20,000. ORACLE is a plain O(n^2) loop,
used to cross-check the small cases (runner/tests/test_problems_two_pointers.py), never the reference solution.
"""
from __future__ import annotations

LARGE = 20_000


def brute_force(height: list[int]) -> int:
    best = 0
    for i in range(len(height)):
        for j in range(i + 1, len(height)):
            best = max(best, min(height[i], height[j]) * (j - i))
    return best


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id != "lc-11-container-with-most-water":
        raise ValueError(f"unknown problems-two-pointers challenge {challenge_id}")
    cases = [
        ([1, 8, 6, 2, 5, 4, 8, 3, 7], 49),        # LeetCode's first example
        ([1, 1], 1),                              # two short lines
        ([0, 5], 0),                              # one line has height zero
        ([0, 0, 0], 0),                           # all zeros
        ([6, 1, 9, 9, 6], 24),                    # the two tallest are not the best pair
        ([1, 2, 3, 4, 5], 6),                     # heights only rising
        ([5, 4, 3, 2, 1], 6),                     # heights only falling
        ([10_000] * LARGE, 10_000 * (LARGE - 1)),  # large input: brute force runs out of time
    ]
    return [({"height": height}, expected) for height, expected in cases]


ORACLE = brute_force
