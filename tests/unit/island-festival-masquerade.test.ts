import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const lessons = JSON.parse(read("content/teaching/island-festival/masquerade.json"));
const manifest = JSON.parse(read("docs/evidence/island-festival/masquerade/manifest.json"));
const pack = JSON.parse(read("content/server/tutorial-island-masquerade.json"));
const ids = ["masq-mirror-spell", "masq-how-many-dukes", "masq-tally-book", "masq-every-letter", "masq-one-of-a-kind", "boss-prize-originality"];
const questions = [...pack.quests, pack.boss];
const fields = ["id", "title", "goal", "openingScenes", "example", "success", "handoff", "reviewNotes"].sort();
const sceneFields = ["action", "caption", "ms", "stage", "animation", "props"].sort();
const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)]));
  }
  return value;
};

test("Masquerade owns exactly six approved IDs in two groups of three", () => {
  assert.deepEqual(lessons.map((l: { id: string }) => l.id), ids);
  assert.deepEqual(manifest.ids, ids);
  assert.deepEqual(manifest.groups, [ids.slice(0, 3), ids.slice(3)]);
  assert.equal(new Set(ids).size, 6);
});

test("approved mock projection remains exact, with no authoring-only fields", () => {
  assert.equal(sha(JSON.stringify(canonical(lessons))), manifest.approvedProjectionSha256);
  for (const lesson of lessons) {
    assert.deepEqual(Object.keys(lesson).sort(), fields);
    assert.deepEqual(Object.keys(lesson.example).sort(), ["expected", "input"]);
    for (const field of ["title", "goal", "success", "handoff"]) assert.ok(lesson[field].trim());
    assert.ok(lesson.reviewNotes.length);
    assert.ok(lesson.reviewNotes.every((note: unknown) => typeof note === "string" && note.trim()));
  }
});

test("all island server/public packs, existing worked examples and question cards stay byte-identical", () => {
  assert.equal(manifest.baseline, "2b68effcf5c3de4af30223ebdf50ae3850bee4c2");
  assert.equal(Object.keys(manifest.protectedFiles).length, 12);
  for (const [path, expected] of Object.entries(manifest.protectedFiles)) {
    assert.equal(sha(readFileSync(new URL(`../../${path}`, import.meta.url))), expected, path);
  }
});

for (const id of ids) {
  test(`${id}: readable five-scene tableau and unchanged first Run example`, () => {
    const lesson = lessons.find((l: { id: string }) => l.id === id);
    const q = questions.find((q: { id: string }) => q.id === id);
    assert.equal(lesson.openingScenes.length, 5);
    for (const scene of lesson.openingScenes) {
      assert.deepEqual(Object.keys(scene).sort(), sceneFields);
      assert.equal(scene.stage, "masquerade");
      assert.ok(["enter", "idle", "move", "point", "compare", "write", "count"].includes(scene.animation));
      assert.ok(Number.isInteger(scene.ms) && scene.ms >= 3000 && scene.ms <= 5500);
      assert.ok(scene.caption.trim() && scene.caption.length <= 100);
      assert.ok(scene.action.trim());
      assert.ok(scene.props.length && scene.props.every((p: unknown) => typeof p === "string" && p.trim()));
    }
    assert.deepEqual(lesson.example.input, q.tests.run[0].input);
    assert.deepEqual(lesson.example.expected, q.tests.run[0].expected);
  });
}

test("public payload excludes solutions, source keys and normalized reference programs", () => {
  const text = read("content/teaching/island-festival/masquerade.json");
  const compact = (s: string) => s.replace(/\s+/g, "");
  for (const key of ["solution", "source", "workedConcept", "tests", "starterCode", "referenceLine", "hidden"]) {
    assert.ok(!text.includes(`"${key}":`), key);
  }
  for (const q of questions) {
    assert.ok(!text.includes(q.solution.code));
    assert.ok(!text.includes(JSON.stringify(q.solution.code).slice(1, -1)));
    assert.ok(!compact(text).includes(compact(q.solution.code)));
    for (const line of q.solution.code.split("\n").map((s: string) => s.trim())) {
      if (line.length > 12 && !/^(def |class |#)/.test(line)) assert.ok(!text.includes(line));
    }
  }
});

test("empty palindrome result leaves magic shut; ordinary entrance is a distinct later action", () => {
  const mirror = lessons[0];
  assert.equal(mirror.example.expected, "");
  assert.match(mirror.success, /empty result leaves it shut/);
  assert.match(mirror.handoff, /separately opens the ordinary side entrance/);
  assert.match(mirror.openingScenes[3].action, /magic door remains shut/);
  assert.match(mirror.openingScenes[4].action, /ordinary side entrance remains closed/);
  assert.match(mirror.openingScenes[4].action, /nobody enters during this example/);
});

test("afternoon readiness never casts the midnight spell, for False or True", () => {
  const letters = lessons[3];
  assert.equal(letters.example.expected, false);
  assert.match(letters.success, /False leaves letters missing/);
  assert.match(letters.success, /True records readiness/);
  assert.match(letters.success, /wand stays down/);
  assert.match(letters.success, /midnight, not this afternoon/);
  assert.ok(letters.openingScenes[3].props.includes("marked: c d e l o t"));
  assert.deepEqual([...new Set(letters.example.input.sentence)].sort(), ["c", "d", "e", "l", "o", "t"]);
});

test("zero, empty shortlist and minus-one are exact outcomes, not missing results", () => {
  assert.equal(lessons[1].example.expected, 0);
  assert.match(lessons[1].success, /Zero is a proper count/);
  assert.deepEqual(lessons[4].example.expected, []);
  assert.match(lessons[4].success, /chair remains unawarded/);
  const boss = lessons[5];
  assert.equal(boss.example.expected, 0);
  assert.match(boss.success, /including position 0/);
  assert.match(boss.success, /For -1, nobody wins: the chair remains empty/);
  assert.ok(boss.openingScenes[4].props.includes("Public example: aabb"));
  assert.match(boss.openingScenes[4].caption, /Return -1. No winner/);
  assert.match(boss.handoff, /sunset joust/);
  assert.match(boss.handoff, /Prize or no prize/);
});
