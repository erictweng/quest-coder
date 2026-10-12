"""Hidden Submit cases for Hashbury errand 6, Sir Coo's castle mail (hashbury-coo).

Edges first, then random cases, all within each scene card's `inputs`. Expected values come from the token-table
oracles below (ORACLES), never from the pack's reference solution. The One-Strip Pigeon is a round trip: the expected
value is the message list itself (the runner decodes in a fresh worker). See scripts/hidden_cases/README.md.
"""
from __future__ import annotations

LOWER = "abcdefghijklmnopqrstuvwxyz"
TOKENS = {"G": "G", "()": "o", "(al)": "al"}
CODES = {str(i + 1) + ("#" if i >= 9 else ""): LOWER[i] for i in range(26)}


def interpret(case: dict) -> str:
    command, out, i = case["command"], [], 0
    while i < len(command):
        for token, text in TOKENS.items():
            if command.startswith(token, i):
                out.append(text)
                i += len(token)
                break
        else:
            raise ValueError("broken token")
    return "".join(out)


def decode_marks(case: dict) -> str:
    s, out, i = case["s"], [], 0
    while i < len(s):
        three = s[i:i + 3]
        if len(three) == 3 and three[2] == "#":
            out.append(CODES[three])
            i += 3
        else:
            out.append(CODES[s[i]])
            i += 1
    return "".join(out)


def round_trip(case: dict) -> list[str]:
    return list(case["strs"])


ORACLES = {
    "hashbury-coo-1678": interpret,
    "hashbury-coo-1309": decode_marks,
    "boss-coo-271": round_trip,
}


def encode_letters(word: str) -> str:
    return "".join(str(LOWER.index(ch) + 1) + ("#" if ch >= "j" else "") for ch in word)


def _strips(rng) -> list[dict]:
    cases = [
        {"command": "()"},
        {"command": "(al)"},
        {"command": "GGGG"},
        {"command": "()()()"},
        {"command": "(al)" * 25},                             # 100 characters
        {"command": "G()(al)" * 14 + "()"},                   # 100 characters, every kind of token
    ]
    for _ in range(4):
        tokens, length, limit = [], 0, rng.randint(1, 100)
        while True:
            token = rng.choice(list(TOKENS))
            if length + len(token) > limit:
                break
            tokens.append(token)
            length += len(token)
        cases.append({"command": "".join(tokens) or "G"})
    return cases


def _marks(rng) -> list[dict]:
    cases = [
        {"s": "9"},
        {"s": "10#"},                                         # j, the first hash code
        {"s": "26#"},                                         # z
        {"s": "1326#"},                                       # a, c, z: the hash belongs to the last two digits only
        {"s": "11#11#1"},
        {"s": encode_letters(LOWER)},
        {"s": encode_letters("z" * 333)},                     # 999 characters
        {"s": "1" * 1000},                                    # 1,000 single codes
    ]
    for _ in range(3):
        word = "".join(rng.choice(LOWER) for _ in range(rng.randint(1, 60)))
        cases.append({"s": encode_letters(word)})
    return cases


def _pigeon(rng) -> list[dict]:
    # A round trip costs two fresh worker processes per case (encode, then decode), against the runner's 5.5 s
    # whole-Submit deadline. With the 4 public cases this is 8 cases = 18 processes with the traced replay (was 30),
    # the same as the biggest one-process bosses. Each case packs several traps, so the list stays short
    # (runner/tests/test_generated_pack.py caps processes per Submit).
    cases = [
        {"strs": [""]},                                       # one empty message (not the same as no messages)
        # commas, hash marks and digits inside messages, messages that look like length headers, any Python
        # characters, repeats
        {"strs": ["a,b", "#", "12#", "3#x", "0", "5#hello", "", "2#", "ü€😀", "\n", "\x00", "tab\there", " ", "same", "same"]},
        # 200 messages, up to 200 characters each: two-digit and three-digit lengths, and long runs of # and digits
        {"strs": [("x," * 100)[:200 - i % 7] for i in range(198)] + ["#" * 200, "7" * 200]},
    ]
    alphabet = "ab#,1 \n😀"
    cases.append({"strs": ["".join(rng.choice(alphabet) for _ in range(rng.randint(0, 12))) for _ in range(rng.randint(1, 12))]})
    return cases


GENERATORS = {
    "hashbury-coo-1678": _strips,
    "hashbury-coo-1309": _marks,
    "boss-coo-271": _pigeon,
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in GENERATORS:
        raise ValueError(f"no hidden cases for {challenge_id}")
    oracle = ORACLES[challenge_id]
    return [(case, oracle(case)) for case in GENERATORS[challenge_id](rng)]
