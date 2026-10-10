"""Hidden Submit cases for Hashbury errand 3, Old Pennywhistle's exact-change shop (hashbury-pennywhistle).

Edges first, then random cases, all within each scene card's `inputs`. Expected values come from the oracles below
(ORACLES: plain pair loops, and a sorted two-pointer walk for Exact Change), never from the pack's reference
solution. See scripts/hidden_cases/README.md.
"""
from __future__ import annotations

BIG = 1_000_000_000


def matching_pairs(case: dict) -> int:
    nums = case["nums"]
    return sum(1 for i in range(len(nums)) for j in range(i + 1, len(nums)) if nums[i] == nums[j])


def gap_pairs(case: dict) -> int:
    nums, k = case["nums"], case["k"]
    return sum(1 for i in range(len(nums)) for j in range(i + 1, len(nums)) if abs(nums[i] - nums[j]) == k)


def nearby_repeat(case: dict) -> bool:
    nums, k = case["nums"], case["k"]
    # positions of each value in order; a close pair, if any, is between neighbours in that list
    order = sorted(range(len(nums)), key=lambda i: (nums[i], i))
    return any(nums[a] == nums[b] and b - a <= k for a, b in zip(order, order[1:]))


def exact_change(case: dict) -> list[int]:
    nums, target = case["nums"], case["target"]
    order = sorted(range(len(nums)), key=lambda i: nums[i])
    lo, hi = 0, len(order) - 1
    while lo < hi:
        total = nums[order[lo]] + nums[order[hi]]
        if total == target:
            return sorted([order[lo], order[hi]])
        if total < target:
            lo += 1
        else:
            hi -= 1
    raise ValueError("card promises a pair")


def _pair_count(nums: list[int], target: int) -> int:
    seen: dict[int, int] = {}
    count = 0
    for x in nums:
        count += seen.get(target - x, 0)
        seen[x] = seen.get(x, 0) + 1
    return count


ORACLES = {
    "hashbury-pennywhistle-1512": matching_pairs,
    "hashbury-pennywhistle-2006": gap_pairs,
    "hashbury-pennywhistle-219": nearby_repeat,
    "boss-pennywhistle-1": exact_change,
}


def _tags(rng) -> list[dict]:
    cases = [
        {"nums": [1]},
        {"nums": [1, 1]},                                     # one pair, two matching items
        {"nums": [100, 100, 100, 100]},                       # 6 pairs
        {"nums": list(range(1, 101))},                        # 100 different prices
        {"nums": [7] * 100},                                  # 4,950 pairs
        {"nums": [3, 1, 3, 1, 3]},
    ]
    for _ in range(4):
        cases.append({"nums": [rng.randint(1, 6) for _ in range(rng.randint(2, 100))]})
    return cases


def _gaps(rng) -> list[dict]:
    cases = [
        {"nums": [2, 1], "k": 1},                             # the smaller number comes second
        {"nums": [1, 1], "k": 1},
        {"nums": [1, 100], "k": 99},                          # the largest gap
        {"nums": [5, 5, 6, 6], "k": 1},                       # 4 pairs from repeated items
        {"nums": [1, 2, 3] * 66 + [1, 2], "k": 2},            # 200 items
        {"nums": [50] * 200, "k": 1},
    ]
    for _ in range(4):
        cases.append({"nums": [rng.randint(1, 12) for _ in range(rng.randint(2, 200))], "k": rng.randint(1, 5)})
    return cases


def _nearby(rng) -> list[dict]:
    period = [i % 5000 for i in range(10000)]                # every repeat is exactly 5,000 steps apart
    cases = [
        {"nums": [7], "k": 0},
        {"nums": [1, 1], "k": 0},                             # k = 0: the same position cannot pair with itself
        {"nums": [1, 1], "k": 1},                             # a gap equal to k is allowed
        {"nums": [1, 2, 1], "k": 1},
        {"nums": [1, 0, 1, 1], "k": 1},                       # the close pair is not the earliest repeat
        {"nums": [-BIG, BIG, -BIG], "k": 100000},
        {"nums": period, "k": 4999},                          # repeats too far apart; checking every window is slow
        {"nums": period, "k": 5000},
    ]
    for _ in range(3):
        n = rng.randint(2, 40)
        cases.append({"nums": [rng.randint(-3, 3) for _ in range(n)], "k": rng.randint(0, 6)})
    return cases


def _exact(rng) -> list[dict]:
    evens = list(range(0, 2 * 9998, 2))                     # 9,998 even prices: no two of them sum to an odd target
    big = {"nums": evens + [999_999_999, -999_999_998], "target": 1}   # the only pair is the last two items
    cases = [
        {"nums": [1, 2], "target": 3},
        {"nums": [5, 5], "target": 10},                       # equal values at different positions
        {"nums": [0, 4, 3, 0], "target": 0},                  # zero is free
        {"nums": [-BIG, BIG], "target": 0},
        {"nums": [BIG, 1, -BIG + 1], "target": 1},            # sums beyond the range in between
        {"nums": [3, 2, 4], "target": 6},                     # the same item can't be used twice
        big,
    ]
    for _ in range(3):
        while True:
            n = rng.randint(2, 50)
            nums = rng.sample(range(-1000, 1001), n)
            i, j = rng.sample(range(n), 2)
            target = nums[i] + nums[j]
            if _pair_count(nums, target) == 1:
                break
        cases.append({"nums": nums, "target": target})
    for case in cases:
        assert _pair_count(case["nums"], case["target"]) == 1, case
    return cases


GENERATORS = {
    "hashbury-pennywhistle-1512": _tags,
    "hashbury-pennywhistle-2006": _gaps,
    "hashbury-pennywhistle-219": _nearby,
    "boss-pennywhistle-1": _exact,
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in GENERATORS:
        raise ValueError(f"no hidden cases for {challenge_id}")
    oracle = ORACLES[challenge_id]
    return [(case, oracle(case)) for case in GENERATORS[challenge_id](rng)]
