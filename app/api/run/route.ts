import { NextResponse } from "next/server";
import { findChallenge, loadRunPack, runChallengeIds } from "../../../lib/quests";
import { practiceState } from "../../../lib/progress-practice-server";
import { applyAuthoritativeClear, creditPartyClear, grantPartyReward, readServerProgress, recordRunActivity, serverOwned, type RewardGrant } from "../../../lib/progress-store";
import { getPartyStore } from "../../../lib/party-store";
import { partyLockFor } from "../../../lib/party-lock-server";
import { pingTopics } from "../../../lib/realtime";
import { activityDay } from "../../../lib/activity";
import { parseSourceBlocked } from "../../../lib/grading";
import { createRateLimiter, createUsageLimiter } from "../../../lib/rate-limit";
import { parseRunRequest, RunValidationError } from "../../../lib/run-contract";
import { RunnerBoundaryError, submitToRunner } from "../../../lib/runner-client";
import { currentSession } from "../../../lib/session";
import { JsonRequestError, readCappedJson } from "../../../lib/read-json-request";
import { creditPlan, practiceFields } from "../../../lib/progress-practice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const runLimit = createRateLimiter({ limit: 30, windowMs: 60_000 });
// The runner has few slots, so a session gets one at a time and a bounded share of runner time.
// Slow (for example non-terminating) submissions use the share up quickly; normal ones barely touch it.
const runnerTime = createUsageLimiter({ budget: 20_000, windowMs: 60_000, maxConcurrent: 1 });
const MAX_RUN_BODY_BYTES = 25_024;

export async function POST(request: Request) {
  try {
    // Everything that can reject a request happens before the runner is asked to execute anything.
    const session = await currentSession();
    if (!session) return NextResponse.json({ error: "Sign in before running code.", code: "unauthorized" }, { status: 401 });
    const limit = runLimit(session.rateLimitKey);
    if (!limit.allowed) {
      return NextResponse.json({ error: `Too many runs. Try again in ${limit.retryAfterSeconds}s.`, code: "rate_limited" }, { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } });
    }
    // `localDate` (the browser's "YYYY-MM-DD") only dates the streak; it never reaches the runner.
    const body = await readCappedJson(request, MAX_RUN_BODY_BYTES);
    const { localDate, ...runBody } = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    const payload = parseRunRequest(body && typeof body === "object" && !Array.isArray(body) ? runBody : body, runChallengeIds());
    // A region or a problem set (quests only, no boss): lib/quests.ts.
    const pack = loadRunPack(payload.packSlug);
    const challenge = findChallenge(pack, payload.challengeId);
    const { cleared } = await readServerProgress(session.progressKey);
    // Unlocks (the challenge's own requirements, the Hashbury errand chain, the Spun Vault switch) and the party claim
    // (C3: a claimed quest is played in the leader's world, so it isn't practice): lib/progress-practice-server.ts,
    // the same answer /api/progress uses for hints and the solution.
    const { missing, partyClaim } = await practiceState(session.progressKey, pack, challenge, cleared);
    const store = await getPartyStore();
    // Party lock: a member of a running party questline may grade only what the party rule lets them open
    // (lib/party-lock.ts). The party boss itself is graded by /api/party/boss.
    const lock = await partyLockFor(store, session.progressKey, session.displayName, challenge.id);
    if (!lock.allowed) return NextResponse.json({ error: lock.reason, code: "party_locked" }, { status: 409 });
    // Practice mode (lib/progress-practice.ts): a question still locked in the campaign is graded like any other, but
    // nothing below may credit it. `missing` comes from the server's own `cleared`; the request can't claim otherwise.
    const practice = (mode: "run" | "submit", passed: boolean) => creditPlan({ mode, passed, missing, partyClaim: Boolean(partyClaim) });

    const slot = runnerTime.begin(session.rateLimitKey);
    if (!slot.allowed) {
      const error = slot.reason === "busy" ? "Your previous run is still in progress." : `You have used your runner time for now. Try again in ${slot.retryAfterSeconds}s.`;
      return NextResponse.json({ error, code: "rate_limited" }, { status: 429, headers: { "retry-after": String(slot.retryAfterSeconds) } });
    }
    const startedAt = Date.now();
    let result: Record<string, unknown>;
    try {
      result = await submitToRunner(payload);
    } catch (error) {
      // Every runner instance was full, even after one retry: the Submit was never graded, so it doesn't
      // count against the player's run limit.
      if (error instanceof RunnerBoundaryError && error.code === "queue_full") runLimit.refund(session.rateLimitKey);
      throw error;
    } finally {
      runnerTime.end(session.rateLimitKey, Date.now() - startedAt);
    }

    // The code broke this challenge's source rule (e.g. no dividing) and nothing ran. Return before anything that
    // counts: no streak day, no clear, no reward, no party clear. The browser records no attempt for it either.
    // (The per-session rate and runner-time limits above still apply: they protect the runner, they aren't attempts.)
    const blocked = parseSourceBlocked(result);
    if (blocked) {
      return NextResponse.json({
        ...blocked,
        ...practiceFields(practice(payload.mode, false)),
        mode: payload.mode,
        pack: { id: pack.id, slug: pack.slug, title: pack.title },
        challenge: { id: challenge.id, title: challenge.title },
        progress: serverOwned(await readServerProgress(session.progressKey))
      });
    }

    // Only Submit counts as training today (streak + training calendar): Run basic normally runs in the
    // player's browser, where the server can't see or verify it. This route only sees Run as the fallback.
    // Never fails the run: e.g. before migration 202610060001 is applied the streak simply doesn't advance.
    const plan = practice(payload.mode, result.passed === true);
    if (plan.activity) {
      try {
        await recordRunActivity(session.progressKey, activityDay(localDate, new Date()));
      } catch (error) {
        console.error("quest-coder: could not record training activity", error instanceof Error ? error.message : error);
      }
    }

    let reward: RewardGrant | null = null;
    let party: { cleared: true; leaderWorld: boolean } | null = null;
    if (plan.clear) {
      const clear = {
        challengeId: challenge.id,
        baseXp: challenge.rewards?.xp ?? 0,
        shards: challenge.rewards?.shards ?? 0,
        gold: challenge.rewards?.gold ?? 0,
        skill: pack.rewards?.skill?.id,
        hintMultiplier: pack.rewards?.xp?.hintAssistedMultiplier,
        solutionMultiplier: pack.rewards?.xp?.solutionAssistedMultiplier,
        // Rematches are for a region's boss only; a problem set has neither boss nor review.
        review: pack.boss && challenge.id === pack.boss.id && pack.review?.enabled ? { packSlug: pack.slug, topic: pack.concepts[0] ?? pack.title, schedule: pack.review.defaultSchedule } : undefined
      };
      // Rewards are paid once per player and quest, ever (solo first clear or party reward); clears can repeat.
      const store = await getPartyStore();
      const rewardedInParty = await store.rewarded(session.progressKey, challenge.id).catch(() => false);
      const partyClear = partyClaim ? await store.recordClear(session.progressKey, challenge.id) : null;
      if (partyClear && partyClear.leader !== session.progressKey) {
        // A member in the leader's world: the clear moves the leader's campaign; the solver gets the rewards
        // unless they already had them, and their own campaign stays where it is.
        await creditPartyClear(partyClear.leader, challenge.id);
        reward = partyClear.firstReward && !cleared[challenge.id] ? await grantPartyReward(session.progressKey, clear) : null;
        party = { cleared: true, leaderWorld: true };
      } else if (rewardedInParty && !cleared[challenge.id]) {
        // Already rewarded in a party: this clear counts in your campaign, without paying again.
        await creditPartyClear(session.progressKey, challenge.id);
        if (partyClear) party = { cleared: true, leaderWorld: false };
      } else {
        reward = (await applyAuthoritativeClear(session.progressKey, clear)).grant;
        if (partyClear) party = { cleared: true, leaderWorld: false };
      }
      if (partyClear) await pingTopics(partyClear.topics);
    }
    return NextResponse.json({
      ...result,
      pack: { id: pack.id, slug: pack.slug, title: pack.title },
      challenge: { id: challenge.id, title: challenge.title },
      mode: payload.mode,
      ...practiceFields(plan),
      reward,
      party,
      progress: serverOwned(await readServerProgress(session.progressKey)),
      security: { profile: "isolated-runner-service-v1", grading: "authoritative-execution", fallback: "disabled" }
    });
  } catch (error) {
    if (error instanceof JsonRequestError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    if (error instanceof RunValidationError) return NextResponse.json({ error: error.message, code: "invalid_request" }, { status: 400 });
    if (error instanceof RunnerBoundaryError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    return NextResponse.json({ error: "Unable to process this run.", code: "internal_error" }, { status: 500 });
  }
}
