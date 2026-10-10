/**
 * Practice mode (Eric, 2026-10-09, addendum 1 §2): "The campaign is for fun; in Quests every question should be
 * accessible." A question the campaign still has locked is fully gradable, but it earns nothing until it unlocks.
 *
 * This module is the one place that decides, for a graded Run/Submit, which progress writes may happen. It is pure
 * (no JSON, no store), so node unit tests import it directly (tests/unit/progress-practice.test.ts). The run route
 * (app/api/run/route.ts) asks it before every write; the browser is never trusted for this: `missing` is computed on
 * the server from the server's own `cleared` (lib/quests.ts `missingPrerequisites`), and the run contract rejects any
 * extra request field (lib/run-contract.ts), so a client cannot send `practice: false`.
 *
 * Practice blocks: the clear, XP / gold / shards / skill XP, plates and the Town Key (derived from clears), the review
 * schedule, activity / streak, unlocks of later questions (derived from clears) and anything passed to the next errand.
 * A party claim is not practice: a member's claimed quest is played in the leader's world (party C3), unchanged.
 */

import { hintsSeen, solutionSeen, type ServerOwnedProgress } from "./progress.ts";

export type CreditInput = {
  mode: "run" | "submit";
  /** The runner's verdict for this request. */
  passed: boolean;
  /** Unmet requirement ids, as the server computes them (empty = unlocked). */
  missing: readonly string[];
  /** The player holds a party claim on this quest in the party's region (played in the leader's world). */
  partyClaim: boolean;
};

export type CreditPlan = {
  /** Locked in the player's campaign and not a party claim: graded, never credited. */
  practice: boolean;
  /** Unmet requirement ids returned to the browser with a practice result (server truth). */
  missing: string[];
  /** Record a training day (streak + calendar). Only a credited Submit counts. */
  activity: boolean;
  /** Apply the clear and its rewards/review (solo or party crediting). */
  clear: boolean;
};

export function creditPlan(input: CreditInput): CreditPlan {
  const practice = !input.partyClaim && input.missing.length > 0;
  return {
    practice,
    missing: practice ? [...input.missing] : [],
    activity: !practice && input.mode === "submit",
    clear: !practice && input.mode === "submit" && input.passed === true
  };
}

/** The `practice` / `missing` fields every graded Run/Submit response carries (the backend → UI shape). */
export function practiceFields(plan: CreditPlan): { practice: boolean; missing?: string[] } {
  return plan.practice ? { practice: true, missing: plan.missing } : { practice: false };
}

// ── help in practice is free and remembered (Eric, rounds 3 + 4) ─────────────────────────────────────────────────

/**
 * What a hint / Show solution request does, decided by the server from STORED counts only (never from a client
 * count). The text itself always comes from `revealedContent` (lib/quests.ts), which shows recorded and practice help
 * together.
 * - In practice (locked, no party claim / party boss): the next hint, or the solution, is stored in `practiceRevealed`
 *   (free: the reward SQL, applyClear, applyPartyReward and nextReview never read it).
 * - Not in practice: help already seen (recorded, or free in practice before the unlock) is shown again without
 *   recording anything; only a NEW hint (index max(recorded, practice) + 1) or a first-time solution is recorded in
 *   `hintsOpened` / `solutionOpened`, so today's multipliers apply to it.
 * - Nothing new left (every hint shown, or the solution already shown): `already_seen`, nothing is written.
 */
export type HelpAction = "practice_hint" | "practice_solution" | "record_hint" | "record_solution" | "already_seen";

export function helpAction(
  kind: "hint" | "solution",
  inPractice: boolean,
  progress: Pick<ServerOwnedProgress, "hintsOpened" | "solutionOpened" | "practiceRevealed">,
  challengeId: string,
  hintTotal: number
): HelpAction {
  if (kind === "hint") {
    if (hintsSeen(progress, challengeId) >= Math.max(0, hintTotal)) return "already_seen";
    return inPractice ? "practice_hint" : "record_hint";
  }
  if (solutionSeen(progress, challengeId)) return "already_seen";
  return inPractice ? "practice_solution" : "record_solution";
}
