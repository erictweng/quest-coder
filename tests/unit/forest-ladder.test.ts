import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FOREST_WORKFLOW_IDS, teachingSuccess, validateTutorialWorkflow, type TutorialWorkflow } from "../../lib/tutorial-workflow.ts";
import { validateTutorialCards, type QuestionDetail } from "../../lib/tutorial-cards.ts";
import { FOREST_INTRO_ACTIONS, FOREST_STORY_NUMBERS, forestIntroShapes, isForestVisual, nestsAt, stairsShapes, treeShapes, validateForestVisual, type ForestVisual, type Shape } from "../../lib/forest-teaching.ts";

/** Forest of Patience LeetCode ladder: Pip (509) → Ulla (1137) → Mallow (746) → Old Bramblehorn (70, unchanged). */
const lessons: TutorialWorkflow[] = JSON.parse(readFileSync("content/teaching/forest-of-patience.json", "utf8"));
const cards: Record<string, QuestionDetail> = JSON.parse(readFileSync("content/teaching/forest-of-patience-cards.json", "utf8"));
const server = JSON.parse(readFileSync("content/server/forest-of-patience-climbing-stairs.json", "utf8"));
const publicPack = JSON.parse(readFileSync("content/public/forest-of-patience-climbing-stairs.json", "utf8"));
const quest = (id: string) => server.quests.find((q: { id: string }) => q.id === id);
const lesson = (id: string) => lessons.find((item) => item.id === id)!;
const fib = (n: number): number => (n < 2 ? n : fib(n - 1) + fib(n - 2));

test("one teaching model: the Forest lessons and cards validate against their own IDs", () => {
  validateTutorialWorkflow(lessons, true, FOREST_WORKFLOW_IDS, "Forest of Patience");
  validateTutorialCards(cards, FOREST_WORKFLOW_IDS);
  assert.deepEqual(server.quests.map((q: { id: string }) => q.id), [...FOREST_WORKFLOW_IDS]);
  assert.throws(() => validateTutorialWorkflow(lessons.slice(0, 2), true, FOREST_WORKFLOW_IDS, "Forest of Patience"), /Incomplete Forest of Patience: 2\/3/);
  // Tutorial Island's default still rejects Forest IDs (no cross-region leakage).
  assert.throws(() => validateTutorialWorkflow(lessons), /Unknown\/duplicate teaching ID/);
});

test("every card Example is ONE easy case that Run basic also checks (Eric 2026-10-08)", () => {
  for (const id of FOREST_WORKFLOW_IDS) {
    const q = quest(id), first = q.tests.run[0], example = q.problem.examples[0];
    const method = q.entrypoint.split(".").at(-1);
    // The card prints problem.examples[0]; its input is a public tests.run input and its output that case's answer.
    const runInputs = q.tests.run.map((c: { input: Record<string, unknown> }) => `${method}(${JSON.stringify(Object.values(c.input)[0]).replace(/,/g, ", ")})`);
    assert.ok(runInputs.includes(example.input), `${id}: ${example.input} is not a Run basic input (${runInputs.join(" | ")})`);
    assert.equal(example.input, runInputs[0]);
    assert.equal(example.output, JSON.stringify(first.expected));
    // The Why line walks that same case to that same answer.
    assert.match(cards[id].why, new RegExp(`(= |makes )${first.expected}\\.`), id);
  }
  assert.deepEqual(FOREST_WORKFLOW_IDS.map((id) => quest(id).problem.examples[0].input), ["fib(4)", "tribonacci(4)", "minCostClimbingStairs([4, 9, 2])"]);
  assert.deepEqual(FOREST_WORKFLOW_IDS.map((id) => quest(id).problem.examples[0].output), ["3", "4", "6"]);
});

test("cards never name a tool that is basically the answer; only what the statement teaches", () => {
  for (const [id, card] of Object.entries(cards)) {
    const text = JSON.stringify(card);
    for (const tool of ["min(", "min ", "lru_cache", "dict", "append", "range(", "self.", "sum("]) assert.ok(!text.includes(tool), `${id} names ${tool}`);
  }
  // Ulla's lesson IS the ledger (memo), so her card may name it; it never shows how to code one.
  assert.match(cards["patience-ulla-moths"].steps.join(" "), /ledger.*memo/);
  // Pip's pairs are counted as nests: one nest = one pair (Eric 2026-10-08).
  assert.match(cards["patience-pip-nests"].output, /Count nests, one per pair, not single squirrels/);
  assert.match(cards["patience-pip-nests"].plain, /nests/);
});

test("intro beats: known pictures, house caps, and the numbers they print match the story rules", () => {
  for (const item of lessons) {
    const actor = item.story[0].visual.kind === "forest-intro" ? item.story[0].visual.actor : null;
    assert.ok(actor);
    assert.deepEqual(item.story.map((b) => (b.visual.kind === "forest-intro" ? b.visual.action : "")), [...FOREST_INTRO_ACTIONS[actor]]);
    const total = item.story.reduce((sum, b) => sum + b.ms, 0);
    assert.ok(total >= 10_000 && total <= 35_000, `${item.id} ${total}`);
    for (const beat of item.story) {
      assert.ok(beat.caption.length <= 120, beat.caption);
      validateForestVisual(beat.visual as ForestVisual);
      for (const u of [0, 0.5, 0.9, 1]) assert.deepEqual(forestIntroShapes(actor, (beat.visual as { action: string }).action, u), forestIntroShapes(actor, (beat.visual as { action: string }).action, u));
    }
  }
  // Pip's oak: the number of nests drawn is the story rule simulated, and equals fib(month).
  for (let m = 0; m <= 6; m++) assert.equal(nestsAt(m).length, fib(m));
  assert.deepEqual([...FOREST_STORY_NUMBERS.nests], [0, 1, 2, 3, 4, 5, 6].map((m) => nestsAt(m).length));
  const rims = (shapes: Shape[]) => shapes.filter((s) => s.t === "rect" && s.w === 26 && s.fill === "#986038").length;
  assert.equal(rims(forestIntroShapes("pip", "why", 0.9)), 3, "month 4 shows 3 nests");
  assert.equal(rims(forestIntroShapes("pip", "stay", 1)), 8, "month 6 shows 8 nests");
  const texts = (shapes: Shape[]) => shapes.filter((s) => s.t === "text").map((s) => (s as { s: string }).s);
  assert.ok(texts(forestIntroShapes("pip", "why", 0.9)).includes("2 + 1 = 3 nests"));
  assert.ok(texts(forestIntroShapes("ulla", "add", 0.9)).includes("2 + 1 + 1 = 4"));
  assert.ok(texts(forestIntroShapes("mallow", "cheap", 0.9)).includes("4 + 2 = 6 pricks"));
});

test("worked examples: Pip fib(4), Ulla night 5 forgetful then ledger (night 20 comparison kept), Mallow [4, 9, 2]", () => {
  const pip = lesson("patience-pip-nests").examples[0], ulla = lesson("patience-ulla-moths").examples[0], mallow = lesson("patience-mallow-thorns").examples[0];
  assert.deepEqual([pip.call, pip.resultText, ulla.call, ulla.resultText, mallow.call, mallow.resultText], ["fib(4)", "3", "tribonacci(5)", "7", "minCostClimbingStairs([4, 9, 2])", "6"]);
  assert.equal(pip.frames.length, 12);
  assert.equal(ulla.frames.length, 11);
  assert.equal(mallow.frames.length, 6);
  assert.match(ulla.frames.at(-1)!.caption, /For night 20: 55 calls instead of 128,287\. That is memoization\./);
  const modes = ulla.frames.map((f) => (f.visual.kind === "forest-tree" ? f.visual.mode : ""));
  assert.deepEqual(modes, [...Array(5).fill("forgetful"), ...Array(6).fill("ledger")]);
  for (const example of [pip, ulla, mallow]) {
    for (const frame of example.frames) {
      assert.ok(isForestVisual(frame.visual) && frame.title, frame.caption);
      validateForestVisual(frame.visual as ForestVisual);
      const v = frame.visual as ForestVisual;
      const shapes = v.kind === "forest-tree" ? treeShapes(v, 1, true) : v.kind === "forest-stairs" ? stairsShapes(v, 1, true) : [];
      assert.ok(shapes.length > 10);
    }
  }
  // Pip's tree answers with the right values at the end, and its boxes say months/nests.
  const last = pip.frames.at(-1)!.visual;
  assert.ok(last.kind === "forest-tree" && last.nodes.find((n) => n.parent === null)!.value === 3 && last.nodes.length === 9);
  const landing = mallow.frames.at(-1)!.visual;
  assert.ok(landing.kind === "forest-stairs" && landing.chalk.join() === "0,0,4,6" && landing.route!.join() === "0,2,3");
});

test("payoffs only celebrate a passing Submit, never Run or a worked example", () => {
  const result = (actual: unknown, mode = "submit", passed = true) => ({ passed, execution: { mode }, replay: { actual } });
  for (const item of lessons) {
    assert.equal(teachingSuccess(item, result(item.examples[0].result, "run")), undefined);
    assert.equal(teachingSuccess(item, result(item.examples[0].result, "submit", false)), undefined);
    assert.ok(teachingSuccess(item, result(item.examples[0].result)));
  }
  assert.match(lesson("patience-pip-nests").success, /Ulla writes everything down/);
  assert.match(lesson("patience-ulla-moths").success, /Mallow/);
  assert.match(lesson("patience-mallow-thorns").success, /Bramblehorn's staircase/);
});

test("public data carries no reference source, tests or hidden cases", () => {
  const blob = readFileSync("content/teaching/forest-of-patience.json", "utf8") + readFileSync("content/teaching/forest-of-patience-cards.json", "utf8");
  const flat = blob.replace(/\s+/g, "");
  for (const q of [...server.quests, server.boss]) {
    assert.ok(!flat.includes(q.solution.code.replace(/\s+/g, "")), q.id);
    for (const line of q.solution.code.split("\n").map((l: string) => l.trim()).filter((l: string) => l.length > 12 && !/^(def |class |#)/.test(l))) assert.ok(!blob.includes(line), `${q.id}: ${line}`);
  }
  for (const key of ["solution", "source", "tests", "hidden", "referenceLine"]) assert.ok(!blob.includes(`"${key}":`), key);
  const pub = JSON.stringify(publicPack);
  for (const q of [...server.quests, server.boss]) assert.ok(!pub.includes(JSON.stringify(q.solution.code)), q.id);
  for (const old of ["patience-squirrel-chain", "patience-owls-ledger", "patience-rows-of-roots", "acorn_toll", "root_paths", "root_row"]) {
    assert.ok(!JSON.stringify(server).includes(old), old);
  }
});

test("migration: old Forest mini clears no longer count, the boss clear and the regions it opened stay", async () => {
  const { normalizeProgress } = await import("../../lib/progress.ts");
  const { discoveredRegions } = await import("../../lib/region-art.ts");
  // A veteran saved before the ladder: the three retired ids plus the boss.
  const old = normalizeProgress({ cleared: { "patience-squirrel-chain": true, "patience-owls-ledger": true, "patience-rows-of-roots": true, "boss-old-bramblehorn": true }, rewards: { xp: 300 } });
  const ids = server.quests.map((q: { id: string }) => q.id);
  assert.deepEqual(ids, ["patience-pip-nests", "patience-ulla-moths", "patience-mallow-thorns"]);
  for (const id of ids) assert.equal(old.cleared[id], undefined, `${id} starts uncleared`);
  assert.equal(old.cleared["boss-old-bramblehorn"], true);
  assert.equal(old.rewards.xp, 300, "XP already earned is kept");
  // The boss clear still opens the next region.
  assert.equal(discoveredRegions([server, { boss: { id: "next-region-boss" } }], old.cleared).length, 2);
  // New quests unlock in order; replaying the boss needs the new trio.
  const unlock = (q: { unlock: { requiresQuestIds: string[] } }, cleared: Record<string, boolean>) => q.unlock.requiresQuestIds.every((id) => cleared[id]);
  assert.equal(unlock(server.quests[0], old.cleared), true);
  assert.equal(unlock(server.quests[1], old.cleared), false);
  assert.deepEqual(server.boss.unlock.requiresQuestIds, ids);
  assert.equal(unlock(server.boss, old.cleared), false);
  assert.equal(unlock(server.boss, { ...old.cleared, ...Object.fromEntries(ids.map((id: string) => [id, true])) }), true);
});
