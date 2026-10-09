import { expect, test, type APIRequestContext } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * API-level proof for the Hashbury plumbing (no browser): the test-only fixture errand grades through the real runner
 * service, its in-errand unlocks are enforced by the server, rewards come from the pack, and the Spun Vault still
 * needs Old Bramblehorn while no Hashbury finale is released.
 *
 * Needs the app started with QUEST_CODER_TEST_PACKS_DIR=<abs>/tests/fixtures/hashbury and the runner with
 * QUEST_CODER_TEST_PACKS=1 + QUEST_CODER_PRIVATE_PACK_PATH=<abs>/runner/tests/fixtures/non-production-private-pack.json
 * (docs/HASHBURY.md "Add an errand" → Verify). Never run against production.
 */

const fixture = JSON.parse(readFileSync("tests/fixtures/hashbury/hashbury-fixture.json", "utf8"));
const solution = (id: string) => [...fixture.quests, fixture.boss].find((c: { id: string }) => c.id === id).solution.code as string;
const [A, B] = fixture.quests.map((q: { id: string }) => q.id) as string[];
const BOSS = fixture.boss.id as string;

/** A signed-in local session; the cookie is carried by hand (production cookies are Secure, the server is http). */
async function signIn(request: APIRequestContext, name: string) {
  const response = await request.post("/api/session", { data: { displayName: name } });
  expect(response.status()).toBe(200);
  const cookie = response.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie").map((h) => h.value.split(";")[0]).join("; ");
  expect(cookie).not.toBe("");
  const headers = { cookie };
  return {
    run: (challengeId: string, source: string, mode: "run" | "submit" = "submit", packSlug = fixture.slug as string) =>
      request.post("/api/run", { headers, data: { source, packSlug, challengeId, mode } }),
    progress: (data: Record<string, unknown>) => request.post("/api/progress", { headers, data })
  };
}

test("the fixture errand grades through the real runner; locked challenges are refused until their quests are cleared", async ({ request }) => {
  // Served at runtime as a public projection (no solutions, no hint text); never part of the bundle.
  expect((await (await request.get("/api/packs")).json()).packs).toContain(fixture.slug);
  const projected = await (await request.get(`/api/packs/${fixture.slug}`)).json();
  expect(JSON.stringify(projected)).not.toContain("\"solution\"");
  expect(projected.boss.hints.every((h: Record<string, unknown>) => !("text" in h))).toBe(true);
  expect(projected.hashbury).toEqual({ n: 1 });

  const me = await signIn(request, "Fixture Ranger");
  // Locked: the boss needs A and B, B needs A. Refused before the runner is asked (409, nothing graded).
  for (const id of [BOSS, B]) {
    const locked = await me.run(id, solution(id));
    expect(locked.status(), id).toBe(409);
    expect((await locked.json()).code).toBe("prerequisite_locked");
  }
  const lockedHint = await me.progress({ action: "open_hint", challengeId: BOSS });
  expect(lockedHint.status()).toBe(409);

  // A wrong answer is graded and fails; the right one clears A and pays the pack's reward.
  const wrong = await (await me.run(A, "def say_one() -> int:\n    return 2\n")).json();
  expect(wrong.passed).toBe(false);
  expect(wrong.security.grading).toBe("authoritative-execution");
  const a = await (await me.run(A, solution(A))).json();
  expect(a.passed).toBe(true);
  expect(a.reward).toMatchObject({ challengeId: A, xp: 20, gold: 7, shards: 0 });

  // Still locked: the boss needs B too.
  expect((await me.run(BOSS, solution(BOSS))).status()).toBe(409);
  const b = await (await me.run(B, solution(B))).json();
  expect(b.passed).toBe(true);
  expect(b.reward).toMatchObject({ challengeId: B, xp: 25, gold: 8 });

  const bossWrong = await (await me.run(BOSS, "def has_repeat(nums: list[int]) -> bool:\n    return False\n")).json();
  expect(bossWrong.passed).toBe(false);
  const boss = await (await me.run(BOSS, solution(BOSS))).json();
  expect(boss.passed).toBe(true);
  expect(boss.reward).toMatchObject({ challengeId: BOSS, xp: 105, gold: 35, shards: 1 });
  expect(boss.progress.cleared).toMatchObject({ [A]: true, [B]: true, [BOSS]: true });

  // A replay still grades but never pays twice.
  const replay = await (await me.run(A, solution(A))).json();
  expect(replay.passed).toBe(true);
  expect(replay.reward).toBeNull();
});

test("unchanged while no finale is released: the Spun Vault's first quest still needs Old Bramblehorn", async ({ request }) => {
  const me = await signIn(request, "Vault Ranger");
  const vault = await me.run("vault-keepers-ledger", "def f():\n    return 1\n", "submit", "spun-vault-binary-search");
  expect(vault.status()).toBe(409);
  expect((await vault.json()).code).toBe("prerequisite_locked");
  // The Forest's first quest is open from the start (graded, not refused).
  const forest = await me.run("patience-pip-nests", "class Solution:\n    def fib(self, n: int) -> int:\n        return 0\n", "run", "forest-of-patience-climbing-stairs");
  expect(forest.status()).toBe(200);
});

test("across errands: errand 2's first quest is refused until errand 1's boss is cleared", async ({ request }) => {
  // tests/fixtures/hashbury-chain: a second test-only errand (n = 2) whose content names no cross-errand id.
  const chain = JSON.parse(readFileSync("tests/fixtures/hashbury-chain/hashbury-chain-fixture.json", "utf8"));
  const first = chain.quests[0];
  expect(first.unlock.requiresQuestIds).toEqual([]);
  const me = await signIn(request, "Chain Ranger");
  const tryFirst = () => me.run(first.id, first.solution.code, "submit", chain.slug);
  const refused = await tryFirst();
  expect(refused.status()).toBe(409);
  expect((await refused.json()).code).toBe("prerequisite_locked");
  expect((await me.progress({ action: "open_hint", challengeId: first.id })).status()).toBe(409);
  for (const id of [A, B]) expect((await (await me.run(id, solution(id))).json()).passed).toBe(true);
  expect((await tryFirst()).status(), "errand 1's quests alone don't open errand 2").toBe(409);
  expect((await (await me.run(BOSS, solution(BOSS))).json()).passed).toBe(true);
  const opened = await tryFirst();
  expect(opened.status()).toBe(200);
  expect((await opened.json()).passed).toBe(true);
});
