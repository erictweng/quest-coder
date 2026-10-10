"""Hidden Submit cases for Hashbury errand 4, Postmaster Quill's storm mail (hashbury-quill).

Edges first, then random cases, all within each scene card's `inputs`. Expected values come from the oracles below
(ORACLES: letter tallies compared pairwise, a greedy fill per size), never from the pack's reference solution. For
the any-order answers the expected value is one valid witness; the runner grades with the challenge's comparator.
See scripts/hidden_cases/README.md.
"""
from __future__ import annotations

import itertools

LOWER = "abcdefghijklmnopqrstuvwxyz"


def _tally(word: str) -> list[int]:
    return [sum(1 for ch in word if ch == letter) for letter in LOWER]


def remove_anagrams(case: dict) -> list[str]:
    kept: list[str] = []
    for word in case["words"]:
        if kept and _tally(kept[-1]) == _tally(word):
            continue
        kept.append(word)
    return kept


def group_people(case: dict) -> list[list[int]]:
    sizes = case["groupSizes"]
    groups: list[list[int]] = []
    for size in sorted(set(sizes)):
        people = [p for p, want in enumerate(sizes) if want == size]
        for start in range(0, len(people), size):
            groups.append(people[start:start + size])
    return groups


def group_anagrams(case: dict) -> list[list[str]]:
    groups: list[tuple[list[int], list[str]]] = []
    by_key: dict[tuple[int, ...], list[str]] = {}
    for word in case["strs"]:
        key = tuple(_tally(word))
        if key not in by_key:
            by_key[key] = []
            groups.append((list(key), by_key[key]))
        by_key[key].append(word)
    return [words for _, words in groups]


ORACLES = {
    "hashbury-quill-2273": remove_anagrams,
    "hashbury-quill-1282": group_people,
    "boss-quill-49": group_anagrams,
}


def _shuffled_word(rng, word: str) -> str:
    letters = list(word)
    rng.shuffle(letters)
    return "".join(letters)


def _labels(rng) -> list[dict]:
    cases = [
        {"words": ["a"]},
        {"words": ["ab", "ba", "ab", "ba"]},                  # every word matches the last kept one
        {"words": ["abc", "abd", "abc"]},                     # a match separated by a different kept word stays
        {"words": ["aab", "abb"]},                            # same letters, different amounts
        {"words": ["z" * 10] * 100},                          # 100 words, all the same
        {"words": [LOWER[i % 26] * (1 + i % 10) for i in range(100)]},
    ]
    for _ in range(4):
        words = []
        for _ in range(rng.randint(1, 30)):
            if words and rng.random() < 0.5:
                words.append(_shuffled_word(rng, words[-1]))
            else:
                words.append("".join(rng.choice("abc") for _ in range(rng.randint(1, 4))))
        cases.append({"words": words})
    return cases


def _teams(rng) -> list[dict]:
    cases = [
        {"groupSizes": [1]},
        {"groupSizes": [1, 1, 1]},                            # everyone alone
        {"groupSizes": [2, 2, 2, 2]},                         # one size, two separate groups
        {"groupSizes": [3, 3, 3]},
        {"groupSizes": [500] * 500},                          # one group of everyone
        {"groupSizes": [1] * 250 + [2] * 250},                # 500 people
        {"groupSizes": [2, 3, 3, 2, 3, 1]},
    ]
    for _ in range(4):
        sizes: list[int] = []
        while True:
            size = rng.randint(1, 6)
            if len(sizes) + size > 60:
                break
            sizes += [size] * size
        rng.shuffle(sizes)
        cases.append({"groupSizes": sizes or [1]})
    return cases


def _mail(rng) -> list[dict]:
    pile = ["".join(c)[::-1] for c in itertools.combinations_with_replacement(LOWER, 3)][:3000]   # 3,000 different families
    cases = [
        {"strs": [""]},                                       # a blank word is a group of its own
        {"strs": ["", ""]},                                   # blank words match each other
        {"strs": ["a"]},
        {"strs": ["aab", "aba", "abb"]},                      # repeated letters count
        {"strs": ["x", "x", "x"]},                            # identical copies stay
        {"strs": ["a" * 100, "a" * 99 + "b", "b" + "a" * 99]},
        {"strs": pile},
        {"strs": [w for w in ["eat", "tea", "tan", "ate", "nat", "bat"] for _ in range(1000)]},   # 6,000 words, 3 sacks
    ]
    for _ in range(3):
        base = ["".join(rng.choice("abcd") for _ in range(rng.randint(0, 5))) for _ in range(rng.randint(1, 8))]
        words = [_shuffled_word(rng, rng.choice(base)) for _ in range(rng.randint(1, 30))]
        cases.append({"strs": words})
    return cases


GENERATORS = {
    "hashbury-quill-2273": _labels,
    "hashbury-quill-1282": _teams,
    "boss-quill-49": _mail,
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in GENERATORS:
        raise ValueError(f"no hidden cases for {challenge_id}")
    oracle = ORACLES[challenge_id]
    return [(case, oracle(case)) for case in GENERATORS[challenge_id](rng)]
