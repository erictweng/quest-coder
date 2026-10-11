"""Hidden Submit cases for Hashbury errand 9, Old Ned's Ferry (hashbury-ned).

Edges first, then random cases, all within each scene card's `inputs`. Expected values come from the plain-loop
oracles below (ORACLES), never from the pack's reference solution. See scripts/hidden_cases/README.md.
"""
from __future__ import annotations

BIG = 1_000_000_000


def longest_lit(case: dict) -> int:
    best = run = 0
    for lamp in case["nums"]:
        run = run + 1 if lamp == 1 else 0
        best = max(best, run)
    return best


def missing_peg(case: dict) -> int:
    present = [False] * (len(case["nums"]) + 1)
    for peg in case["nums"]:
        present[peg] = True
    return present.index(False)


def longest_path(case: dict) -> int:
    ordered = sorted(set(case["nums"]))
    best = run = 0
    for i, stone in enumerate(ordered):
        run = run + 1 if i and stone == ordered[i - 1] + 1 else 1
        best = max(best, run)
    return best


ORACLES = {
    "hashbury-ned-485": longest_lit,
    "hashbury-ned-268": missing_peg,
    "boss-ned-128": longest_path,
}


def _lamps(rng) -> list[dict]:
    cases = [
        {"nums": [1]},
        {"nums": [0, 0, 0]},                                  # no lit lamps: zero
        {"nums": [0, 1, 1]},                                  # the longest block ends the list
        {"nums": [1, 0, 1, 0, 1]},
        {"nums": [0] + [1] * 19999},                          # 20,000 lamps, the block runs to the end (kept under the runner's 1 MB result cap)
        {"nums": [1] * 500 + [0] + [1] * 499},
    ]
    for _ in range(3):
        cases.append({"nums": [rng.choice([0, 1, 1]) for _ in range(rng.randint(1, 60))]})
    return cases


def _pegs(rng) -> list[dict]:
    def without(n: int, gone: int, order: str = "up") -> dict:
        pegs = [p for p in range(n + 1) if p != gone]
        return {"nums": pegs[::-1] if order == "down" else pegs}
    cases = [
        {"nums": [0]},                                        # the missing peg is the last one, n
        {"nums": [1]},                                        # zero can be missing
        without(2, 1),
        without(1000, 1000, "down"),                          # 1,000 pegs, the top one missing
        without(300, 0),
        without(300, 177, "down"),
    ]
    for _ in range(4):
        n = rng.randint(1, 60)
        pegs = list(range(n + 1))
        pegs.remove(rng.choice(pegs))
        rng.shuffle(pegs)
        cases.append({"nums": pegs})
    return cases


def _stones(rng) -> list[dict]:
    # One 10,000-stone path (0..9,999), listed by reversed digits so the region file stays small. A failed Submit
    # replays its biggest failing case traced; a bigger path pushes that replay past the runner's 1 MB result cap
    # (502), and below that size walking again from every stone is not reliably over the time limit, so this boss
    # does not enforce O(n) until the runner bounds replay size (see REQUESTS.md).
    path = sorted(range(10000), key=lambda x: str(x).zfill(5)[::-1])
    echoes = list(range(300)) + [0] * 3000                    # 3,300 stones: 3,000 copies of the first stone of a 300 path
    cases = [
        {"nums": []},                                         # an empty bank
        {"nums": [BIG]},
        {"nums": [5, 5, 5]},                                  # copies count once
        {"nums": [1, 2, 2, 3]},
        {"nums": [-BIG, BIG]},
        {"nums": [-2, -1, 0, 1, 3]},                          # paths may start below zero
        {"nums": [10, 30, 20]},
        {"nums": path},
        {"nums": echoes},
    ]
    for _ in range(3):
        cases.append({"nums": [rng.randint(-15, 15) for _ in range(rng.randint(0, 40))]})
    return cases


GENERATORS = {
    "hashbury-ned-485": _lamps,
    "hashbury-ned-268": _pegs,
    "boss-ned-128": _stones,
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in GENERATORS:
        raise ValueError(f"no hidden cases for {challenge_id}")
    oracle = ORACLES[challenge_id]
    return [(case, oracle(case)) for case in GENERATORS[challenge_id](rng)]
