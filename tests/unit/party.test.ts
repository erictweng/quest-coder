import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LocalFriendStore } from "../../lib/friends-store.ts";
import { everyoneReady, normalizePartyState, type PartyAction } from "../../lib/party.ts";
import { LocalPartyStore } from "../../lib/party-store.ts";
import { pingTopics } from "../../lib/realtime.ts";

const REGIONS = ["forest-of-patience-climbing-stairs", "spun-vault-binary-search"];

function world(run: (w: { party: LocalPartyStore; friends: LocalFriendStore; clock: { t: number }; link: (a: string, b: string) => Promise<string>; act: (u: string, a: PartyAction) => ReturnType<LocalPartyStore["act"]>; see: (u: string) => ReturnType<LocalPartyStore["state"]> }) => Promise<void>) {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), "qc-party-"));
    const clock = { t: Date.parse("2026-10-08T12:00:00Z") };
    const now = () => new Date(clock.t);
    const path = join(dir, "db.sqlite");
    const friends = new LocalFriendStore(path, now);
    const party = new LocalPartyStore(path, now);
    const names: Record<string, string> = { a: "Ada", b: "Bo", c: "Cy", d: "Dee" };
    const link = async (x: string, y: string) => {
      const target = await friends.state(y, names[y]);
      await friends.request(x, names[x], target.code);
      const incoming = (await friends.state(y, names[y])).incoming.find((r) => r.name === names[x])!;
      await friends.respond(y, names[y], incoming.id, true);
      return (await friends.state(x, names[x])).friends.find((f) => f.name === names[y])!.id;
    };
    try {
      await run({ party, friends, clock, link, act: (u, a) => party.act(u, names[u], a, REGIONS), see: (u) => party.state(u, names[u]) });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
}

test("invite, join, ready, region, lead hand-over, kick", world(async ({ act, see, link }) => {
  const ab = await link("a", "b"), ac = await link("a", "c"), ad = await link("a", "d");
  assert.equal((await see("a")).state.party, null);
  assert.equal((await act("b", { action: "invite", friend: ac })).result, "not_friend", "b and c aren't friends");

  const invited = await act("a", { action: "invite", friend: ab });
  assert.equal(invited.result, "invited");
  const party = invited.state.party!;
  assert.ok(party.members[0].leader && party.members[0].you);
  assert.ok(invited.topics.includes(`party:${party.id}`));
  assert.ok(invited.topics.some((t) => t.startsWith("inbox:")), "the invitee is pinged");
  assert.equal((await act("a", { action: "invite", friend: ab })).result, "already_invited");
  assert.equal((await act("a", { action: "invite", friend: ac })).result, "invited");
  assert.equal((await act("a", { action: "invite", friend: ad })).result, "full", "leader + 2 invites fill 3 seats");

  const bo = await see("b");
  assert.equal(bo.state.incoming[0].from, "Ada");
  assert.equal(bo.state.incoming[0].seats, 2);
  assert.equal((await act("c", { action: "join", id: bo.state.incoming[0].id })).result, "not_found", "only the invitee joins");
  const joined = await act("b", { action: "join", id: bo.state.incoming[0].id });
  assert.equal(joined.result, "joined");
  assert.equal(joined.state.party!.members.length, 2);
  assert.equal(joined.state.party!.notice, "Bo joined the party.");

  assert.ok(everyoneReady((await act("b", { action: "ready", ready: true })).state.party));
  assert.equal((await act("b", { action: "region", region: REGIONS[1] })).result, "not_leader");
  assert.equal((await act("a", { action: "region", region: "nowhere" })).result, "unknown_region");
  const region = await act("a", { action: "region", region: REGIONS[1] });
  assert.equal(region.state.party!.region, REGIONS[1]);
  assert.ok(everyoneReady(region.state.party), "picking the region keeps READY (only START needs it)");
  assert.equal(region.state.party!.notice, "Ada changed the party region.");
  assert.ok(everyoneReady((await act("a", { action: "region", region: REGIONS[0] })).state.party), "changing it again keeps READY too");

  assert.equal((await act("a", { action: "leave" })).state.party, null);
  const lead = (await see("b")).state.party!;
  assert.ok(lead.members[0].leader && lead.members[0].name === "Bo", "the longest-standing member leads");

  const cy = await see("c");
  const cJoin = await act("c", { action: "join", id: cy.state.incoming[0].id });
  assert.equal(cJoin.result, "joined");
  const member = cJoin.state.party!.members.find((m) => m.name === "Cy")!.id;
  assert.equal((await act("c", { action: "kick", member })).result, "not_leader");
  const kicked = await act("b", { action: "kick", member });
  assert.equal(kicked.state.party!.members.length, 1);
  assert.equal(kicked.state.party!.notice, "Cy was removed from the party.");
  assert.equal((await see("c")).state.party, null);
}));

test("offline lobby members drop after 2 minutes; invites expire after 10; online dots", world(async ({ act, see, link, friends, clock }) => {
  const ab = await link("a", "b"), ac = await link("a", "c");
  await act("a", { action: "invite", friend: ab });
  await act("b", { action: "join", id: (await see("b")).state.incoming[0].id });
  await act("a", { action: "invite", friend: ac });

  clock.t += 60_000;
  await see("b");
  let dots = await friends.state("a", "Ada");
  assert.deepEqual(dots.friends.map((f) => [f.name, f.online]), [["Bo", true], ["Cy", false]], "Bo checked in a minute ago; Cy never did");

  clock.t += 90_000; // Ada last seen 2.5 minutes ago.
  const bo = (await see("b")).state.party!;
  assert.deepEqual(bo.members.map((m) => [m.name, m.leader]), [["Bo", true]]);
  assert.match(bo.notice ?? "", /Ada was offline for 2 minutes/);

  clock.t += 10 * 60_000;
  assert.equal((await see("c")).state.incoming.length, 0, "invite expired");
  dots = await friends.state("a", "Ada");
  assert.equal(dots.friends.find((f) => f.name === "Bo")!.online, false);
}));

test("joining another party leaves the old one; the last one out ends it", world(async ({ act, see, link }) => {
  const ab = await link("a", "b");
  const cb = await link("c", "b");
  await act("a", { action: "invite", friend: ab });
  await act("b", { action: "join", id: (await see("b")).state.incoming[0].id });
  await act("c", { action: "invite", friend: cb });
  const moved = await act("b", { action: "join", id: (await see("b")).state.incoming[0].id });
  assert.equal(moved.result, "joined");
  assert.deepEqual(moved.state.party!.members.map((m) => m.name), ["Cy", "Bo"]);
  assert.match((await see("a")).state.party!.notice ?? "", /Bo joined another party/);
  await act("a", { action: "leave" });
  assert.equal((await see("a")).state.party, null);
  assert.equal((await act("a", { action: "leave" })).result, "not_in_party");
}));

test("party state parsing keeps only known fields", () => {
  const s = normalizePartyState({ inbox: "k", party: { id: "p", region: null, members: [{ id: 1, name: "A", xp: "30", leader: true, ready: "yes", online: true, you: true, userId: "secret" }], invites: [] }, incoming: [{ id: 2, from: "B", seats: 9 }] });
  assert.deepEqual(s.party!.members[0], { id: "1", name: "A", xp: 30, leader: true, ready: false, online: true, you: true });
  assert.equal(s.incoming[0].seats, 3);
});

test("Realtime pings: empty broadcasts to valid topics only, skipped without Supabase", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fake = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response("{}", { status: 202 }); }) as unknown as typeof fetch;
  const env = { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co/", SUPABASE_SERVICE_ROLE_KEY: "service" };
  assert.equal(await pingTopics(["party:0d4c4a0e-1111-4222-8333-944445555666", "inbox:abcDEF123_-xyz", "inbox:abcDEF123_-xyz", "evil:topic", "party:x"], fake, env), true);
  assert.equal(calls[0].url, "https://x.supabase.co/realtime/v1/api/broadcast");
  const body = JSON.parse(String(calls[0].init.body));
  assert.deepEqual(body.messages.map((m: { topic: string }) => m.topic), ["party:0d4c4a0e-1111-4222-8333-944445555666", "inbox:abcDEF123_-xyz"]);
  assert.deepEqual(body.messages[0].payload, {});
  assert.equal(await pingTopics(["party:0d4c4a0e-1111-4222-8333-944445555666"], fake, {}), false);
  assert.equal(calls.length, 1);
});

test("C3 questline: START needs READY, claims, one at a time, clears once, leaving releases", world(async ({ party, act, see, link }) => {
  const VAULT = "spun-vault-binary-search";
  const QUESTS = ["vault-keepers-ledger", "vault-find-the-seam", "vault-smooth-stretch"].map((q) => `${VAULT}/${q}`);
  const claim = (u: string, quest: string, names: Record<string, string> = { a: "Ada", b: "Bo", c: "Cy" }) => party.act(u, names[u], { action: "claim", quest }, QUESTS);
  const ab = await link("a", "b"), ac = await link("a", "c");
  await act("a", { action: "invite", friend: ab });
  await act("b", { action: "join", id: (await see("b")).state.incoming[0].id });
  assert.equal((await act("a", { action: "start" })).result, "no_region");
  await act("a", { action: "region", region: VAULT });
  assert.equal((await act("a", { action: "start" })).result, "not_ready");
  await act("b", { action: "ready", ready: true });
  assert.equal((await act("b", { action: "start" })).result, "not_leader");
  const started = await act("a", { action: "start" });
  assert.equal(started.result, "ok");
  assert.deepEqual(started.state.party!.run, { region: VAULT, claims: [] });
  assert.equal(started.state.party!.members[1].ready, false, "START resets READY");
  assert.equal((await act("a", { action: "region", region: REGIONS[0] })).result, "run_active");

  assert.equal((await claim("b", "boss-mimic-king")).result, "unknown_quest", "bosses aren't claimable");
  assert.equal((await claim("b", "vault-find-the-seam")).result, "ok");
  assert.equal((await claim("a", "vault-find-the-seam")).result, "taken");
  assert.equal((await claim("b", "vault-smooth-stretch")).result, "ok", "claiming another releases the first");
  const claims = (await see("a")).state.party!.run!.claims;
  assert.deepEqual(claims.map((c) => [c.quest, c.name, c.you]), [["vault-smooth-stretch", "Bo", false]]);

  assert.equal(await party.claimFor("b", "vault-find-the-seam"), null);
  const info = await party.claimFor("b", "vault-smooth-stretch");
  assert.equal(info?.region, VAULT);
  const first = await party.recordClear("b", "vault-smooth-stretch");
  assert.equal(first?.firstReward, true);
  assert.notEqual(first?.leader, "b", "the leader's world");
  assert.equal((await party.recordClear("b", "vault-smooth-stretch"))?.firstReward, false, "rewards once");
  assert.equal(await party.rewarded("b", "vault-smooth-stretch"), true);
  assert.equal(await party.rewarded("a", "vault-smooth-stretch"), false);
  assert.equal((await see("a")).state.party!.notice, "Bo cleared their quest.");
  assert.equal((await party.act("b", "Bo", { action: "unclaim", quest: "vault-smooth-stretch" }, [])).result, "not_found", "cleared claims stay");

  // Cy joins mid-run, claims, leaves: the claim goes back; Bo's cleared one stays.
  await act("a", { action: "invite", friend: ac });
  await act("c", { action: "join", id: (await see("c")).state.incoming[0].id });
  await claim("c", "vault-keepers-ledger");
  await act("c", { action: "leave" });
  assert.deepEqual((await see("a")).state.party!.run!.claims.map((c) => c.quest), ["vault-smooth-stretch"]);
  assert.equal(await party.claimFor("c", "vault-keepers-ledger"), null);

  assert.equal((await act("b", { action: "end_run" })).result, "not_leader");
  assert.equal((await act("a", { action: "end_run" })).state.party!.run, null);
}));
