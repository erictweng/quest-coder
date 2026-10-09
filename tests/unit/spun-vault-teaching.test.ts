import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SPUN_VAULT_IDS, validateSpunVaultLesson, spunVaultPayoff, vaultPose, type VaultLesson, type VaultFrame } from "../../lib/spun-vault-teaching.ts";
import type { RunResult } from "../../lib/game-types.ts";

/** Frozen grading contract: the teaching layer never moves the server pack (same pin as scripts/verify_spun_vault_teaching.py). */
const PACK_SHA256 = "59cff195eb1aa3eddf52e6222a27c2aafdc2e322feae9f1d8afb7eb11834833e";
test("the Spun Vault server pack is byte-identical to the approved baseline", () => {
  const digest = createHash("sha256").update(readFileSync("content/server/spun-vault-binary-search.json")).digest("hex");
  assert.equal(digest, PACK_SHA256);
});

const lessons = SPUN_VAULT_IDS.map(id => JSON.parse(readFileSync(`content/teaching/spun-vault/${id}.json`, "utf8")) as VaultLesson);
const actualRun = (questId: string, actual: unknown, mode: "run" | "submit" = "submit", passed = true) => ({ questId, passed, execution: { mode }, replay: { actual } }) as RunResult;

test("all four public lessons validate, retain example returns and fixed input positions", () => {
  assert.equal(lessons.length, 4);
  for (const lesson of lessons) {
    validateSpunVaultLesson(lesson);
    for (const example of lesson.examples) {
      assert.equal(example.frames.at(-1)!.result, example.expected);
      for (const frame of example.frames) {
        assert.deepEqual(frame.nums, example.input.nums);
        assert.equal(frame.spent, new Set(frame.opened).size);
        assert.ok(frame.spent <= frame.budget);
      }
    }
  }
});

test("explicit allowlist rejects private and unrecognised keys at every public nesting boundary", () => {
  const paths = [[], ["card"], ["card", "example"], ["card", "example", "input"], ["opening", 0], ["opening", 0, "motion"], ["examples", 0], ["examples", 0, "input"], ["examples", 0, "frames", 0], ["payoff"]];
  for (const path of paths) for (const key of ["source", "solution", "private", "hints", "lineEvent", "extra"]) {
    const copy = structuredClone(lessons[3]); let item: unknown = copy;
    for (const part of path) item = (item as Record<string | number, unknown>)[part];
    (item as Record<string, unknown>)[key] = "not public";
    assert.throws(() => validateSpunVaultLesson(copy), `${path.join(".")}.${key}`);
  }
});

test("public Run and failing Submit never create a payoff; correct -1 and zero do", () => {
  for (const lesson of lessons) for (const example of lesson.examples) {
    assert.equal(spunVaultPayoff(actualRun(lesson.id, example.expected, "run")), undefined);
    assert.equal(spunVaultPayoff(actualRun(lesson.id, example.expected, "submit", false)), undefined);
    const payoff = spunVaultPayoff(actualRun(lesson.id, example.expected));
    assert.ok(payoff, `${lesson.id}: ${String(example.expected)}`);
    assert.doesNotMatch(payoff, /next opening|shows one|same spin|branch|guaranteed present|computed result remains|fresh input|position zero counts/i);
    if (example.expected === -1) assert.doesNotMatch(payoff, /Jewel is back|checks the chest|marks position|starting place/);
  }
  assert.match(spunVaultPayoff(actualRun("boss-mimic-king", 0))!, /position 0/);
  assert.match(spunVaultPayoff(actualRun("boss-mimic-king", -1))!, /forged entry/);
  assert.equal(spunVaultPayoff(actualRun("boss-mimic-king", false)), undefined);
  assert.equal(spunVaultPayoff(null), undefined);
});

test("all public card examples are first pack examples, not altered grading inputs", () => {
  const pack = JSON.parse(readFileSync("content/server/spun-vault-binary-search.json", "utf8"));
  for (const lesson of lessons) {
    const quest = [...pack.quests, pack.boss].find((q: { id: string }) => q.id === lesson.id);
    assert.ok(quest);
    // The executable public input is present verbatim in Run.
    assert.ok(quest.tests.run.some((e: { input: unknown }) => JSON.stringify(e.input) === JSON.stringify(lesson.card.example.input)));
    assert.equal(JSON.stringify(lesson.card.example.output), quest.problem.examples[0].output);
    const worked = lesson.examples.find(e => JSON.stringify(e.input) === JSON.stringify(lesson.card.example.input));
    assert.ok(worked);
    assert.equal(worked.expected, lesson.card.example.output);
  }
});

test("clock projection moves pointer, entry, picks and explicit spin, but never search positions", () => {
  const base: VaultFrame = { nums: [61, 14], target: 14, opened: [], dim: [], spent: 0, budget: 6, character: "king", kind: "probe", caption: "Read", motion: { type: "pointer", from: 0, to: 1 } };
  assert.notEqual(vaultPose(base, base, .2, 320).pointer, vaultPose(base, base, .8, 320).pointer);
  assert.deepEqual(vaultPose(base, base, .2, 320).chests, vaultPose(base, base, .8, 320).chests);
  const enter = { ...base, motion: { type: "enter" as const, from: 0, to: 1 } };
  assert.notEqual(vaultPose(enter, base, .2, 320).characterX, vaultPose(enter, base, .8, 320).characterX);
  const spin = { ...base, motion: { type: "spin" as const, from: 0, to: 1 } };
  assert.notDeepEqual(vaultPose(spin, base, .2, 320).chests, vaultPose(spin, base, .8, 320).chests);
  assert.deepEqual(vaultPose(spin, base, 1, 320).chests, vaultPose(base, base, 1, 320).chests);
  const a = vaultPose(base, base, .5, 320), b = vaultPose(base, base, .5, 320);
  assert.deepEqual(a.chests, b.chests); assert.equal(a.pointer, b.pointer);
  assert.notEqual(vaultPose(base, base, .2, 320).pickX, vaultPose(base, base, .8, 320).pickX);
});

test("new reads visibly finish once, rereads stay free, and dimmed candidates accumulate", () => {
  for (const lesson of lessons) for (const example of lesson.examples) example.frames.forEach((frame, i) => {
    const previous = example.frames[Math.max(0, i - 1)];
    const fresh = frame.opened.filter(p => !previous.opened.includes(p));
    const moving = vaultPose(frame, previous, .3, 400), still = vaultPose(frame, previous, 1, 400);
    assert.equal(moving.spent, fresh.length ? previous.spent : frame.spent);
    assert.equal(still.spent, frame.spent);
    for (const chest of still.chests) assert.equal(chest.open && chest.progress === 1, frame.opened.includes(chest.i));
    if (i) for (const dim of previous.dim) assert.ok(frame.dim.includes(dim));
    if (i && (frame.lo !== previous.lo || frame.hi !== previous.hi) && frame.kind === "narrow") assert.equal(frame.mid, undefined, "stale midpoint must disappear after narrowing");
  });
});
