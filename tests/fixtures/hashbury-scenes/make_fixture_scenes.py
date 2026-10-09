"""Generate the NON-PRODUCTION Hashbury fixture scene data (test-only) into the UI worktree.

Usage: python3 tests/fixtures/hashbury-scenes/make_fixture_scenes.py .
The three problems mirror the backend fixture errand (n = 1, preview). Edit PROBLEMS when the backend confirms them.
"""
import json, sys, os

OUT = os.path.join(sys.argv[1], "tests/fixtures/hashbury-scenes")
os.makedirs(OUT, exist_ok=True)

def R(x, y, w, h, fill, key=None, **extra):
    p = {"tag": "rect", "attrs": {"x": x, "y": y, "width": w, "height": h, "fill": fill}}
    if key: p["key"] = key
    p.update(extra)
    return p
def T(x, y, s, size=14, fill="#f1e2bf", anchor="start", key=None):
    p = {"tag": "text", "attrs": {"x": x, "y": y, "fill": fill, "font-size": size, "text-anchor": anchor}, "text": s}
    if key: p["key"] = key
    return p
def G(children, key=None, motion=None, transform=None):
    p = {"tag": "g", "attrs": {}, "children": children}
    if transform: p["attrs"]["transform"] = transform
    if key: p["key"] = key
    if motion: p["motion"] = motion
    return p

def backdrop(label):
    return [R(0, 0, 360, 300, "#242732"), R(0, 250, 360, 50, "#554534"), R(20, 24, 200, 34, "#dfbf7f"),
            T(30, 47, label, 15, "#2a1c10"),
            G([R(4, 0, 20, 8, "#538575"), R(0, 8, 28, 5, "#538575"), R(6, 13, 16, 14, "#e6b482"), R(4, 27, 20, 26, "#7a4b8c"),
               R(6, 53, 6, 14, "#d8cbaa"), R(16, 53, 6, 14, "#d8cbaa")], key="fixture-keeper", transform="translate(300 180)")]

def row(values, active=None, done=(), y=150, key="slot"):
    out = []
    for i, v in enumerate(values):
        x = 30 + i * 62
        fill = "#f2c14e" if i == active else ("#8fe0af" if i in done else "#875a35")
        out.append(G([R(0, 0, 50, 40, fill), T(25, 26, json.dumps(v) if isinstance(v, str) else str(v), 16, "#2a1c10", "middle"),
                      T(25, 58, str(i), 12, "#eee1c7", "middle")], key=f"{key}-{i}", transform=f"translate({x} {y})"))
    return out

def pointer(i_from, i_to, y=128):
    x0, x1 = 55 + i_from * 62, 55 + i_to * 62
    return G([{"tag": "path", "attrs": {"d": "M-8 -10L0 0 8-10", "fill": "none", "stroke": "#ffe59a", "stroke-width": 4}}],
             key="pointer", motion={"from": [x0, y], "to": [x1, y]})

def frame(title, caption, drawing, ms, result=None, has_result=False):
    f = {"title": title, "caption": caption, "ms": ms, "drawing": drawing}
    if has_result: f["result"] = result
    return f

def tick_payoff(label):
    return [R(0, 0, 360, 130, "#242732"), R(25, 15, 102, 100, "#895d37"), R(34, 23, 85, 82, "#ebd5a3"), T(45, 42, "LEDGER", 13, "#2a1c10"),
            T(45, 80, "✓", 25, "#28513a", key="teaching-tick"), T(150, 70, label, 15)]

def boss_payoff():
    return [R(0, 0, 360, 130, "#242732"), {"tag": "circle", "attrs": {"cx": 70, "cy": 65, "r": 40, "fill": "#b8323c"}, "key": "boss-stamp"},
            T(70, 72, "BOSS", 16, "#fff2cc", "middle"), R(150, 45, 150, 40, "#c9a24e", key="brass-plate"), T(225, 71, "PLATE 1", 16, "#2a1c10", "middle")]

PROBLEMS = [
    dict(id="hashbury-fixture-a", lc=1, title="Fixture A: Say One", errand="Fixture · test-only errand",
         sig="def say_one() -> int:", arg=None, values=[1], extra={}, expected=1, kind="one",
         next="hashbury-fixture-b"),
    dict(id="hashbury-fixture-b", lc=2, title="Fixture B: On the Wall?", errand="Fixture · test-only errand",
         sig="def on_wall(wall: list[int], x: int) -> bool:", arg="wall", values=[4], extra={"x": 5}, expected=False, kind="find",
         next="boss-hashbury-fixture"),
    dict(id="boss-hashbury-fixture", lc=3, title="Fixture Boss: Any Repeat?", errand="Fixture · test-only errand",
         sig="def has_repeat(nums: list[int]) -> bool:", arg="nums", values=[1, 2, 1], extra={}, expected=True, kind="twin",
         next="hashbury-fixture-unreleased-next"),
]

for p in PROBLEMS:
    vals, kind = p["values"], p["kind"]
    inp = ({p["arg"]: vals} if p["arg"] else {}) | p["extra"]
    story = [
        frame("The fixture booth", "A test-only keeper waits at a plain booth. Nothing here is a real Hashbury errand.", backdrop("FIXTURE BOOTH"), 3000),
        frame("The row", f"The keeper lays out `{p['arg'] or 'one'}` in a row; each slot has a position.", backdrop("FIXTURE BOOTH") + row(vals), 3500),
        frame("The ask", "“Walk the row once and tell me the answer.”", backdrop("FIXTURE BOOTH") + row(vals) + [pointer(0, len(vals) - 1)], 3500),
    ]
    worked = [frame("Ready", "Start before the first slot.", backdrop("WORKED") + row(vals), 5200)]
    seen = []
    for i, v in enumerate(vals):
        cap = {"one": "The answer is always the number one.",
               "find": f"Slot {i} holds {v}; is it {p['extra'].get('x')}? No.",
               "twin": f"Slot {i} holds {v}; " + ("seen before: a twin!" if v in seen else "new, pin it on the wall.")}[kind]
        worked.append(frame(f"Look at slot {i}", cap, backdrop("WORKED") + row(vals, active=i, done=range(i)) + [pointer(max(0, i - 1), i)], 5200))
        if kind == "twin" and v in seen:
            break
        seen.append(v)
    worked.append(frame("Answer", "That is the whole answer for this public example.", backdrop("WORKED") + row(vals, done=range(len(vals))), 5200, p["expected"], True))
    scene = {
        "id": p["id"], "lc": p["lc"], "title": p["title"], "errand": p["errand"],
        "card": {
            "flavour": "A test-only keeper checks the plumbing. This is fixture data, never a real quest.",
            "plain": {"one": "Return the number one.", "find": "Return whether `x` appears in `wall`.", "twin": "Return whether any ticket number appears twice."}[kind],
            "signature": p["sig"],
            "steps": ["Look at each slot of the row once, left to right.", "Keep only what you need to remember as you go.", "When the row is done (or you already know), return the answer."],
            "inputs": [f"`{p['arg']}` is a list of 1 to 10 small whole numbers." + (" `x` is one whole number." if p["extra"] else "") if p["arg"] else "There is no input."],
            "output": {"one": "Return one integer.", "find": "Return `True` or `False`.", "twin": "Return `True` or `False`."}[kind],
            "example": {"input": inp, "output": p["expected"]},
            "why": {"one": "One is one.", "find": "5 is not 4, so the answer is False.", "twin": "1 appears at slots 0 and 2, so the answer is True."}[kind],
        },
        "story": story,
        "worked": {"input": inp, "expected": p["expected"], "frames": worked},
        "payoff": {"caption": f"Fixture payoff for {p['title']}: the real Submit passed.", "drawing": boss_payoff() if p["id"].startswith("boss-") else tick_payoff("FIXTURE ✓")},
        "handoff": {"caption": "Fixture handoff: on to the next fixture step." if not p["id"].startswith("boss-") else "Fixture handoff: the next errand is not released, so Continue returns to the map.", "nextId": p["next"]},
    }
    with open(os.path.join(OUT, p["id"] + ".json"), "w") as fh:
        json.dump(scene, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    print("wrote", p["id"], len(worked), "worked frames")
