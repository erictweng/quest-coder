import { COMPACT_AFTER, FIGHTER_COLORS, LOST_AFTER_MS, MAX_CODE_CHARS, PING_MS, type BossSyncRequest } from "./party-boss.ts";
import type { BossContext } from "./party-boss-store.ts";
import { ASSIST_MESSAGES, MAX_HELPERS, type AssistPerson, type AssistSummary, type AssistSyncResponse, type AssistView } from "./party-assist.ts";
import type { AssistRoomKey, AssistRoomRow, AssistStore } from "./party-assist-store.ts";
import { partyTopic } from "./party.ts";
import { applyIncoming, seedUpdate } from "./shared-doc.ts";

/** Party Assist rules (see lib/party-assist.ts). Pure logic over an AssistStore + the party lineup. */
export type Lineup = Pick<BossContext, "partyId" | "leader" | "runRegion" | "members" | "claims">;
export type AssistDeps = {
  store: AssistStore;
  /** The caller's party: members, claims (with owners), running region. */
  lineup: (userId: string) => Promise<Lineup | null>;
  /** The owner's saved draft for the quest, if the server has one. */
  draft: (userId: string, quest: string) => Promise<string | null>;
  /** The quest's starter code (null if the quest isn't in that region). */
  starter: (region: string, quest: string) => string | null;
  now?: () => Date;
  maxHelpers?: number;
};
export type AssistOutcome = { result: string; topics: string[]; response: AssistSyncResponse };
type Ctx = Lineup & { rooms: AssistRoomRow[] };

/** "12,15,19": the lineup a room was opened with; any join/leave/kick ends the room. */
export const lineupOf = (lineup: Pick<Lineup, "members">) => lineup.members.map((m) => m.memberId).sort().join(",");
const unfinished = (ctx: Lineup, userId: string) => ctx.claims.some((c) => c.userId === userId && !c.cleared && ctx.members.some((m) => m.userId === userId));

/** Still a live room: same questline, the owner still holds the unfinished claim it was opened on, same lineup. */
function roomValid(ctx: Lineup, room: AssistRoomRow) {
  const claim = ctx.claims.find((c) => c.quest === room.quest);
  return Boolean(ctx.runRegion && ctx.runRegion === room.region && claim && !claim.cleared && claim.userId === room.owner && claim.claimedAt === room.claimedAt
    && ctx.members.some((m) => m.userId === room.owner) && lineupOf(ctx) === room.lineup);
}

export class AssistService {
  private store: AssistStore;
  private deps: AssistDeps;
  private now: () => Date;
  private maxHelpers: number;

  constructor(deps: AssistDeps) {
    this.deps = deps;
    this.store = deps.store;
    this.now = deps.now ?? (() => new Date());
    this.maxHelpers = deps.maxHelpers ?? MAX_HELPERS;
  }

  /** The party and its live rooms. Ended rooms and helpers who now have a quest of their own are tidied away. */
  async context(userId: string, given?: Lineup | null): Promise<{ ctx: Ctx | null; tidied: boolean }> {
    const lineup = given === undefined ? await this.deps.lineup(userId) : given;
    if (!lineup) return { ctx: null, tidied: false };
    let tidied = false;
    const rooms: AssistRoomRow[] = [];
    for (const room of await this.store.rooms(lineup.partyId)) {
      if (!roomValid(lineup, room)) { await this.store.end({ partyId: lineup.partyId, quest: room.quest }); tidied = true; continue; }
      const busy = room.people.filter((p) => p.role === "helper" && unfinished(lineup, p.userId));
      for (const p of busy) { await this.store.dropHelper(lineup.partyId, p.userId); tidied = true; }
      rooms.push({ ...room, people: room.people.filter((p) => !busy.includes(p)) });
    }
    return { ctx: { ...lineup, rooms }, tidied };
  }

  /** For the party state: every live room (owner, helpers) and your part in it. */
  async summary(userId: string, lineup?: Lineup | null): Promise<{ assists: AssistSummary[]; topics: string[] }> {
    const { ctx, tidied } = await this.context(userId, lineup);
    if (!ctx) return { assists: [], topics: [] };
    const member = (id: string) => ctx.members.find((m) => m.userId === id);
    return {
      topics: tidied ? [partyTopic(ctx.partyId)] : [],
      assists: ctx.rooms.map((room) => {
        const helpers = room.people.filter((p) => p.role === "helper");
        return {
          quest: room.quest, owner: member(room.owner)?.memberId ?? "", ownerName: member(room.owner)?.name ?? "Player",
          helpers: helpers.map((p) => ({ id: member(p.userId)?.memberId ?? "", name: member(p.userId)?.name ?? "Player", you: p.userId === userId })),
          you: room.owner === userId ? "owner" : helpers.some((p) => p.userId === userId) ? "helper" : null
        };
      })
    };
  }

  private empty(result: string, topics: string[] = []): AssistOutcome {
    return { result, topics, response: { result, message: ASSIST_MESSAGES[result] ?? null, room: null, updates: [], awareness: [] } };
  }

  /** The room you're in: as the owner (your quest has a room) or as a helper. */
  private roomOf(ctx: Ctx, userId: string) {
    return ctx.rooms.find((r) => r.owner === userId) ?? ctx.rooms.find((r) => r.people.some((p) => p.userId === userId && p.role === "helper")) ?? null;
  }

  private view(ctx: Ctx, room: AssistRoomRow, userId: string, now: Date): AssistView {
    const people: AssistPerson[] = [...room.people].sort((a, b) => (a.role === b.role ? 0 : a.role === "owner" ? -1 : 1)).flatMap((p) => {
      const index = ctx.members.findIndex((m) => m.userId === p.userId);
      if (index < 0) return [];
      const m = ctx.members[index];
      const pingAgo = p.pingAt ? now.getTime() - Date.parse(p.pingAt) : null;
      return [{
        id: m.memberId, name: m.name, color: FIGHTER_COLORS[index % FIGHTER_COLORS.length], you: p.userId === userId, owner: p.role === "owner",
        lastSeenAgo: p.lastSeen ? Math.max(0, now.getTime() - Date.parse(p.lastSeen)) : null,
        ping: p.pingLine && p.pingKind && pingAgo !== null && pingAgo < PING_MS ? { line: p.pingLine, kind: p.pingKind, ago: pingAgo } : null
      }];
    });
    return { quest: room.quest, region: room.region, head: room.head, people };
  }

  /** Answer with the room as `ctx` describes it (a fresh, tidying read unless the caller passes its own with its writes applied). */
  private async respond(userId: string, result: string, since: number | null, topics: string[], given?: Ctx | null): Promise<AssistOutcome> {
    const { ctx, tidied } = given === undefined ? await this.context(userId) : { ctx: given, tidied: false };
    const all = tidied && ctx ? [...new Set([...topics, partyTopic(ctx.partyId)])] : topics;
    const room = ctx ? this.roomOf(ctx, userId) : null;
    if (!ctx || !room) return this.empty(result === "ok" ? "no_room" : result, all);
    const now = this.now();
    const key = { partyId: ctx.partyId, quest: room.quest };
    const updates = since === null ? [] : await this.store.since(key, since);
    const awareness = room.people
      .filter((p) => p.userId !== userId && p.awareness && p.lastSeen && now.getTime() - Date.parse(p.lastSeen) < LOST_AFTER_MS)
      .map((p) => ({ id: ctx.members.find((m) => m.userId === p.userId)?.memberId ?? "", data: p.awareness as string }))
      .filter((a) => a.id);
    return { result, topics: all, response: { result, message: ASSIST_MESSAGES[result] ?? null, room: this.view(ctx, room, userId, now), updates, awareness } };
  }

  /** Join a teammate's unfinished quest (opens the room if it's the first helper). */
  async join(userId: string, quest: string): Promise<AssistOutcome> {
    const { ctx, tidied } = await this.context(userId);
    const topics = tidied && ctx ? [partyTopic(ctx.partyId)] : [];
    if (!ctx) return this.empty("not_in_party");
    if (!ctx.runRegion) return this.empty("no_run", topics);
    if (unfinished(ctx, userId)) return this.empty("busy", topics);
    const claim = ctx.claims.find((c) => c.quest === quest && !c.cleared && ctx.members.some((m) => m.userId === c.userId));
    if (!claim) return this.empty("not_claimed", topics);
    if (claim.userId === userId) return this.empty("own_quest", topics);
    const key: AssistRoomKey = { partyId: ctx.partyId, quest };
    const room = ctx.rooms.find((r) => r.quest === quest);
    if (room?.people.some((p) => p.userId === userId)) return this.respond(userId, "ok", 0, topics);
    if (room && room.people.filter((p) => p.role === "helper").length >= this.maxHelpers) return this.empty("full", topics);
    const now = this.now();
    if (!room) {
      const code = (await this.deps.draft(claim.userId, quest).catch(() => null)) ?? this.deps.starter(ctx.runRegion, quest);
      if (code === null) return this.empty("not_claimed", topics);
      await this.store.open(key, { owner: claim.userId, region: ctx.runRegion, claimedAt: claim.claimedAt, lineup: lineupOf(ctx) }, seedUpdate(code.slice(0, MAX_CODE_CHARS)), now);
    }
    // One room at a time.
    await this.store.dropHelper(ctx.partyId, userId);
    await this.store.join(key, userId, "helper", now);
    // A race may have filled the room meanwhile: the last one in steps back out.
    const after = await this.context(userId);
    const live = after.ctx?.rooms.find((r) => r.quest === quest);
    const helpers = (live?.people ?? []).filter((p) => p.role === "helper").sort((a, b) => a.joinedAt.localeCompare(b.joinedAt) || a.userId.localeCompare(b.userId));
    if (helpers.findIndex((p) => p.userId === userId) >= this.maxHelpers) {
      await this.store.dropHelper(ctx.partyId, userId);
      return this.empty("full", [...topics, partyTopic(ctx.partyId)]);
    }
    return this.respond(userId, "ok", 0, [...new Set([...topics, partyTopic(ctx.partyId)])]);
  }

  /** A helper leaves the room; the owner leaving = Stop sharing (the room ends). */
  async leave(userId: string): Promise<AssistOutcome> {
    const { ctx } = await this.context(userId);
    const room = ctx ? this.roomOf(ctx, userId) : null;
    if (!ctx || !room) return this.empty("no_room");
    if (room.owner === userId) await this.store.end({ partyId: ctx.partyId, quest: room.quest });
    else await this.store.dropHelper(ctx.partyId, userId);
    return this.empty("ok", [partyTopic(ctx.partyId)]);
  }

  /**
   * Edits + awareness + an optional ping in; everything newer than `since` out. Every sync is a heartbeat.
   * The context is read (and tidied) once; the answer is built from that read with this request's writes applied.
   */
  async sync(userId: string, request: BossSyncRequest): Promise<AssistOutcome> {
    const { ctx, tidied } = await this.context(userId);
    const room = ctx ? this.roomOf(ctx, userId) : null;
    if (!ctx || !room) return this.empty("no_room", tidied && ctx ? [partyTopic(ctx.partyId)] : []);
    const key = { partyId: ctx.partyId, quest: room.quest };
    const now = this.now();
    const topics: string[] = tidied ? [partyTopic(ctx.partyId)] : [];
    let result = "ok";
    // The owner's row exists from the start; make sure it does (e.g. after a partial write).
    let me = room.people.find((p) => p.userId === userId);
    if (!me) {
      const role = room.owner === userId ? "owner" as const : "helper" as const;
      await this.store.join(key, userId, role, now);
      me = { userId, role, joinedAt: now.toISOString(), lastSeen: now.toISOString(), awareness: null, pingLine: null, pingKind: null, pingAt: null };
      room.people.push(me);
    }
    if (request.updates?.length) {
      const rows = await this.store.all(key);
      const applied = applyIncoming(rows, request.updates, MAX_CODE_CHARS);
      if (!applied.ok && applied.result === "bad_update") return this.respond(userId, "bad_update", 0, topics, ctx);
      if (!applied.ok) result = applied.result;
      else {
        const seqs = await this.store.append(key, userId, request.updates);
        room.head = Math.max(room.head, ...seqs);
        room.updateCount += seqs.length;
        // Compaction folds exactly the rows this request read and appended; a row another request slipped in
        // between stays in the log (it isn't part of `merged`).
        if (rows.length + seqs.length > COMPACT_AFTER) await this.store.compact(key, [...rows.map((r) => r.seq), ...seqs], applied.merged);
        topics.push(partyTopic(ctx.partyId));
      }
    }
    await this.store.touch(key, userId, request.awareness ?? null, now);
    me.lastSeen = now.toISOString();
    if (request.awareness) { me.awareness = request.awareness; topics.push(partyTopic(ctx.partyId)); }
    if (request.ping) {
      await this.store.ping(key, userId, request.ping.line, request.ping.kind, now);
      me.pingLine = request.ping.line; me.pingKind = request.ping.kind; me.pingAt = now.toISOString();
      topics.push(partyTopic(ctx.partyId));
    }
    // A rejected edit: send the whole document so the browser can get back in line.
    return this.respond(userId, result, result === "ok" ? request.since : 0, [...new Set(topics)], ctx);
  }
}
