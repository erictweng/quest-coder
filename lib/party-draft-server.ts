import { getBossStore } from "./party-boss-store";
import { DraftService } from "./party-draft-service";
import { getDraftStore } from "./party-draft-store";
import { getPartyStore } from "./party-store";
import { listPackSlugs, loadQuestPack } from "./quests";

let service: DraftService | null = null;
/** The party START draft over the configured stores (server only). */
export async function getDraftService() {
  if (!service) {
    const [drafts, party, boss] = await Promise.all([getDraftStore(), getPartyStore(), getBossStore()]);
    service = new DraftService({
      drafts,
      party,
      lineup: (userId) => boss.context(userId),
      questsOf: (region) => (listPackSlugs().includes(region) ? loadQuestPack(region).quests.map((q) => q.id) : []),
      endBoss: (partyId) => boss.end(partyId)
    });
  }
  return service;
}
