import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateTutorialCards } from "../../lib/tutorial-cards.ts";
import { TUTORIAL_WORKFLOW_IDS } from "../../lib/tutorial-workflow.ts";

const cards = JSON.parse(readFileSync("content/teaching/tutorial-island-cards.json", "utf8"));

test("all 28 Tutorial Island question cards are present, complete and bracket-safe", () => {
  validateTutorialCards(cards);
  assert.deepEqual(Object.keys(cards).sort(), [...TUTORIAL_WORKFLOW_IDS].sort());
  const { [TUTORIAL_WORKFLOW_IDS[0]]: _dropped, ...rest } = cards;
  assert.throws(() => validateTutorialCards(rest), /missing dragon-chests-wanted/);
  assert.throws(() => validateTutorialCards({ ...cards, extra: cards[TUTORIAL_WORKFLOW_IDS[0]] }), /unknown extra/);
  const bad = { ...cards, [TUTORIAL_WORKFLOW_IDS[0]]: { ...cards[TUTORIAL_WORKFLOW_IDS[0]], why: "Look (here)." } };
  assert.throws(() => validateTutorialCards(bad), /Bracket outside code/);
});

test("cards never contain reference solution lines or hint text", () => {
  const squash = (s: string) => s.replace(/\s+/g, "");
  const blob = squash(JSON.stringify(cards));
  for (const file of ["picky-dragon", "numerology-goblin", "wobblesworth", "masquerade", "royal-joust"]) {
    const pack = JSON.parse(readFileSync(`content/server/tutorial-island-${file}.json`, "utf8"));
    for (const q of [...pack.quests, pack.boss]) {
      for (const line of q.solution.code.split("\n").map((l: string) => l.trim())) {
        if (line.length > 12 && !/^(def |class |#)/.test(line)) assert.ok(!blob.includes(squash(line)), `${q.id}: ${line}`);
      }
      for (const hint of q.hints ?? []) if ((hint.text ?? "").length > 20) assert.ok(!blob.includes(squash(hint.text)), `${q.id} hint`);
    }
  }
});
