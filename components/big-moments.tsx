"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { PixelSprite, type SpriteName } from "./medieval/sprites";
import { TOAST_STAGGER_MS } from "./reward-toasts";

export type { LevelUp } from "../lib/levels";
import type { LevelUp } from "../lib/levels";
import type { FireworkTheme } from "../lib/fireworks";
import { Fireworks } from "./fireworks";
import { BRAMBLEHORN_ID, BRAMBLEHORN_EXAMPLE, FOREST_CLEAR_CAPTIONS } from "../lib/bramblehorn-example";
import { BramblehornExampleScene } from "./solve/bramblehorn-example";
import { endSentence } from "../lib/hashbury";

const LEVEL_HOLD_MS = 4000;
const LEVEL_FADE_MS = 600;

/**
 * Level-up notice in the same style as the reward pop-ups (icon tile + parchment bar), bottom-right.
 * Waits `delayMs` so it follows the reward pop-ups, holds, then fades. No click, no sound.
 */
export function LevelUpToast({ levelUp, delayMs, stackCount = 0 }: { levelUp: LevelUp | null; delayMs: number; stackCount?: number }) {
  const [phase, setPhase] = useState<"pending" | "in" | "out">("pending");
  const [shown, setShown] = useState<LevelUp | null>(null);
  useEffect(() => {
    if (!levelUp) { setShown(null); return; }
    setShown(levelUp);
    setPhase("pending");
    const timers = [
      window.setTimeout(() => setPhase("in"), delayMs),
      window.setTimeout(() => setPhase("out"), delayMs + LEVEL_HOLD_MS),
      window.setTimeout(() => setShown(null), delayMs + LEVEL_HOLD_MS + LEVEL_FADE_MS)
    ];
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [levelUp, delayMs]);
  if (!shown || phase === "pending") return null;
  return (
    <div className="mq-levelup-toast" data-testid="level-up-toast" style={{ ["--loot-count" as string]: stackCount }}>
      <p className="sr-only" role="status" aria-live="polite">Level up! Level {shown.level}, {shown.title}. Next: {shown.nextTitle} at {shown.nextAt} XP.</p>
      <div className="mq-loot" data-phase={phase} aria-hidden="true">
        <span className="mq-loot__tile"><PixelSprite name="banner" scale={3} /></span>
        <span className="mq-loot__bar"><b>Level up!</b> Lv {shown.level} · {shown.title}<span className="mq-loot__sub">Next: {shown.nextTitle} at {shown.nextAt} XP</span></span>
      </div>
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
  challengeId?: string;
  /** Verified passing-Submit story, separate from the computed replay. */
  storyCaption?: string;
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
  /** The region this boss reveals, if any. */
  nextRegion?: { slug: string; title: string; blurb: string; art: SpriteName };
  /** Subtle themed fireworks behind the cards (none under reduced motion). */
  fireworks?: FireworkTheme;
  /** Party fight: who got what (one stamp per fighter), under your own rewards. */
  party?: PartySpoil[];
  /** Party fight: you had already earned this boss's rewards (the clear still counts). */
  alreadyEarned?: boolean;
  /** Party member: the clear counts in the leader's world, so card 3 says that instead of a new region. */
  leaderWorld?: string;
  /** Hashbury errand boss: card 3 is the town (brass plate, next errand), and the last button continues to the payoff. */
  hashbury?: { plate: number; townKey: boolean; next: string | null };
  /** A side quest's boss (the Forest once Hashbury is released): no region opens from it, so the card says where the road goes. */
  sideQuest?: { opensAfter: string };
};

export type PartySpoil = { name: string; color: string; you: boolean; leader: boolean; label: string; amounts: string };

type Entry = { key: string; icon: SpriteName; item: string; amount: string };

/** The three cards after a first boss clear: Boss cleared → Rewards → Next region. Click Next to advance; Escape jumps to the last card. */
export function BossFinale({ finale, onDone }: { finale: Finale; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { buttonRef.current?.focus(); }, [step]);
  const entries: Entry[] = [
    ...(finale.levelUp ? [{ key: "level", icon: "banner" as const, item: "Level up", amount: `Lv ${finale.levelUp.level} · ${finale.levelUp.title}` }] : []),
    { key: "gold", icon: "coin", item: "Gold", amount: `+${finale.gold}` },
    ...(finale.shards ? [{ key: "shards", icon: "gem" as const, item: finale.shards === 1 ? "Shard" : "Shards", amount: `+${finale.shards}` }] : []),
    { key: "xp", icon: "sword", item: "Experience", amount: `+${finale.xp} XP` },
    ...(finale.skillName && finale.skillXp ? [{ key: "skill", icon: "scroll" as const, item: `${finale.skillName} skill`, amount: `+${finale.skillXp} XP` }] : [])
  ];
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => { if (event.key === "Escape" && step < 2) { event.preventDefault(); setStep(2); } };
  const headings = ["Boss cleared!", "Rewards", finale.leaderWorld ? "Your party's world" : finale.sideQuest ? "Side quest" : "Next region"];
  return (
    <div className="mq-finale-backdrop" data-testid="boss-finale" data-party={finale.party ? "true" : undefined}>
      {finale.fireworks ? <Fireworks theme={finale.fireworks} /> : null}
      <div className="mq-finale mq-panel mq-panel--parchment" role="dialog" aria-modal="false" aria-labelledby="finale-title" onKeyDown={onKeyDown} data-step={step} key={step}>
        <p className="mq-finale__step">{step + 1} / 3</p>
        <h2 id="finale-title" className="mq-finale__title">{headings[step]}</h2>
        {step === 0 ? (
          <div className="mq-finale__body">
            {finale.challengeId === BRAMBLEHORN_ID ? <div className="mq-forest-finale" data-testid="forest-seed-planted"><BramblehornExampleScene beat={BRAMBLEHORN_EXAMPLE[0]} u={1} planted/><p>{FOREST_CLEAR_CAPTIONS[BRAMBLEHORN_ID]}</p></div> : <PixelSprite name="castle" scale={6} />}
            {finale.storyCaption ? <p data-testid="tutorial-boss-payoff">{finale.storyCaption}</p> : null}
            <p><b>{finale.bossTitle}</b> defeated!</p>
            <p>{finale.regionTitle} cleared · {finale.questsCleared}/{finale.questsTotal} quests</p>
          </div>
        ) : step === 1 ? (
          <div className="mq-scroll">
            <span className="mq-scroll__rod" aria-hidden="true" />
            <div className="mq-ledger">
            <p className="mq-ledger__head">Spoils of {finale.regionTitle}</p>
            {finale.alreadyEarned ? <p className="mq-ledger__note" data-testid="finale-already-earned">Rewards already earned for this boss. The clear still counts.</p> : null}
            <ul className="mq-ledger__list" aria-label="Rewards earned" hidden={finale.alreadyEarned}>
              {entries.map((entry, index) => (
                <li key={entry.key} className="mq-ledger__row" style={{ animationDelay: `${index * TOAST_STAGGER_MS}ms` }}>
                  <span className="mq-ledger__icon"><PixelSprite name={entry.icon} scale={2} /></span>
                  <span className="mq-ledger__item">{entry.item}</span>
                  <span className="mq-ledger__amount">{entry.amount}</span>
                </li>
              ))}
            </ul>
            {finale.party ? (
              <div className="mq-finale-party" data-testid="finale-party">
                <p className="mq-finale-party__head">Party spoils</p>
                <ul aria-label="Party spoils">
                  {finale.party.map((spoil) => (
                    <li key={spoil.name} className="mq-finale-party__row" data-name={spoil.name}>
                      <span className="mq-finale-party__who" style={{ ["--c" as string]: spoil.color }}><i aria-hidden="true" />{spoil.you ? "You" : spoil.name}{spoil.leader ? " ♛" : ""}</span>
                      <span className="mq-finale-party__what"><b>✓ {spoil.label}</b>{spoil.amounts ? <small>{spoil.amounts}</small> : null}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            </div>
            <span className="mq-scroll__rod" aria-hidden="true" />
          </div>
        ) : finale.leaderWorld ? (
          <div className="mq-finale__body" data-testid="finale-leader-world">
            <PixelSprite name="party" scale={5} />
            <p><b>The clear counts in {finale.leaderWorld}&apos;s world.</b></p>
            <p>Your own map doesn&apos;t change. Beat this boss in your own campaign (or lead a party) to move it.</p>
          </div>
        ) : finale.hashbury ? (
          <div className="mq-finale__body" data-testid="finale-hashbury">
            <PixelSprite name="house" scale={5} />
            <p><b>Brass plate {finale.hashbury.plate} of 9 on the Cubby Wall{finale.hashbury.townKey ? " · the Town Key" : ""}.</b></p>
            <p>{finale.hashbury.next ? `Next in Hashbury: ${endSentence(finale.hashbury.next)}` : "The next errand isn't open yet. Hashbury will be waiting."}</p>
          </div>
        ) : finale.sideQuest ? (
          <div className="mq-finale__body" data-testid="finale-side-quest">
            <PixelSprite name="tree" scale={4} />
            <p><b>No new region opens from a side quest.</b></p>
            <p>The road on runs through Hashbury: {finale.sideQuest.opensAfter}</p>
          </div>
        ) : (
          finale.nextRegion ? (
            <div className="mq-finale__body" data-testid="finale-next-region">
              <div className="mq-finale__fog mq-finale__fog--open" aria-hidden="true"><PixelSprite name={finale.nextRegion.art} scale={5} /></div>
              <p><b>Next region: {finale.nextRegion.title.replace(/^[^:]*:\s*/, "")}</b></p>
              <p>The fog lifts on the map. {finale.nextRegion.blurb}</p>
            </div>
          ) : (
            <div className="mq-finale__body">
              <div className="mq-finale__fog" aria-hidden="true"><PixelSprite name="tree" scale={4} /><PixelSprite name="lock" scale={3} /></div>
              <p><b>Next region: ???</b></p>
              <p>The fog hasn&apos;t lifted yet. New regions are coming soon.</p>
            </div>
          )
        )}
        <div className="mq-finale__actions">
          {step < 2 ? (
            <button ref={buttonRef} type="button" className="mq-btn mq-btn--primary mq-notch" onClick={() => setStep(step + 1)}>Next →</button>
          ) : (
            <button ref={buttonRef} type="button" className="mq-btn mq-btn--primary mq-notch" onClick={onDone}>{finale.hashbury ? "Continue" : "Return to campaign"}</button>
          )}
        </div>
      </div>
    </div>
  );
}
