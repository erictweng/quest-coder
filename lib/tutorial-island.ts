/**
 * Tutorial Island: a map category of its own for people who can't code yet, apart from the campaign chain
 * (Forest → Vault → …). It holds several questline packs played in order (questline N+1 opens after questline N's
 * boss) and optional side bosses that aren't needed to finish the island. The Forest is never locked behind it.
 *
 * A pack joins the island with a top-level `island` field:
 *   { "kind": "questline", "order": 4, "finale": true }   questline 4, the island's last one (the only Shard)
 *   { "kind": "side", "after": 1 }                          optional side boss, opens after questline 1's boss
 * Unlocks still live in content (`unlock.requiresQuestIds`, enforced by the server); tests/unit/tutorial-island.test.ts
 * checks that the content matches the order here.
 *
 * Pure module (no JSON imports) so node unit tests can import it.
 */

export const TUTORIAL_ISLAND = {
  id: "tutorial-island",
  name: "Tutorial Island",
  label: "Recommended for beginners",
  blurb: "Never written code before? Start here. Small quests with most of the code already written, then a boss you write yourself."
} as const;

export type IslandSlot = { kind: "questline"; order: number; finale?: boolean } | { kind: "side"; after: number };
type ChallengeLike = { id: string; unlock?: { requiresQuestIds?: string[] } };
export type IslandPackLike = { slug: string; title: string; status?: string; island?: IslandSlot | null; quests: ChallengeLike[]; boss: ChallengeLike };

/** Spec economy (Eric, 2026-10-06): questline totals by order. 30% to the quests, 70% to the boss; the finale adds the only Shard. */
export const ISLAND_QUESTLINE_REWARDS: Record<number, { xp: number; gold: number }> = {
  1: { xp: 60, gold: 20 },
  2: { xp: 80, gold: 27 },
  3: { xp: 100, gold: 33 },
  4: { xp: 120, gold: 40 }
};

export function isIslandPack(pack: { island?: unknown }): boolean {
  const slot = pack.island as IslandSlot | null | undefined;
  return Boolean(slot && (slot.kind === "questline" || slot.kind === "side"));
}

/** Campaign regions (the map's region chain) vs the island's packs. Order of `packs` is kept for the campaign. */
export function splitPacks<T extends { island?: unknown }>(packs: readonly T[]): { campaign: T[]; island: T[] } {
  return { campaign: packs.filter((pack) => !isIslandPack(pack)), island: packs.filter((pack) => isIslandPack(pack)) };
}

/** The island's questlines in play order, then its side bosses (by the questline they follow). */
export function islandLayout<T extends IslandPackLike>(packs: readonly T[]): { questlines: T[]; sides: T[] } {
  const slot = (pack: T) => pack.island as IslandSlot;
  const questlines = packs.filter((pack) => slot(pack)?.kind === "questline")
    .sort((a, b) => (slot(a) as { order: number }).order - (slot(b) as { order: number }).order);
  const sides = packs.filter((pack) => slot(pack)?.kind === "side")
    .sort((a, b) => (slot(a) as { after: number }).after - (slot(b) as { after: number }).after);
  return { questlines, sides };
}

/**
 * The boss a pack's first quest must require: the previous questline's boss (among the questlines that exist), or the
 * boss of the questline a side boss follows. `null` = open from the start (the first questline).
 */
export function requiredBossFor<T extends IslandPackLike>(pack: T, packs: readonly T[]): string | null {
  const { questlines } = islandLayout(packs);
  const slot = pack.island as IslandSlot;
  if (slot.kind === "side") {
    const before = questlines.filter((q) => (q.island as { order: number }).order <= slot.after);
    return before.length ? before[before.length - 1].boss.id : null;
  }
  const index = questlines.indexOf(pack);
  return index > 0 ? questlines[index - 1].boss.id : null;
}

export type IslandEntryState = "open" | "locked" | "cleared";
export type IslandEntry<T> = { pack: T; side: boolean; label: string; state: IslandEntryState; lockedBy: string | null };

/** What the map and Campaigns list: questlines in order (locked ones say which boss opens them), then side bosses. */
export function islandEntries<T extends IslandPackLike>(packs: readonly T[], cleared: Record<string, boolean>): IslandEntry<T>[] {
  const { questlines, sides } = islandLayout(packs);
  const entry = (pack: T, side: boolean, label: string): IslandEntry<T> => {
    const firstQuest = pack.quests[0] ?? pack.boss;
    const required = firstQuest.unlock?.requiresQuestIds ?? [];
    const lockedBy = required.find((id) => !cleared[id]) ?? null;
    const state: IslandEntryState = cleared[pack.boss.id] ? "cleared" : lockedBy ? "locked" : "open";
    return { pack, side, label, state, lockedBy };
  };
  return [
    ...questlines.map((pack) => {
      const slot = pack.island as { order: number; finale?: boolean };
      return entry(pack, false, `Questline ${slot.order}${slot.finale ? " · Finale" : ""}`);
    }),
    ...sides.map((pack) => entry(pack, true, "Optional side boss"))
  ];
}

/**
 * Packs players can see. Released packs always; "preview" packs only in preview mode (/?preview=island), which shows
 * nothing a direct link (/?quest=<id>) doesn't already open.
 */
export function visibleIslandPacks<T extends { status?: string; island?: unknown }>(packs: readonly T[], preview: boolean): T[] {
  return packs.filter((pack) => isIslandPack(pack) && (preview || pack.status !== "preview"));
}

export type StartChoice = "island" | "forest";
export const START_CHOICES: readonly StartChoice[] = ["island", "forest"];
export function isStartChoice(value: unknown): value is StartChoice {
  return value === "island" || value === "forest";
}

/**
 * Where Continue and "Up next" point for a player who chose the island and hasn't opened a quest yet: the first open
 * step of the first open questline. `null` = no island choice (or nothing open there), so the caller's default stands.
 */
export function islandStartQuest<T extends IslandPackLike>(choice: unknown, packs: readonly T[], cleared: Record<string, boolean>): string | null {
  if (choice !== "island") return null;
  const line = islandEntries(packs, cleared).find((entry) => !entry.side && entry.state === "open");
  return line ? [...line.pack.quests, line.pack.boss].find((item) => !cleared[item.id])?.id ?? null : null;
}

/**
 * Ask "Tutorial Island or jump right in?" only once, only to new players, and only when there is an island to play.
 * New = nothing cleared, no attempts, no XP. Existing players keep their state and are never asked.
 */
export function shouldAskStart(progress: {
  startChoice?: unknown;
  cleared: Record<string, boolean>;
  attempts: Record<string, unknown[]>;
  rewards: { xp: number };
}, islandAvailable: boolean): boolean {
  if (!islandAvailable || isStartChoice(progress.startChoice)) return false;
  if (Object.values(progress.cleared).some(Boolean)) return false;
  if (Object.values(progress.attempts).some((list) => Array.isArray(list) && list.length > 0)) return false;
  return !(progress.rewards.xp > 0);
}
