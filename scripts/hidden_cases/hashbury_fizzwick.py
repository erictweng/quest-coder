"""Hidden Submit cases for Hashbury errand 2, Madame Fizzwick's cauldron (hashbury-fizzwick).

Edges first, then random cases, all within each scene card's `inputs`. Expected values come from the plain-loop
oracles below (ORACLES), never from the pack's reference solution. See scripts/hidden_cases/README.md.
"""
from __future__ import annotations

LOWER = "abcdefghijklmnopqrstuvwxyz"


def _amounts(text: str) -> list[int]:
    """How many of each letter a..z (26 slots, zeros included)."""
    return [sum(1 for ch in text if ch == letter) for letter in LOWER]


def equal_scoops(case: dict) -> bool:
    present = [n for n in _amounts(case["s"]) if n > 0]
    return all(n == present[0] for n in present)


def first_without_twin(case: dict) -> int:
    s = case["s"]
    amounts = _amounts(s)
    for i, ch in enumerate(s):
        if amounts[LOWER.index(ch)] == 1:
            return i
    return -1


def enough_pieces(case: dict) -> bool:
    need, have = _amounts(case["ransomNote"]), _amounts(case["magazine"])
    return all(need[i] <= have[i] for i in range(26))


def same_recipe(case: dict) -> bool:
    return _amounts(case["s"]) == _amounts(case["t"])


ORACLES = {
    "hashbury-fizzwick-1941": equal_scoops,
    "hashbury-fizzwick-387": first_without_twin,
    "hashbury-fizzwick-383": enough_pieces,
    "boss-fizzwick-242": same_recipe,
}


def _word(rng, n: int, letters: str = LOWER) -> str:
    return "".join(rng.choice(letters) for _ in range(n))


def _scoops(rng) -> list[dict]:
    cases = [
        {"s": "z"},                                           # one kind of letter is equal by itself
        {"s": "aaab"},
        {"s": "abcabcabcab"},                                 # c is one short
        {"s": LOWER},                                         # 26 kinds, one each
        {"s": "aaaabbbbccc"},
        {"s": ("ab" * 500)},                                  # 1,000 letters, 500 each
        {"s": "a" * 999 + "b"},
        {"s": "aaaaaaaaaaaaaaaaaaaaaaaaab" * 38 + "b"},       # 989 letters: 950 a scoops against 39 b scoops
    ]
    for _ in range(3):
        kinds = rng.sample(LOWER, rng.randint(1, 10))
        each = rng.randint(1, 1000 // len(kinds))
        letters = [k for k in kinds for _ in range(each)]
        if rng.random() < 0.5 and len(kinds) > 1:
            letters.pop()                                    # one scoop short
        rng.shuffle(letters)
        cases.append({"s": "".join(letters)})
    return cases


def _labels(rng) -> list[dict]:
    long_tail = "abcdefghijklmnopqrstuvwxy" * 3999 + "z"     # 99,976 letters: the only single label is the last one
    cases = [
        {"s": "q"},                                           # position 0 is a valid answer
        {"s": "aa"},
        {"s": "abab"},
        {"s": "aabbc"},                                       # the last position
        {"s": "abcab"},
        {"s": "zabcdefz"},                                    # a later twin rules z out
        {"s": long_tail},                                     # recounting the string for every position is too slow
        {"s": "ab" * 500},                                    # every label has twins
    ]
    for _ in range(3):
        cases.append({"s": _word(rng, rng.randint(1, 60), "abcdefgh")})
    return cases


def _cutouts(rng) -> list[dict]:
    cases = [
        {"ransomNote": "a", "magazine": "a"},
        {"ransomNote": "b", "magazine": "a"},
        {"ransomNote": "aa", "magazine": "ab"},              # the right letter, one piece too few
        {"ransomNote": "abc", "magazine": "cba"},
        {"ransomNote": "z" * 100000, "magazine": "z" * 99999 + "y"},   # 100,000 needed, one short
        {"ransomNote": "ab" * 500, "magazine": "ba" * 500},
        {"ransomNote": "q", "magazine": "a" * 999 + "q"},     # the only piece is the last one
    ]
    for _ in range(3):
        note = _word(rng, rng.randint(1, 30), "abcde")
        mag = list(note) + list(_word(rng, rng.randint(0, 30), "abcde"))
        if rng.random() < 0.5:
            mag.remove(rng.choice(note))
        rng.shuffle(mag)
        cases.append({"ransomNote": note, "magazine": "".join(mag) or "z"})
    return cases


def _recipes(rng) -> list[dict]:
    cases = [
        {"s": "a", "t": "a"},
        {"s": "a", "t": "b"},
        {"s": "ab", "t": "a"},                                # different lengths
        {"s": "aab", "t": "abb"},                             # same letters, different amounts
        {"s": "listen", "t": "silent"},
        {"s": "ab" * 25000, "t": "ba" * 25000},               # 50,000 portions each
        {"s": "a" * 499 + "b", "t": "a" * 500},
    ]
    for _ in range(3):
        s = _word(rng, rng.randint(1, 40), "abcd")
        t = list(s)
        rng.shuffle(t)
        if rng.random() < 0.5:
            t[rng.randrange(len(t))] = rng.choice("abcd")
        cases.append({"s": s, "t": "".join(t)})
    return cases


GENERATORS = {
    "hashbury-fizzwick-1941": _scoops,
    "hashbury-fizzwick-387": _labels,
    "hashbury-fizzwick-383": _cutouts,
    "boss-fizzwick-242": _recipes,
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in GENERATORS:
        raise ValueError(f"no hidden cases for {challenge_id}")
    oracle = ORACLES[challenge_id]
    return [(case, oracle(case)) for case in GENERATORS[challenge_id](rng)]
