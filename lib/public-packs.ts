/**
 * Every region's browser-safe pack (no solutions, no hint text, no hidden cases), in map order:
 * the first pack is region 1 on the world map. Adding a region = one import here, one in lib/quests.ts,
 * one entry in lib/run-contract.ts and runner/private_pack.py (tests/unit/pack-registry.test.ts checks them).
 */
import forestOfPatience from "../content/public/forest-of-patience-climbing-stairs.json";
import spunVault from "../content/public/spun-vault-binary-search.json";
// Tutorial Island packs sit off the region chain (see lib/tutorial-island.ts); their order here doesn't matter.
import royalJoust from "../content/public/tutorial-island-royal-joust.json";
import pickyDragon from "../content/public/tutorial-island-picky-dragon.json";
import wobblesworth from "../content/public/tutorial-island-wobblesworth.json";
import masquerade from "../content/public/tutorial-island-masquerade.json";
import numerologyGoblin from "../content/public/tutorial-island-numerology-goblin.json";
// Problem sets: no boss, no story, never on the map or in Campaigns; only the Quests page lists them.
import problemsGraphs from "../content/public/problems-graphs.json";
import problemsTwoPointers from "../content/public/problems-two-pointers.json";
import problemsSlidingWindow from "../content/public/problems-sliding-window.json";
import problemsStack from "../content/public/problems-stack.json";
import problemsBinarySearch from "../content/public/problems-binary-search.json";
import problemsIntervals from "../content/public/problems-intervals.json";
import problemsGreedy from "../content/public/problems-greedy.json";
import problemsBitManipulation from "../content/public/problems-bit-manipulation.json";
import problemsMathGeometry from "../content/public/problems-math-geometry.json";
import problemsHeap from "../content/public/problems-heap.json";
import problemsBacktracking from "../content/public/problems-backtracking.json";
import problemsTries from "../content/public/problems-tries.json";
import problems1dDp from "../content/public/problems-1d-dp.json";
import problems2dDp from "../content/public/problems-2d-dp.json";
import problemsGraphsPylearn from "../content/public/problems-graphs-pylearn.json";
import problemsAdvancedGraphs from "../content/public/problems-advanced-graphs.json";
// Hashbury errands (Region 1, off the region chain; lib/hashbury-errands.ts), in errand order.
import hashburyBramble from "../content/public/hashbury-bramble.json";
import hashburyFizzwick from "../content/public/hashbury-fizzwick.json";
import hashburyPennywhistle from "../content/public/hashbury-pennywhistle.json";
import hashburyQuill from "../content/public/hashbury-quill.json";
import hashburyMarta from "../content/public/hashbury-marta.json";
import hashburyCoo from "../content/public/hashbury-coo.json";
import hashburyPepperpot from "../content/public/hashbury-pepperpot.json";
import hashburyRosalind from "../content/public/hashbury-rosalind.json";
import hashburyNed from "../content/public/hashbury-ned.json";

export const PUBLIC_PACKS = [forestOfPatience, spunVault, royalJoust, pickyDragon, wobblesworth, masquerade, numerologyGoblin, hashburyBramble, hashburyFizzwick, hashburyPennywhistle, hashburyQuill, hashburyMarta, hashburyCoo, hashburyPepperpot, hashburyRosalind, hashburyNed] as const;

/** Problem sets (`problemSet: { category }`), in Quests-page order. Not regions: kept out of PUBLIC_PACKS. */
export const PROBLEM_SET_PACKS = [
  problemsTwoPointers, problemsSlidingWindow, problemsStack, problemsGraphs,
  problemsBinarySearch, problemsIntervals, problemsGreedy, problemsBitManipulation, problemsMathGeometry, problemsHeap, problemsBacktracking, problemsTries, problems1dDp, problems2dDp, problemsGraphsPylearn, problemsAdvancedGraphs,
] as const;

/** Regions players can see. A pack with status "preview" can be run through the API (for tests) but isn't shown yet. */
export const RELEASED_PACKS = PUBLIC_PACKS.filter((pack) => pack.status !== "preview");

export function findPublicPack(slug: string) {
  return PUBLIC_PACKS.find((pack) => pack.slug === slug) ?? PROBLEM_SET_PACKS.find((pack) => pack.slug === slug) ?? null;
}
