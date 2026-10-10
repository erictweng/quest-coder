/**
 * Hashbury scene registry: every released Hashbury question's scene data, validated at import (fail closed).
 *
 * An errand PR adds, per question: `content/teaching/hashbury/<challengeId>.json` (schema v1, see README.md here and
 * lib/hashbury-scenes.ts), one import below and one entry in SCENES. Nothing else on the UI side.
 */
import { sceneRegistry, type HashburyScene } from "../../../lib/hashbury-scenes";

// ── errand PRs: one import per question (campaign order = the handoff chain) ─────────────────────────
// errand 1: bramble
import bramble771 from "./hashbury-bramble-771.json";
import bramble1832 from "./hashbury-bramble-1832.json";
import bramble2351 from "./hashbury-bramble-2351.json";
import bossBramble217 from "./boss-bramble-217.json";
// errand 2: fizzwick
import fizzwick1941 from "./hashbury-fizzwick-1941.json";
import fizzwick387 from "./hashbury-fizzwick-387.json";
import fizzwick383 from "./hashbury-fizzwick-383.json";
import bossFizzwick242 from "./boss-fizzwick-242.json";
// errand 3: pennywhistle
import pennywhistle1512 from "./hashbury-pennywhistle-1512.json";
import pennywhistle2006 from "./hashbury-pennywhistle-2006.json";
import pennywhistle219 from "./hashbury-pennywhistle-219.json";
import bossPennywhistle1 from "./boss-pennywhistle-1.json";
// errand 4: quill
import quill2273 from "./hashbury-quill-2273.json";
import quill1282 from "./hashbury-quill-1282.json";
import bossQuill49 from "./boss-quill-49.json";
// errand 5: marta
import marta169 from "./hashbury-marta-169.json";
import marta1051 from "./hashbury-marta-1051.json";
import marta1207 from "./hashbury-marta-1207.json";
import bossMarta347 from "./boss-marta-347.json";
// errand 6: coo
import coo1678 from "./hashbury-coo-1678.json";
import coo1309 from "./hashbury-coo-1309.json";
import bossCoo271 from "./boss-coo-271.json";
// errand 7: pepperpot
import pepperpot1822 from "./hashbury-pepperpot-1822.json";
import pepperpot1480 from "./hashbury-pepperpot-1480.json";
import pepperpot724 from "./hashbury-pepperpot-724.json";
import bossPepperpot238 from "./boss-pepperpot-238.json";
// errand 8: rosalind
import rosalind867 from "./hashbury-rosalind-867.json";
import rosalind566 from "./hashbury-rosalind-566.json";
import rosalind2133 from "./hashbury-rosalind-2133.json";
import bossRosalind36 from "./boss-rosalind-36.json";
// errand 9: ned
import ned485 from "./hashbury-ned-485.json";
import ned268 from "./hashbury-ned-268.json";
import bossNed128 from "./boss-ned-128.json";

const SCENES: unknown[] = [
  // ── errand PRs: one entry per question ──
  // errand 1: bramble
  bramble771,
  bramble1832,
  bramble2351,
  bossBramble217,
  // errand 2: fizzwick
  fizzwick1941,
  fizzwick387,
  fizzwick383,
  bossFizzwick242,
  // errand 3: pennywhistle
  pennywhistle1512,
  pennywhistle2006,
  pennywhistle219,
  bossPennywhistle1,
  // errand 4: quill
  quill2273,
  quill1282,
  bossQuill49,
  // errand 5: marta
  marta169,
  marta1051,
  marta1207,
  bossMarta347,
  // errand 6: coo
  coo1678,
  coo1309,
  bossCoo271,
  // errand 7: pepperpot
  pepperpot1822,
  pepperpot1480,
  pepperpot724,
  bossPepperpot238,
  // errand 8: rosalind
  rosalind867,
  rosalind566,
  rosalind2133,
  bossRosalind36,
  // errand 9: ned
  ned485,
  ned268,
  bossNed128,
];

/**
 * Non-production fixture scenes (tests/fixtures/hashbury-scenes/) never enter any bundle: Turbopack bundles a
 * `require` even inside a dead env branch (checked: it did), so the UI e2e injects them instead. Only a build made
 * with NEXT_PUBLIC_QUEST_CODER_E2E_FIXTURES=1 reads the injected list; in every other build the variable is undefined
 * (Turbopack leaves the check in the chunk, it can never be true), so only this global's name ships, never data.
 * Injected data goes through the same fail-closed validator.
 */
export const FIXTURE_SCENES_GLOBAL = "__QUEST_CODER_HASHBURY_FIXTURE_SCENES__";
const FIXTURE: unknown[] = process.env.NEXT_PUBLIC_QUEST_CODER_E2E_FIXTURES === "1" && typeof window !== "undefined"
  ? ((window as unknown as Record<string, unknown>)[FIXTURE_SCENES_GLOBAL] as unknown[] | undefined) ?? []
  : [];

const REGISTRY = sceneRegistry([...SCENES, ...FIXTURE]);

/** The scene for a challenge, or undefined (every non-Hashbury quest, and Hashbury quests without data). */
export const hashburyScene = (challengeId: string): HashburyScene | undefined => REGISTRY.get(challengeId);
export const hashburySceneIds = (): string[] => [...REGISTRY.keys()];
