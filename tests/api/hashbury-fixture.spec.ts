import { expect, test, type APIRequestContext, type APIResponse } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * API-level proof for the Hashbury plumbing (no browser): the test-only fixture errand grades through the real runner
 * service, rewards come from the pack, and the campaign's locks are enforced by the server as PRACTICE mode
 * (addendum 1 §2): a locked question is graded with a real verdict and `practice: true` + `missing`, and writes no
 * progress of any kind (clear, rewards, review, activity/streak, unlocks) until it is unlocked on the map.
 *
 * Needs the app started with QUEST_CODER_TEST_PACKS_DIR=<abs>/tests/fixtures/hashbury and the runner with
 * QUEST_CODER_TEST_PACKS=1 + QUEST_CODER_PRIVATE_PACK_PATH=<abs>/runner/tests/fixtures/non-production-private-pack.json
 * (docs/HASHBURY.md "Add an errand" → Verify). Never run against production.
 */

type Challenge = { id: string; solution: { code: string }; unlock: { requiresQuestIds: string[] } };
type Pack = { slug: string; quests: Challenge[]; boss: Challenge };
const readPack = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Pack;
const fixture = readPack("tests/fixtures/hashbury/hashbury-fixture.json");
const solutionIn = (pack: Pack, id: string) => [...pack.quests, pack.boss].find((c) => c.id === id)!.solution.code;
const solution = (id: string) => solutionIn(fixture, id);
const [A, B] = fixture.quests.map((q) => q.id);
const BOSS = fixture.boss.id;

/** A signed-in local session; the cookie is carried by hand (production cookies are Secure, the server is http). */
async function signIn(request: APIRequestContext, name: string) {
  const response = await request.post("/api/session", { data: { displayName: name } });
  expect(response.status()).toBe(200);
  const cookie = response.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie").map((h) => h.value.split(";")[0]).join("; ");
  expect(cookie).not.toBe("");
  const headers = { cookie };
  const read = async () => (await (await request.get("/api/progress", { headers })).json()).progress;
  return {
    run: (challengeId: string, source: string, mode: "run" | "submit" = "submit", packSlug = fixture.slug, extra: Record<string, unknown> = {}) =>
      request.post("/api/run", { headers, data: { source, packSlug, challengeId, mode, ...extra } }),
    progress: (data: Record<string, unknown>) => request.post("/api/progress", { headers, data }),
    /** Server-owned state read back from the store: everything practice must leave untouched. */
    credited: async () => {
      const p = await read();
      return { cleared: p.cleared, rewards: p.rewards, reviews: p.reviews, activeDays: p.activeDays };
    },
    help: async () => {
      const p = await read();
      return { hintsOpened: p.hintsOpened, solutionOpened: p.solutionOpened };
    }
  };
}

/** A graded practice result: a real verdict, `practice: true`, the server's missing ids, nothing paid. */
async function expectPractice(response: APIResponse, missing: string[], passed: boolean) {
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.security.grading).toBe("authoritative-execution");
  expect(body.passed).toBe(passed);
  expect(body.practice).toBe(true);
  expect([...body.missing].sort()).toEqual([...missing].sort());
  expect(body.reward).toBeNull();
  expect(body.party).toBeNull();
  return body;
}

test("the fixture errand: locked questions are graded as practice and credit nothing; once unlocked they count", async ({ request }) => {
  // Served at runtime as a public projection (no solutions, no hint text); never part of the bundle.
  expect((await (await request.get("/api/packs")).json()).packs).toContain(fixture.slug);
  const projected = await (await request.get(`/api/packs/${fixture.slug}`)).json();
  expect(JSON.stringify(projected)).not.toContain("\"solution\"");
  expect(projected.boss.hints.every((h: Record<string, unknown>) => !("text" in h))).toBe(true);
  expect(projected.hashbury).toEqual({ n: 1 });

  const me = await signIn(request, "Fixture Ranger");
  const fresh = await me.credited();

  // Locked boss (needs A and B) and B (needs A): a real verdict, practice, and the store is unchanged afterwards.
  await expectPractice(await me.run(BOSS, solution(BOSS)), [A, B], true);
  await expectPractice(await me.run(BOSS, "def has_repeat(nums: list[int]) -> bool:\n    return False\n"), [A, B], false);
  await expectPractice(await me.run(BOSS, solution(BOSS), "run"), [A, B], true);
  await expectPractice(await me.run(B, solution(B)), [A], true);
  expect(await me.credited(), "practice wrote no clear, reward, review or activity").toEqual(fresh);

  // The browser can't claim credit: the run contract rejects the field, and nothing changes.
  const claimed = await me.run(BOSS, solution(BOSS), "submit", fixture.slug, { practice: false });
  expect(claimed.status()).toBe(400);
  expect(await me.credited()).toEqual(fresh);

  // Help is open in practice and FREE (Eric, round 3): the text comes back, nothing is recorded.
  const helpBefore = await me.help();
  const hint = await me.progress({ action: "open_hint", challengeId: BOSS });
  expect(hint.status()).toBe(200);
  const hintBody = await hint.json();
  expect(hintBody.practice).toBe(true);
  expect(hintBody.missing).toEqual([A, B]);
  expect(hintBody.revealed.hints[BOSS]).toHaveLength(1);
  for (const id of [B, BOSS]) {
    const sol = await me.progress({ action: "open_solution", challengeId: id });
    expect(sol.status()).toBe(200);
    const solBody = await sol.json();
    expect(solBody.practice).toBe(true);
    expect(solBody.revealed.solutions[id]).toBe(solution(id));
  }
  expect(await me.help(), "practice reveals are not stored").toEqual(helpBefore);
  expect(await me.credited(), "help credits nothing").toEqual(fresh);

  // A is open from the start: a wrong answer is graded and fails; the right one clears A and pays the pack's reward.
  const wrong = await (await me.run(A, "def say_one() -> int:\n    return 2\n")).json();
  expect(wrong.passed).toBe(false);
  expect(wrong.practice).toBe(false);
  const a = await (await me.run(A, solution(A))).json();
  expect(a.passed).toBe(true);
  expect(a.practice).toBe(false);
  expect(a.missing).toBeUndefined();
  expect(a.reward).toMatchObject({ challengeId: A, xp: 20, gold: 7, shards: 0 });

  // The boss still needs B: still practice, still uncredited.
  const afterA = await me.credited();
  await expectPractice(await me.run(BOSS, solution(BOSS)), [B], true);
  expect(await me.credited()).toEqual(afterA);

  // B passed in practice earlier but is still uncleared: it must be solved again for credit. Its solution was opened
  // in practice, so the credited Submit pays the FULL reward (read back from the wallet too).
  expect(afterA.cleared[B]).toBeUndefined();
  const b = await (await me.run(B, solution(B))).json();
  expect(b.passed).toBe(true);
  expect(b.practice).toBe(false);
  expect(b.reward).toMatchObject({ challengeId: B, xp: 25, gold: 8 });
  const afterB = await me.credited();
  expect(afterB.rewards.xp - afterA.rewards.xp).toBe(25);
  expect(afterB.rewards.gold - afterA.rewards.gold).toBe(8);

  // Now unlocked: the same boss Submit counts, in full despite the practice hint and solution.
  const boss = await (await me.run(BOSS, solution(BOSS))).json();
  expect(boss.passed).toBe(true);
  expect(boss.practice).toBe(false);
  expect(boss.reward).toMatchObject({ challengeId: BOSS, xp: 105, gold: 35, shards: 1 });
  const afterBoss = await me.credited();
  expect(afterBoss.rewards.xp - afterB.rewards.xp).toBe(105);
  expect(afterBoss.rewards.gold - afterB.rewards.gold).toBe(35);
  expect(afterBoss.rewards.shards - afterB.rewards.shards).toBe(1);
  expect(boss.progress.cleared).toMatchObject({ [A]: true, [B]: true, [BOSS]: true });

  // A replay still grades but never pays twice.
  const replay = await (await me.run(A, solution(A))).json();
  expect(replay.passed).toBe(true);
  expect(replay.practice).toBe(false);
  expect(replay.reward).toBeNull();
});

test("existing regions: a Spun Vault quest before Old Bramblehorn is graded but not credited; after the Forest it counts", async ({ request }) => {
  const forest = readPack("content/server/forest-of-patience-climbing-stairs.json");
  const vault = readPack("content/server/spun-vault-binary-search.json");
  const ledger = vault.quests[0].id;
  const me = await signIn(request, "Vault Ranger");
  const fresh = await me.credited();

  const locked = await expectPractice(await me.run(ledger, solutionIn(vault, ledger), "submit", vault.slug), [forest.boss.id], true);
  expect(locked.cases.length).toBeGreaterThan(0);
  expect(await me.credited(), "no clear, reward, review or streak day from a practice Submit").toEqual(fresh);
  // Practice help on the locked ledger: free, not stored.
  const practiceSol = await (await me.progress({ action: "open_solution", challengeId: ledger })).json();
  expect(practiceSol.practice).toBe(true);
  expect(practiceSol.revealed.solutions[ledger]).toBe(solutionIn(vault, ledger));
  const practiceHints = await (await me.progress({ action: "open_hint", challengeId: ledger, count: 3 })).json();
  expect(practiceHints.revealed.hints[ledger]).toHaveLength(3);
  expect((await me.help()).solutionOpened[ledger]).toBeUndefined();
  expect((await me.help()).hintsOpened[ledger]).toBeUndefined();

  // The Forest's first quest is open from the start (not practice). Clear the Forest for real.
  for (const c of [...forest.quests, forest.boss]) {
    const r = await (await me.run(c.id, c.solution.code, "submit", forest.slug)).json();
    expect(r.passed, c.id).toBe(true);
    expect(r.practice, c.id).toBe(false);
  }
  expect((await me.credited()).cleared[ledger]).toBeUndefined();

  // Unlocked now: the same Submit counts, in full despite the practice solution and hints.
  const beforeLedger = await me.credited();
  const counted = await (await me.run(ledger, solutionIn(vault, ledger), "submit", vault.slug)).json();
  expect(counted.passed).toBe(true);
  expect(counted.practice).toBe(false);
  expect(counted.reward).toMatchObject({ challengeId: ledger, xp: 15, gold: 5 });
  const afterLedger = await me.credited();
  expect(afterLedger.cleared[ledger]).toBe(true);
  expect(afterLedger.rewards.xp - beforeLedger.rewards.xp).toBe(15);
  expect(afterLedger.rewards.gold - beforeLedger.rewards.gold).toBe(5);

  // Help opened while UNLOCKED keeps today's multiplier: the seam's solution is recorded and halves its reward.
  const seam = vault.quests[1].id;
  const unlockedSol = await (await me.progress({ action: "open_solution", challengeId: seam })).json();
  expect(unlockedSol.practice).toBeUndefined();
  expect((await me.help()).solutionOpened[seam]).toBe(true);
  const assisted = await (await me.run(seam, solutionIn(vault, seam), "submit", vault.slug)).json();
  expect(assisted.passed).toBe(true);
  expect(assisted.reward).toMatchObject({ challengeId: seam, xp: 15, gold: 5 });
  expect((await me.credited()).rewards.xp - afterLedger.rewards.xp).toBe(15);
});

test("across errands: errand 2's first quest is practice until errand 1's boss is cleared", async ({ request }) => {
  // tests/fixtures/hashbury-chain: a second test-only errand (n = 2) whose content names no cross-errand id.
  const chain = readPack("tests/fixtures/hashbury-chain/hashbury-chain-fixture.json");
  const first = chain.quests[0];
  expect(first.unlock.requiresQuestIds).toEqual([]);
  const me = await signIn(request, "Chain Ranger");
  const tryFirst = () => me.run(first.id, first.solution.code, "submit", chain.slug);
  const fresh = await me.credited();
  await expectPractice(await tryFirst(), [BOSS], true);
  expect(await me.credited()).toEqual(fresh);
  const practiceHint = await me.progress({ action: "open_hint", challengeId: first.id });
  expect(practiceHint.status(), "hints are open in practice").toBe(200);
  expect((await practiceHint.json()).practice).toBe(true);
  for (const id of [A, B]) expect((await (await me.run(id, solution(id))).json()).passed).toBe(true);
  const quests = await me.credited();
  await expectPractice(await tryFirst(), [BOSS], true);
  expect(await me.credited(), "errand 1's quests alone don't open errand 2").toEqual(quests);
  expect((await (await me.run(BOSS, solution(BOSS))).json()).passed).toBe(true);
  const opened = await (await tryFirst()).json();
  expect(opened.passed).toBe(true);
  expect(opened.practice).toBe(false);
  expect(opened.reward).toMatchObject({ challengeId: first.id });
});
