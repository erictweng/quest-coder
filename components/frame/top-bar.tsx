"use client";

import type { ReactNode } from "react";
import { levelFromXp } from "../../lib/levels";
import { PixelSprite, type SpriteName } from "../medieval/sprites";

/** Where the main nav can take you. Campaign detail counts as Campaigns. */
export type NavTarget = "hub" | "campaigns" | "questions" | "profile";

type NavItem = { target: NavTarget | null; label: string; icon: SpriteName; soon?: boolean };

/** Shared by the top bar (desktop) and the tab bar (phones). Co-op is a placeholder until it is designed. */
export const NAV_ITEMS: NavItem[] = [
  { target: "campaigns", label: "Campaigns", icon: "map" },
  { target: "questions", label: "Quests", icon: "board" },
  { target: null, label: "Co-op", icon: "party", soon: true }
];

function isCurrent(target: NavTarget | null, current: string) {
  if (target === "campaigns") return current === "campaigns" || current === "campaignDetail";
  return target === current;
}

/** Brand mark: the way home on every screen. */
export function BrandButton({ onHome, compact = false }: { onHome: () => void; compact?: boolean }) {
  return (
    <button type="button" className="mq-brand" onClick={onHome} aria-label="Quest Coder home">
      <span className="mq-brand__logo"><PixelSprite name="helm" scale={3} /></span>
      {compact ? null : <span className="mq-brand__name">Quest Coder</span>}
    </button>
  );
}

/** The player's avatar; always opens the private profile. */
export function AvatarButton({ onOpen, current }: { onOpen: () => void; current: boolean }) {
  return (
    <button type="button" className="mq-avatar" onClick={onOpen} aria-label="Your profile" aria-current={current ? "page" : undefined}>
      <PixelSprite name="knight" scale={3} />
    </button>
  );
}

/**
 * Top module on every screen except solve: brand (home), Campaigns / Quests / Co-op, gold Continue, and the
 * profile box. On phones the nav buttons move to the bottom tab bar and the name/level text hides.
 */
export function TopBar({ surface, onNavigate, onContinue, playerName, xp, gold, sessionLoading, signIn }: {
  surface: string;
  onNavigate: (target: NavTarget) => void;
  onContinue: () => void;
  playerName: string | null;
  xp: number;
  gold: number;
  sessionLoading: boolean;
  /** Sign-in controls, shown in the profile box while signed out. */
  signIn: ReactNode;
}) {
  const level = levelFromXp(xp);
  const pct = level.xpForNext ? Math.round((level.xpIntoLevel / level.xpForNext) * 100) : 100;
  return (
    <div className="mq-topbar" data-testid="top-bar">
      <BrandButton onHome={() => onNavigate("hub")} />
      <nav className="mq-topbar__nav" aria-label="Main">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.label}
            type="button"
            className="mq-btn mq-btn--secondary mq-navbtn"
            aria-current={isCurrent(item.target, surface) ? "page" : undefined}
            aria-disabled={item.soon ? true : undefined}
            title={item.soon ? "Co-op is coming soon" : undefined}
            onClick={() => (item.target ? onNavigate(item.target) : undefined)}
          >
            <PixelSprite name={item.icon} scale={3} />{item.label}{item.soon ? <span className="mq-soon">Soon</span> : null}
          </button>
        ))}
      </nav>
      <div className="mq-topbar__right">
        <button type="button" className="mq-btn mq-btn--primary mq-continue" onClick={onContinue} aria-label="Continue Last Quest">
          <PixelSprite name="sword" scale={3} />Continue
        </button>
        {/* Fixed size, so the page doesn't jump when the save finishes loading (CLS). */}
        {/* Phones give sign-in its own row; it is reserved while loading too, so the header never jumps. */}
        <div key={playerName ? "player" : "guest"} className={playerName ? "mq-profilebox" : "mq-profilebox mq-profilebox--signin"}>
          {sessionLoading && !playerName ? (
            <p className="m-0 text-sm text-gold-200" role="status" data-testid="session-loading">Loading save…</p>
          ) : playerName ? (
            <>
              <div className="mq-profilebox__who">
                <p className="m-0">Signed in as <b>{playerName}</b></p>
                <p className="mq-profilebox__stats m-0">
                  <span>Lv {level.level}</span>
                  <span className="mq-lvbar" role="img" aria-label={`${level.xpIntoLevel} of ${level.xpForNext} XP to level ${level.level + 1}`}><i style={{ width: `${pct}%` }} /></span>
                  <span className="mq-profilebox__gold"><PixelSprite name="coin" scale={2} /><span className="sr-only">Gold </span>{gold}</span>
                </p>
              </div>
              <AvatarButton onOpen={() => onNavigate("profile")} current={surface === "profile"} />
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2">{signIn}</div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Phones: the main nav lives at the bottom of the screen (not on the solve screen). */
export function TabBar({ surface, onNavigate }: { surface: string; onNavigate: (target: NavTarget) => void }) {
  const items: NavItem[] = [{ target: "hub", label: "Home", icon: "helm" }, ...NAV_ITEMS];
  return (
    <nav className="mq-tabbar" aria-label="Main (phone)" data-testid="tab-bar">
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          aria-current={isCurrent(item.target, surface) ? "page" : undefined}
          aria-disabled={item.soon ? true : undefined}
          onClick={() => (item.target ? onNavigate(item.target) : undefined)}
        >
          <PixelSprite name={item.icon} scale={2} />
          <span>{item.label}</span>
          {item.soon ? <span className="mq-soon">Soon</span> : null}
        </button>
      ))}
    </nav>
  );
}
