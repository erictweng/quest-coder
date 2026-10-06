import { getAssistStore } from "./party-assist-store";
import { AssistService } from "./party-assist-service";
import { getBossStore } from "./party-boss-store";
import { readServerProgress } from "./progress-store";
import { listPackSlugs, loadQuestPack } from "./quests";

let service: AssistService | null = null;
/** Party Assist over the configured stores (server only). */
export async function getAssistService() {
  if (!service) {
    const [store, boss] = await Promise.all([getAssistStore(), getBossStore()]);
    service = new AssistService({
      store,
      lineup: (userId) => boss.context(userId),
      draft: async (userId, quest) => {
        const code = (await readServerProgress(userId)).savedCode?.[quest];
        return typeof code === "string" && code.trim() ? code : null;
      },
      starter: (region, quest) => {
        if (!listPackSlugs().includes(region)) return null;
        return loadQuestPack(region).quests.find((q) => q.id === quest)?.starterCode ?? null;
      }
    });
  }
  return service;
}
