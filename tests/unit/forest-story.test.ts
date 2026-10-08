import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { FOREST_BEATS, ROOT_ROWS, forestPose, type ForestActor } from "../../lib/forest-story.ts";
import { STORY_PICTURE_IDS } from "../../lib/story-scenes.ts";
import { beatAt, totalMs, validateStory, type Story } from "../../lib/story-beats.ts";
const pack = JSON.parse(readFileSync(new URL("../../content/server/forest-of-patience-climbing-stairs.json", import.meta.url), "utf8"));
test("Forest stories are registered, readable, bounded and independent from replay cases", () => {
  for (const [i, actor] of (Object.keys(FOREST_BEATS) as ForestActor[]).entries()) {
    const q = pack.quests[i], story: Story = q.story;
    assert.deepEqual(validateStory(story, STORY_PICTURE_IDS), []);
    const beats = story.intro!.beats;
    assert.deepEqual(beats.map(b => b.picture), FOREST_BEATS[actor].filter(a => a !== "hello").map(a => `${actor}/${a}`));
    assert.ok(beats.every(b => !b.kind && b.ms >= b.caption.split(/\s+/).length * 160));
    assert.equal(beatAt(beats, totalMs(beats)).done, true);
    assert.equal(story.panels!.length, 4);
    assert.ok(!JSON.stringify(q).includes("feather"));
    assert.ok(q.tests.run.some((c: {id: string}) => c.id === q.tests.replayCaseId));
  }
  assert.match(pack.quests[0].problem.statement, /any correct method/);
  assert.equal(pack.quests[1].story.example[0].result, "2");
  assert.equal(pack.quests[2].story.example[0].result, "[1, 2, 1]");
});
test("encounter actions move deterministically: approach, protect, flight, catch, erasure and chalk", () => {
  for (const actor of Object.keys(FOREST_BEATS) as ForestActor[]) for (const action of FOREST_BEATS[actor]) {
    assert.deepEqual(forestPose(actor, action, .4), forestPose(actor, action, .4));
    assert.equal(forestPose(actor, action, -1).u, 0);
    assert.equal(forestPose(actor, action, 2).u, 1);
  }
  assert.ok(forestPose("pip", "approach", 0).playerX < forestPose("pip", "approach", 1).playerX);
  assert.ok(forestPose("pip", "protect", 0).actorX > forestPose("pip", "protect", 1).actorX);
  assert.ok(forestPose("ulla", "swoop", 0).actorX > forestPose("ulla", "swoop", 1).actorX);
  assert.ok(forestPose("ulla", "bonk", .5).actorY < forestPose("ulla", "bonk", 1).actorY);
  const fall = (u: number) => forestPose("mallow", "catch", u).fall;
  assert.ok(fall(.6) - fall(.4) > fall(.4) - fall(.2), "fall accelerates under gravity");
  assert.equal(forestPose("mallow", "erase", 0).rows, 6);
  assert.equal(forestPose("mallow", "erase", 1).rows, 1);
  assert.equal(forestPose("mallow", "build", 1).rows, 3);
  assert.deepEqual([.1, .5, .9].map(u => forestPose("pip", "return", u).answer), [1,6,8]);
});
test("illustrated roots obey the same recurrence and return a whole row", () => {
  assert.deepEqual(ROOT_ROWS[0], [1]);
  for (let r=1; r<ROOT_ROWS.length; r++) for (let c=0; c<=r; c++) {
    assert.equal(ROOT_ROWS[r][c], c === 0 || c === r ? 1 : ROOT_ROWS[r-1][c-1]+ROOT_ROWS[r-1][c]);
  }
  assert.equal(ROOT_ROWS[4][2], 6);
  assert.deepEqual(ROOT_ROWS[5], [1,5,10,10,5,1]);
});
