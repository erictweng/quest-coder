import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_TOTAL_MS, STILL_U, beatAt, beatStart, nextBeatStart, previousBeatStart, skipTime, storySeenKey, totalMs, validateStory, type StoryBeat } from "../../lib/story-beats.ts";
import { STORY_PICTURE_IDS, STORY_SCENES } from "../../lib/story-scenes.ts";

const beats: StoryBeat[] = [
  { picture: "bramblehorn/shrine", caption: "one", ms: 2000 },
  { picture: "bramblehorn/uproot", caption: "two", ms: 3000 },
  { picture: "bramblehorn/taunt", caption: "three", kind: "taunt", ms: 1000 }
];

test("the timeline maps a time to a beat and its progress", () => {
  assert.equal(totalMs(beats), 6000);
  assert.deepEqual(beatAt(beats, 0), { index: 0, u: 0, startMs: 0, done: false });
  assert.deepEqual(beatAt(beats, 1000), { index: 0, u: 0.5, startMs: 0, done: false });
  assert.deepEqual(beatAt(beats, 2000), { index: 1, u: 0, startMs: 2000, done: false });
  assert.deepEqual(beatAt(beats, 4999), { index: 1, u: 0.9996666666666667, startMs: 2000, done: false });
  assert.deepEqual(beatAt(beats, 5500), { index: 2, u: 0.5, startMs: 5000, done: false });
  // Past the end: the last beat, finished.
  assert.deepEqual(beatAt(beats, 6000), { index: 2, u: 1, startMs: 5000, done: true });
  assert.deepEqual(beatAt(beats, 99_999), { index: 2, u: 1, startMs: 5000, done: true });
  // Before the start never goes negative.
  assert.deepEqual(beatAt(beats, -5), { index: 0, u: 0, startMs: 0, done: false });
  assert.deepEqual(beatAt([], 10), { index: 0, u: 1, startMs: 0, done: true });
});

test("beat starts, Next ▶ / ◀ Back stepping and Skip", () => {
  assert.deepEqual([0, 1, 2, 3].map((i) => beatStart(beats, i)), [0, 2000, 5000, 6000]);
  assert.equal(nextBeatStart(beats, 0), 2000);
  assert.equal(nextBeatStart(beats, 2500), 5000);
  // On the last beat, Next ends the intro.
  assert.equal(nextBeatStart(beats, 5500), 6000);
  assert.equal(previousBeatStart(beats, 5500), 2000);
  assert.equal(previousBeatStart(beats, 500), 0);
  assert.equal(skipTime(beats), 6000);
  // Reduced motion shows every beat as a late still so bubbles are up and the picture has settled.
  assert.ok(STILL_U > 0.8 && STILL_U < 1);
  assert.equal(storySeenKey("boss-old-bramblehorn"), "quest-coder:story-seen:boss-old-bramblehorn");
});

test("validateStory accepts the real shape and rejects the usual mistakes", () => {
  const good = {
    intro: { beats: Array.from({ length: 6 }, (_, i) => ({ picture: "bramblehorn/shrine", caption: `beat ${i}`, ms: 2500, ...(i === 3 ? { kind: "taunt" } : {}) })) },
    panels: [{ picture: "bramblehorn/panel-stairs", caption: "n stairs." }],
    example: [{ call: "f(3)", result: "3", note: "1+1+1" }]
  };
  assert.deepEqual(validateStory(good, STORY_PICTURE_IDS), []);
  assert.deepEqual(validateStory(null), []);
  assert.deepEqual(validateStory(undefined), []);
  assert.deepEqual(validateStory({ panels: good.panels }), []);
  const bad = (story: unknown) => validateStory(story, STORY_PICTURE_IDS);
  assert.match(bad({ intro: { beats: [{ picture: "nope", caption: "x", ms: 2000 }] } }).join("\n"), /not a known scene/);
  assert.match(bad({ intro: { beats: [{ picture: "bramblehorn/shrine", text: "x", ms: 2000 }] } }).join("\n"), /text: unknown key/);
  assert.match(bad({ intro: { beats: [{ picture: "bramblehorn/shrine", caption: "x", ms: 2000, kind: "shout" }] } }).join("\n"), /kind must be/);
  assert.match(bad({ intro: { beats: [{ picture: "bramblehorn/shrine", caption: "x", ms: 500 }] } }).join("\n"), /ms must be an integer/);
  assert.match(bad({ intro: { beats: [{ picture: "bramblehorn/shrine", caption: "x", ms: 2000 }] } }).join("\n"), /total 2000 ms/);
  assert.match(bad({ intro: { beats: Array.from({ length: 11 }, () => ({ picture: "bramblehorn/shrine", caption: "x", ms: 3000 })) } }).join("\n"), /11 beats/);
  assert.match(bad({ panels: [{ picture: "bramblehorn/panel-stairs", caption: "x".repeat(121) }] }).join("\n"), /longer than 120/);
  assert.match(bad({ panels: [{ picture: "bramblehorn/panel-stairs" }] }).join("\n"), /caption must be/);
  assert.match(bad({ extra: 1 }).join("\n"), /unknown key/);
  assert.match(bad({ example: [{ call: "f(1)" }] }).join("\n"), /result must be/);
  assert.ok(MAX_TOTAL_MS >= 30_000);
});

test("every story picture poses deterministically for any progress", () => {
  for (const [id, scene] of Object.entries(STORY_SCENES)) {
    for (const u of [0, 0.25, 0.5, 0.9, 1]) {
      const a = scene.pose(u), b = scene.pose(u);
      assert.deepEqual(a, b, `${id} @ ${u}`);
      if ("rise" in a) assert.ok(a.rise >= 0 && a.rise <= 1.05 && a.stairs >= 0 && a.stairs <= 1, `${id} @ ${u} in range`);
      else assert.ok(a.u >= 0 && a.u <= 1 && a.fall >= 0 && a.fall <= 1, `${id} @ ${u} in range`);
    }
  }
  // Bramblehorn rises with gravity (slow start, fast landing) and lands with a thud.
  const uproot = STORY_SCENES["bramblehorn/uproot"].pose;
  assert.ok(uproot(0.2).rise < 0.1 && uproot(0.6).rise > 0.5 && uproot(0.6).rise < 0.6);
  assert.ok(uproot(0.82).rise > 1, "thud stretches up");
  assert.ok(uproot(0.9).rise < 1, "then settles");
  assert.equal(uproot(1).rise, 1);
  // The stairs grow with ease-out, without suggesting that routes change the stairs.
  const stairs = STORY_SCENES["bramblehorn/stairs"].pose;
  assert.ok(stairs(0.4).stairs > 0.7 && !stairs(0.4).cracks && !stairs(0.9).cracks);
  // The ghost climber shows one step, then a vault of two.
  const moves = STORY_SCENES["bramblehorn/moves"].pose;
  assert.equal(moves(0.45).ghost?.step, 1);
  assert.equal(moves(0.95).ghost?.step, 3);
  // Crumble ends with both lowest steps gone.
  assert.equal(STORY_SCENES["bramblehorn/crumble"].pose(1).crumble, 1);
});
