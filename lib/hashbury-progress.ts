/**
 * Hashbury progress for the map, the solve screen and the Quests page (the backend ↔ UI contract). Pure and
 * server-safe: it reads only the browser-safe public packs, never solutions or hidden tests.
 *
 * The rules live in lib/hashbury-errands.ts (no JSON imports, so node unit tests import that file); this module binds
 * them to the registered packs (lib/public-packs.ts).
 */
import { PUBLIC_PACKS } from "./public-packs";
import { errandsFromPacks, type HashburyErrand, type HashburyPackLike } from "./hashbury-errands";

export type { HashburyStates } from "./hashbury";
export {
  HASHBURY_ERRAND_COUNT, HASHBURY_FINALE_N, errandNumber, errandsFromPacks, hashburyKeys, hashburyStartTarget, hashburyStates, isHashburyPack,
  isPractice, isReleased, missingRequirements, requiredQuestIds
} from "./hashbury-errands";
export type { HashburyErrand, HashburyPackLike, HashburyStepInfo } from "./hashbury-errands";

/** The registered errands, sorted by n: released packs only, unless `includePreview` (tests, /?preview links). */
export function hashburyErrands(opts: { includePreview?: boolean } = {}): HashburyErrand[] {
  return errandsFromPacks(PUBLIC_PACKS as unknown as HashburyPackLike[], opts);
}
