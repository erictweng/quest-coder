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
  "problems-sliding-window": ["lc-121-best-time-to-buy-and-sell-stock", "lc-3-longest-substring-without-repeating-characters", "lc-424-longest-repeating-character-replacement", "lc-567-permutation-in-string"],
  "problems-stack": ["lc-20-valid-parentheses", "lc-22-generate-parentheses", "lc-739-daily-temperatures", "lc-853-car-fleet", "lc-84-largest-rectangle-in-histogram"]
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
