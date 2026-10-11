"""Hidden Submit cases for Hashbury errand 7, Chef Pepperpot's Gilded Ladle (hashbury-pepperpot).

Edges first, then random cases, all within each scene card's `inputs`. Expected values come from the plain-loop
oracles below (ORACLES), never from the pack's reference solution. See scripts/hidden_cases/README.md.
"""
from __future__ import annotations

INT32 = (-2**31, 2**31 - 1)


def sign_of_product(case: dict) -> int:
    product = 1
    for x in case["nums"]:
        product *= x
    return (product > 0) - (product < 0)


def running_totals(case: dict) -> list[int]:
    nums = case["nums"]
    return [sum(nums[:i + 1]) for i in range(len(nums))]


def balance_point(case: dict) -> int:
    nums = case["nums"]
    before = [0]
    for x in nums:                                           # before[i] = sum of nums[:i]
        before.append(before[-1] + x)
    for i in range(len(nums)):
        if before[i] == before[-1] - before[i + 1]:
            return i
    return -1


def without_one(case: dict) -> list[int]:
    # The oracle may divide (the player may not): with no zero, each answer is the whole product over that jar.
    nums = case["nums"]
    zeros = [i for i, x in enumerate(nums) if x == 0]
    rest = 1
    for x in nums:
        if x != 0:
            rest *= x
    if len(zeros) > 1:
        return [0] * len(nums)
    if len(zeros) == 1:
        return [rest if i == zeros[0] else 0 for i in range(len(nums))]
    return [rest // x for x in nums]


def fits_int32(nums: list[int]) -> bool:
    prefix = suffix = 1
    values = []
    for x in nums:
        prefix *= x
        values.append(prefix)
    for x in reversed(nums):
        suffix *= x
        values.append(suffix)
    return all(INT32[0] <= v <= INT32[1] for v in values)


ORACLES = {
    "hashbury-pepperpot-1822": sign_of_product,
    "hashbury-pepperpot-1480": running_totals,
    "hashbury-pepperpot-724": balance_point,
    "boss-pepperpot-238": without_one,
}


def _signs(rng) -> list[dict]:
    cases = [
        {"nums": [0]},
        {"nums": [-100]},
        {"nums": [100]},
        {"nums": [-1] * 1000},                                # 1,000 flips cancel
        {"nums": [-1] * 999 + [5]},
        {"nums": [100] * 999 + [0]},                          # a zero at the very end
        {"nums": [-100, -100, -100]},
    ]
    for _ in range(3):
        cases.append({"nums": [rng.randint(-100, 100) for _ in range(rng.randint(1, 40))]})
    return cases


def _tallies(rng) -> list[dict]:
    cases = [
        {"nums": [-1000000]},
        {"nums": [0]},
        {"nums": [1000000] * 1000},                           # 1,000 numbers, totals up to a billion
        {"nums": [-1000000, 1000000] * 500},
        {"nums": [1, -2, 3, -4, 5]},
    ]
    for _ in range(4):
        cases.append({"nums": [rng.randint(-1000000, 1000000) for _ in range(rng.randint(1, 50))]})
    return cases


def _shelves(rng) -> list[dict]:
    cases = [
        {"nums": [7]},                                        # one number: both sides empty, position 0
        {"nums": [0, 0, 0]},                                  # several balance points: the earliest
        {"nums": [1, -1, 5]},                                 # the last position
        {"nums": [-1, -1, -1, 0, 1, 1]},
        {"nums": [2, 1, -1]},
        {"nums": [1000] * 4999 + [5] + [1000] * 4999},        # 9,999 numbers, the middle one balances
        {"nums": [-1000] * 10000},                            # no balance point
    ]
    for _ in range(3):
        cases.append({"nums": [rng.randint(-3, 3) for _ in range(rng.randint(1, 30))]})
    return cases


def _spices(rng) -> list[dict]:
    cases = [
        {"nums": [0, 0]},                                     # two zeros: every answer is 0
        {"nums": [-30, 30]},
        {"nums": [0, 4, 0]},
        {"nums": [-1, 1, 0, -3, 3]},                          # one zero: only its own answer is non-zero
        {"nums": [2] * 30},                                   # products up to 2^30
        {"nums": [-2] * 31},                                  # the prefix reaches -2^31, still 32-bit
        {"nums": [1] * 11998 + [2, -3]},                      # 12,000 jars (under the runner's 1 MB result cap): a fresh multiplication per jar is too slow
        {"nums": [-1, 1] * 500},
    ]
    for _ in range(3):
        while True:
            nums = [rng.choice([-3, -2, -1, 0, 1, 1, 1, 2, 3]) for _ in range(rng.randint(2, 40))]
            if fits_int32(nums) and all(INT32[0] <= v <= INT32[1] for v in without_one({"nums": nums})):
                break
        cases.append({"nums": nums})
    return cases


GENERATORS = {
    "hashbury-pepperpot-1822": _signs,
    "hashbury-pepperpot-1480": _tallies,
    "hashbury-pepperpot-724": _shelves,
    "boss-pepperpot-238": _spices,
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in GENERATORS:
        raise ValueError(f"no hidden cases for {challenge_id}")
    oracle = ORACLES[challenge_id]
    return [(case, oracle(case)) for case in GENERATORS[challenge_id](rng)]
