import { activityDay } from "./activity";
import { getBossStore } from "./party-boss-store";
import { parseSourceBlocked } from "./grading";
import { BossService, type GradeResult } from "./party-boss-service";
import { getPartyStore } from "./party-store";
import { applyAuthoritativeClear, creditPartyClear, grantPartyReward, readServerProgress, recordRunActivity, type RewardGrant } from "./progress-store";
import { findChallenge, listPackSlugs, loadQuestPack } from "./quests";
import { pingTopics } from "./realtime";
import { preflightOnRunner, submitToRunner } from "./runner-client";

/** "+210 XP · +70 gold · +1 Shard" */
function grantLine(grant: RewardGrant) {
  return [`+${grant.xp} XP`, grant.gold ? `+${grant.gold} gold` : "", grant.shards ? `+${grant.shards} Shard${grant.shards === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
}

async function grade(source: string, region: string, bossId: string): Promise<GradeResult> {
  const result = await submitToRunner({ source, packSlug: region, challengeId: bossId, mode: "submit" });
  // The shared code broke the boss's source rule: nothing ran, so there is no run to show and the fight goes on.
  const blocked = parseSourceBlocked(result);
  if (blocked) return { passed: false, passedCount: 0, total: 0, blocked: blocked.block };
  const cases = Array.isArray(result.cases) ? result.cases as Array<{ passed?: boolean }> : [];
  const execution = (result.execution ?? {}) as { suiteSize?: number };
  const { passed, status, replay, limits, schemaVersion, questId, language, startedAt } = result as Record<string, unknown>;
  const run = { passed: passed === true, status, cases, replay: replay ?? null, execution: result.execution ?? {}, limits, schemaVersion, questId, language, startedAt };
  return { passed: result.passed === true, passedCount: cases.filter((c) => c.passed === true).length, total: execution.suiteSize ?? cases.length, run };
}

/** A won party fight: the clear counts in the leader's world; every fighter gets the boss rewards once, ever. */
async function payout(fight: { leader: string; bossId: string; region: string; fighters: Array<{ userId: string; name: string }> }) {
  const pack = loadQuestPack(fight.region);
  const boss = findChallenge(pack, fight.bossId);
  const clear = {
    challengeId: boss.id,
    baseXp: boss.rewards?.xp ?? 0,
    shards: boss.rewards?.shards ?? 0,
    gold: boss.rewards?.gold ?? 0,
    skill: pack.rewards?.skill?.id,
    hintMultiplier: pack.rewards?.xp?.hintAssistedMultiplier,
    solutionMultiplier: pack.rewards?.xp?.solutionAssistedMultiplier,
    review: pack.review?.enabled ? { packSlug: pack.slug, topic: pack.concepts[0] ?? pack.title, schedule: pack.review.defaultSchedule } : undefined
  };
  const party = await getPartyStore();
  const lines: Array<{ name: string; text: string }> = [];
  if (!fight.fighters.some((f) => f.userId === fight.leader)) await creditPartyClear(fight.leader, boss.id);
  for (const f of fight.fighters) {
    const { cleared } = await readServerProgress(f.userId);
    if (f.userId === fight.leader) {
      if (!cleared[boss.id] && await party.rewarded(f.userId, boss.id)) {
        await creditPartyClear(f.userId, boss.id);
        lines.push({ name: f.name, text: "boss cleared in their world · rewards already earned in a party" });
      } else {
        const grant = (await applyAuthoritativeClear(f.userId, clear)).grant;
        lines.push({ name: f.name, text: grant ? `boss cleared in their world · ${grantLine(grant)}` : "boss cleared again · rewards already earned" });
      }
      continue;
    }
    if (cleared[boss.id] || !(await party.markRewarded(f.userId, boss.id))) {
      lines.push({ name: f.name, text: "rewards already earned for this boss" });
      continue;
    }
    const grant = await grantPartyReward(f.userId, clear);
    lines.push({ name: f.name, text: grant ? `${grantLine(grant)} · their own campaign doesn't move` : "no rewards" });
  }
  return lines;
}

let service: BossService | null = null;
/** The boss fight service over the configured store (server only). */
export async function getBossService() {
  if (!service) {
    const store = await getBossStore();
    service = new BossService({
      store,
      pack: (slug) => (listPackSlugs().includes(slug) ? loadQuestPack(slug) : null),
      grade,
      payout,
      activity: async (userId, localDate) => { await recordRunActivity(userId, activityDay(localDate, new Date())); },
      preflight: (source, region, bossId) => preflightOnRunner(source, region, bossId),
      notify: pingTopics
    });
  }
  return service;
}
