import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { teachingSuccess, teachingValue, TUTORIAL_WORKFLOW_IDS, validateTutorialWorkflow, type TutorialWorkflow } from "../../lib/tutorial-workflow.ts";
const lessons: TutorialWorkflow[] = JSON.parse(readFileSync("content/teaching/tutorial-island.json", "utf8"));
const lesson = (id: string) => lessons.find(item => item.id === id)!;

test("all28 complete inventory, explanations, endpoints and unchanged intro caps", () => {
  validateTutorialWorkflow(lessons);
  assert.equal(lessons.length, 28);
  assert.deepEqual(lessons.map(item => item.id).sort(), [...TUTORIAL_WORKFLOW_IDS].sort());
  assert.throws(() => validateTutorialWorkflow(lessons.slice(0, 27)), /Incomplete Tutorial Island/);
  assert.throws(() => validateTutorialWorkflow([...lessons, lessons[0]]), /duplicate/);
});

test("all five packs remain byte-identical: grading, starters, reference, hints, rewards, unlocks, public Run/replay and budgets", () => {
  const hashes: Record<string, string> = JSON.parse(readFileSync("docs/tutorial-workflow-contracts.json", "utf8"));
  assert.equal(Object.keys(hashes).length, 5);
  for (const [name, hash] of Object.entries(hashes)) {
    assert.equal(createHash("sha256").update(readFileSync(`content/server/${name}`)).digest("hex"), hash, name);
  }
});

test("public schema contains no source, grading fixtures, internal line events or hidden data", () => {
  const allowed = new Set(["id", "hook", "goal", "rules", "notebook", "technique", "story", "examples", "success", "successBranches", "emptyStory", "onward"]);
  const forbidden = /^(solution|source|code|tests|hidden|referenceLine|referenceEventIndex)$/;
  function walk(value: unknown) {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) { assert.ok(!forbidden.test(key), key); walk(child); }
  }
  for (const item of lessons) { assert.ok(Object.keys(item).every(key => allowed.has(key))); walk(item); }
});

test("Python labels retain false, zero, minus-one and empty values", () => {
  assert.equal(teachingValue(false), "False"); assert.equal(teachingValue(0), "0");
  assert.equal(teachingValue(-1), "-1"); assert.equal(teachingValue(""), '\"\"');
  assert.equal(teachingValue([]), "[]"); assert.equal(teachingValue({}), "{}");
  assert.equal(lesson("wobble-one-step").examples[0].resultText, "(-1, 0)");
});

test("correct negative and empty results only celebrate passing Submit", () => {
  const result = (actual: unknown, mode = "submit", passed = true) => ({ passed, execution: { mode }, replay: { actual } });
  for (const item of lessons) {
    assert.equal(teachingSuccess(item, result(item.examples[0].result, "run")), undefined);
    assert.equal(teachingSuccess(item, result(item.examples[0].result, "submit", false)), undefined);
    assert.ok(teachingSuccess(item, result(item.examples[0].result)));
  }
  assert.match(teachingSuccess(lesson("boss-home-yet"), result(false))!, /Not home yet/);
  assert.doesNotMatch(teachingSuccess(lesson("boss-home-yet"), result(false))!, /Home!/);
  assert.match(teachingSuccess(lesson("boss-prize-originality"), result(-1))!, /No original masks/);
  assert.doesNotMatch(teachingSuccess(lesson("boss-prize-originality"), result(-1))!, /chair awaits/);
  assert.match(teachingSuccess(lesson("boss-prize-originality"), result(0))!, /chair awaits/);
  assert.match(teachingSuccess(lesson("masq-mirror-spell"), result(""))!, /door stays shut/);
  assert.match(lesson("masq-mirror-spell").emptyStory!, /not your function/);
});

test("Joust approved example records the canceled 2 separately, then returns 30", () => {
  const example = lesson("boss-grand-tournament").examples[0];
  assert.deepEqual(example.input, { operations: ["5", "2", "C", "D", "+"] });
  assert.equal(example.result, 30);
  assert.deepEqual(example.frames.map(frame => frame.visual.kind === "joust" ? frame.visual.scores : null), [[], [5], [5, 2], [5], [5, 10], [5, 10, 15], [5, 10, 15]]);
});

test("false, minus-one and empty contrast scenes retain the actual result", () => {
  const away = lesson("boss-home-yet").examples.find(item => item.result === false)!.frames.at(-1)!.visual;
  assert.ok(away.kind === "wobble" && (away.position[0] !== 0 || away.position[1] !== 0));
  const nobody = lesson("boss-prize-originality").examples.find(item => item.result === -1)!.frames.at(-1)!.visual;
  assert.ok(nobody.kind === "masquerade" && nobody.winner === -1);
  const blank = lesson("joust-doesnt-count").examples.find(item => Array.isArray(item.result) && !item.result.length)!.frames.at(-1)!.visual;
  assert.ok(blank.kind === "joust" && blank.scores.length === 0);
  const mirror = lesson("masq-mirror-spell").examples.find(item => item.result === "")!.frames.at(-1)!.visual;
  assert.ok(mirror.kind === "masquerade" && mirror.matched === "");
});
