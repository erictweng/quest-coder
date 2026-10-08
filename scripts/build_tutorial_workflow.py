#!/usr/bin/env python3
"""Project approved parallel authoring JSON into the explicit public teaching schema.
Usage: python3 scripts/build_tutorial_workflow.py /path/to/implementation
Authoring inputs/evidence stay outside browser assets. This script never edits quest packs.
"""
from pathlib import Path
import json, sys, re, copy, hashlib
ROOT=Path(__file__).resolve().parents[1]
SOURCE=Path(sys.argv[1])
PACKS={}
for path in (ROOT/'content/server').glob('tutorial-island-*.json'):
    pack=json.loads(path.read_text())
    for q in [*pack['quests'],pack['boss']]: PACKS[q['id']]=q

def present(**kwargs): return {k:v for k,v in kwargs.items() if v is not None}
def first(*args): return next((a for a in args if a is not None),None)
def text(value):
    if isinstance(value,str): return value
    if isinstance(value,dict): return first(value.get('text'),value.get('dialogue'),value.get('always'),value.get('defaultDialogue'),'')
    return ''
def visual(q, frame, example):
    id=q['id']; v=frame.get('visual',frame.get('visualState',{})); s=frame.get('state',frame.get('trace',{}).get('state',{})); inp=example['input']
    if id.startswith('dragon-') or id=='boss-big-pick':
        if id=='dragon-chests-wanted': return {'kind':'dragon','rows':[],'wanted':1}
        if id=='dragon-ooh-shiny': return present(kind='dragon',rows=[[] for _ in inp['totals']],given=inp['totals'],totals=inp['totals'],chest=v.get('activeIndex'),richest=s.get('richest'))
        rows=inp.get('accounts',[inp.get('chest',[])])
        return present(kind='dragon',rows=rows,chest=first(v.get('activeChestIndex'),0 if id=='dragon-count-one-chest' else None),pouch=first(v.get('activePouchIndex'),v.get('activeIndex')),total=s.get('total'),richest=s.get('richest'),ordered=v.get('orderedTotals'),totals=v.get('orderedTotals'))
    if id.startswith('goblin-') or id=='boss-shrinking-spell':
        number=first(v.get('workingNumber'),v.get('copy'),v.get('current'),v.get('numberLabel'),inp.get('n'),inp.get('num'))
        return present(kind='goblin',number=int(number),original=first(v.get('originalNumber'),v.get('original'),inp.get('n'),inp.get('num')),digit=first(v.get('savedDigit'),v.get('digit'),v.get('highlightedDigit')),total=first(v.get('totalBox'),v.get('bowl')),product=v.get('productBox'),count=v.get('tally'),rounds=v.get('completedSums'),removed=v.get('removedDigit'),retained=v.get('retainedTiles'),remainder=v.get('remainder'),qualifies=v.get('qualifies'),digitPosition=v.get('digitPosition'),round=v.get('roundNumber'))
    if id.startswith('wobble-') or id=='boss-home-yet':
        card=first(v.get('card'),inp.get('card'),inp.get('path'),inp.get('step'),inp.get('moves'),'')
        if isinstance(card,list):card=''.join(card)
        return present(kind='wobble',card=card,position=v.get('position',[0,0]),index=first(v.get('activeIndex'),v.get('currentIndex')),count=first(v.get('tally'),v.get('steps')),target=v.get('target'),matched=v.get('matchedIndices'))
    if id.startswith('masq-') or id=='boss-prize-originality':
        mode='mirror' if id=='masq-mirror-spell' else 'alphabet' if id=='masq-every-letter' else 'guests'
        items=first(v.get('words'),v.get('guests'),[])
        items=[x['mask'] if isinstance(x,dict) else x for x in items]
        winner=v.get('winnerPosition')
        if id=='boss-prize-originality' and frame.get('final'):winner=example['result']
        return present(kind='masquerade',mode=mode,items=items,selected=first(v.get('activeIndex'),v.get('inspectedPosition')),counts=first(v.get('book'),v.get('tally')),positions=v.get('shortlist'),winner=winner,matched=v.get('result') if mode=='mirror' and v.get('returned') else None,present=v.get('present'),word=v.get('word'),backwards=v.get('backwards'),unvisited=v.get('unvisitedIndices'),count=v.get('count'),target=v.get('requestedMask'))
    scores=first(s.get('scroll'),v.get('listOldestFirst'),[])
    ar=v.get('arithmetic'); arithmetic=(f" {ar['operator']} ".join(map(str,ar['operands']))+f" = {ar['value']}") if ar else None
    current_text=first(v.get('inputText'),v.get('currentText'))
    converted=first(v.get('answer'),v.get('convertedNumber'))
    # A loop can bind the next shout before assigning score; do not relabel the previous score as its conversion.
    if current_text is not None and converted is not None and int(current_text)!=converted: converted=None
    return present(kind='joust',scores=scores,calls=inp.get('shouts'),text=current_text,converted=converted,saved=v.get('savedReads'),torn=v['removedLines'][0]['value'] if v.get('removedLines') else None,arithmetic=arithmetic)

out=[]; manifest=[]
for n in range(1,11):
    path=SOURCE/f'batch-{n:02}/content.json'; raw=path.read_bytes(); items=json.loads(raw)
    manifest.append({'batch':n,'sha256':hashlib.sha256(raw).hexdigest(),'ids':[q['id'] for q in items]})
    for q in items:
        if n==10:out.append(q);continue
        id=q['id']; ref=PACKS[id]
        if n==1: examples=[dict(q['example'],frames=q['storyboard'])]
        elif n==2:examples=[q['workedExample']]
        elif n in [3,8,9]:examples=q['workedExamples']
        elif n==4:examples=[dict(q['workedExample'],frames=q['frames']),*q['alternates']]
        elif n==5:examples=[dict(q['tiny'],frames=q['frames'])]
        elif n==6:examples=q['examples']
        elif n==7:examples=q['workedExample']['variants']
        seen=set(); normalized=[]
        for example in examples:
            key=json.dumps(example['input'],sort_keys=True)
            if key in seen:continue
            seen.add(key)
            env={};exec(ref['solution']['code'],env)
            value=env[ref['entrypoint']](**copy.deepcopy(example['input']))
            assert json.loads(json.dumps(value))==example['result'],(id,example['input'])
            result_type=type(value).__name__; result_text=repr(value)
            frames=[]
            for i,f in enumerate(example['frames']):
                final=i==len(example['frames'])-1
                state=f.get('state',f.get('trace',{}).get('state',{}))
                frames.append(present(caption=f['caption'],state=state,visual=visual(q,f,example),final=final,resultText=result_text if final else None))
            call=f"{ref['entrypoint']}({', '.join(repr(v) for v in example['input'].values())})"
            normalized.append({'label':f'{call} → {result_text}','input':example['input'],'call':call,'result':json.loads(json.dumps(value)),'resultText':result_text,'resultType':result_type,'frames':frames})
            if id=='masq-every-letter': normalized[-1]['note']='Teaching expansion: an executed loop marks each distinct letter. Its result is independently checked against the compact set-based reference; these are not invented internal steps of set().'
        notebook=q['notebook']; notebook=notebook['prose'] if isinstance(notebook,dict) else notebook
        # Keep reading content, not internal Markdown fence markers/authoring metadata.
        paragraphs=[re.sub(r'^#{1,6}\s*','',p.strip()) for p in notebook.split('\n\n') if p.strip()]
        concept=first(q.get('technique'),q.get('concept'),ref.get('concept'),q['sceneKind'].replace('-',' '))
        success=text(first(q.get('successDialogue'),q.get('success')))
        branches={}
        raw_success=first(q.get('successDialogue'),q.get('success'),{})
        if isinstance(raw_success,dict):
            for name in ['true','false','match','empty','zero']:
                if name in raw_success:branches[name]=raw_success[name]
            for branch in raw_success.get('branches',[]):
                branches['negative' if branch['condition']=='result == -1' else 'positive']=branch['dialogue']
        if id=='boss-prize-originality':success='The whole guest line checked. Every mask counted before the decision.'
        onward=text(first(q.get('nextDialogue'),q.get('next')))
        if onward==success:onward=''
        opening=q.get('opening',{})
        captions=opening.get('captions',[b['caption'] for b in opening.get('beats',[])])
        if not captions:captions=[q['hook'],q['goal']]
        # New intros use the existing story player cap, with teaching completely separate.
        duration=5000 if len(captions)==2 else 4000
        story=[{'caption':caption,'ms':duration,'visual':normalized[0]['frames'][0]['visual']} for caption in captions]
        lesson={'id':id,'hook':q['hook'],'goal':q['goal'],'rules':q['rules'],'notebook':paragraphs,'technique':concept,'story':story,'examples':normalized,'success':success}
        if onward:lesson['onward']=onward
        if branches:lesson['successBranches']=branches
        if q.get('separateStoryBeat'):lesson['emptyStory']=q['separateStoryBeat']['caption']
        out.append(lesson)
assert len(out)==28 and len({q['id'] for q in out})==28
assert set(PACKS)=={q['id'] for q in out}
encoded=json.dumps(out,indent=2,ensure_ascii=False)+'\n'
for q in PACKS.values():
    assert q['solution']['code'] not in encoded
    assert re.sub(r'\s+','',q['solution']['code']) not in re.sub(r'\s+','',encoded)
for forbidden in ['"solution":','"source":','"tests":','"referenceLine":','"referenceEventIndex":']:
    assert forbidden not in encoded,forbidden
path=ROOT/'content/teaching/tutorial-island.json';path.parent.mkdir(parents=True,exist_ok=True);path.write_text(encoded)
(ROOT/'docs/tutorial-workflow-provenance.json').write_text(json.dumps({'base':'c838ea6','batches':manifest,'ids':sorted(q['id'] for q in out),'examples':sum(len(q['examples']) for q in out),'frames':sum(len(e['frames']) for q in out for e in q['examples'])},indent=2)+'\n')
print(f"Projected {len(out)} exact IDs, {sum(len(q['examples']) for q in out)} examples; public source allowlist passed")
