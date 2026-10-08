#!/usr/bin/env python3
"""Independent public teaching execution/privacy verifier. No browser/client grading."""
from pathlib import Path
from copy import deepcopy
import json, sys, re
ROOT=Path(__file__).resolve().parents[1]
lessons=json.loads((ROOT/'content/teaching/tutorial-island.json').read_text())
questions={}
for path in (ROOT/'content/server').glob('tutorial-island-*.json'):
    p=json.loads(path.read_text())
    for q in [*p['quests'],p['boss']]:questions[q['id']]=q
assert len(lessons)==28 and len({q['id'] for q in lessons})==28
assert set(questions)=={q['id'] for q in lessons}

def normalize(value):
    if isinstance(value,set):return sorted(value)
    if isinstance(value,tuple):return [normalize(x) for x in value]
    if isinstance(value,list):return [normalize(x) for x in value]
    if isinstance(value,dict):return {k:normalize(v) for k,v in value.items()}
    return value

def execute(source, entrypoint, inp):
    env={};exec(compile(source,'<teaching-check>','exec'),env);events=[]
    def trace(frame,event,arg):
        if frame.f_code.co_filename=='<teaching-check>' and event in ('line','return'):
            events.append(normalize(deepcopy(dict(frame.f_locals))))
        return trace
    sys.settrace(trace)
    try: result=env[entrypoint](**deepcopy(inp))
    finally:sys.settrace(None)
    return result,events

frames=cases=states=0
payload=(ROOT/'content/teaching/tutorial-island.json').read_text()
for lesson in lessons:
    q=questions[lesson['id']]; source=q['solution']['code']
    assert source not in payload and re.sub(r'\s+','',source) not in re.sub(r'\s+','',payload)
    assert lesson['hook'] and lesson['goal'] and lesson['rules'] and lesson['notebook']
    assert 10000 <= sum(b['ms'] for b in lesson['story']) <=35000
    for example in lesson['examples']:
        result,events=execute(source,q['entrypoint'],example['input']);cases+=1
        assert normalize(result)==example['result'] and type(result).__name__==example['resultType'],(q['id'],example['input'])
        assert repr(result)==example['resultText']
        assert example['frames'][-1]['final'] and example['frames'][-1]['resultText']==repr(result)
        checkpoint=0
        for i,frame in enumerate(example['frames']):
            frames+=1;v=frame['visual'];state=frame['state']
            assert frame['final']==(i==len(example['frames'])-1)
            if state:
                matching=[j for j,e in enumerate(events) if j>=checkpoint and all(k in e and normalize(e[k])==val for k,val in state.items())]
                assert matching,(q['id'],i,state)
                checkpoint=matching[0];states+=1
            if v['kind']=='joust':
                assert all(type(x) is int for x in v['scores'])
                if 'scroll' in state:assert v['scores']==state['scroll']
                if frame['final'] and isinstance(result,list):assert v['scores']==result
                if 'converted' in v:assert v['converted']==int(v['text'])
            elif v['kind']=='wobble':
                if 'x' in state:assert v['position']==[state['x'],state['y']]
                if frame['final'] and type(result) is bool:assert (v['position']==[0,0])==result
                if frame['final'] and type(result) is tuple:assert v['position']==list(result)
                if frame['final'] and type(result) is int:assert v['count']==result
            elif v['kind']=='masquerade':
                if v['mode']=='mirror' and 'backwards' in v:assert v['backwards']==v['word'][::-1]
                if frame['final'] and v['mode']=='mirror':assert v['matched']==result
                if 'winner' in v:assert v['winner']==result and (result==-1 or 0<=result<len(v['items']))
                if frame['final'] and 'positions' in v:assert v['positions']==result
                if frame['final'] and v['mode']=='alphabet':assert (len(v['present'])==26)==result
                if frame['final'] and type(result) is dict:assert v['counts']==result
            elif v['kind']=='dragon':
                inp=example['input']
                if 'accounts' in inp:assert v['rows']==inp['accounts']
                if 'chest' in inp:assert v['rows']==[inp['chest']]
                if 'total' in v:assert v['total']==state['total']
                if 'richest' in v:assert v['richest']==state['richest']
            elif v['kind']=='goblin':
                if 'removed' in v:assert v['removed']==v['original']%10 and int(''.join(map(str,v['retained'])) or '0')==v['original']//10
                if 'remainder' in v:assert v['remainder']==v['original']%v['digit'] and v['qualifies']==(v['remainder']==0)
                for name,local in [('total','total'),('product','product')]:
                    if name in v and local in state:assert v[name]==state[local]
    print('PASS',q['id'],len(lesson['examples']),'cases')
for key in ['solution','source','tests','referenceLine','referenceEventIndex','hidden']:
    assert f'"{key}":' not in payload
print(f'PASS all 28 IDs; {cases} real Python results/types; {frames} visual frames; {states} monotonic captured-state checks; source/privacy allowlist.')
