import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { hasStoryIntro, hasStoryPanels, totalMs, validateStory } from "../../lib/story-beats.ts";
import { STORY_PICTURE_IDS } from "../../lib/story-scenes.ts";

/** Pack `story` fields (intro beats + illustrated-statement panels): shape in every pack, content for the Forest boss. */
const dir = (d: string) => readdirSync(d).filter((f) => f.endsWith(".json")).sort();
const load = (d: string) => dir(d).map((f) => JSON.parse(readFileSync(`${d}/${f}`, "utf8")));
const serverPacks = load("content/server");
const publicPacks = load("content/public");
const challengesOf = (pack: any) => [...pack.quests, pack.boss];

test("every story in every pack has the shape the strip can draw; story is optional everywhere", () => {
  for (const pack of [...serverPacks, ...publicPacks]) {
    for (const challenge of challengesOf(pack)) {
      assert.deepEqual(validateStory(challenge.story, STORY_PICTURE_IDS), [], `${pack.slug} ${challenge.id}`);
      // The caption key is `caption`: the privacy check treats any public `text` key as hint text.
      assert.ok(!JSON.stringify(challenge.story ?? null).includes('"text"'), `${pack.slug} ${challenge.id} story uses caption, not text`);
    }
  }
});

test("the public projection carries each story unchanged (it is browser content)", () => {
  for (const pack of serverPacks) {
    const pub = publicPacks.find((p) => p.slug === pack.slug);
    assert.ok(pub, `${pack.slug} public pack`);
    for (const challenge of challengesOf(pack)) {
      const projected = challengesOf(pub).find((c: any) => c.id === challenge.id);
      assert.deepEqual(projected.story ?? null, challenge.story ?? null, `${pack.slug} ${challenge.id}`);
    }
  }
});

test("Old Bramblehorn: 7 beats (the thought held 4 s, ≈22.5 s in all), 3 panels and the example lines", () => {
  const forest = serverPacks.find((p) => p.slug === "forest-of-patience-climbing-stairs");
  const story = forest.boss.story;
  assert.ok(hasStoryIntro(story) && hasStoryPanels(story));
  const beats = story.intro.beats;
  assert.equal(beats.length, 7);
  assert.equal(totalMs(beats), 22_500);
  assert.deepEqual(beats.map((b: any) => b.kind ?? null), [null, null, null, "taunt", "thought", null, null]);
  assert.equal(beats[3].caption, "I bet you can't reach me.");
  assert.equal(beats[4].ms, 4000, "the thought beat is held longest");
  assert.ok(beats.every((b: any) => b.ms >= 2500 && b.ms <= 4000));
  assert.deepEqual(beats.map((b: any) => b.picture), ["bramblehorn/shrine", "bramblehorn/uproot", "bramblehorn/stairs", "bramblehorn/taunt", "bramblehorn/thought", "bramblehorn/moves", "bramblehorn/crumble"]);
  assert.equal(story.panels.length, 3);
  assert.match(story.panels[0].caption, /^n stairs of living wood/);
  assert.match(story.panels[2].caption, /distinct way to the top/);
  assert.deepEqual((story.example ?? []).map((line: any) => `${line.call} → ${line.result}`), ["climbStairs(3) → 3", "climbStairs(5) → 8"]);
  // The example answers agree with the problem (and with the public Run case n = 5).
  const ways = (n: number) => { let a = 1, b = 1; for (let i = 2; i <= n; i++) [a, b] = [b, a + b]; return b; };
  assert.equal(ways(3), 3);
  assert.equal(ways(5), 8);
  assert.equal(forest.boss.tests.run.find((c: any) => c.input.n === 5)?.expected, 8);
});
