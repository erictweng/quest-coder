import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as Y from "yjs";
import { LocalFriendStore } from "../../lib/friends-store.ts";
import { parseSync } from "../../lib/party-boss.ts";
import { LocalBossStore } from "../../lib/party-boss-store.ts";
import { BossService, codeOf, seedUpdate, type BossDeps } from "../../lib/party-boss-service.ts";
import { LocalPartyStore } from "../../lib/party-store.ts";

const VAULT = "spun-vault-binary-search";
const QUESTS = ["vault-keepers-ledger", "vault-find-the-seam", "vault-smooth-stretch"];
const PACK = { slug: VAULT, quests: QUESTS.map((id) => ({ id })), boss: { id: "boss-mimic-king", starterCode: "class Solution:\n    pass\n" } };

/** A client-side doc that follows the server log, like the browser does. */
function client() {
  const doc = new Y.Doc();
  const pending: string[] = [];
  doc.on("update", (u: Uint8Array, origin: unknown) => { if (origin !== "remote") pending.push(Buffer.from(u).toString("base64")); });
  let since = 0;
  return {
    doc,
    text: () => doc.getText("code").toString(),
    take: () => pending.splice(0),
    since: () => since,
    apply(updates: Array<{ seq: number; data: string }>) {
      for (const u of updates) { Y.applyUpdate(doc, new Uint8Array(Buffer.from(u.data, "base64")), "remote"); since = Math.max(since, u.seq); }
    }
  };
}

async function world(run: (w: { boss: BossService; act: (u: string, a: Record<string, unknown>) => Promise<unknown>; clock: { t: number } }) => Promise<void>, extra: Partial<BossDeps> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "qc-boss-"));
  const path = join(dir, "db.sqlite");
  const clock = { t: Date.parse("2026-10-10T12:00:00Z") };
  const now = () => new Date(clock.t);
  const friends = new LocalFriendStore(path, now);
  const party = new LocalPartyStore(path, now);
  const boss = new BossService({ store: new LocalBossStore(path), now, pack: (slug) => (slug === VAULT ? PACK : null), ...extra });
  const names: Record<string, string> = { a: "Ada", b: "Bo" };
  const target = await friends.state("b", "Bo");
  await friends.request("a", "Ada", target.code);
  await friends.respond("b", "Bo", (await friends.state("b", "Bo")).incoming[0].id, true);
  const link = (await friends.state("a", "Ada")).friends[0].id;
  const act = (u: string, a: Record<string, unknown>) => party.act(u, names[u], a as never, [VAULT, ...QUESTS.map((q) => `${VAULT}/${q}`)]);
  await act("a", { action: "invite", friend: link });
  await act("b", { action: "join", id: (await party.state("b", "Bo")).state.incoming[0].id });
  await act("a", { action: "region", region: VAULT });
  await act("b", { action: "ready", ready: true });
  await act("a", { action: "start" });
  try { await run({ boss, act, clock }); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("seed and rebuild the shared code", () => {
  assert.equal(codeOf([{ data: seedUpdate("x = 1\n") }]), "x = 1\n");
});

test("sync requests are validated", () => {
  assert.deepEqual(parseSync({ since: 3 }), { since: 3 });
  assert.equal(parseSync({ since: -1 }), null);
  assert.equal(parseSync({ since: 0, updates: ["not base64!"] }), null);
  assert.equal(parseSync({ since: 0, ping: { line: 0, kind: "look" } }), null);
  assert.equal(parseSync({ since: 0, ping: { line: 2, kind: "boo" } }), null);
  assert.deepEqual(parseSync({ since: 0, ping: { line: 2, kind: "help" } })?.ping, { line: 2, kind: "help" });
  assert.equal(parseSync({ since: 0, updates: ["AAAA".repeat(13_000)] }), null, "too big");
});

test("the fight opens only after the party cleared every quest", () => world(async ({ boss, act }) => {
  assert.equal((await boss.start("b")).result, "not_leader");
  assert.equal((await boss.start("a")).result, "gate_closed");
  for (const [u, q] of [["a", QUESTS[0]], ["b", QUESTS[1]], ["a", QUESTS[2]]] as const) await act(u, { action: "claim", quest: q });
  assert.equal((await boss.start("a")).result, "gate_closed", "claims must be cleared, not just claimed");
}));

test("live editing between two fighters", async () => {
  await world(async ({ boss, act, clock }) => {
    const dir = (boss as unknown as { store: { db: { prepare: (s: string) => { run: (...a: unknown[]) => void } } } }).store.db;
    for (const [u, q] of [["a", QUESTS[0]], ["b", QUESTS[1]], ["a", QUESTS[2]]] as const) { await act(u, { action: "claim", quest: q }); dir.prepare("UPDATE party_claims SET cleared = 1").run(); }
    const start = await boss.start("a");
    assert.equal(start.result, "ok");
    // The leader's start takes the whole party in (Start anyway).
    assert.equal(start.response.boss?.fighters.map((f) => `${f.name}:${f.state}`).join(","), "Ada:joined,Bo:joined");
    const ada = client(); ada.apply(start.response.updates);
    assert.equal(ada.text(), PACK.boss.starterCode);

    // Bo steps out: he can read, can't edit, then joins again.
    await boss.leave("b");
    const watch = await boss.sync("b", { since: 0, updates: ["AAAA"] });
    assert.equal(watch.result, "not_joined");
    const joined = await boss.join("b");
    assert.equal(joined.response.boss?.fighters[1].state, "joined");
    const bo = client(); bo.apply(joined.response.updates);

    // Both type at once; both end with the same text.
    ada.doc.getText("code").insert(0, "# ada\n");
    bo.doc.getText("code").insert(bo.text().length, "# bo\n");
    const s1 = await boss.sync("a", { since: ada.since(), updates: ada.take(), awareness: "AAAA" });
    assert.ok(s1.topics.length > 0, "edits ping the party");
    ada.apply(s1.response.updates);
    const s2 = await boss.sync("b", { since: bo.since(), updates: bo.take() });
    bo.apply(s2.response.updates);
    assert.deepEqual(s2.response.awareness.map((x) => x.data), ["AAAA"], "Bo sees Ada's cursor");
    ada.apply((await boss.sync("a", { since: ada.since() })).response.updates);
    assert.equal(ada.text(), bo.text());
    assert.equal(ada.text(), "# ada\nclass Solution:\n    pass\n# bo\n");

    // Pings show for 10 s.
    const pinged = await boss.sync("b", { since: bo.since(), ping: { line: 2, kind: "help" } });
    assert.deepEqual(pinged.response.boss?.fighters[1].ping, { line: 2, kind: "help", ago: 0 });
    clock.t += 11_000;
    assert.equal((await boss.sync("a", { since: ada.since() })).response.boss?.fighters[1].ping, null);

    // 20,000 characters max.
    const big = client(); big.apply((await boss.sync("b", { since: 0 })).response.updates);
    big.doc.getText("code").insert(0, "x".repeat(20_001));
    const tooLong = await boss.sync("b", { since: big.since(), updates: big.take() });
    assert.equal(tooLong.result, "too_long");
    assert.ok(tooLong.response.updates.length > 0, "the full document comes back to reset");

    // Garbage update.
    assert.equal((await boss.sync("b", { since: 0, updates: ["/////////w=="] })).result, "bad_update");

    // Bo walks away; he can watch, not edit; he can rejoin.
    await boss.leave("b");
    const after = await boss.sync("b", { since: 0 });
    assert.equal(after.response.boss?.fighters[1].state, "left");
    assert.equal((await boss.join("b")).response.boss?.fighters[1].state, "joined");

    // Ending the questline ends the fight.
    await act("a", { action: "end_run" });
    assert.equal((await boss.sync("a", { since: 0 })).result, "no_fight");
  });
});

test("compaction keeps the text", async () => {
  await world(async ({ boss, act }) => {
    const db = (boss as unknown as { store: { db: { prepare: (s: string) => { run: (...a: unknown[]) => void } } } }).store.db;
    for (const [u, q] of [["a", QUESTS[0]], ["b", QUESTS[1]], ["a", QUESTS[2]]] as const) { await act(u, { action: "claim", quest: q }); db.prepare("UPDATE party_claims SET cleared = 1").run(); }
    const ada = client(); ada.apply((await boss.start("a")).response.updates);
    for (let i = 0; i < 210; i += 1) {
      ada.doc.getText("code").insert(0, "a");
      ada.apply((await boss.sync("a", { since: ada.since(), updates: ada.take() })).response.updates);
    }
    const fresh = client(); const all = (await boss.sync("a", { since: 0 })).response.updates;
    assert.ok(all.length < 30, `compacted to ${all.length} rows`);
    fresh.apply(all);
    assert.equal(fresh.text(), ada.text());
  });
});

test("C4b: everyone submits the current version, edits reset, grading once, votes, payout", async () => {
  const graded: string[] = [];
  let pass = false;
  const paid: Array<{ leader: string; fighters: string[] }> = [];
  const streak: string[] = [];
  await world(async ({ boss, act, clock }) => {
    const db = (boss as unknown as { store: { db: { prepare: (s: string) => { run: (...a: unknown[]) => void } } } }).store.db;
    for (const [u, q] of [["a", QUESTS[0]], ["b", QUESTS[1]], ["a", QUESTS[2]]] as const) { await act(u, { action: "claim", quest: q }); db.prepare("UPDATE party_claims SET cleared = 1").run(); }
    const ada = client(); ada.apply((await boss.start("a")).response.updates);
    const bo = client(); bo.apply((await boss.join("b")).response.updates);
    const head = () => boss.sync("a", { since: 0 }).then((r) => r.response.boss!.head);

    // Ada submits; Bo edits: Ada's Submit no longer counts, and the banner names Bo.
    assert.equal((await boss.submit("a", await head(), true, "2026-10-10")).response.boss?.fighters[0].submitted, true);
    assert.deepEqual(streak, ["a"], "Submit counts toward the streak");
    bo.doc.getText("code").insert(0, "# fix\n");
    const edited = await boss.sync("b", { since: bo.since(), updates: bo.take() });
    assert.equal(edited.response.boss?.fighters[0].submitted, false);
    assert.equal(edited.response.boss?.changedBy, "Bo");
    assert.equal((await boss.submit("a", 1, true)).result, "stale", "an old version can't be submitted");

    // Both submit the current version: graded once, failed → everyone's Submit resets.
    await boss.submit("a", await head(), true);
    const failed = await boss.submit("b", await head(), true);
    assert.equal(graded.length, 1);
    assert.equal(graded[0].startsWith("# fix\nclass Solution"), true, "the server grades its own copy");
    assert.equal(failed.response.boss?.status, "fighting");
    assert.equal(failed.response.boss?.result?.summary, "9 of 12 tests passed.");
    assert.ok(failed.response.boss?.fighters.every((f) => !f.submitted));

    // Bo drops: after 30 s Ada votes; she's the only one connected, so Bo is out and Ada's Submit decides.
    clock.t += 20_000;
    await boss.sync("a", { since: 0 });
    assert.equal((await boss.vote("a", failed.response.boss!.fighters[1].id, true)).result, "not_lost", "not before 30 s");
    clock.t += 31_000;
    await boss.sync("a", { since: 0 });
    const voted = await boss.vote("a", failed.response.boss!.fighters[1].id, true);
    assert.equal(voted.response.boss?.fighters[1].state, "left");

    // Bo comes back and rejoins; both submit; this time the code passes.
    await boss.join("b");
    pass = true;
    await boss.submit("a", await head(), true);
    const won = await boss.submit("b", await head(), true);
    assert.equal(won.response.boss?.status, "won");
    assert.equal(won.response.boss?.result?.summary, "All 12 tests passed.");
    assert.deepEqual(paid, [{ leader: "a", fighters: ["a", "b"] }]);
    assert.equal((await boss.submit("a", await head(), true)).result, "finished");
    bo.doc.getText("code").insert(0, "x");
    assert.equal((await boss.sync("b", { since: bo.since(), updates: bo.take() })).result, "finished", "no edits after the win");
  }, {
    grade: async (source) => { graded.push(source); return { passed: pass, passedCount: pass ? 12 : 9, total: 12 }; },
    payout: async (fight) => { paid.push({ leader: fight.leader, fighters: fight.fighters.map((f) => f.userId) }); return fight.fighters.map((f) => ({ name: f.name, text: "+210 XP" })); },
    activity: async (userId) => { streak.push(userId); }
  });
});

test("decision B: the graded run stays out of the sync view; every member fetches it once per result", async () => {
  let pass = false;
  const replay = { id: "c5", status: "wrong_answer", events: [{ line: 3 }] };
  await world(async ({ boss, act }) => {
    const db = (boss as unknown as { store: { db: { prepare: (s: string) => { run: (...a: unknown[]) => void } } } }).store.db;
    for (const [u, q] of [["a", QUESTS[0]], ["b", QUESTS[1]], ["a", QUESTS[2]]] as const) { await act(u, { action: "claim", quest: q }); db.prepare("UPDATE party_claims SET cleared = 1").run(); }
    assert.equal((await boss.run("a")).result, "no_fight");
    const ada = client(); ada.apply((await boss.start("a")).response.updates);
    await boss.join("b");
    const head = () => boss.sync("a", { since: 0 }).then((r) => r.response.boss!.head);
    assert.deepEqual(await boss.run("b"), { result: "ok", at: null, run: null }, "nothing graded yet");

    await boss.submit("a", await head(), true);
    const failed = (await boss.submit("b", await head(), true)).response.boss!;
    assert.equal(failed.result?.replay, true, "the view says there's an animation");
    assert.equal("run" in (failed.result ?? {}), false, "but never carries it (syncs stay small)");
    const seen = await boss.run("b");
    assert.equal(seen.at, failed.result?.at);
    assert.deepEqual(seen.run?.replay, replay, "the failed case, for the whole party");
    assert.equal(seen.run?.source.startsWith("class Solution"), true, "with the code the server graded");

    pass = true;
    await boss.submit("a", await head(), true);
    const won = (await boss.submit("b", await head(), true)).response.boss!;
    assert.equal(won.status, "won");
    const late = await boss.run("a");
    assert.equal(late.at, won.result?.at, "a late or reconnecting fighter gets the winning run too");
    assert.equal(late.run?.passed, true);
  }, {
    grade: async () => ({ passed: pass, passedCount: pass ? 12 : 9, total: 12, run: { passed: pass, cases: [], replay, execution: { mode: "submit" } } }),
    payout: async (fight) => fight.fighters.map((f) => ({ name: f.name, text: "+210 XP" }))
  });
});

test("a reconnect cancels votes against you", async () => {
  await world(async ({ boss, act, clock }) => {
    const db = (boss as unknown as { store: { db: { prepare: (s: string) => { run: (...a: unknown[]) => void } } } }).store.db;
    for (const [u, q] of [["a", QUESTS[0]], ["b", QUESTS[1]], ["a", QUESTS[2]]] as const) { await act(u, { action: "claim", quest: q }); db.prepare("UPDATE party_claims SET cleared = 1").run(); }
    await boss.start("a");
    const joined = await boss.join("b");
    const bo = joined.response.boss!.fighters[1].id;
    clock.t += 31_000;
    await boss.sync("a", { since: 0 });
    // Ada keeps waiting (no vote); Bo comes back: no vote is possible any more.
    await boss.vote("a", bo, false);
    await boss.sync("b", { since: 0 });
    assert.equal((await boss.vote("a", bo, true)).result, "not_lost", "Bo is back");
  });
});

/** Clear every quest of the run (as the party): the boss gate opens. */
async function openGate(boss: BossService, act: (u: string, a: Record<string, unknown>) => Promise<unknown>) {
  const db = (boss as unknown as { store: { db: { prepare: (s: string) => { run: (...a: unknown[]) => void } } } }).store.db;
  for (const [u, q] of [["a", QUESTS[0]], ["b", QUESTS[1]], ["a", QUESTS[2]]] as const) { await act(u, { action: "claim", quest: q }); db.prepare("UPDATE party_claims SET cleared = 1").run(); }
}

test("ready room: closed until every quest is cleared; when both press Ready the fight starts for both", () => world(async ({ boss, act }) => {
  assert.equal((await boss.gate("a")).result, "gate_closed");
  await openGate(boss, act);
  const first = await boss.gate("a");
  assert.equal(first.result, "ok");
  assert.deepEqual(first.gate?.members.map((m) => [m.ready, m.seenAgo]), [[false, 0], [false, null]], "Bo hasn't opened the card yet");
  assert.ok(first.topics.length > 0, "a first sighting pings the party");
  assert.equal((await boss.gate("a")).topics.length, 0, "plain heartbeats stay quiet");
  const adaReady = await boss.gate("a", { ready: true });
  assert.equal(adaReady.started, false);
  assert.deepEqual(adaReady.gate?.members.map((m) => m.ready), [true, false]);
  // Not yet takes it back; Ready again.
  assert.deepEqual((await boss.gate("a", { ready: false })).gate?.members.map((m) => m.ready), [false, false]);
  await boss.gate("a", { ready: true });
  const both = await boss.gate("b", { ready: true });
  assert.equal(both.started, true);
  const fight = await boss.sync("a", { since: 0 });
  assert.equal(fight.response.boss?.fighters.map((f) => `${f.name}:${f.state}`).join(","), "Ada:joined,Bo:joined");
  // The fight replaced the ready room.
  assert.equal((await boss.gate("a")).gate, null);
}));

test("ready room: a member gone for 30 s doesn't block; everyone here votes to go in without them", () => world(async ({ boss, act, clock }) => {
  await openGate(boss, act);
  await boss.gate("b");
  await boss.gate("a", { ready: true });
  assert.equal((await boss.gate("a", { skip: true })).result, "not_gone", "Bo is still here");
  clock.t += 20_000;
  await boss.gate("a");
  assert.equal((await boss.gate("a", { skip: true })).result, "not_gone", "not before 30 s");
  clock.t += 11_000;
  const voted = await boss.gate("a", { skip: true });
  assert.equal(voted.started, true, "Ada is the only one here and she agreed");
  const fight = await boss.sync("a", { since: 0 });
  assert.equal(fight.response.boss?.fighters.map((f) => `${f.name}:${f.state}`).join(","), "Ada:joined,Bo:out", "Bo can join from the toast");
}));

test("ready room: never-seen members count as gone 30 s after the gate opened; Ready resets on a new questline", () => world(async ({ boss, act, clock }) => {
  await openGate(boss, act);
  await boss.gate("a", { ready: true });
  clock.t += 31_000;
  const view = (await boss.gate("a")).gate!;
  assert.equal(view.members[1].seenAgo, null);
  assert.ok(view.openAgo! >= 30_000);
  // A new questline (fresh claims): the old Ready no longer counts.
  await act("a", { action: "end_run" });
  await act("b", { action: "ready", ready: true });
  assert.equal((await act("a", { action: "start" }) as { result: string }).result, "ok");
  clock.t += 1_000;
  await openGate(boss, act);
  assert.deepEqual((await boss.gate("b")).gate?.members.map((m) => m.ready), [false, false]);
}));

const BLOCK = { code: "division_forbidden", message: "No dividing on this quest: `//` on line 2. Nothing ran and no attempt was used.", line: 2, col: 9, endCol: 11 };
const RULED_PACK = { ...PACK, boss: { ...PACK.boss, grading: { forbid: ["division" as const] } } };

async function fight(boss: BossService, act: (u: string, a: Record<string, unknown>) => Promise<unknown>) {
  const db = (boss as unknown as { store: { db: { prepare: (s: string) => { run: (...a: unknown[]) => void } } } }).store.db;
  for (const [u, q] of [["a", QUESTS[0]], ["b", QUESTS[1]], ["a", QUESTS[2]]] as const) { await act(u, { action: "claim", quest: q }); db.prepare("UPDATE party_claims SET cleared = 1").run(); }
  const ada = client(); ada.apply((await boss.start("a")).response.updates);
  (await boss.join("b"));
  const head = () => boss.sync("a", { since: 0 }).then((r) => r.response.boss!.head);
  const edit = async (change: (text: Y.Text) => void) => { change(ada.doc.getText("code")); ada.apply((await boss.sync("a", { since: ada.since(), updates: ada.take() })).response.updates); };
  return { head, edit, ada };
}

test("a boss with a source rule: blocked code is never submitted, so no fighter's streak day, no grading; allowed code counts as before", async () => {
  const streak: Array<[string, unknown]> = [];
  const checked: string[] = [];
  const graded: string[] = [];
  let pass = false;
  await world(async ({ boss, act }) => {
    const { head, edit, ada } = await fight(boss, act);
    await edit((text) => text.insert(0, "# BLOCKME\n"));
    for (const user of ["a", "b"]) {
      const out = await boss.submit(user, await head(), true, "2026-10-09");
      assert.equal(out.result, "blocked", user);
      assert.equal(out.response.message, `${BLOCK.message} (line 2, column 9)`);
      assert.ok(out.response.boss?.fighters.every((f) => !f.submitted), "not recorded as submitted");
    }
    assert.deepEqual(streak, [], "a blocked Submit dates no fighter's streak");
    assert.deepEqual(graded, [], "and is never graded");
    assert.equal(checked.at(-1), ada.text(), "the runner checked exactly the version being submitted");

    // Fixed: both Submits count (with each fighter's own local date) and the code is graded once.
    await edit((text) => text.delete(0, "# BLOCKME\n".length));
    await boss.submit("a", await head(), true, "2026-10-09");
    const failed = await boss.submit("b", await head(), true, "2026-10-10");
    assert.deepEqual(streak, [["a", "2026-10-09"], ["b", "2026-10-10"]]);
    assert.equal(graded.length, 1);
    assert.equal(failed.response.boss?.result?.summary, "9 of 12 tests passed.");

    // A failed grade resets the Submits; the next (passing) round counts again for both.
    pass = true;
    await boss.submit("a", await head(), true, "2026-10-11");
    const won = await boss.submit("b", await head(), true, "2026-10-11");
    assert.equal(won.response.boss?.status, "won");
    assert.deepEqual(streak.slice(2), [["a", "2026-10-11"], ["b", "2026-10-11"]]);
  }, {
    pack: (slug) => (slug === VAULT ? RULED_PACK : null),
    preflight: async (source) => { checked.push(source); return source.includes("BLOCKME") ? BLOCK : null; },
    grade: async (source) => { graded.push(source); return { passed: pass, passedCount: pass ? 12 : 9, total: 12 }; },
    payout: async (f) => f.fighters.map((x) => ({ name: x.name, text: "+210 XP" })),
    activity: async (userId, localDate) => { streak.push([userId, localDate]); }
  });
});

test("a source rule check that can't run records nothing (fail closed), with or without a configured check", async () => {
  for (const preflight of [async () => { throw new Error("runner down"); }, undefined]) {
    const streak: string[] = [];
    await world(async ({ boss, act }) => {
      const { head } = await fight(boss, act);
      const out = await boss.submit("a", await head(), true, "2026-10-09");
      assert.equal(out.result, "check_failed");
      assert.equal(out.response.boss?.fighters[0].submitted, false);
      assert.deepEqual(streak, []);
    }, { pack: (slug) => (slug === VAULT ? RULED_PACK : null), ...(preflight ? { preflight } : {}), activity: async (userId) => { streak.push(userId); } });
  }
});

test("a boss without a declared rule is still checked by the runner when a check is configured (the runner's pack decides)", async () => {
  const streak: string[] = [];
  await world(async ({ boss, act }) => {
    const { head } = await fight(boss, act);
    assert.equal((await boss.submit("a", await head(), true)).result, "blocked");
    assert.deepEqual(streak, []);
  }, { preflight: async () => BLOCK, activity: async (userId) => { streak.push(userId); } });
});

test("if grading itself reports a block (a runner updated mid-fight), the fight goes on: no payout, no run, Submits reset", async () => {
  const paid: string[] = [];
  const block = BLOCK;
  await world(async ({ boss, act }) => {
    const { head } = await fight(boss, act);
    await boss.submit("a", await head(), true);
    const after = await boss.submit("b", await head(), true);
    assert.equal(after.response.boss?.status, "fighting");
    assert.equal(after.response.boss?.result?.passed, false);
    assert.equal(after.response.boss?.result?.summary, `${block.message} (line 2, column 9)`);
    assert.ok(after.response.boss?.fighters.every((f) => !f.submitted), "everyone's Submit resets");
    assert.deepEqual(await boss.run("b").then((r) => r.run), null, "no graded run to replay");
    assert.deepEqual(paid, []);
  }, {
    preflight: async () => null,
    grade: async () => ({ passed: false, passedCount: 0, total: 0, blocked: block }),
    payout: async (fight) => { paid.push(fight.leader); return []; }
  });
});
