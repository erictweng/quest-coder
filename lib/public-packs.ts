/**
 * Every region's browser-safe pack (no solutions, no hint text, no hidden cases), in map order:
 * the first pack is region 1 on the world map. Adding a region = one import here, one in lib/quests.ts,
 * one entry in lib/run-contract.ts and runner/private_pack.py (tests/unit/pack-registry.test.ts checks them).
 */
import forestOfPatience from "../content/public/forest-of-patience-climbing-stairs.json";

export const PUBLIC_PACKS = [forestOfPatience] as const;

export function findPublicPack(slug: string) {
  return PUBLIC_PACKS.find((pack) => pack.slug === slug) ?? null;
}
