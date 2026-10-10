"""Hidden Submit cases for Hashbury errand 5, Big Marta's Hungry Hog (hashbury-marta).

Edges first, then random cases, all within each scene card's `inputs`. Expected values come from the plain-count
oracles below (ORACLES), never from the pack's reference solution. For the Tavern Menu Board (any order) the expected
value is one valid witness, and every case is built so the winning group is unambiguous, as the card promises.
See scripts/hidden_cases/README.md.
"""
from __future__ import annotations

BIG = 1_000_000_000


def _counts(values: list[int]) -> dict[int, int]:
    counts: dict[int, int] = {}
    for value in values:
        counts[value] = counts.get(value, 0) + 1
    return counts


def majority(case: dict) -> int:
    nums = case["nums"]
    for value, count in _counts(nums).items():
        if 2 * count > len(nums):
            return value
    raise ValueError("card promises a majority")


def photo_mismatches(case: dict) -> int:
    heights = case["heights"]
    ordered = list(heights)
    for i in range(len(ordered)):                              # insertion sort: independent of sorted()
        j = i
        while j > 0 and ordered[j - 1] > ordered[j]:
            ordered[j - 1], ordered[j] = ordered[j], ordered[j - 1]
            j -= 1
    return sum(1 for a, b in zip(heights, ordered) if a != b)


def unique_counts(case: dict) -> bool:
    tallies = list(_counts(case["arr"]).values())
    return all(tallies[i] != tallies[j] for i in range(len(tallies)) for j in range(i + 1, len(tallies)))


def top_k(case: dict) -> list[int]:
    counts = _counts(case["nums"])
    k = case["k"]
    ranked = sorted(counts, key=lambda value: -counts[value])
    chosen = ranked[:k]
    if k < len(ranked):
        assert counts[ranked[k - 1]] > counts[ranked[k]], "the card promises an unambiguous winning group"
    return chosen


ORACLES = {
    "hashbury-marta-169": majority,
    "hashbury-marta-1051": photo_mismatches,
    "hashbury-marta-1207": unique_counts,
    "boss-marta-347": top_k,
}


def _votes(rng) -> list[dict]:
    cases = [
        {"nums": [-BIG]},
        {"nums": [BIG, BIG]},
        {"nums": [1, 2, 1]},
        {"nums": [2, 2, 1, 1, 2]},                            # the majority is not the first label
        {"nums": [0, 5, 0, 5, 0, 5, 0]},
        {"nums": [-7, 0] * 4999 + [-7, -7]},                  # 10,000 votes, -7 has 5,001 (kept under the runner's 1 MB result cap)
        {"nums": [BIG, -BIG, BIG]},
    ]
    for _ in range(3):
        n = rng.randint(1, 60)
        winner = rng.randint(-BIG, BIG)
        need = n // 2 + 1
        nums = [winner] * need + [rng.randint(-BIG, BIG) for _ in range(n - need)]
        rng.shuffle(nums)
        cases.append({"nums": nums})
    return cases


def _photos(rng) -> list[dict]:
    cases = [
        {"heights": [1]},
        {"heights": [1, 1, 1]},                               # equal heights may stand together
        {"heights": [3, 2, 1]},
        {"heights": [1, 3, 2]},
        {"heights": list(range(100, 0, -1))},                 # 100 marks, longest first
        {"heights": list(range(1, 101))},                     # already ordered
        {"heights": [2, 1, 2, 1, 2]},
    ]
    for _ in range(3):
        cases.append({"heights": [rng.randint(1, 100) for _ in range(rng.randint(1, 100))]})
    return cases


def _spikes(rng) -> list[dict]:
    cases = [
        {"arr": [1000]},
        {"arr": [1, 2]},                                      # two dishes with one order each
        {"arr": [-1000, -1000, 1000]},
        {"arr": [1, 2, 2, 1, 1, 3]},                          # counts 3, 2, 1: all different
        {"arr": [5, 5, 6, 6, 7]},                             # 5 and 6 tie
        {"arr": [i for i in range(1, 45) for _ in range(i)][:1000]},   # 990 slips, counts 1..44
        {"arr": [-1, 1] * 500},                               # 1,000 slips, a tie
    ]
    for _ in range(3):
        cases.append({"arr": [rng.randint(-4, 4) for _ in range(rng.randint(1, 40))]})
    return cases


def _menu(rng) -> list[dict]:
    cases = [
        {"nums": [-10000], "k": 1},
        {"nums": [3, 3, 2], "k": 2},                          # k = every label
        {"nums": [1, 1, 2, 2, 2, 10000], "k": 1},             # a bigger label is not a more popular one
        {"nums": [5, 6, 6, 7, 7, 7, 8, 8, 8, 8], "k": 3},
        {"nums": [4, 1, 4, 2, 4, 2], "k": 2},
        {"nums": [5, -5, 5, 9999] * 2500, "k": 1},            # 10,000 slips
        {"nums": [i % 100 - 50 for i in range(10000)], "k": 100},    # 10,000 slips, 100 labels tied, all chosen (kept under the runner's 1 MB result cap)
    ]
    for _ in range(3):
        m = rng.randint(1, 12)
        labels = rng.sample(range(-10000, 10001), m)
        counts = sorted(rng.sample(range(1, 40), m), reverse=True)   # different counts: any k is unambiguous
        k = rng.randint(1, m)
        nums = [label for label, count in zip(labels, counts) for _ in range(count)]
        rng.shuffle(nums)
        cases.append({"nums": nums, "k": k})
    return cases


GENERATORS = {
    "hashbury-marta-169": _votes,
    "hashbury-marta-1051": _photos,
    "hashbury-marta-1207": _spikes,
    "boss-marta-347": _menu,
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in GENERATORS:
        raise ValueError(f"no hidden cases for {challenge_id}")
    oracle = ORACLES[challenge_id]
    return [(case, oracle(case)) for case in GENERATORS[challenge_id](rng)]
