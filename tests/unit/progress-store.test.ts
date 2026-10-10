import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { configuredProgressBackend, LocalProgressStore, SupabaseProgressStore } from "../../lib/progress-store.ts";
import { mergeServerSnapshot, shouldApplyServerSnapshot, validLastChallengeId } from "../../lib/client-progress.ts";

const QUEST = { challengeId: "quest-1", baseXp: 100, shards: 0 };
const BOSS = { challengeId: "boss", baseXp: 100, shards: 1, review: { packSlug: "pack", topic: "dp", schedule: [1, 3, 7] } };

function store() {
  const path = join(mkdtempSync(join(tmpdir(), "quest-coder-")), "test.sqlite");
  return new LocalProgressStore(path);
}

function session(local: LocalProgressStore, name = "Tester") {
  return local.createSession(name).tokenHash;
}

test("backend selection uses local only when every Supabase variable is absent", () => {
  assert.equal(configuredProgressBackend({}), "local");
  assert.equal(configuredProgressBackend({
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable",
    SUPABASE_SERVICE_ROLE_KEY: "service"
  }), "supabase");
  assert.throws(() => configuredProgressBackend({ NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co" }), /incomplete/);
});

test("a local session resolves from its token and can be renamed", () => {
  const local = store();
  const created = local.createSession("First");
  assert.equal(local.sessionForToken(created.token)?.displayName, "First");
  local.renameSession(created.tokenHash, "Second");
  assert.equal(local.sessionForToken(created.token)?.displayName, "Second");
  assert.equal(local.sessionForToken("not-a-token"), null);
});

test("progress is isolated by immutable user key", async () => {
  const local = store();
  const first = session(local, "Same Display Name");
  const second = session(local, "Same Display Name");
  await local.writeClient(first, { savedCode: { "quest-1": "first" }, savedCodeVersions: { "quest-1": 0 } });
  await local.applyAuthoritativeClear(first, QUEST);
  assert.equal((await local.read(first)).savedCode["quest-1"], "first");
  assert.equal((await local.read(first)).cleared["quest-1"], true);
  assert.deepEqual((await local.read(second)).savedCode, {});
  assert.deepEqual((await local.read(second)).cleared, {});
});

test("first clear grants the reward once under concurrent requests", async () => {
  const local = store();
  const user = session(local);
  const results = await Promise.all(Array.from({ length: 8 }, () => local.applyAuthoritativeClear(user, QUEST)));
  assert.equal(results.filter((result) => result.grant !== null).length, 1);
  const saved = await local.read(user);
  assert.equal(saved.rewards.xp, 100);
  assert.equal(saved.cleared["quest-1"], true);
});

test("reward is scaled by help the server recorded", async () => {
  const local = store();
  const hinted = session(local);
  await local.recordHintOpened(hinted, "quest-1", 3);
  assert.equal((await local.applyAuthoritativeClear(hinted, { ...QUEST, hintMultiplier: 0.75 })).grant?.xp, 75);

  const customSolution = session(local);
  await local.recordSolutionOpened(customSolution, "quest-1");
  assert.equal((await local.applyAuthoritativeClear(customSolution, { ...QUEST, solutionMultiplier: 0.2 })).grant?.xp, 20);
});

test("practice help (practiceRevealed) persists through every local write and never scales a reward", async () => {
  const local = store();
  const user = session(local);
  await local.recordPracticeHint(user, "quest-1", 3);
  await local.recordPracticeSolution(user, "quest-1");
  await local.writeClient(user, { savedCode: { "quest-1": "draft" }, savedCodeVersions: { "quest-1": 0 }, practiceRevealed: { hints: { "quest-1": 3 } } });
  await local.recordActivity(user, "2026-10-09");
  const saved = await local.read(user);
  assert.deepEqual(saved.practiceRevealed, { hints: { "quest-1": 1 }, solutions: { "quest-1": true } }, "kept, and a browser save can't raise it");
  assert.deepEqual(saved.hintsOpened, {});
  assert.deepEqual(saved.solutionOpened, {});
  const clear = await local.applyAuthoritativeClear(user, { ...QUEST, hintMultiplier: 0.75, solutionMultiplier: 0.2 });
  assert.equal(clear.grant?.xp, 100, "full reward");
  assert.deepEqual((await local.read(user)).practiceRevealed, saved.practiceRevealed, "a clear keeps it");
  // After the unlock: the next recorded hint is 2 (hint 1 was seen free).
  assert.equal((await local.recordHintOpened(user, "quest-1", 3)).hintsOpened["quest-1"], 2);
});

test("pruning still recognises untouched sessions: emptyProgress has no practiceRevealed", async () => {
  const local = store();
  session(local, "Idle");
  assert.equal(local.pruneUntouchedSessions(0, new Date(Date.now() + 60_000)), 1, "a new, untouched save still equals emptyProgress()");
});

test("stale multi-tab saves merge attempts and do not overwrite newer drafts", async () => {
  const local = store();
  const user = session(local);
  const tabA = await local.writeClient(user, {
    savedCode: { "quest-1": "newer" },
    savedCodeVersions: { "quest-1": 0 },
    attempts: { "quest-1": [{ id: "attempt-a", status: "passed" }] }
  });
  assert.equal(tabA.savedCodeVersions["quest-1"], 1);

  const merged = await local.writeClient(user, {
    savedCode: { "quest-1": "stale", "quest-2": "other-tab" },
    savedCodeVersions: { "quest-1": 0, "quest-2": 0 },
    attempts: { "quest-1": [{ id: "attempt-b", status: "wrong_answer" }] }
  });
  assert.equal(merged.savedCode["quest-1"], "newer");
  assert.equal(merged.savedCode["quest-2"], "other-tab");
  assert.deepEqual(merged.attempts["quest-1"].map((attempt) => (attempt as { id: string }).id), ["attempt-b", "attempt-a"]);
});

test("last challenge resume uses optimistic revisions and stale tabs cannot erase or replace it", async () => {
  const local = store();
  const user = session(local);
  const first = await local.writeClient(user, { lastChallengeId: "quest-2", lastChallengeVersion: 0 });
  assert.equal(first.lastChallengeId, "quest-2");
  assert.equal(first.lastChallengeVersion, 1);
  const stale = await local.writeClient(user, { lastChallengeId: "quest-1", lastChallengeVersion: 0 });
  assert.equal(stale.lastChallengeId, "quest-2");
  const omitted = await local.writeClient(user, { attempts: {} });
  assert.equal(omitted.lastChallengeId, "quest-2");
});

test("client progress helpers reject stale server snapshots and unknown resume ids", () => {
  const current = {
    version: 4,
    cleared: { q: true }, solutionOpened: {}, hintsOpened: {}, reviews: {}, rewards: { xp: 10 },
    attempts: {}, savedCode: {}, savedCodeVersions: {}, friendsEnabled: false, lastChallengeVersion: 0
  };
  const stale = { version: 3, cleared: {}, solutionOpened: {}, hintsOpened: {}, reviews: {}, rewards: { xp: 0 } };
  assert.equal(shouldApplyServerSnapshot(current.version, stale.version), false);
  assert.equal(mergeServerSnapshot(current, stale), current);
  const newer = { ...stale, version: 5, cleared: { q: true, q2: true } };
  assert.deepEqual(mergeServerSnapshot(current, newer).cleared, { q: true, q2: true });
  assert.equal(validLastChallengeId("q2", new Set(["q1", "q2"])), "q2");
  assert.equal(validLastChallengeId("removed", new Set(["q1", "q2"])), undefined);
});

test("client saves cannot erase authoritative clears during interleaved mutations", async () => {
  const local = store();
  const user = session(local);
  const stale = await local.read(user);
  await Promise.all([
    local.applyAuthoritativeClear(user, QUEST),
    local.writeClient(user, {
      ...stale,
      cleared: {},
      rewards: { xp: 999999 },
      savedCode: { "quest-1": "draft" },
      savedCodeVersions: { "quest-1": 0 }
    })
  ]);
  const saved = await local.read(user);
  assert.equal(saved.cleared["quest-1"], true);
  assert.equal(saved.rewards.xp, 100);
  assert.equal(saved.savedCode["quest-1"], "draft");
});

test("boss reviews advance only when due and shop spending is atomic", async () => {
  const local = store();
  const user = session(local);
  const now = new Date("2026-01-01T00:00:00.000Z");
  const first = (await local.applyAuthoritativeClear(user, BOSS, now)).progress.reviews.pack;
  assert.equal(first.intervalDays, 1);
  const early = await local.applyAuthoritativeClear(user, BOSS, new Date("2026-01-01T12:00:00.000Z"));
  assert.deepEqual(early.progress.reviews.pack, first);
  const due = (await local.applyAuthoritativeClear(user, BOSS, new Date("2026-01-02T00:00:00.000Z"))).progress.reviews.pack;
  assert.equal(due.intervalDays, 3);

  const unlocks = await Promise.all([local.unlockShopPreview(user), local.unlockShopPreview(user)]);
  assert.ok(unlocks.some((progress) => progress.rewards.shopPreviewUnlocked));
  assert.equal((await local.read(user)).rewards.shards, 0);
});

test("pruning cascades only untouched idle sessions and preserves used saves", async () => {
  const local = store();
  const abandoned = local.createSession("Abandoned");
  const drafted = local.createSession("Drafted");
  await local.writeClient(drafted.tokenHash, { savedCode: { "quest-1": "draft" }, savedCodeVersions: { "quest-1": 0 } });
  const later = new Date(Date.now() + 2 * 60 * 60_000);
  assert.ok(local.pruneUntouchedSessions(60 * 60_000, later) >= 1);
  assert.equal(local.sessionForToken(abandoned.token), null);
  assert.equal(local.sessionForToken(drafted.token)?.displayName, "Drafted");
  assert.equal((await local.read(drafted.tokenHash)).savedCode["quest-1"], "draft");
});

test("Supabase store sends the authenticated UUID only to service RPCs", async () => {
  const calls: Array<{ schema: string; name: string; args: Record<string, unknown> }> = [];
  const client = {
    schema(schema: string) {
      return {
        async rpc(name: string, args: Record<string, unknown>) {
          calls.push({ schema, name, args });
          return { data: { version: 0, cleared: {}, rewards: {} }, error: null };
        }
      };
    }
  };
  const supabase = new SupabaseProgressStore(client as never);
  await supabase.read("11111111-1111-1111-1111-111111111111");
  assert.deepEqual(calls[0], {
    schema: "quest_coder",
    name: "quest_coder_read_progress",
    args: { p_user_id: "11111111-1111-1111-1111-111111111111" }
  });
});

test("migration structurally enforces RLS, ownership, row locks, and service-only writes", () => {
  const sql = readFileSync(resolve("supabase/migrations/202610020001_quest_coder_auth_progress.sql"), "utf8");
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /auth\.uid\(\)[\s\S]*user_id/i);
  assert.match(sql, /for update/gi);
  assert.match(sql, /revoke all on all functions in schema quest_coder from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function quest_coder\.quest_coder_apply_clear.*service_role/i);
  assert.match(sql, /references auth\.users\(id\) on delete cascade/i);
});

test("Supabase saves notes and the notebook layout through the notebook function; plain saves skip it", async () => {
  const calls: string[] = [];
  const client = {
    schema: () => ({
      rpc: async (name: string) => { calls.push(name); return { data: { version: calls.length }, error: null }; }
    })
  };
  const supabase = new SupabaseProgressStore(client as never);
  await supabase.writeClient("11111111-1111-1111-1111-111111111111", { savedCode: {} });
  assert.deepEqual(calls, ["quest_coder_merge_client_progress"]);
  await supabase.writeClient("11111111-1111-1111-1111-111111111111", { notes: { q1: "hi" }, notesVersions: { q1: 0 } });
  assert.deepEqual(calls.slice(1), ["quest_coder_merge_client_progress", "quest_coder_merge_notebook"]);
});

test("notebook migration is service-only, row-locked, and enforces the note size limit", () => {
  const sql = readFileSync(resolve("supabase/migrations/202610050001_quest_coder_notebook_notes_layout.sql"), "utf8");
  assert.match(sql, /for update/i);
  assert.match(sql, /security definer/i);
  assert.match(sql, /revoke all on function quest_coder\.quest_coder_merge_notebook\(uuid, jsonb\) from public, anon, authenticated/i);
  assert.match(sql, /char_length\(incoming_value #>> '\{\}'\) > 4000/);
});

test("training activity: local store counts runs per day; Supabase calls the activity function; browsers can't write it", async () => {
  const local = new LocalProgressStore(":memory:");
  const session = local.createSession("Activity Ranger");
  await local.recordActivity(session.tokenHash, "2026-10-06");
  const after = await local.recordActivity(session.tokenHash, "2026-10-06");
  assert.deepEqual(after.activeDays, { "2026-10-06": 2 });
  const merged = await local.writeClient(session.tokenHash, { activeDays: { "2026-01-01": 99 } });
  assert.deepEqual(merged.activeDays, { "2026-10-06": 2 }, "client saves cannot touch activity");

  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const client = { schema: () => ({ rpc: async (name: string, args: Record<string, unknown>) => { calls.push({ name, args }); return { data: { version: 1, activeDays: { "2026-10-06": 1 } }, error: null }; } }) };
  const supabase = new SupabaseProgressStore(client as never);
  const saved = await supabase.recordActivity("11111111-1111-1111-1111-111111111111", "2026-10-06");
  assert.deepEqual(calls[0], { name: "quest_coder_record_activity", args: { p_user_id: "11111111-1111-1111-1111-111111111111", p_day: "2026-10-06" } });
  assert.deepEqual(saved.activeDays, { "2026-10-06": 1 });
  const sql = readFileSync(resolve("supabase/migrations/202610060001_quest_coder_training_activity.sql"), "utf8");
  assert.match(sql, /for update/i);
  assert.match(sql, /revoke all on function quest_coder\.quest_coder_record_activity\(uuid, date\) from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function quest_coder\.quest_coder_record_activity\(uuid, date\) to service_role/i);
});

test("the first-login choice is server-owned, set once, and survives client saves and snapshots", async () => {
  const local = store();
  const user = session(local, "Island Newbie");
  const forged = await local.writeClient(user, { startChoice: "island", attempts: {} });
  assert.equal(forged.startChoice, undefined, "a client save can't set the choice");
  const chosen = await local.chooseStart(user, "island");
  assert.equal(chosen.startChoice, "island");
  const again = await local.chooseStart(user, "forest");
  assert.equal(again.startChoice, "island", "a second choice is ignored");
  assert.equal(again.version, chosen.version, "and doesn't bump the version");
  const afterSave = await local.writeClient(user, { savedCode: { q: "x" }, savedCodeVersions: {} });
  assert.equal(afterSave.startChoice, "island", "client saves keep it");
  const current = { version: 1, cleared: {}, solutionOpened: {}, hintsOpened: {}, reviews: {}, rewards: {}, startChoice: "forest" as const };
  assert.equal(mergeServerSnapshot(current, { ...current, version: 2, startChoice: undefined }).startChoice, "forest");
  assert.equal(mergeServerSnapshot({ ...current, startChoice: undefined }, { ...current, version: 2 }).startChoice, "forest");
});
