/**
 * Party boss fight (C4): the party fights the region's boss together in one shared editor.
 * - Ready room: once the party cleared every quest of the run, everyone gets a centred "boss gate is open" card. When
 *   every member presses Ready, the fight starts for everyone after a 3-2-1 (COUNTDOWN_MS). The leader can Start
 *   anyway (everyone enters, ready or not). A member not seen for OFFLINE_MS doesn't block: the ready players can vote
 *   to go in without them (they can still join from the toast later). Late joiners use the toast. The shared code is a Yjs document (Y.Text "code"), seeded with the boss's starter code.
 * - Edits travel through the app server (server relay): browsers send Yjs updates + their awareness (cursor, name)
 *   every SYNC_MS; the server appends them to a log and pings `party:<id>` with an empty Realtime broadcast; the
 *   others fetch what's new. The server holds the document, so the code it grades is exactly what everyone sees.
 * - Pings (👀 Look here, ✅ Done, ❓ Help) pin to the sender's cursor line for PING_MS.
 * - C4b: everyone presses Submit on the current version (`head`); any edit after that resets every Submit. When every
 *   fighter has submitted the current version, the server grades its copy once. A fighter not seen for VOTE_AFTER_MS
 *   can be voted out by everyone still connected; they can rejoin until the boss falls.
 * - Rewards: the clear counts in the leader's world; each fighter gets the boss rewards (XP, gold, Shard) once per
 *   player and boss, ever (solo clear or party reward). Hints/solution penalties apply only to whoever opened them.
 */
export const SYNC_MS = 250;
/** With Realtime pings: a heartbeat (presence + awareness renewal, and a safety net for a missed ping). Without: poll. */
export const BOSS_HEARTBEAT_MS = 2_000;
export const BOSS_POLL_MS = 1_000;
/** "Connection lost" after this long without a sync; the vote opens after VOTE_AFTER_MS. */
export const LOST_AFTER_MS = 12_000;
/** One rule for "gone": the ready room and the fight both wait this long before the others can vote to go on. */
export const OFFLINE_MS = 30_000;
export const VOTE_AFTER_MS = OFFLINE_MS;
/** Ready room: everyone's browser beats this often while the gate is open (presence for the 30 s rule). */
export const GATE_BEAT_MS = 5_000;
/** The shared 3-2-1 before everyone lands in the fight. */
export const COUNTDOWN_MS = 3_500;
export const PING_MS = 10_000;
export const MAX_CODE_CHARS = 20_000;
/** Per request: base64 of all updates + awareness. */
export const MAX_SYNC_CHARS = 48_000;
/** Compact the update log into one update past this many rows. */
export const COMPACT_AFTER = 200;
export const DOC_TEXT = "code";
export const FIGHTER_COLORS = ["#F2C14E", "#C29BF0", "#7FB2F0"] as const;
export const PING_KINDS = { look: { icon: "👀", label: "Look here" }, done: { icon: "✅", label: "Done" }, help: { icon: "❓", label: "Help" } } as const;
export type PingKind = keyof typeof PING_KINDS;

export type BossStatus = "fighting" | "grading" | "won";
export type BossFighter = {
  /** Party member row id (never a user id). */
  id: string;
  name: string;
  color: string;
  you: boolean;
  leader: boolean;
  /** joined: in the fight; left: voted out or walked away (can rejoin until the boss falls); out: never joined. */
  state: "joined" | "left" | "out";
  /** ms since this fighter's last sync (null if never). */
  lastSeenAgo: number | null;
  /** C4b: submitted the current version. */
  submitted: boolean;
  /** C4b: members who voted to continue without this fighter. */
  votes: string[];
  ping: { line: number; kind: PingKind; ago: number } | null;
};
/**
 * The graded run (the runner's Submit result + the code it graded), kept on the server for the animation.
 * Every fighter fetches it once per result and plays it in their own browser; it is never in the sync view.
 */
export type BossRun = { source: string; passed: boolean; status?: unknown; cases: unknown[]; replay: unknown; execution: unknown; limits?: unknown; schemaVersion?: unknown; questId?: unknown; language?: unknown; startedAt?: unknown };
/** `replay` (view only): this result has an animation to fetch. `run` (stored only): the graded run. */
export type BossResult = { passed: boolean; summary: string; at: string; rewards?: Array<{ name: string; text: string }>; replay?: boolean; run?: BossRun } | null;
export type BossView = {
  bossId: string;
  region: string;
  status: BossStatus;
  head: number;
  /** Who made the latest edit (name), when it reset Submits. */
  changedBy: string | null;
  fighters: BossFighter[];
  result: BossResult;
};
/** In the party state: is there a fight, and where am I in it. `startedAgo`: ms since it started (the 3-2-1). */
export type PartyBossSummary = { bossId: string; region: string; status: BossStatus; you: BossFighter["state"]; startedAgo: number } | null;

/** Ready room, per member (member row ids only). `seenAgo` null = hasn't opened the card yet. */
export type GateMember = { id: string; ready: boolean; skip: boolean; seenAgo: number | null };
/** In the party state while the gate is open and no fight runs. `openAgo`: ms since the first member saw the gate. */
export type PartyGate = { members: GateMember[]; openAgo: number | null } | null;

/** Gone = not seen for OFFLINE_MS, or never seen once the gate has been open that long. */
export function gateOffline(member: Pick<GateMember, "seenAgo">, openAgo: number | null): boolean {
  if (member.seenAgo !== null) return member.seenAgo >= OFFLINE_MS;
  return openAgo !== null && openAgo >= OFFLINE_MS;
}

/**
 * Should the fight start, and who's in? Everyone ready → everyone. Otherwise, when every member still here is ready
 * and has voted to go without the ones who are gone → the ones here. Null = keep waiting.
 */
export function gateDecision(gate: NonNullable<PartyGate>): { enter: string[] } | null {
  const here = gate.members.filter((m) => !gateOffline(m, gate.openAgo));
  const gone = gate.members.filter((m) => gateOffline(m, gate.openAgo));
  if (!here.length || !here.every((m) => m.ready)) return null;
  if (!gone.length) return { enter: here.map((m) => m.id) };
  return here.every((m) => m.skip) ? { enter: here.map((m) => m.id) } : null;
}

export type BossSyncRequest = { since: number; updates?: string[]; awareness?: string; ping?: { line: number; kind: PingKind } };
export type BossSyncResponse = { result: string; message?: string | null; boss: BossView | null; updates: Array<{ seq: number; data: string }>; awareness: Array<{ id: string; data: string }> };

const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
export function isBase64(value: unknown, max = MAX_SYNC_CHARS): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && value.length % 4 === 0 && B64.test(value);
}

/** Parse a sync body; null if malformed or too big. */
export function parseSync(body: Record<string, unknown>): BossSyncRequest | null {
  const since = Number(body.since ?? 0);
  if (!Number.isSafeInteger(since) || since < 0) return null;
  const out: BossSyncRequest = { since };
  let size = 0;
  if (body.updates !== undefined) {
    if (!Array.isArray(body.updates) || body.updates.length > 50 || !body.updates.every((u) => isBase64(u))) return null;
    out.updates = body.updates as string[];
    size += out.updates.reduce((n, u) => n + u.length, 0);
  }
  if (body.awareness !== undefined) {
    if (!isBase64(body.awareness, 4_000)) return null;
    out.awareness = body.awareness;
    size += out.awareness.length;
  }
  if (body.ping !== undefined) {
    const ping = body.ping as Record<string, unknown> | null;
    if (!ping || typeof ping !== "object" || !Number.isSafeInteger(ping.line) || (ping.line as number) < 1 || (ping.line as number) > 2_000 || !(String(ping.kind) in PING_KINDS)) return null;
    out.ping = { line: ping.line as number, kind: ping.kind as PingKind };
  }
  return size <= MAX_SYNC_CHARS ? out : null;
}

export const BOSS_MESSAGES: Record<string, string> = {
  not_in_party: "You're not in a party.",
  not_leader: "Only the party leader can start the fight.",
  no_run: "Start the party questline first.",
  gate_closed: "Clear every quest of the questline as a party first.",
  no_fight: "There's no party boss fight right now.",
  not_joined: "Join the fight first.",
  too_long: `The shared code is limited to ${MAX_CODE_CHARS.toLocaleString("en-US")} characters.`,
  bad_update: "That edit couldn't be applied. Reloading the shared code.",
  finished: "The boss already fell.",
  stale: "Someone changed the code. Read the change, then Submit again.",
  grading: "Grading is already under way.",
  blocked: "This code breaks the boss's rule, so it wasn't submitted. Nothing ran.",
  check_failed: "The runner couldn't check the code, so your Submit wasn't recorded. Submit again in a moment.",
  not_lost: "They're still connected.",
  not_gone: "Everyone is still here. Wait for them to press Ready."
};
