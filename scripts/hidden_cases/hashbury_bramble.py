"""Hidden Submit cases for Hashbury errand 1, Bramble's ticket gate (hashbury-bramble).

Edges first, then random cases, all within each scene card's `inputs`. Expected values come from the plain-loop
oracles below (ORACLES), never from the pack's reference solution. See scripts/hidden_cases/README.md.
"""
from __future__ import annotations

LOWER = "abcdefghijklmnopqrstuvwxyz"
LETTERS = LOWER + LOWER.upper()


def count_jewels(case: dict) -> int:
    total = 0
    for stone in case["stones"]:
        for kind in case["jewels"]:
            if stone == kind:
                total += 1
                break
    return total


def is_pangram(case: dict) -> bool:
    for letter in LOWER:
        found = False
        for ch in case["sentence"]:
            if ch == letter:
                found = True
                break
        if not found:
            return False
    return True


def first_repeat(case: dict) -> str:
    s = case["s"]
    for i in range(len(s)):
        for j in range(i):
            if s[j] == s[i]:
                return s[i]
    raise ValueError("card promises a repeat")


def has_duplicate(case: dict) -> bool:
    ordered = sorted(case["nums"])
    return any(ordered[i] == ordered[i + 1] for i in range(len(ordered) - 1))


ORACLES = {
    "hashbury-bramble-771": count_jewels,
    "hashbury-bramble-1832": is_pangram,
    "hashbury-bramble-2351": first_repeat,
    "boss-bramble-217": has_duplicate,
}


def _jewels(rng) -> list[dict]:
    cases = [
        {"jewels": "a", "stones": "A"},                       # capitals are a different kind
        {"jewels": "z", "stones": "z"},                       # one stone, one match
        {"jewels": "Q", "stones": "qqqqQ"},
        {"jewels": LETTERS[:50], "stones": "Z" * 50},         # 50 kinds, none of them Z
        {"jewels": "xyz", "stones": "xxxxxxxxxxyyyyyyyyyyzzzzzzzzzz" + "a" * 20},  # repeats count separately
        {"jewels": "bB", "stones": "aAcC"},                   # zero matches
    ]
    for _ in range(4):
        kinds = "".join(rng.sample(LETTERS, rng.randint(1, 50)))
        stones = "".join(rng.choice(LETTERS) for _ in range(rng.randint(1, 50)))
        cases.append({"jewels": kinds, "stones": stones})
    return cases


def _pangrams(rng) -> list[dict]:
    cases = [
        {"sentence": "a"},
        {"sentence": LOWER},                                  # exactly the 26 letters
        {"sentence": LOWER[::-1]},
        {"sentence": (LOWER[:-1] * 40)[:1000]},               # 1,000 letters, z never appears
        {"sentence": "a" * 999 + "b"},                        # long but only two letters
        {"sentence": LOWER[1:] * 3},                          # 75 letters, a missing
    ]
    for _ in range(4):
        missing = rng.choice([None, rng.choice(LOWER)])
        pool = [c for c in LOWER if c != missing]
        body = pool[:] + [rng.choice(pool) for _ in range(rng.randint(0, 974))]
        rng.shuffle(body)
        cases.append({"sentence": "".join(body)})
    return cases


def _repeats(rng) -> list[dict]:
    cases = [
        {"s": "zz"},
        {"s": "abcdefghijklmnopqrstuvwxyza"},                 # the only repeat is the first letter, at the very end
        {"s": "abcba"},                                       # b repeats before a does
        {"s": "aabb"},
        {"s": ("qwertyuiopasdfghjklzxcvbnm" * 4)[:100]},     # 100 letters
    ]
    for _ in range(5):
        n = rng.randint(2, 26)
        head = rng.sample(LOWER, n - 1)
        s = head + [rng.choice(head)] if n > 1 else []
        tail = [rng.choice(LOWER) for _ in range(rng.randint(0, 100 - len(s)))]
        cases.append({"s": "".join(s + tail)})
    return cases


def _duplicates(rng) -> list[dict]:
    big = list(range(9999, -1, -1))                           # 10,000 different tickets: comparing pairs is too slow
    cases = [
        {"nums": [5]},
        {"nums": [-1000000000, 1000000000]},
        {"nums": [1000000000, -1000000000, 1000000000]},
        {"nums": [0, 0]},
        {"nums": [3, 1, 2, 5, 4, 1]},                         # the repeat is far from its twin
        {"nums": big},
        {"nums": list(range(2000)) + [1999]},                 # the only repeat comes last
    ]
    for _ in range(3):
        nums = rng.sample(range(-1000000000, 1000000001), rng.randint(2, 60))
        if rng.random() < 0.5:
            nums.append(rng.choice(nums))
            rng.shuffle(nums)
        cases.append({"nums": nums})
    return cases


GENERATORS = {
    "hashbury-bramble-771": _jewels,
    "hashbury-bramble-1832": _pangrams,
    "hashbury-bramble-2351": _repeats,
    "boss-bramble-217": _duplicates,
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in GENERATORS:
        raise ValueError(f"no hidden cases for {challenge_id}")
    oracle = ORACLES[challenge_id]
    return [(case, oracle(case)) for case in GENERATORS[challenge_id](rng)]
