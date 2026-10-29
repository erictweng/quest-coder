/**
 * Interactive problem playgrounds, keyed by challenge id. Each one is self-contained (own state,
 * default input = the first LeetCode example) and shows WHAT the problem asks in three steps:
 * Input (editable, with constraint warnings) → Predict (lift-the-flap answer) → Watch it (a
 * definition-level step-through). Answers come from brute-force/scan oracles in lib/playground,
 * never from the hidden solution. `compact` is the narrower combat-log variant.
 */
import type { ComponentType } from "react";
import { IslandsPlayground } from "./islands-playground";
import { StairsPlayground } from "./stairs-playground";
import { TwoSumPlayground } from "./two-sum-playground";

export type PlaygroundProps = { compact?: boolean };

export const PLAYGROUNDS: Record<string, ComponentType<PlaygroundProps>> = {
  "boss-pennywhistle-1": TwoSumPlayground, // LeetCode 1 · Two Sum
  "boss-old-bramblehorn": StairsPlayground, // LeetCode 70 · Climbing Stairs
  "lc-200-number-of-islands": IslandsPlayground // LeetCode 200 · Number of Islands
};

export function hasPlayground(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(PLAYGROUNDS, id);
}

export { IslandsPlayground, StairsPlayground, TwoSumPlayground };
