#!/usr/bin/env python3
"""Assemble the 28 Tutorial Island question cards from the authoring batches into public app data.

Usage: python3 scripts/build_tutorial_cards.py <scratch cards dir>
Authoring batches (cards.json + verify.py per batch) stay outside the repo; only the allowlisted card text ships.
"""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = pathlib.Path(sys.argv[1])
KEYS = {"plain", "steps", "inputs", "output", "why"}
OUT = ROOT / "content/teaching/tutorial-island-cards.json"

ids = [lesson["id"] for lesson in json.loads((ROOT / "content/teaching/tutorial-island.json").read_text())]
challenges = {}
for path in sorted((ROOT / "content/server").glob("tutorial-island-*.json")):
    pack = json.loads(path.read_text())
    for q in [*pack["quests"], pack["boss"]]:
        challenges[q["id"]] = q
assert len(ids) == 28 and set(ids) == set(challenges), "teaching data and server packs disagree"

cards = {}
for batch in sorted(SRC.glob("batch-*/cards.json")):
    for cid, card in json.loads(batch.read_text()).items():
        assert cid not in cards, f"duplicate card {cid} in {batch}"
        cards[cid] = card
missing, unknown = set(ids) - set(cards), set(cards) - set(ids)
assert not missing and not unknown, f"missing {sorted(missing)} unknown {sorted(unknown)}"

squash = lambda s: re.sub(r"\s+", "", s)
out = {}
for cid in ids:  # campaign order, explicit allowlist
    card = cards[cid]
    assert set(card) == KEYS, (cid, set(card) ^ KEYS)
    # The app numbers steps itself (<ol>); strip any hand-written "1. " prefixes so they don't double up.
    clean = {"plain": card["plain"], "steps": [re.sub(r"^\s*\d+[.)]\s+", "", s) for s in card["steps"]], "inputs": list(card["inputs"]), "output": card["output"], "why": card["why"]}
    assert 3 <= len(clean["steps"]) <= 4, cid
    texts = [clean["plain"], clean["output"], clean["why"], *clean["steps"], *clean["inputs"]]
    assert all(isinstance(t, str) and t.strip() for t in texts), cid
    for t in texts:
        assert not re.search(r"[()\[\]]", re.sub(r"`[^`]*`", "", t)), f"bracket outside code in {cid}: {t}"
        assert t.count("`") % 2 == 0, f"unbalanced backtick in {cid}: {t}"
    blob = squash(json.dumps(clean, ensure_ascii=False))
    for line in challenges[cid]["solution"]["code"].splitlines():
        stripped = line.strip()
        if len(stripped) > 12 and not stripped.startswith(("def ", "class ", "#")):
            assert squash(stripped) not in blob, f"solution line leaked into {cid}: {stripped}"
    for hint in challenges[cid].get("hints", []):
        if len(hint.get("text", "")) > 20:
            assert squash(hint["text"]) not in blob, f"hint text leaked into {cid}"
    out[cid] = clean

OUT.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n")
print(f"Wrote {len(out)} cards to {OUT.relative_to(ROOT)}; allowlist, bracket, solution and hint checks passed")
