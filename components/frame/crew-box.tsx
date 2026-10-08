"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { PARTY_SIZE } from "../../lib/party";
import { levelFromXp } from "../../lib/levels";
import { PixelSprite } from "../medieval/sprites";
import { PublicCardBody, type PublicPlayer } from "../profile/public-card";
import type { CrewSeat } from "../party/party";

/**
 * The crew box: the "Signed in as" box in the top bar, which now also holds your party. Your head (→ profile) is
 * followed by your teammates' heads with a dot each (gold = leader, green = ready, grey = not ready, hollow =
 * offline) and empty seats (→ invite). The rest of the box opens one drop-down over the page: Profile · Settings ·
 * Log out, your public player card, then the party list (components/party/party.tsx PartyHead + PartyRows).
 * The box keeps the same height on every page (the top bar must never jump between screens).
 */
export function CrewBox({ playerName, xp, gold, player, current, seats, pending = 0, onProfile, onSettings, onLogOut, onInvite, party, compact = false }: {
  playerName: string;
  xp: number;
  gold: number;
  /** The public player card shown inside the menu. */
  player: PublicPlayer;
  /** Highlight the head while the profile is open. */
  current: boolean;
  /** Party members for the heads; null when not in a party (two empty seats then invite). */
  seats: CrewSeat[] | null;
  /** Invites on the way: they hold a seat. */
  pending?: number;
  onProfile: () => void;
  onSettings: () => void;
  onLogOut: () => void;
  onInvite: () => void;
  /** The party section of the menu (PartyHead + PartyRows), when in a party. */
  party?: ReactNode;
  /** The slim solve HUD: heads only, no name text. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const level = levelFromXp(xp);
  const pct = level.xpForNext ? Math.round((level.xpIntoLevel / level.xpForNext) * 100) : 100;

  // Esc or a click outside closes the menu; focus returns to the toggle on Esc.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); setOpen(false); toggleRef.current?.focus(); } };
    const onDown = (event: PointerEvent) => { if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey, true); document.removeEventListener("pointerdown", onDown); };
  }, [open]);
  const go = (fn: () => void) => () => { setOpen(false); fn(); };

  const others = (seats ?? []).filter((s) => !s.you);
  const me = seats?.find((s) => s.you);
  const empty = Math.max(0, PARTY_SIZE - (seats?.length ?? 1) - pending);
  const dot = (s: CrewSeat) => `mq-crew__dot${!s.online ? " is-off" : s.leader ? " is-lead" : s.ready ? " is-ready" : ""}`;
  const stateOf = (s: CrewSeat) => `${s.leader ? "party leader" : s.ready ? "ready" : "not ready"}${s.online ? "" : ", offline"}`;

  return (
    <div ref={rootRef} className={`mq-profilebox mq-crewbox${compact ? " mq-crewbox--compact" : ""}${open ? " is-open" : ""}`} data-testid="crew-box">
      {compact ? null : (
        <div className="mq-profilebox__who">
          <p className="m-0">Signed in as <b>{playerName}</b></p>
          <p className="mq-profilebox__stats m-0">
            <span>Lv {level.level}</span>
            <span className="mq-lvbar" role="img" aria-label={`${level.xpIntoLevel} of ${level.xpForNext} XP to level ${level.level + 1}`}><i style={{ width: `${pct}%` }} /></span>
            <span className="mq-profilebox__gold"><PixelSprite name="coin" scale={2} /><span className="sr-only">Gold </span>{gold}</span>
          </p>
        </div>
      )}
      <span className="mq-crew" data-testid="crew-seats">
        <span className="mq-crew__seat">
          <button type="button" className="mq-avatar" onClick={go(onProfile)} aria-label="Your profile" aria-current={current ? "page" : undefined}>
            <PixelSprite name="knight" scale={3} />
          </button>
          {me ? <i className={dot(me)} aria-hidden="true" /> : null}
        </span>
        {others.map((s) => (
          <span key={s.id} className="mq-crew__seat" data-testid="crew-seat" data-name={s.name}>
            <button type="button" className="mq-avatar mq-avatar--mate" onClick={() => setOpen(true)} aria-label={`${s.name}, ${stateOf(s)}`} data-offline={s.online ? undefined : true}>
              <PixelSprite name="knight" scale={3} />
            </button>
            <i className={dot(s)} aria-hidden="true" />
          </span>
        ))}
        {Array.from({ length: empty }, (_, i) => (
          <span key={`e-${i}`} className="mq-crew__seat mq-crew__seat--empty">
            <button type="button" className="mq-avatar" onClick={go(onInvite)} aria-label="Invite a friend to your party"><span aria-hidden="true">+</span></button>
          </span>
        ))}
      </span>
      <button ref={toggleRef} type="button" className="mq-crewbox__toggle" aria-haspopup="dialog" aria-expanded={open} aria-controls={menuId} aria-label={seats ? "Account and party menu" : "Account menu"} onClick={() => setOpen((v) => !v)}>
        <span aria-hidden="true">{open ? "▲" : "▼"}</span>
      </button>
      {open ? (
        <div id={menuId} className="mq-crewmenu" role="dialog" aria-label={seats ? "Account and party" : "Account"} data-testid="crew-menu">
          <div className="mq-crewmenu__acct">
            <button type="button" onClick={go(onProfile)}>Profile</button>
            <button type="button" onClick={go(onSettings)}>Settings</button>
            <button type="button" onClick={go(onLogOut)}>Log out</button>
          </div>
          <div className="mq-crewmenu__card" data-testid="character-sheet">
            <button type="button" className="mq-crewmenu__cardtoggle" aria-expanded={card} aria-controls={`${menuId}-card`} onClick={() => setCard((v) => !v)}>
              <span>Player card</span><span aria-hidden="true">{card ? "▲" : "▼"}</span>
            </button>
            <div id={`${menuId}-card`} className="mq-hm-card" hidden={!card}><PublicCardBody player={player} /></div>
          </div>
          {party}
        </div>
      ) : null}
    </div>
  );
}
