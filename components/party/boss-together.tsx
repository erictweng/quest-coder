"use client";

import { useEffect, useRef } from "react";
import { PING_KINDS, VOTE_AFTER_MS, type BossFighter, type BossView, type PingKind } from "../../lib/party-boss";
import { lostFor, SharedEditor, useBossFight, type BossFight } from "./shared-editor";

/**
 * The party boss screen's editor area (C4): the fight banner, the party strip (who's here, Submit stamps, pings)
 * and the shared CodeMirror editor. Loaded on demand (CodeMirror + Yjs only ship with the party fight).
 */
export default function BossTogether({ partyId, myName, onText, onLeft, onView }: {
  partyId: string;
  myName: string;
  /** The shared text, for Run basic (which runs in this browser on the shared code). */
  onText: (text: string) => void;
  onLeft: () => void;
  /** The latest fight state, for the Submit button in the action bar (C4b). */
  onView?: (view: BossView | null, fight: BossFight) => void;
}) {
  const fight = useBossFight(partyId, { name: myName }, onText);
  const line = useRef(1);
  const view = fight.view;
  const onViewRef = useRef(onView);
  onViewRef.current = onView;
  useEffect(() => { onViewRef.current?.(view, fight); }, [view, fight]);
  const me = view?.fighters.find((f) => f.you);
  const leader = view?.fighters.find((f) => f.leader);
  const fighters = (view?.fighters ?? []).filter((f) => f.state !== "out");
  const readOnly = !view || view.status !== "fighting" || me?.state !== "joined";
  const done = fighters.filter((f) => f.state === "joined" && f.submitted).length;
  const need = fighters.filter((f) => f.state === "joined").length;

  return (
    <div className="mq-boss-together" data-testid="boss-together">
      <p className="mq-boss-banner is-good">
        ⚔ <b>Party boss fight.</b> {me?.leader ? "The clear counts in your world." : `The clear counts in ${leader?.name ?? "the leader"}'s world.`}{" "}
        Everyone presses Submit on the same code; any edit resets every Submit. Rewards are paid once per player.
      </p>
      {view?.status === "grading" ? <p className="mq-boss-banner" role="status"><b>⚔ Everyone submitted.</b> Grading the party's code on the server…</p> : null}
      {view?.status === "fighting" && view.result && !view.result.passed ? <p className="mq-boss-banner is-warn" role="status"><b>✕ {view.result.summary}</b> Everyone's Submit was reset. Fix it together, then Submit again.</p> : null}
      {view?.changedBy ? <p className="mq-boss-banner is-warn" role="status"><b>✎ {view.changedBy === me?.name ? "You" : view.changedBy} changed the code,</b> so earlier Submits no longer count. Read the change, then Submit again.</p> : null}
      {fight.message ? <p className="mq-boss-banner is-warn" role="status">{fight.message}</p> : null}
      <VoteBanners view={view} />
      {me?.state === "left" ? (
        <p className="mq-boss-banner is-warn" role="status"><b>You left the fight.</b> You can rejoin until the boss falls.{" "}
          <button type="button" className="mq-btn mq-btn--primary mq-notch mq-boss-inline" onClick={() => void fight.post("join")}>Rejoin the fight</button></p>
      ) : null}
      <div className="mq-boss-strip" data-testid="boss-party">
        <span className="mq-boss-who" aria-label={`Party, ${done} of ${need} submitted`}>
          {fighters.map((f) => <Stamp key={f.id} f={f} />)}
        </span>
        <span className="mq-boss-pings" role="group" aria-label="Ping the line your cursor is on">
          {(Object.keys(PING_KINDS) as PingKind[]).map((kind) => (
            <button key={kind} type="button" disabled={me?.state !== "joined"} onClick={() => fight.ping(line.current, kind)}>{PING_KINDS[kind].icon} {PING_KINDS[kind].label}</button>
          ))}
        </span>
        {me?.state === "joined" ? <button type="button" className="mq-party-link" onClick={() => void fight.post("leave").then(onLeft)}>Leave fight</button> : null}
      </div>
      <div className="mq-editor-frame mq-panel mq-panel--oak mq-notch !p-2">
        <div className="mq-code-surface p-3" data-testid="code-surface">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mq-textMuted)]">
            <span className="font-mono">solution.py · shared</span>
            <span>Tab/Shift+Tab indent · names show where your party is typing</span>
          </div>
          {view ? <SharedEditor key={fight.generation} fight={fight} readOnly={readOnly} onCursorLine={(n) => { line.current = n; }} /> : <p className="mq-boss-loading" role="status">Loading the shared code…</p>}
        </div>
      </div>
    </div>
  );
}

function Stamp({ f }: { f: BossFighter }) {
  const lost = f.state === "joined" ? lostFor(f.lastSeenAgo) : null;
  const label = f.state === "left" ? "left the fight" : lost ? `⚠ connection lost ${lost}` : f.submitted ? "✓ Submitted" : "⏳ Not yet";
  return (
    <span className={`mq-boss-stamp${f.submitted ? " is-done" : ""}${f.state === "left" || lost ? " is-off" : ""}`} style={{ ["--c" as string]: f.color }} data-testid="boss-stamp" data-name={f.name}>
      <i aria-hidden="true" />{f.you ? "You" : f.name}{f.leader ? " ♛" : ""} <small>{label}</small>
    </span>
  );
}

/** C4b fills these in (disconnect votes). */
function VoteBanners({ view }: { view: BossView | null }) {
  void VOTE_AFTER_MS;
  void view;
  return null;
}
