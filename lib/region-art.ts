/**
 * How each region looks on the map, in Campaigns and in the boss finale: the prop scattered around it, its town,
 * and the art tile. Keyed by pack slug; unknown regions fall back to the forest look.
 */
export type RegionArt = { prop: "tree" | "chest"; town: string; tile: "forest" | "vault" };

const ART: Record<string, RegionArt> = {
  "forest-of-patience-climbing-stairs": { prop: "tree", town: "Haven Town", tile: "forest" },
  "spun-vault-binary-search": { prop: "chest", town: "Odo's Keep", tile: "vault" }
};

export function regionArt(slug: string): RegionArt {
  return ART[slug] ?? ART["forest-of-patience-climbing-stairs"];
}

/**
 * Regions the player has discovered: the first one, then each region whose previous region's boss is beaten.
 * The rest stay under the fog ("???") on the map and in Campaigns, and out of the counts.
 */
export function discoveredRegions<T extends { boss: { id: string } }>(packs: T[], cleared: Record<string, boolean>): T[] {
  const out: T[] = [];
  for (let index = 0; index < packs.length; index += 1) {
    if (index > 0 && !cleared[packs[index - 1].boss.id]) break;
    out.push(packs[index]);
  }
  return out;
}
