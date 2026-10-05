"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { PixelSprite, type SpriteName } from "./medieval/sprites";
import { TOAST_STAGGER_MS } from "./reward-toasts";

export type { LevelUp } from "../lib/levels";
import type { LevelUp } from "../lib/levels";

const BANNER_HOLD_MS = 3500;
const BANNER_FADE_MS = 600;

/**
 * Quiet level-up ribbon across the top. Waits `delayMs` (so it follows the reward pop-ups), holds, then fades.
 * No click, no sound, no flashing.
 */
export function LevelUpBanner({ levelUp, delayMs }: { levelUp: LevelUp | null; delayMs: number }) {
  const [phase, setPhase] = useState<"hidden" | "in" | "out">("hidden");
  const [shown, setShown] = useState<LevelUp | null>(null);
  useEffect(() => {
    if (!levelUp) { setShown(null); setPhase("hidden"); return; }
    setShown(levelUp);
    setPhase("hidden");
    const timers = [
      window.setTimeout(() => setPhase("in"), delayMs),
      window.setTimeout(() => setPhase("out"), delayMs + BANNER_HOLD_MS),
      window.setTimeout(() => { setPhase("hidden"); setShown(null); }, delayMs + BANNER_HOLD_MS + BANNER_FADE_MS)
    ];
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [levelUp, delayMs]);
  if (!shown || phase === "hidden") return null;
  return (
    <div className="mq-levelup" data-phase={phase} role="status" aria-live="polite" data-testid="level-up-banner">
      <PixelSprite name="banner" scale={2} />
      <span><b>Level up!</b> Lv {shown.level} · {shown.title}</span>
      <span className="mq-levelup__next">Next: {shown.nextTitle} at {shown.nextAt} XP</span>
    </div>
  );
}

const INTRO_HOLD_MS = 4500;

/** First-time boss intro over the top of the editor. Never takes focus or blocks typing; fades or closes with ✕. */
export function BossIntro({ title, brief, onDone }: { title: string; brief: string; onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const fade = window.setTimeout(() => setLeaving(true), INTRO_HOLD_MS);
    const end = window.setTimeout(() => done.current(), INTRO_HOLD_MS + 600);
    return () => { window.clearTimeout(fade); window.clearTimeout(end); };
  }, []);
  return (
    <div className="mq-boss-intro" data-phase={leaving ? "out" : "in"} role="status" aria-live="polite" data-testid="boss-intro">
      <PixelSprite name="castle" scale={3} />
      <div className="min-w-0">
        <p className="mq-boss-intro__kicker">Boss encounter</p>
        <p className="mq-boss-intro__title">{title}</p>
        <p className="mq-boss-intro__brief">{brief}</p>
      </div>
      <button type="button" className="mq-boss-intro__close" aria-label="Close boss intro" onClick={() => done.current()}>✕</button>
    </div>
  );
}

export type Finale = {
  bossTitle: string;
  regionTitle: string;
  questsCleared: number;
  questsTotal: number;
  xp: number;
  gold: number;
  shards: number;
  skillName?: string;
  skillXp: number;
  levelUp: LevelUp | null;
};

type Line = { key: string; icon: SpriteName; text: string };

/** The three cards after a first boss clear: Boss cleared → Rewards → Next region. Click Next to advance; Escape jumps to the last card. */
export function BossFinale({ finale, onDone }: { finale: Finale; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { buttonRef.current?.focus(); }, [step]);
  const lines: Line[] = [
    ...(finale.levelUp ? [{ key: "level", icon: "banner" as const, text: `Level up! Lv ${finale.levelUp.level} · ${finale.levelUp.title}` }] : []),
    { key: "gold", icon: "coin", text: `+${finale.gold} Gold` },
    ...(finale.shards ? [{ key: "shards", icon: "gem" as const, text: `+${finale.shards} ${finale.shards === 1 ? "Shard" : "Shards"}` }] : []),
    { key: "xp", icon: "sword", text: `+${finale.xp} XP` },
    ...(finale.skillName && finale.skillXp ? [{ key: "skill", icon: "scroll" as const, text: `+${finale.skillXp} ${finale.skillName} XP` }] : [])
  ];
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => { if (event.key === "Escape" && step < 2) { event.preventDefault(); setStep(2); } };
  const headings = ["Boss cleared!", "Rewards", "Next region"];
  return (
    <div className="mq-finale-backdrop" data-testid="boss-finale">
      <div className="mq-finale mq-panel mq-panel--parchment" role="dialog" aria-modal="false" aria-labelledby="finale-title" onKeyDown={onKeyDown} data-step={step} key={step}>
        <p className="mq-finale__step">{step + 1} / 3</p>
        <h2 id="finale-title" className="mq-finale__title">{headings[step]}</h2>
        {step === 0 ? (
          <div className="mq-finale__body">
            <PixelSprite name="castle" scale={6} />
            <p><b>{finale.bossTitle}</b> defeated!</p>
            <p>{finale.regionTitle} cleared · {finale.questsCleared}/{finale.questsTotal} quests</p>
          </div>
        ) : step === 1 ? (
          <ul className="mq-finale__loot" aria-label="Rewards earned">
            {lines.map((line, index) => (
              <li key={line.key} className="mq-loot" data-phase="in" style={{ animationDelay: `${index * TOAST_STAGGER_MS}ms` }}>
                <span className="mq-loot__tile"><PixelSprite name={line.icon} scale={3} /></span>
                <span className="mq-loot__bar">{line.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mq-finale__body">
            <div className="mq-finale__fog" aria-hidden="true"><PixelSprite name="tree" scale={4} /><PixelSprite name="lock" scale={3} /></div>
            <p><b>Next region: ???</b></p>
            <p>The fog hasn&apos;t lifted yet. New regions are coming soon.</p>
          </div>
        )}
        <div className="mq-finale__actions">
          {step < 2 ? (
            <button ref={buttonRef} type="button" className="mq-btn mq-btn--primary mq-notch" onClick={() => setStep(step + 1)}>Next →</button>
          ) : (
            <button ref={buttonRef} type="button" className="mq-btn mq-btn--primary mq-notch" onClick={onDone}>Return to campaign</button>
          )}
        </div>
      </div>
    </div>
  );
}
