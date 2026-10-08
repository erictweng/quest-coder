#!/usr/bin/env python3
"""Verify Worker D's public story projection using unchanged real runner references.

Run from any directory with Python 3. No npm, service, scratch files or network.
Trusted reference execution uses the actual runner in-process, not a fake grader.
This verifies content, not UI/progression/cinematic runtime (integration owns that).
"""
from __future__ import annotations

from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from runner.quest_runner import run_challenge  # noqa: E402

IDS = (
    'joust-read-the-shout', 'joust-write-it-down', 'joust-doesnt-count',
    'joust-crowd-goes-wild', 'joust-combo', 'boss-grand-tournament',
    'goblin-peek-last-coin', 'goblin-snip', 'goblin-digit-stew',
    'goblin-tax-form', 'goblin-digits-divide', 'boss-shrinking-spell',
)
FIELDS = {'id', 'title', 'goal', 'openingScenes', 'example', 'success', 'handoff', 'reviewNotes'}
SCENE_FIELDS = {'action', 'caption', 'ms', 'stage', 'animation', 'props'}
DEPARTURE = 'You are ready now. It’s time to set you off.'
CONTENT = ROOT / 'content/teaching/island-festival/joust-goblin.json'
EVIDENCE = ROOT / 'docs/evidence/island-festival/joust-goblin'


def read_json(path):
    return json.loads(path.read_text())


def same(actual, expected):
    """Type-sensitive equality, including list elements (bool is not integer)."""
    if type(actual) is not type(expected):
        return False
    if isinstance(actual, list):
        return len(actual) == len(expected) and all(same(a, b) for a, b in zip(actual, expected))
    if isinstance(actual, dict):
        return actual.keys() == expected.keys() and all(same(actual[k], expected[k]) for k in actual)
    return actual == expected


def execute(pack, question, case):
    original = deepcopy(case)
    result = run_challenge(
        question['solution']['code'], question, pack['runtime'], [deepcopy(case)],
        replay_test=deepcopy(case), mode='run', isolate=False, total_budget_ms=10000,
    )
    replay = result['replay']
    assert result['passed'] and replay['status'] == 'passed', (question['id'], case['id'], replay['status'])
    assert same(replay['actual'], case['expected']), (question['id'], case['id'], replay['actual'])
    assert case == original, 'A run mutated a later example input'
    return replay


def traced_locals(question, inp):
    """Independent line/return snapshots for existing worked-frame state checks."""
    source = question['solution']['code']
    env = {}
    exec(compile(source, '<festival-reference>', 'exec'), env)
    states = []
    previous = sys.gettrace()

    def trace(frame, event, arg):
        if frame.f_code.co_filename == '<festival-reference>' and event in ('line', 'return'):
            states.append(deepcopy(dict(frame.f_locals)))
        return trace

    try:
        sys.settrace(trace)
        actual = env[question['entrypoint']](**deepcopy(inp))
    finally:
        sys.settrace(previous)
    return actual, states


def main():
    rows = read_json(CONTENT)
    manifest = read_json(EVIDENCE / 'manifest.json')
    assert tuple(row['id'] for row in rows) == IDS
    assert manifest['ids'] == list(IDS)
    assert manifest['groups'] == [list(IDS[i:i + 3]) for i in range(0, len(IDS), 3)]
    assert sha256(CONTENT.read_bytes()).hexdigest() == manifest['approvedProjectionSha256']
    for relative, digest in manifest['protectedSha256'].items():
        assert sha256((ROOT / relative).read_bytes()).hexdigest() == digest, relative
    questions = {}
    for slug in ('royal-joust', 'numerology-goblin'):
        pack = read_json(ROOT / f'content/server/tutorial-island-{slug}.json')
        for question in [*pack['quests'], pack['boss']]:
            questions[question['id']] = (pack, question)
    assert set(questions) == set(IDS)
    lessons = {row['id']: row for row in read_json(ROOT / 'content/teaching/tutorial-island.json')}
    payload = CONTENT.read_text()
    compact = re.sub(r'\s+', '', payload)
    public_count = worked_count = frame_count = state_count = 0
    evidence_rows = []
    for index, row in enumerate(rows):
        qid = row['id']
        pack, question = questions[qid]
        assert set(row) == FIELDS, qid
        assert set(row['example']) == {'input', 'expected'}
        for key in ('title', 'goal', 'success', 'handoff'):
            assert isinstance(row[key], str) and row[key].strip()
        assert isinstance(row['reviewNotes'], list) and all(isinstance(x, str) and x for x in row['reviewNotes'])
        assert 5 <= len(row['openingScenes']) <= 6
        for scene in row['openingScenes']:
            assert set(scene) == SCENE_FIELDS
            assert scene['stage'] == ('joust' if index < 6 else 'goblin')
            assert scene['animation'] in {'enter', 'point', 'move', 'compare', 'erase', 'write', 'idle', 'count'}
            assert type(scene['ms']) is int and 3000 <= scene['ms'] <= 6000
            assert isinstance(scene['props'], list) and all(isinstance(x, str) and x for x in scene['props'])
            assert all(isinstance(scene[k], str) and scene[k].strip() for k in ('action', 'caption'))
            assert DEPARTURE not in json.dumps(scene, ensure_ascii=False)
        first = question['tests']['run'][0]
        assert same(row['example'], {key: first[key] for key in ('input', 'expected')}), qid
        source = question['solution']['code']
        assert source not in payload and json.dumps(source)[1:-1] not in payload
        assert re.sub(r'\s+', '', source) not in compact
        for line in source.splitlines():
            line = line.strip()
            if len(line) > 12 and not line.startswith(('def ', 'class ', '#')):
                assert line not in payload, (qid, 'solution line leaked')
        for case in question['tests']['run']:
            replay = execute(pack, question, case)
            public_count += 1
            evidence_rows.append({'id': qid, 'case': case['id'], 'kind': 'public Run',
                                  'actual': replay['actual'], 'type': type(replay['actual']).__name__,
                                  'events': len(replay['events'])})
        for number, example in enumerate(lessons[qid]['examples']):
            case = {'id': f'worked-{number}', 'input': example['input'], 'expected': example['result']}
            replay = execute(pack, question, case)
            actual, states = traced_locals(question, example['input'])
            assert same(actual, example['result'])
            assert type(actual).__name__ == example['resultType']
            assert repr(actual) == example['resultText']
            checkpoint = 0
            for i, frame in enumerate(example['frames']):
                frame_count += 1
                assert frame['final'] == (i == len(example['frames']) - 1)
                if frame['final']:
                    assert frame['resultText'] == repr(actual)
                state = frame['state']
                if state:
                    matches = [j for j in range(checkpoint, len(states))
                               if all(k in states[j] and same(states[j][k], v) for k, v in state.items())]
                    assert matches, (qid, number, i, 'worked state not found in execution order')
                    checkpoint = matches[0]
                    state_count += 1
                visual = frame['visual']
                if visual['kind'] == 'joust':
                    assert all(type(x) is int for x in visual['scores'])
                    if 'scroll' in state:
                        assert visual['scores'] == state['scroll']
                    if frame['final'] and isinstance(actual, list):
                        assert visual['scores'] == actual
                    if 'converted' in visual:
                        assert visual['converted'] == int(visual['text'])
                if visual['kind'] == 'goblin':
                    if 'removed' in visual:
                        assert visual['removed'] == visual['original'] % 10
                        assert int(''.join(map(str, visual['retained'])) or '0') == visual['original'] // 10
                    if 'remainder' in visual:
                        assert visual['remainder'] == visual['original'] % visual['digit']
                        assert visual['qualifies'] == (visual['remainder'] == 0)
            worked_count += 1
            evidence_rows.append({'id': qid, 'case': case['id'], 'kind': 'existing Worked example',
                                  'actual': replay['actual'], 'type': type(replay['actual']).__name__,
                                  'events': len(replay['events'])})
        print(f'PASS {qid}: {len(question["tests"]["run"])} public Run + {len(lessons[qid]["examples"])} existing Worked examples')
        if (index + 1) % 3 == 0:
            print(f'PASS group {index // 3 + 1}: 3 exact inventory IDs')
    # Independent, valid-domain guards, not hidden grading data or new public cases.
    guards = [
        ('boss-grand-tournament', {'operations': ['-2', 'D', '+']}, -12),
        ('boss-grand-tournament', {'operations': ['1', 'C']}, 0),
        ('joust-crowd-goes-wild', {'scroll': [0]}, [0, 0]),
        ('goblin-tax-form', {'n': 101}, -2),
        ('goblin-digits-divide', {'num': 23}, 0),
    ]
    for i, (qid, inp, expected) in enumerate(guards):
        pack, question = questions[qid]
        execute(pack, question, {'id': f'guard-{i}', 'input': inp, 'expected': expected})
    finale = rows[5]
    assert DEPARTURE in finale['success'] and DEPARTURE in finale['handoff']
    assert 'authoritative passing final Submit' in finale['success']
    assert 'zero or a negative total' in finale['success']
    assert 'boards and sails' in finale['handoff']
    assert 'never sail away' in ' '.join(rows[-1]['reviewNotes'])
    assert "player's existing main journey" in rows[-1]['handoff']
    assert all(DEPARTURE not in json.dumps(row, ensure_ascii=False) for row in rows[6:])
    summary = {'ids': len(rows), 'groups': 4, 'publicRunCases': public_count,
               'workedExamples': worked_count, 'visualFrames': frame_count,
               'monotonicStates': state_count, 'boundaryGuards': len(guards),
               'protectedFiles': len(manifest['protectedSha256']), 'results': evidence_rows}
    if '--json' in sys.argv:
        print(json.dumps(summary, indent=2))
    print(f'PASS 12 IDs; {public_count} public Run; {worked_count} Worked examples; '
          f'{frame_count} frames; {state_count} monotonic states; {len(guards)} signed/zero guards; '
          f'{len(manifest["protectedSha256"])} byte-identical protected files; privacy allowlist.')


if __name__ == '__main__':
    main()
