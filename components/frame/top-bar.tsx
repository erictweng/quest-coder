"use client";

import type { ReactNode } from "react";
import { PixelSprite, type SpriteName } from "../medieval/sprites";

/** Where the main nav can take you. */
export type NavTarget = "hub" | "campaigns" | "questions" | "profile" | "coop";

type NavItem = { target: NavTarget | null; label: string; icon: SpriteName; soon?: boolean };

/** Shared by the top bar (desktop) and the tab bar (phones). Co-op opens the map with the friends book (parties). */
export const NAV_ITEMS: NavItem[] = [
  { target: "campaigns", label: "Campaigns", icon: "map" },
  { target: "questions", label: "Quests", icon: "board" },
  { target: "coop", label: "Co-op", icon: "party" }
];

function isCurrent(target: NavTarget | null, current: string) {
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
 * crew box (profile + party). On phones the nav buttons move to the bottom tab bar and the name/level text hides.
 */
export function TopBar({ surface, onNavigate, onContinue, playerName, sessionLoading, signIn, crew }: {
  surface: string;
  onNavigate: (target: NavTarget) => void;
  onContinue: () => void;
  playerName: string | null;
  sessionLoading: boolean;
  /** Sign-in controls, shown in the profile box while signed out. */
  signIn: ReactNode;
  /** The signed-in box: name, level, gold, your party's heads and the account menu (components/frame/crew-box.tsx). */
  crew: ReactNode;
}) {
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
        {playerName ? crew : (
          <div key="guest" className="mq-profilebox mq-profilebox--signin">
            {sessionLoading ? (
              <p className="m-0 text-sm text-gold-200" role="status" data-testid="session-loading">Loading save…</p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">{signIn}</div>
            )}
          </div>
        )}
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
