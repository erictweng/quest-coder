#!/usr/bin/env python3
"""Verify public teaching against unchanged private references, entirely in-repo.

Default: require all four JSONs. Partial batch: --ids ID ID ID (or comma-separated).
No reference source, hidden tests, or private trace locals are emitted. Requires
only Python's standard library; no mockup, scratch, server, or browser dependency.
"""
import argparse
import ast
import copy
import hashlib
import json
import math
import operator
from pathlib import Path
import re
import sys
from typing import Any, List

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'content/teaching/spun-vault'
PACK = ROOT / 'content/server/spun-vault-binary-search.json'
PACK_SHA = '59cff195eb1aa3eddf52e6222a27c2aafdc2e322feae9f1d8afb7eb11834833e'
IDS = ('vault-keepers-ledger', 'vault-find-the-seam', 'vault-smooth-stretch', 'boss-mimic-king')
# Semantic hashes of explicitly allowlisted approved runtime data (not authoring records).
APPROVED = {
    IDS[0]: 'f4cb4786fddc8bae873ac9ab7bf74cbdea9db27c2d3828ff3dae38a1a04d0d8c',
    IDS[1]: '8666c21e02c1a2489a540396e2e1b57c53f728f9a2f9b61c95754761f6d65674',
    IDS[2]: 'dc742646847fbc03690d1873aa4aa9f14ec6574c86e6909184bea78c6f8ab1d0',
}
TOP = {'id', 'title', 'card', 'opening', 'examples', 'payoff'}
CARD = {'flavour', 'plain', 'signature', 'steps', 'inputs', 'output', 'example', 'why'}
REQUIRED = {'caption', 'nums', 'opened', 'dim', 'spent', 'budget', 'kind', 'character'}
OPTIONAL = {'detail', 'target', 'lo', 'hi', 'mid', 'result', 'motion'}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def exact(a, b):
    if type(a) is not type(b):
        return False
    if isinstance(a, dict):
        return a.keys() == b.keys() and all(exact(a[k], b[k]) for k in a)
    if isinstance(a, list):
        return len(a) == len(b) and all(exact(x, y) for x, y in zip(a, b))
    return a == b


def budget_for(id, n):
    return 3 if id == IDS[2] else 2 * math.ceil(math.log2(n + 1)) + 2


def parse_example(text):
    """Parse only literal assignments, never eval public statement text."""
    tree = ast.parse('_example(' + text + ')', mode='eval').body
    require(isinstance(tree, ast.Call) and not tree.args, 'Invalid example input')
    return {kw.arg: ast.literal_eval(kw.value) for kw in tree.keywords}


def execute(q, case):
    """Fresh reference execution; ordered reads and before-line/comparison states.

    Comparison snapshots cover multiple comparisons within one Python line. A
    second plain-list execution guards the instrumented integer/list behavior.
    """
    filename = '<private-reference>'
    events, reads = [], []

    def snapshot(frame, event, result=None):
        state = {k: copy.deepcopy(v) for k, v in dict(frame.f_locals).items()
                 if k in ('lo', 'hi', 'mid')}
        events.append({'event': event, 'state': state, 'reads': len(reads), 'result': result})

    class Value(int):
        def compare(self, other, op):
            value = op(int(self), int(other))
            frame = sys._getframe(2)
            if frame.f_code.co_filename == filename:
                snapshot(frame, 'compare')
            return value

        def __eq__(self, other):
            return self.compare(other, operator.eq)

        def __lt__(self, other):
            return self.compare(other, operator.lt)

        def __le__(self, other):
            return self.compare(other, operator.le)

        def __gt__(self, other):
            return self.compare(other, operator.gt)

        def __ge__(self, other):
            return self.compare(other, operator.ge)

    class ObservedList(list):
        def __getitem__(self, index) -> Any:
            require(type(index) is int and 0 <= index < len(self), 'Invalid indexed read')
            value = super().__getitem__(index)
            reads.append(index)
            snapshot(sys._getframe(1), 'read')
            return Value(value)

    def invoke(nums, traced):
        scope: dict[str, Any] = {'List': List}
        exec(compile(q['solution']['code'], filename, 'exec'), scope)
        args = copy.deepcopy(case['input'])
        args['nums'] = nums
        fn = scope['Solution']().search if q['id'] == IDS[3] else scope[q['entrypoint']]

        def trace(frame, event, arg):
            if frame.f_code.co_filename == filename and event in ('line', 'return'):
                snapshot(frame, event, copy.deepcopy(arg) if event == 'return' else None)
            return trace

        previous = sys.gettrace()
        try:
            if traced:
                sys.settrace(trace)
            result = fn(**args)
        finally:
            sys.settrace(previous)
        require(exact(list(nums), case['input']['nums']), 'Reference mutated input')
        return result

    observed = ObservedList(case['input']['nums'])
    result = invoke(observed, True)
    plain = invoke(copy.deepcopy(case['input']['nums']), False)
    require(exact(result, plain) and exact(result, case['expected']), 'Reference value/type mismatch')
    nums, inp = case['input']['nums'], case['input']
    if q['id'] == IDS[1]:
        oracle = nums.index(min(nums))
    else:
        position = nums.index(inp['target']) if inp['target'] in nums else -1
        oracle = position
        if q['id'] == IDS[2]:
            require(inp['lo'] <= position <= inp['hi'], 'Smooth target guarantee')
            mid = (inp['lo'] + inp['hi']) // 2
            oracle = 'found' if position == mid else 'left' if position < mid else 'right'
            require(set(reads) <= {inp['lo'], mid, inp['hi']}, 'Smooth read locations')
    require(exact(result, oracle), 'Independent goal oracle mismatch')
    require(len(set(reads)) <= budget_for(q['id'], len(nums)), 'Reference exceeded read budget')
    return result, events, reads


def check_frame(f, id):
    require(REQUIRED <= set(f) <= REQUIRED | OPTIONAL, 'Frame allowlist')
    require(f['kind'] in {'hook', 'task', 'rules', 'spin', 'probe', 'compare', 'narrow', 'return'}, 'Frame kind')
    require(f['character'] in {'odo', 'king'}, 'Character')
    require(type(f['caption']) is str and bool(f['caption']), 'Empty caption')
    require(type(f['nums']) is list and bool(f['nums']) and all(type(n) is int for n in f['nums']), 'Values')
    for key in ('opened', 'dim'):
        require(type(f[key]) is list and len(f[key]) == len(set(f[key])), 'Duplicate positions')
        require(all(type(i) is int and 0 <= i < len(f['nums']) for i in f[key]), 'Position range')
    for key in ('lo', 'hi', 'mid', 'target', 'spent', 'budget'):
        require(key not in f or type(f[key]) is int, 'Integer state type')
    require(f['spent'] == len(f['opened']) <= f['budget'], 'Paid count')
    require(f['budget'] == budget_for(id, len(f['nums'])), 'Budget changed')
    require('detail' not in f or type(f['detail']) is str, 'Detail type')
    if 'motion' in f:
        m = f['motion']
        require(set(m) <= {'type', 'from', 'to'} and 'type' in m, 'Motion allowlist')
        require(m['type'] in {'pointer', 'open', 'spin', 'enter', 'picks'}, 'Motion kind')
        require(all(type(m[k]) in (int, float) for k in ('from', 'to') if k in m), 'Motion numbers')


def source_scan(text, quests):
    for q in quests:
        source = q['solution']['code']
        require(source not in text and json.dumps(source)[1:-1] not in text, 'Reference source disclosed')
        require(''.join(source.split()) not in ''.join(text.split()), 'Normalized reference disclosed')
        for line in source.splitlines():
            line = line.strip()
            if len(line) > 12 and not line.startswith(('class ', 'def ', '#')):
                require(line not in text and json.dumps(line)[1:-1] not in text, 'Reference line disclosed')
    require(not re.search(r'"(?:solution|source|private|hints|reviewNotes|readsThisTurn|starterCode|locals|line)"\s*:', text), 'Private key disclosed')


def verify_case(q, ex, case):
    id = q['id']
    require(set(ex) == {'id', 'label', 'input', 'expected', 'frames'}, 'Example allowlist')
    require(type(ex['label']) is str and exact(ex['input'], case['input']), 'Public input changed')
    result, events, reads = execute(q, case)
    require(exact(ex['expected'], result), 'Example return value/type')
    read_cursor, event_cursor, previous = 0, 0, None
    previous_dim = set()
    for index, f in enumerate(ex['frames']):
        context = f'{id}/{ex["id"]}/frame-{index}'
        check_frame(f, id)
        require(exact(f['nums'], case['input']['nums']) and exact(f.get('target'), case['input'].get('target')), context + ' changed props')
        require(f['kind'] != 'spin' and f.get('motion', {}).get('type') != 'spin', context + ' spun worked input')
        require(previous_dim <= set(f['dim']), context + ' restored excluded candidate')
        previous_dim = set(f['dim'])
        state = {k: f[k] for k in ('lo', 'hi', 'mid') if k in f}
        require({'lo', 'hi'} <= set(state), context + ' missing bounds')
        if 'mid' in f:
            require(f['mid'] == (f['lo'] + f['hi']) // 2, context + ' stale midpoint')
        if f['kind'] == 'narrow':
            require('mid' not in f, context + ' narrow displays stale midpoint')
        is_read = f['caption'].startswith(('Open position ', 'Read position ', 'Read again position '))
        if is_read:
            require(read_cursor < len(reads), context + ' extra read')
            pos = reads[read_cursor]
            paid = pos not in reads[:read_cursor]
            read_cursor += 1
            require(f.get('motion', {}).get('to') == pos and f['motion']['type'] == ('open' if paid else 'pointer'), context + ' read order/charge')
            require(f['kind'] == ('probe' if id == IDS[3] else 'compare') and 'result' not in f and previous is not None, context + ' read phase')
            if previous is None:
                raise ValueError(context + ' read before initial state')
            require(state == {k: previous[k] for k in ('lo', 'hi', 'mid') if k in previous} and f['dim'] == previous['dim'], context + ' read changed bounds')
        require(set(f['opened']) == set(reads[:read_cursor]), context + ' opened not actual read prefix')
        matches = []
        for j in range(event_cursor, len(events)):
            e = events[j]
            if e['reads'] != read_cursor or not all(exact(e['state'].get(k), v) for k, v in state.items()):
                continue
            if is_read and e['event'] != 'read':
                continue
            if f['kind'] == 'return' and (e['event'] != 'return' or not exact(e['result'], f.get('result'))):
                continue
            if not is_read and e['event'] == 'read':
                continue
            matches.append(j)
        require(bool(matches), context + ' no chronological executed-state match')
        event_cursor = matches[0] + (1 if is_read else 0)
        outside = {i for i in range(len(f['nums'])) if i < f['lo'] or i > f['hi']}
        if id != IDS[2]:
            require(set(f['dim']) == outside, context + ' incorrect excluded range')
        else:
            require((f['lo'], f['hi']) == (case['input']['lo'], case['input']['hi']), context + ' changed supplied bounds')
            if f['kind'] == 'return':
                mid = (f['lo'] + f['hi']) // 2
                keep = set(range(f['lo'], mid)) if result == 'left' else set(range(mid + 1, f['hi'] + 1)) if result == 'right' else {mid}
                require(set(f['dim']) == set(range(len(f['nums']))) - keep, context + ' wrong selected half')
        previous = f
    require(read_cursor == len(reads), 'Missing actual read frames')
    require(ex['frames'][0]['kind'] == 'task' and ex['frames'][0]['spent'] == 0, 'Missing initial task')
    final = ex['frames'][-1]
    require(final['kind'] == 'return' and exact(final['result'], result), 'Final value/type')
    if result == -1:
        require(final['lo'] > final['hi'] and len(final['dim']) == len(final['nums']), 'Not-found is not exhausted')
    print(f'PASS {id}/{ex["id"]}: result={result!r} type={type(result).__name__}; reads={reads}; paid={final["spent"]}/{final["budget"]}; free={len(reads)-final["spent"]}; frames={len(ex["frames"])}; chronological states verified')
    return len(ex['frames']), len(reads)


def verify_document(q, d, quests):
    id = q['id']
    require(set(d) == TOP and d['id'] == id and d['title'] == q['title'], 'Document allowlist/identity')
    require(set(d['card']) == CARD and set(d['card']['example']) == {'input', 'output'}, 'Card allowlist')
    card = d['card']
    require(card['signature'] == q['signature'], 'Signature changed')
    require(len(card['steps']) in (3, 4) and all(type(s) is str and s and not re.match(r'^\d+[.)]', s) for s in card['steps']), 'Card steps')
    require(all(type(card[k]) is str and card[k] for k in CARD - {'steps', 'example'}), 'Card text')
    first = q['problem']['examples'][0]
    require(exact(card['example']['input'], parse_example(first['input'])) and exact(card['example']['output'], ast.literal_eval(first['output'])), 'Card is not pack examples[0]')
    cases = {c['id']: c for c in q['tests']['run']}
    require(any(exact(card['example']['input'], c['input']) and exact(card['example']['output'], c['expected']) for c in cases.values()), 'Card is not public Run')
    require(set(d['payoff']) == {'found', 'missing', 'onward'} and all(type(v) is str for v in d['payoff'].values()), 'Payoff allowlist')
    require(len(d['examples']) == len(cases) and {e['id'] for e in d['examples']} == set(cases), 'Public case coverage')
    require({'hook', 'task', 'rules'} <= {f['kind'] for f in d['opening']}, 'Opening phases')
    for f in d['opening']:
        check_frame(f, id)
        require(f['opened'] == [] and f['dim'] == [] and f['spent'] == 0, 'Story charged execution')
        matching = [c for c in cases.values() if exact(f['nums'], c['input']['nums']) and exact(f.get('target'), c['input'].get('target'))]
        require(bool(matching), 'Story input is not public')
        if 'result' in f:
            require(any(exact(f['result'], c['expected']) for c in matching), 'Story illustration result')
        if f['kind'] == 'spin':
            offset = f['motion']['to']
            ordered = sorted(f['nums'])
            require(ordered[offset:] + ordered[:offset] == f['nums'], 'Incorrect spin permutation')
    require(sum(f['kind'] == 'spin' for f in d['opening']) == (1 if id in (IDS[1], IDS[3]) else 0), 'Continuity spin count')
    totals = [verify_case(q, e, cases[e['id']]) for e in d['examples']]
    raw = json.dumps(d, ensure_ascii=False)
    source_scan(raw, quests)
    if id in APPROVED:
        require(hashlib.sha256(json.dumps(d, sort_keys=True, ensure_ascii=False).encode()).hexdigest() == APPROVED[id], 'Approved runtime copy/order/frames changed')
    return len(totals), sum(t[0] for t in totals), sum(t[1] for t in totals), len(d['opening'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ids', nargs='+', help='Explicit subset; accepts spaces or commas')
    args = parser.parse_args()
    ids = [id for part in args.ids for id in part.split(',')] if args.ids else list(IDS)
    require(len(ids) == len(set(ids)) and set(ids) <= set(IDS), 'Unknown/duplicate IDs')
    require(hashlib.sha256(PACK.read_bytes()).hexdigest() == PACK_SHA, 'Private pack changed from approved baseline')
    pack = json.loads(PACK.read_text())
    quests = pack['quests'] + [pack['boss']]
    by_id = {q['id']: q for q in quests}
    require(set(by_id) == set(IDS), 'Pack inventory changed')
    print('PIN private pack SHA256 ' + PACK_SHA)
    print('Independent unchanged-reference executions; exact Python types, chronological states, ordered reads, paid counts, budgets, public-only schema and source scan.')
    totals = []
    for id in ids:
        path = DATA / (id + '.json')
        require(path.is_file(), 'Required JSON missing: ' + str(path.relative_to(ROOT)))
        totals.append(verify_document(by_id[id], json.loads(path.read_text()), quests))
        print('SHA256 ' + str(path.relative_to(ROOT)) + ' ' + hashlib.sha256(path.read_bytes()).hexdigest())
    counts = [sum(t[i] for t in totals) for i in range(4)]
    print(f'PASS TOTAL: {len(ids)} exact IDs; {counts[0]} unchanged public cases; {counts[1]} worked frames; {counts[2]} actual indexed reads; {counts[3]} opening frames.')
    print('LIMITS: local Python/public teaching validation only; no production runner, hidden Submit, browser geometry, playback/Pause, reduced-motion, accessibility or learner-comprehension claim. Seam public cases omit n=1; Smooth public cases omit right-ordered-half branch. Integration/Your-run preservation requires parent acceptance.')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, TypeError, SyntaxError) as error:
        print('FAIL: ' + str(error), file=sys.stderr)
        sys.exit(1)
