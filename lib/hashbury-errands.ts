/**
 * Hashbury errands as data: the pure rules behind lib/hashbury-progress.ts (map states, start target, plates/Town Key),
 * the effective unlock rule the server enforces, and the registry checks the pack tests run.
 *
 * One errand = one quest pack (its teaching quests + its boss) with a top-level `"hashbury": { "n": 1..9 }` marker.
 * Errand n's number is its boss number on the map (lib/hashbury.ts HASHBURY_BOSSES[n - 1]).
 *
 * Pure (no JSON imports): node unit tests import this file directly. lib/hashbury-progress.ts binds it to the
 * registered public packs.
 */
import { HASHBURY_BOSSES, HASHBURY_BOSS_REWARD, questRewardTable, type HashburyBossState, type HashburyStates } from "./hashbury.ts";
import { hashburyFinaleBossId, isSideQuest } from "./region-art.ts";

export const HASHBURY_ERRAND_COUNT = 9;
export const HASHBURY_FINALE_N = 9;

type ChallengeLike = { id: string; title?: string; unlock?: { requiresQuestIds?: string[] }; rewards?: { xp?: number; gold?: number; shards?: number } };
/** The fields of a quest pack (public or server) these rules read. */
export type HashburyPackLike = {
  slug: string;
  title: string;
  status?: string;
  hashbury?: { n: number } | null;
  island?: unknown;
  quests: ChallengeLike[];
  boss: ChallengeLike;
};

export type HashburyStepInfo = { challengeId: string; title: string; isBoss: boolean; xp: number; gold: number; shards: number };
export type HashburyErrand = {
  n: number;
  packSlug: string;
  status: "released" | "preview";
  title: string;
  lc: string;
  difficulty: "Easy" | "Medium";
  /** Quests in order, boss last. */
  steps: HashburyStepInfo[];
};

const isErrandNumber = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= HASHBURY_ERRAND_COUNT;
/** A pack is a Hashbury errand when it carries a valid `hashbury: { n }` marker. */
export function isHashburyPack(pack: { hashbury?: unknown }): boolean {
  const marker = pack.hashbury as { n?: unknown } | null | undefined;
  return Boolean(marker && typeof marker === "object" && isErrandNumber(marker.n));
}
export const errandNumber = (pack: { hashbury?: unknown }) => (isHashburyPack(pack) ? (pack.hashbury as { n: number }).n : null);
/** Same rule as RELEASED_PACKS: anything but "preview" is released. */
export const isReleased = (pack: { status?: string }) => pack.status !== "preview";

/** Errands from a pack list, sorted by n. Preview packs only with `includePreview` (tests, previews). */
export function errandsFromPacks(packs: readonly HashburyPackLike[], opts: { includePreview?: boolean } = {}): HashburyErrand[] {
  const out: HashburyErrand[] = [];
  for (const pack of packs) {
    const n = errandNumber(pack);
    if (n === null || (!opts.includePreview && !isReleased(pack)) || out.some((e) => e.n === n)) continue;
    const meta = HASHBURY_BOSSES[n - 1];
    const step = (c: ChallengeLike, isBoss: boolean): HashburyStepInfo => ({
      challengeId: c.id, title: c.title ?? c.id, isBoss, xp: c.rewards?.xp ?? 0, gold: c.rewards?.gold ?? 0, shards: c.rewards?.shards ?? 0
    });
    out.push({
      n, packSlug: pack.slug, status: isReleased(pack) ? "released" : "preview", title: pack.title, lc: meta.lc, difficulty: meta.difficulty,
      steps: [...pack.quests.map((q) => step(q, false)), step(pack.boss, true)]
    });
  }
  return out.sort((a, b) => a.n - b.n);
}

const bossOf = (e: HashburyErrand) => e.steps[e.steps.length - 1];
const byNumber = (errands: readonly HashburyErrand[]) => new Map(errands.map((e) => [e.n, e]));

function stateOf(n: number, errands: Map<number, HashburyErrand>, cleared: Record<string, boolean>): HashburyBossState {
  const e = errands.get(n);
  if (!e) return "soon";
  if (cleared[bossOf(e).challengeId]) return "cleared";
  if (n === 1) return "open";
  const prev = errands.get(n - 1);
  return prev && cleared[bossOf(prev).challengeId] ? "open" : "locked";
}

/**
 * The map's states: an errand with no pack in `errands` is "soon"; errand n is "open" when n = 1 or errand n−1's boss
 * is cleared, otherwise "locked"; "cleared" once its own boss is; `done` = its cleared steps. Errands that are "soon"
 * are left out (the map treats a missing boss as "soon").
 */
export function hashburyStates(errands: readonly HashburyErrand[], cleared: Record<string, boolean>): HashburyStates {
  const map = byNumber(errands);
  const out: HashburyStates = {};
  for (const e of errands) out[e.n] = { state: stateOf(e.n, map, cleared), done: e.steps.filter((s) => cleared[s.challengeId]).length };
  return out;
}

/**
 * Where "Start"/"Continue" on errand n's card goes: its first uncleared step while the errand is open. A cleared errand
 * (Replay) goes to its first uncleared step if any, else to its first step. `null` while soon or locked.
 */
export function hashburyStartTarget(n: number, errands: readonly HashburyErrand[], cleared: Record<string, boolean>): { packSlug: string; challengeId: string } | null {
  const map = byNumber(errands);
  const state = stateOf(n, map, cleared);
  const e = map.get(n);
  if (!e || (state !== "open" && state !== "cleared")) return null;
  const step = e.steps.find((s) => !cleared[s.challengeId]) ?? e.steps[0];
  return { packSlug: e.packSlug, challengeId: step.challengeId };
}

/** Errand whose boss earns the Town Key: the Queen endorses it after errand 8 (B12 spine); Ned's errand 9 adds the 9th plate. */
export const HASHBURY_TOWN_KEY_N = 8;

/** Brass plates = cleared errand bosses; the Town Key = errand 8's boss is cleared (Eric, 2026-10-09). Derived, never stored. */
export function hashburyKeys(errands: readonly HashburyErrand[], cleared: Record<string, boolean>): { plates: number; townKey: boolean } {
  const plates = errands.filter((e) => cleared[bossOf(e).challengeId]).length;
  const keyErrand = errands.find((e) => e.n === HASHBURY_TOWN_KEY_N);
  return { plates, townKey: Boolean(keyErrand && cleared[bossOf(keyErrand).challengeId]) };
}

// ── unlocks (the server computes these from its own progress; locked = practice, see lib/progress-practice.ts) ───

/** A requirement no clear can satisfy: errand n has no registered pack yet, so errand n + 1 stays locked. */
export const missingErrandBossId = (n: number) => `hashbury-errand-${n}-boss-not-registered`;

/**
 * Every quest id `challenge` needs cleared first, as the server enforces it:
 * - the challenge's own `unlock.requiresQuestIds` (inside an errand, content decides);
 * - the first quest of errand n > 1 also needs errand n−1's boss (code decides, so content never names it);
 * - the Spun Vault switch: once Hashbury's finale is released, a campaign region's requirement on a side quest's boss
 *   (the Vault's first quest needs Old Bramblehorn) becomes the finale's boss.
 * `packs` = every registered pack the caller knows (the server passes all of them, preview included).
 */
export function requiredQuestIds(pack: HashburyPackLike, challenge: ChallengeLike, packs: readonly HashburyPackLike[]): string[] {
  let required = [...(challenge.unlock?.requiresQuestIds ?? [])];
  const n = errandNumber(pack);
  const first = pack.quests[0] ?? pack.boss;
  if (n !== null && n > 1 && challenge.id === first.id) {
    const prev = packs.find((p) => errandNumber(p) === n - 1);
    const prevBoss = prev ? prev.boss.id : missingErrandBossId(n - 1);
    if (!required.includes(prevBoss)) required.push(prevBoss);
  }
  const finaleBoss = hashburyFinaleBossId(packs);
  if (finaleBoss && n === null && !pack.island && !isSideQuest(pack.slug)) {
    const sideBosses = new Set(packs.filter((p) => isSideQuest(p.slug)).map((p) => p.boss.id));
    if (required.some((id) => sideBosses.has(id))) required = [...new Set(required.map((id) => (sideBosses.has(id) ? finaleBoss : id)))];
  }
  return required;
}

/**
 * The requirements still missing (empty = playable). A challenge the player has already cleared stays playable
 * (replays, and players who reached the Vault before the switch keep it).
 */
export function missingRequirements(pack: HashburyPackLike, challenge: ChallengeLike, packs: readonly HashburyPackLike[], cleared: Record<string, boolean>): string[] {
  if (cleared[challenge.id]) return [];
  return requiredQuestIds(pack, challenge, packs).filter((id) => !cleared[id]);
}

/**
 * Practice mode (addendum 1 §2): the question is still locked in the campaign, so a Run/Submit is graded but earns
 * nothing (the server returns `practice: true` + `missing`; lib/progress-practice.ts). For browser labels only: the
 * server recomputes this from its own progress and never trusts the browser's answer.
 */
export function isPractice(pack: HashburyPackLike, challenge: ChallengeLike, packs: readonly HashburyPackLike[], cleared: Record<string, boolean>): boolean {
  return missingRequirements(pack, challenge, packs, cleared).length > 0;
}

// ── registry checks (tests/unit/pack-registry.test.ts runs these on content/ and the fixture) ─────────────────────

/**
 * Everything wrong with a set of registered packs, as readable messages (empty = fine): duplicate challenge ids,
 * requirements naming ids that don't exist (a stale id would lock a quest forever), bad `hashbury` markers, two packs
 * for one errand, cross-errand ids in content (code owns that link), and rewards off the approved split.
 */
export function registryProblems(packs: readonly HashburyPackLike[]): string[] {
  const problems: string[] = [];
  const owner = new Map<string, string>();
  for (const pack of packs) {
    for (const c of [...pack.quests, pack.boss]) {
      if (owner.has(c.id)) problems.push(`${c.id} is in both ${owner.get(c.id)} and ${pack.slug}`);
      owner.set(c.id, pack.slug);
    }
  }
  const errands = new Map<number, string>();
  for (const pack of packs) {
    const challenges = [...pack.quests, pack.boss];
    for (const c of challenges) {
      for (const id of c.unlock?.requiresQuestIds ?? []) {
        if (!owner.has(id)) problems.push(`${pack.slug}: ${c.id} requires unknown quest ${id}`);
        else if (pack.hashbury !== undefined && owner.get(id) !== pack.slug) problems.push(`${pack.slug}: ${c.id} requires ${id} from another pack (the errand chain is code's job)`);
      }
    }
    if (pack.hashbury === undefined) continue;
    const marker = pack.hashbury as Record<string, unknown> | null;
    if (!isHashburyPack(pack) || Object.keys(marker ?? {}).join() !== "n") {
      problems.push(`${pack.slug}: hashbury must be exactly { "n": 1..${HASHBURY_ERRAND_COUNT} }`);
      continue;
    }
    if (pack.island) problems.push(`${pack.slug}: a pack is either an island pack or a Hashbury errand`);
    const n = (marker as { n: number }).n;
    if (errands.has(n)) problems.push(`${pack.slug}: errand ${n} already belongs to ${errands.get(n)}`);
    errands.set(n, pack.slug);
    problems.push(...rewardProblems(pack, n));
  }
  return problems;
}

/** Per-challenge rewards must follow the approved split for the errand's class (DECISIONS #4, B12 rewards.md). */
export function rewardProblems(pack: HashburyPackLike, n: number): string[] {
  const difficulty = HASHBURY_BOSSES[n - 1].difficulty;
  let table: readonly (readonly [number, number])[];
  try { table = questRewardTable(difficulty, pack.quests.length); }
  catch (error) { return [`${pack.slug}: ${(error as Error).message}`]; }
  const out: string[] = [];
  pack.quests.forEach((q, i) => {
    const r = { xp: q.rewards?.xp ?? 0, gold: q.rewards?.gold ?? 0, shards: q.rewards?.shards ?? 0 };
    if (r.xp !== table[i][0] || r.gold !== table[i][1] || r.shards !== 0) out.push(`${pack.slug}: ${q.id} rewards ${r.xp}/${r.gold}/${r.shards}, want ${table[i][0]}/${table[i][1]}/0`);
  });
  const want = HASHBURY_BOSS_REWARD[difficulty], b = pack.boss.rewards ?? {};
  if ((b.xp ?? 0) !== want.xp || (b.gold ?? 0) !== want.gold || (b.shards ?? 0) !== want.shards) {
    out.push(`${pack.slug}: boss ${pack.boss.id} rewards ${b.xp ?? 0}/${b.gold ?? 0}/${b.shards ?? 0}, want ${want.xp}/${want.gold}/${want.shards}`);
  }
  return out;
}
