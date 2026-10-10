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

// ── help in practice is free (Eric, round 3) ──────────────────────────────────────────────────────────────────────

/**
 * Hints and Show solution on a question that is in practice (locked, no party claim) carry NO penalty later. They are
 * answered statelessly: the text is returned in the response and nothing is stored, so `hintsOpened` /
 * `solutionOpened` (the only inputs to the hint/solution multipliers, on the local store AND in the Supabase
 * `quest_coder_apply_clear` SQL) never see a practice reveal. No new stored field, no migration. On reload the browser
 * simply asks again (still free while the question is locked). Help opened while the question is unlocked is recorded
 * exactly as before, so today's multipliers apply.
 *
 * `count` = how many hints the browser wants shown (it shows them one at a time); clamped to 1..hints, default: one
 * more than any already recorded for this question (normally 1).
 */
export type HelpChallenge = { id: string; hints?: ReadonlyArray<{ text: string }>; solution: { code: string } };
export type Revealed = { hints: Record<string, string[]>; solutions: Record<string, string> };

export function practiceHintCount(challenge: HelpChallenge, requested: unknown, alreadyRecorded: number): number {
  const total = challenge.hints?.length ?? 0;
  if (total === 0) return 0;
  const wanted = typeof requested === "number" && Number.isInteger(requested) ? requested : alreadyRecorded + 1;
  return Math.max(1, Math.min(total, wanted));
}

/** The revealed text with a practice reveal added on top of what is stored (stored reveals are never reduced). */
export function withPracticeReveal(
  stored: Revealed,
  challenge: HelpChallenge,
  reveal: { kind: "hint"; count: number } | { kind: "solution" }
): Revealed {
  if (reveal.kind === "solution") return { hints: stored.hints, solutions: { ...stored.solutions, [challenge.id]: challenge.solution.code } };
  const have = stored.hints[challenge.id] ?? [];
  const texts = (challenge.hints ?? []).slice(0, Math.max(have.length, reveal.count)).map((hint) => hint.text);
  return { hints: { ...stored.hints, [challenge.id]: texts }, solutions: stored.solutions };
}
