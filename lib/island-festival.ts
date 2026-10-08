import type { RunResult } from "./game-types";

/** Public story contract: never accepts authoring programs, hints or traces. */
export type FestivalScene = { action: string; caption: string; ms: number; stage: "dragon" | "walk" | "masquerade" | "joust" | "goblin" | "dock"; animation: string; props: string[]; phase?: string; label?: string };
export type FestivalStory = { id: string; title: string; goal: string; openingScenes: FestivalScene[]; example: { input: Record<string, unknown>; expected: unknown }; success: string; handoff: string; reviewNotes: string[] };
export const FESTIVAL_FINAL_ID = "boss-grand-tournament";
export const FESTIVAL_FIRST_ID = "dragon-chests-wanted";
export function validateFestivalStories(stories: FestivalStory[]) {
  const ids = new Set<string>();
  const keys = ["id", "title", "goal", "openingScenes", "example", "success", "handoff", "reviewNotes"];
  for (const story of stories) {
    if (ids.has(story.id) || Object.keys(story).some(k => !keys.includes(k))) throw new Error(`Invalid festival story: ${story.id}`);
    ids.add(story.id);
    if (!story.id || !story.goal || !story.success || !story.handoff || !story.openingScenes.length) throw new Error(`Incomplete story: ${story.id}`);
    for (const scene of story.openingScenes) {
      if (Object.keys(scene).some(k => !["action", "caption", "ms", "stage", "animation", "props"].includes(k)) || !scene.action || !scene.caption || scene.ms < 1000 || scene.ms > 12000 || !["dragon", "walk", "masquerade", "joust", "goblin"].includes(scene.stage) || !Array.isArray(scene.props)) throw new Error(`Invalid scene: ${story.id}`);
    }
  }
}
/** Only an authoritative passing Submit may open the farewell. Never test return truthiness. */
export function festivalDepartureEligible(result: RunResult | null | undefined) {
  return Boolean(result?.questId === FESTIVAL_FINAL_ID && result.passed && result.execution.mode === "submit");
}
const dock = (phase: string, caption: string, action: string, ms = 4500): FestivalScene => ({ stage: "dock", phase, caption, action, ms, animation: "move", props: [] });
export const FESTIVAL_ARRIVAL: FestivalScene[] = [
  dock("arrive", "A boat reaches Puddlewick on Festival Day.", "The novice’s boat slides toward the village dock beneath a tangled festival banner."),
  dock("programme-flight", "The programme has found you. The village could use a helper.", "A loose festival programme blows from the banner down into the helper’s hands."),
  dock("welcome", "Marigold’s queue is first. The sunset tournament can wait.", "A dock steward points to the cave path while the helper holds the programme.")
];
export const FESTIVAL_DEPARTURE: FestivalScene[] = [
  dock("farewell", "With the festival resolved, your companions gather at the dock.", "Marigold, Wobblesworth and the herald gather beside the helper and boat."),
  dock("farewell", "You are ready now. It’s time to set you off.", "The companions turn toward the novice, with the waiting boat beyond.", 5500),
  dock("board", "The helper boards.", "The novice boards the boat. The programme stays tucked in their pocket.", 4000),
  dock("sailaway", "The boat leaves Tutorial Island.", "The boat and its passenger sail away from the Puddlewick pier.", 5000),
  { ...dock("harbour", "The first campaign city’s harbour comes into view.", "Buildings and a new pier come into view."), label: "First campaign city" }
];
