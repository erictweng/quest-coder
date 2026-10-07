"use client";

import { useEffect, useRef, useState } from "react";
import { COUNTDOWN_MS, FIGHTER_COLORS, GATE_BEAT_MS, gateOffline, type GateMember } from "../../lib/party-boss";
import { PixelSprite } from "../medieval/sprites";
import type { PartyApi } from "./party";

/** After the 3-2-1, a fight this young still pulls you in (slow poll / tab switch); older ones use the questline card. */
const AUTO_ENTER_MS = 15_000;

async function postGate(change: { ready?: boolean; skip?: boolean }) {
  try {
    const response = await fetch("/api/party/boss", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "gate", ...change }) });
    return await response.json().catch(() => null) as { result?: string; message?: string | null; started?: boolean } | null;
  } catch { return null; }
}

/**
 * The boss ready room: once the party cleared every quest of the questline, a centred card on every screen (map or
 * solving). Everyone presses Ready → a shared 3-2-1 → everyone lands in the fight. The leader can Start anyway.
 * Not yet folds it into a small chip at the top. A member gone for 30 s can be left behind by a vote of everyone here.
 * Never takes focus (the player may be typing code); announced through a status line instead.
 */
export function BossGate({ party, bossId, bossTitle, questCount, onEnter }: {
  party: PartyApi;
  /** The run's boss (null when there's no party questline). */
  bossId: string | null;
  bossTitle: string;
  questCount: number;
  /** Open the boss screen (after the countdown). */
  onEnter: (bossId: string) => void;
}) {
  const p = party.state?.party ?? null;
  const gate = p?.gate ?? null;
  const fight = p?.boss ?? null;
  const [folded, setFolded] = useState(false);
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // Heartbeat while the gate is open (presence for the 30 s rule), even folded.
  const open = Boolean(gate && bossId);
  const refresh = party.refresh;
  useEffect(() => {
    if (!open) return;
    let stop = false;
    const beat = async () => { const r = await postGate({}); if (!stop && r?.started) void refresh(); };
    void beat();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void beat(); }, GATE_BEAT_MS);
    return () => { stop = true; window.clearInterval(timer); };
  }, [open, refresh]);
  // A new gate (another questline) shows the card again.
  useEffect(() => { if (!open) { setFolded(false); setNote(null); } }, [open]);

  // The 3-2-1: the fight started a moment ago and you're in it.
  const freshId = fight && fight.status === "fighting" && fight.you === "joined" && typeof fight.startedAgo === "number" && fight.startedAgo < AUTO_ENTER_MS ? fight.bossId : null;
  const freshAgo = freshId ? fight?.startedAgo ?? 0 : 0;
  const hasFight = Boolean(fight);
  const [countdown, setCountdown] = useState<{ bossId: string; at: number } | null>(null);
  const [now, setNow] = useState(0);
  const entered = useRef<string | null>(null);
  useEffect(() => {
    if (freshId && entered.current !== freshId) setCountdown((c) => (c?.bossId === freshId ? c : { bossId: freshId, at: Date.now() - freshAgo }));
    if (!hasFight) { entered.current = null; setCountdown(null); }
  }, [freshId, freshAgo, hasFight]);
  const onEnterRef = useRef(onEnter);
  useEffect(() => { onEnterRef.current = onEnter; }, [onEnter]);
  useEffect(() => {
    if (!countdown) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t - countdown.at >= COUNTDOWN_MS) {
        entered.current = countdown.bossId;
        setCountdown(null);
        onEnterRef.current(countdown.bossId);
      }
    };
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [countdown]);

  if (countdown) {
    const left = Math.min(3, Math.max(1, Math.ceil((COUNTDOWN_MS - (now - countdown.at)) / 1000)));
    return (
      <div className="mq-gate-backdrop" data-testid="boss-countdown">
        <section className="mq-gate mq-panel mq-panel--oak mq-notch" role="status" aria-live="assertive">
          <p className="mq-gate__kicker">The party is ready</p>
          <h2 className="mq-gate__title">⚔ {bossTitle}</h2>
          <p className="mq-gate__count">Entering the boss room in <b>{left}</b>…</p>
        </section>
      </div>
    );
  }

  if (!p || !gate || !bossId) return null;
  const me = p.members.find((m) => m.you);
  const mine = gate.members.find((g) => g.id === me?.id);
  const readyCount = gate.members.filter((g) => g.ready && !gateOffline(g, gate.openAgo)).length;
  const gone = gate.members.filter((g) => gateOffline(g, gate.openAgo));
  const nameOf = (g: GateMember) => p.members.find((m) => m.id === g.id)?.name ?? "Player";

  const act = async (change: { ready?: boolean; skip?: boolean }) => {
    setWorking(true);
    const r = await postGate(change);
    setWorking(false);
    setNote(r && r.result !== "ok" ? r.message ?? null : null);
    await refresh();
  };
  const startAnyway = async () => {
    setWorking(true);
    try {
      const response = await fetch("/api/party/boss", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }) });
      const data = await response.json().catch(() => null) as { result?: string; message?: string | null } | null;
      setNote(data?.result === "ok" ? null : data?.message ?? "That didn't work. Try again.");
    } finally { setWorking(false); await refresh(); }
  };

  if (folded) {
    return (
      <button type="button" className="mq-gate-chip mq-btn mq-btn--primary mq-notch" data-testid="boss-gate-chip" onClick={() => setFolded(false)}>
        ⚔ Gate open · {mine?.ready ? "You're ready" : "Ready"} <small>{readyCount} of {gate.members.length}</small>
      </button>
    );
  }

  return (
    <div className="mq-gate-backdrop">
      <section className="mq-gate mq-panel mq-panel--oak mq-notch" role="dialog" aria-modal="false" aria-labelledby="gate-title" data-testid="boss-gate"
        onKeyDown={(event) => { if (event.key === "Escape") setFolded(true); }}>
        <p className="sr-only" role="status" aria-live="polite">The boss gate is open. {readyCount} of {gate.members.length} ready.</p>
        <p className="mq-gate__kicker">All {questCount} quests cleared</p>
        <h2 id="gate-title" className="mq-gate__title">⚔ The boss gate is open</h2>
        <div className="mq-gate__boss">
          <span className="mq-gate__sprite" aria-hidden="true"><PixelSprite name="sword" scale={4} /></span>
          <span><b>{bossTitle}</b><small>Shared editor · everyone presses Submit</small></span>
        </div>
        <ul className="mq-gate__list" aria-label={`${readyCount} of ${gate.members.length} ready`}>
          {gate.members.map((g, i) => {
            const member = p.members.find((m) => m.id === g.id);
            const off = gateOffline(g, gate.openAgo);
            const label = off ? "⚠ Offline" : g.ready ? "✓ Ready" : "⏳ Not yet";
            return (
              <li key={g.id} className={`mq-boss-stamp${g.ready && !off ? " is-done" : ""}${off ? " is-off" : ""}`} style={{ ["--c" as string]: FIGHTER_COLORS[i % FIGHTER_COLORS.length] }} data-testid="gate-member" data-name={member?.name}>
                <i aria-hidden="true" />{member?.you ? "You" : member?.name ?? "Player"}{member?.leader ? " ♛" : ""} <small>{label}</small>
              </li>
            );
          })}
        </ul>
        {gone.length && mine?.ready ? (
          <p className="mq-gate__gone">
            {gone.map(nameOf).join(" & ")} {gone.length === 1 ? "has" : "have"} been gone for 30 s.{" "}
            {mine.skip
              ? <b>✓ You agreed to go in without them · waiting for the others.</b>
              : <button type="button" className="mq-btn mq-btn--secondary mq-notch" disabled={working} onClick={() => void act({ skip: true })}>Go in without {gone.map(nameOf).join(" & ")}</button>}
          </p>
        ) : null}
        <div className="mq-gate__btns">
          {mine?.ready
            ? <button type="button" className="mq-btn mq-btn--primary mq-notch" aria-pressed="true" disabled>✓ Ready</button>
            : <button type="button" className="mq-btn mq-btn--primary mq-notch" disabled={working} onClick={() => void act({ ready: true })}>⚔ Ready</button>}
          <button type="button" className="mq-btn mq-btn--secondary mq-notch" disabled={working} onClick={() => { setFolded(true); if (mine?.ready) void act({ ready: false }); }}>Not yet</button>
          {me?.leader ? <button type="button" className="mq-btn mq-btn--secondary mq-notch" disabled={working} onClick={() => void startAnyway()}>Start anyway</button> : null}
        </div>
        <p className="mq-gate__hint">{me?.leader ? "When everyone is ready, the party enters together. Start anyway takes everyone in now." : "When everyone is ready, the party enters together."}</p>
        {note ? <p className="mq-gate__hint is-warn" role="alert">{note}</p> : null}
      </section>
    </div>
  );
}
