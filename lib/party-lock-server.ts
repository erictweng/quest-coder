import { partyLock, type PartyLock } from "./party-lock";
import { bossSummary } from "./party-boss-service";
import { getBossStore } from "./party-boss-store";
import { getAssistService } from "./party-assist-server";
import type { PartyStore } from "./party-store";
import { listPackSlugs, loadQuestPack } from "./quests";

/**
 * The party lock as the server sees it (server only): the same rule as the page (lib/party-lock.ts), fed the
 * same state /api/party would send this player (run claims, the boss fight, Assist rooms). Players without a
 * running party questline are allowed straight away, so solo grading costs one store read.
 */
export async function partyLockFor(store: PartyStore, userId: string, displayName: string, questId: string): Promise<PartyLock> {
  const { state } = await store.state(userId, displayName).catch(() => ({ state: null }));
  const party = state?.party;
  if (!state || !party?.run) return { allowed: true };
  const ctx = await (await getBossStore()).context(userId).catch(() => null);
  const boss = bossSummary(ctx, userId);
  const assists = ctx ? (await (await getAssistService()).summary(userId, ctx).catch(() => ({ assists: [] }))).assists : [];
  const labelOf = questLabels(party.run.region);
  return partyLock({ ...state, party: { ...party, boss, assists } }, questId, undefined, labelOf);
}

/** "Q2" for the run's quests, as the party card shows them. */
function questLabels(region: string): (quest: string) => string {
  if (!listPackSlugs().includes(region)) return (q) => q;
  const pack = loadQuestPack(region);
  const order = new Map(pack.quests.map((q, i) => [q.id, `Q${i + 1}`]));
  return (q) => order.get(q) ?? q;
}
