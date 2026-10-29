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
const challengesOf = (pack: any) => [...pack.quests, ...(pack.boss ? [pack.boss] : [])];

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

test("Bramblehorn's short encounter recognizes the Seed; counting keeps stairs intact", () => {
  const forest = serverPacks.find((p) => p.slug === "forest-of-patience-climbing-stairs");
  const story = forest.boss.story;
  assert.ok(hasStoryIntro(story) && hasStoryPanels(story));
  assert.equal(story.intro.beats.length, 6);
  assert.ok(totalMs(story.intro.beats) <= 35_000);
  assert.match(story.intro.beats[1].caption, /finally made it here/);
  assert.ok(!JSON.stringify(story).match(/crumbl|splinter|plant the Seed/i));
  assert.equal(story.panels.length, 3);
  assert.match(story.panels[2].caption, /exactly on top and stop/);
  assert.deepEqual((story.example ?? []).map((line: any) => `${line.call} → ${line.result}`), ["climbStairs(3) → 3", "climbStairs(5) → 8"]);
});
