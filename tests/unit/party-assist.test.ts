import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as Y from "yjs";
import { LocalFriendStore } from "../../lib/friends-store.ts";
import { LocalAssistStore } from "../../lib/party-assist-store.ts";
import { AssistService, type AssistDeps } from "../../lib/party-assist-service.ts";
import { LocalBossStore } from "../../lib/party-boss-store.ts";
import { LocalPartyStore } from "../../lib/party-store.ts";
import { codeOf } from "../../lib/shared-doc.ts";

const VAULT = "spun-vault-binary-search";
const QUESTS = ["vault-keepers-ledger", "vault-find-the-seam", "vault-smooth-stretch"];
const STARTER = "class Solution:\n    pass\n";

/** A browser-side doc that follows the room's log. */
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

type World = { assist: AssistService; act: (u: string, a: Record<string, unknown>) => Promise<{ result: string }>; party: LocalPartyStore; clock: { t: number }; drafts: Record<string, string> };

/** Ada (leader), Bo and Cy in a party with the vault questline running; each claimed one quest. */
async function world(run: (w: World) => Promise<void>, extra: Partial<AssistDeps> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "qc-assist-"));
  const path = join(dir, "db.sqlite");
  const clock = { t: Date.parse("2026-10-12T12:00:00Z") };
  const now = () => new Date(clock.t);
  const friends = new LocalFriendStore(path, now);
  const party = new LocalPartyStore(path, now);
  const boss = new LocalBossStore(path);
  const drafts: Record<string, string> = {};
  const assist = new AssistService({
    store: new LocalAssistStore(path), now, lineup: (u) => boss.context(u),
    draft: async (u, q) => drafts[`${u}/${q}`] ?? null,
    starter: (region, quest) => (region === VAULT && QUESTS.includes(quest) ? STARTER : null),
    ...extra
  });
  const names: Record<string, string> = { a: "Ada", b: "Bo", c: "Cy" };
  for (const u of ["b", "c"]) {
    await friends.request("a", "Ada", (await friends.state(u, names[u])).code);
    await friends.respond(u, names[u], (await friends.state(u, names[u])).incoming[0].id, true);
  }
  const act = async (u: string, a: Record<string, unknown>) => party.act(u, names[u], a as never, [VAULT, ...QUESTS.map((q) => `${VAULT}/${q}`)]);
  for (const f of (await friends.state("a", "Ada")).friends) await act("a", { action: "invite", friend: f.id });
  for (const u of ["b", "c"]) await act(u, { action: "join", id: (await party.state(u, names[u])).state.incoming[0].id });
  await act("a", { action: "region", region: VAULT });
  for (const u of ["b", "c"]) await act(u, { action: "ready", ready: true });
  await act("a", { action: "start" });
  for (const [u, q] of [["a", QUESTS[0]], ["b", QUESTS[1]], ["c", QUESTS[2]]] as const) assert.equal((await act(u, { action: "claim", quest: q })).result, "ok");
  try { await run({ assist, act, party, clock, drafts }); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("assist opens only once your own quest is done, on a teammate's unfinished quest", () => world(async ({ assist, party }) => {
  assert.equal((await assist.join("c", QUESTS[0])).result, "busy", "Cy is still on their own quest");
  await party.recordClear("c", QUESTS[2]);
  assert.equal((await assist.join("c", QUESTS[2])).result, "not_claimed", "a cleared quest has nothing to help with");
  assert.equal((await assist.join("c", "vault-nope")).result, "not_claimed");
  const joined = await assist.join("c", QUESTS[0]);
  assert.equal(joined.result, "ok");
  assert.equal(joined.response.room?.quest, QUESTS[0]);
  assert.deepEqual(joined.response.room?.people.map((p) => [p.name, p.owner, p.you]), [["Ada", true, false], ["Cy", false, true]]);
  assert.equal(codeOf(joined.response.updates), STARTER, "no draft on the server: the starter code");
  assert.ok(joined.topics.some((t) => t.startsWith("party:")));
  // The party state shows the room to everyone.
  const seen = await assist.summary("b");
  assert.deepEqual(seen.assists.map((a) => [a.quest, a.ownerName, a.helpers.map((h) => h.name), a.you]), [[QUESTS[0], "Ada", ["Cy"], null]]);
  assert.equal((await assist.summary("a")).assists[0].you, "owner");
  assert.equal((await assist.summary("c")).assists[0].you, "helper");
  // One room at a time: helping Bo moves Cy out of Ada's room (which stays open, owner only).
  assert.equal((await assist.join("c", QUESTS[1])).result, "ok");
  const rooms = (await assist.summary("c")).assists.map((a) => [a.quest, a.helpers.map((h) => h.name)]).sort();
  assert.deepEqual(rooms, [[QUESTS[1], ["Cy"]], [QUESTS[0], []]].sort());
}));

test("the shared doc starts from the owner's saved draft", () => world(async ({ assist, party, drafts }) => {
  drafts[`a/${QUESTS[0]}`] = "# Ada's draft\nclass Solution:\n    pass\n";
  await party.recordClear("c", QUESTS[2]);
  const joined = await assist.join("c", QUESTS[0]);
  assert.equal(codeOf(joined.response.updates), drafts[`a/${QUESTS[0]}`]);
}));

test("owner and helper edit the same code live; pings and cursors travel", () => world(async ({ assist, party }) => {
  await party.recordClear("c", QUESTS[2]);
  const helper = client();
  helper.apply((await assist.join("c", QUESTS[0])).response.updates);
  const owner = client();
  const first = await assist.sync("a", { since: 0 });
  assert.equal(first.result, "ok", "the owner reaches the room by their quest");
  owner.apply(first.response.updates);
  assert.equal(owner.text(), STARTER);
  owner.doc.getText("code").insert(0, "# owner\n");
  const sent = await assist.sync("a", { since: owner.since(), updates: owner.take(), awareness: "AAAA" });
  owner.apply(sent.response.updates);
  helper.apply((await assist.sync("c", { since: helper.since(), ping: { line: 1, kind: "help" } })).response.updates);
  assert.equal(helper.text(), `# owner\n${STARTER}`);
  helper.doc.getText("code").insert(helper.text().length, "# helper\n");
  await assist.sync("c", { since: helper.since(), updates: helper.take() });
  const back = await assist.sync("a", { since: owner.since() });
  owner.apply(back.response.updates);
  assert.equal(owner.text(), helper.text());
  assert.equal(back.response.room?.people.find((p) => p.name === "Cy")?.ping?.kind, "help");
  const fromOwner = await assist.sync("c", { since: helper.since() });
  assert.deepEqual(fromOwner.response.awareness.map((a) => a.data), ["AAAA"], "the owner's cursor reaches the helper");
  // Malformed edits are refused and the whole doc comes back.
  const bad = await assist.sync("c", { since: helper.since(), updates: ["/////////w=="] });
  assert.equal(bad.result, "bad_update");
  assert.equal(codeOf(bad.response.updates), helper.text());
  // Not in any room: nothing to sync.
  assert.equal((await assist.sync("b", { since: 0 })).result, "no_room");
}));

test("at most MAX helpers per quest", () => world(async ({ assist, party }) => {
  await party.recordClear("c", QUESTS[2]);
  await party.recordClear("b", QUESTS[1]);
  assert.equal((await assist.join("c", QUESTS[0])).result, "ok");
  assert.equal((await assist.join("b", QUESTS[0])).result, "full");
  assert.equal((await assist.join("c", QUESTS[0])).result, "ok", "rejoining your own room is fine");
}, { maxHelpers: 1 }));

test("two helpers fit (a full party of three)", () => world(async ({ assist, party }) => {
  await party.recordClear("c", QUESTS[2]);
  await party.recordClear("b", QUESTS[1]);
  assert.equal((await assist.join("c", QUESTS[0])).result, "ok");
  assert.equal((await assist.join("b", QUESTS[0])).result, "ok");
  assert.deepEqual((await assist.summary("a")).assists[0].helpers.map((h) => h.name).sort(), ["Bo", "Cy"]);
}));

test("the room ends when the owner clears the quest", () => world(async ({ assist, party }) => {
  await party.recordClear("c", QUESTS[2]);
  await assist.join("c", QUESTS[0]);
  await party.recordClear("a", QUESTS[0]);
  const after = await assist.summary("c");
  assert.deepEqual(after.assists, []);
  assert.ok(after.topics.length, "tidying a room pings the party");
  assert.equal((await assist.sync("c", { since: 0 })).result, "no_room");
}));

test("helpers leave, the owner stops sharing", () => world(async ({ assist, party }) => {
  await party.recordClear("c", QUESTS[2]);
  await assist.join("c", QUESTS[0]);
  assert.equal((await assist.leave("c")).result, "ok");
  assert.deepEqual((await assist.summary("a")).assists[0].helpers, [], "the room stays with its owner");
  await assist.join("c", QUESTS[0]);
  assert.equal((await assist.leave("a")).result, "ok");
  assert.deepEqual((await assist.summary("c")).assists, [], "stop sharing ends the room");
  assert.equal((await assist.leave("b")).result, "no_room");
}));

test("the room ends when the party changes or the questline ends", async () => {
  await world(async ({ assist, party, act }) => {
    await party.recordClear("c", QUESTS[2]);
    await assist.join("c", QUESTS[0]);
    await act("b", { action: "leave" });
    assert.deepEqual((await assist.summary("a")).assists, [], "a lineup change ends rooms");
  });
  await world(async ({ assist, party, act }) => {
    await party.recordClear("c", QUESTS[2]);
    await assist.join("c", QUESTS[0]);
    await act("a", { action: "end_run" });
    assert.deepEqual((await assist.summary("a")).assists, []);
    assert.equal((await assist.join("c", QUESTS[0])).result, "no_run");
  });
});

test("a helper who claims a quest of their own drops out; the owner releasing ends the room", () => world(async ({ assist, party, act }) => {
  await party.recordClear("c", QUESTS[2]);
  assert.equal((await act("b", { action: "unclaim", quest: QUESTS[1] })).result, "ok");
  await assist.join("c", QUESTS[0]);
  assert.equal((await act("c", { action: "claim", quest: QUESTS[1] })).result, "ok");
  assert.deepEqual((await assist.summary("a")).assists[0].helpers, [], "Cy has a quest again: out of the room");
  assert.equal((await assist.sync("c", { since: 0 })).result, "no_room");
  assert.equal((await assist.join("b", QUESTS[0])).result, "ok", "Bo has no quest in progress: may help");
  assert.equal((await act("a", { action: "unclaim", quest: QUESTS[0] })).result, "ok");
  assert.deepEqual((await assist.summary("b")).assists, [], "the owner releasing the quest ends the room");
}));

test("the leader can assist too, once their own quest is done", () => world(async ({ assist, party }) => {
  await party.recordClear("a", QUESTS[0]);
  const joined = await assist.join("a", QUESTS[1]);
  assert.equal(joined.result, "ok");
  assert.deepEqual(joined.response.room?.people.map((p) => [p.name, p.owner]), [["Bo", true], ["Ada", false]]);
}));
