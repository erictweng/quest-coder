"use client";

import { useEffect, useRef } from "react";
import { LOST_AFTER_MS, PING_KINDS, VOTE_AFTER_MS, type BossFighter, type BossView, type PingKind } from "../../lib/party-boss";
import { lostFor, SharedEditor, useBossFight, type BossFight } from "./shared-editor";

/**
 * The party boss screen's editor area (C4): the fight banner, the party strip (who's here, Submit stamps, pings)
 * and the shared CodeMirror editor. Loaded on demand (CodeMirror + Yjs only ship with the party fight).
 */
export default function BossTogether({ partyId, myName, onText, onLeft, onView, onWon }: {
  partyId: string;
  myName: string;
  /** The shared text, for Run basic (which runs in this browser on the shared code). */
  onText: (text: string) => void;
  onLeft: () => void;
  /** The latest fight state, for the Submit button in the action bar (C4b). */
  onView?: (view: BossView | null, fight: BossFight) => void;
  /** The boss fell: refresh your progress (rewards). */
  onWon?: () => void;
}) {
  const fight = useBossFight(partyId, { name: myName }, onText);
  const line = useRef(1);
  const view = fight.view;
  const onViewRef = useRef(onView);
  onViewRef.current = onView;
  useEffect(() => { onViewRef.current?.(view, fight); }, [view, fight]);
  const won = view?.status === "won";
  const onWonRef = useRef(onWon);
  onWonRef.current = onWon;
  useEffect(() => { if (won) onWonRef.current?.(); }, [won]);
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
      {view?.status === "fighting" && view.result && !view.result.passed && !fighters.some((f) => f.submitted) ? <p className="mq-boss-banner is-warn" role="status"><b>✕ {view.result.summary}</b> Everyone's Submit was reset. Fix it together, then Submit again.</p> : null}
      {view?.changedBy ? <p className="mq-boss-banner is-warn" role="status"><b>✎ {view.changedBy === me?.name ? "You" : view.changedBy} changed the code,</b> so earlier Submits no longer count. Read the change, then Submit again.</p> : null}
      {fight.message ? <p className="mq-boss-banner is-warn" role="status">{fight.message}</p> : null}
      <VoteBanners view={view} fight={fight} />
      {me?.state === "left" && !won ? (
        <p className="mq-boss-banner is-warn" role="status"><b>You left the fight.</b> You can rejoin until the boss falls.{" "}
          <button type="button" className="mq-btn mq-btn--primary mq-notch mq-boss-inline" onClick={() => void fight.post("join")}>Rejoin the fight</button></p>
      ) : null}
      <div className="mq-boss-strip" data-testid="boss-party">
        <span className="mq-boss-who" aria-label={`Party, ${done} of ${need} submitted`}>
          {fighters.map((f) => <Stamp key={f.id} f={f} />)}
        </span>
        <span className="mq-boss-pings" role="group" aria-label="Ping the line your cursor is on">
          {(Object.keys(PING_KINDS) as PingKind[]).map((kind) => (
            <button key={kind} type="button" disabled={me?.state !== "joined" || won} onClick={() => fight.ping(line.current, kind)}>{PING_KINDS[kind].icon} {PING_KINDS[kind].label}</button>
          ))}
        </span>
        {me?.state === "joined" && !won ? <button type="button" className="mq-party-link" onClick={() => void fight.post("leave").then(onLeft)}>Leave fight</button> : null}
      </div>
      {won && view?.result ? <BossWon view={view} onBack={onLeft} /> : null}
      <div className="mq-editor-frame mq-panel mq-panel--oak mq-notch !p-2">
        <div className="mq-code-surface p-3" data-testid="code-surface">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mq-textMuted)]">
            <span className="font-mono">solution.py · shared</span>
            <span>Tab/Shift+Tab indent · names show where your party is typing</span>
          </div>
          {view ? <SharedEditor key={fight.generation} fight={fight} people={view.fighters} readOnly={readOnly} onCursorLine={(n) => { line.current = n; }} /> : <p className="mq-boss-loading" role="status">Loading the shared code…</p>}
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

/** A fighter lost connection: a countdown, then the vote to continue without them (everyone connected agrees). */
function VoteBanners({ view, fight }: { view: BossView | null; fight: BossFight }) {
  if (!view || view.status !== "fighting") return null;
  const me = view.fighters.find((f) => f.you);
  if (me?.state !== "joined") return null;
  const connected = view.fighters.filter((f) => f.state === "joined" && !f.you && (f.lastSeenAgo ?? Infinity) < LOST_AFTER_MS);
  return (
    <>
      {view.fighters.filter((f) => !f.you && f.state === "joined" && (f.lastSeenAgo ?? 0) >= LOST_AFTER_MS).map((f) => {
        const left = Math.max(0, Math.ceil((VOTE_AFTER_MS - (f.lastSeenAgo ?? 0)) / 1000));
        if (left > 0) return <p key={f.id} className="mq-boss-banner is-warn" role="status"><b>{f.name} lost connection.</b> If they aren't back in <span className="mq-boss-count">0:{String(left).padStart(2, "0")}</span>, you can vote to continue without them.</p>;
        const mine = f.votes.includes(me.id);
        return (
          <div key={f.id} className="mq-boss-banner is-warn" role="group" aria-label={`Vote: continue without ${f.name}`} data-testid="boss-vote">
            <b>Continue without {f.name}?</b> Everyone still here has to agree. They can rejoin until the boss falls.
            <div className="mq-boss-vote">
              {mine
                ? <span className="mq-boss-stamp is-done" style={{ ["--c" as string]: me.color }}><i aria-hidden="true" />You <small>✓ agreed</small></span>
                : <button type="button" className="mq-btn mq-btn--primary mq-notch mq-boss-inline" onClick={() => void fight.vote(f.id, true)}>Continue without {f.name}</button>}
              {connected.filter((o) => o.id !== f.id).map((o) => (
                <span key={o.id} className={`mq-boss-stamp${f.votes.includes(o.id) ? " is-done" : ""}`} style={{ ["--c" as string]: o.color }}><i aria-hidden="true" />{o.name} <small>{f.votes.includes(o.id) ? "✓ agreed" : "⏳ deciding"}</small></span>
              ))}
              {mine ? <button type="button" className="mq-btn mq-btn--secondary mq-notch mq-boss-inline" onClick={() => void fight.vote(f.id, false)}>Keep waiting</button> : null}
            </div>
          </div>
        );
      })}
    </>
  );
}

/** The boss fell: who got what (rewards once per player, the clear in the leader's world). */
function BossWon({ view, onBack }: { view: BossView; onBack: () => void }) {
  const back = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { back.current?.focus(); }, []);
  return (
    <div className="mq-boss-won" role="dialog" aria-modal="false" aria-labelledby="boss-won-title" data-testid="boss-won">
      <h3 id="boss-won-title">✕ THE BOSS FALLS</h3>
      <p>The party's code: {view.result?.summary}</p>
      <ul>{(view.result?.rewards ?? []).map((r) => <li key={r.name}><b>{r.name}</b>: {r.text}</li>)}</ul>
      <button ref={back} type="button" className="mq-btn mq-btn--primary mq-notch" onClick={onBack}>Back to the map</button>
    </div>
  );
}
