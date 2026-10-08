import { clamp01, easeIn, easeOut } from "./story-beats.ts";

/** Intro-only poses: never inferred from, or substituted for, a submitted program. */
export const FOREST_BEATS = {
  pip: ["wren", "approach", "hello", "chatter", "protect", "request", "piles", "ask", "empty", "return", "output"],
  ulla: ["swoop", "bonk", "stump", "sign", "goal", "movement", "route-left", "route-right", "cave-six", "notebook"],
  mallow: ["unveil", "catch", "erase", "worry", "brush", "chalk", "base", "sum", "build", "output"],
} as const;
export type ForestActor = keyof typeof FOREST_BEATS;
export type ForestPose = {
  actor: ForestActor; action: string; u: number;
  playerX: number; actorX: number; actorY: number; wing: number;
  fall: number; hand: number; rows: number; tokenX: number; tokenY: number; answer: number;
};
export const ROOT_ROWS = [[1], [1, 1], [1, 2, 1], [1, 3, 3, 1], [1, 4, 6, 4, 1], [1, 5, 10, 10, 5, 1]];
export function forestPose(actor: ForestActor, action: string, progress: number): ForestPose {
  const u = clamp01(progress), v = easeOut(u);
  const segment = Math.min(2, Math.floor(u * 3)), local = clamp01(u * 3 - segment);
  const returning = action === "return";
  return {
    actor, action, u,
    playerX: action === "approach" ? 3 + v * 20 : 23,
    actorX: actor === "pip" ? (action === "protect" ? 60 - v * 15 : ["request", "piles", "ask", "empty", "return", "output"].includes(action) ? 45 : 60)
      : actor === "ulla" ? action === "swoop" ? 145 - v * 60 : action === "bonk" ? 85 + Math.min(u / .45, 1) * 22 - Math.max(0, u - .45) * 12 : 100 : 126,
    actorY: actor === "ulla" ? action === "swoop" ? 10 + v * 22 : action === "bonk" ? 32 + easeIn(clamp01((u - .45) / .55)) * 29 : 61 : 66,
    wing: Math.sin(u * Math.PI * 8) * (action === "swoop" || action === "bonk" ? 5 : 0),
    fall: easeIn(clamp01(u / .75)),
    hand: v,
    rows: action === "erase" ? (u < .4 ? 6 : Math.max(1, 6 - Math.floor((u - .4) * 10))) : action === "build" ? Math.min(3, 1 + Math.floor(u * 3)) : ["worry", "brush", "chalk", "base"].includes(action) ? 1 : ["sum", "output"].includes(action) ? 3 : 6,
    tokenX: returning ? 126 - (segment + (segment < 2 ? local : 0)) * 32 : 62 + (segment + (segment < 2 ? local : 0)) * 32,
    tokenY: 43 - Math.sin(local * Math.PI) * 12,
    answer: [1, 6, 8][segment],
  };
}
