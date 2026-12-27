import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LocalPartyStore } from "../../lib/party-store.ts";
import { LocalProgressStore } from "../../lib/progress-store.ts";
import { settleRunClear, type RunClearDeps } from "../../lib/run-clear.ts";

/**
 * /api/run's credited Submit (lib/run-clear.ts) against the local stores: rewards are paid once per player and
 * quest, ever. A player paid in a party who hasn't cleared the quest in their own campaign gets the clear only.
 */

const QUEST = "vault-smooth-stretch";
const CLEAR = { challengeId: QUEST, baseXp: 40, shards: 1, gold: 10 };

type World = { progress: LocalProgressStore; party: LocalPartyStore; bo: string; cy: string; deps: (party?: RunClearDeps["party"]) => RunClearDeps };

function world(run: (w: World) => Promise<void>) {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), "qc-run-clear-"));
    const path = join(dir, "db.sqlite");
    const progress = new LocalProgressStore(path);
    const party = new LocalPartyStore(path);
    const deps = (p: RunClearDeps["party"] = party): RunClearDeps => ({
      party: p,
      applyAuthoritativeClear: (u, c) => progress.applyAuthoritativeClear(u, c),
      grantPartyReward: (u, c) => progress.grantPartyReward(u, c),
      creditPartyClear: (u, q) => progress.creditClear(u, q),
      pingTopics: async () => true
    });
    const bo = progress.createSession("Bo").tokenHash, cy = progress.createSession("Cy").tokenHash;
    try { await run({ progress, party, bo, cy, deps }); } finally { rmSync(dir, { recursive: true, force: true }); }
  };
}

/** Bo was paid for the quest in a party (C3/C4), and his own campaign hasn't cleared it. */
async function paidInParty({ progress, party, bo }: World) {
  assert.equal(await party.markRewarded(bo, QUEST), true);
  assert.ok(await progress.grantPartyReward(bo, CLEAR));
  const before = await progress.read(bo);
  assert.equal(before.cleared[QUEST], undefined);
  return before;
}

test("run clear: a party-paid player clears in their own campaign without being paid again", world(async (w) => {
  const { progress, bo, deps } = w;
  const before = await paidInParty(w);
  const outcome = await settleRunClear(deps(), { progressKey: bo, clear: CLEAR, cleared: before.cleared, partyClaim: null });
  assert.equal(outcome.reward, null);
  const after = await progress.read(bo);
  assert.equal(after.cleared[QUEST], true, "the clear counts");
  assert.deepEqual(after.rewards, before.rewards, "no second reward");
}));

test("run clear fails closed: if the party-rewards lookup errors, nothing is paid or written", world(async (w) => {
  const { progress, party, bo, deps } = w;
  const before = await paidInParty(w);
  let recorded = 0;
  const broken: RunClearDeps["party"] = {
    rewarded: async () => { throw new Error("Supabase party RPC failed: timeout"); },
    recordClear: async (u, q) => { recorded += 1; return party.recordClear(u, q); }
  };
  const settled = await settleRunClear(deps(broken), { progressKey: bo, clear: CLEAR, cleared: before.cleared, partyClaim: null }).then(() => "settled", (error: Error) => error);
  const after = await progress.read(bo);
  assert.deepEqual(after.rewards, before.rewards, "not paid a second time");
  assert.match(String(settled), /party RPC failed/, "the error reaches the route, which answers 500 internal_error; the player resubmits");
  assert.equal(after.cleared[QUEST], undefined, "the clear isn't half-written: a retry settles it");
  assert.equal(recorded, 0, "no party clear recorded before the lookup");
}));

test("run clear: a first solo clear is still paid once", world(async ({ progress, cy, deps }) => {
  const outcome = await settleRunClear(deps(), { progressKey: cy, clear: CLEAR, cleared: {}, partyClaim: null });
  assert.equal(outcome.reward?.xp, 40);
  const again = await settleRunClear(deps(), { progressKey: cy, clear: CLEAR, cleared: (await progress.read(cy)).cleared, partyClaim: null });
  assert.equal(again.reward, null, "repeat clears pay nothing");
}));

test("no fail-open catch on the party-rewards lookup", () => {
  for (const file of ["lib/run-clear.ts", "app/api/run/route.ts", "lib/party-boss-server.ts"]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /rewarded\([^)]*\)\s*\.catch\(/, `${file}: a failed lookup must not read as "not rewarded"`);
  }
});
