#!/usr/bin/env python3
"""Build the Forest of Patience LeetCode ladder's public teaching data from REAL execution.

Writes content/teaching/forest-of-patience.json (intros, worked-example frames, Notebook prose, payoffs) and
content/teaching/forest-of-patience-cards.json (the combat-log / Notebook question cards).

The worked examples trace the pack's own reference solutions (Pip, Ulla's ledger, Mallow) under sys.settrace, plus one
deliberately forgetful Tribonacci (Ulla without her ledger, defined below: a teaching contrast, never a reference).
Only an allowlist reaches the JSON: call-tree arguments/returns/repeat-and-ledger flags, chalk marks, costs and
caption numbers. No program source is copied; the script asserts that before writing.
Usage: python3 scripts/build_forest_teaching.py   (scripts/verify_forest_teaching.py re-checks the output)
"""
from __future__ import annotations

import copy
import itertools
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACK = json.loads((ROOT / "content/server/forest-of-patience-climbing-stairs.json").read_text())
QUESTS = {q["id"]: q for q in PACK["quests"]}
PIP, ULLA, MALLOW = "patience-pip-nests", "patience-ulla-moths", "patience-mallow-thorns"
FILENAME = "<forest-teaching>"

# Ulla without her ledger: the slow contrast the worked example shows first (and what Submit stops).
FORGETFUL = """class Solution:
    def tribonacci(self, n):
        if n == 0:
            return 0
        if n <= 2:
            return 1
        return self.tribonacci(n - 1) + self.tribonacci(n - 2) + self.tribonacci(n - 3)
"""


def load(source: str):
    env: dict = {}
    exec(compile(source, FILENAME, "exec"), env)
    return env["Solution"]()


def snap(frame) -> dict:
    return copy.deepcopy({k: v for k, v in dict(frame.f_locals).items() if k != "self" and not callable(v)})


def trace_calls(fn, arg, names: set[str], argname: str):
    """Call tree of the functions named in `names`: nodes (arg, return value, parent) in call order."""
    events, stack, ids, counter = [], [], {}, itertools.count()

    def local(frame, event, value):
        if event == "return":
            events.append({"ev": "return", "id": ids[id(frame)], "value": value, "locals": snap(frame)})
            stack.pop()
        return local

    def glob(frame, event, value):
        if event == "call" and frame.f_code.co_filename == FILENAME and frame.f_code.co_name in names:
            nid = next(counter)
            ids[id(frame)] = nid
            events.append({"ev": "call", "id": nid, "parent": stack[-1] if stack else None, "depth": len(stack), "arg": frame.f_locals[argname], "locals": snap(frame)})
            stack.append(nid)
            return local
        return None

    sys.settrace(glob)
    try:
        result = fn(arg)
    finally:
        sys.settrace(None)
    nodes, order = {}, []
    for e in events:
        if e["ev"] == "call":
            nodes[e["id"]] = {"id": e["id"], "parent": e["parent"], "depth": e["depth"], "arg": e["arg"], "value": None, "kids": []}
            if e["parent"] is not None:
                nodes[e["parent"]]["kids"].append(e["id"])
            order.append({"op": "call", "id": e["id"]})
        else:
            nodes[e["id"]]["value"] = e["value"]
            order.append({"op": "return", "id": e["id"], "value": e["value"]})
    return result, nodes, order, events


def count_calls(fn, arg, names: set[str]) -> int:
    calls = [0]

    def glob(frame, event, value):
        if event == "call" and frame.f_code.co_filename == FILENAME and frame.f_code.co_name in names:
            calls[0] += 1
        return None

    sys.settrace(glob)
    try:
        fn(arg)
    finally:
        sys.settrace(None)
    return calls[0]


def trace_lines(fn, arg, source: str):
    lines = source.splitlines()
    events = []

    def local(frame, event, value):
        if event == "line":
            events.append({"ev": "line", "text": lines[frame.f_lineno - 1].strip(), "locals": snap(frame)})
        elif event == "return":
            events.append({"ev": "return", "value": value, "locals": snap(frame)})
        return local

    def glob(frame, event, value):
        return local if event == "call" and frame.f_code.co_filename == FILENAME else None

    sys.settrace(glob)
    try:
        result = fn(arg)
    finally:
        sys.settrace(None)
    return result, events


# ---------------------------------------------------------------- story rules, simulated (not the formulas)
def nests_story(month: int) -> int:
    born = []
    for k in range(1, month + 1):
        if k == 1:
            born.append(1)
            continue
        born += [k] * sum(1 for b in born if b <= k - 2)
    return len(born)


def moths_story(night: int) -> int:
    arrivals = [0] * (night + 1)
    if night >= 1:
        arrivals[1] = 1
    for k in range(2, night + 1):
        # every moth brings one friend on each of the 3 nights after it arrives
        arrivals[k] = sum(arrivals[a] for a in range(max(1, k - 3), k))
    return arrivals[night]


def all_climbs(cost):
    climbs = []

    def walk(pos, path, pricks):
        if pos == len(cost):
            climbs.append((path, pricks))
            return
        if pos > len(cost):
            return
        for move in (1, 2):
            walk(pos + move, path + [pos + move], pricks + cost[pos])
    for start in (0, 1):
        walk(start, [start], 0)
    return sorted(climbs, key=lambda c: c[1])


NESTS = [nests_story(m) for m in range(7)]
MOTHS = [moths_story(n) for n in range(8)]
assert NESTS == [0, 1, 1, 2, 3, 5, 8] and MOTHS[:7] == [0, 1, 1, 2, 4, 7, 13]


# ---------------------------------------------------------------- traced worked examples
def idx_return(order, nid):
    return next(i for i, o in enumerate(order) if o["op"] == "return" and o["id"] == nid) + 1


def idx_call(order, nid):
    return next(i for i, o in enumerate(order) if o["op"] == "call" and o["id"] == nid) + 1


def calls_at(order, upto):
    return sum(1 for o in order[:upto] if o["op"] == "call")


def waiting(order, upto, nodes, label):
    open_ = []
    for o in order[:upto]:
        if o["op"] == "call":
            open_.append(o["id"])
        else:
            open_.remove(o["id"])
    return [label(nodes[i]["arg"]) for i in open_]


def public_nodes(nodes, extra=()):
    return [{k: n[k] for k in ("id", "parent", "depth", "arg", "value", "kids", *extra) if k in n} for n in nodes.values()]


def public_order(order):
    return [{"op": o["op"], "id": o["id"], **({"value": o["value"]} if o["op"] == "return" else {})} for o in order]


# Pip · fib(4) with the reference (plain recursion)
pip = load(QUESTS[PIP]["solution"]["code"])
p_res, pn, po, _ = trace_calls(pip.fib, 4, {"fib"}, "n")
assert p_res == 3 == NESTS[4]
root = next(n for n in pn.values() if n["parent"] is None)
kid = lambda n, arg: next(pn[k] for k in n["kids"] if pn[k]["arg"] == arg)
m3, m2a = kid(root, 3), kid(root, 2)
m2b = kid(m3, 2)
vals = lambda n: [pn[k]["value"] for k in n["kids"]]
plus = lambda n: " + ".join(map(str, vals(n)))
one, zero = pn[m2b["kids"][0]], pn[m2b["kids"][1]]
pip_spec = [
    (1, "Pip's question: month 4", f"How many nests are in the oak in month {root['arg']}? Pip can't see month 4 yet. She knows it is every nest from month 3, plus one new nest for each nest that was there in month 2.", f"fib({root['arg']}) = fib(3) + fib(2)"),
    (2, "Ask a smaller question first", "Month 4 waits. First ask: how many nests in month 3?", "fib(3) = fib(2) + fib(1)"),
    (3, "Smaller again", "Month 3 waits too. It asks about month 2.", "fib(2) = fib(1) + fib(0)"),
    (idx_return(po, one["id"]), "Month 1 answers by itself", f"Month 1: Pip and her mate just built their nest. That is {one['value']} nest. No more asking needed.", f"fib(1) returns {one['value']}"),
    (idx_return(po, zero["id"]), "Month 0 answers by itself", f"Month 0: the oak is empty. {zero['value']} nests.", f"fib(0) returns {zero['value']}"),
    (idx_return(po, m2b["id"]), "The answer climbs up", f"Month 2 = {plus(m2b)} = {m2b['value']} nest. It hands that answer up to month 3.", f"fib(2) = {plus(m2b)} = {m2b['value']}"),
    (idx_return(po, kid(m3, 1)["id"]), "Month 3's other question", f"Month 3 also needs month 1: {kid(m3, 1)['value']} nest.", f"fib(1) returns {kid(m3, 1)['value']}"),
    (idx_return(po, m3["id"]), "Month 3 is done", f"Month 3 = {plus(m3)} = {m3['value']} nests. Back up to month 4.", f"fib(3) = {plus(m3)} = {m3['value']}"),
    (idx_call(po, m2a["id"]), "Month 4's second question", "Now month 4 asks about month 2.", "fib(2) = fib(1) + fib(0)"),
    (idx_return(po, m2a["id"]), "Same split, same answer", f"Month 2 splits into month 1 ({vals(m2a)[0]}) and month 0 ({vals(m2a)[1]}) again: {plus(m2a)} = {m2a['value']}.", f"fib(2) = {plus(m2a)} = {m2a['value']}"),
    (idx_return(po, root["id"]), f"Return {root['value']}", f"Month 4 = {plus(root)} = {root['value']} nests. That's the answer: a number.", f"return {root['value']}"),
    (len(po), "Why it works", f"Every question split into two smaller ones until months 1 and 0 answered by themselves. That is recursion. {len(pn)} questions asked in all.", f"fib({root['arg']}) == {root['value']}"),
]
pip_nodes, pip_order = public_nodes(pn), public_order(po)
pip_frames, prev = [], 0
for upto, title, caption, code in pip_spec:
    pip_frames.append({"title": title, "caption": caption, "state": {}, "visual": {
        "kind": "forest-tree", "unit": "month", "mode": "plain", "nodes": pip_nodes, "order": pip_order, "upto": upto, "prevUpto": prev,
        "slots": [f"questions asked: {calls_at(po, upto)}", "waiting: " + (", ".join(waiting(po, upto, pn, lambda a: f"month {a}")) or "nobody")], "code": code}})
    prev = upto

# Ulla · tribonacci(5): forgetful first, then the reference with its ledger
forgetful = load(FORGETFUL)
f_res, fn, fo, _ = trace_calls(forgetful.tribonacci, 5, {"tribonacci"}, "n")
done = set()
for o in fo:
    node = fn[o["id"]]
    if o["op"] == "call":
        node["repeat"] = node["arg"] in done
    else:
        done.add(node["arg"])
ulla = load(QUESTS[ULLA]["solution"]["code"])
l_res, ln, lo, l_events = trace_calls(ulla.tribonacci, 5, {"night"}, "k")
assert f_res == l_res == 7 == MOTHS[5]
call_ev = {e["id"]: e for e in l_events if e["ev"] == "call"}
ret_ev = {e["id"]: e for e in l_events if e["ev"] == "return"}
for nid, node in ln.items():
    node["hit"] = node["arg"] in call_ev[nid]["locals"].get("ledger", {})
    node["ledger_after"] = ret_ev[nid]["locals"]["ledger"]
CC = {n: (count_calls(forgetful.tribonacci, n, {"tribonacci"}), count_calls(load(QUESTS[ULLA]["solution"]["code"]).tribonacci, n, {"night"})) for n in (5, 20)}
assert CC[20] == (128287, 55), CC  # Eric 2026-10-08: keep the night-20 comparison
froot = next(n for n in fn.values() if n["parent"] is None)
f4 = next(fn[k] for k in froot["kids"] if fn[k]["arg"] == 4)
f3b = next(fn[k] for k in froot["kids"] if fn[k]["arg"] == 3)
f2b = next(fn[k] for k in froot["kids"] if fn[k]["arg"] == 2)
fplus = lambda n, by: " + ".join(str(by[k]["value"]) for k in n["kids"])
frep = lambda upto: sum(1 for o in fo[:upto] if o["op"] == "call" and fn[o["id"]]["repeat"])
repeats = sum(1 for n in fn.values() if n["repeat"])
lroot = next(n for n in ln.values() if n["parent"] is None)
l4 = next(ln[k] for k in lroot["kids"] if ln[k]["arg"] == 4)
l3 = next(ln[k] for k in l4["kids"] if ln[k]["arg"] == 3)
l0 = next(ln[k] for k in l3["kids"] if ln[k]["arg"] == 0)
hits = sum(1 for n in ln.values() if n["hit"])


def ledger_at(upto):
    led = {}
    for o in lo[:upto]:
        if o["op"] == "return" and not ln[o["id"]]["hit"]:
            led = dict(ln[o["id"]]["ledger_after"])
    return {str(k): v for k, v in sorted(led.items())}


lhits = lambda upto: sum(1 for o in lo[:upto] if o["op"] == "return" and ln[o["id"]]["hit"])
forgetful_spec = [
    (1, "Forgetful Ulla: night 5", "Night 5's moths are the arrivals of nights 4, 3 and 2 added. Ulla asks all three.", "trib(5) = trib(4) + trib(3) + trib(2)"),
    (idx_return(fo, f4["id"]), f"Night 4 = {f4['value']}", f"Night 4 = {fplus(f4, fn)} = {f4['value']}. Inside it she already counted nights 2 and 1 twice (glowing red).", f"trib(4) = {fplus(f4, fn)} = {f4['value']}"),
    (idx_return(fo, f3b["id"]), "Night 3... again", f"She forgot night 3, so she counts the whole thing a second time: {f3b['value']}.", f"trib(3) = {fplus(f3b, fn)} = {f3b['value']}  (again)"),
    (len(fo), f"Return {froot['value']}", f"Night 2 again too: {f2b['value']}. Night 5 = {fplus(froot, fn)} = {froot['value']}. Right answer, lots of repeats.", f"return {froot['value']}"),
    (len(fo), "Counting the repeats", f"{len(fn)} counts, {repeats} of them repeats. For night 20 she would count {CC[20][0]:,} times.", f"{len(fn)} calls · {repeats} repeats"),
]
ledger_spec = [
    (1, "Now with the ledger", "Same question, but before counting a night Ulla looks it up in her ledger. The ledger is empty.", "ledger = {}  (empty)"),
    (idx_return(lo, l0["id"]), "Small nights, written down", f"Nights 2, 1 and 0 are known by heart: {', '.join(str(ln[k]['value']) for k in l3['kids'])}. Each one goes into the ledger.", "write night 2, night 1, night 0"),
    (idx_return(lo, l3["id"]), f"Night 3 = {l3['value']}", f"Night 3 = {fplus(l3, ln)} = {l3['value']}. Written down.", f"ledger[3] = {fplus(l3, ln)} = {l3['value']}"),
    (idx_return(lo, l4["id"]), "Night 4: from the ledger", f"Night 4 also needs nights 2 and 1. They are in the ledger, so no recounting: {fplus(l4, ln)} = {l4['value']}.", f"ledger[4] = {fplus(l4, ln)} = {l4['value']}"),
    (len(lo), f"Return {lroot['value']}", f"Night 5 needs nights 3 and 2: both in the ledger. {fplus(lroot, ln)} = {lroot['value']}. Same answer.", f"return {lroot['value']}"),
    (len(lo), "Why the ledger wins", f"{len(ln)} calls instead of {len(fn)}; {hits} answered from the ledger. For night 20: {CC[20][1]} calls instead of {CC[20][0]:,}. That is memoization.", f"{len(ln)} calls · {hits} from ledger"),
]
f_nodes, f_order = public_nodes(fn, ("repeat",)), public_order(fo)
l_nodes, l_order = public_nodes(ln, ("hit",)), public_order(lo)
ulla_frames, prev = [], 0
for upto, title, caption, code in forgetful_spec:
    ulla_frames.append({"title": title, "caption": caption, "state": {}, "visual": {
        "kind": "forest-tree", "unit": "night", "mode": "forgetful", "nodes": f_nodes, "order": f_order, "upto": upto, "prevUpto": prev,
        "slots": [f"counts so far: {calls_at(fo, upto)}", f"repeats: {frep(upto)}"], "code": code}})
    prev = upto
prev = 0
for upto, title, caption, code in ledger_spec:
    ulla_frames.append({"title": title, "caption": caption, "state": {}, "visual": {
        "kind": "forest-tree", "unit": "night", "mode": "ledger", "nodes": l_nodes, "order": l_order, "upto": upto, "prevUpto": prev,
        "slots": [f"counts so far: {calls_at(lo, upto)}", f"from ledger: {lhits(upto)}"], "code": code, "ledger": ledger_at(upto)}})
    prev = upto

# Mallow · minCostClimbingStairs([4, 9, 2]) with the reference (chalk marks = dp, bottom-up)
COST = [4, 9, 2]
mallow_src = QUESTS[MALLOW]["solution"]["code"]
m_res, m_events = trace_lines(load(mallow_src).minCostClimbingStairs, COST, mallow_src)
iters = []
for a, b in zip(m_events, m_events[1:]):
    if a["ev"] == "line" and a["text"].startswith("dp[i] = min(one, two)"):
        iters.append({"i": a["locals"]["i"], "one": a["locals"]["one"], "two": a["locals"]["two"], "before": a["locals"]["dp"][:], "after": b["locals"]["dp"][:]})
init = next(e["locals"]["dp"] for e in m_events if e["ev"] == "line" and "dp" in e["locals"])
assert m_res == 6 and len(iters) == 2 and init == [0, 0, 0, 0]
climbs = all_climbs(COST)
assert [c for _, c in climbs] == [6, 9, 11, 13, 15] and climbs[0][1] == m_res
final = iters[-1]["after"]
route, pos = [], len(COST)
while pos > 1:
    up1, up2 = final[pos - 1] + COST[pos - 1], final[pos - 2] + COST[pos - 2]
    pos = pos - 1 if up1 < up2 else pos - 2
    route.append(pos)
route = list(reversed(route)) + [len(COST)]
assert route == [0, 2, 3]
it2, it3 = iters
mallow_frames = [
    {"title": "Mallow's chalk", "caption": f"cost = {COST}. Mallow will chalk one number on each step: the fewest pricks needed to stand on it.", "chalk": [None] * 4, "code": f"cost = {COST}"},
    {"title": "Start for free", "caption": "You may start on step 0 or step 1, so standing there costs nothing yet: chalk 0 and 0.", "chalk": [init[0], init[1], None, None], "code": "steps 0 and 1: 0 pricks"},
    {"title": "Step 2: two ways in", "caption": f"Come from step 1: {it2['before'][1]} + {COST[1]} = {it2['one']}. Come from step 0: {it2['before'][0]} + {COST[0]} = {it2['two']}. Keep the smaller: {it2['after'][2]}.",
     "chalk": it2["after"][:3] + [None], "i": 2, "one": it2["one"], "two": it2["two"], "code": f"step 2 = min({it2['one']}, {it2['two']}) = {it2['after'][2]}"},
    {"title": "The landing", "caption": f"Come from step 2: {it3['before'][2]} + {COST[2]} = {it3['one']}. Come from step 1: {it3['before'][1]} + {COST[1]} = {it3['two']}. Keep the smaller: {it3['after'][3]}.",
     "chalk": it3["after"], "i": 3, "one": it3["one"], "two": it3["two"], "code": f"landing = min({it3['one']}, {it3['two']}) = {it3['after'][3]}"},
    {"title": f"Return {m_res}", "caption": f"The landing reads {m_res}. Read back down: it came from step 2, and step 2 came from step 0. Climb: step 0, step 2, landing.", "chalk": it3["after"], "route": route, "code": f"return {m_res}"},
    {"title": "Why it works", "caption": "Each mark only needed the two marks below it. Bramblehorn's staircase upstairs works the same way, but he will want a count, not a price.",
     "chalk": it3["after"], "route": route, "code": f"{len(climbs)} climbs exist; cheapest = {climbs[0][1]}"},
]
mallow_out = []
for f in mallow_frames:
    shown = ["·" if v is None else str(v) for v in f["chalk"]]
    visual = {"kind": "forest-stairs", "cost": COST, "chalk": f["chalk"], "slots": [f"cost = {COST}", "chalk = [" + ", ".join(shown) + "]"], "code": f["code"]}
    for key in ("i", "one", "two", "route"):
        if key in f:
            visual[key] = f[key]
    mallow_out.append({"title": f["title"], "caption": f["caption"], "state": {}, "visual": visual})


def finish(frames, result):
    for i, frame in enumerate(frames):
        frame["final"] = i == len(frames) - 1
        if frame["final"]:
            frame["resultText"] = repr(result)
    return frames


def intro(actor, beats):
    return [{"caption": cap, "ms": ms, "visual": {"kind": "forest-intro", "actor": actor, "action": action}} for action, ms, cap in beats]


def case(call, inp, result, frames):
    return {"label": f"{call} → {result!r}", "input": inp, "call": call, "result": result, "resultText": repr(result), "resultType": type(result).__name__, "frames": finish(frames, result)}


# ---------------------------------------------------------------- the lessons (approved mockup copy; Pip re-told in nests)
lessons = [
    {
        "id": PIP,
        "hook": "“I don't need names, ranger. I need how many nests.”",
        "goal": "Count the nests in Pip's oak in month n. Each nest holds one squirrel pair.",
        "rules": [
            "Month 0: the oak is empty, 0 nests. Month 1: Pip and her mate build the first nest, 1 nest.",
            "Two months after a pair moves in, it raises a baby pair, and the baby pair builds its own nest. Then one more every month.",
            "Squirrels never leave. Return the number of nests in month n, from 0 to 30.",
        ],
        "notebook": [
            "Pip's nests\nSquirrels everywhere. Grandmother Pip's family has outgrown the old oak, and she is dragging twigs for new nests. “I don't need names, ranger. I need how many.” One nest holds one squirrel pair.",
            "Your goal\nCount how many nests are in Pip's oak in month n. Return a number.",
            "The rules\n• Month 0: nobody lives there yet. 0 nests.\n• Month 1: Pip and her mate build the first nest. 1 nest.\n• Two months after a pair moves in, it raises its first baby pair, and the baby pair builds its own nest. After that it raises one new pair every month.\n• Squirrels never leave the oak.",
            "So the nests in month n are every nest from last month, plus one new nest for every nest that was already there two months ago.",
            "Tiny example\nmonth:  " + "  ".join(str(m) for m in range(7)) + "\nnests:  " + "  ".join(str(v) for v in NESTS) + f"\nMonth 4 = {NESTS[4]} nests: month 3's {NESTS[3]} nests, plus {NESTS[2]} new nest from the {NESTS[2]} nest that was there in month 2. Not 4: the pair born in month 3 is too young to raise babies yet.",
            "The contract\nclass Solution: def fib(self, n: int) -> int\nn is the month number, 0 <= n <= 30. Return the number of nests in month n as an int. fib(0) = 0 and fib(1) = 1. Plain recursion is fast enough for n up to 30.",
            "LeetCode 509 · Fibonacci Number · reference only, our own wording.",
        ],
        "technique": "Recursion: answer by itself for months 0 and 1, otherwise ask the smaller months n - 1 and n - 2 and add their answers.",
        "story": intro("pip", [
            ("wren", 3200, "Ranger Wren gives you her last Heartwood Seed. Carry it to the shrine."),
            ("approach", 3000, "The only road to the shrine passes Pip's oak. It is full of squirrels."),
            ("chatter", 3400, "Pip's grandchildren all chatter at once. The youngest covers its ears."),
            ("protect", 3000, "Grandmother Pip steps in front of them. “One voice at a time, please.”"),
            ("twigs", 3600, "“I'm building nests, ranger. One nest per pair. I don't need names. I need how many.”"),
            ("month01", 3400, "Month 0: the oak is empty. Month 1: Pip and her mate build the first nest. 1 nest."),
            ("babies", 4000, "Two months after a pair moves in, it raises a baby pair with its own nest. Then one more every month."),
            ("stay", 3600, "Nobody ever leaves. Months 0 to 6: " + ", ".join(map(str, NESTS)) + " nests."),
            ("why", 3800, f"Month 4 = month 3's {NESTS[3]} nests + {NESTS[2]} new nest (from the {NESTS[2]} nest of month 2) = {NESTS[4]}."),
            ("ask", 3000, "Your job: given a month n, return how many nests are in the oak."),
        ]),
        "examples": [case("fib(4)", {"n": 4}, p_res, pip_frames)],
        "success": "Pip counts the nests twice, then sighs. “Fine. Your count is right.” She points up the trail. “The ledger! Ulla writes everything down. Tell her Pip sent you.”",
        "reference": "LeetCode 509 · Fibonacci Number",
        "frameMs": 5200,
        "picture": {"kind": "forest-intro", "actor": "pip", "action": "why"},
    },
    {
        "id": ULLA,
        "hook": "“I forget things, ranger. My ledger doesn't.”",
        "goal": "Count how many new moths arrive on night n.",
        "rules": [
            "Night 0 is dark: 0 moths. Night 1: Ulla lights her lantern and 1 moth arrives.",
            "Every moth brings one new friend on each of the 3 nights after it arrives, then stops.",
            "Keep a ledger: look a night up before counting it, write it down after. Return the moths of night n, from 0 to 37.",
        ],
        "notebook": [
            "Ulla's lantern moths\nUlla swoops down, bonks a branch and loses her spectacles. She forgets things, and she's proud of it. To light the dark path to Mallow, she needs to know how many lantern moths will come on night n.",
            "Your goal\nCount how many moths arrive on night n. Return a number.",
            "The rules\n• Night 0: dark, no moths. 0.\n• Night 1: Ulla lights her lantern and one moth arrives.\n• Every moth brings exactly one new friend on each of the 3 nights after it arrives. Then it stops bringing friends.",
            "So tonight's arrivals are one friend for each moth that arrived 1, 2 or 3 nights ago: the last three nights added.",
            "Tiny example\nnight:  " + "  ".join(str(n) for n in range(7)) + "\nmoths:  " + "  ".join(str(v) for v in MOTHS[:7]) + f"\nNight 4 = {MOTHS[3]} + {MOTHS[2]} + {MOTHS[1]} = {MOTHS[4]}: friends of the moths from nights 3, 2 and 1.",
            f"Ulla's ledger\nUlla forgets, so a plain count asks about the same night thousands of times: {CC[20][0]:,} counts for night 20. Keep a ledger, called a memo in code: look a night up before counting it, and write the answer down after. With the ledger, night 20 takes {CC[20][1]} counts. Slow counting fails Submit with a “too much repeated work” message.",
            "The contract\nclass Solution: def tribonacci(self, n: int) -> int\nn is the night number, 0 <= n <= 37. Return the number of moths arriving on night n as an int. Nights 0, 1, 2 give 0, 1, 1.",
            "LeetCode 1137 · N-th Tribonacci Number · reference only, our own wording.",
        ],
        "technique": "Memoization: look a night up in the ledger before counting it, and write the answer down after.",
        "story": intro("ulla", [
            ("swoop", 3000, "Pip sent you to Ulla, keeper of the forest ledger. She swoops down..."),
            ("bonk", 3000, "...bonks a branch, and loses her spectacles."),
            ("proud", 3400, "“Meant to do that. I forget things, ranger. I'm rather proud of it.”"),
            ("dark", 3200, "“The way to Mallow is dark. I light it with lantern moths.”"),
            ("night1", 3400, "Night 0 is dark: no moths. Night 1: Ulla lights her lantern and one moth arrives."),
            ("friends", 4000, "Every moth brings one new friend on each of the 3 nights after it arrives. Then it stops."),
            ("add", 3800, f"So tonight's arrivals = the last 3 nights added. Night 4: {MOTHS[3]} + {MOTHS[2]} + {MOTHS[1]} = {MOTHS[4]}."),
            ("forget", 3400, "But Ulla forgets. She counts night 3... then counts night 3 again... and again."),
            ("ledger", 3800, "Her ledger fixes it: look the night up first. Count only if it's missing, then write it down."),
            ("ask", 3000, "Your job: given a night n, return how many moths arrive that night."),
        ]),
        "examples": [case("tribonacci(5)", {"n": 5}, l_res, ulla_frames)],
        "success": "Ulla writes the count in her ledger with an enormous flourish. “Follow the moths. They'll take you to Mallow. He taught me everything I've forgotten.”",
        "reference": "LeetCode 1137 · N-th Tribonacci Number",
        "frameMs": 5200,
        "picture": {"kind": "forest-intro", "actor": "ulla", "action": "add"},
    },
    {
        "id": MALLOW,
        "hook": "“That Seed must arrive unbruised.”",
        "goal": "Find the cheapest way up Mallow's thorny steps.",
        "rules": [
            "Start on step 0 or step 1 for free. Pushing off step i costs cost[i] pricks.",
            "Each move goes up 1 or 2 steps, never down. Finish on the landing just past the last step.",
            "Return the fewest total pricks as a number, not the route. Up to 500 steps.",
        ],
        "notebook": [
            "Mallow's thorn steps\nBlind old Mallow catches a falling stone without looking, then points up at the root steps under the shrine. They are full of thorns, and the Seed has to arrive unbruised.",
            "Your goal\nFind the fewest thorn pricks needed to reach the landing above the steps. Return a number, not the route.",
            "The rules\n• Start on step 0 or step 1.\n• Pushing off step i costs cost[i] pricks.\n• Each move goes up 1 or 2 steps. Never down.\n• Finish on the landing just above the last step.",
            "Tiny example\ncost = [4, 9, 2]: step 0 has 4 thorns, step 1 has 9, step 2 has 2, then the landing.\n" + "\n".join(
                f"• {', '.join('landing' if x == len(COST) else f'step {x}' for x in path)}: {' + '.join(str(COST[x]) for x in path[:-1])} = {pricks}" + ("  (cheapest)" if k == 0 else "")
                for k, (path, pricks) in enumerate(climbs)) + f"\nThere are {len(climbs)} possible climbs. Return {climbs[0][1]}. Starting on step 1 and jumping straight up uses fewer moves but costs {COST[1]}.",
            "Mallow's chalk\nMark each step once with the fewest pricks needed to stand on it. Each mark only needs the two marks below it. Trying every climb again and again from the top is too much repeated work on a long staircase and fails Submit.",
            "The contract\nclass Solution: def minCostClimbingStairs(self, cost: list[int]) -> int\ncost[i] is the thorns on step i; 2 <= len(cost) <= 500 (LeetCode allows 1000), 0 <= cost[i] <= 999. Return the fewest total pricks to reach the landing as an int.",
            "LeetCode 746 · Min Cost Climbing Stairs · reference only, our own wording.",
        ],
        "technique": "Build each answer from the two below it: the cheapest way onto step i came from step i - 1 or step i - 2.",
        "story": intro("mallow", [
            ("arrive", 3200, "Ulla's moths lead you down under the shrine, to her old teacher Mallow."),
            ("catch", 3000, "A stone falls. Blind old Mallow catches it without looking."),
            ("steps", 3800, "“Root steps up to the shrine. Full of thorns. That Seed must arrive unbruised.”"),
            ("start", 3200, "You may start on step 0 or step 1. Mallow's tunnel opens beside both."),
            ("push", 3800, "Pushing off a step costs its thorns in pricks. Each move goes up 1 or 2 steps."),
            ("landing", 3000, "You finish on the landing just above the last step."),
            ("cheap", 3600, f"Steps [4, 9, 2]: step 0, step 2, landing costs 4 + 2 = {climbs[0][1]} pricks."),
            ("nearmiss", 3600, f"Start on step 1 and jump straight up? {COST[1]} pricks. Fewer moves, more thorns."),
            ("chalk", 3200, "Mallow hands you his chalk. “Mark each step. I can't see, but I can count.”"),
            ("ask", 3200, "Your job: return the fewest pricks to reach the landing. A number, not the route."),
        ]),
        "examples": [case("minCostClimbingStairs([4, 9, 2])", {"cost": COST}, m_res, mallow_out)],
        "success": "Mallow tucks the chalk behind his ear. “Six. The Seed won't feel a thing.” He points up. “Above the landing is Bramblehorn's staircase. He'll want a count, not a price.”",
        "reference": "LeetCode 746 · Min Cost Climbing Stairs",
        "frameMs": 5200,
        "picture": {"kind": "forest-intro", "actor": "mallow", "action": "cheap"},
    },
]

# ---------------------------------------------------------------- question cards (one source: combat log + Notebook)
cards = {
    PIP: {
        "plain": "Count the nests in Pip's oak in month `n`. Each nest holds one squirrel pair.",
        "steps": [
            "Month 0: the oak is empty, so 0 nests.",
            "Month 1: Pip and her mate build the first nest, so 1 nest.",
            "From month 2 on: every nest from last month is still there, because nobody leaves. Add one new nest for every nest that was already there two months ago. Only those pairs are old enough to raise a baby pair, and each baby pair builds its own nest.",
            "So each month = last month + the month before it. In code: `fib(n) = fib(n - 1) + fib(n - 2)`.",
        ],
        "inputs": ["`n`: the month number, an int from 0 to 30."],
        "output": "One int: how many nests are in the oak that month. Count nests, one per pair, not single squirrels.",
        "why": f"Months 0 to 4 go {', '.join(map(str, NESTS[:5]))}. Month 4 = month 3's {NESTS[3]} nests + {NESTS[2]} new nest, built by the baby pair of the {NESTS[2]} nest that was there in month 2. That makes {NESTS[4]}.",
    },
    ULLA: {
        "plain": "Count how many new moths arrive on night `n`.",
        "steps": [
            "Night 0: dark, so 0 moths. Night 1: Ulla's lantern draws 1 moth. Night 2: that moth brings 1 friend, so 1.",
            "Every moth brings one friend on each of the 3 nights after it arrives. So tonight's new moths = the last three nights added.",
            "In code: `T(n) = T(n - 1) + T(n - 2) + T(n - 3)`.",
            "Ulla forgets, so keep a ledger. In code this is called a memo: write each night's answer down once, then look it up next time. Counting the same nights again and again is too slow and fails Submit.",
        ],
        "inputs": ["`n`: the night number, an int from 0 to 37."],
        "output": "One int: the moths that arrive on that one night, not the total already in the sky.",
        "why": f"Nights 0 to 4 go {', '.join(map(str, MOTHS[:5]))}. Night 4 = night 3's {MOTHS[3]} + night 2's {MOTHS[2]} + night 1's {MOTHS[1]} = {MOTHS[4]}.",
    },
    MALLOW: {
        "plain": "Find the cheapest way up Mallow's thorny steps.",
        "steps": [
            "`cost` is a list with one number per step: `cost[i]` is how many thorns are on step `i`.",
            "You may start on step 0 or step 1. Standing there is free.",
            "Stepping off step `i` pricks you `cost[i]` times. Each move goes up 1 or 2 steps, never down.",
            "You're done when you reach the landing just past the last step. Add up the pricks and return the smallest total. Chalk each step's cheapest total once and reuse it: trying every climb again and again fails Submit.",
        ],
        "inputs": ["`cost`: a list of ints, 2 to 500 steps, each with 0 to 999 thorns."],
        "output": "One int: the fewest pricks to reach the landing. A number, not the route.",
        "why": f"Start on step 0 and step off it: {COST[0]} pricks. Land on step 2 and step off it: {COST[2]} pricks. Reach the landing: {COST[0]} + {COST[2]} = {m_res}. Starting on step 1 and jumping straight up costs {COST[1]}, which is more.",
    },
}

# ---------------------------------------------------------------- checks before writing
for lesson in lessons:
    q = QUESTS[lesson["id"]]
    total = sum(b["ms"] for b in lesson["story"])
    assert len(lesson["story"]) == 10 and 10_000 <= total <= 35_000 and all(1000 <= b["ms"] <= 8000 and len(b["caption"]) <= 120 for b in lesson["story"]), lesson["id"]
    # Card example = pack examples[0] = the first public Run case (Eric 2026-10-08).
    first = q["tests"]["run"][0]
    method = q["entrypoint"].split(".")[-1]
    assert q["problem"]["examples"][0]["input"] == f"{method}({list(first['input'].values())[0]})"
    card = cards[lesson["id"]]
    expected = first["expected"]
    nums = set(re.findall(r"\d+", card["why"]))
    assert str(expected) in nums, (lesson["id"], card["why"])
    assert card["why"].rstrip(".").endswith(str(expected)) or f"= {expected}" in card["why"] or f"makes {expected}" in card["why"], card["why"]
    for text in [card["plain"], card["output"], card["why"], *card["steps"], *card["inputs"]]:
        assert not re.search(r"[()\[\]]", re.sub(r"`[^`]*`", "", text)), (lesson["id"], text)
    assert 3 <= len(card["steps"]) <= 4
# Tools that are basically the answer are never named on a card; only what the statement itself teaches.
for card in cards.values():
    blob = json.dumps(card)
    for tool in ("min(", "min ", "lru_cache", "dict", "append", "range(", "self.", "sum("):
        assert tool not in blob, tool
encoded = json.dumps(lessons, indent=2, ensure_ascii=False) + "\n"
encoded_cards = json.dumps(cards, indent=2, ensure_ascii=False) + "\n"
for blob in (encoded, encoded_cards):
    flat = re.sub(r"\s+", "", blob)
    for q in QUESTS.values():
        for line in q["solution"]["code"].splitlines():
            line = line.strip()
            if len(line) > 12 and not line.startswith(("def ", "class ", "#")):
                assert line not in blob, line
        assert re.sub(r"\s+", "", q["solution"]["code"]) not in flat
    for line in FORGETFUL.splitlines():
        if len(line.strip()) > 12 and not line.strip().startswith(("def ", "class ")):
            assert line.strip() not in blob, line
    for forbidden in ('"solution":', '"source":', '"tests":', '"hidden":', '"code": "class'):
        assert forbidden not in blob, forbidden

out = ROOT / "content/teaching"
(out / "forest-of-patience.json").write_text(encoded)
(out / "forest-of-patience-cards.json").write_text(encoded_cards)
print(f"wrote 3 Forest lessons ({sum(len(e['frames']) for l in lessons for e in l['examples'])} traced frames) and 3 question cards; "
      f"night 20: {CC[20][0]:,} calls forgetful vs {CC[20][1]} with the ledger")
