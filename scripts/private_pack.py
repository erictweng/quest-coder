#!/usr/bin/env python3
"""Generate a private grading pack (skeleton or with fresh hidden cases) or validate one."""
from __future__ import annotations

import argparse
import gzip
import importlib.util
import json
import os
import secrets
import sys
from collections import Counter
from math import comb
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from runner.private_pack import BUNDLE_SCHEMA, PACK_FILE_SUFFIX, PACK_SCHEMA, load_private_packs, validate_private_bundle

SERVER_DIR = ROOT / "content/server"
FOREST_SLUG = "forest-of-patience-climbing-stairs"
HIDDEN_CASES_PER_CHALLENGE = 8


def ways(n: int) -> int:
    """Routes to ledge n with 1- and 2-ledge moves. Independent oracle; does not run the reference solutions."""
    a, b = 1, 1
    for _ in range(n - 1 if n > 0 else 0):
        a, b = b, a + b
    return b if n > 0 else 1


FOREST_FIB_MAX = 30         # Pip's nests (LC 509): plain recursion is the lesson and finishes n = 30 well in time
FOREST_TRIB_MAX = 37        # Ulla's moths (LC 1137): without a ledger, n = 37 needs billions of calls (call budget)
FOREST_STAIRS_MAX = 500     # Mallow's thorn steps (LC 746): capped below LeetCode's 1000 so a top-down memo fits
                            # Python's recursion limit; naive recursion runs out of its call budget long before.


def _fib(n: int) -> int:
    """Independent oracle: a plain loop, never the recursive reference."""
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a


def _trib(n: int) -> int:
    t = [0, 1, 1]
    while len(t) <= n:
        t.append(t[-1] + t[-2] + t[-3])
    return t[n]


def _min_climb(cost: list[int]) -> int:
    """Independent oracle: relax every move forward from each step (the reference fills marks from below)."""
    best = [0, 0] + [None] * (len(cost) - 1)
    for i in range(len(cost)):
        for move in (1, 2):
            if i + move <= len(cost):
                value = best[i] + cost[i]
                best[i + move] = value if best[i + move] is None else min(best[i + move], value)
    return best[len(cost)]


def _thorns(rng: secrets.SystemRandom, n: int, top: int = 1000) -> list[int]:
    return [rng.randrange(0, top) for _ in range(n)]


def forest_hidden_cases(challenge_id: str, public_inputs: list[dict], rng: secrets.SystemRandom) -> list[dict]:
    """The Forest LeetCode ladder: fresh months, nights and staircases, edges first, so hard-coded examples fail Submit.
    The oracles are plain loops, never the reference solutions. Every quest keeps its hidden cases in RISING size so a
    wrong answer replays the smallest failing case (a traced replay of a huge case is slow). Ulla's nights reach 37 and
    Mallow's staircases 500 steps: recounting without a ledger runs out of the call budget there (that is the lesson)."""
    cases: list[tuple[dict, object]] = []
    if challenge_id == "patience-pip-nests":
        months = {1, 2, FOREST_FIB_MAX, FOREST_FIB_MAX - 1, rng.randrange(3, 10), rng.randrange(10, 20), rng.randrange(20, 29)}
        while len(months - {case["n"] for case in public_inputs}) < HIDDEN_CASES_PER_CHALLENGE:
            months.add(rng.randrange(3, FOREST_FIB_MAX))
        cases = [({"n": n}, _fib(n)) for n in sorted(months)]
    elif challenge_id == "patience-ulla-moths":
        nights = {1, 2, 3, FOREST_TRIB_MAX, FOREST_TRIB_MAX - 1, rng.randrange(13, 25), rng.randrange(25, 36)}
        while len(nights - {case["n"] for case in public_inputs}) < HIDDEN_CASES_PER_CHALLENGE:
            nights.add(rng.randrange(5, FOREST_TRIB_MAX))
        cases = [({"n": n}, _trib(n)) for n in sorted(nights)]
    elif challenge_id == "patience-mallow-thorns":
        stairs = [[0, 0], _thorns(rng, 2), _thorns(rng, rng.randrange(4, 12)), _thorns(rng, rng.randrange(20, 60)),
                  _thorns(rng, rng.randrange(100, 300)), _thorns(rng, rng.randrange(300, FOREST_STAIRS_MAX - 1)),
                  [999] * (FOREST_STAIRS_MAX - 1), _thorns(rng, FOREST_STAIRS_MAX)]
        stairs.sort(key=len)
        cases = [({"cost": cost}, _min_climb(cost)) for cost in stairs]
    elif challenge_id == "boss-old-bramblehorn":
        chosen: list[int] = []
        for value in [1, 45, *rng.sample(range(1, 46), 45)]:          # boss: 1 <= n <= 45
            if len(chosen) >= HIDDEN_CASES_PER_CHALLENGE:
                break
            if value not in chosen and {"n": value} not in public_inputs:
                chosen.append(value)
        rng.shuffle(chosen)
        for value in chosen:
            cases.append(({"n": value}, ways(value)))
    else:
        raise SystemExit(f"no forest cases for {challenge_id}")
    public = {json.dumps(case, sort_keys=True) for case in public_inputs}
    seen: set[str] = set()
    out = []
    for case_input, expected in cases:
        key = json.dumps(case_input, sort_keys=True)
        if key in public or key in seen:
            continue
        seen.add(key)
        out.append({"id": f"p-{secrets.token_hex(4)}", "input": case_input, "expected": expected})
    if challenge_id == "boss-old-bramblehorn":
        rng.shuffle(out)
    return out


VAULT_SLUG = "spun-vault-binary-search"
VAULT_MAX_N = 1000
# Production bakes one gzipped file per region into the runner image (no Secret Manager, so no 64 KiB cap on the
# whole bundle). Each region's file still has a ceiling so a runaway generator fails loudly instead of bloating it:
# 48 KiB for a region. A problem set (slug "problems-...") holds up to ~14 LeetCode problems, each with one large case
# a brute force must fail on time (Submit's cases run untraced, so that takes ~10,000 items): 64 KiB per problem, the
# gzipped size of about two cases at the runner's 150 KB input cap.
REGION_LIMIT_BYTES = 49_152
PROBLEM_LIMIT_BYTES = 65_536


def region_limit(pack: dict) -> int:
    if str(pack.get("slug", "")).startswith("problems-"):
        return max(REGION_LIMIT_BYTES, PROBLEM_LIMIT_BYTES * len(pack.get("challenges", [])))
    return REGION_LIMIT_BYTES


def region_bytes(pack: dict) -> bytes:
    return gzip.compress(json.dumps(pack, separators=(",", ":")).encode("utf-8"), mtime=0)


def check_region_size(pack: dict, data: bytes | None = None) -> bytes:
    data = region_bytes(pack) if data is None else data
    if len(data) > region_limit(pack):
        raise SystemExit(f"{pack['slug']} is {len(data)} bytes gzipped; it may use {region_limit(pack)}. Trim its hidden cases.")
    return data


def _vault_row(rng: secrets.SystemRandom, n: int, spin: int | None = None) -> list[int]:
    """n distinct chest numbers in ledger order, spun by `spin` (random if None)."""
    # Small random gaps keep big vaults compact (the secret holding every hidden case is capped at 64 KiB).
    numbers, value = [], rng.randrange(1, 500)
    for _ in range(n):
        numbers.append(value)
        value += rng.randrange(1, 12)
    k = rng.randrange(n) if spin is None else spin % n
    return numbers[k:] + numbers[:k]


def _absent(rng: secrets.SystemRandom, nums: list[int]) -> int:
    taken = set(nums)
    while True:
        value = rng.randrange(1, max(nums) + 50)
        if value not in taken:
            return value


def vault_hidden_cases(challenge_id: str, public_inputs: list[dict], rng: secrets.SystemRandom) -> list[dict]:
    """Big vaults where a full scan runs out of lockpicks, plus the edges (one chest, two chests, unspun, forged).
    Oracles find answers by position (list.index / min), never with binary search."""
    n_big = VAULT_MAX_N
    cases: list[tuple[dict, object]] = []
    if challenge_id == "vault-keepers-ledger":
        for n, spot in ((1, 0), (2, 1), (n_big, n_big - 3), (n_big, n_big // 2 + 117), (rng.randrange(3, n_big), None)):
            nums = _vault_row(rng, n, 0)
            index = rng.randrange(n) if spot is None else spot
            cases.append(({"nums": nums, "target": nums[index]}, index))
        for n in (n_big, rng.randrange(2, 200), 1):
            nums = _vault_row(rng, n, 0)
            cases.append(({"nums": nums, "target": _absent(rng, nums)}, -1))
    elif challenge_id == "vault-find-the-seam":
        for n, spin in ((1, 0), (2, 0), (2, 1), (n_big, 0), (n_big, 700), (n_big, 1), (n_big, n_big - 1), (rng.randrange(3, n_big), None)):
            nums = _vault_row(rng, n, spin)
            cases.append(({"nums": nums}, nums.index(min(nums))))
    elif challenge_id == "vault-smooth-stretch":
        def stretch(n, spin, lo, hi, where):
            nums = _vault_row(rng, n, spin)
            mid = (lo + hi) // 2
            index = {"found": mid, "left": rng.randrange(lo, mid) if mid > lo else mid, "right": rng.randrange(mid + 1, hi + 1) if hi > mid else mid}[where]
            answer = "found" if index == mid else ("left" if index < mid else "right")
            return {"nums": nums, "lo": lo, "hi": hi, "target": nums[index]}, answer
        cases += [
            stretch(1, 0, 0, 0, "found"),
            stretch(2, 1, 0, 1, "right"),          # two chests: lo == mid
            stretch(n_big, 300, 0, n_big - 1, "right"),
            stretch(n_big, 300, 0, n_big - 1, "left"),
            stretch(n_big, 800, 0, n_big - 1, "left"),
            stretch(n_big, 800, 0, n_big - 1, "right"),
            stretch(n_big, 0, 120, 860, "left"),
            stretch(n_big, 450, 200, 900, "right"),
        ]
    elif challenge_id == "boss-mimic-king":
        for n, spin, spot in ((1, 0, 0), (2, 1, 0), (2, 1, 1), (n_big, 613, 402), (n_big, 0, n_big - 2), (n_big, 999, 500), (n_big, 250, 3)):
            nums = _vault_row(rng, n, spin)
            cases.append(({"nums": nums, "target": nums[spot]}, spot))
        nums = _vault_row(rng, n_big, None)
        cases.append(({"nums": nums, "target": _absent(rng, nums)}, -1))    # forged ledger
    else:
        raise SystemExit(f"no vault cases for {challenge_id}")
    public = {json.dumps(case, sort_keys=True) for case in public_inputs}
    out = [{"id": f"p-{secrets.token_hex(4)}", "input": case_input, "expected": expected}
           for case_input, expected in cases if json.dumps(case_input, sort_keys=True) not in public]
    rng.shuffle(out)
    return out


JOUST_SLUG = "tutorial-island-royal-joust"
JOUST_MAX_N = 1000      # the boss's longest day of calls
JOUST_BIG_SCROLL = 300  # the quests' longest scroll (no budget here, so it only has to prove the loop/the end is used)


def _joust_score(rng: secrets.SystemRandom) -> int:
    return rng.randrange(-30_000, 30_001)


def _joust_scroll(rng: secrets.SystemRandom, n: int) -> list[int]:
    # Long scrolls use small scores so the region file stays small (gzip); short ones mix in the full range.
    if n > 50:
        return [rng.randrange(-9, 10) for _ in range(n - 2)] + [_joust_score(rng), _joust_score(rng)]
    return [rng.randrange(-60, 61) if rng.random() < 0.7 else _joust_score(rng) for _ in range(n)]


def _joust_calls(rng: secrets.SystemRandom, n: int) -> list[str]:
    """A valid day of calls: C/D need one score on the scroll, + needs two; scores stay small enough to read."""
    calls: list[str] = []
    scroll: list[int] = []
    while len(calls) < n:
        options = ["n", "n"] + (["C", "D"] if scroll else []) + (["+"] if len(scroll) >= 2 else [])
        pick = rng.choice(options)
        if pick == "D" and abs(scroll[-1] * 2) > 10**6 or pick == "+" and abs(scroll[-1] + scroll[-2]) > 10**6:
            pick = "C"
        if pick == "n":
            value = (rng.randrange(-9, 10) if n > 300 else rng.randrange(-100, 101)) if rng.random() < 0.9 else _joust_score(rng)
            calls.append(str(value))
            scroll.append(value)
        elif pick == "C":
            calls.append("C")
            scroll.pop()
        elif pick == "D":
            calls.append("D")
            scroll.append(scroll[-1] * 2)
        else:
            calls.append("+")
            scroll.append(scroll[-1] + scroll[-2])
    return calls


def _joust_total(calls: list[str]) -> int:
    """Independent oracle: replays the calls on a plain list (never the reference solution)."""
    scroll: list[int] = []
    for call in calls:
        if call == "C":
            del scroll[len(scroll) - 1]
        elif call == "D":
            scroll += [scroll[len(scroll) - 1] * 2]
        elif call == "+":
            scroll += [scroll[len(scroll) - 1] + scroll[len(scroll) - 2]]
        else:
            scroll += [int(call)]
    total = 0
    for value in scroll:
        total += value
    return total


def joust_hidden_cases(challenge_id: str, public_inputs: list[dict], rng: secrets.SystemRandom) -> list[dict]:
    """Tutorial Island · the Royal Joust: fresh shouts, scrolls and tournament days, edges first, so hard-coded
    examples fail Submit. Big days (1,000 calls) make sure the loop really runs."""
    cases: list[tuple[dict, object]] = []
    if challenge_id == "joust-read-the-shout":
        for value in [0, -1, 30_000, -30_000, *(_joust_score(rng) for _ in range(6))]:
            cases.append(({"shout": str(value)}, value))
    elif challenge_id == "joust-write-it-down":
        for n in (1, 0, 2, JOUST_BIG_SCROLL, rng.randrange(3, 40), rng.randrange(3, 40)):
            scores = _joust_scroll(rng, n)
            cases.append(({"shouts": [str(v) for v in scores]}, scores))
    elif challenge_id == "joust-doesnt-count":
        for n in (1, 2, JOUST_BIG_SCROLL, rng.randrange(3, 40), rng.randrange(3, 40), rng.randrange(3, 40)):
            scroll = _joust_scroll(rng, n)
            cases.append(({"scroll": scroll}, scroll[: len(scroll) - 1]))
    elif challenge_id == "joust-crowd-goes-wild":
        for n in (1, 2, JOUST_BIG_SCROLL, rng.randrange(3, 40), rng.randrange(3, 40), rng.randrange(3, 40)):
            scroll = _joust_scroll(rng, n)
            cases.append(({"scroll": scroll}, [*scroll, scroll[len(scroll) - 1] * 2]))
    elif challenge_id == "joust-combo":
        for n in (2, 3, JOUST_BIG_SCROLL, rng.randrange(4, 40), rng.randrange(4, 40), rng.randrange(4, 40)):
            scroll = _joust_scroll(rng, n)
            cases.append(({"scroll": scroll}, [*scroll, scroll[len(scroll) - 1] + scroll[len(scroll) - 2]]))
    elif challenge_id == "boss-grand-tournament":
        for calls in (["7"], ["-4", "D"], ["3", "C", "9"], ["1", "2", "+", "C", "C"], _joust_calls(rng, JOUST_MAX_N),
                      _joust_calls(rng, rng.randrange(8, 60)), _joust_calls(rng, rng.randrange(8, 60)), _joust_calls(rng, rng.randrange(60, 300))):
            cases.append(({"operations": calls}, _joust_total(calls)))
    else:
        raise SystemExit(f"no joust cases for {challenge_id}")
    public = {json.dumps(case, sort_keys=True) for case in public_inputs}
    out = [{"id": f"p-{secrets.token_hex(4)}", "input": case_input, "expected": expected}
           for case_input, expected in cases if json.dumps(case_input, sort_keys=True) not in public]
    rng.shuffle(out)
    return out


DRAGON_SLUG = "tutorial-island-picky-dragon"
DRAGON_MAX = 50  # LeetCode 1672: up to 50 chests of up to 50 pouches


def _dragon_chest(rng: secrets.SystemRandom, n: int, low: int) -> list[int]:
    # Big chests use small coin counts so the region file stays small (gzip); short ones use the full 0/1..100.
    high = 10 if n > 12 else 101
    return [rng.randrange(low, high) for _ in range(n)]


def _dragon_total(chest: list[int]) -> int:
    """Independent oracle: plain index loop, never the reference solution."""
    total = 0
    for i in range(len(chest)):
        total = total + chest[i]
    return total


def _dragon_richest(totals: list[int]) -> int:
    best = totals[0]
    for value in totals:
        if value > best:
            best = value
    return best


def _dragon_accounts(rng: secrets.SystemRandom, m: int, n: int | None, low: int) -> list[list[int]]:
    return [_dragon_chest(rng, n if n is not None else rng.randrange(1, DRAGON_MAX + 1), low) for _ in range(m)]


def dragon_hidden_cases(challenge_id: str, public_inputs: list[dict], rng: secrets.SystemRandom) -> list[dict]:
    """Tutorial Island · the Picky Dragon: fresh chests and queues, edges first, so hard-coded examples fail Submit.
    The richest chest moves around (first, last, middle, ties) so a missed per-chest reset or a wrong compare fails."""
    cases: list[tuple[dict, object]] = []
    if challenge_id == "dragon-chests-wanted":
        cases.append(({}, 1))  # nothing to vary: the public case is the whole quest
    elif challenge_id == "dragon-count-one-chest":
        for chest in ([0], [100], [0, 0, 0], _dragon_chest(rng, DRAGON_MAX, 0), _dragon_chest(rng, rng.randrange(2, 20), 0),
                      _dragon_chest(rng, rng.randrange(2, 20), 0), _dragon_chest(rng, rng.randrange(2, 20), 1)):
            cases.append(({"chest": chest}, _dragon_total(chest)))
    elif challenge_id == "dragon-ooh-shiny":
        rising = sorted(rng.randrange(0, 5001) for _ in range(8))
        for totals in ([0], [0, 0], rising, rising[::-1], [3, 9, 9, 1], [rng.randrange(0, 5001) for _ in range(DRAGON_MAX)],
                       [rng.randrange(0, 5001) for _ in range(rng.randrange(2, 20))]):
            cases.append(({"totals": totals}, _dragon_richest(totals)))
    elif challenge_id in ("dragon-whole-queue", "boss-big-pick"):
        low = 0 if challenge_id == "dragon-whole-queue" else 1
        queues = [[[low]], [[100] * DRAGON_MAX], [[rng.randrange(1, 101)] for _ in range(DRAGON_MAX)],
                  _dragon_accounts(rng, DRAGON_MAX, DRAGON_MAX, low), _dragon_accounts(rng, rng.randrange(2, 12), rng.randrange(1, 12), low),
                  _dragon_accounts(rng, rng.randrange(2, 12), rng.randrange(1, 8), low)]
        # The richest chest last, and a tie: a per-chest reset or a compare mistake shows up.
        last = _dragon_accounts(rng, 6, 4, low)
        last.append([100] * 5)
        queues.append(last)
        queues.append([[2, 2], [4], [1, 3], [1, 1]])
        for accounts in queues:
            totals = [_dragon_total(chest) for chest in accounts]
            cases.append(({"accounts": accounts}, totals if challenge_id == "dragon-whole-queue" else _dragon_richest(totals)))
    else:
        raise SystemExit(f"no dragon cases for {challenge_id}")
    public = {json.dumps(case, sort_keys=True) for case in public_inputs}
    out = [{"id": f"p-{secrets.token_hex(4)}", "input": case_input, "expected": expected}
           for case_input, expected in cases if json.dumps(case_input, sort_keys=True) not in public]
    rng.shuffle(out)
    return out


WOBBLE_SLUG = "tutorial-island-wobblesworth"
WOBBLE_BIG_CARD = 1000     # the quests' longest card
WOBBLE_MAX_MOVES = 20_000  # LeetCode 657's longest card (built from repeats so it compresses)
WOBBLE_DELTA = {"U": (0, 1), "D": (0, -1), "R": (1, 0), "L": (-1, 0)}


def _wobble_card(rng: secrets.SystemRandom, n: int, home: bool | None = None) -> str:
    """n random moves; home=True balances them so he ends on (0, 0) (n must be even)."""
    if home:
        ups, rights = rng.randrange(0, n // 2 + 1), 0
        rights = n // 2 - ups
        steps = ["U"] * ups + ["D"] * ups + ["R"] * rights + ["L"] * rights
        rng.shuffle(steps)
        return "".join(steps)
    return "".join(rng.choice("UDLR") for _ in range(n))


def _wobble_walk(card: str) -> list[int]:
    """Independent oracle: counts, never the reference walk."""
    return [card.count("R") - card.count("L"), card.count("U") - card.count("D")]


def wobble_hidden_cases(challenge_id: str, public_inputs: list[dict], rng: secrets.SystemRandom) -> list[dict]:
    """Tutorial Island · Sir Wobblesworth: fresh Dance Cards, edges first, so hard-coded examples fail Submit. Boss
    cards include near-misses (home on x but not y, passing the doormat mid-way) and a 20,000-step card."""
    cases: list[tuple[dict, object]] = []
    if challenge_id == "wobble-read-dance-card":
        for card in ("", "U", "UDLR" * 250, _wobble_card(rng, rng.randrange(2, 40)), _wobble_card(rng, rng.randrange(2, 40)), _wobble_card(rng, rng.randrange(40, 200))):
            cases.append(({"card": card}, len(card)))
    elif challenge_id == "wobble-so-many-lefts":
        for letter, card in (("U", ""), ("R", "R"), ("D", "UUUU"), ("L", _wobble_card(rng, WOBBLE_BIG_CARD)),
                             (rng.choice("UDLR"), _wobble_card(rng, rng.randrange(2, 40))), (rng.choice("UDLR"), _wobble_card(rng, rng.randrange(2, 40)))):
            cases.append(({"card": card, "letter": letter}, sum(1 for s in card if s == letter)))
    elif challenge_id == "wobble-one-step":
        for x, y, step in ((0, 0, "U"), (0, 0, "D"), (0, 0, "L"), (-1000, 1000, "R"), (rng.randrange(-50, 51), rng.randrange(-50, 51), "L"),
                           (rng.randrange(-50, 51), rng.randrange(-50, 51), "D"), (rng.randrange(-50, 51), rng.randrange(-50, 51), "R")):
            dx, dy = WOBBLE_DELTA[step]
            cases.append(({"x": x, "y": y, "step": step}, [x + dx, y + dy]))
    elif challenge_id == "wobble-whole-dance":
        for card in ("", "D", "LLLL", _wobble_card(rng, WOBBLE_BIG_CARD), _wobble_card(rng, rng.randrange(2, 40)),
                     _wobble_card(rng, rng.randrange(2, 40)), _wobble_card(rng, 2 * rng.randrange(2, 20), home=True)):
            cases.append(({"path": card}, _wobble_walk(card)))
    elif challenge_id == "boss-home-yet":
        cards = ["U", "LR", "UDUD", "RL" * 9 + "U", "UL", "UDLRUDLL", "URDL" * (WOBBLE_MAX_MOVES // 4), "UD" * 9_999 + "UU",
                 _wobble_card(rng, 2 * rng.randrange(10, 400), home=True), _wobble_card(rng, 2 * rng.randrange(10, 400), home=True),
                 _wobble_card(rng, rng.randrange(10, 400)), _wobble_card(rng, rng.randrange(10, 400))]
        # Home on x but one tile off on y: only checking one axis fails.
        near = _wobble_card(rng, 2 * rng.randrange(10, 100), home=True) + "U"
        cards.append(near)
        for card in cards:
            cases.append(({"moves": card}, _wobble_walk(card) == [0, 0]))
    else:
        raise SystemExit(f"no wobblesworth cases for {challenge_id}")
    public = {json.dumps(case, sort_keys=True) for case in public_inputs}
    out = [{"id": f"p-{secrets.token_hex(4)}", "input": case_input, "expected": expected}
           for case_input, expected in cases if json.dumps(case_input, sort_keys=True) not in public]
    rng.shuffle(out)
    return out


MASQ_SLUG = "tutorial-island-masquerade"
MASQ_BIG = 1000         # the quests' longest line of guests
MASQ_MAX_S = 20_000     # the boss's longest line (LeetCode 387 allows 100,000; 20,000 keeps a beginner's s.count() per guest inside the time limit)
MASQ_LETTERS = "abcdefghijklmnopqrstuvwxyz"


def _masq_line(rng: secrets.SystemRandom, n: int, letters: str = MASQ_LETTERS) -> str:
    return "".join(rng.choice(letters) for _ in range(n))


def _masq_copied(rng: secrets.SystemRandom, n: int, letters: str = MASQ_LETTERS) -> str:
    """n guests (n >= 2) where every mask is worn at least twice."""
    pool = list(letters[: max(1, min(len(letters), n // 2))])
    guests = [m for m in pool for _ in range(2)]
    guests += [rng.choice(pool) for _ in range(n - len(guests))]
    rng.shuffle(guests)
    return "".join(guests)


def _masq_unique_at(rng: secrets.SystemRandom, n: int, pos: int) -> str:
    """n guests where only the guest at pos (and nobody before it) wears a mask nobody copied."""
    rest = _masq_copied(rng, n - 1, MASQ_LETTERS[:-1])
    return rest[:pos] + "z" + rest[pos:]


def _masq_palindrome(rng: secrets.SystemRandom, n: int) -> str:
    half = _masq_line(rng, n // 2)
    return half + (rng.choice(MASQ_LETTERS) if n % 2 else "") + half[::-1]


def _masq_word(rng: secrets.SystemRandom, n: int) -> str:
    """A word of n >= 2 letters that is never a palindrome."""
    word = _masq_line(rng, n)
    return word if word[0] != word[-1] else ("a" if word[-1] != "a" else "b") + word[1:]


def _masq_counts(guests: str) -> dict[str, int]:
    """Independent oracle: Counter, never the reference tally loop."""
    return dict(Counter(guests))


def masq_hidden_cases(challenge_id: str, public_inputs: list[dict], rng: secrets.SystemRandom) -> list[dict]:
    """Tutorial Island · the Masquerade Ball: fresh lines of guests, edges first, so hard-coded examples fail Submit.
    Boss lines put the one-of-a-kind guest first, last, after copies of earlier guests (looking only ahead fails), or
    nowhere, plus 20,000-guest lines."""
    cases: list[tuple[dict, object]] = []
    if challenge_id == "masq-mirror-spell":
        lists = [["a"], ["ab", "ba"], ["ab", "c", "aba"], ["abca", "xyzzyx"], [_masq_word(rng, 100) for _ in range(99)] + [_masq_palindrome(rng, 100)],
                 [_masq_word(rng, rng.randrange(2, 8)) for _ in range(rng.randrange(2, 10))],
                 [_masq_word(rng, rng.randrange(2, 8)) for _ in range(rng.randrange(2, 6))] + [_masq_palindrome(rng, rng.randrange(2, 9)), _masq_palindrome(rng, rng.randrange(2, 9))]]
        for words in lists:
            cases.append(({"words": words}, next((w for w in words if w == "".join(reversed(w))), "")))
    elif challenge_id == "masq-how-many-dukes":
        for guests, mask in (("", "d"), ("d", "d"), ("aaaa", "a"), ("abc", "z"), (_masq_line(rng, MASQ_BIG), rng.choice(MASQ_LETTERS)),
                             (_masq_line(rng, rng.randrange(2, 40), "dab"), "d"), (_masq_line(rng, rng.randrange(2, 40)), rng.choice(MASQ_LETTERS))):
            cases.append(({"guests": guests, "mask": mask}, guests.count(mask)))
    elif challenge_id == "masq-tally-book":
        for guests in ("", "z", "aaaa", MASQ_LETTERS, _masq_line(rng, MASQ_BIG), _masq_line(rng, rng.randrange(2, 40)), _masq_line(rng, rng.randrange(2, 40), "dab")):
            cases.append(({"guests": guests}, _masq_counts(guests)))
    elif challenge_id == "masq-every-letter":
        alphabet = list(MASQ_LETTERS)
        rng.shuffle(alphabet)
        missing = rng.choice(MASQ_LETTERS)
        for sentence in ("a", MASQ_LETTERS, MASQ_LETTERS[::-1], MASQ_LETTERS[1:], "".join(alphabet) + _masq_line(rng, MASQ_BIG - 26),
                         _masq_line(rng, MASQ_BIG, MASQ_LETTERS.replace(missing, "")), _masq_line(rng, rng.randrange(2, 40))):
            cases.append(({"sentence": sentence}, all(c in sentence for c in MASQ_LETTERS)))
    elif challenge_id == "masq-one-of-a-kind":
        for guests in ("", "a", "aa", "aab", _masq_copied(rng, MASQ_BIG), _masq_unique_at(rng, MASQ_BIG, rng.randrange(MASQ_BIG)),
                       _masq_line(rng, rng.randrange(2, 40)), _masq_line(rng, rng.randrange(2, 40))):
            counts = _masq_counts(guests)
            cases.append(({"guests": guests}, [i for i, m in enumerate(guests) if counts[m] == 1]))
    elif challenge_id == "boss-prize-originality":
        lines = ["a", "aa", "aab", "abcabcd", "zabab", "ab" * (MASQ_MAX_S // 2), "ab" * (MASQ_MAX_S // 2 - 1) + "abz",
                 "z" + "ab" * (MASQ_MAX_S // 2 - 1), _masq_copied(rng, rng.randrange(10, 400)), _masq_line(rng, rng.randrange(10, 400)),
                 _masq_line(rng, rng.randrange(2, 30))]
        n = rng.randrange(10, 400)
        lines.append(_masq_unique_at(rng, n, rng.randrange(n)))
        for s in lines:
            counts = _masq_counts(s)
            cases.append(({"s": s}, next((i for i, m in enumerate(s) if counts[m] == 1), -1)))
    else:
        raise SystemExit(f"no masquerade cases for {challenge_id}")
    public = {json.dumps(case, sort_keys=True) for case in public_inputs}
    out = [{"id": f"p-{secrets.token_hex(4)}", "input": case_input, "expected": expected}
           for case_input, expected in cases if json.dumps(case_input, sort_keys=True) not in public]
    rng.shuffle(out)
    return out


GOBLIN_SLUG = "tutorial-island-numerology-goblin"
GOBLIN_MAX = 2**31 - 1  # LeetCode 258's largest num


def _goblin_digits(n: int) -> list[int]:
    """Independent oracle: reads the decimal string, never % or //."""
    return [int(c) for c in str(n)]


def _goblin_lucky(num: int) -> int:
    while len(str(num)) > 1:
        num = sum(_goblin_digits(num))
    return num


def _goblin_no_zero(rng: secrets.SystemRandom, length: int) -> int:
    return int("".join(rng.choice("123456789") for _ in range(length)))


def goblin_hidden_cases(challenge_id: str, public_inputs: list[dict], rng: secrets.SystemRandom) -> list[dict]:
    """Tutorial Island · the Numerology Goblin: edges first (0, one digit, round tens, the largest num), then random
    numbers of every length, so hard-coded examples fail Submit. Boss numbers include multiples of 9 and ones that take
    three rounds."""
    cases: list[tuple[dict, object]] = []
    any_n = lambda: rng.randrange(0, 10 ** rng.randrange(1, 11)) % (GOBLIN_MAX + 1)  # noqa: E731
    if challenge_id in ("goblin-peek-last-coin", "goblin-snip", "goblin-digit-stew"):
        oracle = {
            "goblin-peek-last-coin": lambda n: _goblin_digits(n)[-1],
            "goblin-snip": lambda n: int(str(n)[:-1] or "0"),
            "goblin-digit-stew": lambda n: sum(_goblin_digits(n)),
        }[challenge_id]
        for n in (0, 9, 10, 99, 1_000_000_000, GOBLIN_MAX, any_n(), any_n(), any_n()):
            cases.append(({"n": n}, oracle(n)))
    elif challenge_id == "goblin-tax-form":
        def tax(n: int) -> int:
            product = 1
            for d in _goblin_digits(n):
                product *= d
            return product - sum(_goblin_digits(n))
        for n in (1, 10, 99_999, 100_000, rng.randrange(11, 100), rng.randrange(100, 10_000), rng.randrange(10_000, 100_001), _goblin_no_zero(rng, 5)):
            cases.append(({"n": n}, tax(n)))
    elif challenge_id == "goblin-digits-divide":
        def loyal(num: int) -> int:
            return sum(1 for d in _goblin_digits(num) if num % d == 0)
        for num in (1, 9, 111_111_111, 999_999_999, 987_654_321, 122, _goblin_no_zero(rng, rng.randrange(2, 5)),
                    _goblin_no_zero(rng, rng.randrange(5, 10)), _goblin_no_zero(rng, 9)):
            cases.append(({"num": num}, loyal(num)))
    elif challenge_id == "boss-shrinking-spell":
        for num in (9, 10, 18, 19, 99, 199, 999_999_999, GOBLIN_MAX, 9 * rng.randrange(2, GOBLIN_MAX // 9),
                    rng.randrange(10, 1000), rng.randrange(1000, 10**6), rng.randrange(10**6, GOBLIN_MAX + 1), any_n()):
            cases.append(({"num": num}, _goblin_lucky(num)))
    else:
        raise SystemExit(f"no numerology goblin cases for {challenge_id}")
    public = {json.dumps(case, sort_keys=True) for case in public_inputs}
    seen: set[str] = set()
    out = []
    for case_input, expected in cases:
        key = json.dumps(case_input, sort_keys=True)
        if key in public or key in seen:
            continue
        seen.add(key)
        out.append({"id": f"p-{secrets.token_hex(4)}", "input": case_input, "expected": expected})
    rng.shuffle(out)
    return out


# One hidden-case generator per region. A region without one can't be packed (generation fails loudly).
HIDDEN_CASE_GENERATORS = {
    FOREST_SLUG: forest_hidden_cases,
    VAULT_SLUG: vault_hidden_cases,
    JOUST_SLUG: joust_hidden_cases,
    DRAGON_SLUG: dragon_hidden_cases,
    WOBBLE_SLUG: wobble_hidden_cases,
    MASQ_SLUG: masq_hidden_cases,
    GOBLIN_SLUG: goblin_hidden_cases,
}

# Hashbury errands (and later regions) add a file instead of editing this one: scripts/hidden_cases/<slug with
# underscores>.py defining `hidden_cases(challenge_id, public_inputs, rng) -> list[tuple[dict, object]]` (input,
# expected), from an independent oracle, edges first. See scripts/hidden_cases/README.md.
HIDDEN_CASES_DIR = ROOT / "scripts" / "hidden_cases"


def _finish_cases(cases: list, public_inputs: list[dict]) -> list[dict]:
    """(input, expected) pairs → private cases with fresh ids, minus anything public or repeated, in the given order."""
    public = {json.dumps(case, sort_keys=True) for case in public_inputs}
    seen: set[str] = set()
    out = []
    for case_input, expected in cases:
        key = json.dumps(case_input, sort_keys=True)
        if key in public or key in seen:
            continue
        seen.add(key)
        out.append({"id": f"p-{secrets.token_hex(4)}", "input": case_input, "expected": expected})
    return out


def hidden_case_generator(slug: str, directory: Path = HIDDEN_CASES_DIR):
    """The region's generator: HIDDEN_CASE_GENERATORS, else scripts/hidden_cases/<slug_with_underscores>.py, else None."""
    if slug in HIDDEN_CASE_GENERATORS:
        return HIDDEN_CASE_GENERATORS[slug]
    path = directory / f"{slug.replace('-', '_')}.py"
    if not path.is_file():
        return None
    spec = importlib.util.spec_from_file_location(f"hidden_cases_{slug.replace('-', '_')}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    oracle = getattr(module, "hidden_cases", None)
    if not callable(oracle):
        raise SystemExit(f"{path.relative_to(ROOT)} must define hidden_cases(challenge_id, public_inputs, rng)")

    def generate(challenge_id: str, public_inputs: list[dict], rng: secrets.SystemRandom) -> list[dict]:
        cases = _finish_cases(list(oracle(challenge_id, public_inputs, rng)), public_inputs)
        if not cases:
            raise SystemExit(f"{path.relative_to(ROOT)} drew no private cases for {challenge_id}")
        return cases

    return generate


def pack_challenges(pack: dict) -> list[dict]:
    """A region's quests then its boss; a problem set (`problemSet`) has quests only."""
    return [*pack.get("quests", []), *([pack["boss"]] if "boss" in pack else [])]


def server_packs() -> list[dict]:
    return [json.loads(path.read_text()) for path in sorted(SERVER_DIR.glob("*.json"))]


def server_pack(slug: str) -> dict:
    for pack in server_packs():
        if pack["slug"] == slug:
            return pack
    raise SystemExit(f"no server pack {slug}")


def generated_pack(slug: str = FOREST_SLUG) -> dict:
    """Public Run cases (also the animation replay) plus freshly drawn private Submit cases, for one region."""
    public_server = server_pack(slug)
    generator = hidden_case_generator(slug)
    if generator is None:
        raise SystemExit(f"no hidden-case generator for {slug}; add scripts/hidden_cases/{slug.replace('-', '_')}.py")
    pack = skeleton_pack(public_server)
    public_runs = {challenge["id"]: challenge["tests"]["run"] for challenge in pack_challenges(public_server)}
    public_replay = {challenge["id"]: challenge["tests"].get("replayCaseId") for challenge in pack_challenges(public_server)}
    rng = secrets.SystemRandom()
    for challenge in pack["challenges"]:
        run_cases = [{"id": case["id"], "input": case["input"], "expected": case["expected"]} for case in public_runs[challenge["id"]]]
        replay = public_replay[challenge["id"]]
        challenge["tests"] = {
            "run": run_cases,
            "submit": [*run_cases, *generator(challenge["id"], [case["input"] for case in run_cases], rng)],
            # Replay details are returned to the browser, so the replay must be a public case: the server pack's
            # replayCaseId (the last Run case in the older regions; the card example, the first, in Hashbury errands).
            "replayCaseId": replay if replay in {case["id"] for case in run_cases} else run_cases[-1]["id"],
        }
    return pack


def generated_bundle() -> dict:
    """Every region in content/server, one complete private pack each."""
    return {"schemaVersion": BUNDLE_SCHEMA, "packs": [generated_pack(pack["slug"]) for pack in server_packs()]}


def skeleton_pack(public_server: dict) -> dict:
    challenges = pack_challenges(public_server)
    return {
        "schemaVersion": PACK_SCHEMA,
        "slug": public_server["slug"],
        "runtime": {
            "timeLimitMs": public_server["runtime"]["timeLimitMs"],
            "timelineEventCap": public_server["runtime"]["timelineEventCap"],
            # The modules player code may import (runner/quest_runner.py SAFE_MODULES); most packs allow none.
            **({"importsAllowed": public_server["runtime"]["importsAllowed"]} if public_server["runtime"].get("importsAllowed") else {}),
        },
        "challenges": [
            {
                "id": challenge["id"],
                "entrypoint": challenge["entrypoint"],
                "budget": challenge.get("budget", {}),
                # The grading contract (comparator, round trip, source rules) travels with the hidden tests: the
                # runner reads it from its own pack, never from the request. The public signature tells it where a
                # tuple is the promised return type (`-> tuple[int, int]`); JSON can't.
                **({"grading": challenge["grading"]} if "grading" in challenge else {}),
                **({"signature": challenge["signature"]} if "signature" in challenge else {}),
                "tests": {"run": [], "submit": [], "replayCaseId": "REPLACE_WITH_A_PRIVATE_SUBMIT_CASE_ID"},
            }
            for challenge in challenges
        ],
    }


def write_pack_dir(directory: Path, packs: list[dict]) -> str:
    """One gzipped v1 pack per region. Refuses to overwrite; files are owner-only (the image build widens them)."""
    directory.mkdir(parents=True, exist_ok=True)
    written = []
    for pack in packs:
        validate_private_bundle(pack)  # fail before anything is written
        path = directory / f"{pack['slug']}{PACK_FILE_SUFFIX}"
        data = check_region_size(pack)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        load_private_packs(path)
        private = sum(len(c["tests"]["submit"]) - len(c["tests"]["run"]) for c in pack["challenges"])
        written.append(f"{pack['slug']}: {len(data)} bytes, {private} private cases")
    return f"wrote {len(written)} region pack(s) to {directory} ({'; '.join(written)}); contents not printed"


def skeleton() -> dict:
    return {"schemaVersion": BUNDLE_SCHEMA, "packs": [skeleton_pack(pack) for pack in server_packs()]}


def main() -> int:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    generate = sub.add_parser("generate", help="write a case-free skeleton; add rotated private cases out of band")
    generate.add_argument("path", type=Path)
    generate_cases = sub.add_parser("generate-cases", help="write a complete pack with freshly drawn private Submit cases (never commit or print it)")
    generate_cases.add_argument("path", type=Path)
    generate_dir = sub.add_parser("generate-cases-dir", help="write one gzipped pack per region (<slug>.json.gz) with fresh private cases; used by Cloud Build")
    generate_dir.add_argument("dir", type=Path)
    split = sub.add_parser("split-bundle", help="write one gzipped pack per region from an existing bundle (CI uses the public-only fixture)")
    split.add_argument("bundle", type=Path)
    split.add_argument("dir", type=Path)
    validate = sub.add_parser("validate", help="validate a completed private pack")
    validate.add_argument("path", type=Path)
    args = parser.parse_args()

    if args.command in ("generate-cases-dir", "split-bundle"):
        packs = generated_bundle()["packs"] if args.command == "generate-cases-dir" else list(load_private_packs(args.bundle.expanduser().resolve()).values())
        print(write_pack_dir(args.dir.expanduser().resolve(), packs))
        return 0

    if args.command in ("generate", "generate-cases"):
        path = args.path.expanduser().resolve()
        if path.exists():
            raise SystemExit(f"refusing to overwrite {path}")
        path.parent.mkdir(parents=True, exist_ok=True)
        if args.command == "generate":
            path.write_text(json.dumps(skeleton(), indent=2) + "\n")
            print(f"wrote case-free skeleton to {path}")
            return 0
        bundle = generated_bundle()
        validate_private_bundle(bundle)  # fail before anything is written
        # Owner-only permissions: the file holds the hidden answers.
        # Minified and gzipped (local runs and the e2e servers). The runner reads both gzip and plain JSON.
        for pack in bundle["packs"]:
            check_region_size(pack)
        data = gzip.compress(json.dumps(bundle, separators=(",", ":")).encode("utf-8"), mtime=0)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        load_private_packs(path)
        counts = ", ".join(f"{c['id']}: {len(c['tests']['submit']) - len(c['tests']['run'])} private" for pack in bundle["packs"] for c in pack["challenges"])
        print(f"wrote validated private pack to {path} ({len(data)} bytes gzipped; {counts}); contents not printed")
        return 0

    load_private_packs(args.path.expanduser().resolve())
    print("private pack is valid")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
