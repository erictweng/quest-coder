"use client";

import { useEffect, useState } from "react";
import { PixelSprite, type SpriteName } from "./medieval/sprites";

type Grant = { id: string; at: string; xp: number; shards: number; gold?: number; skill?: string; skillXp?: number };
type Toast = { key: string; icon: SpriteName; amount: string; label: string };
type Phase = "pending" | "in" | "hold" | "out";

export const TOAST_STAGGER_MS = 350;
export const TOAST_HOLD_MS = 4000;
const TOAST_FADE_MS = 600;

/** One line per reward, in the order they're announced. */
export function rewardLines(grant: Grant, skillName?: string): Toast[] {
  const lines: Toast[] = [{ key: "xp", icon: "sword", amount: `+${grant.xp}`, label: "XP" }];
  if (grant.skill && grant.skillXp) lines.push({ key: "skill", icon: "scroll", amount: `+${grant.skillXp}`, label: `${skillName ?? grant.skill} XP` });
  if (grant.gold) lines.push({ key: "gold", icon: "coin", amount: `+${grant.gold}`, label: "Gold" });
  if (grant.shards) lines.push({ key: "shards", icon: "gem", amount: `+${grant.shards}`, label: grant.shards === 1 ? "Shard" : "Shards" });
  return lines;
}

/**
 * Stardew-style reward notices: each reward slides in a beat after the last, holds, then fades on its own.
 * Purely an announcement: the reward was already granted and saved by the server. Screen readers hear
 * one summary sentence; the visual stack is hidden from them.
 */
export function RewardToasts({ grant, skillName }: { grant: Grant | null; skillName?: string }) {
  const [shown, setShown] = useState<{ id: string; lines: Toast[]; summary: string } | null>(null);
  const [phases, setPhases] = useState<Phase[]>([]);

  useEffect(() => {
    if (!grant) { setShown(null); return; }
    const lines = rewardLines(grant, skillName);
    setShown({ id: `${grant.id}@${grant.at}`, lines, summary: `Rewards: ${lines.map((line) => `${line.amount} ${line.label}`).join(", ")}.` });
    setPhases(lines.map(() => "pending"));
    const timers: number[] = [];
    const set = (index: number, phase: Phase) => setPhases((current) => current.map((value, i) => (i === index ? phase : value)));
    lines.forEach((_, index) => {
      const start = index * TOAST_STAGGER_MS;
      timers.push(window.setTimeout(() => set(index, "in"), start + 30));
      timers.push(window.setTimeout(() => set(index, "out"), start + TOAST_HOLD_MS));
    });
    timers.push(window.setTimeout(() => setShown(null), (lines.length - 1) * TOAST_STAGGER_MS + TOAST_HOLD_MS + TOAST_FADE_MS));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [grant, skillName]);

  if (!shown) return null;
  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">{shown.summary}</p>
      <div className="mq-loot-stack" aria-hidden="true" data-testid="reward-toasts">
        {shown.lines.map((line, index) => (
          <div key={`${shown.id}-${line.key}`} className="mq-loot" data-phase={phases[index] ?? "pending"} data-testid="reward-toast">
            <span className="mq-loot__tile"><PixelSprite name={line.icon} scale={3} /></span>
            <span className="mq-loot__bar"><b>{line.amount}</b> {line.label}</span>
          </div>
        ))}
      </div>
    </>
  );
}
