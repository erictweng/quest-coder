#!/usr/bin/env python3
"""Require exact all28 registry, public art correspondence, and all worker verifiers."""
import json
from pathlib import Path
import subprocess
import sys
ROOT=Path(__file__).resolve().parents[1]
rows=[q for p in sorted((ROOT/'content/teaching/island-festival').glob('*.json')) for q in json.loads(p.read_text())]
ids=[q['id'] for q in rows]
expected={q['id'] for q in json.loads((ROOT/'content/teaching/tutorial-island.json').read_text())}
assert len(ids)==len(set(ids))==28 and set(ids)==expected
art=json.loads((ROOT/'content/teaching/island-festival-art.json').read_text())
assert set(art)==expected
for q in rows: assert len(art[q['id']])==len(q['openingScenes']),q['id']
for worker in ('dragon','wobblesworth','masquerade','joust_goblin'):
    subprocess.run([sys.executable,str(ROOT/f'scripts/verify_island_festival_{worker}.py')],check=True,cwd=ROOT)
print('PASS integration: exact28 IDs registered; all scene indices match public React art; all four worker verifiers passed')
