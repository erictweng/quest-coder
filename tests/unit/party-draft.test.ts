import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LocalFriendStore } from "../../lib/friends-store.ts";
import { LocalBossStore } from "../../lib/party-boss-store.ts";
import {
  COUNTDOWN_MS, newDraft, normalizeDraftView, PICK_MS, REPICK_MS, resolveRound, rockPaperScissors, roundDue, shuffleDeal
} from "../../lib/party-draft.ts";
import { DraftService } from "../../lib/party-draft-service.ts";
import { LocalDraftStore } from "../../lib/party-draft-store.ts";
import { LocalPartyStore } from "../../lib/party-store.ts";

const VAULT = "spun-vault-binary-search";
const QUESTS = ["vault-keepers-ledger", "vault-find-the-seam", "vault-smooth-stretch"];
const T0 = new Date("2026-10-10T12:00:00Z");
/** A scripted random source: returns the given numbers in turn. */
const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };
// rng → throw: [0, 1/3) rock, [1/3, 2/3) paper, [2/3, 1) scissors
const R = 0.1, P = 0.5, S = 0.9;

test("rock-paper-scissors: ties throw again; three-way narrows to one winner", () => {
  const two = rockPaperScissors(["mira", "tobin"], seq(R, R, S, R));
  assert.deepEqual(two.throws.map((t) => t.map((r) => r.t)), [["rock", "rock"], ["scissors", "rock"]]);
  assert.equal(two.winner, "tobin", "rock beats scissors");
  // All three different = tie; then rock, rock, scissors → the two rocks throw again: paper beats rock.
  const three = rockPaperScissors(["a", "b", "c"], seq(R, P, S, R, R, S, P, R));
  assert.equal(three.throws.length, 3);
  assert.deepEqual(three.throws[2].map((r) => r.p), ["a", "b"]);
  assert.equal(three.winner, "a");
});

test("pick: no clash assigns everyone at once", () => {
  const row = newDraft({ partyId: "p", mode: "pick", region: VAULT, quests: QUESTS, players: ["a", "b", "c"] }, T0, Math.random);
  assert.equal(Date.parse(row.opensAt) - T0.getTime(), COUNTDOWN_MS);
  assert.equal(Date.parse(row.closesAt) - Date.parse(row.opensAt), PICK_MS);
  const picks = { a: QUESTS[0], b: QUESTS[1], c: QUESTS[2] };
  assert.equal(roundDue(row, picks, ["a", "b", "c"], T0), true, "everyone chose: close early");
  const done = resolveRound(row, picks, ["a", "b", "c"], T0, Math.random);
  assert.equal(done.stage, "done");
  assert.deepEqual(done.assignments, { [QUESTS[0]]: "a", [QUESTS[1]]: "b", [QUESTS[2]]: "c" });
  assert.equal(done.clashes.length, 0);
});

test("pick: two on one quest clash; the loser gets the one that's left", () => {
  const row = newDraft({ partyId: "p", mode: "pick", region: VAULT, quests: QUESTS, players: ["you", "mira", "tobin"] }, T0, Math.random);
  // Mira scissors, Tobin rock → Tobin wins Q2; Mira gets Q3 (the last one).
  const done = resolveRound(row, { you: QUESTS[0], mira: QUESTS[1], tobin: QUESTS[1] }, ["you", "mira", "tobin"], T0, seq(S, R));
  assert.equal(done.stage, "done");
  assert.equal(done.assignments[QUESTS[1]], "tobin");
  assert.equal(done.assignments[QUESTS[2]], "mira");
  assert.equal(done.clashes[0].winner, "tobin");
  assert.ok(Date.parse(done.dealAt!) > T0.getTime(), "the deal waits for the clash to play");
});

test("pick: two players, a clash leaves the loser two quests to pick again; one quest stays open", () => {
  const row = newDraft({ partyId: "p", mode: "pick", region: VAULT, quests: QUESTS, players: ["a", "b"] }, T0, Math.random);
  const r2 = resolveRound(row, { a: QUESTS[1], b: QUESTS[1] }, ["a", "b"], T0, seq(P, R));
  assert.equal(r2.stage, "pick");
  assert.equal(r2.round, 2);
  assert.deepEqual(r2.roundPlayers, ["b"]);
  assert.equal(Date.parse(r2.closesAt) - Date.parse(r2.opensAt), REPICK_MS);
  const done = resolveRound(r2, { b: QUESTS[2] }, ["a", "b"], new Date(r2.opensAt), Math.random);
  assert.deepEqual(done.assignments, { [QUESTS[1]]: "a", [QUESTS[2]]: "b" });
  assert.equal(done.assignments[QUESTS[0]], undefined, "Q1 stays open for whoever finishes first");
});

test("pick: time's up — no choice means a random quest nobody pointed at", () => {
  const row = newDraft({ partyId: "p", mode: "pick", region: VAULT, quests: QUESTS, players: ["a", "b", "c"] }, T0, Math.random);
  const late = new Date(Date.parse(row.closesAt) + 1);
  assert.equal(roundDue(row, { a: QUESTS[0] }, ["a", "b", "c"], late), true);
  const done = resolveRound(row, { a: QUESTS[0] }, ["a", "b", "c"], late, seq(0, 0));
  assert.equal(done.stage, "done");
  assert.equal(new Set(Object.values(done.assignments)).size, 3);
  assert.equal(done.clashes.length, 0);
});

test("shuffle deals every player a different quest", () => {
  const deal = shuffleDeal(["a", "b", "c"], QUESTS, seq(0.9, 0.1));
  assert.deepEqual(Object.keys(deal).sort(), [...QUESTS].sort());
  assert.equal(new Set(Object.values(deal)).size, 3);
  const row = newDraft({ partyId: "p", mode: "shuffle", region: VAULT, quests: QUESTS, players: ["a", "b"] }, T0, Math.random);
  assert.equal(row.stage, "done");
  assert.equal(Object.keys(row.assignments).length, 2);
});

test("draft views are parsed defensively", () => {
  assert.equal(normalizeDraftView(null), null);
  const v = normalizeDraftView({ mode: "bogus", stage: "pick", players: [{ id: "1", name: "A", color: "red" }], clashes: [{ throws: [[{ p: "1", t: "lizard" }]] }] });
  assert.equal(v?.mode, "pick");
  assert.equal(v?.players[0].color, "#F2C14E");
  assert.equal(v?.clashes[0].throws[0][0].t, "rock");
});

async function world(run: (w: { draft: DraftService; party: LocalPartyStore; act: (u: string, a: Record<string, unknown>) => Promise<{ result: string }>; clock: { t: number } }) => Promise<void>, rng?: () => number) {
  const dir = mkdtempSync(join(tmpdir(), "qc-draft-"));
  const path = join(dir, "db.sqlite");
  const clock = { t: T0.getTime() };
  const now = () => new Date(clock.t);
  const friends = new LocalFriendStore(path, now);
  const party = new LocalPartyStore(path, now);
  const boss = new LocalBossStore(path);
  const draft = new DraftService({ drafts: new LocalDraftStore(path), party, lineup: (u) => boss.context(u), questsOf: (r) => (r === VAULT ? QUESTS : []), now, rng });
  const names: Record<string, string> = { a: "Ada", b: "Bo", c: "Cy" };
  for (const u of ["b", "c"]) {
    const target = await friends.state(u, names[u]);
    await friends.request("a", "Ada", target.code);
    await friends.respond(u, names[u], (await friends.state(u, names[u])).incoming[0].id, true);
  }
  const act = (u: string, a: Record<string, unknown>) => party.act(u, names[u], a as never, [VAULT, ...QUESTS.map((q) => `${VAULT}/${q}`)]);
  for (const [i, u] of ["b", "c"].entries()) {
    await act("a", { action: "invite", friend: (await friends.state("a", "Ada")).friends[i].id });
    await act(u, { action: "join", id: (await party.state(u, names[u])).state.incoming[0].id });
  }
  try { await run({ draft, party, act, clock }); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("service: START checks, picks close the round, the questline starts with everyone's quest claimed", async () => {
  await world(async ({ draft, party, act }) => {
    assert.equal((await draft.start("a", "Ada", "pick")).result, "no_region");
    await act("a", { action: "region", region: VAULT });
    assert.equal((await draft.start("a", "Ada", "pick")).result, "not_ready");
    await act("b", { action: "ready", ready: true });
    await act("c", { action: "ready", ready: true });
    assert.equal((await draft.start("b", "Bo", "pick")).result, "not_leader");
    assert.equal((await draft.start("a", "Ada", "pick")).result, "ok");
    assert.equal((await draft.start("a", "Ada", "pick")).result, "draft_active");
    assert.equal((await draft.pick("a", "not-a-quest")).result, "unknown_quest");
    await draft.pick("a", QUESTS[1]);
    await draft.pick("a", QUESTS[0]); // moved my hand
    await draft.pick("b", QUESTS[1]);
    const view = await draft.view((await (draft as unknown as { d: { lineup: (u: string) => Promise<never> } }).d.lineup("a")), "a");
    assert.equal(view?.players.find((p) => p.you)?.pick, QUESTS[0], "my hand moved to Q1");
    assert.equal(view?.players.find((p) => p.name === "Bo")?.pick, QUESTS[1], "others' hands are visible");
    await draft.pick("c", QUESTS[2]);
    const state = (await party.state("a", "Ada")).state.party!;
    assert.equal(state.run?.region, VAULT, "the questline started");
    assert.deepEqual(state.run?.claims.map((c) => [c.quest, c.name]).sort(), [[QUESTS[0], "Ada"], [QUESTS[1], "Bo"], [QUESTS[2], "Cy"]].sort());
    assert.equal((await draft.pick("a", QUESTS[0])).result, "no_draft");
  });
});

test("service: a clash and the time limit resolve on the next look", async () => {
  // Ada never chooses (random: Q1); Bo scissors vs Cy rock: Cy wins Q2, Bo takes Q3.
  await world(async ({ draft, party, act, clock }) => {
    await act("a", { action: "region", region: VAULT });
    await act("b", { action: "ready", ready: true });
    await act("c", { action: "ready", ready: true });
    await draft.start("a", "Ada", "pick");
    await draft.pick("b", QUESTS[1]);
    await draft.pick("c", QUESTS[1]);
    const lineup = await (draft as unknown as { d: { lineup: (u: string) => Promise<never> } }).d.lineup("a");
    assert.equal(await draft.tick(lineup), false, "Ada still choosing and time isn't up");
    clock.t += COUNTDOWN_MS + PICK_MS + 1;
    assert.equal(await draft.tick(lineup), true);
    assert.equal(await draft.tick(lineup), false, "closed exactly once");
    const claims = (await party.state("a", "Ada")).state.party!.run!.claims;
    const who = Object.fromEntries(claims.map((c) => [c.quest, c.name]));
    assert.deepEqual(who, { [QUESTS[0]]: "Ada", [QUESTS[1]]: "Cy", [QUESTS[2]]: "Bo" });
    const view = await draft.view(lineup, "b");
    assert.equal(view?.stage, "done");
    assert.equal(view?.clashes[0].throws.at(-1)?.map((t) => t.t).join(","), "scissors,rock");
  }, seq(0, S, R));
});

test("service: shuffle starts at once; a lineup change cancels the pick", async () => {
  await world(async ({ draft, party, act }) => {
    await act("a", { action: "region", region: VAULT });
    await act("b", { action: "ready", ready: true });
    await act("c", { action: "ready", ready: true });
    assert.equal((await draft.start("a", "Ada", "shuffle")).result, "ok");
    const run = (await party.state("a", "Ada")).state.party!.run!;
    assert.equal(run.claims.length, 3);
    assert.equal(new Set(run.claims.map((c) => c.name)).size, 3);
  });
  await world(async ({ draft, party, act }) => {
    await act("a", { action: "region", region: VAULT });
    await act("b", { action: "ready", ready: true });
    await act("c", { action: "ready", ready: true });
    await draft.start("a", "Ada", "pick");
    // Bo un-READYs behind the route's back (the route refuses it during a pick; the store doesn't know).
    await act("b", { action: "ready", ready: false });
    for (const [u, q] of [["a", 0], ["b", 1], ["c", 2]] as const) await draft.pick(u, QUESTS[q]);
    assert.equal((await party.state("a", "Ada")).state.party!.run, null);
    const lineup = await (draft as unknown as { d: { lineup: (u: string) => Promise<never> } }).d.lineup("a");
    const view = await draft.view(lineup, "a");
    assert.equal(view?.stage, "cancelled");
    assert.match(view?.note ?? "", /READY/);
  });
});

