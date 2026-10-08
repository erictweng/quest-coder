#!/usr/bin/env python3
"""Dragon5 public story acceptance; execute unchanged references on real runner."""
import hashlib
import json
from pathlib import Path
import sys
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from runner.quest_runner import run_submission
from runner.quest_runner_cli import budget_limit, budget_unit, case_budget
IDS = ['dragon-chests-wanted', 'dragon-count-one-chest', 'dragon-ooh-shiny', 'dragon-whole-queue', 'boss-big-pick']
PIN = '2b68effcf5c3de4af30223ebdf50ae3850bee4c2'
def main():
    lessons=json.loads((ROOT/'content/teaching/island-festival/dragon.json').read_text())
    assert [q['id'] for q in lessons] == IDS
    packs=[json.loads(p.read_text()) for p in (ROOT/'content/server').glob('tutorial-island-*.json')]
    challenges={q['id']:q for p in packs for q in [*p['quests'],p['boss']]}
    pinned=json.loads((ROOT/'scripts/island_festival_pack_hashes.json').read_text())
    assert pinned['pinnedMain']==PIN
    for path, digest in pinned['sha256'].items():
        assert hashlib.sha256((ROOT/path).read_bytes()).hexdigest()==digest, path
    cases=scenes=0
    for group in (lessons[:3],lessons[3:]):
        for row in group:
            assert set(row)=={'id','title','goal','openingScenes','example','success','handoff','reviewNotes'}
            q=challenges[row['id']]; tests=q['tests']['run']
            assert row['example'] == {k:tests[0][k] for k in ('input','expected')}
            for s in row['openingScenes']:
                assert set(s)=={'action','caption','ms','stage','animation','props'}
                assert s['stage']=='dragon' and 1000<=s['ms']<=8000
                assert s['caption'] and s['action'] and s['props']
                scenes+=1
            result=run_submission(q['solution']['code'],tests,quest_id=q['id'],entrypoint=q['entrypoint'],budget_limit=budget_limit(q,tests),budget_unit=budget_unit(q),budget_for=case_budget(q),timeout_ms=2000,mode='run',replay_test=next(t for t in tests if t['id']==q['tests']['replayCaseId']))
            assert result['passed'],result['status']; cases+=len(result['cases'])
            namespace={};exec(q['solution']['code'],namespace)
            got=namespace[q['entrypoint']](**row['example']['input'])
            assert type(got)==type(row['example']['expected']) and got==row['example']['expected']
            text=json.dumps(row,ensure_ascii=False)
            for line in q['solution']['code'].splitlines():
                line=line.strip()
                if len(line)>12 and not line.startswith(('#','class ','def ')): assert line not in text
            print(f"PASS {q['id']}: {len(tests)} runner cases; example exact type/value; public source allowlist")
    print(f'PASS Dragon5: {scenes} scenes; {cases} real runner cases; all island server/public packs byte-identical to {PIN}')
if __name__=='__main__':main()
