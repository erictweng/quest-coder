import * as Y from "yjs";
import {
  BOSS_MESSAGES, COMPACT_AFTER, DOC_TEXT, FIGHTER_COLORS, LOST_AFTER_MS, MAX_CODE_CHARS, PING_MS,
  type BossFighter, type BossSyncRequest, type BossSyncResponse, type BossView, type PartyBossSummary
} from "./party-boss.ts";
import type { BossContext, BossStore } from "./party-boss-store.ts";
import { partyTopic } from "./party.ts";

/** The party boss fight rules (C4). Pure logic over a BossStore; the route adds the session and the HTTP. */
export type BossPack = { slug: string; quests: Array<{ id: string }>; boss: { id: string; starterCode: string } };
export type BossDeps = { store: BossStore; now?: () => Date; pack: (slug: string) => BossPack | null };
export type BossOutcome = { result: string; topics: string[]; response: BossSyncResponse };

const toB64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const fromB64 = (data: string) => new Uint8Array(Buffer.from(data, "base64"));

/** The starting document: the boss's starter code in Y.Text "code". */
export function seedUpdate(code: string): string {
  const doc = new Y.Doc();
  doc.getText(DOC_TEXT).insert(0, code);
  return toB64(Y.encodeStateAsUpdate(doc));
}

/** Rebuild the document from the log (throws on a malformed update). */
export function docFrom(rows: Array<{ data: string }>): Y.Doc {
  const doc = new Y.Doc();
  for (const row of rows) Y.applyUpdate(doc, fromB64(row.data));
  return doc;
}

export function codeOf(rows: Array<{ data: string }>): string {
  return docFrom(rows).getText(DOC_TEXT).toString();
}

/** The fight this context describes, if it belongs to the party's running questline. */
export function activeFight(ctx: BossContext | null) {
  if (!ctx?.boss || !ctx.runRegion || ctx.boss.region !== ctx.runRegion) return null;
  return ctx.boss;
}

export function fighterView(ctx: BossContext, userId: string, now: Date): BossFighter[] {
  return ctx.members.map((m, i) => {
    const f = ctx.fighters.find((x) => x.userId === m.userId);
    const ago = f?.lastSeen ? Math.max(0, now.getTime() - Date.parse(f.lastSeen)) : null;
    const pingAgo = f?.pingAt ? now.getTime() - Date.parse(f.pingAt) : null;
    return {
      id: m.memberId,
      name: m.name,
      color: FIGHTER_COLORS[i % FIGHTER_COLORS.length],
      you: m.userId === userId,
      leader: m.userId === ctx.leader,
      state: f ? f.state : "out",
      lastSeenAgo: ago,
      submitted: Boolean(f && f.state === "joined" && f.submittedHead !== null && f.submittedHead === ctx.head),
      votes: ctx.votes.filter((v) => v.target === m.userId).map((v) => ctx.members.find((x) => x.userId === v.voter)?.memberId ?? "").filter(Boolean),
      ping: f?.pingLine && f.pingKind && pingAgo !== null && pingAgo < PING_MS ? { line: f.pingLine, kind: f.pingKind, ago: pingAgo } : null
    };
  });
}

export function bossView(ctx: BossContext, userId: string, now: Date): BossView | null {
  const fight = activeFight(ctx);
  if (!fight) return null;
  const anySubmitted = ctx.fighters.some((f) => f.state === "joined" && f.submittedHead !== null);
  const staleSubmit = ctx.fighters.some((f) => f.state === "joined" && f.submittedHead !== null && f.submittedHead !== ctx.head);
  return {
    bossId: fight.bossId,
    region: fight.region,
    status: fight.status,
    head: ctx.head,
    // Named only when an edit made someone's Submit out of date.
    changedBy: anySubmitted && staleSubmit && fight.changedBy ? ctx.members.find((m) => m.userId === fight.changedBy)?.name ?? null : null,
    fighters: fighterView(ctx, userId, now),
    result: fight.result
  };
}

export function bossSummary(ctx: BossContext | null, userId: string): PartyBossSummary {
  const fight = activeFight(ctx);
  if (!ctx || !fight) return null;
  const me = ctx.fighters.find((f) => f.userId === userId);
  return { bossId: fight.bossId, region: fight.region, status: fight.status, you: me ? me.state : "out" };
}

export class BossService {
  private store: BossStore;
  private now: () => Date;
  private pack: BossDeps["pack"];

  constructor(deps: BossDeps) {
    this.store = deps.store;
    this.now = deps.now ?? (() => new Date());
    this.pack = deps.pack;
  }

  context(userId: string) { return this.store.context(userId); }

  private empty(result: string): BossOutcome {
    return { result, topics: [], response: { result, message: BOSS_MESSAGES[result] ?? null, boss: null, updates: [], awareness: [] } };
  }

  private async respond(userId: string, result: string, since: number | null, topics: string[]): Promise<BossOutcome> {
    const ctx = await this.store.context(userId);
    const fight = activeFight(ctx);
    if (!ctx || !fight) return { ...this.empty(result === "ok" ? "no_fight" : result), topics };
    const now = this.now();
    const updates = since === null ? [] : await this.store.since(ctx.partyId, since);
    const awareness = ctx.fighters
      .filter((f) => f.userId !== userId && f.state === "joined" && f.awareness && f.lastSeen && now.getTime() - Date.parse(f.lastSeen) < LOST_AFTER_MS)
      .map((f) => ({ id: ctx.members.find((m) => m.userId === f.userId)?.memberId ?? "", data: f.awareness as string }))
      .filter((a) => a.id);
    return { result, topics, response: { result, message: BOSS_MESSAGES[result] ?? null, boss: bossView(ctx, userId, now), updates, awareness } };
  }

  /** The leader opens the fight once the party cleared every quest of the running questline. */
  async start(userId: string): Promise<BossOutcome> {
    const ctx = await this.store.context(userId);
    if (!ctx) return this.empty("not_in_party");
    if (ctx.leader !== userId) return this.empty("not_leader");
    if (!ctx.runRegion) return this.empty("no_run");
    const pack = this.pack(ctx.runRegion);
    if (!pack) return this.empty("no_run");
    const cleared = new Set(ctx.claims.filter((c) => c.cleared).map((c) => c.quest));
    if (!pack.quests.every((q) => cleared.has(q.id))) return this.empty("gate_closed");
    const fight = activeFight(ctx);
    // Already fighting this boss: just (re)join.
    if (fight && fight.status !== "won") return this.join(userId);
    await this.store.start(ctx.partyId, pack.boss.id, pack.slug, seedUpdate(pack.boss.starterCode), userId, this.now());
    return this.respond(userId, "ok", 0, [partyTopic(ctx.partyId)]);
  }

  async join(userId: string): Promise<BossOutcome> {
    const ctx = await this.store.context(userId);
    const fight = activeFight(ctx);
    if (!ctx || !fight) return this.empty("no_fight");
    if (fight.status === "won") return this.respond(userId, "finished", 0, []);
    await this.store.setFighter(ctx.partyId, userId, "joined", this.now());
    return this.respond(userId, "ok", 0, [partyTopic(ctx.partyId)]);
  }

  /** Walk away from the fight (you can rejoin until the boss falls). */
  async leave(userId: string): Promise<BossOutcome> {
    const ctx = await this.store.context(userId);
    const fight = activeFight(ctx);
    if (!ctx || !fight) return this.empty("no_fight");
    if (ctx.fighters.some((f) => f.userId === userId)) await this.store.setFighter(ctx.partyId, userId, "left", this.now());
    return this.respond(userId, "ok", null, [partyTopic(ctx.partyId)]);
  }

  /** Edits + awareness + an optional ping in; everything newer than `since` out. Every sync is a heartbeat. */
  async sync(userId: string, request: BossSyncRequest): Promise<BossOutcome> {
    const ctx = await this.store.context(userId);
    const fight = activeFight(ctx);
    if (!ctx || !fight) return this.empty("no_fight");
    const me = ctx.fighters.find((f) => f.userId === userId);
    const now = this.now();
    const topics: string[] = [];
    let result = "ok";
    if (!me || me.state !== "joined") {
      // Not in the fight: read-only (watch the code, see who's there).
      return this.respond(userId, request.updates?.length || request.ping ? "not_joined" : "ok", request.since, topics);
    }
    if (request.updates?.length) {
      if (fight.status !== "fighting") result = fight.status === "won" ? "finished" : "grading";
      else {
        const rows = await this.store.all(ctx.partyId);
        let doc: Y.Doc;
        try {
          doc = docFrom(rows);
          for (const u of request.updates) Y.applyUpdate(doc, fromB64(u));
        } catch {
          return this.respond(userId, "bad_update", 0, topics);
        }
        if (doc.getText(DOC_TEXT).length > MAX_CODE_CHARS) result = "too_long";
        else {
          const head = await this.store.append(ctx.partyId, userId, request.updates, now);
          if (rows.length + request.updates.length > COMPACT_AFTER) await this.store.compact(ctx.partyId, head, toB64(Y.encodeStateAsUpdate(doc)));
          topics.push(partyTopic(ctx.partyId));
        }
      }
    }
    await this.store.touch(ctx.partyId, userId, request.awareness ?? null, now);
    if (request.awareness) topics.push(partyTopic(ctx.partyId));
    if (request.ping) {
      await this.store.ping(ctx.partyId, userId, request.ping.line, request.ping.kind, now);
      topics.push(partyTopic(ctx.partyId));
    }
    // A rejected edit: send the whole document so the browser can get back in line.
    return this.respond(userId, result, result === "ok" ? request.since : 0, [...new Set(topics)]);
  }
}
