#!/usr/bin/env python3
"""Independent public-content + real-runner checks; no server or scratch inputs needed."""
from __future__ import annotations

import copy
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from runner.quest_runner import grading_contract, run_submission  # noqa: E402
from runner.quest_runner_cli import budget_limit, budget_unit, case_budget  # noqa: E402

IDS = ['wobble-read-dance-card', 'wobble-so-many-lefts', 'wobble-one-step',
       'wobble-whole-dance', 'boss-home-yet']
PINNED_MAIN = '2b68effcf5c3de4af30223ebdf50ae3850bee4c2'
HASHES = {
    'content/server/tutorial-island-wobblesworth.json': '1d9402dc746ff42919099d907db2dc02173fe586bfab7847b5cbe14fc6c31256',
    'content/public/tutorial-island-wobblesworth.json': '0b274e8bded8a2fc71743d14bac7e090ee769b6d253ac264dd47b022a8fbdc81',
    'content/teaching/tutorial-island.json': '284e49e06ec181ab07c547b75c7de015b8edad673babb580d2d7b7d0d61e3573',
    'content/teaching/tutorial-island-cards.json': '695d90e6f00bd93fe371198dcc754eb3c78443bd2f03647c55c45b474d468c00',
}
CONTENT = ROOT / 'content/teaching/island-festival/wobblesworth.json'
APPROVED_HASH = '8a4dbc1189e5f4164b98e1939773feeeb8c6c2882e6cb67595cfc581e14cf9a4'
FIELDS = {'id', 'title', 'goal', 'openingScenes', 'example', 'success', 'handoff', 'reviewNotes'}
SCENE_FIELDS = {'action', 'caption', 'ms', 'stage', 'animation', 'props'}


def trace_reference(challenge, arguments):
    """Private evidence: before-line and return locals; never export source/locals."""
    namespace = {}
    filename = '<festival-wobblesworth-reference>'
    exec(compile(challenge['solution']['code'], filename, 'exec'), namespace)
    snapshots = []

    def trace(frame, event, arg):
        if frame.f_code.co_filename == filename and event in ('line', 'return'):
            snapshots.append(copy.deepcopy(dict(frame.f_locals)))
        return trace

    old_trace = sys.gettrace()
    try:
        sys.settrace(trace)
        actual = namespace[challenge['entrypoint']](**copy.deepcopy(arguments))
    finally:
        sys.settrace(old_trace)
    return actual, snapshots


def check_frames(challenge, example):
    actual, snapshots = trace_reference(challenge, example['input'])
    assert type(actual).__name__ == example['resultType']
    assert json.loads(json.dumps(actual)) == example['result']
    cursor = 0
    for frame in example['frames']:
        visual = frame['visual']
        required = dict(frame['state'])
        if challenge['id'] in IDS[:2]:
            assert visual['position'] == [0, 0], 'Counting cannot walk'
            required['steps' if challenge['id'] == IDS[0] else 'count'] = visual['count']
        else:
            required.update(zip(('x', 'y'), visual['position']))
        for index in range(cursor, len(snapshots)):
            if all(snapshots[index].get(k) == v for k, v in required.items()):
                cursor = index
                break
        else:
            raise AssertionError(f"{challenge['id']}: frame is not a monotonic reference state")
    if challenge['id'] == 'boss-home-yet':
        final = example['frames'][-1]['visual']['position']
        assert (final == [0, 0]) is actual, 'False must stay away from home'
    return len(example['frames'])


def main():
    for path, expected in HASHES.items():
        assert hashlib.sha256((ROOT / path).read_bytes()).hexdigest() == expected, path
    assert hashlib.sha256(CONTENT.read_bytes()).hexdigest() == APPROVED_HASH
    lessons = json.loads(CONTENT.read_text())
    assert [q['id'] for q in lessons] == IDS
    pack = json.loads((ROOT / 'content/server/tutorial-island-wobblesworth.json').read_text())
    challenges = {q['id']: q for q in [*pack['quests'], pack['boss']]}
    teaching = {q['id']: q for q in json.loads((ROOT / 'content/teaching/tutorial-island.json').read_text())}
    scenes = cases = examples = frames = 0
    # Keep the authoring/checklist grouping at three, then two.
    for group in (lessons[:3], lessons[3:]):
        for lesson in group:
            assert set(lesson) == FIELDS
            assert set(lesson['example']) == {'input', 'expected'}
            assert all(isinstance(lesson[k], str) and lesson[k].strip()
                       for k in ('id', 'title', 'goal', 'success', 'handoff'))
            assert lesson['reviewNotes'] and all(isinstance(n, str) for n in lesson['reviewNotes'])
            for scene in lesson['openingScenes']:
                assert set(scene) == SCENE_FIELDS
                assert scene['stage'] == 'walk'
                assert scene['animation'] in {'enter', 'point', 'idle', 'compare', 'move', 'write'}
                assert type(scene['ms']) is int and 0 < scene['ms'] <= 6000
                assert all(isinstance(scene[k], str) and scene[k].strip() for k in ('action', 'caption'))
                assert scene['props'] and all(isinstance(p, str) for p in scene['props'])
                if lesson['id'] in IDS[:2]:
                    assert scene['animation'] != 'move'
                scenes += 1
            challenge = challenges[lesson['id']]
            public_tests = challenge['tests']['run']
            assert lesson['example'] == {k: public_tests[0][k] for k in ('input', 'expected')}
            # Real existing runner, with unchanged public cases and configured replay.
            replay = next(t for t in public_tests if t['id'] == challenge['tests']['replayCaseId'])
            result = run_submission(challenge['solution']['code'], public_tests,
                                    quest_id=challenge['id'], entrypoint=challenge['entrypoint'],
                                    budget_limit=budget_limit(challenge, public_tests),
                                    budget_unit=budget_unit(challenge), budget_for=case_budget(challenge),
                                    timeout_ms=2000, mode='run', replay_test=replay,
                                    contract=grading_contract(challenge))
            assert result['passed'], (challenge['id'], result['status'])
            cases += len(result['cases'])
            for example in teaching[lesson['id']]['examples']:
                frames += check_frames(challenge, example)
                examples += 1
            text = json.dumps(lesson, ensure_ascii=False)
            assert challenge['solution']['code'] not in text
            for line in challenge['solution']['code'].splitlines():
                line = line.strip()
                if len(line) > 12 and not line.startswith(('#', 'def ', 'class ')):
                    assert line not in text, 'Reference source leaked into public content'
            print(f"PASS {lesson['id']}: {len(lesson['openingScenes'])} scenes; {len(public_tests)} real runner public cases")
    # Approved opening coordinates checked against real reference executions.
    one, _ = trace_reference(challenges[IDS[2]], {'x': 0, 'y': 0, 'step': 'R'})
    assert one == (1, 0)
    route = [(0, 0)]
    for move in 'RRUL':
        pos, _ = trace_reference(challenges[IDS[2]], {'x': route[-1][0], 'y': route[-1][1], 'step': move})
        route.append(pos)
    assert route == [(0, 0), (1, 0), (2, 0), (2, 1), (1, 1)]
    whole, _ = trace_reference(challenges[IDS[3]], {'path': 'RRUL'})
    assert whole == route[-1]
    boss = lessons[-1]
    assert 'False: he stays at the computed tile.' in boss['success']
    assert 'From where he stands' in boss['handoff']
    assert 'invitation' not in boss['success']
    assert 'separate story beat' in ' '.join(boss['reviewNotes'])
    print(f'PASS totals: {len(lessons)} IDs; {scenes} approved scenes; {cases} real runner public cases; {examples} unchanged worked examples; {frames} monotonic frames')
    print(f'PASS 4 pinned pack/teaching hashes match main {PINNED_MAIN}; approved content hash; source allowlist; False/invitation boundary; RRUL coordinates')


if __name__ == '__main__':
    main()
