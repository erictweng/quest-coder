import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { festivalSceneState } from "../../lib/island-festival-scene-state.ts";
import { STILL_U } from "../../lib/story-beats.ts";

const content = ["dragon", "wobblesworth", "masquerade", "joust-goblin"].flatMap(name => JSON.parse(readFileSync(new URL(`../../content/teaching/island-festival/${name}.json`, import.meta.url), "utf8")) as { id: string; openingScenes: { animation: string; action: string }[]; example: { input: Record<string, unknown>; expected: unknown } }[]);
const state = (id: string, scene: number, u = STILL_U) => {
  const value = festivalSceneState(id, scene, u); assert.ok(value, `${id}:${scene} must project`); return value;
};
const item = (id: string, scene: number, key: string, u = STILL_U) => {
  const value = state(id, scene, u).items.find(x => x.key === key); assert.ok(value, `${id}:${scene} needs ${key}`); return value;
};

test("all 28 approved stories have bounded, distinct action geometry, not only captions", () => {
  assert.equal(content.length, 28);
  assert.equal(new Set(content.map(x => x.id)).size, 28);
  for (const story of content) {
    const frames = story.openingScenes.slice(1).map((_, i) => state(story.id, i + 1));
    assert.ok(new Set(frames.map(s => JSON.stringify(s.items))).size >= 3, story.id);
    for (const [i, frame] of frames.entries()) {
      assert.equal(new Set(frame.items.map(x => x.key)).size, frame.items.length, `${story.id}:${i+1} duplicate objects`);
      assert.ok(frame.items.some(x => x.kind !== "label"), `${story.id}:${i+1} cannot be just prose`);
      for (const object of frame.items) {
        assert.ok(Number.isFinite(object.x) && Number.isFinite(object.y));
        assert.ok(object.x >= 172 && object.x < 580, `${story.id}:${i+1}:${object.key} x`);
        assert.ok(object.y >= 63 && object.y <= 275, `${story.id}:${i+1}:${object.key} y`);
        if (object.kind !== "label" && object.kind !== "line") {
          assert.ok(object.x + (object.w ?? 60) <= 578, `${story.id}:${i+1}:${object.key} right edge`);
          assert.ok(object.y + (object.h ?? 36) <= 280, `${story.id}:${i+1}:${object.key} bottom edge`);
        }
      }
    }
  }
});

test("Dukes uses approved z request and visits each fixed guest, including every d", () => {
  const id = "masq-how-many-dukes";
  const approved = content.find(x => x.id === id)!;
  assert.equal(approved.example.input.mask, "z");
  assert.equal(item(id, 2, "requested-mask").text, approved.example.input.mask);
  assert.equal(state(id, 2).count, 0);
  const initial = state(id, 3, 0);
  assert.equal(initial.cursor, 0); assert.deepEqual(initial.checked, []); assert.equal(initial.end, false);
  const visited: number[] = [];
  for (const u of [0, 0.15, 0.28, 0.42, 0.56, 0.7, 0.9]) {
    const s = state(id, 3, u);
    assert.equal(s.count, 0);
    const guests = s.items.filter(x => x.kind === "mask");
    assert.equal(guests.map(x => x.text).join(""), approved.example.input.guests);
    assert.deepEqual(guests.map(x => [x.x,x.y]), initial.items.filter(x => x.kind === "mask").map(x => [x.x,x.y]));
    assert.equal(guests.filter(x => x.mark === "cross").length, s.checked.length);
    visited.push(s.cursor!);
  }
  assert.deepEqual([...new Set(visited)], [0,1,2,3,4,5]);
  assert.deepEqual(state(id, 3).checked, [0,1,2,3,4]);
  assert.equal(state(id, 3).end, true);
  assert.equal(state(id, 4).result, "0");
  assert.notEqual(item(id, 3, "reading-cursor", 0).x, item(id, 3, "reading-cursor", 0.7).x);
});

test("tally book is empty first, writes a:1, then returns the entire book; new board resets", () => {
  const id = "masq-tally-book";
  assert.deepEqual(state(id, 1).book, {});
  assert.equal(item(id, 1, "tally-book").text, "");
  assert.deepEqual(state(id, 2, 0).book, {});
  assert.deepEqual(state(id, 2).book, content.find(x => x.id === id)!.example.expected);
  assert.equal(item(id, 2, "tally-book").text, "a : 1");
  assert.equal(state(id, 3).result, '{"a": 1}'); assert.equal(state(id, 3).end, true);
  assert.equal(item(id, 1, "entry-0").x, item(id, 3, "entry-0").x);
  assert.deepEqual(state(id, 4).book, {});
  assert.equal(state(id, 4).items.filter(x => x.key.startsWith("alphabet-")).length, 26);
  assert.equal(state(id, 4).items.filter(x => x.mark).length, 0);
});

test("letter presence and originality use distinct actual marks, not a common fan tableau", () => {
  const board = state("masq-every-letter", 3);
  assert.equal(board.items.filter(x => x.mark === "ring").map(x => x.text).join(""), "cdelot");
  assert.equal(board.result, "False");
  assert.equal(item("masq-every-letter", 2, "alphabet-a").mark, undefined);
  const eSquare = item("masq-every-letter", 2, "alphabet-e");
  const eLinks = state("masq-every-letter", 2).items.filter(x => x.key.startsWith("same-e-"));
  assert.equal(eLinks.length, 3);
  assert.ok(eLinks.every(x => x.x2 === eSquare.x + 12 && x.y2 === eSquare.y + 30));
  assert.notEqual(item("masq-every-letter", 2, "same-e-0", 0).x2, eLinks[0].x2);
  assert.deepEqual(state("masq-one-of-a-kind", 2).book, { a: 2, b: 2 });
  assert.equal(state("masq-one-of-a-kind", 3).result, "[]");
  assert.equal(state("boss-prize-originality", 3).result, "integer: 0");
  assert.ok(state("boss-prize-originality", 3).items.some(x => x.key === "position-to-answer"));
  assert.equal(state("boss-prize-originality", 4).result, "integer: -1");
  assert.equal(state("boss-prize-originality", 4).items.filter(x => x.kind === "mask").map(x => x.text).join(""), "aabb");
  assert.equal(item("masq-mirror-spell", 2, "mirror-back").text, "fed");
  assert.equal(item("masq-mirror-spell", 3, "mirror-back").text, "ihg");
  assert.equal(item("masq-mirror-spell", 3, "door").text, "SHUT");
});

test("reading pointer and RRUL footprints agree; follow-up scenes do not replay the walk", () => {
  const id = "wobble-whole-dance";
  for (const [u, p] of [[0,[0,0]],[0.18,[1,0]],[0.34,[2,0]],[0.5,[2,1]],[0.7,[1,1]]] as [number, number[]][]) {
    const s = state(id, 3, u); assert.deepEqual(s.position, p);
    assert.equal(s.items.filter(x => x.key.startsWith("footprint-")).length, s.cursor);
  }
  assert.deepEqual(state(id, 2).position, [0,0]);
  for (const u of [0,0.25,0.9]) {
    assert.deepEqual(state(id, 4,u).position, [1,1]);
    assert.deepEqual(state(id, 5,u).position, [1,1]);
  }
  assert.deepEqual(state("wobble-one-step", 2).position, [0,0]);
  assert.deepEqual(state("wobble-one-step", 3, 0).position, [0,0]);
  assert.deepEqual(state("wobble-one-step", 3).position, [1,0]);
  assert.deepEqual(state("boss-home-yet", 2).position, [0,1]);
  assert.equal(state("boss-home-yet", 3, 0).result, null);
  assert.deepEqual(state("boss-home-yet", 3).position, [0,0]);
  assert.equal(state("boss-home-yet", 3).result, "True");
  assert.equal(state("wobble-so-many-lefts", 2).checked.length, 4);
  assert.equal(state("wobble-read-dance-card", 2).result, "0 steps");
});

test("score reads preserve sources, append happens only once, and cancel returns the remainder", () => {
  for (const [id, before, after] of [["joust-combo", [5,2], [5,2,7]], ["joust-crowd-goes-wild", [3], [3,6]]] as const) {
    assert.deepEqual(state(id, 2).scores, before);
    assert.deepEqual(state(id, 3, 0).scores, before);
    assert.deepEqual(state(id, 3).scores, after);
    assert.deepEqual(state(id, 4, 0).scores, after);
    assert.deepEqual(state(id, 4).scores, after);
  }
  assert.equal(state("joust-combo", 2, 0).cursor, 1);
  assert.equal(state("joust-combo", 2).cursor, 0);
  assert.equal(item("joust-combo", 3, "read-newest").text, "2");
  assert.equal(item("joust-combo", 3, "read-previous").text, "5");
  assert.equal(item("joust-crowd-goes-wild", 3, "read-newest").text, "3");
  const vertical = state("joust-write-it-down", 3).items.filter(x => x.key.startsWith("scroll-line-"));
  assert.deepEqual(vertical.map(x => x.text), ["10", "-1", "3"]);
  assert.ok(vertical[0].y < vertical[1].y && vertical[1].y < vertical[2].y);
  const conversion = state("joust-write-it-down", 2).items.filter(x => x.key.startsWith("convert-"));
  assert.ok(conversion.every(x => x.x === x.x2));
  assert.deepEqual(state("joust-doesnt-count", 2).scores, [7]);
  assert.deepEqual(state("joust-doesnt-count", 3).scores, []);
  assert.equal(item("joust-doesnt-count", 3, "discarded").text, "7");
  assert.equal(state("joust-doesnt-count", 4).result, "[]");
  assert.deepEqual(state("joust-write-it-down", 2).scores, [3,-1,10]);
  assert.deepEqual(state("joust-write-it-down", 4).scores, []);
  assert.equal(item("joust-read-the-shout", 2, "text").text, '"-2"');
  assert.equal(state("joust-read-the-shout", 2).items.some(x => x.key === "integer"), false);
  assert.equal(item("joust-read-the-shout", 3, "integer").text, "-2");
  assert.deepEqual(state("boss-grand-tournament", 1).scores, []);
  assert.equal(state("boss-grand-tournament", 4).result, "Total: 30");
});

test("chest examples preserve zero, order and tied totals without awarding a chest", () => {
  assert.equal(state("dragon-chests-wanted", 2).result, null);
  assert.equal(state("dragon-chests-wanted", 3).result, "1 chest");
  assert.equal(state("dragon-count-one-chest", 4).result, "7 coins");
  assert.equal(state("dragon-ooh-shiny", 2).end, true);
  assert.equal(state("dragon-ooh-shiny", 4).result, "5 coins");
  assert.deepEqual(state("dragon-whole-queue", 2).items.filter(x => x.key.includes("pouch")).map(x => x.text), ["3","0","4"]);
  assert.equal(state("dragon-whole-queue", 3).result, "[7]");
  assert.equal(state("dragon-whole-queue", 4).result, "[5, 3]");
  assert.equal(state("boss-big-pick", 3).result, "6 coins");
  assert.equal(state("boss-big-pick", 3).items.filter(x => x.kind === "chest" && x.mark).length, 0);
});

test("digit operations keep original intact, separate offcut, and never stir zero", () => {
  assert.equal(item("goblin-peek-last-coin", 3, "original-0").text, "7");
  assert.equal(state("goblin-peek-last-coin", 3).result, "7");
  assert.equal(item("goblin-snip", 2, "original-0", 0).text, "7");
  assert.equal(item("goblin-snip", 2, "original-0").text, "7");
  assert.notEqual(item("goblin-snip", 2, "offcut", 0).x, item("goblin-snip", 2, "offcut").x);
  assert.equal(state("goblin-snip", 3).result, "0");
  assert.equal(item("goblin-digit-stew", 2, "total-bowl").text, "0");
  assert.equal(item("goblin-digit-stew", 4, "total-bowl").text, "11");
  assert.equal(state("goblin-tax-form", 4).result, "7 − 7 = 0");
  assert.equal(state("goblin-digits-divide", 1).count, 1);
  assert.equal(state("goblin-digits-divide", 4).count, 2);
  assert.deepEqual(state("goblin-digits-divide", 4).items.filter(x => x.key.startsWith("original-") && x.kind === "card").map(x => [x.text,x.mark]), [["1","ring"],["2","cross"],["1","ring"]]);
  assert.deepEqual(state("boss-shrinking-spell", 3, 0), state("boss-shrinking-spell", 3));
  assert.equal(state("boss-shrinking-spell", 4).result, "2");
});

test("pause/seek is deterministic, still is terminal, public static examples never acquire playback", () => {
  for (const story of content) for (let scene = 1; scene < story.openingScenes.length; scene++) {
    assert.deepEqual(state(story.id, scene, 0.35), state(story.id, scene, 0.35));
    assert.deepEqual(state(story.id, scene, STILL_U), state(story.id, scene, 1));
    assert.deepEqual(state(story.id, scene, -1), state(story.id, scene, 0));
    assert.deepEqual(state(story.id, scene, NaN), state(story.id, scene, 0));
    assert.deepEqual(state(story.id, scene, 2), state(story.id, scene, 1));
  }
  for (const [id, scene] of [["dragon-whole-queue",3],["boss-big-pick",3],["boss-grand-tournament",4],["wobble-read-dance-card",4],["goblin-digit-stew",3],["boss-shrinking-spell",4]] as const) {
    assert.deepEqual(state(id, scene, 0), state(id, scene, 0.9), `${id} is a static public summary`);
  }
  assert.equal(festivalSceneState("unknown", 1, 0), null);
  assert.equal(festivalSceneState("masq-how-many-dukes", 100, 0), null);
  assert.equal(festivalSceneState("masq-how-many-dukes", -1, 0), null);
});
