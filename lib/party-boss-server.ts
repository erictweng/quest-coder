import { getBossStore } from "./party-boss-store";
import { BossService } from "./party-boss-service";
import { listPackSlugs, loadQuestPack } from "./quests";

let service: BossService | null = null;
/** The boss fight service over the configured store (server only). */
export async function getBossService() {
  if (!service) {
    const store = await getBossStore();
    service = new BossService({ store, pack: (slug) => (listPackSlugs().includes(slug) ? loadQuestPack(slug) : null) });
  }
  return service;
}
