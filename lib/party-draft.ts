/**
 * Party START draft (Eric's design): the leader presses START with ☝ Pick or ⇄ Shuffle.
 * - Everyone sees 3 → 2 → 1 (COUNTDOWN_MS).
 * - Pick: every player points at one of the region's quests (PICK_MS). You can move your hand until everyone has
 *   chosen or time runs out; anyone who hasn't chosen gets a random free quest. Two or more on the same quest: the
 *   server throws rock-paper-scissors for them until one wins. The winner gets the quest; if exactly one player
 *   and one quest are left, the loser gets it; otherwise the losers pick again among what's left (REPICK_MS).
 *   With 2 players one quest stays open: whoever finishes first can claim it.
 * - Shuffle: quests are dealt at random.
 * Then the questline starts (C3 claims) and each player's quest opens. All times are server times; the browser plays
 * the countdown, clashes and the deal from them, so every screen shows the same thing.
 */
export const COUNTDOWN_MS = 3_000;
export const PICK_MS = 10_000;
export const REPICK_MS = 5_000;
export const THROW_MS = 1_500;
export const RESULT_MS = 1_800;
export const SHUFFLE_MS = 2_200;
export const DEAL_MS = 3_500;
/** After this, a finished draft is history: no animation for late arrivals. */
export const DRAFT_SHOW_MS = 30_000;

export type DraftMode = "pick" | "shuffle";
export type Throw = "rock" | "paper" | "scissors";
export const THROWS: readonly Throw[] = ["rock", "paper", "scissors"];
export const BEATS: Record<Throw, Throw> = { rock: "scissors", paper: "rock", scissors: "paper" };

/** One throw of a clash: who threw what. */
export type ThrowRow = Array<{ p: string; t: Throw }>;
/** A clash over one quest: the throws until one player won it. `p`/players are user ids on the server. */
export type DraftClash = { round: number; quest: string; players: string[]; throws: ThrowRow[]; winner: string; showAt: string };
export type DraftStage = "pick" | "resolving" | "done" | "cancelled";

/** The stored draft (server only: user ids). */
export type DraftRow = {
  partyId: string;
  mode: DraftMode;
  region: string;
  quests: string[];
  /** Everyone in the draft, in party order. */
  players: string[];
  round: number;
  /** Who is choosing this round. */
  roundPlayers: string[];
  stage: DraftStage;
  startedAt: string;
  opensAt: string;
  closesAt: string;
  dealAt: string | null;
  clashes: DraftClash[];
  /** quest → user id */
  assignments: Record<string, string>;
  note: string | null;
};

export type Rng = () => number;
const pickOne = <T>(items: readonly T[], rng: Rng): T => items[Math.min(items.length - 1, Math.floor(rng() * items.length))];

/** Throw until exactly one player wins. Ties (all the same, or all three different) throw again. */
export function rockPaperScissors(players: string[], rng: Rng): { throws: ThrowRow[]; winner: string } {
  let left = [...players];
  const throws: ThrowRow[] = [];
  for (let guard = 0; guard < 200; guard += 1) {
    const row = left.map((p) => ({ p, t: pickOne(THROWS, rng) }));
    throws.push(row);
    const kinds = [...new Set(row.map((r) => r.t))];
    if (kinds.length !== 2) continue;
    const win = BEATS[kinds[0]] === kinds[1] ? kinds[0] : kinds[1];
    left = row.filter((r) => r.t === win).map((r) => r.p);
    if (left.length === 1) return { throws, winner: left[0] };
  }
  return { throws, winner: left[0] };
}

/** Deal the quests at random (Shuffle mode). */
export function shuffleDeal(players: string[], quests: string[], rng: Rng): Record<string, string> {
  const order = [...players];
  for (let i = order.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const out: Record<string, string> = {};
  order.forEach((p, i) => { if (quests[i]) out[quests[i]] = p; });
  return out;
}

const plus = (iso: string | Date, ms: number) => new Date((typeof iso === "string" ? Date.parse(iso) : iso.getTime()) + ms).toISOString();

/**
 * Close one pick round. `picks` = this round's choices (user id → quest); `members` = who is still in the party.
 * Returns the next draft (another round, or done with `dealAt`).
 */
export function resolveRound(row: DraftRow, picks: Record<string, string>, members: string[], now: Date, rng: Rng): DraftRow {
  const assignments = { ...row.assignments };
  const taken = () => new Set(Object.keys(assignments));
  const assigned = () => new Set(Object.values(assignments));
  const active = row.roundPlayers.filter((p) => members.includes(p) && !assigned().has(p));
  const free = row.quests.filter((q) => !taken().has(q));
  const choice: Record<string, string> = {};
  for (const p of active) if (picks[p] && free.includes(picks[p])) choice[p] = picks[p];
  // No choice: a random free quest, preferably one nobody pointed at.
  for (const p of active) {
    if (choice[p]) continue;
    const unpicked = free.filter((q) => !Object.values(choice).includes(q));
    if (free.length) choice[p] = pickOne(unpicked.length ? unpicked : free, rng);
  }
  // Clashes and the deal play after the countdown, even when everyone chose during it.
  let t = Math.max(now.getTime(), Date.parse(row.opensAt));
  const clashes = [...row.clashes];
  for (const quest of row.quests) {
    const who = active.filter((p) => choice[p] === quest);
    if (who.length === 1) assignments[quest] = who[0];
    else if (who.length > 1) {
      const { throws, winner } = rockPaperScissors(who, rng);
      assignments[quest] = winner;
      clashes.push({ round: row.round, quest, players: who, throws, winner, showAt: new Date(t).toISOString() });
      t += throws.length * THROW_MS + RESULT_MS;
    }
  }
  const losers = active.filter((p) => !assigned().has(p));
  const left = row.quests.filter((q) => !taken().has(q));
  // The loser gets the last one.
  if (losers.length === 1 && left.length === 1) { assignments[left[0]] = losers[0]; losers.length = 0; }
  const after = new Date(t).toISOString();
  if (losers.length && left.length) {
    return { ...row, assignments, clashes, round: row.round + 1, roundPlayers: losers, stage: "pick", opensAt: after, closesAt: plus(after, REPICK_MS) };
  }
  return { ...row, assignments, clashes, stage: "done", dealAt: after };
}

/** A new draft. Shuffle is dealt at once (the browser shows the countdown and the shuffle first). */
export function newDraft(input: { partyId: string; mode: DraftMode; region: string; quests: string[]; players: string[] }, now: Date, rng: Rng): DraftRow {
  const startedAt = now.toISOString();
  const opensAt = plus(now, COUNTDOWN_MS);
  const base: DraftRow = {
    ...input, round: 1, roundPlayers: [...input.players], stage: "pick", startedAt, opensAt, closesAt: plus(opensAt, PICK_MS),
    dealAt: null, clashes: [], assignments: {}, note: null
  };
  if (input.mode === "shuffle") return { ...base, stage: "done", assignments: shuffleDeal(input.players, input.quests, rng), dealAt: plus(opensAt, SHUFFLE_MS) };
  return base;
}

/** True when the round can close now: time is up, or everyone choosing has pointed at a quest. */
export function roundDue(row: DraftRow, picks: Record<string, string>, members: string[], now: Date): boolean {
  if (row.stage !== "pick") return false;
  if (now.getTime() >= Date.parse(row.closesAt)) return true;
  const choosing = row.roundPlayers.filter((p) => members.includes(p));
  return choosing.length > 0 && choosing.every((p) => Boolean(picks[p]));
}

/* ── What the browser sees (member ids, never user ids) ── */
export type DraftPlayerView = { id: string; name: string; color: string; you: boolean; choosing: boolean; pick: string | null; quest: string | null };
export type DraftView = {
  mode: DraftMode;
  stage: DraftStage;
  round: number;
  region: string;
  quests: string[];
  startedAt: string;
  opensAt: string;
  closesAt: string;
  dealAt: string | null;
  /** Server clock, to line up the browser's timeline. */
  now: string;
  players: DraftPlayerView[];
  clashes: Array<{ round: number; quest: string; players: string[]; throws: Array<Array<{ p: string; t: Throw }>>; winner: string; showAt: string }>;
  note: string | null;
};

const s = (v: unknown, max = 120) => (typeof v === "string" ? v.slice(0, max) : "");
const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : new Date(0).toISOString());
const throwOf = (v: unknown): Throw => (THROWS.includes(v as Throw) ? v as Throw : "rock");

/** Defensive parse of the draft the route sends. */
export function normalizeDraftView(value: unknown): DraftView | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const arr = (x: unknown, n = 10) => (Array.isArray(x) ? x.slice(0, n) : []);
  return {
    mode: v.mode === "shuffle" ? "shuffle" : "pick",
    stage: (["pick", "resolving", "done", "cancelled"] as const).find((x) => x === v.stage) ?? "pick",
    round: Math.max(1, Math.min(9, Number(v.round) || 1)),
    region: s(v.region),
    quests: arr(v.quests, 5).map((q) => s(q)),
    startedAt: iso(v.startedAt), opensAt: iso(v.opensAt), closesAt: iso(v.closesAt), dealAt: v.dealAt ? iso(v.dealAt) : null, now: iso(v.now),
    players: arr(v.players, 3).map((p) => p as Record<string, unknown>).map((p) => ({
      id: s(p.id, 20), name: s(p.name, 80), color: /^#[0-9A-Fa-f]{6}$/.test(String(p.color)) ? String(p.color) : "#F2C14E",
      you: p.you === true, choosing: p.choosing === true, pick: p.pick ? s(p.pick) : null, quest: p.quest ? s(p.quest) : null
    })),
    clashes: arr(v.clashes, 6).map((c) => c as Record<string, unknown>).map((c) => ({
      round: Number(c.round) || 1, quest: s(c.quest), players: arr(c.players, 3).map((p) => s(p, 20)), winner: s(c.winner, 20), showAt: iso(c.showAt),
      throws: arr(c.throws, 60).map((row) => arr(row, 3).map((r) => r as Record<string, unknown>).map((r) => ({ p: s(r.p, 20), t: throwOf(r.t) })))
    })),
    note: v.note ? s(v.note, 160) : null
  };
}

/** How long a clash takes on screen. */
export const clashMs = (throws: number) => throws * THROW_MS + RESULT_MS;
