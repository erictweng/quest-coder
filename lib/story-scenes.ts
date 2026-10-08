/**
 * Story pictures: each id names a scene the story strip draws (components/solve/story-strip.tsx) and a pose
 * function from beat progress u (0..1) to the scene's state. Pure, so packs can be validated in unit tests and
 * every frame is deterministic. Motion follows the house rules: things that fall use ease-in (gravity) and land
 * with a small thud; things that grow use ease-out; crumbling uses ease-in.
 */
import { clamp01, easeIn, easeOut } from "./story-beats.ts";
import { FOREST_BEATS, forestPose, type ForestActor, type ForestPose } from "./forest-story.ts";

/** Old Bramblehorn's shrine (Forest of Patience). */
export type BrambleState = {
  /** 0 = under the loam, 1 = standing; a thud (±) lands him. */
  rise: number;
  /** 0..1 of the staircase grown. */
  stairs: number;
  /** The lowest steps show splinters. */
  cracks?: boolean;
  /** 0..1 lean towards the player (taunt). */
  lean?: number;
  taunt?: boolean;
  thought?: boolean;
  /** Translucent climber on `step`, lifted by `lift` viewBox units mid-move. */
  ghost?: { step: number; lift: number } | null;
  /** 0..1 of the two lowest steps dropping away. */
  crumble?: number;
  /** Seed glow phase (0..1, wraps). */
  seedGlow?: number;
};

export type StoryScene = { scene: "bramblehorn"; pose: (u: number) => BrambleState } | { scene: "forest"; pose: (u: number) => ForestPose };

const standing = { rise: 1, stairs: 1, cracks: true, lean: 1 };

/** The ghost climber shows a single step (0 → 1), rests, then a vault of two (1 → 3). */
function ghostMoves(u: number): { step: number; lift: number } {
  if (u < 0.4) { const v = clamp01(u / 0.4); return { step: v < 0.5 ? 0 : 1, lift: Math.sin(v * Math.PI) * 5 }; }
  if (u < 0.5) return { step: 1, lift: 0 };
  if (u < 0.9) { const v = clamp01((u - 0.5) / 0.4); return { step: v < 0.5 ? 1 : 3, lift: Math.sin(v * Math.PI) * 8 }; }
  return { step: 3, lift: 0 };
}

/** Rise with gravity over 80% of the beat, then a 2-frame thud (stretch up, settle down). */
function riseWithThud(u: number) {
  const rise = easeIn(clamp01(u / 0.8));
  const thud = u > 0.8 && u < 0.95 ? (u < 0.88 ? 0.03 : -0.02) : 0;
  return Math.min(1, rise) + thud;
}

const BRAMBLE_SCENES: Record<`bramblehorn/${string}`, Extract<StoryScene, { scene: "bramblehorn" }>> = {
  "bramblehorn/shrine": { scene: "bramblehorn", pose: (u) => ({ rise: 0, stairs: 0, seedGlow: u }) },
  "bramblehorn/uproot": { scene: "bramblehorn", pose: (u) => ({ rise: riseWithThud(u), stairs: 0, seedGlow: u }) },
  "bramblehorn/stairs": { scene: "bramblehorn", pose: (u) => ({ rise: 1, stairs: easeOut(clamp01(u / 0.8)), cracks: u > 0.8, seedGlow: u }) },
  "bramblehorn/taunt": { scene: "bramblehorn", pose: (u) => ({ rise: 1, stairs: 1, cracks: true, lean: easeOut(clamp01(u / 0.3)), taunt: u > 0.25, seedGlow: u }) },
  "bramblehorn/thought": { scene: "bramblehorn", pose: (u) => ({ ...standing, thought: u > 0.15, seedGlow: u }) },
  "bramblehorn/moves": { scene: "bramblehorn", pose: (u) => ({ ...standing, ghost: ghostMoves(u), seedGlow: u }) },
  "bramblehorn/crumble": { scene: "bramblehorn", pose: (u) => ({ ...standing, ghost: { step: 3, lift: 0 }, crumble: clamp01(u / 0.8), seedGlow: u }) },
  // Stills for the illustrated statement.
  "bramblehorn/panel-stairs": { scene: "bramblehorn", pose: () => ({ ...standing, seedGlow: 0.25 }) },
  "bramblehorn/panel-moves": { scene: "bramblehorn", pose: () => ({ ...standing, ghost: { step: 2, lift: 6 }, seedGlow: 0.25 }) },
  "bramblehorn/panel-crumble": { scene: "bramblehorn", pose: () => ({ ...standing, ghost: { step: 3, lift: 0 }, crumble: 1, seedGlow: 0.25 }) }
};

export const STORY_SCENES: typeof BRAMBLE_SCENES & Record<string, StoryScene> = { ...BRAMBLE_SCENES };
for (const actor of Object.keys(FOREST_BEATS) as ForestActor[]) {
  for (const action of FOREST_BEATS[actor]) {
    STORY_SCENES[`${actor}/${action}`] = { scene: "forest", pose: (u) => forestPose(actor, action, u) };
  }
}
export const STORY_PICTURE_IDS: ReadonlySet<string> = new Set(Object.keys(STORY_SCENES));
