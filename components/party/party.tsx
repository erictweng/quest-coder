"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { levelFromXp } from "../../lib/levels";
import {
  everyoneReady, HEARTBEAT_MS, IDLE_POLL_MS_WITHOUT_REALTIME, inboxTopic, PARTY_SIZE, partyTopic, POLL_MS_WITHOUT_REALTIME,
  type PartyAction, type PartyMember, type PartyState
} from "../../lib/party";
import { PixelSprite } from "../medieval/sprites";

type Message = { text: string; tone: "ok" | "warn" } | null;
export type PartyApi = {
  state: PartyState | null;
  busy: boolean;
  message: Message;
  act: (action: PartyAction) => Promise<string>;
  clearMessage: () => void;
};

/**
 * Party state from /api/party. Every fetch is a heartbeat. With Supabase, empty Realtime pings on
 * `inbox:<key>` and `party:<id>` trigger a refetch and the heartbeat slows to 30 s; without it, poll every 3 s.
 */
export function useParty(signedIn: boolean): PartyApi {
  const [state, setState] = useState<PartyState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [live, setLive] = useState(false);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (!signedIn || inFlight.current) return;
    inFlight.current = true;
    try {
      const response = await fetch("/api/party", { cache: "no-store" });
      if (response.ok) setState(((await response.json()) as { party: PartyState }).party);
    } catch { /* offline: try again on the next beat */ }
    finally { inFlight.current = false; }
  }, [signedIn]);

  const act = useCallback(async (action: PartyAction) => {
    setBusy(true);
    try {
      const response = await fetch("/api/party", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) });
      const data = await response.json().catch(() => ({})) as { party?: PartyState; result?: string; message?: string | null; error?: string };
      if (data.party) setState(data.party);
      const good = data.result === "ok" || data.result === "invited" || data.result === "joined" || data.result === "declined";
      if (!response.ok) setMessage({ text: data.error ?? "That didn't work. Try again.", tone: "warn" });
      else if (data.message) setMessage({ text: data.message, tone: good ? "ok" : "warn" });
      else setMessage(null);
      return data.result ?? "error";
    } catch {
      setMessage({ text: "Can't reach the server. Check your connection.", tone: "warn" });
      return "error";
    } finally { setBusy(false); }
  }, []);

  const busyParty = Boolean(state?.party || state?.incoming.length);
  useEffect(() => {
    if (!signedIn) { setState(null); return; }
    void load();
    const every = live ? HEARTBEAT_MS : busyParty ? POLL_MS_WITHOUT_REALTIME : IDLE_POLL_MS_WITHOUT_REALTIME;
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, every);
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [signedIn, live, busyParty, load]);

  // Realtime: listen on this player's inbox and their party. Pings carry nothing; we just fetch again.
  const inbox = state?.inbox ?? "";
  const partyId = state?.party?.id ?? "";
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!signedIn || !url || !key || !inbox) { setLive(false); return; }
    let cancelled = false;
    let cleanup = () => undefined as void;
    void (async () => {
      const { createClient } = await import("@supabase/supabase-js");
      if (cancelled) return;
      const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const topics = [inboxTopic(inbox), ...(partyId ? [partyTopic(partyId)] : [])];
      const joined = new Set<string>();
      const channels = topics.map((topic) => client.channel(topic)
        .on("broadcast", { event: "changed" }, () => { void load(); })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") joined.add(topic); else joined.delete(topic);
          if (!cancelled) setLive(joined.size === topics.length);
        }));
      cleanup = () => { for (const channel of channels) void client.removeChannel(channel); };
      if (cancelled) cleanup();
    })().catch(() => setLive(false));
    return () => { cancelled = true; cleanup(); };
  }, [signedIn, inbox, partyId, load]);

  return { state, busy, message, act, clearMessage: () => setMessage(null) };
}

function Knight() {
  return <PixelSprite name="knight" scale={3} />;
}

/** One party member, in the same card as the map's player card. The leader can remove others. */
function MemberRow({ member, canKick, busy, act }: { member: PartyMember; canKick: boolean; busy: boolean; act: PartyApi["act"] }) {
  const [open, setOpen] = useState(false);
  const level = levelFromXp(member.xp);
  const pct = Math.round((level.xpIntoLevel / Math.max(1, level.xpForNext)) * 100);
  const chip = member.leader ? <span className="mq-party-chip mq-party-chip--lead">♛ Leader</span>
    : member.ready ? <span className="mq-party-chip mq-party-chip--ok">✓ Ready</span>
    : <span className="mq-party-chip mq-party-chip--wait">… Not ready</span>;
  return (
    <li className="mq-hm-ov mq-hm-badge mq-party-row" data-testid="party-member" data-name={member.name}>
      <button type="button" className="mq-hm-badge__toggle" aria-expanded={canKick ? open : undefined} onClick={() => canKick && setOpen((v) => !v)} disabled={!canKick} aria-label={`${member.name}, level ${level.level}, ${member.leader ? "party leader" : member.ready ? "ready" : "not ready"}${member.online ? "" : ", offline"}`}>
        <span className="mq-hm-badge__av" data-offline={member.online ? undefined : true}><Knight /></span>
        <span className="mq-hm-badge__name">{member.name} <small>Lv {level.level}</small></span>
        {canKick ? <span className="mq-hm-badge__chev" aria-hidden="true">▼</span> : <span aria-hidden="true" />}
        <span className="mq-hm-badge__xp"><span className="mq-hm-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span></span>
      </button>
      <span className="mq-party-state">{chip}{member.online ? null : <span className="mq-party-chip mq-party-chip--off">Offline</span>}</span>
      {canKick && open ? (
        <span className="mq-party-menu">
          <button type="button" className="mq-btn mq-btn--secondary mq-notch" disabled={busy} onClick={() => void act({ action: "kick", member: member.id })}>Remove {member.name} from party</button>
        </span>
      ) : null}
    </li>
  );
}

/**
 * The party under the map's player card: your own line (leader chip, Leave party), the others as player cards,
 * invites on the way, and empty seats.
 */
export function PartyRows({ party, onInvite }: { party: PartyApi; onInvite: () => void }) {
  const { state, busy, act, message } = party;
  const p = state?.party;
  if (!p) return null;
  const me = p.members.find((m) => m.you);
  const others = p.members.filter((m) => !m.you);
  const seats = PARTY_SIZE - p.members.length - p.invites.length;
  return (
    <div className="mq-party" data-testid="party">
      <div className="mq-party-me">
        {me?.leader ? <span className="mq-party-chip mq-party-chip--lead">♛ Party leader</span> : me?.ready ? <span className="mq-party-chip mq-party-chip--ok">✓ Ready</span> : <span className="mq-party-chip mq-party-chip--wait">… Not ready</span>}
        <span>Party {p.members.length} of {PARTY_SIZE}</span>
        <button type="button" className="mq-party-link" disabled={busy} onClick={() => void act({ action: "leave" })}>Leave party</button>
      </div>
      <ul className="mq-party-list" aria-label={`Party, ${p.members.length} of ${PARTY_SIZE}`}>
        {others.map((member) => <MemberRow key={member.id} member={member} canKick={Boolean(me?.leader)} busy={busy} act={act} />)}
        {p.invites.map((invite) => (
          <li key={`i-${invite.id}`} className="mq-party-seat" data-testid="party-invite">
            <span>✉ Invite sent to <b>{invite.name}</b>… waiting</span>
            <button type="button" className="mq-party-link" disabled={busy} onClick={() => void act({ action: "cancel_invite", id: invite.id })} aria-label={`Cancel invite to ${invite.name}`}>Cancel</button>
          </li>
        ))}
        {Array.from({ length: Math.max(0, seats) }, (_, i) => (
          <li key={`s-${i}`} className="mq-party-seat">
            <span>Empty seat</span>
            <button type="button" className="mq-party-link" onClick={onInvite}>+ Invite</button>
          </li>
        ))}
      </ul>
      {p.notice ? <p className="mq-party-notice" role="status">{p.notice}</p> : null}
      {message ? <p className={`mq-party-notice${message.tone === "warn" ? " is-warn" : ""}`} role="status">{message.text}</p> : null}
    </div>
  );
}

/**
 * The red pirate-map mark at the bottom-right of the map. Members press READY; the leader sees who they're
 * waiting for, then "Everyone's ready". START comes with the party questline (C3).
 */
export function PartyMark({ party, regionTitle }: { party: PartyApi; regionTitle: (slug: string | null) => string | null }) {
  const { state, busy, act } = party;
  const p = state?.party;
  if (!p || p.members.length < 2) return null;
  const me = p.members.find((m) => m.you);
  const region = regionTitle(p.region);
  const where = region ? `Party region: ${region}` : me?.leader ? "Pick the party's region on the map" : "The leader is picking a region";
  if (me?.leader) {
    const waiting = p.members.filter((m) => !m.leader && !m.ready).map((m) => m.name);
    return (
      <div className="mq-party-mark" data-testid="party-mark">
        <svg className="mq-party-mark__trail" viewBox="0 0 230 64" aria-hidden="true"><path d="M4 56 C 50 10, 110 70, 170 26 S 210 18, 224 14" /></svg>
        {everyoneReady(p)
          ? <p className="mq-party-mark__word" role="status">✕ ALL READY</p>
          : <p className="mq-party-mark__note" role="status">Waiting for {waiting.join(" & ")} to be ready…</p>}
        <p className="mq-party-mark__note">{where}{everyoneReady(p) ? " · START arrives with the party questline" : ""}</p>
      </div>
    );
  }
  return (
    <div className="mq-party-mark" data-testid="party-mark">
      <svg className="mq-party-mark__trail" viewBox="0 0 230 64" aria-hidden="true"><path d="M4 56 C 50 10, 110 70, 170 26 S 210 18, 224 14" /></svg>
      <button type="button" className="mq-party-mark__word" aria-pressed={Boolean(me?.ready)} disabled={busy} onClick={() => void act({ action: "ready", ready: !me?.ready })}>
        {me?.ready ? "READY ✓" : "READY?"}
      </button>
      <p className="mq-party-mark__note">{me?.ready ? "Waiting for the leader · press again to cancel" : where}</p>
    </div>
  );
}

/** A party invite, in the level-up toast's style: icon tile + parchment bar, with Join / Not now. */
export function PartyInviteToast({ party, regionTitle }: { party: PartyApi; regionTitle: (slug: string | null) => string | null }) {
  const { state, busy, act } = party;
  const invite = state?.incoming[0];
  // No focus grab: an invite can arrive while you're typing code. It's announced instead.
  if (!invite) return null;
  const region = regionTitle(invite.region);
  return (
    <div className="mq-levelup-toast mq-party-invite" role="region" aria-label={`Party invite from ${invite.from}`} data-testid="party-invite-toast">
      <p className="sr-only" role="status" aria-live="polite">Party invite from {invite.from}.</p>
      <div className="mq-loot" data-phase="hold">
        <span className="mq-loot__tile" aria-hidden="true"><PixelSprite name="party" scale={4} /></span>
        <span className="mq-loot__bar">
          <span><b>Party invite!</b> {invite.from} wants you in their party</span>
          <span className="mq-loot__sub">{region ? `Campaign · ${region}` : "Campaign"} · {invite.seats} seat{invite.seats === 1 ? "" : "s"} left</span>
          <span className="mq-party-invite__btns">
            <button type="button" className="mq-btn mq-btn--primary mq-notch" disabled={busy} onClick={() => void act({ action: "join", id: invite.id })}>Join</button>
            <button type="button" className="mq-btn mq-btn--secondary mq-notch" disabled={busy} onClick={() => void act({ action: "decline", id: invite.id })}>Not now</button>
          </span>
        </span>
      </div>
    </div>
  );
}
