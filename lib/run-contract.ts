export const RUN_SCHEMA_VERSION = "quest-coder.run.v1" as const;
/**
 * Every region the app may send to the runner, with its exact challenge ids (same list as the runner's
 * runner/private_pack.py ALLOWED_PACKS; tests/unit/pack-registry.test.ts checks both against content/).
 * Hashbury errand packs are registered here like any region (one line per errand, in errand order, after the rest).
 */
export const PACK_CHALLENGE_IDS: Readonly<Record<string, readonly string[]>> = {
  "forest-of-patience-climbing-stairs": ["patience-pip-nests", "patience-ulla-moths", "patience-mallow-thorns", "boss-old-bramblehorn"],
  "spun-vault-binary-search": ["vault-keepers-ledger", "vault-find-the-seam", "vault-smooth-stretch", "boss-mimic-king"],
  "tutorial-island-royal-joust": ["joust-read-the-shout", "joust-write-it-down", "joust-doesnt-count", "joust-crowd-goes-wild", "joust-combo", "boss-grand-tournament"],
  "tutorial-island-picky-dragon": ["dragon-chests-wanted", "dragon-count-one-chest", "dragon-ooh-shiny", "dragon-whole-queue", "boss-big-pick"],
  "tutorial-island-wobblesworth": ["wobble-read-dance-card", "wobble-so-many-lefts", "wobble-one-step", "wobble-whole-dance", "boss-home-yet"],
  "tutorial-island-masquerade": ["masq-mirror-spell", "masq-how-many-dukes", "masq-tally-book", "masq-every-letter", "masq-one-of-a-kind", "boss-prize-originality"],
  "tutorial-island-numerology-goblin": ["goblin-peek-last-coin", "goblin-snip", "goblin-digit-stew", "goblin-tax-form", "goblin-digits-divide", "boss-shrinking-spell"],
  "hashbury-bramble": ["hashbury-bramble-771", "hashbury-bramble-1832", "hashbury-bramble-2351", "boss-bramble-217"],
  "hashbury-fizzwick": ["hashbury-fizzwick-1941", "hashbury-fizzwick-387", "hashbury-fizzwick-383", "boss-fizzwick-242"],
  "hashbury-pennywhistle": ["hashbury-pennywhistle-1512", "hashbury-pennywhistle-2006", "hashbury-pennywhistle-219", "boss-pennywhistle-1"],
  "hashbury-quill": ["hashbury-quill-2273", "hashbury-quill-1282", "boss-quill-49"],
  "hashbury-marta": ["hashbury-marta-169", "hashbury-marta-1051", "hashbury-marta-1207", "boss-marta-347"],
  "hashbury-coo": ["hashbury-coo-1678", "hashbury-coo-1309", "boss-coo-271"],
  "hashbury-pepperpot": ["hashbury-pepperpot-1822", "hashbury-pepperpot-1480", "hashbury-pepperpot-724", "boss-pepperpot-238"],
  "hashbury-rosalind": ["hashbury-rosalind-867", "hashbury-rosalind-566", "hashbury-rosalind-2133", "boss-rosalind-36"],
  "hashbury-ned": ["hashbury-ned-485", "hashbury-ned-268", "boss-ned-128"],
  // Problem sets (quests only, no boss).
  "problems-graphs": ["lc-200-number-of-islands"],
  "problems-two-pointers": ["lc-125-valid-palindrome", "lc-11-container-with-most-water", "lc-15-three-sum", "lc-167-two-sum-ii-input-array-is-sorted", "lc-42-trapping-rain-water"],
  "problems-sliding-window": ["lc-121-best-time-to-buy-and-sell-stock", "lc-3-longest-substring-without-repeating-characters", "lc-424-longest-repeating-character-replacement", "lc-567-permutation-in-string", "lc-76-minimum-window-substring", "lc-239-sliding-window-maximum"],
  "problems-stack": ["lc-20-valid-parentheses", "lc-22-generate-parentheses", "lc-150-evaluate-reverse-polish-notation", "lc-739-daily-temperatures", "lc-853-car-fleet", "lc-84-largest-rectangle-in-histogram"],
  "problems-binary-search": ["lc-74-search-a-2d-matrix", "lc-875-koko-eating-bananas", "lc-4-median-of-two-sorted-arrays"],
  "problems-intervals": ["lc-252-meeting-rooms", "lc-56-merge-intervals", "lc-57-insert-interval", "lc-253-meeting-rooms-ii", "lc-435-non-overlapping-intervals", "lc-1851-minimum-interval-to-include-each-query"],
  "problems-greedy": ["lc-45-jump-game-ii", "lc-53-maximum-subarray", "lc-55-jump-game", "lc-134-gas-station", "lc-678-valid-parenthesis-string", "lc-763-partition-labels", "lc-846-hand-of-straights", "lc-1899-merge-triplets-to-form-target-triplet"],
  "problems-bit-manipulation": ["lc-136-single-number", "lc-190-reverse-bits", "lc-191-number-of-1-bits", "lc-268-missing-number", "lc-338-counting-bits", "lc-7-reverse-integer", "lc-371-sum-of-two-integers"],
  "problems-math-geometry": ["lc-66-plus-one", "lc-202-happy-number", "lc-43-multiply-strings", "lc-54-spiral-matrix"],
  "problems-heap": ["lc-1046-last-stone-weight", "lc-215-kth-largest-element-in-an-array", "lc-621-task-scheduler", "lc-973-k-closest-points-to-origin"],
  "problems-backtracking": ["lc-17-letter-combinations-of-a-phone-number", "lc-39-combination-sum", "lc-40-combination-sum-ii", "lc-46-permutations", "lc-78-subsets", "lc-79-word-search", "lc-90-subsets-ii", "lc-131-palindrome-partitioning", "lc-51-n-queens"],
  "problems-tries": ["lc-212-word-search-ii"],
  "problems-1d-dp": ["lc-91-decode-ways", "lc-139-word-break", "lc-152-maximum-product-subarray", "lc-198-house-robber", "lc-213-house-robber-ii", "lc-300-longest-increasing-subsequence", "lc-322-coin-change", "lc-416-partition-equal-subset-sum", "lc-647-palindromic-substrings"],
  "problems-2d-dp": ["lc-62-unique-paths", "lc-72-edit-distance", "lc-97-interleaving-string", "lc-309-best-time-to-buy-and-sell-stock-with-cooldown", "lc-494-target-sum", "lc-518-coin-change-ii", "lc-1143-longest-common-subsequence", "lc-10-regular-expression-matching", "lc-115-distinct-subsequences", "lc-312-burst-balloons", "lc-329-longest-increasing-path-in-a-matrix"],
  "problems-graphs-pylearn": ["lc-207-course-schedule", "lc-261-graph-valid-tree", "lc-323-number-of-connected-components-in-an-undirected-graph", "lc-417-pacific-atlantic-water-flow", "lc-684-redundant-connection", "lc-695-max-area-of-island", "lc-994-rotting-oranges", "lc-127-word-ladder"],
  "problems-advanced-graphs": ["lc-743-network-delay-time", "lc-787-cheapest-flights-within-k-stops", "lc-1584-min-cost-to-connect-all-points", "lc-332-reconstruct-itinerary", "lc-778-swim-in-rising-water"]
};

export type RunMode = "run" | "submit";
export type RunRequest = {
  source: string;
  packSlug: string;
  challengeId: string;
  mode: RunMode;
};

/** `packs`: the allowlist to check against. The run route passes lib/quests.ts `runChallengeIds()` (this list plus test packs). */
export function parseRunRequest(value: unknown, packs: Readonly<Record<string, readonly string[]>> = PACK_CHALLENGE_IDS): RunRequest {
  if (!value || typeof value !== "object") throw new RunValidationError("request body must be an object");
  const body = value as Record<string, unknown>;
  const allowedFields = new Set(["source", "packSlug", "challengeId", "mode"]);
  const unknownField = Object.keys(body).find((key) => !allowedFields.has(key));
  if (unknownField) throw new RunValidationError(`unknown field: ${unknownField}`);
  if (typeof body.source !== "string" || !body.source.trim()) throw new RunValidationError("source must be a non-empty Python string");
  if (Buffer.byteLength(body.source, "utf8") > 24_000) throw new RunValidationError("source exceeds 24000 byte public limit");
  const challengeIds = typeof body.packSlug === "string" && Object.hasOwn(packs, body.packSlug) ? packs[body.packSlug] : null;
  if (!challengeIds) throw new RunValidationError("unknown pack");
  if (typeof body.challengeId !== "string" || !challengeIds.includes(body.challengeId)) throw new RunValidationError("unknown challenge");
  if (body.mode !== "run" && body.mode !== "submit") throw new RunValidationError("mode must be run or submit");
  return { source: body.source, packSlug: body.packSlug as string, challengeId: body.challengeId, mode: body.mode };
}

export class RunValidationError extends Error {}
