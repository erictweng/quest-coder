/**
 * How each region looks on the map, in Campaigns and in the boss finale: the prop scattered around it, its town,
 * and the art tile. Keyed by pack slug; unknown regions fall back to the forest look.
 */
/** `fireworks`: the boss-cleared fireworks theme (lib/fireworks.ts). */
export type RegionArt = { prop: "tree" | "chest"; town: string; tile: "forest" | "vault"; fireworks: "forest" | "vault" | "gold" };

const ART: Record<string, RegionArt> = {
  "forest-of-patience-climbing-stairs": { prop: "tree", town: "Haven Town", tile: "forest", fireworks: "forest" },
  "spun-vault-binary-search": { prop: "chest", town: "Odo's Keep", tile: "vault", fireworks: "vault" }
};

export function regionArt(slug: string): RegionArt {
  return ART[slug] ?? ART["forest-of-patience-climbing-stairs"];
}

type RegionPackLike = { slug: string; status?: string; boss: { id: string }; quests?: { id: string }[]; hashbury?: unknown };

const isErrand = (pack: { hashbury?: unknown }) => typeof (pack.hashbury as { n?: unknown } | null | undefined)?.n === "number";

/**
 * The boss of Hashbury's finale (errand 9) once its pack is released, else null. Released = status isn't "preview".
 * This one fact flips the Spun Vault switch (`discoveredRegions` here, `requiredQuestIds` in lib/hashbury-errands.ts).
 */
export function hashburyFinaleBossId(packs: readonly { status?: string; boss: { id: string }; hashbury?: unknown }[]): string | null {
  const finale = packs.find((pack) => isErrand(pack) && (pack.hashbury as { n: number }).n === 9 && pack.status !== "preview");
  return finale ? finale.boss.id : null;
}

/**
 * Regions the player has discovered. Hashbury's errand packs are never regions here (the town draws them), so they are
 * left out. The rest stay under the fog ("???") on the map and in Campaigns, and out of the counts.
 *
 * - **Until Hashbury's finale is released** (today): the first region, then each region whose previous region's boss
 *   is beaten (Forest of Patience → Old Bramblehorn → Spun Vault).
 * - **Once it is released** (the Spun Vault switch): side quests (the Forest) are always open; the first numbered
 *   region (the Vault) needs the finale's boss, each later one the previous region's boss. A region the player has
 *   already cleared something in stays discovered (nobody loses a Vault they had reached).
 *
 * `finaleBossId` defaults to the finale found in `packs`; pass it when `packs` holds no errand packs.
 */
export function discoveredRegions<T extends { boss: { id: string } }>(packs: T[], cleared: Record<string, boolean>, finaleBossId?: string | null): T[] {
  const regions = packs.filter((pack) => !isErrand(pack as { hashbury?: unknown }));
  const finale = finaleBossId === undefined ? hashburyFinaleBossId(packs as unknown as RegionPackLike[]) : finaleBossId;
  const out: T[] = [];
  if (!finale) {
    for (let index = 0; index < regions.length; index += 1) {
      if (index > 0 && !cleared[regions[index - 1].boss.id]) break;
      out.push(regions[index]);
    }
    return out;
  }
  let previousBoss = finale;
  for (const pack of regions) {
    const like = pack as unknown as RegionPackLike;
    if (isSideQuest(like.slug)) { out.push(pack); continue; }
    const reached = [...(like.quests ?? []), like.boss].some((c) => cleared[c.id]);
    if (!cleared[previousBoss] && !reached) break;
    out.push(pack);
    previousBoss = pack.boss.id;
  }
  return out;
}

/**
 * Packs that are side quests on the map (open from the start, never part of the numbered region chain). The Forest
 * of Patience became one when Hashbury took Region 1. Until Hashbury's finale is released the Forest's boss still
 * opens the Vault (`discoveredRegions`).
 */
export const SIDE_QUEST_SLUGS: ReadonlySet<string> = new Set(["forest-of-patience-climbing-stairs"]);
export const isSideQuest = (slug: string) => SIDE_QUEST_SLUGS.has(slug);

/**
 * The label a pack region shows on the map and in Campaigns: "Side quest", or "Region N". Hashbury (a map-only
 * region until its packs ship) is Region 1, so numbered packs start at 2.
 */
export function regionLabel(slugs: string[], index: number): string {
  const slug = slugs[index];
  if (isSideQuest(slug)) return "Side quest";
  return `Region ${1 + slugs.slice(0, index + 1).filter((s) => !isSideQuest(s)).length}`;
}
