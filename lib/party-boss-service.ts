import {
  BOSS_MESSAGES, FIGHTER_COLORS, LOST_AFTER_MS, MAX_CODE_CHARS, PING_MS, VOTE_AFTER_MS, COMPACT_AFTER, gateDecision, gateOffline,
  type BossFighter, type BossSyncRequest, type BossSyncResponse, type BossView, type PartyBossSummary, type PartyGate, type BossRun, type BossResult
} from "./party-boss.ts";
import type { BossContext, BossStore, GateRow } from "./party-boss-store.ts";
import { describeBlock, type GradingContract, type SourceBlock } from "./grading.ts";
import { partyTopic } from "./party.ts";
import { applyIncoming, codeOf, seedUpdate } from "./shared-doc.ts";

// The Yjs log helpers live in lib/shared-doc.ts (shared with Assist); re-exported for existing callers.
export { codeOf, docFrom, seedUpdate } from "./shared-doc.ts";

/** The party boss fight rules (C4). Pure logic over a BossStore; the route adds the session and the HTTP. */
export type BossPack = { slug: string; quests: Array<{ id: string }>; boss: { id: string; starterCode: string; grading?: GradingContract } };
/** `blocked`: the code broke the boss's source rule and never ran (no run, no clear; everyone's Submit resets). */
export type GradeResult = { passed: boolean; passedCount: number; total: number; run?: Omit<BossRun, "source">; blocked?: SourceBlock };
export type BossDeps = {
  store: BossStore;
  now?: () => Date;
  pack: (slug: string) => BossPack | null;
  /** C4b: grade the shared code on the runner (Submit mode). */
  grade?: (source: string, region: string, bossId: string) => Promise<GradeResult>;
  /** C4b: pay out a won fight (clear in the leader's world; each fighter's rewards once). Returns one line per fighter. */
  payout?: (fight: { leader: string; bossId: string; region: string; fighters: Array<{ userId: string; name: string }> }) => Promise<Array<{ name: string; text: string }>>;
  /** C4b: Submit counts toward each submitter's streak. */
  activity?: (userId: string, localDate: unknown) => Promise<void>;
  /** Bosses with a source rule (`grading.forbid`): the runner's check of the shared code, run before a Submit is
   *  recorded. Resolves null (allowed) or the block; runs no player code. */
  preflight?: (source: string, region: string, bossId: string) => Promise<SourceBlock | null>;
  /** Ping before slow work (grading), so the others see "grading" right away. */
  notify?: (topics: string[]) => Promise<unknown>;
};
export type BossOutcome = { result: string; topics: string[]; response: BossSyncResponse };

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
    result: viewResult(fight.result)
  };
}

/** The view carries only whether there is an animation; the run itself is fetched once (`run()`). */
function viewResult(result: BossResult): BossResult {
  if (!result) return null;
  const { run, ...rest } = result;
  return { ...rest, replay: Boolean(run?.replay) };
}

export function bossSummary(ctx: BossContext | null, userId: string, now = new Date()): PartyBossSummary {
  const fight = activeFight(ctx);
  if (!ctx || !fight) return null;
  const me = ctx.fighters.find((f) => f.userId === userId);
  return { bossId: fight.bossId, region: fight.region, status: fight.status, you: me ? me.state : "out", startedAgo: Math.max(0, now.getTime() - Date.parse(fight.startedAt)) };
}

/** Everyone in the party right now, as one key: a lineup change makes every ready-room row stale. */
export const lineupKey = (ctx: BossContext) => ctx.members.map((m) => m.userId).sort().join(",");

/** Is the boss gate open (every quest of the run cleared) with no fight yet? */
export function gateIsOpen(ctx: BossContext | null, pack: BossPack | null): boolean {
  if (!ctx?.runRegion || !pack || pack.slug !== ctx.runRegion || activeFight(ctx)) return false;
  const cleared = new Set(ctx.claims.filter((c) => c.cleared).map((c) => c.quest));
  return pack.quests.every((q) => cleared.has(q.id));
}

/** A ready-room row counts only for this lineup and region, and only after the run's latest claim (a new run). */
export function validGateRows(ctx: BossContext): GateRow[] {
  const lineup = lineupKey(ctx);
  const latestClaim = Math.max(0, ...ctx.claims.map((c) => Date.parse(c.claimedAt) || 0));
  return ctx.gate.filter((g) => g.region === ctx.runRegion && g.lineup === lineup && Date.parse(g.firstSeen) >= latestClaim);
}

/** The ready room as the party sees it (member row ids only, never user ids). */
export function gateView(ctx: BossContext | null, pack: BossPack | null, now: Date): PartyGate {
  if (!ctx || !gateIsOpen(ctx, pack)) return null;
  const rows = validGateRows(ctx);
  const firstSeen = rows.length ? Math.min(...rows.map((g) => Date.parse(g.firstSeen))) : null;
  return {
    openAgo: firstSeen === null ? null : Math.max(0, now.getTime() - firstSeen),
    members: ctx.members.map((m) => {
      const row = rows.find((g) => g.userId === m.userId);
      return { id: m.memberId, ready: Boolean(row?.ready), skip: Boolean(row?.skip), seenAgo: row ? Math.max(0, now.getTime() - Date.parse(row.lastSeen)) : null };
    })
  };
}

export type GateOutcome = { result: string; topics: string[]; gate: PartyGate; started: boolean };

export class BossService {
  private store: BossStore;
  private now: () => Date;
  private pack: BossDeps["pack"];
  private deps: BossDeps;

  constructor(deps: BossDeps) {
    this.deps = deps;
    this.store = deps.store;
    this.now = deps.now ?? (() => new Date());
    this.pack = deps.pack;
  }

  context(userId: string) { return this.store.context(userId); }

  private empty(result: string): BossOutcome {
    return { result, topics: [], response: { result, message: BOSS_MESSAGES[result] ?? null, boss: null, updates: [], awareness: [] } };
  }

  /** Answer with the room as `ctx` describes it (a fresh read unless the caller already has one with its writes applied). */
  private async respond(userId: string, result: string, since: number | null, topics: string[], given?: BossContext | null, message?: string): Promise<BossOutcome> {
    const ctx = given === undefined ? await this.store.context(userId) : given;
    const fight = activeFight(ctx);
    if (!ctx || !fight) return { ...this.empty(result === "ok" ? "no_fight" : result), topics };
    const now = this.now();
    const updates = since === null ? [] : await this.store.since(ctx.partyId, since);
    const awareness = ctx.fighters
      .filter((f) => f.userId !== userId && f.state === "joined" && f.awareness && f.lastSeen && now.getTime() - Date.parse(f.lastSeen) < LOST_AFTER_MS)
      .map((f) => ({ id: ctx.members.find((m) => m.userId === f.userId)?.memberId ?? "", data: f.awareness as string }))
      .filter((a) => a.id);
    return { result, topics, response: { result, message: message ?? BOSS_MESSAGES[result] ?? null, boss: bossView(ctx, userId, now), updates, awareness } };
  }

  /** The leader's "Start anyway": the fight starts for the whole party, ready or not (everyone gets the 3-2-1). */
  async start(userId: string): Promise<BossOutcome> {
    const ctx = await this.store.context(userId);
    if (!ctx) return this.empty("not_in_party");
    if (ctx.leader !== userId) return this.empty("not_leader");
    if (!ctx.runRegion) return this.empty("no_run");
    const pack = this.pack(ctx.runRegion);
    if (!pack) return this.empty("no_run");
    const fight = activeFight(ctx);
    // Already fighting this boss: just (re)join.
    if (fight && fight.status !== "won") return this.join(userId);
    if (!gateIsOpen(ctx, pack)) return this.empty("gate_closed");
    await this.startFight(ctx, pack, ctx.members.map((m) => m.userId));
    return this.respond(userId, "ok", 0, [partyTopic(ctx.partyId)]);
  }

  /** Seed the shared code and put `users` in the fight (the leader first when present, so they seed it). */
  private async startFight(ctx: BossContext, pack: BossPack, users: string[]) {
    const ordered = [...users].sort((a, b) => Number(b === ctx.leader) - Number(a === ctx.leader));
    try {
      await this.store.start(ctx.partyId, pack.boss.id, pack.slug, seedUpdate(pack.boss.starterCode), ordered, this.now());
    } catch (error) {
      // Two players' last Ready landed at once and the other request started it: that's fine.
      const again = await this.store.context(ctx.leader);
      if (!activeFight(again)) throw error;
    }
  }

  /**
   * Ready room heartbeat + choices: `ready` (Ready / Not yet), `skip` (go in without the members who are gone).
   * Every open card calls this every GATE_BEAT_MS, so "gone" means not seen for OFFLINE_MS. When everyone is ready
   * (or everyone still here is ready and agreed to go on without the rest) the fight starts for them.
   */
  async gate(userId: string, change: { ready?: boolean; skip?: boolean } = {}): Promise<GateOutcome> {
    const ctx = await this.store.context(userId);
    if (!ctx) return { result: "not_in_party", topics: [], gate: null, started: false };
    const pack = ctx.runRegion ? this.pack(ctx.runRegion) : null;
    if (!gateIsOpen(ctx, pack) || !pack) return { result: activeFight(ctx) ? "ok" : "gate_closed", topics: [], gate: null, started: false };
    const now = this.now();
    const view = gateView(ctx, pack, now)!;
    if (change.skip) {
      const gone = view.members.filter((m) => gateOffline(m, view.openAgo));
      if (!gone.length) return { result: "not_gone", topics: [], gate: view, started: false };
    }
    const old = validGateRows(ctx).find((g) => g.userId === userId);
    const ready = change.ready ?? old?.ready ?? false;
    const row: GateRow = {
      userId, region: pack.slug, lineup: lineupKey(ctx), firstSeen: old?.firstSeen ?? now.toISOString(), lastSeen: now.toISOString(),
      ready, skip: ready ? (change.skip ?? old?.skip ?? false) : false
    };
    await this.store.gateWrite(ctx.partyId, row);
    // Others redraw on a change (a first sighting, Ready, a vote); plain heartbeats stay quiet.
    const changed = !old || old.ready !== row.ready || old.skip !== row.skip;
    const topics = changed ? [partyTopic(ctx.partyId)] : [];
    const after = await this.store.context(userId);
    const next = after ? gateView(after, pack, now) : null;
    const decision = next ? gateDecision(next) : null;
    if (after && decision) {
      const users = decision.enter.map((id) => after.members.find((m) => m.memberId === id)?.userId).filter((u): u is string => Boolean(u));
      await this.startFight(after, pack, users);
      return { result: "ok", topics: [partyTopic(ctx.partyId)], gate: null, started: true };
    }
    return { result: "ok", topics, gate: next, started: false };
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
    // The others may all have submitted already.
    if (fight.status === "fighting") await this.maybeGrade(ctx.partyId, userId);
    return this.respond(userId, "ok", null, [partyTopic(ctx.partyId)]);
  }

  /** Submit (or take back) your Submit on version `head` of the shared code. When every fighter has submitted the
   *  current version, the server grades its own copy once. */
  async submit(userId: string, head: number, on: boolean, localDate?: unknown): Promise<BossOutcome> {
    const ctx = await this.store.context(userId);
    const fight = activeFight(ctx);
    if (!ctx || !fight) return this.empty("no_fight");
    const me = ctx.fighters.find((f) => f.userId === userId);
    if (!me || me.state !== "joined") return this.respond(userId, "not_joined", null, []);
    if (fight.status !== "fighting") return this.respond(userId, fight.status === "won" ? "finished" : "grading", null, []);
    if (!on) {
      await this.store.submit(ctx.partyId, userId, null);
      return this.respond(userId, "ok", null, [partyTopic(ctx.partyId)]);
    }
    if (head !== ctx.head) return this.respond(userId, "stale", null, []);
    // Source rules (e.g. no dividing): the runner checks this exact version before the Submit (and its streak day)
    // counts. Blocked code is never recorded as submitted, so it can't be graded and dates no one's streak. The runner
    // decides from its own pack, so every boss is checked when a check is available (an app and runner deployed from
    // different commits can't disagree about the rule); a boss whose pack declares a rule is never submitted unchecked.
    // If the check can't run, nothing is recorded (fail closed).
    if (this.deps.preflight || this.pack(fight.region)?.boss.grading?.forbid?.length) {
      const source = codeOf((await this.store.all(ctx.partyId)).filter((row) => row.seq <= head));
      const block = this.deps.preflight ? await this.deps.preflight(source, fight.region, fight.bossId).catch(() => undefined) : undefined;
      if (block === undefined) return this.respond(userId, "check_failed", null, []);
      if (block) return this.respond(userId, "blocked", null, [], undefined, describeBlock(block));
    }
    await this.store.submit(ctx.partyId, userId, head);
    if (this.deps.activity) await this.deps.activity(userId, localDate).catch(() => undefined);
    await this.maybeGrade(ctx.partyId, userId);
    return this.respond(userId, "ok", null, [partyTopic(ctx.partyId)]);
  }

  /** Vote to continue without a fighter who has been gone for VOTE_AFTER_MS. Everyone still connected must agree. */
  async vote(userId: string, memberId: string, on: boolean): Promise<BossOutcome> {
    const ctx = await this.store.context(userId);
    const fight = activeFight(ctx);
    if (!ctx || !fight) return this.empty("no_fight");
    const now = this.now().getTime();
    const target = ctx.members.find((m) => m.memberId === memberId);
    const tf = target ? ctx.fighters.find((f) => f.userId === target.userId) : null;
    const me = ctx.fighters.find((f) => f.userId === userId);
    if (!me || me.state !== "joined") return this.respond(userId, "not_joined", null, []);
    if (fight.status !== "fighting") return this.respond(userId, fight.status === "won" ? "finished" : "grading", null, []);
    const goneFor = (f: { lastSeen: string | null }) => (f.lastSeen ? now - Date.parse(f.lastSeen) : Number.POSITIVE_INFINITY);
    if (!target || !tf || tf.state !== "joined" || target.userId === userId || goneFor(tf) < VOTE_AFTER_MS) return this.respond(userId, "not_lost", null, []);
    await this.store.vote(ctx.partyId, target.userId, userId, on);
    const after = await this.store.context(userId);
    if (after && on) {
      const voters = after.fighters.filter((f) => f.state === "joined" && f.userId !== target.userId && f.lastSeen && now - Date.parse(f.lastSeen) < LOST_AFTER_MS);
      const yes = new Set(after.votes.filter((v) => v.target === target.userId).map((v) => v.voter));
      if (voters.length > 0 && voters.every((f) => yes.has(f.userId))) {
        await this.store.setFighter(ctx.partyId, target.userId, "left", this.now());
        await this.store.clearVotes(ctx.partyId, target.userId);
        await this.maybeGrade(ctx.partyId, userId);
      }
    }
    return this.respond(userId, "ok", null, [partyTopic(ctx.partyId)]);
  }

  private async maybeGrade(partyId: string, userId: string) {
    const ctx = await this.store.context(userId);
    const fight = activeFight(ctx);
    if (!ctx || !fight || ctx.partyId !== partyId || fight.status !== "fighting") return;
    const joined = ctx.fighters.filter((f) => f.state === "joined");
    if (!joined.length || !joined.every((f) => f.submittedHead === ctx.head)) return;
    if (!this.deps.grade || !(await this.store.setStatus(partyId, "fighting", "grading"))) return;
    await this.deps.notify?.([partyTopic(partyId)]);
    const at = this.now().toISOString();
    let graded: GradeResult | null = null;
    const source = codeOf(await this.store.all(partyId));
    try { graded = await this.deps.grade(source, fight.region, fight.bossId); } catch { graded = null; }
    const run: BossRun | undefined = graded?.run ? { ...graded.run, source } : undefined;
    if (graded?.blocked) {
      await this.store.clearSubmits(partyId);
      await this.store.setStatus(partyId, "grading", "fighting", { passed: false, summary: describeBlock(graded.blocked), at });
    } else if (graded?.passed) {
      const names = (id: string) => ctx.members.find((m) => m.userId === id)?.name ?? "Player";
      const rewards = this.deps.payout ? await this.deps.payout({ leader: ctx.leader, bossId: fight.bossId, region: fight.region, fighters: joined.map((f) => ({ userId: f.userId, name: names(f.userId) })) }) : [];
      await this.store.setStatus(partyId, "grading", "won", { passed: true, summary: `All ${graded.total} tests passed.`, at, rewards, run });
    } else {
      await this.store.clearSubmits(partyId);
      const summary = graded ? `${graded.passedCount} of ${graded.total} tests passed.` : "The runner couldn't grade it. Submit again in a moment.";
      await this.store.setStatus(partyId, "grading", "fighting", { passed: false, summary, at, run });
    }
  }

  /**
   * The latest result's graded run, for the animation every fighter plays in their own browser (decision B).
   * Any party member can fetch it, also after reconnecting or joining late. A failed run shows the hidden case it
   * failed on, to the whole party (same rule as solo).
   */
  async run(userId: string): Promise<{ result: string; at: string | null; run: BossRun | null }> {
    const fight = activeFight(await this.store.context(userId));
    if (!fight) return { result: "no_fight", at: null, run: null };
    return { result: "ok", at: fight.result?.at ?? null, run: fight.result?.run ?? null };
  }

  /**
   * Edits + awareness + an optional ping in; everything newer than `since` out. Every sync is a heartbeat.
   * The context is read once: the answer is built from that read with this request's own writes applied to it
   * (a second read would cost another round of Supabase queries on every keystroke batch).
   */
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
      return this.respond(userId, request.updates?.length || request.ping ? "not_joined" : "ok", request.since, topics, ctx);
    }
    if (request.updates?.length) {
      if (fight.status !== "fighting") result = fight.status === "won" ? "finished" : "grading";
      else {
        const rows = await this.store.all(ctx.partyId);
        const applied = applyIncoming(rows, request.updates, MAX_CODE_CHARS);
        if (!applied.ok && applied.result === "bad_update") return this.respond(userId, "bad_update", 0, topics, ctx);
        if (!applied.ok) result = applied.result;
        else {
          const seqs = await this.store.append(ctx.partyId, userId, request.updates, now);
          ctx.head = Math.max(ctx.head, ...seqs);
          ctx.updateCount += seqs.length;
          fight.changedBy = userId; fight.changedAt = now.toISOString();
          // Compaction folds exactly the rows this request read and appended; a row another request slipped in
          // between stays in the log (it isn't part of `merged`).
          if (rows.length + seqs.length > COMPACT_AFTER) await this.store.compact(ctx.partyId, [...rows.map((r) => r.seq), ...seqs], applied.merged);
          topics.push(partyTopic(ctx.partyId));
        }
      }
    }
    await this.store.touch(ctx.partyId, userId, request.awareness ?? null, now);
    me.lastSeen = now.toISOString();
    if (request.awareness) me.awareness = request.awareness;
    // Back online: any vote to continue without you is dropped.
    if (ctx.votes.some((v) => v.target === userId)) {
      await this.store.clearVotes(ctx.partyId, userId);
      ctx.votes = ctx.votes.filter((v) => v.target !== userId);
      topics.push(partyTopic(ctx.partyId));
    }
    if (request.awareness) topics.push(partyTopic(ctx.partyId));
    if (request.ping) {
      await this.store.ping(ctx.partyId, userId, request.ping.line, request.ping.kind, now);
      me.pingLine = request.ping.line; me.pingKind = request.ping.kind; me.pingAt = now.toISOString();
      topics.push(partyTopic(ctx.partyId));
    }
    // A rejected edit: send the whole document so the browser can get back in line.
    return this.respond(userId, result, result === "ok" ? request.since : 0, [...new Set(topics)], ctx);
  }
}
