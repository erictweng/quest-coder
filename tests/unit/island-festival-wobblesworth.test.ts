import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const lessons = JSON.parse(read('content/teaching/island-festival/wobblesworth.json'));
const ids = ['wobble-read-dance-card', 'wobble-so-many-lefts', 'wobble-one-step', 'wobble-whole-dance', 'boss-home-yet'];
const pack = JSON.parse(read('content/server/tutorial-island-wobblesworth.json'));
const challenges = [...pack.quests, pack.boss];
const fields = ['id', 'title', 'goal', 'openingScenes', 'example', 'success', 'handoff', 'reviewNotes'].sort();

test('all five assigned IDs use only the public approved schema', () => {
  assert.deepEqual(lessons.map((q: { id: string }) => q.id), ids);
  for (const q of lessons) {
    assert.deepEqual(Object.keys(q).sort(), fields);
    assert.deepEqual(Object.keys(q.example).sort(), ['expected', 'input']);
    assert.ok(q.reviewNotes.length);
    for (const scene of q.openingScenes) {
      assert.deepEqual(Object.keys(scene).sort(), ['action', 'animation', 'caption', 'ms', 'props', 'stage']);
      assert.equal(scene.stage, 'walk');
      assert.ok(scene.action.trim() && scene.caption.trim());
      assert.ok(Number.isInteger(scene.ms) && scene.ms > 0 && scene.ms <= 6000);
      assert.ok(scene.props.length && scene.props.every((p: unknown) => typeof p === 'string'));
    }
  }
});

test('first Run examples remain exact, with zero/empty/tuple/Boolean results', () => {
  for (const q of lessons) {
    const first = challenges.find(c => c.id === q.id).tests.run[0];
    assert.deepEqual(q.example, { input: first.input, expected: first.expected });
  }
  assert.equal(lessons[0].example.expected, 0);
  assert.equal(lessons[1].example.expected, 0);
  assert.deepEqual(lessons[2].example.expected, [1, 0]);
  assert.deepEqual(lessons[3].example.expected, [0, 0]);
  assert.equal(lessons[4].example.expected, true);
});

test('approved mock projection is exact, not an invented replacement storyboard', () => {
  assert.equal(createHash('sha256').update(read('content/teaching/island-festival/wobblesworth.json')).digest('hex'),
    '8a4dbc1189e5f4164b98e1939773feeeb8c6c2882e6cb67595cfc581e14cf9a4');
});

test('counting stands still; movement preserves positive-up and fresh inputs', () => {
  for (const q of lessons.slice(0, 2)) {
    assert.ok(q.openingScenes.every((s: { animation: string }) => s.animation !== 'move'));
  }
  assert.match(lessons[2].openingScenes[1].action, /increasing y upward/);
  assert.match(lessons[2].openingScenes[3].action, /from \(0, 0\) to \(1, 0\)/);
  assert.match(lessons[3].openingScenes[2].action, /resetting the marker/);
  assert.match(lessons[3].openingScenes[3].action, /\(1, 0\), \(2, 0\), \(2, 1\), then \(1, 1\)/);
  assert.match(lessons[3].success, /Never add a return-home move/);
});

test('False stays away; invitation is separately offered from the actual tile', () => {
  const boss = lessons[4];
  assert.match(boss.success, /False: he stays at the computed tile/);
  assert.doesNotMatch(boss.success, /invitation/);
  assert.match(boss.handoff, /From where he stands.*invitation/);
  assert.match(boss.reviewNotes.join(' '), /separate story beat/);
  const teaching = JSON.parse(read('content/teaching/tutorial-island.json')).find((q: { id: string }) => q.id === boss.id);
  const negatives = teaching.examples.filter((e: { result: unknown }) => e.result === false);
  assert.ok(negatives.length > 0);
  for (const example of negatives) {
    assert.notDeepEqual(example.frames.at(-1).visual.position, [0, 0]);
    assert.equal(example.frames.at(-1).resultText, 'False');
  }
});

test('no reference source or private solution metadata in public additions', () => {
  const text = JSON.stringify(lessons);
  assert.doesNotMatch(text, /"(?:solution|workedConcept|starterCode|tests|rewards|unlock)"\s*:/);
  for (const c of challenges) {
    for (const line of c.solution.code.split('\n').map((s: string) => s.trim())) {
      if (line.length > 12 && !/^(def |class |#)/.test(line)) {
        assert.ok(!JSON.stringify(lessons).includes(JSON.stringify(line).slice(1, -1)), c.id);
      }
    }
  }
});

test('grading packs, existing worked examples and cards remain byte-identical to pinned main', () => {
  const hashes = {
    'content/server/tutorial-island-wobblesworth.json': '1d9402dc746ff42919099d907db2dc02173fe586bfab7847b5cbe14fc6c31256',
    'content/public/tutorial-island-wobblesworth.json': '0b274e8bded8a2fc71743d14bac7e090ee769b6d253ac264dd47b022a8fbdc81',
    'content/teaching/tutorial-island.json': '284e49e06ec181ab07c547b75c7de015b8edad673babb580d2d7b7d0d61e3573',
    'content/teaching/tutorial-island-cards.json': '695d90e6f00bd93fe371198dcc754eb3c78443bd2f03647c55c45b474d468c00',
  };
  for (const [path, hash] of Object.entries(hashes)) {
    assert.equal(createHash('sha256').update(read(path)).digest('hex'), hash, path);
  }
});
