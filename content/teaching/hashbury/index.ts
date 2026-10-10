/**
 * Hashbury scene registry: every released Hashbury question's scene data, validated at import (fail closed).
 *
 * An errand PR adds, per question: `content/teaching/hashbury/<challengeId>.json` (schema v1, see README.md here and
 * lib/hashbury-scenes.ts), one import below and one entry in SCENES. Nothing else on the UI side.
 */
import { sceneRegistry, type HashburyScene } from "../../../lib/hashbury-scenes";

// ── errand PRs: one import per question ──────────────────────────────────────────────────────────────

const SCENES: unknown[] = [
  // ── errand PRs: one entry per question ──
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
