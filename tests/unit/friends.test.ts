import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { FRIEND_ATTEMPTS_PER_HOUR, FRIEND_CODE_ALPHABET, friendCodeFromBytes, friendLink, normalizeFriendCode, normalizeFriendsState } from "../../lib/friends.ts";
import { LocalFriendStore } from "../../lib/friends-store.ts";

test("friend codes: 8 readable symbols, no I/O/0/1, typed loosely", () => {
  assert.equal(FRIEND_CODE_ALPHABET.length, 32);
  assert.doesNotMatch(FRIEND_CODE_ALPHABET, /[IO01]/);
  assert.equal(friendCodeFromBytes([0, 1, 2, 3, 31, 32, 255, 64]), "ABCD-9A9A", "byte % 32 picks the symbol");
  assert.equal(normalizeFriendCode(" race 7k4q "), "RACE-7K4Q");
  assert.equal(normalizeFriendCode("RACE-7K4Q"), "RACE-7K4Q");
  assert.equal(normalizeFriendCode("RICE-7K4Q"), null, "I is never in a code");
  assert.equal(normalizeFriendCode("RACE-7K4O"), null, "nor O");
  assert.equal(normalizeFriendCode("RACE-7K4"), null);
  assert.equal(normalizeFriendCode(42), null);
  assert.equal(friendLink("https://quest-coder.vercel.app/", "RACE-7K4Q"), "https://quest-coder.vercel.app/?friend=RACE-7K4Q");
});

test("friends state parsing drops junk and keeps ids as strings", () => {
  const s = normalizeFriendsState({ code: "ABCD-EFGH", friends: [{ id: 3, name: "Bo", xp: "40", since: "t" }, { name: "no id" }, null], incoming: "x" });
  assert.deepEqual(s, { code: "ABCD-EFGH", friends: [{ id: "3", name: "Bo", xp: 40, since: "t", online: false }], incoming: [], outgoing: [] });
});

function withStore(run: (store: LocalFriendStore, clock: { t: number }) => Promise<void>) {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), "qc-friends-"));
    const clock = { t: Date.parse("2026-10-07T12:00:00Z") };
    try { await run(new LocalFriendStore(join(dir, "db.sqlite"), () => new Date(clock.t)), clock); }
    finally { rmSync(dir, { recursive: true, force: true }); }
  };
}

test("request, accept, remove", withStore(async (store) => {
  const a = await store.state("a", "Ada");
  const b = await store.state("b", "Bo");
  assert.match(a.code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal((await store.request("a", "Ada", a.code)).result, "self");
  assert.equal((await store.request("a", "Ada", "ZZZZ-ZZZZ")).result, "not_found");
  const sent = await store.request("a", "Ada", b.code.toLowerCase().replace("-", " "));
  assert.equal(sent.result, "sent");
  assert.deepEqual(sent.state.outgoing.map((r) => r.name), ["Bo"]);
  assert.equal((await store.request("a", "Ada", b.code)).result, "already_sent");

  const incoming = (await store.state("b", "Bo")).incoming;
  assert.deepEqual(incoming.map((r) => r.name), ["Ada"]);
  assert.equal((await store.respond("a", "Ada", incoming[0].id, true)).result, "not_found", "only the addressee answers");
  const accepted = await store.respond("b", "Bo", incoming[0].id, true);
  assert.equal(accepted.result, "accepted");
  assert.deepEqual((await store.state("a", "Ada")).friends.map((f) => f.name), ["Bo"]);
  assert.equal((await store.request("b", "Bo", a.code)).result, "already_friends");

  const after = await store.remove("b", "Bo", accepted.state.friends[0].id);
  assert.equal(after.friends.length, 0);
  assert.equal((await store.state("a", "Ada")).friends.length, 0, "removing ends it for both");
}));

test("declines are silent, and a mutual request is a yes", withStore(async (store) => {
  const a = await store.state("a", "Ada");
  const c = await store.state("c", "Cy");
  await store.request("c", "Cy", a.code);
  const link = (await store.state("a", "Ada")).incoming[0].id;
  assert.equal((await store.respond("a", "Ada", link, false)).result, "declined");
  assert.equal((await store.state("c", "Cy")).outgoing.length, 1, "still looks sent to Cy");
  assert.equal((await store.request("c", "Cy", a.code)).result, "already_sent");
  assert.equal((await store.remove("c", "Cy", link)).outgoing.length, 1, "can't cancel and resend a declined request");
  assert.equal((await store.request("a", "Ada", c.code)).result, "sent", "Ada changes her mind");
  assert.equal((await store.request("c", "Cy", a.code)).result, "accepted");
}));

test("ten attempts an hour, wrong codes included; a new code retires the old one", withStore(async (store, clock) => {
  const a = await store.state("a", "Ada");
  await store.state("b", "Bo");
  for (let i = 0; i < FRIEND_ATTEMPTS_PER_HOUR; i += 1) assert.equal((await store.request("b", "Bo", "ZZZZ-ZZZZ")).result, "not_found");
  assert.equal((await store.request("b", "Bo", a.code)).result, "rate_limited");
  clock.t += 61 * 60 * 1000;
  const fresh = await store.regenerateCode("a", "Ada");
  assert.notEqual(fresh.code, a.code);
  assert.equal((await store.request("b", "Bo", a.code)).result, "not_found");
  assert.equal((await store.request("b", "Bo", fresh.code)).result, "sent");
}));

test("names follow the session", withStore(async (store) => {
  const a = await store.state("a", "Ada");
  await store.state("b", "Bo");
  await store.request("b", "Bo", a.code);
  await store.state("b", "Bo the Bold");
  assert.equal((await store.state("a", "Ada")).incoming[0].name, "Bo the Bold");
}));
