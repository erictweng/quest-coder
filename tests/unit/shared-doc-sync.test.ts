import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as Y from "yjs";
import { LocalFriendStore } from "../../lib/friends-store.ts";
import { LocalAssistStore } from "../../lib/party-assist-store.ts";
import { COMPACT_AFTER } from "../../lib/party-boss.ts";
import { BossService } from "../../lib/party-boss-service.ts";
import { LocalBossStore, type BossStore } from "../../lib/party-boss-store.ts";
import { LocalPartyStore } from "../../lib/party-store.ts";
import { applyIncoming, codeOf, DOC_TEXT, fromB64, hasGap, nextSince, seedUpdate, toB64 } from "../../lib/shared-doc.ts";

/**
 * The shared editor's sync path under the two races that only show up in production (Supabase, several app
 * instances): a seq gap in what a reader fetched, and an append that lands while another request compacts.
 */

/** An author whose every edit becomes one log row, like the browser → server relay. */
function author(seed = "def solve():\n") {
  const doc = new Y.Doc();
  const log: Array<{ seq: number; data: string }> = [];
  doc.on("update", (u: Uint8Array) => log.push({ seq: log.length + 1, data: toB64(u) }));
  doc.getText(DOC_TEXT).insert(0, seed);
  return { doc, log, type: (s: string) => doc.getText(DOC_TEXT).insert(doc.getText(DOC_TEXT).length, s), text: () => doc.getText(DOC_TEXT).toString() };
}

/** A reader that follows the log the way useSharedRoom does: apply the batch, then decide what to ask for next. */
function reader() {
  const doc = new Y.Doc();
  let since = 0;
  let resyncing = false;
  const forced: number[] = [];
  return {
    doc,
    since: () => since,
    text: () => doc.getText(DOC_TEXT).toString(),
    forced,
    receive(batch: Array<{ seq: number; data: string }>) {
      for (const u of batch) Y.applyUpdate(doc, fromB64(u.data), "remote");
      const next = nextSince({ since, received: batch, gap: hasGap(doc), resyncing });
      since = next.since; resyncing = next.resync;
      if (next.resync) forced.push(batch.length);
      return next;
    }
  };
}

test("a reader that fetched seqs 1,2,4,5 holds pending structs, asks for the whole log once, then converges", () => {
  const ada = author();
  ada.type("    a = 1\n"); ada.type("    b = 2\n"); ada.type("    c = 3\n"); ada.type("    return a\n");
  assert.equal(ada.log.length, 5);
  const bo = reader();
  // Seq 3 was committed by another instance after Bo's read passed it.
  const batch = ada.log.filter((r) => r.seq !== 3);
  const first = bo.receive(batch);
  assert.ok(hasGap(bo.doc), "Yjs keeps the later updates aside");
  assert.notEqual(bo.text(), ada.text(), "nothing after the gap renders");
  assert.deepEqual(first, { since: 0, resync: true }, "the old rule (since = max seq = 5) would never fetch seq 3");
  // The forced full fetch: everything the server has, at most COMPACT_AFTER rows.
  const second = bo.receive(ada.log.filter((r) => r.seq > bo.since()));
  assert.equal(hasGap(bo.doc), false);
  assert.equal(bo.text(), ada.text());
  assert.deepEqual(second, { since: 5, resync: false });
  assert.deepEqual(bo.forced, [4], "one forced fetch for the batch with the gap");
});

test("a gap that persists costs at most one forced fetch per batch, never a loop", () => {
  const ada = author();
  ada.type("x\n"); ada.type("y\n"); ada.type("z\n");
  const bo = reader();
  assert.deepEqual(bo.receive(ada.log.filter((r) => r.seq !== 2)), { since: 0, resync: true });
  // The full fetch still lacks seq 2 (not committed yet): advance normally and wait for the next batch.
  assert.deepEqual(bo.receive(ada.log.filter((r) => r.seq !== 2)), { since: 4, resync: false });
  assert.ok(hasGap(bo.doc));
  // The next batch (even an empty heartbeat) gets one more try; this time seq 2 is there.
  assert.deepEqual(bo.receive([]), { since: 0, resync: true });
  assert.deepEqual(bo.receive(ada.log), { since: 4, resync: false });
  assert.equal(bo.text(), ada.text());
  assert.equal(bo.forced.length, 2);
});

test("without a gap the reader just advances", () => {
  const ada = author();
  ada.type("x\n");
  const bo = reader();
  assert.deepEqual(bo.receive(ada.log), { since: 2, resync: false });
  assert.deepEqual(bo.receive([]), { since: 2, resync: false });
  assert.equal(bo.text(), ada.text());
});

/** Bo's edit on top of the seed, as the one update the server would receive. */
function editBy(rows: Array<{ data: string }>, text: string) {
  const doc = new Y.Doc();
  for (const r of rows) Y.applyUpdate(doc, fromB64(r.data));
  let update = "";
  doc.on("update", (u: Uint8Array) => { update = toB64(u); });
  doc.getText(DOC_TEXT).insert(doc.getText(DOC_TEXT).length, text);
  return update;
}

test("boss store: a row appended between `all` and `compact` survives compaction", async () => {
  const dir = mkdtempSync(join(tmpdir(), "qc-sync-"));
  try {
    const store = new LocalBossStore(join(dir, "db.sqlite"));
    const now = new Date("2026-10-10T12:00:00Z");
    await store.start("p1", "boss", "region", seedUpdate("# seed\n"), ["a", "b"], now);
    // Ada's request: read the log, merge her edit...
    const rows = await store.all("p1");
    const adaEdit = editBy(rows, "# ada\n");
    const applied = applyIncoming(rows, [adaEdit], 20_000);
    assert.ok(applied.ok);
    // ...while Bo's request lands in between...
    const boSeqs = await store.append("p1", "b", [editBy(rows, "# bo\n")], now);
    // ...then Ada appends and compacts what she read and wrote.
    const adaSeqs = await store.append("p1", "a", [adaEdit], now);
    await store.compact("p1", [...rows.map((r) => r.seq), ...adaSeqs], applied.merged);
    const after = await store.all("p1");
    assert.deepEqual(after.map((r) => r.seq), [...boSeqs, ...adaSeqs], "Bo's row is still there; the snapshot sits at Ada's head");
    assert.match(codeOf(after), /# ada/);
    assert.match(codeOf(after), /# bo/, "the server doc keeps Bo's text");
    assert.match(codeOf(await store.since("p1", Math.max(...rows.map((r) => r.seq)))), /# bo/, "a late reader gets it too");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("assist store: a row appended between `all` and `compact` survives compaction", async () => {
  const dir = mkdtempSync(join(tmpdir(), "qc-sync-"));
  try {
    const store = new LocalAssistStore(join(dir, "db.sqlite"));
    const key = { partyId: "p1", quest: "q1" };
    const now = new Date("2026-10-10T12:00:00Z");
    assert.ok(await store.open(key, { owner: "a", region: "r", claimedAt: now.toISOString(), lineup: "1,2" }, seedUpdate("# seed\n"), now));
    const rows = await store.all(key);
    const adaEdit = editBy(rows, "# ada\n");
    const applied = applyIncoming(rows, [adaEdit], 20_000);
    assert.ok(applied.ok);
    const boSeqs = await store.append(key, "b", [editBy(rows, "# bo\n")]);
    const adaSeqs = await store.append(key, "a", [adaEdit]);
    await store.compact(key, [...rows.map((r) => r.seq), ...adaSeqs], applied.merged);
    const after = await store.all(key);
    assert.deepEqual(after.map((r) => r.seq), [...boSeqs, ...adaSeqs]);
    assert.match(codeOf(after), /# ada/);
    assert.match(codeOf(after), /# bo/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const VAULT = "spun-vault-binary-search";
const QUESTS = ["vault-keepers-ledger", "vault-find-the-seam", "vault-smooth-stretch"];
const PACK = { slug: VAULT, quests: QUESTS.map((id) => ({ id })), boss: { id: "boss-mimic-king", starterCode: "class Solution:\n    pass\n" } };

test("boss service: an edit that lands during another sync's compaction is kept, and the answer carries the new head", async () => {
  const dir = mkdtempSync(join(tmpdir(), "qc-sync-"));
  try {
    const path = join(dir, "db.sqlite");
    const now = () => new Date("2026-10-10T12:00:00Z");
    const friends = new LocalFriendStore(path, now);
    const party = new LocalPartyStore(path, now);
    const local = new LocalBossStore(path);
    // Bo's append slips in right after Ada's `all` on the sync that compacts (a real race on two Vercel instances).
    let slipIn: (() => Promise<void>) | null = null;
    const store: BossStore = new Proxy(local, {
      get(target, prop, receiver) {
        if (prop !== "all") return Reflect.get(target, prop, receiver);
        return async (partyId: string) => { const rows = await target.all(partyId); if (slipIn) { const f = slipIn; slipIn = null; await f(); } return rows; };
      }
    });
    const boss = new BossService({ store, now, pack: (slug) => (slug === VAULT ? PACK : null) });
    const names: Record<string, string> = { a: "Ada", b: "Bo" };
    await friends.request("a", "Ada", (await friends.state("b", "Bo")).code);
    await friends.respond("b", "Bo", (await friends.state("b", "Bo")).incoming[0].id, true);
    const act = (u: string, a: Record<string, unknown>) => party.act(u, names[u], a as never, [VAULT, ...QUESTS.map((q) => `${VAULT}/${q}`)]);
    await act("a", { action: "invite", friend: (await friends.state("a", "Ada")).friends[0].id });
    await act("b", { action: "join", id: (await party.state("b", "Bo")).state.incoming[0].id });
    await act("a", { action: "region", region: VAULT });
    await act("b", { action: "ready", ready: true });
    await act("a", { action: "start" });
    const db = (local as unknown as { db: { prepare: (s: string) => { run: () => void } } }).db;
    for (const [u, q] of [["a", QUESTS[0]], ["b", QUESTS[1]], ["a", QUESTS[2]]] as const) { await act(u, { action: "claim", quest: q }); db.prepare("UPDATE party_claims SET cleared = 1").run(); }
    const start = await boss.start("a");
    assert.equal(start.result, "ok");
    const partyId = (await local.context("a"))!.partyId;

    // Ada types until the log is about to compact.
    const ada = new Y.Doc();
    for (const u of start.response.updates) Y.applyUpdate(ada, fromB64(u.data));
    let update = "";
    ada.on("update", (u: Uint8Array, origin: unknown) => { if (origin !== "remote") update = toB64(u); });
    let since = Math.max(...start.response.updates.map((u) => u.seq));
    for (let i = 0; i < COMPACT_AFTER - 1; i += 1) {
      ada.getText(DOC_TEXT).insert(0, `# ada ${i}\n`);
      const out = await boss.sync("a", { since, updates: [update] });
      assert.equal(out.result, "ok");
      since = Math.max(since, ...out.response.updates.map((u) => u.seq));
    }
    assert.equal((await local.all(partyId)).length, COMPACT_AFTER);

    // The compacting sync: Bo's edit lands between Ada's read and her compaction.
    slipIn = async () => { const rows = await local.all(partyId); await local.append(partyId, "b", [editBy(rows, "# bo was here\n")], now()); };
    ada.getText(DOC_TEXT).insert(0, "# ada last\n");
    const out = await boss.sync("a", { since, updates: [update] });
    assert.equal(out.result, "ok");
    assert.equal(slipIn, null, "the race happened");
    const log = await local.all(partyId);
    assert.ok(log.length <= 3, `compacted (${log.length} rows)`);
    assert.equal(out.response.boss?.head, Math.max(...log.map((r) => r.seq)), "the answer's head is the post-append head (Submit uses it)");
    const code = codeOf(log);
    assert.match(code, /# bo was here/, "the server doc (what Submit grades) keeps Bo's edit");
    assert.match(code, /# ada last/);
    assert.match(code, /# ada 0\n/);
    // What Ada's browser got back converges on the same text.
    for (const u of out.response.updates) Y.applyUpdate(ada, fromB64(u.data));
    assert.equal(ada.getText(DOC_TEXT).toString(), code);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
