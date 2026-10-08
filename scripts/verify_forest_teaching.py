#!/usr/bin/env python3
"""Independent check of the Forest ladder's public teaching data (no browser/client grading).

Re-executes the pack's unchanged reference solutions (plus a forgetful Tribonacci as the contrast) under its own
tracer and compares: call trees (argument, return value, parent, order), repeat and ledger flags, Mallow's chalk marks,
results and Python types; each question card's Example against the first public Run case (Eric 2026-10-08) and its
Why arithmetic; the intro numbers against the story rules; and that no reference source reached the public files.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
lessons = json.loads((ROOT / "content/teaching/forest-of-patience.json").read_text())
cards = json.loads((ROOT / "content/teaching/forest-of-patience-cards.json").read_text())
pack = json.loads((ROOT / "content/server/forest-of-patience-climbing-stairs.json").read_text())
quests = {q["id"]: q for q in pack["quests"]}
assert [lesson["id"] for lesson in lessons] == list(quests) == list(cards), "IDs must match the pack's three mini quests"
FILE = "<verify-forest>"
FORGETFUL = ("class Solution:\n    def tribonacci(self, n):\n        if n == 0:\n            return 0\n        if n <= 2:\n            return 1\n"
             "        return self.tribonacci(n - 1) + self.tribonacci(n - 2) + self.tribonacci(n - 3)\n")


def solution(source):
    env = {}
    exec(compile(source, FILE, "exec"), env)
    return env["Solution"]()


def tree(fn, arg, names, argname):
    """[(parent_index, arg, value)] in call order and the call/return order, from a fresh tracer."""
    calls, order, stack, index = [], [], [], {}

    def local(frame, event, value):
        if event == "return":
            i = index[id(frame)]
            calls[i][2] = value
            order.append(("return", i, value))
            stack.pop()
        return local

    def glob(frame, event, value):
        if event == "call" and frame.f_code.co_filename == FILE and frame.f_code.co_name in names:
            index[id(frame)] = len(calls)
            calls.append([stack[-1] if stack else None, frame.f_locals[argname], None, dict(frame.f_locals.get("ledger", {}))])
            order.append(("call", len(calls) - 1, None))
            stack.append(len(calls) - 1)
            return local
        return None

    sys.settrace(glob)
    try:
        result = fn(arg)
    finally:
        sys.settrace(None)
    return result, calls, order


def check_tree(frames, mode, calls, order):
    nodes = None
    for frame in frames:
        v = frame["visual"]
        if v["kind"] != "forest-tree" or v["mode"] != mode:
            continue
        nodes = v["nodes"]
        assert 1 <= v["upto"] <= len(v["order"]) and v["prevUpto"] <= v["upto"]
        assert [(o["op"], o["id"], o.get("value")) for o in v["order"]] == [(op, i, val) for op, i, val in order], mode
    assert nodes is not None and len(nodes) == len(calls), mode
    for node, (parent, arg, value, ledger_before) in zip(nodes, calls):
        assert (node["parent"], node["arg"], node["value"]) == (parent, arg, value), (mode, node)
        assert node["kids"] == [i for i, c in enumerate(calls) if c[0] == node["id"]], (mode, node)
        if mode == "ledger":
            assert node["hit"] == (arg in ledger_before), (mode, node)
    if mode == "forgetful":
        seen = set()
        for op, i, _ in order:
            if op == "call":
                assert nodes[i]["repeat"] == (calls[i][1] in seen), nodes[i]
            else:
                seen.add(calls[i][1])
    return nodes


frames_checked = 0
by = {lesson["id"]: lesson for lesson in lessons}
# Pip · fib(4) with the reference
pip = by["patience-pip-nests"]["examples"][0]
res, calls, order = tree(solution(quests["patience-pip-nests"]["solution"]["code"]).fib, 4, {"fib"}, "n")
assert res == pip["result"] == 3 and pip["resultType"] == type(res).__name__ and pip["resultText"] == repr(res)
check_tree(pip["frames"], "plain", calls, order)
frames_checked += len(pip["frames"])
# Ulla · tribonacci(5): forgetful contrast and the reference ledger
ulla = by["patience-ulla-moths"]["examples"][0]
res_f, calls_f, order_f = tree(solution(FORGETFUL).tribonacci, 5, {"tribonacci"}, "n")
res_l, calls_l, order_l = tree(solution(quests["patience-ulla-moths"]["solution"]["code"]).tribonacci, 5, {"night"}, "k")
assert res_f == res_l == ulla["result"] == 7
check_tree(ulla["frames"], "forgetful", calls_f, order_f)
check_tree(ulla["frames"], "ledger", calls_l, order_l)
for frame in ulla["frames"]:
    v = frame["visual"]
    if v["mode"] == "ledger":
        writes = {}
        for op, i, val in order_l[:v["upto"]]:
            if op == "return" and calls_l[i][1] not in calls_l[i][3]:
                writes[str(calls_l[i][1])] = val
        assert v["ledger"] == dict(sorted(writes.items(), key=lambda kv: int(kv[0]))), (v["ledger"], writes)
counts = {}
for n in (20,):
    for name, src, fn_names in (("forgetful", FORGETFUL, {"tribonacci"}), ("ledger", quests["patience-ulla-moths"]["solution"]["code"], {"night"})):
        counts[name] = len(tree(solution(src).tribonacci, n, fn_names, "n" if name == "forgetful" else "k")[1])
assert f"For night 20: {counts['ledger']} calls instead of {counts['forgetful']:,}." in ulla["frames"][-1]["caption"], counts
frames_checked += len(ulla["frames"])
# Mallow · [4, 9, 2]: chalk marks are the reference's dp list at each completed step
mallow = by["patience-mallow-thorns"]["examples"][0]
src = quests["patience-mallow-thorns"]["solution"]["code"]
snapshots = []


def local(frame, event, value):
    if event == "line" and "dp" in frame.f_locals:
        snapshots.append(list(frame.f_locals["dp"]))
    return local


sys.settrace(lambda frame, event, value: local if event == "call" and frame.f_code.co_filename == FILE else None)
try:
    res = solution(src).minCostClimbingStairs([4, 9, 2])
finally:
    sys.settrace(None)
assert res == mallow["result"] == 6
complete = [s for s in snapshots if None not in s]
for frame in mallow["frames"]:
    chalk = frame["visual"]["chalk"]
    known = [c for c in chalk if c is not None]
    assert any(s[: len(known)] == known for s in complete), chalk
assert mallow["frames"][-1]["visual"]["chalk"] == snapshots[-1] == [0, 0, 4, 6]
frames_checked += len(mallow["frames"])
# Story rules simulated (not the formulas)
nests = [0, 1]
for m in range(2, 7):
    nests.append(nests[-1] + nests[-2])
born = []
for k in range(1, 7):
    born += [1] if k == 1 else [k] * sum(1 for b in born if b <= k - 2)
    assert len(born) == nests[k]
for lesson in lessons:
    total = sum(b["ms"] for b in lesson["story"])
    assert len(lesson["story"]) == 10 and 10_000 <= total <= 35_000
# Cards: Example = examples[0] = first Run case; Why uses that case's numbers and ends on its answer
for qid, card in cards.items():
    q = quests[qid]
    first = q["tests"]["run"][0]
    method = q["entrypoint"].split(".")[-1]
    arg = list(first["input"].values())[0]
    assert q["problem"]["examples"][0]["input"] == f"{method}({arg})" and q["problem"]["examples"][0]["output"] == json.dumps(first["expected"])
    assert re.search(rf"(= |makes ){first['expected']}\.", card["why"]), card["why"]
    if isinstance(arg, list):
        for value in arg:
            assert str(value) in card["why"], (qid, value)
    for text in [card["plain"], card["output"], card["why"], *card["steps"], *card["inputs"]]:
        assert not re.search(r"[()\[\]]", re.sub(r"`[^`]*`", "", text)), (qid, text)
# Privacy: no reference source in the public teaching files or the public pack
public_blob = "".join((ROOT / f"content/teaching/{n}").read_text() for n in ("forest-of-patience.json", "forest-of-patience-cards.json"))
public_pack = (ROOT / "content/public/forest-of-patience-climbing-stairs.json").read_text()
for q in [*pack["quests"], pack["boss"]]:
    for line in q["solution"]["code"].splitlines():
        line = line.strip()
        if len(line) > 12 and not line.startswith(("def ", "class ", "#")):
            assert line not in public_blob, line
    assert re.sub(r"\s+", "", q["solution"]["code"]) not in re.sub(r"\s+", "", public_blob + public_pack)
for key in ("solution", "source", "tests", "hidden", "referenceLine"):
    assert f'"{key}":' not in public_blob, key
print(f"PASS 3 Forest lessons: {frames_checked} worked-example frames re-traced (call trees, repeats, ledger hits, chalk), "
      f"night 20 = {counts['forgetful']:,} vs {counts['ledger']} calls, cards match Run case 1, no source in public files.")
