import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { failureLine } from "../../lib/submit-moment.ts";
import { formatValue } from "../../lib/format.ts";
import { pythonText } from "../../lib/python-value.ts";
import { FILL_IN_MARK, unfinishedStarter } from "../../lib/unfinished-starter.ts";
import { islandStartQuest, isIslandPack, islandLayout } from "../../lib/tutorial-island.ts";

const packs = readdirSync("content/public").filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`content/public/${f}`, "utf8")));
const island = packs.filter((pack) => isIslandPack(pack));

test("results are written the way Python prints them", () => {
  assert.equal(pythonText(null), "None");
  assert.equal(pythonText([true, false, null, "null", 1.5]), '[True, False, None, "null", 1.5]');
  assert.equal(pythonText({ a: [true] }), '{"a": [True]}');
  assert.equal(formatValue(undefined), "—");
  const wrong = { status: "wrong_answer", passed: false, expected: true, actual: null };
  assert.equal(failureLine({ passed: false, cases: [wrong], replay: wrong, execution: {} } as never), "Expected True, got None.");
});

test("running a starter before writing its line is the player's turn; a real syntax error is not", () => {
  const broken = { cases: [{ status: "compile_error" }] };
  const starter = `def f():\n    ${"# " + FILL_IN_MARK}\n`;
  assert.equal(unfinishedStarter(broken, starter, starter), "fill-in");
  assert.equal(unfinishedStarter(broken, "def f():\n    \n", "def f():\n    \n"), "blank");
  assert.equal(unfinishedStarter(broken, "def f(:\n    return 1\n", starter), null);
  assert.equal(unfinishedStarter({ cases: [{ status: "wrong_answer" }] }, starter, starter), null);
  assert.equal(unfinishedStarter(null, starter, starter), null);
});

test("Continue starts on the island for a player who chose it, at the first open step", () => {
  const [first, second] = islandLayout(island).questlines;
  assert.equal(islandStartQuest("island", island, {}), first.quests[0].id);
  assert.equal(islandStartQuest("island", island, { [first.quests[0].id]: true }), first.quests[1].id);
  const done = Object.fromEntries([...first.quests, first.boss].map((q: { id: string }) => [q.id, true]));
  assert.equal(islandStartQuest("island", island, done), second.quests[0].id);
  assert.equal(islandStartQuest("forest", island, {}), null);
  assert.equal(islandStartQuest(undefined, island, {}), null);
});
