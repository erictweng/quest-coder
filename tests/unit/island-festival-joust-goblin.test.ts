import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

type Scene = { action: string; caption: string; ms: number; stage: string; animation: string; props: string[] };
type Entry = { id: string; title: string; goal: string; openingScenes: Scene[]; example: { input: Record<string, unknown>; expected: unknown }; success: string; handoff: string; reviewNotes: string[] };
type Question = { id: string; solution: { code: string }; tests: { run: { input: Record<string, unknown>; expected: unknown }[] } };
type Pack = { quests: Question[]; boss: Question };
const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const payload = read("content/teaching/island-festival/joust-goblin.json");
const entries: Entry[] = JSON.parse(payload);
const manifest: { ids: string[]; groups: string[][]; protectedSha256: Record<string, string>; approvedProjectionSha256: string } = JSON.parse(read("docs/evidence/island-festival/joust-goblin/manifest.json"));
const ids = [
  "joust-read-the-shout", "joust-write-it-down", "joust-doesnt-count",
  "joust-crowd-goes-wild", "joust-combo", "boss-grand-tournament",
  "goblin-peek-last-coin", "goblin-snip", "goblin-digit-stew",
  "goblin-tax-form", "goblin-digits-divide", "boss-shrinking-spell",
];
const packs: Pack[] = ["royal-joust", "numerology-goblin"].map(slug => JSON.parse(read(`content/server/tutorial-island-${slug}.json`)));
const questions = new Map(packs.flatMap(pack => [...pack.quests, pack.boss]).map(q => [q.id, q]));
const fields = ["id", "title", "goal", "openingScenes", "example", "success", "handoff", "reviewNotes"].sort();
const sceneFields = ["action", "caption", "ms", "stage", "animation", "props"].sort();
const departure = "You are ready now. It’s time to set you off.";
const entry = (id: string) => entries.find(row => row.id === id)!;

test("D owns exactly six Joust and six optional Goblin IDs in four groups of three", () => {
  assert.deepEqual(entries.map(row => row.id), ids);
  assert.equal(new Set(entries.map(row => row.id)).size, 12);
  assert.deepEqual(manifest.ids, ids);
  assert.deepEqual(manifest.groups, [ids.slice(0, 3), ids.slice(3, 6), ids.slice(6, 9), ids.slice(9, 12)]);
  assert.deepEqual([...questions.keys()], ids);
});

test("approved projection and all protected server/public packs, worked examples and cards are byte-identical", () => {
  assert.equal(createHash("sha256").update(payload).digest("hex"), manifest.approvedProjectionSha256);
  assert.equal(Object.keys(manifest.protectedSha256).length, 12);
  for (const [path, hash] of Object.entries(manifest.protectedSha256)) {
    assert.equal(createHash("sha256").update(read(path)).digest("hex"), hash, path);
  }
});

for (const [index, row] of entries.entries()) {
  test(`${row.id}: strict public schema, first Run pairing and useful distinct scenes`, () => {
    assert.deepEqual(Object.keys(row).sort(), fields);
    assert.deepEqual(Object.keys(row.example).sort(), ["expected", "input"]);
    for (const text of [row.title, row.goal, row.success, row.handoff, ...row.reviewNotes]) {
      assert.equal(typeof text, "string");
      assert.ok(text.trim());
    }
    assert.ok(row.reviewNotes.length > 0);
    const first = questions.get(row.id)!.tests.run[0];
    assert.deepEqual(row.example, { input: first.input, expected: first.expected });
    assert.ok(row.openingScenes.length >= 5 && row.openingScenes.length <= 6);
    assert.equal(new Set(row.openingScenes.map(scene => scene.action)).size, row.openingScenes.length);
    for (const scene of row.openingScenes) {
      assert.deepEqual(Object.keys(scene).sort(), sceneFields);
      assert.equal(scene.stage, index < 6 ? "joust" : "goblin");
      assert.ok(["enter", "point", "move", "compare", "erase", "write", "idle", "count"].includes(scene.animation));
      assert.ok(Number.isInteger(scene.ms) && scene.ms >= 3000 && scene.ms <= 6000);
      assert.ok(scene.action.trim() && scene.caption.trim());
      assert.ok(scene.props.length && scene.props.every(prop => typeof prop === "string" && prop.trim()));
      assert.ok(!JSON.stringify(scene).includes(departure), "no departure during teaching");
    }
  });
}

test("public story payload contains no reference programs or private grading fields", () => {
  const normalized = payload.replace(/\s+/g, "");
  for (const q of questions.values()) {
    assert.ok(!payload.includes(q.solution.code));
    assert.ok(!payload.includes(JSON.stringify(q.solution.code).slice(1, -1)));
    assert.ok(!normalized.includes(q.solution.code.replace(/\s+/g, "")));
  }
  for (const key of ["solution", "source", "tests", "workedConcept", "understanding", "expectedType", "verification", "referenceLine", "referenceEventIndex", "hidden"]) {
    assert.ok(!payload.includes(`"${key}":`), key);
  }
});

test("fresh inputs never become chained results, and horizontal lists retain their order", () => {
  assert.deepEqual(entry("joust-write-it-down").example.expected, [3, -1, 10]);
  assert.match(JSON.stringify(entry("joust-write-it-down").openingScenes), /newest last in the list/i);
  assert.match(JSON.stringify(entry("joust-write-it-down").openingScenes), /scroll top to bottom: 10, -1, 3/);
  assert.deepEqual(entry("joust-doesnt-count").example, { input: { scroll: [7] }, expected: [] });
  assert.deepEqual(entry("joust-crowd-goes-wild").example, { input: { scroll: [3] }, expected: [3, 6] });
  assert.deepEqual(entry("joust-combo").example, { input: { scroll: [5, 2] }, expected: [5, 2, 7] });
  for (const id of ["joust-doesnt-count", "joust-crowd-goes-wild", "joust-combo", "boss-grand-tournament"]) {
    assert.match(JSON.stringify(entry(id).openingScenes), /fresh/i);
  }
  assert.match(entry("goblin-snip").reviewNotes.join(" "), /not the digit returned by Peek/);
  assert.match(entry("goblin-tax-form").handoff, /new number, not the tax answer/);
});

test("empty lists, signed scores and integer zero remain honest successful results", () => {
  assert.equal(entry("joust-read-the-shout").example.expected, -2);
  assert.match(entry("joust-write-it-down").success, /Nothing shouted. Nothing invented/);
  assert.match(entry("joust-doesnt-count").success, /empty result stays empty/);
  assert.match(entry("joust-crowd-goes-wild").success, /negative and zero/);
  assert.match(entry("joust-combo").success, /negative or zero/);
  assert.equal(entry("goblin-snip").example.expected, 0);
  assert.equal(entry("goblin-digit-stew").example.expected, 0);
  assert.equal(entry("goblin-tax-form").example.expected, 0);
  assert.equal(entry("boss-shrinking-spell").example.expected, 0);
  assert.match(entry("goblin-tax-form").success, /signed difference/);
  assert.match(entry("goblin-digits-divide").success, /No matches. Still an honest count/);
});

test("only authoritative final Joust success hands off the exact farewell and sailing", () => {
  const finale = entry("boss-grand-tournament");
  assert.match(finale.success, /authoritative passing final Submit/);
  assert.match(finale.success, /actual total, including zero or a negative total/);
  assert.ok(finale.success.includes(departure));
  assert.ok(finale.handoff.includes(departure));
  assert.match(finale.handoff, /boards and sails/);
  assert.match(finale.handoff, /provisional destination label/);
  for (const row of entries.filter(row => row.id !== finale.id)) {
    assert.ok(!row.success.includes(departure));
    assert.ok(!row.handoff.includes(departure));
  }
});

test("Grizzle resolves only the optional demonstration and returns to the prior journey", () => {
  const finale = entry("boss-shrinking-spell");
  assert.match(finale.handoff, /player's existing main journey/);
  assert.match(finale.handoff, /never the sunset tournament/);
  assert.match(finale.reviewNotes.join(" "), /return to saved main-route position, never sail away/);
  assert.match(finale.success, /actual final digit, including 0/);
  for (const row of entries.slice(6)) {
    assert.ok(!JSON.stringify(row).includes(departure));
    assert.ok(row.openingScenes.every(scene => scene.stage === "goblin"));
  }
});
